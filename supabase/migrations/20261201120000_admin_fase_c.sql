-- Painel de administração, Fase C: modo suporte.
-- O cliente libera o acesso do suporte; o administrador abre uma sessão de
-- 30 minutos, só leitura, com motivo; o cliente vê cada acesso no histórico.
-- Pode rodar mais de uma vez sem estragar nada.

-- 1. Permissão do cliente.
alter table public.configuracoes_usuario add column if not exists suporte_permitido boolean not null default false;
alter table public.configuracoes_usuario add column if not exists suporte_permitido_em timestamptz;

-- O cliente liga ou desliga pelo próprio CRM, mesmo com a conta em somente
-- leitura (por isso é uma função, e não um update comum).
create or replace function public.definir_acesso_suporte(permitir boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada.';
  end if;
  update public.configuracoes_usuario
     set suporte_permitido = permitir,
         suporte_permitido_em = case when permitir then now() else null end
   where user_id = auth.uid();
  if permitir = false then
    update public.admin_sessoes_suporte
       set encerrada_em = now(), encerrada_por = 'cliente'
     where conta_alvo = auth.uid() and encerrada_em is null and expira_em > now();
  end if;
  return permitir;
end;
$$;

-- 2. Sessões de suporte (histórico que o cliente também vê).
create table if not exists public.admin_sessoes_suporte (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null,
  conta_alvo uuid not null,
  motivo text not null,
  iniciada_em timestamptz not null default now(),
  expira_em timestamptz not null,
  encerrada_em timestamptz,
  encerrada_por text check (encerrada_por in ('admin', 'cliente', 'tempo'))
);
create index if not exists admin_sessoes_suporte_conta_idx on public.admin_sessoes_suporte (conta_alvo, iniciada_em desc);

alter table public.admin_sessoes_suporte enable row level security;
drop policy if exists sessoes_suporte_cliente_ve on public.admin_sessoes_suporte;
create policy sessoes_suporte_cliente_ve on public.admin_sessoes_suporte
  for select to authenticated using (conta_alvo = auth.uid());
revoke all on public.admin_sessoes_suporte from anon, authenticated;
grant select (id, motivo, iniciada_em, expira_em, encerrada_em, encerrada_por, conta_alvo) on public.admin_sessoes_suporte to authenticated;
grant all on public.admin_sessoes_suporte to service_role;

revoke all on function public.definir_acesso_suporte(boolean) from public, anon;
grant execute on function public.definir_acesso_suporte(boolean) to authenticated;

notify pgrst, 'reload schema';

-- Conferência: deve mostrar quantas contas já liberaram o suporte (começa em 0).
select count(*) filter (where suporte_permitido) as contas_com_suporte_liberado,
       count(*) as total_de_contas
from public.configuracoes_usuario;
