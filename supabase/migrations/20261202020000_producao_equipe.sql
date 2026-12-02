alter table public.trabalhos_edicao add column if not exists responsavel_id uuid references public.equipe_membros(id) on delete set null;
alter table public.trabalhos_edicao add column if not exists prioridade text not null default 'normal';
alter table public.trabalhos_edicao add column if not exists tags text[] not null default '{}'::text[];
alter table public.trabalhos_edicao add column if not exists link_material text;
alter table public.trabalhos_edicao add column if not exists observacoes text;
alter table public.trabalhos_edicao add column if not exists data_trabalho date;
alter table public.trabalhos_edicao add column if not exists cliente_nome text;
alter table public.trabalhos_edicao add column if not exists checklist jsonb not null default '[]'::jsonb;
alter table public.trabalhos_edicao add column if not exists arquivado boolean not null default false;
alter table public.trabalhos_edicao add column if not exists entregue_em timestamptz;
alter table public.trabalhos_edicao add column if not exists etapa_desde timestamptz not null default now();
create index if not exists trabalhos_edicao_responsavel_idx on public.trabalhos_edicao (user_id, responsavel_id);
create table if not exists public.producao_historico (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trabalho_id uuid not null references public.trabalhos_edicao(id) on delete cascade,
  de text,
  para text not null,
  quem text,
  criado_em timestamptz not null default now()
);
create index if not exists producao_historico_trabalho_idx on public.producao_historico (trabalho_id, criado_em desc);
alter table public.producao_historico enable row level security;
drop policy if exists producao_historico_select_own on public.producao_historico;
create policy producao_historico_select_own on public.producao_historico for select using (auth.uid() = user_id);
drop policy if exists producao_historico_insert_own on public.producao_historico;
create policy producao_historico_insert_own on public.producao_historico for insert with check (auth.uid() = user_id);
grant select, insert on public.producao_historico to authenticated;
grant all on public.producao_historico to service_role;
create table if not exists public.producao_comentarios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trabalho_id uuid not null references public.trabalhos_edicao(id) on delete cascade,
  autor text,
  texto text not null,
  criado_em timestamptz not null default now()
);
create index if not exists producao_comentarios_trabalho_idx on public.producao_comentarios (trabalho_id, criado_em desc);
alter table public.producao_comentarios enable row level security;
drop policy if exists producao_comentarios_select_own on public.producao_comentarios;
create policy producao_comentarios_select_own on public.producao_comentarios for select using (auth.uid() = user_id);
drop policy if exists producao_comentarios_insert_own on public.producao_comentarios;
create policy producao_comentarios_insert_own on public.producao_comentarios for insert with check (auth.uid() = user_id);
drop policy if exists producao_comentarios_delete_own on public.producao_comentarios;
create policy producao_comentarios_delete_own on public.producao_comentarios for delete using (auth.uid() = user_id);
grant select, insert, delete on public.producao_comentarios to authenticated;
grant all on public.producao_comentarios to service_role;
