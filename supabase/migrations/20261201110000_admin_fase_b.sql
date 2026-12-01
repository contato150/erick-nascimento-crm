-- Painel de administração, Fase B: planos, vencimento, teste grátis,
-- modo somente leitura e números de cada conta.
-- Pode rodar mais de uma vez sem estragar nada.

-- 1. Plano de cada conta.
alter table public.configuracoes_usuario add column if not exists plano text not null default 'sem_plano';
alter table public.configuracoes_usuario drop constraint if exists configuracoes_usuario_plano_check;
alter table public.configuracoes_usuario add constraint configuracoes_usuario_plano_check
  check (plano in ('sem_plano', 'teste', 'basico', 'pro', 'personalizado', 'cortesia'));
alter table public.configuracoes_usuario add column if not exists plano_valor numeric(10,2);
alter table public.configuracoes_usuario add column if not exists plano_vencimento date;
alter table public.configuracoes_usuario add column if not exists teste_ate date;
alter table public.configuracoes_usuario add column if not exists observacao_admin text;

-- 2. Novo estado: somente leitura (vê tudo, não grava nada).
alter table public.configuracoes_usuario drop constraint if exists configuracoes_usuario_status_conta_check;
alter table public.configuracoes_usuario add constraint configuracoes_usuario_status_conta_check
  check (status_conta in ('ativa', 'somente_leitura', 'suspensa'));

create or replace function public.conta_ativa()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.configuracoes_usuario
    where user_id = auth.uid() and status_conta in ('suspensa', 'somente_leitura')
  );
$$;
revoke all on function public.conta_ativa() from public;
grant execute on function public.conta_ativa() to anon, authenticated, service_role;

-- 3. Números de cada conta para o painel (só contagens, nenhum conteúdo).
create or replace function public.admin_resumo_contas()
returns table (
  user_id uuid,
  leads bigint,
  leads_30d bigint,
  contratos bigint,
  contratos_30d bigint,
  clientes bigint,
  agendamentos bigint,
  mensagens_30d bigint,
  ultima_mensagem timestamptz,
  google_conectado boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with contas as (select id as uid from auth.users)
  select
    c.uid,
    (select count(*) from public.orcamentos_leads x where x.user_id = c.uid),
    (select count(*) from public.orcamentos_leads x where x.user_id = c.uid and x.created_at > now() - interval '30 days'),
    (select count(*) from public.contratos x where x.user_id = c.uid),
    (select count(*) from public.contratos x where x.user_id = c.uid and x.created_at > now() - interval '30 days'),
    (select count(*) from public.clientes x where x.user_id = c.uid),
    (select count(*) from public.agendamentos x where x.user_id = c.uid),
    (select count(*) from public.conversas_whatsapp x where x.user_id = c.uid and x.created_at > now() - interval '30 days'),
    (select max(x.created_at) from public.conversas_whatsapp x where x.user_id = c.uid),
    coalesce((select cfg.google_refresh_token is not null and cfg.google_refresh_token <> '' from public.configuracoes_usuario cfg where cfg.user_id = c.uid), false)
  from contas c;
$$;
revoke all on function public.admin_resumo_contas() from public, anon, authenticated;
grant execute on function public.admin_resumo_contas() to service_role;

notify pgrst, 'reload schema';

-- Conferência: deve mostrar uma linha por conta, com os números.
select u.email, r.leads, r.contratos, r.clientes, r.mensagens_30d, r.google_conectado
from public.admin_resumo_contas() r
join auth.users u on u.id = r.user_id
order by u.email;
