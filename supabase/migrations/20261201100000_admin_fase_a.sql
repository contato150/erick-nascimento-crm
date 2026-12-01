-- Painel de administração, Fase A: auditoria imutável, suspensão de contas,
-- derrubar sessões e aparelhos conhecidos do administrador.
-- Pode rodar mais de uma vez sem estragar nada.

-- 1. Registro de auditoria: só recebe linhas novas, nunca muda nem apaga.
create table if not exists public.admin_auditoria (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  admin_id uuid not null,
  admin_email text,
  acao text not null,
  conta_alvo uuid,
  conta_alvo_email text,
  motivo text,
  resultado text not null default 'ok' check (resultado in ('ok', 'falhou', 'alerta')),
  detalhes jsonb not null default '{}'::jsonb,
  ip text,
  navegador text
);
create index if not exists admin_auditoria_criado_em_idx on public.admin_auditoria (criado_em desc);
create index if not exists admin_auditoria_conta_alvo_idx on public.admin_auditoria (conta_alvo);

alter table public.admin_auditoria enable row level security;
-- Nenhuma política: o navegador não lê nem grava. Só o servidor (service_role).
revoke all on public.admin_auditoria from anon, authenticated;
revoke update, delete, truncate on public.admin_auditoria from service_role;
grant select, insert on public.admin_auditoria to service_role;

create or replace function public.admin_auditoria_imutavel()
returns trigger
language plpgsql
as $$
begin
  raise exception 'O registro de auditoria não pode ser alterado nem apagado.';
end;
$$;

drop trigger if exists admin_auditoria_sem_alteracao on public.admin_auditoria;
create trigger admin_auditoria_sem_alteracao
  before update or delete on public.admin_auditoria
  for each row execute function public.admin_auditoria_imutavel();

drop trigger if exists admin_auditoria_sem_truncate on public.admin_auditoria;
create trigger admin_auditoria_sem_truncate
  before truncate on public.admin_auditoria
  for each statement execute function public.admin_auditoria_imutavel();

-- 2. Aparelhos em que o administrador já entrou (para avisar de aparelho novo).
create table if not exists public.admin_aparelhos (
  admin_id uuid not null,
  assinatura text not null,
  navegador text,
  primeiro_acesso timestamptz not null default now(),
  ultimo_acesso timestamptz not null default now(),
  primary key (admin_id, assinatura)
);
alter table public.admin_aparelhos enable row level security;
revoke all on public.admin_aparelhos from anon, authenticated;
grant all on public.admin_aparelhos to service_role;

-- 3. Situação da conta (ativa ou suspensa).
alter table public.configuracoes_usuario
  add column if not exists status_conta text not null default 'ativa';
alter table public.configuracoes_usuario
  drop constraint if exists configuracoes_usuario_status_conta_check;
alter table public.configuracoes_usuario
  add constraint configuracoes_usuario_status_conta_check check (status_conta in ('ativa', 'suspensa'));
alter table public.configuracoes_usuario
  add column if not exists suspensa_em timestamptz;

-- true quando a conta de quem está logado NÃO está suspensa.
create or replace function public.conta_ativa()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.configuracoes_usuario
    where user_id = auth.uid() and status_conta = 'suspensa'
  );
$$;
revoke all on function public.conta_ativa() from public;
grant execute on function public.conta_ativa() to anon, authenticated, service_role;

-- Conta suspensa não grava nada: trava de inserir, alterar e apagar em
-- todas as tabelas do CRM que têm user_id (ler continua permitido).
do $$
declare
  tabela text;
begin
  for tabela in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
      and c.column_name = 'user_id'
      and t.table_type = 'BASE TABLE'
      and c.table_name not in ('crm_administradores', 'admin_auditoria', 'admin_aparelhos')
  loop
    execute format('drop policy if exists conta_suspensa_sem_inserir on public.%I', tabela);
    execute format('drop policy if exists conta_suspensa_sem_alterar on public.%I', tabela);
    execute format('drop policy if exists conta_suspensa_sem_apagar on public.%I', tabela);
    execute format('create policy conta_suspensa_sem_inserir on public.%I as restrictive for insert to authenticated with check (public.conta_ativa())', tabela);
    execute format('create policy conta_suspensa_sem_alterar on public.%I as restrictive for update to authenticated using (public.conta_ativa()) with check (public.conta_ativa())', tabela);
    execute format('create policy conta_suspensa_sem_apagar on public.%I as restrictive for delete to authenticated using (public.conta_ativa())', tabela);
  end loop;
end
$$;

-- 4. Derrubar todas as sessões de uma conta (só o servidor pode chamar).
create or replace function public.admin_encerrar_sessoes(alvo uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  apagadas integer;
begin
  delete from auth.sessions where user_id = alvo;
  get diagnostics apagadas = row_count;
  return apagadas;
end;
$$;
revoke all on function public.admin_encerrar_sessoes(uuid) from public, anon, authenticated;
grant execute on function public.admin_encerrar_sessoes(uuid) to service_role;

notify pgrst, 'reload schema';

-- Conferência: deve mostrar as tabelas que ganharam a trava de conta suspensa.
select tablename as tabela_com_trava
from pg_policies
where schemaname = 'public' and policyname = 'conta_suspensa_sem_inserir'
order by tablename;
