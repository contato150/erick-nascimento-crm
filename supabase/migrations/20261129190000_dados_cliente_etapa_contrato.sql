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
