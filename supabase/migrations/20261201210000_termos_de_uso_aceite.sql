-- Registro do aceite dos Termos de Uso no primeiro acesso.
alter table public.configuracoes_usuario
  add column if not exists termos_aceitos_em timestamptz,
  add column if not exists termos_versao text;
