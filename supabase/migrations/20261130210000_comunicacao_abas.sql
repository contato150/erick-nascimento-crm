-- Comunicação ativa entre as abas
-- Liga cliente → orçamento → contrato → agenda / financeiro / edição e mantém tudo
-- sincronizado no banco. Só acrescenta colunas e funções: nada é apagado.
-- Seguro para rodar mais de uma vez.

-- 1. Telefone normalizado (mesma regra de digitosTelefone em src/lib/caixa-whatsapp.ts)
create or replace function public.normalizar_telefone(p text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if d like '55%' and length(d) in (12, 13) then
    d := substr(d, 3);
  end if;
  if length(d) = 10 and substr(d, 3, 1) ~ '[6-9]' then
    d := substr(d, 1, 2) || '9' || substr(d, 3);
  end if;
  if length(d) > 11 then
    d := right(d, 11);
  end if;
  return nullif(d, '');
end;
$$;

grant execute on function public.normalizar_telefone(text) to authenticated, service_role;

-- 2. Colunas de ligação
alter table public.clientes
  add column if not exists telefone_normalizado text
    generated always as (public.normalizar_telefone(whatsapp)) stored;

create index if not exists clientes_user_telefone_norm_idx
  on public.clientes (user_id, telefone_normalizado);

alter table public.orcamentos_leads
  add column if not exists telefone_normalizado text
    generated always as (public.normalizar_telefone(cliente_telefone)) stored,
  add column if not exists cliente_id uuid references public.clientes(id) on delete set null;

create index if not exists orcamentos_leads_user_telefone_norm_idx
  on public.orcamentos_leads (user_id, telefone_normalizado);

alter table public.contratos
  add column if not exists orcamento_id uuid references public.orcamentos_leads(id) on delete set null;

create index if not exists contratos_orcamento_idx on public.contratos (orcamento_id);

alter table public.configuracoes_usuario
  add column if not exists prazo_entrega_padrao_dias integer not null default 30;

-- 3. Mudança de etapa feita pelo próprio sistema (gatilhos). Não é chamada pela tela.
create or replace function public._orcamento_etapa_sistema(
  p_id uuid,
  p_status text,
  p_motivo text default null,
  p_origem text default 'contrato',
  p_observacao text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_atual public.orcamentos_leads%rowtype;
begin
  select * into v_atual from public.orcamentos_leads where id = p_id for update;
  if not found then
    return;
  end if;

  if lower(coalesce(v_atual.status, '')) = p_status then
    if p_observacao is not null then
      insert into public.orcamentos_historico (user_id, orcamento_id, de, para, origem, observacao)
      values (v_atual.user_id, p_id, v_atual.status, p_status, p_origem, p_observacao);
    end if;
    return;
  end if;

  update public.orcamentos_leads
     set status = p_status,
         etapa_desde = now(),
         motivo_perda = case when p_status = 'perdido' then coalesce(p_motivo, motivo_perda) else null end,
         etapa_perda = case when p_status = 'perdido' then v_atual.status else null end,
         proximo_followup_em = null,
         updated_at = now()
   where id = p_id;

  insert into public.orcamentos_historico (user_id, orcamento_id, de, para, origem, observacao)
  values (v_atual.user_id, p_id, v_atual.status, p_status, p_origem,
          coalesce(p_observacao, case when p_status = 'perdido' then p_motivo end));
end;
$$;

revoke all on function public._orcamento_etapa_sistema(uuid, text, text, text, text) from public, anon, authenticated;

-- 4. Criar contrato: reaproveita o cliente e liga o orçamento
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
  v_orcamento_id uuid := nullif(p_dados->>'orcamento_id', '')::uuid;
  v_tel text := public.normalizar_telefone(v_cli->>'whatsapp');
  v_email text := lower(nullif(trim(coalesce(v_cli->>'email', '')), ''));
  v_cliente_id uuid;
  v_cliente_reaproveitado boolean := false;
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

  if v_orcamento_id is not null and not exists (
    select 1 from public.orcamentos_leads where id = v_orcamento_id and user_id = v_user
  ) then
    v_orcamento_id := null;
  end if;

  -- Mesmo cliente = mesmo WhatsApp ou mesmo e-mail
  if v_tel is not null then
    select id into v_cliente_id from public.clientes
     where user_id = v_user and telefone_normalizado = v_tel
     order by created_at desc nulls last limit 1;
  end if;
  if v_cliente_id is null and v_email is not null then
    select id into v_cliente_id from public.clientes
     where user_id = v_user and lower(email) = v_email
     order by created_at desc nulls last limit 1;
  end if;

  if v_cliente_id is not null then
    v_cliente_reaproveitado := true;
    -- Só completa o que estava vazio; não apaga nada do cadastro
    update public.clientes
       set whatsapp = coalesce(nullif(whatsapp, ''), nullif(v_cli->>'whatsapp', '')),
           email = coalesce(nullif(email, ''), nullif(v_cli->>'email', '')),
           cpf = coalesce(nullif(cpf, ''), nullif(v_cli->>'cpf', '')),
           rg = coalesce(nullif(rg, ''), nullif(v_cli->>'rg', '')),
           endereco = coalesce(nullif(endereco, ''), nullif(v_cli->>'endereco', ''))
     where id = v_cliente_id;
  else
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
  end if;

  insert into public.contratos (
    user_id, cliente_id, orcamento_id, titulo_projeto, tipo_trabalho, valor_total, valor_sinal,
    vencimento_sinal, quantidade_parcelas, data_evento, horario_evento, local_evento,
    forma_pagamento, numero_contrato, template_id, texto_contrato_gerado,
    incluir_termo_imagem, texto_termo_imagem, conteudo_final, status
  ) values (
    v_user,
    v_cliente_id,
    v_orcamento_id,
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

  -- O orçamento de origem vai para "Contrato fechado" e fica ligado
  if v_orcamento_id is not null then
    update public.orcamentos_leads
       set contrato_id = v_contrato.id,
           cliente_id = v_cliente_id,
           valor_estimado = case when coalesce(valor_estimado, 0) = 0 then v_contrato.valor_total else valor_estimado end,
           data_evento = coalesce(v_contrato.data_evento, data_evento),
           updated_at = now()
     where id = v_orcamento_id;
    perform public.mover_orcamento_etapa(v_orcamento_id, 'fechado', null, null, 'contrato');
  end if;

  return jsonb_build_object(
    'contrato', to_jsonb(v_contrato),
    'agendamento_id', v_agendamento_id,
    'cliente_id', v_cliente_id,
    'cliente_reaproveitado', v_cliente_reaproveitado,
    'orcamento_id', v_orcamento_id
  );
end;
$$;

revoke all on function public.criar_contrato_integrado(jsonb) from public, anon;
grant execute on function public.criar_contrato_integrado(jsonb) to authenticated;

-- 5. Situação do contrato muda → orçamento, agenda e parcelas acompanham
create or replace function public.contrato_status_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orcamento uuid;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  v_orcamento := coalesce(
    new.orcamento_id,
    (select id from public.orcamentos_leads where contrato_id = new.id limit 1)
  );

  if new.status = 'assinado' then
    if v_orcamento is not null then
      perform public._orcamento_etapa_sistema(v_orcamento, 'fechado', null, 'contrato', 'Contrato assinado');
    end if;
  elsif new.status = 'cancelado' then
    update public.agendamentos
       set status = 'cancelado', updated_at = now()
     where contrato_id = new.id and status <> 'cancelado';
    update public.lancamentos_financeiros
       set status = 'cancelado'
     where contrato_id = new.id and tipo = 'receita' and status in ('pendente', 'atrasado');
    if v_orcamento is not null then
      perform public._orcamento_etapa_sistema(v_orcamento, 'perdido', 'Contrato cancelado', 'contrato', null);
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.contrato_status_sincronizar() from public, anon, authenticated;

drop trigger if exists trg_contrato_status_sincronizar on public.contratos;
create trigger trg_contrato_status_sincronizar
  after update of status on public.contratos
  for each row execute function public.contrato_status_sincronizar();

-- 6. Data do contrato muda → orçamento mostra a nova data
create or replace function public.contrato_data_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.data_evento is distinct from old.data_evento then
    update public.orcamentos_leads
       set data_evento = new.data_evento, updated_at = now()
     where (id = new.orcamento_id or contrato_id = new.id);
  end if;
  return new;
end;
$$;

revoke all on function public.contrato_data_sincronizar() from public, anon, authenticated;

drop trigger if exists trg_contrato_data_sincronizar on public.contratos;
create trigger trg_contrato_data_sincronizar
  after update of data_evento on public.contratos
  for each row execute function public.contrato_data_sincronizar();

-- 7. Contrato excluído → orçamento vai para "Não fechado"
create or replace function public.contrato_excluido_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orcamento uuid;
begin
  v_orcamento := coalesce(
    old.orcamento_id,
    (select id from public.orcamentos_leads where contrato_id = old.id limit 1)
  );
  if v_orcamento is not null then
    perform public._orcamento_etapa_sistema(v_orcamento, 'perdido', 'Contrato excluído', 'contrato', null);
  end if;
  return old;
end;
$$;

revoke all on function public.contrato_excluido_sincronizar() from public, anon, authenticated;

drop trigger if exists trg_contrato_excluido_sincronizar on public.contratos;
create trigger trg_contrato_excluido_sincronizar
  before delete on public.contratos
  for each row execute function public.contrato_excluido_sincronizar();

-- 8. Evento passou → trabalho entra em Edição (só eventos dos últimos 30 dias,
--    para não encher a Edição com trabalhos antigos já entregues)
create or replace function public.criar_trabalhos_edicao_pendentes()
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_prazo integer;
  v_qtd integer;
begin
  if v_user is null then
    return 0;
  end if;

  select coalesce(prazo_entrega_padrao_dias, 30) into v_prazo
    from public.configuracoes_usuario where user_id = v_user;
  v_prazo := coalesce(v_prazo, 30);

  insert into public.trabalhos_edicao (user_id, nome, tipo, etapa, contrato_id, prazo_entrega)
  select c.user_id,
         coalesce(nullif(c.titulo_projeto, ''), 'Trabalho'),
         coalesce(c.tipo_trabalho, ''),
         'backup',
         c.id,
         c.data_evento + v_prazo
    from public.contratos c
   where c.user_id = v_user
     and c.status = 'assinado'
     and c.data_evento is not null
     and c.data_evento < (now() at time zone 'America/Maceio')::date
     and c.data_evento >= (now() at time zone 'America/Maceio')::date - 30
     and not exists (select 1 from public.trabalhos_edicao t where t.contrato_id = c.id);

  get diagnostics v_qtd = row_count;

  -- Evento que já aconteceu fica como "realizado" na agenda
  update public.agendamentos a
     set status = 'realizado', updated_at = now()
   where a.user_id = v_user
     and a.status = 'confirmado'
     and a.data_fim < now()
     and a.contrato_id is not null;

  return v_qtd;
end;
$$;

revoke all on function public.criar_trabalhos_edicao_pendentes() from public, anon;
grant execute on function public.criar_trabalhos_edicao_pendentes() to authenticated;

-- 9. WhatsApp: casa o orçamento pelo telefone normalizado (não duplica card)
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
      and telefone_normalizado = public.normalizar_telefone(v_telefone)
      and lower(status) not in ('fechado', 'assinado', 'ganho', 'perdido', 'cancelado')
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
        'Lead criado automaticamente a partir de uma mensagem recebida.',
        (select id from public.clientes
          where user_id = p_user_id and telefone_normalizado = public.normalizar_telefone(v_telefone)
          order by created_at desc nulls last limit 1)
      )
      returning id into v_lead_id;
    end if;
  end if;

  insert into public.conversas_whatsapp (
    user_id, lead_id, provider_message_id, cliente_nome, cliente_telefone,
    mensagem, tipo_trabalho, pacote_interesse, data_evento, payload
  ) values (
    p_user_id, v_lead_id, v_provider_message_id, v_nome, v_telefone,
    v_mensagem, v_tipo, v_pacote, v_data_evento,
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

revoke all on function public.capturar_mensagem_whatsapp(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.capturar_mensagem_whatsapp(uuid, text, jsonb) to service_role;

-- 10. Tempo real para todas as abas
do $$
declare
  v_tabela text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach v_tabela in array array[
    'clientes', 'orcamentos_leads', 'contratos', 'agendamentos',
    'lancamentos_financeiros', 'trabalhos_edicao'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabela
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tabela);
    end if;
  end loop;
end
$$;
