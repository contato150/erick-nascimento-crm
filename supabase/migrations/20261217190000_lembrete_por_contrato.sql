-- Lembrete de assinatura escolhido contrato por contrato.
alter table public.contratos
  add column if not exists lembrete_ativo boolean not null default false,
  add column if not exists lembrete_ativado_em timestamptz;

notify pgrst, 'reload schema';
