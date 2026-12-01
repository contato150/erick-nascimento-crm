-- CRM: SQL COMPLETO CORRIGIDO (v2) — 30/11 10:40
-- Copie TUDO deste arquivo (Cmd+A, Cmd+C) e rode UMA vez no SQL Editor.
begin;
-- >>> supabase/migrations/20261127000000_schema_base.sql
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
-- >>> supabase/migrations/20261128000000_agendamento_google_prioridade_equipe.sql
alter table public.agendamentos
  add column if not exists google_event_id text,
  add column if not exists prioridade text not null default 'media',
  add column if not exists checklist_equipamentos jsonb not null default '[]'::jsonb,
  add column if not exists equipe jsonb not null default '[]'::jsonb,
  add column if not exists observacoes_tecnicas text,
  add column if not exists buffer_minutos integer not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'agendamentos_prioridade_check'
      and conrelid = 'public.agendamentos'::regclass
  ) then
    alter table public.agendamentos
      add constraint agendamentos_prioridade_check
      check (prioridade in ('alta', 'media', 'baixa'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'agendamentos_buffer_minutos_check'
      and conrelid = 'public.agendamentos'::regclass
  ) then
    alter table public.agendamentos
      add constraint agendamentos_buffer_minutos_check
      check (buffer_minutos in (0, 30, 60, 120));
  end if;
end
$$;

create index if not exists agendamentos_user_google_event_id_idx
  on public.agendamentos (user_id, google_event_id)
  where google_event_id is not null;
-- >>> supabase/migrations/20261129000000_configuracoes_financeiras.sql
alter table public.configuracoes_usuario
  add column if not exists regime_tributario text not null default 'mei',
  add column if not exists aliquota_imposto numeric(5, 2) not null default 6,
  add column if not exists pct_equipamentos numeric(5, 2) not null default 15,
  add column if not exists pct_caixa_livre numeric(5, 2) not null default 15,
  add column if not exists pct_operacional numeric(5, 2) not null default 13,
  add column if not exists pct_pro_labore numeric(5, 2) not null default 50;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_regime_tributario_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_regime_tributario_check
      check (regime_tributario in ('mei', 'simples', 'personalizado'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_aliquota_imposto_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_aliquota_imposto_check
      check (aliquota_imposto between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_equipamentos_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_equipamentos_check
      check (pct_equipamentos between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_caixa_livre_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_caixa_livre_check
      check (pct_caixa_livre between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_operacional_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_operacional_check
      check (pct_operacional between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_pro_labore_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_pro_labore_check
      check (pct_pro_labore between 0 and 100);
  end if;
end
$$;
-- >>> supabase/migrations/20261129010000_custos_fixos_financeiros.sql
alter table public.configuracoes_usuario
  add column if not exists custos_fixos_mensais jsonb not null default
    '[{"id":"das-mei","nome":"DAS-MEI Serviços","valor":86.05,"categoria":"Imposto"},{"id":"adobe","nome":"Adobe","valor":130,"categoria":"Software"},{"id":"nuvem-galeria","nome":"Nuvem/Galeria","valor":60,"categoria":"Infraestrutura"}]'::jsonb,
  add column if not exists margem_seguranca_fixos integer not null default 100,
  add column if not exists destino_transbordo_fixos text not null default 'caixa_livre';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_margem_seguranca_fixos_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_margem_seguranca_fixos_check
      check (margem_seguranca_fixos in (70, 100));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_destino_transbordo_fixos_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_destino_transbordo_fixos_check
      check (destino_transbordo_fixos in ('caixa_livre', 'equipamentos'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_custos_fixos_mensais_array_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_custos_fixos_mensais_array_check
      check (jsonb_typeof(custos_fixos_mensais) = 'array');
  end if;
end
$$;
-- >>> supabase/migrations/20261129170000_logistica_custos_diretos.sql
alter table public.configuracoes_usuario
  add column if not exists pct_fixos_manual numeric,
  add column if not exists custo_km_moto numeric not null default 0.80,
  add column if not exists custo_km_carro numeric not null default 1.60,
  add column if not exists taxa_cliente_km_moto numeric not null default 1.80,
  add column if not exists taxa_cliente_km_carro numeric not null default 3.00,
  add column if not exists raio_isento_km numeric not null default 15;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_fixos_manual_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_fixos_manual_check
      check (pct_fixos_manual is null or pct_fixos_manual between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_logistica_nao_negativa_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_logistica_nao_negativa_check
      check (
        custo_km_moto >= 0
        and custo_km_carro >= 0
        and taxa_cliente_km_moto >= 0
        and taxa_cliente_km_carro >= 0
        and raio_isento_km >= 0
      );
  end if;
end
$$;
-- >>> supabase/migrations/20261129180000_contratos_inteligentes.sql
alter table public.configuracoes_usuario
  add column if not exists nome_produtora text not null default 'Erick Nascimento',
  add column if not exists documento_produtora text not null default '',
  add column if not exists endereco_produtora text not null default '',
  add column if not exists cidade_foro text not null default '',
  add column if not exists termo_imagem_padrao text not null default 'A CONTRATANTE autoriza, de forma gratuita e não exclusiva, o uso de sua imagem e voz captadas durante o serviço para divulgação do portfólio da CONTRATADA, em redes sociais, site e materiais institucionais. Esta autorização pode ser revogada por solicitação escrita para usos futuros, respeitados os materiais já publicados e a legislação aplicável.';

alter table public.clientes
  add column if not exists cpf text,
  add column if not exists rg text,
  add column if not exists endereco text,
  add column if not exists instagram text,
  add column if not exists cep text,
  add column if not exists numero_endereco text,
  add column if not exists complemento text,
  add column if not exists bairro text,
  add column if not exists cidade text,
  add column if not exists estado text;

alter table public.contratos
  add column if not exists numero_contrato text,
  add column if not exists template_id uuid,
  add column if not exists texto_contrato_gerado text,
  add column if not exists valor_sinal numeric(12, 2) not null default 0,
  add column if not exists data_evento date,
  add column if not exists horario_evento text,
  add column if not exists local_evento text,
  add column if not exists forma_pagamento text,
  add column if not exists incluir_termo_imagem boolean not null default false,
  add column if not exists texto_termo_imagem text,
  add column if not exists assinatura_base64 text,
  add column if not exists termo_imagem_aceito boolean not null default false;

create table if not exists public.templates_contrato (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  texto text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.templates_contrato enable row level security;

drop policy if exists templates_contrato_select_own on public.templates_contrato;
create policy templates_contrato_select_own
  on public.templates_contrato for select
  using (auth.uid() = user_id);

drop policy if exists templates_contrato_insert_own on public.templates_contrato;
create policy templates_contrato_insert_own
  on public.templates_contrato for insert
  with check (auth.uid() = user_id);

drop policy if exists templates_contrato_update_own on public.templates_contrato;
create policy templates_contrato_update_own
  on public.templates_contrato for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists templates_contrato_delete_own on public.templates_contrato;
create policy templates_contrato_delete_own
  on public.templates_contrato for delete
  using (auth.uid() = user_id);

create index if not exists templates_contrato_user_id_idx
  on public.templates_contrato (user_id, nome);

create or replace function public.obter_contrato_publico(p_token text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'contrato', jsonb_build_object(
      'id', c.id,
      'token_assinatura', c.token_assinatura,
      'numero_contrato', c.numero_contrato,
      'titulo_projeto', c.titulo_projeto,
      'tipo_trabalho', c.tipo_trabalho,
      'valor_total', c.valor_total,
      'valor_sinal', c.valor_sinal,
      'data_evento', c.data_evento,
      'horario_evento', c.horario_evento,
      'local_evento', c.local_evento,
      'forma_pagamento', c.forma_pagamento,
      'status', c.status,
      'conteudo_final', c.conteudo_final,
      'texto_contrato_gerado', c.texto_contrato_gerado,
      'incluir_termo_imagem', c.incluir_termo_imagem,
      'texto_termo_imagem', c.texto_termo_imagem,
      'assinatura_base64', c.assinatura_base64,
      'termo_imagem_aceito', c.termo_imagem_aceito,
      'assinado_em', c.assinado_em,
      'assinado_ip', c.assinado_ip,
      'assinado_user_agent', c.assinado_user_agent
    ),
    'cliente', jsonb_build_object(
      'nome', cl.nome,
      'cpf', cl.cpf,
      'rg', cl.rg,
      'email', cl.email,
      'whatsapp', cl.whatsapp,
      'endereco', cl.endereco,
      'instagram', cl.instagram,
      'cep', cl.cep,
      'numero_endereco', cl.numero_endereco,
      'complemento', cl.complemento,
      'bairro', cl.bairro,
      'cidade', cl.cidade,
      'estado', cl.estado
    ),
    'produtora', jsonb_build_object(
      'nome_produtora', cfg.nome_produtora,
      'documento_produtora', cfg.documento_produtora,
      'endereco_produtora', cfg.endereco_produtora,
      'cidade_foro', cfg.cidade_foro
    )
  )
  from public.contratos c
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.configuracoes_usuario cfg on cfg.user_id = c.user_id
  where c.token_assinatura::text = p_token
  limit 1;
$$;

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
  where token_assinatura::text = p_token
  for update;

  if not found then
    raise exception 'Contrato não encontrado.';
  end if;
  if v_contrato.status = 'assinado' then
    raise exception 'Este contrato já foi assinado.';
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

revoke all on function public.obter_contrato_publico(text) from public;
grant execute on function public.obter_contrato_publico(text) to anon, authenticated;
revoke all on function public.concluir_fechamento_contrato(text, jsonb, text, text, text, text, boolean) from public;
grant execute on function public.concluir_fechamento_contrato(text, jsonb, text, text, text, text, boolean) to anon, authenticated;
-- >>> supabase/migrations/20261129190000_dados_cliente_etapa_contrato.sql
alter table public.contratos
  add column if not exists quantidade_parcelas integer not null default 1,
  add column if not exists vencimento_sinal date;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'clientes'
    ) then
    alter publication supabase_realtime add table public.clientes;
  end if;
end
$$;

create or replace function public.obter_contrato_publico(p_token text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'contrato', jsonb_build_object(
      'id', c.id,
      'token_assinatura', c.token_assinatura,
      'numero_contrato', c.numero_contrato,
      'titulo_projeto', c.titulo_projeto,
      'tipo_trabalho', c.tipo_trabalho,
      'valor_total', c.valor_total,
      'valor_sinal', c.valor_sinal,
      'quantidade_parcelas', c.quantidade_parcelas,
      'vencimento_sinal', c.vencimento_sinal,
      'data_evento', c.data_evento,
      'horario_evento', c.horario_evento,
      'local_evento', c.local_evento,
      'forma_pagamento', c.forma_pagamento,
      'status', c.status,
      'conteudo_final', c.conteudo_final,
      'texto_contrato_gerado', c.texto_contrato_gerado,
      'incluir_termo_imagem', c.incluir_termo_imagem,
      'texto_termo_imagem', c.texto_termo_imagem,
      'assinatura_base64', c.assinatura_base64,
      'termo_imagem_aceito', c.termo_imagem_aceito,
      'assinado_em', c.assinado_em,
      'assinado_ip', c.assinado_ip,
      'assinado_user_agent', c.assinado_user_agent
    ),
    'cliente', jsonb_build_object(
      'nome', cl.nome,
      'cpf', cl.cpf,
      'rg', cl.rg,
      'email', cl.email,
      'whatsapp', cl.whatsapp,
      'endereco', cl.endereco,
      'instagram', cl.instagram,
      'cep', cl.cep,
      'numero_endereco', cl.numero_endereco,
      'complemento', cl.complemento,
      'bairro', cl.bairro,
      'cidade', cl.cidade,
      'estado', cl.estado
    ),
    'produtora', jsonb_build_object(
      'nome_produtora', cfg.nome_produtora,
      'documento_produtora', cfg.documento_produtora,
      'endereco_produtora', cfg.endereco_produtora,
      'cidade_foro', cfg.cidade_foro
    )
  )
  from public.contratos c
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.configuracoes_usuario cfg on cfg.user_id = c.user_id
  where c.token_assinatura::text = p_token
  limit 1;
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
  where token_assinatura::text = p_token
  for update;

  if not found then
    raise exception 'Contrato não encontrado.';
  end if;
  if v_contrato.status = 'assinado' then
    raise exception 'Este contrato já foi assinado.';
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

revoke all on function public.salvar_dados_cliente_fechamento(text, jsonb) from public;
grant execute on function public.salvar_dados_cliente_fechamento(text, jsonb) to anon, authenticated;
-- >>> supabase/migrations/20261129193000_editar_contrato_pendente.sql
update public.contratos c
set quantidade_parcelas = coalesce(nullif((
  select count(*)::integer
  from public.lancamentos_financeiros l
  where l.contrato_id = c.id
    and l.user_id = c.user_id
    and l.tipo = 'receita'
    and l.eh_sinal = false
    and l.categoria = 'Parcela'
), 0), 1),
vencimento_sinal = coalesce(
  c.vencimento_sinal,
  (
    select l.data_vencimento
    from public.lancamentos_financeiros l
    where l.contrato_id = c.id
      and l.user_id = c.user_id
      and l.eh_sinal = true
    order by l.data_vencimento
    limit 1
  )
);

create or replace function public.atualizar_contrato_pendente(
  p_contrato_id uuid,
  p_dados jsonb
)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_contrato public.contratos%rowtype;
  v_total numeric(12, 2);
  v_sinal numeric(12, 2);
  v_parcelas integer;
  v_parcelas_alvo integer;
  v_restante numeric(12, 2);
  v_valor_parcela numeric(12, 2);
  v_vencimento_sinal date;
  v_inicio timestamptz;
  v_fim timestamptz;
  v_timezone text;
  v_financeiro_alterado boolean;
  v_sinal_id uuid;
  v_lancamento record;
  v_indice integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.';
  end if;

  select * into v_contrato
  from public.contratos
  where id = p_contrato_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Contrato não encontrado para este usuário.';
  end if;
  if v_contrato.status not in ('aguardando_assinatura', 'pendente') then
    raise exception 'Somente contratos pendentes podem ser editados.';
  end if;

  v_total := (p_dados->>'valorTotal')::numeric;
  v_sinal := (p_dados->>'valorSinal')::numeric;
  v_parcelas := greatest(1, (p_dados->>'qtdParcelas')::integer);
  if v_total <= 0 or v_sinal < 0 or v_sinal > v_total then
    raise exception 'Confira os valores: o sinal deve estar entre zero e o valor total.';
  end if;
  if coalesce(p_dados->>'dataEvento', '') = ''
    or coalesce(p_dados->>'horaInicio', '') = ''
    or coalesce(p_dados->>'horaFim', '') = '' then
    raise exception 'Informe a data e os horários do trabalho.';
  end if;

  v_timezone := coalesce(nullif(p_dados->>'timeZone', ''), 'America/Maceio');
  v_inicio := ((p_dados->>'dataEvento')::date + (p_dados->>'horaInicio')::time) at time zone v_timezone;
  v_fim := ((p_dados->>'dataEvento')::date + (p_dados->>'horaFim')::time) at time zone v_timezone;
  v_vencimento_sinal := coalesce(nullif(p_dados->>'dataVencimentoSinal', '')::date, current_date);
  v_financeiro_alterado :=
    coalesce(v_contrato.valor_total, 0) is distinct from v_total
    or coalesce(v_contrato.valor_sinal, 0) is distinct from v_sinal
    or coalesce(v_contrato.quantidade_parcelas, 1) is distinct from v_parcelas
    or (
      v_sinal > 0
      and v_contrato.vencimento_sinal is distinct from v_vencimento_sinal
    );

  if v_financeiro_alterado and exists (
    select 1
    from public.lancamentos_financeiros
    where contrato_id = p_contrato_id
      and user_id = auth.uid()
      and status = 'pago'
  ) then
    raise exception 'Não é possível alterar valores ou parcelas depois de um pagamento registrado.';
  end if;

  update public.contratos
  set titulo_projeto = p_dados->>'tituloProjeto',
      tipo_trabalho = p_dados->>'tipoTrabalho',
      valor_total = v_total,
      valor_sinal = v_sinal,
      vencimento_sinal = v_vencimento_sinal,
      quantidade_parcelas = v_parcelas,
      data_evento = (p_dados->>'dataEvento')::date,
      horario_evento = (p_dados->>'horaInicio') || '–' || (p_dados->>'horaFim'),
      local_evento = coalesce(p_dados->>'localizacao', ''),
      forma_pagamento = coalesce(nullif(p_dados->>'formaPagamento', ''), 'Sinal e parcelas'),
      template_id = nullif(p_dados->>'templateId', '')::uuid,
      conteudo_final = p_dados->>'conteudoFinal',
      texto_contrato_gerado = p_dados->>'textoContratoGerado'
  where id = p_contrato_id
    and user_id = auth.uid()
    and status in ('aguardando_assinatura', 'pendente');

  update public.agendamentos
  set titulo = p_dados->>'tituloProjeto',
      tipo_trabalho = p_dados->>'tipoTrabalho',
      data_inicio = v_inicio,
      data_fim = v_fim,
      localizacao = coalesce(p_dados->>'localizacao', '')
  where contrato_id = p_contrato_id
    and user_id = auth.uid();

  if v_financeiro_alterado then
    if v_sinal > 0 then
      select id into v_sinal_id
      from public.lancamentos_financeiros
      where contrato_id = p_contrato_id
        and user_id = auth.uid()
        and eh_sinal = true
      order by data_vencimento
      limit 1
      for update;

      if v_sinal_id is null then
        insert into public.lancamentos_financeiros (
          user_id, contrato_id, tipo, categoria, descricao, valor,
          data_vencimento, eh_sinal, status
        ) values (
          auth.uid(), p_contrato_id, 'receita', 'Sinal',
          'Sinal - ' || (p_dados->>'tituloProjeto'), v_sinal,
          v_vencimento_sinal, true, 'pendente'
        );
      else
        update public.lancamentos_financeiros
        set descricao = 'Sinal - ' || (p_dados->>'tituloProjeto'),
            valor = v_sinal,
            data_vencimento = v_vencimento_sinal
        where id = v_sinal_id
          and user_id = auth.uid()
          and status = 'pendente';
      end if;
    else
      delete from public.lancamentos_financeiros
      where contrato_id = p_contrato_id
        and user_id = auth.uid()
        and eh_sinal = true
        and status = 'pendente';
    end if;

    v_restante := greatest(0, v_total - v_sinal);
    v_parcelas_alvo := case when v_restante > 0 then v_parcelas else 0 end;
    v_valor_parcela := case
      when v_parcelas_alvo > 0 then round(v_restante / v_parcelas_alvo, 2)
      else 0
    end;

    for v_lancamento in
      select id
      from public.lancamentos_financeiros
      where contrato_id = p_contrato_id
        and user_id = auth.uid()
        and tipo = 'receita'
        and eh_sinal = false
        and categoria = 'Parcela'
        and status = 'pendente'
      order by data_vencimento, id
      for update
    loop
      v_indice := v_indice + 1;
      if v_indice <= v_parcelas_alvo then
        update public.lancamentos_financeiros
        set descricao = format('Parcela %s/%s - %s', v_indice, v_parcelas_alvo, p_dados->>'tituloProjeto'),
            valor = v_valor_parcela
        where id = v_lancamento.id
          and user_id = auth.uid();
      else
        delete from public.lancamentos_financeiros
        where id = v_lancamento.id
          and user_id = auth.uid();
      end if;
    end loop;

    while v_indice < v_parcelas_alvo loop
      v_indice := v_indice + 1;
      insert into public.lancamentos_financeiros (
        user_id, contrato_id, tipo, categoria, descricao, valor,
        data_vencimento, eh_sinal, status
      ) values (
        auth.uid(), p_contrato_id, 'receita', 'Parcela',
        format('Parcela %s/%s - %s', v_indice, v_parcelas_alvo, p_dados->>'tituloProjeto'),
        v_valor_parcela, (current_date + make_interval(months => v_indice))::date,
        false, 'pendente'
      );
    end loop;
  end if;

  return true;
end;
$$;

revoke all on function public.atualizar_contrato_pendente(uuid, jsonb) from public;
grant execute on function public.atualizar_contrato_pendente(uuid, jsonb) to authenticated;
-- >>> supabase/migrations/20261129200000_integracoes_webhooks.sql
create table if not exists public.orcamentos_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cliente_nome text not null,
  cliente_telefone text not null default '',
  cliente_email text,
  tipo_trabalho text not null default 'Não informado',
  pacote_interesse text not null default '',
  origem text not null default 'Outro',
  valor_estimado numeric(12, 2) not null default 0,
  status text not null default 'novo',
  motivo_perda text,
  etapa_perda text,
  data_evento date,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orcamentos_leads
  add column if not exists cliente_email text,
  add column if not exists data_evento date,
  add column if not exists observacoes text;

alter table public.orcamentos_leads enable row level security;

drop policy if exists orcamentos_leads_select_own on public.orcamentos_leads;
create policy orcamentos_leads_select_own
  on public.orcamentos_leads for select
  using (auth.uid() = user_id);

drop policy if exists orcamentos_leads_insert_own on public.orcamentos_leads;
create policy orcamentos_leads_insert_own
  on public.orcamentos_leads for insert
  with check (auth.uid() = user_id);

drop policy if exists orcamentos_leads_update_own on public.orcamentos_leads;
create policy orcamentos_leads_update_own
  on public.orcamentos_leads for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists orcamentos_leads_delete_own on public.orcamentos_leads;
create policy orcamentos_leads_delete_own
  on public.orcamentos_leads for delete
  using (auth.uid() = user_id);

create index if not exists orcamentos_leads_user_phone_updated_idx
  on public.orcamentos_leads (user_id, cliente_telefone, updated_at desc);

alter table public.configuracoes_usuario
  add column if not exists whatsapp_conectado boolean not null default false,
  add column if not exists whatsapp_criar_cards_auto boolean not null default true,
  add column if not exists whatsapp_instancia_nome text not null default '',
  add column if not exists whatsapp_webhook_token text,
  add column if not exists assistente_api_token text;

create unique index if not exists configuracoes_whatsapp_webhook_token_idx
  on public.configuracoes_usuario (whatsapp_webhook_token)
  where whatsapp_webhook_token is not null;

create table if not exists public.webhooks_formularios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  token text not null unique,
  origem text not null,
  especialidade_padrao text not null default '',
  ativo boolean not null default true,
  total_envios integer not null default 0,
  ultimo_envio_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A tabela pode já existir sem updated_at (estrutura antiga).
alter table public.webhooks_formularios
  add column if not exists updated_at timestamptz not null default now();

alter table public.webhooks_formularios enable row level security;

drop policy if exists webhooks_formularios_select_own on public.webhooks_formularios;
create policy webhooks_formularios_select_own
  on public.webhooks_formularios for select
  using (auth.uid() = user_id);

drop policy if exists webhooks_formularios_insert_own on public.webhooks_formularios;
create policy webhooks_formularios_insert_own
  on public.webhooks_formularios for insert
  with check (auth.uid() = user_id);

drop policy if exists webhooks_formularios_update_own on public.webhooks_formularios;
create policy webhooks_formularios_update_own
  on public.webhooks_formularios for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists webhooks_formularios_delete_own on public.webhooks_formularios;
create policy webhooks_formularios_delete_own
  on public.webhooks_formularios for delete
  using (auth.uid() = user_id);

create index if not exists webhooks_formularios_user_created_idx
  on public.webhooks_formularios (user_id, created_at desc);

grant select, insert, update, delete on public.webhooks_formularios to authenticated;
grant all on public.webhooks_formularios to service_role;

create table if not exists public.conversas_whatsapp (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid references public.orcamentos_leads(id) on delete set null,
  provider_message_id text,
  cliente_nome text,
  cliente_telefone text not null,
  mensagem text not null,
  tipo_trabalho text,
  pacote_interesse text,
  data_evento date,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- A tabela pode já existir com uma estrutura antiga (contato_nome, mensagens...).
-- Garante as colunas usadas pelo webhook e libera NOT NULL das colunas antigas.
alter table public.conversas_whatsapp
  add column if not exists lead_id uuid references public.orcamentos_leads(id) on delete set null,
  add column if not exists provider_message_id text,
  add column if not exists cliente_nome text,
  add column if not exists cliente_telefone text,
  add column if not exists mensagem text,
  add column if not exists tipo_trabalho text,
  add column if not exists pacote_interesse text,
  add column if not exists data_evento date,
  add column if not exists payload jsonb not null default '{}'::jsonb;

do $$
declare
  r record;
begin
  for r in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'conversas_whatsapp'
      and is_nullable = 'NO'
      and column_default is null
      and column_name not in ('id', 'user_id')
  loop
    execute format('alter table public.conversas_whatsapp alter column %I drop not null', r.column_name);
  end loop;
end
$$;

alter table public.conversas_whatsapp enable row level security;

drop policy if exists conversas_whatsapp_select_own on public.conversas_whatsapp;
create policy conversas_whatsapp_select_own
  on public.conversas_whatsapp for select
  using (auth.uid() = user_id);

create unique index if not exists conversas_whatsapp_provider_message_idx
  on public.conversas_whatsapp (user_id, provider_message_id)
  where provider_message_id is not null;

create index if not exists conversas_whatsapp_user_created_idx
  on public.conversas_whatsapp (user_id, created_at desc);

grant select on public.conversas_whatsapp to authenticated;
grant all on public.conversas_whatsapp to service_role;

grant select, insert, update, delete on public.orcamentos_leads to authenticated;
grant all on public.orcamentos_leads to service_role;

create or replace function public.capturar_lead_formulario(
  p_token text,
  p_lead jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_webhook public.webhooks_formularios%rowtype;
  v_lead_id uuid;
begin
  select * into v_webhook
  from public.webhooks_formularios
  where token = p_token and ativo = true
  for update;

  if not found then
    raise exception 'Webhook inexistente ou inativo.';
  end if;

  insert into public.orcamentos_leads (
    user_id,
    cliente_nome,
    cliente_telefone,
    cliente_email,
    tipo_trabalho,
    pacote_interesse,
    origem,
    valor_estimado,
    status,
    data_evento,
    observacoes
  ) values (
    v_webhook.user_id,
    coalesce(nullif(trim(p_lead->>'cliente_nome'), ''), 'Lead do formulário'),
    coalesce(nullif(trim(p_lead->>'cliente_telefone'), ''), ''),
    nullif(trim(p_lead->>'cliente_email'), ''),
    coalesce(nullif(trim(p_lead->>'tipo_trabalho'), ''), nullif(trim(v_webhook.especialidade_padrao), ''), 'Não informado'),
    coalesce(nullif(trim(p_lead->>'pacote_interesse'), ''), ''),
    v_webhook.origem,
    coalesce(nullif(p_lead->>'valor_estimado', '')::numeric, 0),
    'novo',
    nullif(p_lead->>'data_evento', '')::date,
    nullif(trim(p_lead->>'observacoes'), '')
  )
  returning id into v_lead_id;

  update public.webhooks_formularios
  set total_envios = total_envios + 1,
      ultimo_envio_em = now(),
      updated_at = now()
  where id = v_webhook.id;

  return jsonb_build_object('leadId', v_lead_id, 'origem', v_webhook.origem);
end;
$$;

create or replace function public.capturar_mensagem_whatsapp(
  p_user_id uuid,
  p_token text,
  p_mensagem jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_config public.configuracoes_usuario%rowtype;
  v_lead_id uuid;
  v_conversa_id uuid;
  v_provider_message_id text;
  v_telefone text;
  v_nome text;
  v_mensagem text;
  v_tipo text;
  v_pacote text;
  v_data_evento date;
begin
  select * into v_config
  from public.configuracoes_usuario
  where user_id = p_user_id
    and whatsapp_webhook_token = p_token
  for update;

  if not found or not coalesce(v_config.whatsapp_conectado, false) then
    raise exception 'Webhook do WhatsApp não conectado.';
  end if;

  v_provider_message_id := nullif(trim(p_mensagem->>'provider_message_id'), '');
  v_telefone := nullif(trim(p_mensagem->>'cliente_telefone'), '');
  v_nome := nullif(trim(p_mensagem->>'cliente_nome'), '');
  v_mensagem := nullif(trim(p_mensagem->>'mensagem'), '');
  v_tipo := nullif(trim(p_mensagem->>'tipo_trabalho'), '');
  v_pacote := nullif(trim(p_mensagem->>'pacote_interesse'), '');
  v_data_evento := nullif(p_mensagem->>'data_evento', '')::date;

  if v_telefone is null or v_mensagem is null then
    raise exception 'Telefone e conteúdo da mensagem são obrigatórios.';
  end if;

  if v_provider_message_id is not null then
    select id, lead_id into v_conversa_id, v_lead_id
    from public.conversas_whatsapp
    where user_id = p_user_id and provider_message_id = v_provider_message_id;
    if found then
      return jsonb_build_object(
        'duplicate', true,
        'conversationId', v_conversa_id,
        'leadId', v_lead_id
      );
    end if;
  end if;

  if coalesce(v_config.whatsapp_criar_cards_auto, true) then
    select id into v_lead_id
    from public.orcamentos_leads
    where user_id = p_user_id
      and regexp_replace(cliente_telefone, '[^0-9]', '', 'g') = regexp_replace(v_telefone, '[^0-9]', '', 'g')
      and lower(status) not in ('fechado', 'assinado', 'ganho', 'perdido', 'cancelado')
    order by updated_at desc nulls last, created_at desc
    limit 1
    for update;

    if v_lead_id is not null then
      update public.orcamentos_leads
      set cliente_nome = coalesce(v_nome, cliente_nome),
          tipo_trabalho = coalesce(v_tipo, tipo_trabalho),
          pacote_interesse = coalesce(v_pacote, pacote_interesse),
          data_evento = coalesce(v_data_evento, data_evento),
          updated_at = now()
      where id = v_lead_id and user_id = p_user_id;
    else
      insert into public.orcamentos_leads (
        user_id,
        cliente_nome,
        cliente_telefone,
        tipo_trabalho,
        pacote_interesse,
        origem,
        valor_estimado,
        status,
        data_evento,
        observacoes
      ) values (
        p_user_id,
        coalesce(v_nome, 'Contato WhatsApp'),
        v_telefone,
        coalesce(v_tipo, 'Não informado'),
        coalesce(v_pacote, ''),
        'WhatsApp',
        0,
        'novo',
        v_data_evento,
        'Lead criado automaticamente a partir de uma mensagem recebida.'
      )
      returning id into v_lead_id;
    end if;
  end if;

  insert into public.conversas_whatsapp (
    user_id,
    lead_id,
    provider_message_id,
    cliente_nome,
    cliente_telefone,
    mensagem,
    tipo_trabalho,
    pacote_interesse,
    data_evento,
    payload
  ) values (
    p_user_id,
    v_lead_id,
    v_provider_message_id,
    v_nome,
    v_telefone,
    v_mensagem,
    v_tipo,
    v_pacote,
    v_data_evento,
    coalesce(p_mensagem->'payload', '{}'::jsonb)
  )
  returning id into v_conversa_id;

  return jsonb_build_object(
    'duplicate', false,
    'conversationId', v_conversa_id,
    'leadId', v_lead_id
  );
end;
$$;

revoke all on function public.capturar_lead_formulario(text, jsonb) from public, anon, authenticated;
grant execute on function public.capturar_lead_formulario(text, jsonb) to service_role;

revoke all on function public.capturar_mensagem_whatsapp(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.capturar_mensagem_whatsapp(uuid, text, jsonb) to service_role;
-- >>> supabase/migrations/20261130000000_contrato_assinatura_v2.sql
create extension if not exists pgcrypto with schema extensions;

alter table public.contratos
  add column if not exists hash_sha256 text,
  add column if not exists lgpd_aceito boolean not null default false,
  add column if not exists lgpd_aceito_em timestamptz;

create table if not exists public.trilha_auditoria (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contrato_id uuid not null references public.contratos(id) on delete cascade,
  evento text not null,
  hash_sha256 text not null,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

alter table public.trilha_auditoria enable row level security;

drop policy if exists trilha_auditoria_select_propria on public.trilha_auditoria;
create policy trilha_auditoria_select_propria
  on public.trilha_auditoria for select
  using (auth.uid() = user_id);

grant select on public.trilha_auditoria to authenticated;
grant all on public.trilha_auditoria to service_role;

create or replace function public.concluir_fechamento_contrato_v2(
  p_token text,
  p_cliente_dados jsonb,
  p_texto_final text,
  p_assinatura_base64 text,
  p_assinado_ip text,
  p_user_agent text,
  p_aceitou_termo_imagem boolean default false,
  p_aceitou_lgpd boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_resultado jsonb;
  v_contrato public.contratos%rowtype;
  v_documento jsonb;
  v_hash text;
  v_hash_assinatura text;
begin
  if not coalesce(p_aceitou_lgpd, false) then
    raise exception 'É necessário confirmar o aviso de privacidade e tratamento de dados.';
  end if;

  v_resultado := public.concluir_fechamento_contrato(
    p_token,
    p_cliente_dados,
    p_texto_final,
    p_assinatura_base64,
    p_assinado_ip,
    p_user_agent,
    coalesce(p_aceitou_termo_imagem, false)
  );

  select * into v_contrato
  from public.contratos
  where token_assinatura::text = p_token;

  if not found or v_contrato.status <> 'assinado' then
    raise exception 'Não foi possível confirmar a assinatura do contrato.';
  end if;

  v_hash_assinatura := encode(
    digest(convert_to(p_assinatura_base64, 'UTF8'), 'sha256'),
    'hex'
  );
  v_documento := jsonb_build_object(
    'contrato_id', v_contrato.id,
    'numero_contrato', v_contrato.numero_contrato,
    'texto_final', p_texto_final,
    'hash_assinatura', v_hash_assinatura,
    'dados_cliente', p_cliente_dados,
    'assinado_em', v_contrato.assinado_em,
    'assinado_ip', nullif(p_assinado_ip, ''),
    'user_agent', nullif(p_user_agent, ''),
    'termo_imagem_aceito', coalesce(p_aceitou_termo_imagem, false),
    'lgpd_aceito', true
  );
  v_hash := encode(digest(convert_to(v_documento::text, 'UTF8'), 'sha256'), 'hex');

  update public.contratos
  set hash_sha256 = v_hash,
      lgpd_aceito = true,
      lgpd_aceito_em = v_contrato.assinado_em
  where id = v_contrato.id;

  insert into public.trilha_auditoria (
    user_id,
    contrato_id,
    evento,
    hash_sha256,
    dados
  ) values (
    v_contrato.user_id,
    v_contrato.id,
    'contrato_assinado',
    v_hash,
    jsonb_build_object(
      'hash_assinatura', v_hash_assinatura,
      'assinado_em', v_contrato.assinado_em,
      'assinado_ip', nullif(p_assinado_ip, ''),
      'termo_imagem_aceito', coalesce(p_aceitou_termo_imagem, false),
      'lgpd_aceito', true
    )
  );

  return jsonb_set(
    jsonb_set(v_resultado, '{contrato,hash_sha256}', to_jsonb(v_hash), true),
    '{contrato,lgpd_aceito}',
    'true'::jsonb,
    true
  );
end;
$$;

revoke all on function public.concluir_fechamento_contrato(
  text, jsonb, text, text, text, text, boolean
) from public, anon, authenticated;
grant execute on function public.concluir_fechamento_contrato(
  text, jsonb, text, text, text, text, boolean
) to service_role;

revoke all on function public.concluir_fechamento_contrato_v2(
  text, jsonb, text, text, text, text, boolean, boolean
) from public;
grant execute on function public.concluir_fechamento_contrato_v2(
  text, jsonb, text, text, text, text, boolean, boolean
) to anon, authenticated, service_role;
-- >>> supabase/migrations/20261130120000_correcoes_integridade_seguranca.sql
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

-- A tabela pode já existir sem updated_at (estrutura antiga).
alter table public.trabalhos_edicao
  add column if not exists updated_at timestamptz not null default now();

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
  where token_assinatura::text = p_token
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
  where token_assinatura::text = p_token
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
notify pgrst, 'reload schema';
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
