-- Aba Projetos: clientes mensais, entregas e aprovação do cliente por link.
-- Pode rodar mais de uma vez sem problema.

create table if not exists public.servicos_recorrentes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  cliente_nome text not null,
  nome text not null default 'Plano mensal',
  valor_mensal numeric(12,2) not null default 0,
  dia_vencimento int not null default 10 check (dia_vencimento between 1 and 31),
  entregas_mes_combinadas jsonb not null default '{}'::jsonb,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  servico_recorrente_id uuid references public.servicos_recorrentes(id) on delete set null,
  contrato_id uuid references public.contratos(id) on delete set null,
  cliente_nome text not null,
  titulo text not null,
  tipo text not null default '',
  rede_social text not null default '',
  formato text not null default '',
  legenda text not null default '',
  data_publicacao date,
  prazo date,
  etapa_kanban text not null default '',
  status text not null default 'rascunho'
    check (status in ('rascunho','em_criacao','aguardando_cliente','aprovado','ajuste_solicitado','agendado','publicado')),
  responsavel text not null default '',
  link_material text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.aprovacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entrega_id uuid not null unique references public.entregas(id) on delete cascade,
  token text not null unique
    default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  resposta text check (resposta is null or resposta in ('aprovado','ajuste_solicitado')),
  comentario text,
  respondido_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists servicos_recorrentes_user_idx on public.servicos_recorrentes (user_id, created_at desc);
create index if not exists entregas_user_idx on public.entregas (user_id, created_at desc);
create index if not exists entregas_servico_idx on public.entregas (servico_recorrente_id);
create index if not exists aprovacoes_user_idx on public.aprovacoes (user_id);

do $$
declare
  v_tabela text;
begin
  foreach v_tabela in array array['servicos_recorrentes', 'entregas', 'aprovacoes'] loop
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

-- Página pública de aprovação: o cliente só enxerga a entrega do próprio link.
create or replace function public.obter_aprovacao_publica(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aprovacao public.aprovacoes;
  v_entrega public.entregas;
begin
  if p_token is null or length(p_token) < 32 then
    return jsonb_build_object('ok', false, 'erro', 'Link inválido.');
  end if;
  select * into v_aprovacao from public.aprovacoes where token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Link inválido ou expirado.');
  end if;
  select * into v_entrega from public.entregas where id = v_aprovacao.entrega_id;
  return jsonb_build_object(
    'ok', true,
    'aprovacao', jsonb_build_object(
      'token', v_aprovacao.token,
      'resposta', v_aprovacao.resposta,
      'comentario', v_aprovacao.comentario,
      'respondido_em', v_aprovacao.respondido_em
    ),
    'entrega', jsonb_build_object(
      'id', v_entrega.id,
      'cliente_nome', v_entrega.cliente_nome,
      'titulo', v_entrega.titulo,
      'tipo', v_entrega.tipo,
      'rede_social', v_entrega.rede_social,
      'formato', v_entrega.formato,
      'legenda', v_entrega.legenda,
      'data_publicacao', v_entrega.data_publicacao,
      'link_material', v_entrega.link_material,
      'status', v_entrega.status
    )
  );
end;
$$;

create or replace function public.responder_aprovacao_publica(p_token text, p_resposta text, p_comentario text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aprovacao public.aprovacoes;
  v_status text;
begin
  if p_token is null or length(p_token) < 32 or p_resposta not in ('aprovado', 'ajuste_solicitado') then
    return jsonb_build_object('ok', false);
  end if;
  select * into v_aprovacao from public.aprovacoes where token = p_token;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  select status into v_status from public.entregas where id = v_aprovacao.entrega_id;
  if v_status not in ('aguardando_cliente', 'ajuste_solicitado', 'aprovado') then
    return jsonb_build_object('ok', false);
  end if;
  update public.aprovacoes
     set resposta = p_resposta,
         comentario = left(coalesce(p_comentario, ''), 1000),
         respondido_em = now()
   where id = v_aprovacao.id;
  update public.entregas
     set status = p_resposta, updated_at = now()
   where id = v_aprovacao.entrega_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.obter_aprovacao_publica(text) from public;
revoke all on function public.responder_aprovacao_publica(text, text, text) from public;
grant execute on function public.obter_aprovacao_publica(text) to anon, authenticated;
grant execute on function public.responder_aprovacao_publica(text, text, text) to anon, authenticated;
