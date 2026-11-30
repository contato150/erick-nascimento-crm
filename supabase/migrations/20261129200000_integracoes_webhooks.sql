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
