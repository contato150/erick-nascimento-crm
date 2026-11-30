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
