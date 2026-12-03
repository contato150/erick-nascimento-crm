alter table public.notas_fiscais add column if not exists enviada_ao_cliente_em timestamptz;
notify pgrst, 'reload schema';
create table if not exists public.dados_fiscais (
  user_id uuid primary key references auth.users(id) on delete cascade,
  regime text not null default 'mei',
  cidade text,
  link_emissor text,
  codigo_servico text,
  aliquota text,
  contador_nome text,
  contador_whatsapp text,
  contador_email text,
  updated_at timestamptz not null default now()
);
alter table public.dados_fiscais enable row level security;
drop policy if exists dados_fiscais_select_own on public.dados_fiscais;
create policy dados_fiscais_select_own on public.dados_fiscais for select using (auth.uid() = user_id);
drop policy if exists dados_fiscais_insert_own on public.dados_fiscais;
create policy dados_fiscais_insert_own on public.dados_fiscais for insert with check (auth.uid() = user_id);
drop policy if exists dados_fiscais_update_own on public.dados_fiscais;
create policy dados_fiscais_update_own on public.dados_fiscais for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update on public.dados_fiscais to authenticated;
grant all on public.dados_fiscais to service_role;
notify pgrst, 'reload schema';
