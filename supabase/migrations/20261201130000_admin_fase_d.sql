-- Painel de administração, Fase D: encerrar conta (30 dias para desfazer),
-- apagar de vez e avisos gerais.
-- Pode rodar mais de uma vez sem estragar nada.

-- 1. Novo estado: encerrada (não entra, não grava; apaga só depois de 30 dias).
alter table public.configuracoes_usuario add column if not exists encerrada_em timestamptz;
alter table public.configuracoes_usuario add column if not exists apagar_apos timestamptz;
alter table public.configuracoes_usuario drop constraint if exists configuracoes_usuario_status_conta_check;
alter table public.configuracoes_usuario add constraint configuracoes_usuario_status_conta_check
  check (status_conta in ('ativa', 'somente_leitura', 'suspensa', 'encerrada'));

create or replace function public.conta_ativa()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.configuracoes_usuario
    where user_id = auth.uid() and status_conta in ('suspensa', 'somente_leitura', 'encerrada')
  );
$$;
revoke all on function public.conta_ativa() from public;
grant execute on function public.conta_ativa() to anon, authenticated, service_role;

-- 2. Apagar de vez os dados de uma conta encerrada há 30 dias ou mais.
-- O registro de auditoria fica (não tem ligação com a conta).
create or replace function public.admin_apagar_dados_conta(alvo uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  tabela text;
  apagadas integer := 0;
  parcial integer;
  liberada boolean;
  pendentes integer := 0;
  passada integer;
begin
  select (status_conta = 'encerrada' and apagar_apos is not null and apagar_apos <= now())
    into liberada
    from public.configuracoes_usuario where user_id = alvo;
  if liberada is distinct from true then
    raise exception 'Esta conta ainda não pode ser apagada (precisa estar encerrada há 30 dias).';
  end if;

  delete from public.admin_sessoes_suporte where conta_alvo = alvo;

  -- Até 6 passadas: uma tabela presa a outra por chave estrangeira é apagada
  -- na passada seguinte, depois que a outra saiu.
  for passada in 1..6 loop
    pendentes := 0;
    for tabela in
      select c.table_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'user_id' and t.table_type = 'BASE TABLE'
        and c.table_name not in ('crm_administradores', 'admin_auditoria', 'admin_aparelhos', 'configuracoes_usuario')
    loop
      begin
        execute format('delete from public.%I where user_id = $1', tabela) using alvo;
        get diagnostics parcial = row_count;
        apagadas := apagadas + parcial;
      exception when foreign_key_violation then
        pendentes := pendentes + 1;
      end;
    end loop;
    exit when pendentes = 0;
  end loop;
  if pendentes > 0 then
    raise exception 'Não consegui apagar tudo (dados presos entre tabelas). Nada foi apagado.';
  end if;

  delete from public.configuracoes_usuario where user_id = alvo;
  return apagadas;
end;
$$;
revoke all on function public.admin_apagar_dados_conta(uuid) from public, anon, authenticated;
grant execute on function public.admin_apagar_dados_conta(uuid) to service_role;

-- 3. Avisos gerais (faixa no topo do CRM de todos os clientes).
create table if not exists public.avisos_gerais (
  id uuid primary key default gen_random_uuid(),
  mensagem text not null check (char_length(mensagem) between 3 and 400),
  tipo text not null default 'info' check (tipo in ('info', 'alerta')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  expira_em timestamptz
);
alter table public.avisos_gerais enable row level security;
drop policy if exists avisos_gerais_ler on public.avisos_gerais;
create policy avisos_gerais_ler on public.avisos_gerais
  for select to authenticated using (ativo and (expira_em is null or expira_em > now()));
revoke all on public.avisos_gerais from anon, authenticated;
grant select on public.avisos_gerais to authenticated;
grant all on public.avisos_gerais to service_role;

notify pgrst, 'reload schema';

-- Conferência: deve mostrar "encerrada" na lista de situações possíveis.
select pg_get_constraintdef(oid) as situacoes_possiveis
from pg_constraint where conname = 'configuracoes_usuario_status_conta_check';
