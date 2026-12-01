-- Quem criou cada contrato (filtro "Criado por" na lista de contratos).
alter table public.contratos add column if not exists criado_por text;
update public.contratos c
set criado_por = coalesce(nullif(trim(u.nome_responsavel), ''), 'Titular')
from public.configuracoes_usuario u
where u.user_id = c.user_id and c.criado_por is null;
update public.contratos set criado_por = 'Titular' where criado_por is null;
