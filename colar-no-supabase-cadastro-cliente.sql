create table if not exists public.cadastros_cliente (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid not null references public.orcamentos_leads(id) on delete cascade,
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  dados jsonb not null default '{}'::jsonb,
  preenchido_em timestamptz,
  created_at timestamptz not null default now(),
  unique (lead_id)
);
create index if not exists cadastros_cliente_user_idx on public.cadastros_cliente (user_id);
alter table public.cadastros_cliente enable row level security;
drop policy if exists cadastros_cliente_select_own on public.cadastros_cliente;
create policy cadastros_cliente_select_own on public.cadastros_cliente for select using (auth.uid() = user_id);
drop policy if exists cadastros_cliente_insert_own on public.cadastros_cliente;
create policy cadastros_cliente_insert_own on public.cadastros_cliente for insert with check (auth.uid() = user_id);
drop policy if exists cadastros_cliente_update_own on public.cadastros_cliente;
create policy cadastros_cliente_update_own on public.cadastros_cliente for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists cadastros_cliente_delete_own on public.cadastros_cliente;
create policy cadastros_cliente_delete_own on public.cadastros_cliente for delete using (auth.uid() = user_id);
grant select, insert, update, delete on public.cadastros_cliente to authenticated;
grant all on public.cadastros_cliente to service_role;
notify pgrst, 'reload schema';
