-- Melhorias didáticas 2026-12-18: Lixeira (recuperar o que foi excluído por 30 dias)
-- e Tarefas com data por cliente ("ligar sexta para a Ana").
-- Pode rodar mais de uma vez sem estragar nada.

-- 1. Lixeira: guarda uma cópia do que foi excluído para poder recuperar.
create table if not exists public.lixeira (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  tipo text not null,
  titulo text not null default '',
  dados jsonb not null default '[]'::jsonb,
  apagado_em timestamptz not null default now()
);
create index if not exists lixeira_user_idx on public.lixeira (user_id, apagado_em desc);

alter table public.lixeira enable row level security;
drop policy if exists lixeira_select_own on public.lixeira;
create policy lixeira_select_own on public.lixeira for select using (auth.uid() = user_id);
drop policy if exists lixeira_insert_own on public.lixeira;
create policy lixeira_insert_own on public.lixeira for insert with check (auth.uid() = user_id);
drop policy if exists lixeira_delete_own on public.lixeira;
create policy lixeira_delete_own on public.lixeira for delete using (auth.uid() = user_id);
grant select, insert, delete on public.lixeira to authenticated;
grant all on public.lixeira to service_role;

-- 2. Tarefas com data, ligadas (ou não) a um cliente.
create table if not exists public.tarefas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  cliente_nome text,
  titulo text not null check (length(trim(titulo)) between 1 and 300),
  data date not null default current_date,
  feita_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tarefas_user_data_idx on public.tarefas (user_id, feita_em, data);
create index if not exists tarefas_cliente_idx on public.tarefas (cliente_id);

alter table public.tarefas enable row level security;
drop policy if exists tarefas_select_own on public.tarefas;
create policy tarefas_select_own on public.tarefas for select using (auth.uid() = user_id);
drop policy if exists tarefas_insert_own on public.tarefas;
create policy tarefas_insert_own on public.tarefas for insert with check (auth.uid() = user_id);
drop policy if exists tarefas_update_own on public.tarefas;
create policy tarefas_update_own on public.tarefas for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists tarefas_delete_own on public.tarefas;
create policy tarefas_delete_own on public.tarefas for delete using (auth.uid() = user_id);
grant select, insert, update, delete on public.tarefas to authenticated;
grant all on public.tarefas to service_role;

-- 3. Conta suspensa/somente leitura não grava nas tabelas novas (igual às outras).
do $$
declare
  tabela text;
begin
  foreach tabela in array array['lixeira', 'tarefas'] loop
    execute format('drop policy if exists conta_suspensa_sem_inserir on public.%I', tabela);
    execute format('drop policy if exists conta_suspensa_sem_alterar on public.%I', tabela);
    execute format('drop policy if exists conta_suspensa_sem_apagar on public.%I', tabela);
    execute format('create policy conta_suspensa_sem_inserir on public.%I as restrictive for insert to authenticated with check (public.conta_ativa())', tabela);
    execute format('create policy conta_suspensa_sem_alterar on public.%I as restrictive for update to authenticated using (public.conta_ativa()) with check (public.conta_ativa())', tabela);
    execute format('create policy conta_suspensa_sem_apagar on public.%I as restrictive for delete to authenticated using (public.conta_ativa())', tabela);
  end loop;
end
$$;

notify pgrst, 'reload schema';

-- Conferência: deve mostrar 2 linhas (lixeira e tarefas).
select table_name as tabela_criada
from information_schema.tables
where table_schema = 'public' and table_name in ('lixeira', 'tarefas')
order by table_name;
