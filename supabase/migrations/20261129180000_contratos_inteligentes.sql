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
