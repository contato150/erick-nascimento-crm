-- Corrige bancos em que a tabela equipe_membros foi criada parcialmente
-- ou em que as colunas da configuração da equipe ainda não existem.

create table if not exists public.equipe_membros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade
);

alter table public.equipe_membros
  add column if not exists nome text not null default '',
  add column if not exists email text not null default '',
  add column if not exists funcao text not null default 'Assistente',
  add column if not exists permissoes text[] not null default '{}'::text[],
  add column if not exists ativo boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists equipe_membros_user_email_idx
  on public.equipe_membros (user_id, lower(email));

create index if not exists equipe_membros_user_ativo_idx
  on public.equipe_membros (user_id, ativo);

alter table public.equipe_membros enable row level security;

drop policy if exists equipe_membros_select_own on public.equipe_membros;
create policy equipe_membros_select_own on public.equipe_membros
  for select using (auth.uid() = user_id);

drop policy if exists equipe_membros_insert_own on public.equipe_membros;
create policy equipe_membros_insert_own on public.equipe_membros
  for insert with check (auth.uid() = user_id);

drop policy if exists equipe_membros_update_own on public.equipe_membros;
create policy equipe_membros_update_own on public.equipe_membros
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists equipe_membros_delete_own on public.equipe_membros;
create policy equipe_membros_delete_own on public.equipe_membros
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.equipe_membros to authenticated;
grant all on public.equipe_membros to service_role;
