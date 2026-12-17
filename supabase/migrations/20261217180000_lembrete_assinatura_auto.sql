-- Lembrete automático de assinatura (WhatsApp por QR Code).
-- link_enviado_em: quando o link foi mandado ao cliente pelo CRM (só esses recebem lembrete).
-- lembrete_assinatura_qtd / _em: quantos lembretes automáticos já saíram e quando foi o último.
alter table public.contratos
  add column if not exists link_enviado_em timestamptz,
  add column if not exists lembrete_assinatura_qtd integer not null default 0,
  add column if not exists lembrete_assinatura_em timestamptz;

-- Chave liga/desliga por conta (começa desligada).
alter table public.configuracoes_usuario
  add column if not exists lembrete_assinatura_auto boolean not null default false;

notify pgrst, 'reload schema';
