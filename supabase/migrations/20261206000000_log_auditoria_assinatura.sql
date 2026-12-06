-- Log de auditoria das assinaturas (página de auditoria no fim do contrato assinado)
create extension if not exists pgcrypto with schema extensions;

alter table public.contratos
  add column if not exists assinado_localizacao text,
  add column if not exists assinado_nome text,
  add column if not exists assinado_documento text,
  add column if not exists hash_documento text;

-- Assinatura feita pelo servidor do CRM: o IP e a localização vêm do servidor, não do navegador.
create or replace function public.concluir_fechamento_contrato_v3(
  p_token text,
  p_cliente_dados jsonb,
  p_texto_final text,
  p_assinatura_base64 text,
  p_assinado_ip text,
  p_user_agent text,
  p_localizacao text,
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
  v_hash_documento text;
  v_localizacao text := nullif(trim(coalesce(p_localizacao, '')), '');
begin
  v_resultado := public.concluir_fechamento_contrato_v2(
    p_token, p_cliente_dados, p_texto_final, p_assinatura_base64,
    p_assinado_ip, p_user_agent,
    coalesce(p_aceitou_termo_imagem, false), coalesce(p_aceitou_lgpd, false)
  );

  select * into v_contrato from public.contratos where token_assinatura::text = p_token;
  if not found or v_contrato.status <> 'assinado' then
    raise exception 'Não foi possível confirmar a assinatura do contrato.';
  end if;

  v_hash_documento := encode(digest(convert_to(coalesce(v_contrato.conteudo_final, ''), 'UTF8'), 'sha256'), 'hex');

  update public.contratos
  set assinado_localizacao = v_localizacao,
      assinado_nome = nullif(trim(coalesce(p_cliente_dados->>'nome', '')), ''),
      assinado_documento = nullif(trim(coalesce(p_cliente_dados->>'cpf', '')), ''),
      hash_documento = v_hash_documento
  where id = v_contrato.id;

  update public.trilha_auditoria
  set dados = dados || jsonb_build_object(
    'localizacao', v_localizacao,
    'assinado_nome', p_cliente_dados->>'nome',
    'assinado_documento', p_cliente_dados->>'cpf',
    'hash_documento', v_hash_documento
  )
  where contrato_id = v_contrato.id and evento = 'contrato_assinado';

  return v_resultado;
end;
$$;

revoke all on function public.concluir_fechamento_contrato_v3(
  text, jsonb, text, text, text, text, text, boolean, boolean
) from public, anon, authenticated;
grant execute on function public.concluir_fechamento_contrato_v3(
  text, jsonb, text, text, text, text, text, boolean, boolean
) to service_role;

-- Dados da página de auditoria (só para contrato assinado; o link do contrato é a chave).
create or replace function public.obter_auditoria_assinatura(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $$
  select jsonb_build_object(
    'contrato_id', c.id,
    'numero_contrato', c.numero_contrato,
    'titulo_projeto', c.titulo_projeto,
    'criado_em', c.created_at,
    'assinado_em', c.assinado_em,
    'assinado_ip', c.assinado_ip,
    'assinado_localizacao', c.assinado_localizacao,
    'assinado_nome', coalesce(c.assinado_nome, cl.nome),
    'assinado_documento', coalesce(c.assinado_documento, cl.cpf),
    'hash_documento', coalesce(
      c.hash_documento,
      encode(digest(convert_to(coalesce(c.conteudo_final, ''), 'UTF8'), 'sha256'), 'hex')
    ),
    'contratada_nome', coalesce(nullif(trim(cfg.nome_produtora), ''), cfg.nome_estudio),
    'contratada_responsavel', cfg.nome_responsavel,
    'contratada_documento', cfg.documento_produtora
  )
  from public.contratos c
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.configuracoes_usuario cfg on cfg.user_id = c.user_id
  where c.token_assinatura::text = p_token
    and c.status = 'assinado'
  limit 1;
$$;

revoke all on function public.obter_auditoria_assinatura(text) from public;
grant execute on function public.obter_auditoria_assinatura(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
