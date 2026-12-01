-- Mantém conversas_whatsapp no modelo de uma linha por mensagem usado pela Caixa.
-- A primeira linha de cada telefone guarda também um resumo JSONB para o Raio-X.

alter table public.conversas_whatsapp
  add column if not exists timestamp_mensagem timestamptz,
  add column if not exists mensagens jsonb,
  add column if not exists total_mensagens integer,
  add column if not exists ultima_mensagem_em timestamptz,
  add column if not exists tempo_primeira_resposta_min numeric,
  add column if not exists status_venda text not null default 'aberto',
  add column if not exists status_venda_em timestamptz,
  add column if not exists valor_fechado numeric(12, 2),
  add column if not exists motivo_perda text,
  add column if not exists etapa_venda text;

update public.conversas_whatsapp
   set timestamp_mensagem = coalesce(timestamp_mensagem, created_at, now())
 where timestamp_mensagem is null;

alter table public.conversas_whatsapp
  alter column timestamp_mensagem set default now(),
  alter column timestamp_mensagem set not null;

create index if not exists conversas_whatsapp_user_timestamp_idx
  on public.conversas_whatsapp (user_id, timestamp_mensagem desc);

with agregadas as (
  select
    user_id,
    public.normalizar_telefone(cliente_telefone) as telefone_normalizado,
    (array_agg(id order by timestamp_mensagem, created_at, id))[1] as conversa_raiz_id,
    jsonb_agg(
      jsonb_build_object(
        'autor', case when direcao = 'saida' then 'voce' else 'cliente' end,
        'texto', mensagem,
        'timestamp', timestamp_mensagem
      ) order by timestamp_mensagem, created_at, id
    ) filter (where direcao <> 'saida' or status_envio is distinct from 'falhou') as mensagens,
    count(*) filter (where direcao <> 'saida' or status_envio is distinct from 'falhou')::integer as total_mensagens,
    max(timestamp_mensagem) filter (where direcao <> 'saida' or status_envio is distinct from 'falhou') as ultima_mensagem_em
  from public.conversas_whatsapp
  where public.normalizar_telefone(cliente_telefone) is not null
  group by user_id, public.normalizar_telefone(cliente_telefone)
)
update public.conversas_whatsapp c
   set mensagens = a.mensagens,
       total_mensagens = a.total_mensagens,
       ultima_mensagem_em = a.ultima_mensagem_em
  from agregadas a
 where c.id = a.conversa_raiz_id;

create or replace function public.atualizar_resumo_conversa_whatsapp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_telefone_normalizado text;
begin
  v_telefone_normalizado := public.normalizar_telefone(new.cliente_telefone);
  if v_telefone_normalizado is null then
    return new;
  end if;

  with agregada as (
    select
      jsonb_agg(
        jsonb_build_object(
          'autor', case when direcao = 'saida' then 'voce' else 'cliente' end,
          'texto', mensagem,
          'timestamp', timestamp_mensagem
        ) order by timestamp_mensagem, created_at, id
      ) filter (where direcao <> 'saida' or status_envio is distinct from 'falhou') as mensagens,
      count(*) filter (where direcao <> 'saida' or status_envio is distinct from 'falhou')::integer as total_mensagens,
      max(timestamp_mensagem) filter (where direcao <> 'saida' or status_envio is distinct from 'falhou') as ultima_mensagem_em,
      (array_agg(id order by timestamp_mensagem, created_at, id))[1] as conversa_raiz_id
    from public.conversas_whatsapp
    where user_id = new.user_id
      and public.normalizar_telefone(cliente_telefone) = v_telefone_normalizado
  )
  update public.conversas_whatsapp c
     set mensagens = a.mensagens,
         total_mensagens = a.total_mensagens,
         ultima_mensagem_em = a.ultima_mensagem_em
    from agregada a
   where c.id = a.conversa_raiz_id;
  return new;
end;
$$;

drop trigger if exists conversas_whatsapp_resumo on public.conversas_whatsapp;
create trigger conversas_whatsapp_resumo
  after insert on public.conversas_whatsapp
  for each row execute function public.atualizar_resumo_conversa_whatsapp();

revoke all on function public.atualizar_resumo_conversa_whatsapp() from public, anon, authenticated;

create or replace function public.calcular_tempo_primeira_resposta_whatsapp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_telefone_normalizado text;
  v_primeira_entrada timestamptz;
  v_primeira_saida timestamptz;
begin
  v_telefone_normalizado := public.normalizar_telefone(new.cliente_telefone);
  if v_telefone_normalizado is null then
    return new;
  end if;

  select min(timestamp_mensagem) filter (where direcao = 'entrada')
    into v_primeira_entrada
    from public.conversas_whatsapp
   where user_id = new.user_id
     and public.normalizar_telefone(cliente_telefone) = v_telefone_normalizado;

  if v_primeira_entrada is not null then
    select min(timestamp_mensagem)
      into v_primeira_saida
      from public.conversas_whatsapp
     where user_id = new.user_id
       and public.normalizar_telefone(cliente_telefone) = v_telefone_normalizado
       and direcao = 'saida'
       and status_envio is distinct from 'falhou'
       and timestamp_mensagem >= v_primeira_entrada;
  end if;

  if v_primeira_entrada is not null and v_primeira_saida is not null then
    update public.conversas_whatsapp
       set tempo_primeira_resposta_min =
         extract(epoch from (v_primeira_saida - v_primeira_entrada)) / 60
     where id = (
       select id
         from public.conversas_whatsapp
        where user_id = new.user_id
          and public.normalizar_telefone(cliente_telefone) = v_telefone_normalizado
          and direcao = 'saida'
          and status_envio is distinct from 'falhou'
          and timestamp_mensagem = v_primeira_saida
        order by created_at
        limit 1
     );
  end if;
  return new;
end;
$$;

drop trigger if exists conversas_whatsapp_tempo_primeira_resposta on public.conversas_whatsapp;
create trigger conversas_whatsapp_tempo_primeira_resposta
  after insert on public.conversas_whatsapp
  for each row execute function public.calcular_tempo_primeira_resposta_whatsapp();

revoke all on function public.calcular_tempo_primeira_resposta_whatsapp() from public, anon, authenticated;

create or replace function public.registrar_data_status_conversa_whatsapp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status_venda is distinct from old.status_venda then
    new.status_venda_em := now();
  end if;
  return new;
end;
$$;

drop trigger if exists conversas_whatsapp_status_data on public.conversas_whatsapp;
create trigger conversas_whatsapp_status_data
  before update of status_venda on public.conversas_whatsapp
  for each row execute function public.registrar_data_status_conversa_whatsapp();

revoke all on function public.registrar_data_status_conversa_whatsapp() from public, anon, authenticated;

create or replace function public.sincronizar_contrato_conversa_whatsapp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_telefone_normalizado text;
begin
  if lower(coalesce(new.status, '')) like '%cancel%' then
    update public.conversas_whatsapp cw
       set status_venda = 'perdido',
           valor_fechado = null,
           motivo_perda = 'Contrato cancelado',
           etapa_venda = 'fechamento'
     where cw.user_id = new.user_id
       and (
         (new.orcamento_id is not null and cw.lead_id = new.orcamento_id)
         or exists (
           select 1
             from public.clientes cl
            where cl.id = new.cliente_id
              and cl.user_id = new.user_id
              and public.normalizar_telefone(cl.whatsapp) = public.normalizar_telefone(cw.cliente_telefone)
         )
       );
    return new;
  end if;
  if lower(coalesce(new.status, '')) <> 'assinado' then
    return new;
  end if;

  select public.normalizar_telefone(whatsapp)
    into v_telefone_normalizado
    from public.clientes
   where id = new.cliente_id and user_id = new.user_id;

  update public.conversas_whatsapp
     set status_venda = 'fechado',
         valor_fechado = new.valor_total
   where user_id = new.user_id
     and (
       (new.orcamento_id is not null and lead_id = new.orcamento_id)
       or (
         v_telefone_normalizado is not null
         and public.normalizar_telefone(cliente_telefone) = v_telefone_normalizado
       )
     );
  return new;
end;
$$;

drop trigger if exists contratos_sincronizar_conversa_whatsapp on public.contratos;
drop trigger if exists contratos_atualizar_conversa_whatsapp on public.contratos;
create trigger contratos_sincronizar_conversa_whatsapp
  after insert on public.contratos
  for each row execute function public.sincronizar_contrato_conversa_whatsapp();
create trigger contratos_atualizar_conversa_whatsapp
  after update of status, valor_total, cliente_id, orcamento_id on public.contratos
  for each row execute function public.sincronizar_contrato_conversa_whatsapp();

revoke all on function public.sincronizar_contrato_conversa_whatsapp() from public, anon, authenticated;

update public.conversas_whatsapp cw
   set status_venda = 'fechado',
       valor_fechado = (
         select c.valor_total
           from public.contratos c
           left join public.clientes cl on cl.id = c.cliente_id
          where c.user_id = cw.user_id
            and lower(c.status) = 'assinado'
            and (
              (cw.lead_id is not null and c.orcamento_id = cw.lead_id)
              or public.normalizar_telefone(cl.whatsapp) = public.normalizar_telefone(cw.cliente_telefone)
            )
          order by c.assinado_em desc nulls last, c.created_at desc
          limit 1
       )
 where exists (
   select 1
     from public.contratos c
     left join public.clientes cl on cl.id = c.cliente_id
    where c.user_id = cw.user_id
      and lower(c.status) = 'assinado'
      and (
        (cw.lead_id is not null and c.orcamento_id = cw.lead_id)
        or public.normalizar_telefone(cl.whatsapp) = public.normalizar_telefone(cw.cliente_telefone)
      )
 );

update public.conversas_whatsapp cw
   set status_venda_em = (
     select c.assinado_em
       from public.contratos c
       left join public.clientes cl on cl.id = c.cliente_id
      where c.user_id = cw.user_id
        and lower(c.status) = 'assinado'
        and (
          (cw.lead_id is not null and c.orcamento_id = cw.lead_id)
          or public.normalizar_telefone(cl.whatsapp) = public.normalizar_telefone(cw.cliente_telefone)
        )
      order by c.assinado_em desc nulls last, c.created_at desc
      limit 1
   )
 where cw.status_venda = 'fechado'
   and exists (
     select 1
       from public.contratos c
       left join public.clientes cl on cl.id = c.cliente_id
      where c.user_id = cw.user_id
        and lower(c.status) = 'assinado'
        and (
          (cw.lead_id is not null and c.orcamento_id = cw.lead_id)
          or public.normalizar_telefone(cl.whatsapp) = public.normalizar_telefone(cw.cliente_telefone)
        )
   );

grant update (
  status_venda,
  valor_fechado,
  motivo_perda,
  etapa_venda
) on public.conversas_whatsapp to authenticated;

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
  v_cliente_id uuid;
  v_conversa_id uuid;
  v_provider_message_id text;
  v_telefone text;
  v_telefone_normalizado text;
  v_nome text;
  v_mensagem text;
  v_tipo text;
  v_pacote text;
  v_data_evento date;
  v_direcao text;
  v_timestamp timestamptz;
  v_valor_fechado numeric;
  v_status_venda text := 'aberto';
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
  v_telefone_normalizado := public.normalizar_telefone(v_telefone);
  v_nome := nullif(trim(p_mensagem->>'cliente_nome'), '');
  v_mensagem := nullif(trim(p_mensagem->>'mensagem'), '');
  v_tipo := nullif(trim(p_mensagem->>'tipo_trabalho'), '');
  v_pacote := nullif(trim(p_mensagem->>'pacote_interesse'), '');
  v_direcao := case
    when lower(coalesce(p_mensagem->>'autor', '')) = 'voce'
      or lower(coalesce(p_mensagem->>'direcao', '')) in ('saida', 'outgoing', 'outbound')
      then 'saida'
    else 'entrada'
  end;
  v_timestamp := coalesce(nullif(p_mensagem->>'timestamp', '')::timestamptz, now());
  v_data_evento := nullif(p_mensagem->>'data_evento', '')::date;

  if v_telefone_normalizado is null or v_mensagem is null then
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

  select id, cliente_id into v_lead_id, v_cliente_id
  from public.orcamentos_leads
  where user_id = p_user_id
    and telefone_normalizado = v_telefone_normalizado
  order by updated_at desc nulls last, created_at desc
  limit 1
  for update;

  if v_lead_id is not null then
    update public.orcamentos_leads
       set cliente_nome = case
             when cliente_nome in ('', 'Contato WhatsApp') then coalesce(v_nome, cliente_nome)
             else cliente_nome end,
           tipo_trabalho = coalesce(v_tipo, tipo_trabalho),
           pacote_interesse = coalesce(v_pacote, pacote_interesse),
           data_evento = coalesce(v_data_evento, data_evento),
           updated_at = now()
     where id = v_lead_id and user_id = p_user_id;
  elsif coalesce(v_config.whatsapp_criar_cards_auto, true) then
    insert into public.orcamentos_leads (
      user_id, cliente_nome, cliente_telefone, tipo_trabalho, pacote_interesse,
      origem, valor_estimado, status, data_evento, observacoes, cliente_id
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
      case when lower(coalesce(p_mensagem->'payload'->>'raio_x_test', '')) in ('true', '1')
        then 'Lead criado pelo teste integrado do Raio-X.'
        else 'Lead criado automaticamente a partir de uma mensagem do WhatsApp.' end,
      (select id from public.clientes
        where user_id = p_user_id and telefone_normalizado = v_telefone_normalizado
        order by created_at desc nulls last limit 1)
    )
    returning id, cliente_id into v_lead_id, v_cliente_id;
  end if;

  if v_cliente_id is null and v_lead_id is not null then
    select cliente_id into v_cliente_id
      from public.orcamentos_leads
     where id = v_lead_id and user_id = p_user_id;
  end if;

  select c.valor_total
    into v_valor_fechado
    from public.contratos c
    left join public.clientes cl on cl.id = c.cliente_id
   where c.user_id = p_user_id
     and lower(c.status) = 'assinado'
     and (
       (v_lead_id is not null and c.orcamento_id = v_lead_id)
       or (v_cliente_id is not null and c.cliente_id = v_cliente_id)
       or public.normalizar_telefone(cl.whatsapp) = v_telefone_normalizado
     )
   order by c.assinado_em desc nulls last, c.created_at desc
   limit 1;

  if v_valor_fechado is not null then
    v_status_venda := 'fechado';
    if v_lead_id is not null then
      update public.orcamentos_leads
         set status = 'assinado',
             valor_estimado = v_valor_fechado,
             updated_at = now()
       where id = v_lead_id and user_id = p_user_id;
    end if;
  elsif v_lead_id is not null then
    select case
      when lower(status) in ('fechado', 'assinado', 'ganho', 'convertido') then 'fechado'
      when lower(status) in ('perdido', 'cancelado') then 'perdido'
      when lower(status) = 'follow_up' then 'follow_up'
      else 'aberto'
    end
      into v_status_venda
      from public.orcamentos_leads
     where id = v_lead_id and user_id = p_user_id;
  end if;

  insert into public.conversas_whatsapp (
    user_id, lead_id, provider_message_id, cliente_nome, cliente_telefone,
    mensagem, tipo_trabalho, pacote_interesse, data_evento, payload,
    direcao, status_envio, lida_em, created_at, timestamp_mensagem,
    status_venda, valor_fechado
  ) values (
    p_user_id, v_lead_id, v_provider_message_id, v_nome, v_telefone,
    v_mensagem, v_tipo, v_pacote, v_data_evento,
    coalesce(p_mensagem->'payload', '{}'::jsonb),
    v_direcao,
    case when v_direcao = 'saida' then 'enviada' else null end,
    case when v_direcao = 'saida' then v_timestamp else null end,
    v_timestamp,
    v_timestamp,
    v_status_venda,
    v_valor_fechado
  )
  returning id into v_conversa_id;

  return jsonb_build_object(
    'duplicate', false,
    'conversationId', v_conversa_id,
    'leadId', v_lead_id
  );
end;
$$;

revoke all on function public.capturar_mensagem_whatsapp(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.capturar_mensagem_whatsapp(uuid, text, jsonb) to service_role;
