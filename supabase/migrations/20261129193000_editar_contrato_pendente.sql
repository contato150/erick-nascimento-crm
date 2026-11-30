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
