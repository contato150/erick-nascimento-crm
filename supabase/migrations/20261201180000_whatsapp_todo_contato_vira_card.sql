-- Toda mensagem recebida pelo WhatsApp passa a virar um orçamento (card "Novo orçamento"
-- no funil), sem depender da chave "criar cards automaticamente".
-- 1) A função de captura sempre cria o card quando o telefone ainda não tem orçamento.
-- 2) Conversas antigas sem orçamento ganham um card agora (uma vez por telefone).
-- Requer a migração 20261201160000_whatsapp_raio_x.sql já aplicada.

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
  else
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


update public.configuracoes_usuario set whatsapp_criar_cards_auto = true
 where whatsapp_criar_cards_auto is distinct from true;

-- Conversas que já chegaram mas ficaram sem orçamento: cria o card (1 por telefone).
with sem_card as (
  select distinct on (c.user_id, public.normalizar_telefone(c.cliente_telefone))
         c.user_id,
         public.normalizar_telefone(c.cliente_telefone) as tel_norm,
         c.cliente_telefone,
         (select nullif(trim(x.cliente_nome), '') from public.conversas_whatsapp x
           where x.user_id = c.user_id
             and public.normalizar_telefone(x.cliente_telefone) = public.normalizar_telefone(c.cliente_telefone)
             and nullif(trim(x.cliente_nome), '') is not null
           order by x.created_at desc limit 1) as nome,
         min(c.created_at) over (partition by c.user_id, public.normalizar_telefone(c.cliente_telefone)) as primeira
    from public.conversas_whatsapp c
   where c.lead_id is null
     and public.normalizar_telefone(c.cliente_telefone) is not null
     and not exists (
       select 1 from public.orcamentos_leads l
        where l.user_id = c.user_id
          and l.telefone_normalizado = public.normalizar_telefone(c.cliente_telefone))
   order by c.user_id, public.normalizar_telefone(c.cliente_telefone), c.created_at desc
)
insert into public.orcamentos_leads (
  user_id, cliente_nome, cliente_telefone, tipo_trabalho, pacote_interesse,
  origem, valor_estimado, status, observacoes, created_at, updated_at
)
select user_id, coalesce(nome, 'Contato WhatsApp'), cliente_telefone, 'Não informado', '',
       'WhatsApp', 0, 'novo', 'Lead criado a partir de conversa antiga do WhatsApp.', primeira, now()
  from sem_card;

-- Liga as conversas soltas ao orçamento do mesmo telefone.
update public.conversas_whatsapp c
   set lead_id = l.id
  from (
    select distinct on (user_id, telefone_normalizado) id, user_id, telefone_normalizado
      from public.orcamentos_leads
     where telefone_normalizado is not null
     order by user_id, telefone_normalizado, updated_at desc nulls last, created_at desc
  ) l
 where c.lead_id is null
   and l.user_id = c.user_id
   and l.telefone_normalizado = public.normalizar_telefone(c.cliente_telefone);
