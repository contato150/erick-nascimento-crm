-- Proteção do processo de assinatura de contrato (revisão de 2026-12-17)
--
-- 1) A assinatura só pode ser feita pelo servidor do CRM (/api/contratos/assinar),
--    que confere o texto do contrato e registra IP e localização de verdade.
--    Antes, a função v2 podia ser chamada direto do navegador, pulando essas conferências.
revoke execute on function public.concluir_fechamento_contrato_v2(
  text, jsonb, text, text, text, text, boolean, boolean
) from public, anon, authenticated;
grant execute on function public.concluir_fechamento_contrato_v2(
  text, jsonb, text, text, text, text, boolean, boolean
) to service_role;

revoke execute on function public.concluir_fechamento_contrato(
  text, jsonb, text, text, text, text, boolean
) from public, anon, authenticated;

-- 2) Contrato assinado fica travado: ninguém (nem o próprio CRM) consegue trocar o texto,
--    o termo de imagem, a assinatura ou os dados do registro depois que o cliente assinou.
--    Continua sendo possível cancelar o contrato e mexer em pagamentos/despesas.
--    Os campos do registro (hash, localização...) podem ser preenchidos uma única vez,
--    logo na assinatura, e depois também ficam travados.
create or replace function public.proteger_contrato_assinado()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.status is distinct from 'assinado' then
    return new;
  end if;

  if new.status in ('aguardando_assinatura', 'pendente') then
    raise exception 'Este contrato já foi assinado e não pode voltar para "aguardando assinatura". Crie um novo contrato.';
  end if;

  if new.conteudo_final is distinct from old.conteudo_final
    or new.texto_contrato_gerado is distinct from old.texto_contrato_gerado
    or new.assinatura_base64 is distinct from old.assinatura_base64
    or new.assinado_em is distinct from old.assinado_em
    or new.assinado_ip is distinct from old.assinado_ip
    or new.assinado_user_agent is distinct from old.assinado_user_agent
    or new.token_assinatura is distinct from old.token_assinatura
    or new.incluir_termo_imagem is distinct from old.incluir_termo_imagem
    or new.texto_termo_imagem is distinct from old.texto_termo_imagem
    or new.termo_imagem_aceito is distinct from old.termo_imagem_aceito
    or (old.hash_sha256 is not null and new.hash_sha256 is distinct from old.hash_sha256)
    or (old.hash_documento is not null and new.hash_documento is distinct from old.hash_documento)
    or (old.assinado_nome is not null and new.assinado_nome is distinct from old.assinado_nome)
    or (old.assinado_documento is not null and new.assinado_documento is distinct from old.assinado_documento)
    or (old.assinado_localizacao is not null and new.assinado_localizacao is distinct from old.assinado_localizacao)
  then
    raise exception 'Este contrato já foi assinado: o texto, o termo de imagem e os dados da assinatura não podem ser alterados.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_proteger_contrato_assinado on public.contratos;
create trigger trg_proteger_contrato_assinado
  before update on public.contratos
  for each row
  execute function public.proteger_contrato_assinado();

notify pgrst, 'reload schema';
