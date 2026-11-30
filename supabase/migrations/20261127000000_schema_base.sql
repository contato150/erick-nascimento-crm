-- =====================================================================
-- SCHEMA BASE — CRM ERICK NASCIMENTO
-- Tabelas principais que antes existiam só no SQL Editor do Supabase.
-- Idempotente: pode rodar num banco que já tem essas tabelas.
-- As colunas adicionadas depois ficam nas migrations seguintes.
-- =====================================================================
create extension if not exists pgcrypto;

create table if not exists public.configuracoes_usuario (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome_estudio text default 'Erick Nascimento',
  meta_mensal numeric(12,2) default 10000.00,
  google_calendar_id text,
  google_access_token text,
  google_refresh_token text,
  google_token_expiry timestamptz,
  google_sync_token text,
  google_channel_id text,
  google_resource_id text,
  google_channel_expiration timestamptz,
  updated_at timestamptz default now()
);

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  whatsapp text,
  email text,
  cpf_cnpj text,
  endereco text,
  origem text default 'Instagram',
  created_at timestamptz default now()
);

create table if not exists public.modelos_contrato (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null,
  tipo_trabalho text not null,
  conteudo text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.contratos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  modelo_id uuid references public.modelos_contrato(id) on delete set null,
  titulo_projeto text not null,
  tipo_trabalho text not null,
  valor_total numeric(12,2) not null,
  conteudo_final text not null,
  status text not null default 'aguardando_assinatura'
    check (status in ('rascunho', 'aguardando_assinatura', 'assinado', 'cancelado')),
  token_assinatura uuid unique default gen_random_uuid(),
  assinado_em timestamptz,
  assinado_ip text,
  assinado_user_agent text,
  created_at timestamptz default now()
);

create table if not exists public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contrato_id uuid references public.contratos(id) on delete set null,
  cliente_id uuid references public.clientes(id) on delete set null,
  titulo text not null,
  tipo_trabalho text not null,
  cor_etiqueta text default '#10b981',
  data_inicio timestamptz not null,
  data_fim timestamptz not null,
  buffer_antes_min integer default 60,
  buffer_depois_min integer default 30,
  localizacao text,
  equipe jsonb not null default '[]'::jsonb,
  checklist_equipamentos jsonb default '[]'::jsonb,
  status text not null default 'pre_reserva'
    check (status in ('pre_reserva', 'confirmado', 'realizado', 'cancelado')),
  google_event_id text unique,
  notas text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.lancamentos_financeiros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contrato_id uuid references public.contratos(id) on delete cascade,
  tipo text not null check (tipo in ('receita', 'despesa')),
  categoria text not null,
  descricao text not null,
  valor numeric(12,2) not null,
  data_vencimento date not null,
  data_pagamento date,
  eh_sinal boolean default false,
  status text not null default 'pendente'
    check (status in ('pendente', 'pago', 'atrasado', 'cancelado')),
  created_at timestamptz default now()
);

-- Trigger: baixa do sinal confirma a pré-reserva na agenda.
create or replace function public.confirmar_agenda_ao_pagar_sinal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.eh_sinal = true
     and new.status = 'pago'
     and (old.status is distinct from 'pago')
     and new.contrato_id is not null then
    update public.agendamentos
    set status = 'confirmado', updated_at = now()
    where contrato_id = new.contrato_id
      and user_id = new.user_id
      and status = 'pre_reserva';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_confirmar_agenda_sinal on public.lancamentos_financeiros;
create trigger trg_confirmar_agenda_sinal
after update on public.lancamentos_financeiros
for each row execute function public.confirmar_agenda_ao_pagar_sinal();

-- =====================================================================
-- RLS: cada usuário só enxerga e altera as próprias linhas.
-- =====================================================================
do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array[
    'configuracoes_usuario', 'clientes', 'modelos_contrato',
    'contratos', 'agendamentos', 'lancamentos_financeiros'
  ] loop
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
end
$$;
