-- CRM para vários clientes (fases 1 e 2)
-- 1. Administradores: quem pode criar contas de clientes.
-- 2. whatsapp_conexoes: o número de WhatsApp de cada conta (token guardado cifrado pelo servidor).
-- 3. Primeiro acesso: nome do responsável e marcação de cadastro inicial concluído.
-- Pode rodar mais de uma vez sem estragar nada.

-- 1. Administradores do CRM
create table if not exists public.crm_administradores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.crm_administradores enable row level security;

drop policy if exists crm_administradores_ver_proprio on public.crm_administradores;
create policy crm_administradores_ver_proprio
  on public.crm_administradores
  for select
  to authenticated
  using (user_id = auth.uid());

revoke all on public.crm_administradores from anon, authenticated;
grant select on public.crm_administradores to authenticated;
-- O servidor do CRM (service_role) precisa ler e gravar, mesmo em projetos que não liberam tabelas novas sozinhos.
grant all on public.crm_administradores to service_role;

-- A primeira conta criada (a do dono do CRM) vira administradora, só na primeira vez.
insert into public.crm_administradores (user_id)
select id
from auth.users
where not exists (select 1 from public.crm_administradores)
order by created_at asc
limit 1
on conflict do nothing;

-- 2. WhatsApp de cada conta
create table if not exists public.whatsapp_conexoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  phone_number_id text not null unique,
  waba_id text,
  numero_exibicao text,
  nome_exibicao text,
  token_cifrado text,
  origem text not null default 'manual',
  status text not null default 'ativo',
  ultimo_erro text,
  conectado_em timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_conexoes_origem_check check (origem in ('manual', 'cadastro_incorporado')),
  constraint whatsapp_conexoes_status_check check (status in ('ativo', 'desconectado', 'erro')),
  constraint whatsapp_conexoes_phone_check check (phone_number_id ~ '^[0-9]{5,30}$')
);

alter table public.whatsapp_conexoes enable row level security;

drop policy if exists whatsapp_conexoes_ver_propria on public.whatsapp_conexoes;
create policy whatsapp_conexoes_ver_propria
  on public.whatsapp_conexoes
  for select
  to authenticated
  using (user_id = auth.uid());

-- O navegador nunca lê o token. Gravar e apagar só pelo servidor (service role).
revoke all on public.whatsapp_conexoes from anon, authenticated;
grant all on public.whatsapp_conexoes to service_role;
grant select (
  id, user_id, phone_number_id, waba_id, numero_exibicao, nome_exibicao,
  origem, status, ultimo_erro, conectado_em, updated_at
) on public.whatsapp_conexoes to authenticated;

-- 3. Primeiro acesso
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'configuracoes_usuario' and column_name = 'onboarding_concluido_em'
  ) then
    alter table public.configuracoes_usuario add column onboarding_concluido_em timestamptz;
    -- Quem já usava o CRM antes desta mudança não precisa passar pelo primeiro acesso.
    update public.configuracoes_usuario set onboarding_concluido_em = now();
  end if;
end
$$;

alter table public.configuracoes_usuario add column if not exists nome_responsavel text;

-- Conferência: mostra qual e-mail virou administrador do CRM.
select u.email as administrador_do_crm
from public.crm_administradores a
join auth.users u on u.id = a.user_id;
