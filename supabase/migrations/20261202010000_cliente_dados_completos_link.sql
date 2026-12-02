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
      'estado', cl.estado,
      'data_nascimento', cl.data_nascimento,
      'estado_civil', cl.estado_civil,
      'profissao', cl.profissao,
      'nacionalidade', cl.nacionalidade,
      'orgao_emissor_rg', cl.orgao_emissor_rg,
      'razao_social', cl.razao_social,
      'nome_fantasia', cl.nome_fantasia,
      'responsavel_nome', cl.responsavel_nome,
      'responsavel_cpf', cl.responsavel_cpf,
      'responsavel_cargo', cl.responsavel_cargo,
      'inscricao_estadual_municipal', cl.inscricao_estadual_municipal,
      'email_financeiro', cl.email_financeiro,
      'contato_emergencia_nome', cl.contato_emergencia_nome,
      'contato_emergencia_telefone', cl.contato_emergencia_telefone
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
      estado = nullif(p_cliente_dados->>'estado', ''),
      data_nascimento = coalesce(nullif(p_cliente_dados->>'data_nascimento', '')::date, data_nascimento),
      estado_civil = coalesce(nullif(p_cliente_dados->>'estado_civil', ''), estado_civil),
      profissao = coalesce(nullif(p_cliente_dados->>'profissao', ''), profissao),
      nacionalidade = coalesce(nullif(p_cliente_dados->>'nacionalidade', ''), nacionalidade),
      orgao_emissor_rg = coalesce(nullif(p_cliente_dados->>'orgao_emissor_rg', ''), orgao_emissor_rg),
      razao_social = coalesce(nullif(p_cliente_dados->>'razao_social', ''), razao_social),
      nome_fantasia = coalesce(nullif(p_cliente_dados->>'nome_fantasia', ''), nome_fantasia),
      responsavel_nome = coalesce(nullif(p_cliente_dados->>'responsavel_nome', ''), responsavel_nome),
      responsavel_cpf = coalesce(nullif(p_cliente_dados->>'responsavel_cpf', ''), responsavel_cpf),
      responsavel_cargo = coalesce(nullif(p_cliente_dados->>'responsavel_cargo', ''), responsavel_cargo),
      inscricao_estadual_municipal = coalesce(nullif(p_cliente_dados->>'inscricao_estadual_municipal', ''), inscricao_estadual_municipal),
      email_financeiro = coalesce(nullif(p_cliente_dados->>'email_financeiro', ''), email_financeiro),
      contato_emergencia_nome = coalesce(nullif(p_cliente_dados->>'contato_emergencia_nome', ''), contato_emergencia_nome),
      contato_emergencia_telefone = coalesce(nullif(p_cliente_dados->>'contato_emergencia_telefone', ''), contato_emergencia_telefone)
  where id = v_contrato.cliente_id
  returning id into v_cliente_id;
  if v_cliente_id is null then
    raise exception 'Cliente vinculado ao contrato não encontrado.';
  end if;
  return true;
end;
$$;
notify pgrst, 'reload schema';
