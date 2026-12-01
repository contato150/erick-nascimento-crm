-- =====================================================================
-- CORREÇÕES CRM — COLAR INTEIRO NO SUPABASE > SQL EDITOR E CLICAR EM RUN
-- Pode rodar mais de uma vez sem estragar nada.
-- =====================================================================

begin;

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

-- =====================================================================
-- CORREÇÕES DE INTEGRIDADE E SEGURANÇA (30/11/2026)
-- 1. Cria a tabela trabalhos_edicao (usada pelo painel, sem migration).
-- 2. Alinha colunas que divergiam entre o SQL antigo e as migrations.
-- 3. Impede que contrato cancelado seja preenchido/assinado pelo link.
-- 4. Cria contrato + cliente + agenda + financeiro numa única transação.
-- Idempotente: pode rodar mais de uma vez.
-- =====================================================================

-- 1. trabalhos_edicao -------------------------------------------------
create table if not exists public.trabalhos_edicao (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  tipo text not null default '',
  etapa text not null default 'backup'
    check (etapa in ('backup', 'selecao', 'edicao', 'revisao', 'entregue')),
  contrato_id uuid references public.contratos(id) on delete set null,
  prazo_entrega date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trabalhos_edicao_user_idx
  on public.trabalhos_edicao (user_id, created_at desc);

alter table public.trabalhos_edicao enable row level security;

drop policy if exists trabalhos_edicao_select_own on public.trabalhos_edicao;
create policy trabalhos_edicao_select_own on public.trabalhos_edicao
  for select using (auth.uid() = user_id);
drop policy if exists trabalhos_edicao_insert_own on public.trabalhos_edicao;
create policy trabalhos_edicao_insert_own on public.trabalhos_edicao
  for insert with check (auth.uid() = user_id);
drop policy if exists trabalhos_edicao_update_own on public.trabalhos_edicao;
create policy trabalhos_edicao_update_own on public.trabalhos_edicao
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists trabalhos_edicao_delete_own on public.trabalhos_edicao;
create policy trabalhos_edicao_delete_own on public.trabalhos_edicao
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.trabalhos_edicao to authenticated;
grant all on public.trabalhos_edicao to service_role;

-- 2a. agendamentos.equipe: text[] (SQL antigo) -> jsonb de objetos -------
create or replace function public._tmp_equipe_para_jsonb(p text[])
returns jsonb language sql immutable as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('nome', e, 'funcao', '', 'email', '')),
    '[]'::jsonb
  )
  from unnest(coalesce(p, '{}'::text[])) as e
$$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'agendamentos'
      and column_name = 'equipe' and data_type = 'ARRAY'
  ) then
    alter table public.agendamentos alter column equipe drop default;
    alter table public.agendamentos
      alter column equipe type jsonb using public._tmp_equipe_para_jsonb(equipe);
  end if;
  update public.agendamentos set equipe = '[]'::jsonb where equipe is null;
  alter table public.agendamentos alter column equipe set default '[]'::jsonb;
  alter table public.agendamentos alter column equipe set not null;
end
$$;

drop function if exists public._tmp_equipe_para_jsonb(text[]);

-- 2b. templates_contrato: o código usa nome/texto; o SQL antigo criava titulo/conteudo
alter table public.templates_contrato
  add column if not exists nome text,
  add column if not exists texto text;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'templates_contrato' and column_name = 'titulo'
  ) then
    execute 'update public.templates_contrato set nome = coalesce(nome, titulo)';
    execute 'alter table public.templates_contrato alter column titulo drop not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'templates_contrato' and column_name = 'conteudo'
  ) then
    execute 'update public.templates_contrato set texto = coalesce(texto, conteudo)';
    execute 'alter table public.templates_contrato alter column conteudo drop not null';
  end if;
  update public.templates_contrato set nome = 'Modelo sem nome' where nome is null;
  update public.templates_contrato set texto = '' where texto is null;
  alter table public.templates_contrato alter column nome set not null;
  alter table public.templates_contrato alter column texto set not null;
end
$$;

-- 3. Link público: contrato cancelado não pode ser preenchido nem assinado
create or replace function public.concluir_fechamento_contrato(
  p_token text,
  p_cliente_dados jsonb,
  p_texto_final text,
  p_assinatura_base64 text,
  p_assinado_ip text,
  p_user_agent text,
  p_aceitou_termo_imagem boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contrato public.contratos%rowtype;
  v_cliente public.clientes%rowtype;
begin
  if coalesce(trim(p_token), '') = ''
    or coalesce(trim(p_texto_final), '') = ''
    or coalesce(trim(p_assinatura_base64), '') = ''
    or coalesce(trim(p_cliente_dados->>'nome'), '') = ''
    or coalesce(trim(p_cliente_dados->>'cpf'), '') = '' then
    raise exception 'Dados obrigatórios para assinatura não foram informados.';
  end if;
  if length(p_assinatura_base64) > 2000000 then
    raise exception 'A imagem da assinatura excedeu o tamanho permitido.';
  end if;

  select * into v_contrato
  from public.contratos
  where token_assinatura = p_token
  for update;

  if not found then
    raise exception 'Contrato não encontrado.';
  end if;
  if v_contrato.status = 'assinado' then
    raise exception 'Este contrato já foi assinado.';
  end if;
  if v_contrato.status = 'cancelado' then
    raise exception 'Este contrato foi cancelado e não pode mais ser assinado.';
  end if;
  if v_contrato.status not in ('aguardando_assinatura', 'pendente') then
    raise exception 'Este contrato não está disponível para assinatura.';
  end if;
  if v_contrato.incluir_termo_imagem and not coalesce(p_aceitou_termo_imagem, false) then
    raise exception 'É necessário aceitar o termo de uso de imagem.';
  end if;

  update public.clientes
  set nome = p_cliente_dados->>'nome',
      cpf = p_cliente_dados->>'cpf',
      rg = nullif(p_cliente_dados->>'rg', ''),
      email = coalesce(nullif(p_cliente_dados->>'email', ''), email),
      whatsapp = coalesce(nullif(p_cliente_dados->>'whatsapp', ''), whatsapp),
      endereco = nullif(p_cliente_dados->>'endereco', ''),
      instagram = nullif(p_cliente_dados->>'instagram', ''),
      cep = nullif(p_cliente_dados->>'cep', ''),
      numero_endereco = nullif(p_cliente_dados->>'numero_endereco', ''),
      complemento = nullif(p_cliente_dados->>'complemento', ''),
      bairro = nullif(p_cliente_dados->>'bairro', ''),
      cidade = nullif(p_cliente_dados->>'cidade', ''),
      estado = nullif(p_cliente_dados->>'estado', '')
  where id = v_contrato.cliente_id
  returning * into v_cliente;

  update public.contratos
  set status = 'assinado',
      conteudo_final = p_texto_final,
      texto_contrato_gerado = p_texto_final,
      assinatura_base64 = p_assinatura_base64,
      termo_imagem_aceito = coalesce(p_aceitou_termo_imagem, false),
      assinado_em = now(),
      assinado_ip = nullif(p_assinado_ip, ''),
      assinado_user_agent = nullif(p_user_agent, '')
  where id = v_contrato.id
  returning * into v_contrato;

  return jsonb_build_object(
    'contrato', jsonb_build_object(
      'id', v_contrato.id,
      'status', v_contrato.status,
      'conteudo_final', v_contrato.conteudo_final,
      'assinatura_base64', v_contrato.assinatura_base64,
      'assinado_em', v_contrato.assinado_em,
      'assinado_ip', v_contrato.assinado_ip,
      'assinado_user_agent', v_contrato.assinado_user_agent
    ),
    'cliente', jsonb_build_object(
      'nome', v_cliente.nome,
      'cpf', v_cliente.cpf,
      'email', v_cliente.email,
      'whatsapp', v_cliente.whatsapp
    )
  );
end;
$$;

create or replace function public.salvar_dados_cliente_fechamento(
  p_token text,
  p_cliente_dados jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contrato public.contratos%rowtype;
  v_cliente_id uuid;
begin
  if coalesce(trim(p_token), '') = ''
    or coalesce(trim(p_cliente_dados->>'nome'), '') = ''
    or coalesce(trim(p_cliente_dados->>'cpf'), '') = '' then
    raise exception 'Nome e CPF são obrigatórios.';
  end if;

  select * into v_contrato
  from public.contratos
  where token_assinatura = p_token
  for update;

  if not found then
    raise exception 'Contrato não encontrado.';
  end if;
  if v_contrato.status = 'assinado' then
    raise exception 'Este contrato já foi assinado.';
  end if;
  if v_contrato.status = 'cancelado' then
    raise exception 'Este contrato foi cancelado e não pode mais ser assinado.';
  end if;
  if v_contrato.status not in ('aguardando_assinatura', 'pendente') then
    raise exception 'Este contrato não está disponível para assinatura.';
  end if;

  update public.clientes
  set nome = p_cliente_dados->>'nome',
      cpf = p_cliente_dados->>'cpf',
      rg = nullif(p_cliente_dados->>'rg', ''),
      email = coalesce(nullif(p_cliente_dados->>'email', ''), email),
      whatsapp = coalesce(nullif(p_cliente_dados->>'whatsapp', ''), whatsapp),
      endereco = nullif(p_cliente_dados->>'endereco', ''),
      instagram = nullif(p_cliente_dados->>'instagram', ''),
      cep = nullif(p_cliente_dados->>'cep', ''),
      numero_endereco = nullif(p_cliente_dados->>'numero_endereco', ''),
      complemento = nullif(p_cliente_dados->>'complemento', ''),
      bairro = nullif(p_cliente_dados->>'bairro', ''),
      cidade = nullif(p_cliente_dados->>'cidade', ''),
      estado = nullif(p_cliente_dados->>'estado', '')
  where id = v_contrato.cliente_id
  returning id into v_cliente_id;

  if v_cliente_id is null then
    raise exception 'Cliente vinculado ao contrato não encontrado.';
  end if;

  return true;
end;
$$;

-- (create or replace mantém os grants já definidos nas migrations anteriores)

-- 4. Criação de contrato atômica ---------------------------------------
-- Antes o navegador fazia 4 gravações separadas; se uma falhava, sobravam
-- cliente/contrato sem agenda ou sem financeiro. Agora é tudo ou nada.
-- Roda com as permissões do usuário logado (RLS continua valendo).
create or replace function public.criar_contrato_integrado(p_dados jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_cli jsonb := p_dados->'cliente';
  v_ctr jsonb := p_dados->'contrato';
  v_ag jsonb := p_dados->'agendamento';
  v_cliente_id uuid;
  v_contrato public.contratos%rowtype;
  v_agendamento_id uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.';
  end if;
  if coalesce(trim(v_cli->>'nome'), '') = '' then
    raise exception 'Informe o nome do cliente.';
  end if;
  if coalesce((v_ctr->>'valor_total')::numeric, 0) <= 0
    or coalesce((v_ctr->>'valor_sinal')::numeric, 0) < 0
    or coalesce((v_ctr->>'valor_sinal')::numeric, 0) > (v_ctr->>'valor_total')::numeric then
    raise exception 'Confira os valores: o sinal deve estar entre zero e o valor total.';
  end if;

  insert into public.clientes (user_id, nome, whatsapp, email, origem, cpf, rg, endereco)
  values (
    v_user,
    trim(v_cli->>'nome'),
    nullif(v_cli->>'whatsapp', ''),
    nullif(v_cli->>'email', ''),
    coalesce(nullif(v_cli->>'origem', ''), 'Instagram'),
    nullif(v_cli->>'cpf', ''),
    nullif(v_cli->>'rg', ''),
    nullif(v_cli->>'endereco', '')
  )
  returning id into v_cliente_id;

  insert into public.contratos (
    user_id, cliente_id, titulo_projeto, tipo_trabalho, valor_total, valor_sinal,
    vencimento_sinal, quantidade_parcelas, data_evento, horario_evento, local_evento,
    forma_pagamento, numero_contrato, template_id, texto_contrato_gerado,
    incluir_termo_imagem, texto_termo_imagem, conteudo_final, status
  ) values (
    v_user,
    v_cliente_id,
    v_ctr->>'titulo_projeto',
    v_ctr->>'tipo_trabalho',
    (v_ctr->>'valor_total')::numeric,
    coalesce((v_ctr->>'valor_sinal')::numeric, 0),
    nullif(v_ctr->>'vencimento_sinal', '')::date,
    greatest(1, coalesce((v_ctr->>'quantidade_parcelas')::integer, 1)),
    nullif(v_ctr->>'data_evento', '')::date,
    v_ctr->>'horario_evento',
    coalesce(v_ctr->>'local_evento', ''),
    coalesce(nullif(v_ctr->>'forma_pagamento', ''), 'Sinal e parcelas'),
    v_ctr->>'numero_contrato',
    nullif(v_ctr->>'template_id', '')::uuid,
    v_ctr->>'texto_contrato_gerado',
    coalesce((v_ctr->>'incluir_termo_imagem')::boolean, true),
    nullif(v_ctr->>'texto_termo_imagem', ''),
    v_ctr->>'conteudo_final',
    'aguardando_assinatura'
  )
  returning * into v_contrato;

  insert into public.agendamentos (
    user_id, contrato_id, cliente_id, titulo, tipo_trabalho, data_inicio, data_fim,
    localizacao, status, prioridade, checklist_equipamentos, equipe,
    observacoes_tecnicas, buffer_minutos
  ) values (
    v_user,
    v_contrato.id,
    v_cliente_id,
    v_ctr->>'titulo_projeto',
    v_ctr->>'tipo_trabalho',
    (v_ag->>'data_inicio')::timestamptz,
    (v_ag->>'data_fim')::timestamptz,
    coalesce(v_ctr->>'local_evento', ''),
    'pre_reserva',
    'media',
    '[]'::jsonb,
    '[]'::jsonb,
    null,
    0
  )
  returning id into v_agendamento_id;

  insert into public.lancamentos_financeiros (
    user_id, contrato_id, tipo, categoria, descricao, valor, data_vencimento, eh_sinal, status
  )
  select v_user, v_contrato.id, 'receita', l.categoria, l.descricao, l.valor,
         l.data_vencimento, coalesce(l.eh_sinal, false), 'pendente'
  from jsonb_to_recordset(coalesce(p_dados->'lancamentos', '[]'::jsonb)) as l(
    categoria text, descricao text, valor numeric, data_vencimento date, eh_sinal boolean
  );

  return jsonb_build_object(
    'contrato', to_jsonb(v_contrato),
    'agendamento_id', v_agendamento_id,
    'cliente_id', v_cliente_id
  );
end;
$$;

revoke all on function public.criar_contrato_integrado(jsonb) from public, anon;
grant execute on function public.criar_contrato_integrado(jsonb) to authenticated;

commit;

-- REPARO DA TABELA DE EQUIPE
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
