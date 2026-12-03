create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contrato_id uuid references public.contratos(id) on delete set null,
  numero text,
  data_emissao date,
  valor numeric(12,2),
  status text not null default 'emitida' check (status in ('emitida','cancelada')),
  link_pdf text,
  observacoes text,
  created_at timestamptz not null default now()
);
create index if not exists notas_fiscais_user_idx on public.notas_fiscais (user_id, created_at desc);
create index if not exists notas_fiscais_contrato_idx on public.notas_fiscais (contrato_id);
alter table public.notas_fiscais enable row level security;
drop policy if exists notas_fiscais_select_own on public.notas_fiscais;
create policy notas_fiscais_select_own on public.notas_fiscais for select using (auth.uid() = user_id);
drop policy if exists notas_fiscais_insert_own on public.notas_fiscais;
create policy notas_fiscais_insert_own on public.notas_fiscais for insert with check (auth.uid() = user_id);
drop policy if exists notas_fiscais_update_own on public.notas_fiscais;
create policy notas_fiscais_update_own on public.notas_fiscais for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists notas_fiscais_delete_own on public.notas_fiscais;
create policy notas_fiscais_delete_own on public.notas_fiscais for delete using (auth.uid() = user_id);
grant select, insert, update, delete on public.notas_fiscais to authenticated;
grant all on public.notas_fiscais to service_role;
