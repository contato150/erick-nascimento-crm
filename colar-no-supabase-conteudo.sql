-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- Ativa o módulo Conteúdo (Marketing). Pode rodar mais de uma vez.

-- Módulo Conteúdo (Marketing) - Fase 1
-- Perfis, pautas/posts, arquivos (Storage), aprovação do cliente, comentários e captações.
-- Tudo idempotente: pode rodar mais de uma vez sem quebrar nada.

create table if not exists public.conteudo_perfis (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  arroba text not null default '',
  rede text not null default 'instagram'
    check (rede in ('instagram','tiktok','youtube','facebook','linkedin','outro')),
  cliente_id uuid references public.clientes(id) on delete set null,
  cor text not null default '#10B981',
  linha_editorial text not null default '',
  meta_posts_mes int not null default 12 check (meta_posts_mes between 0 and 999),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conteudo_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  perfil_id uuid not null references public.conteudo_perfis(id) on delete cascade,
  titulo text not null,
  roteiro text not null default '',
  legenda text not null default '',
  tema text not null default '',
  formato text not null default 'reels'
    check (formato in ('reels','carrossel','foto','story','video','shorts')),
  etapa text not null default 'pauta'
    check (etapa in ('pauta','producao','pronto','aprovacao','aprovado','agendado','postado','arquivado')),
  data_publicacao date,
  hora time,
  responsavel_id uuid references public.equipe_membros(id) on delete set null,
  data_comemorativa text not null default '',
  link_publicado text not null default '',
  aprovacao_status text not null default 'pendente'
    check (aprovacao_status in ('pendente','aprovado','ajustes','reprovado')),
  aprovacao_nome text not null default '',
  aprovacao_respondida_em timestamptz,
  -- false quando o cliente respondeu e a equipe ainda não viu (aviso no sino).
  resposta_vista boolean not null default true,
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conteudo_arquivos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id uuid not null references public.conteudo_itens(id) on delete cascade,
  storage_path text not null,
  nome text not null default '',
  tipo text not null default '',
  ordem int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.conteudo_aprovacao_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  token text not null unique
    default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  perfil_id uuid references public.conteudo_perfis(id) on delete cascade,
  item_ids uuid[] not null default '{}',
  expira_em timestamptz not null default (now() + interval '30 days'),
  criado_em timestamptz not null default now()
);

create table if not exists public.conteudo_comentarios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id uuid not null references public.conteudo_itens(id) on delete cascade,
  arquivo_id uuid references public.conteudo_arquivos(id) on delete set null,
  autor text not null default 'equipe' check (autor in ('equipe','cliente')),
  nome_autor text not null default '',
  texto text not null,
  criado_em timestamptz not null default now()
);

create table if not exists public.conteudo_captacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  perfil_id uuid references public.conteudo_perfis(id) on delete set null,
  titulo text not null,
  data date not null,
  hora time,
  local text not null default '',
  roteiro text not null default '',
  item_ids uuid[] not null default '{}',
  checklist jsonb not null default '[]'::jsonb,
  participantes jsonb not null default '[]'::jsonb,
  status text not null default 'agendada' check (status in ('agendada','gravada','cancelada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists conteudo_perfis_user_idx on public.conteudo_perfis (user_id, created_at);
create index if not exists conteudo_itens_user_idx on public.conteudo_itens (user_id, data_publicacao);
create index if not exists conteudo_itens_perfil_idx on public.conteudo_itens (perfil_id);
create index if not exists conteudo_itens_resposta_idx on public.conteudo_itens (user_id) where resposta_vista = false;
create index if not exists conteudo_arquivos_item_idx on public.conteudo_arquivos (item_id, ordem);
create index if not exists conteudo_links_user_idx on public.conteudo_aprovacao_links (user_id, criado_em desc);
create index if not exists conteudo_comentarios_item_idx on public.conteudo_comentarios (item_id, criado_em);
create index if not exists conteudo_captacoes_user_idx on public.conteudo_captacoes (user_id, data);

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['conteudo_perfis', 'conteudo_itens', 'conteudo_arquivos', 'conteudo_aprovacao_links', 'conteudo_comentarios', 'conteudo_captacoes'] loop
    execute format('alter table public.%I enable row level security', v_tabela);
    execute format('drop policy if exists %I on public.%I', v_tabela || '_select_own', v_tabela);
    execute format('create policy %I on public.%I for select using (auth.uid() = user_id)', v_tabela || '_select_own', v_tabela);
    execute format('drop policy if exists %I on public.%I', v_tabela || '_insert_own', v_tabela);
    execute format('create policy %I on public.%I for insert with check (auth.uid() = user_id)', v_tabela || '_insert_own', v_tabela);
    execute format('drop policy if exists %I on public.%I', v_tabela || '_update_own', v_tabela);
    execute format('create policy %I on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', v_tabela || '_update_own', v_tabela);
    execute format('drop policy if exists %I on public.%I', v_tabela || '_delete_own', v_tabela);
    execute format('create policy %I on public.%I for delete using (auth.uid() = user_id)', v_tabela || '_delete_own', v_tabela);
    execute format('grant select, insert, update, delete on public.%I to authenticated', v_tabela);
    execute format('grant all on public.%I to service_role', v_tabela);
  end loop;
end $$;

-- Atualiza updated_at sozinho.
create or replace function public.conteudo_tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists conteudo_perfis_updated_at on public.conteudo_perfis;
create trigger conteudo_perfis_updated_at before update on public.conteudo_perfis
  for each row execute function public.conteudo_tocar_updated_at();
drop trigger if exists conteudo_itens_updated_at on public.conteudo_itens;
create trigger conteudo_itens_updated_at before update on public.conteudo_itens
  for each row execute function public.conteudo_tocar_updated_at();
drop trigger if exists conteudo_captacoes_updated_at on public.conteudo_captacoes;
create trigger conteudo_captacoes_updated_at before update on public.conteudo_captacoes
  for each row execute function public.conteudo_tocar_updated_at();

-- Bucket privado para as imagens e vídeos dos posts.
-- Caminho dos arquivos: <user_id>/<item_id>/<nome>
insert into storage.buckets (id, name, public)
values ('conteudo', 'conteudo', false)
on conflict (id) do nothing;

drop policy if exists conteudo_storage_select_own on storage.objects;
create policy conteudo_storage_select_own on storage.objects for select to authenticated
  using (bucket_id = 'conteudo' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists conteudo_storage_insert_own on storage.objects;
create policy conteudo_storage_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'conteudo' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists conteudo_storage_update_own on storage.objects;
create policy conteudo_storage_update_own on storage.objects for update to authenticated
  using (bucket_id = 'conteudo' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'conteudo' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists conteudo_storage_delete_own on storage.objects;
create policy conteudo_storage_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'conteudo' and (storage.foldername(name))[1] = auth.uid()::text);

notify pgrst, 'reload schema';
