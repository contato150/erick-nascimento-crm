-- Receber dos clientes pelo Asaas (Pix, boleto ou cartão) com baixa automática.
-- Cada conta do CRM conecta a PRÓPRIA conta Asaas: as taxas saem da conta dela.
-- A chave da API fica cifrada (só o servidor lê). Pode rodar mais de uma vez.

create table if not exists public.asaas_conexoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chave_cifrada text not null,
  ambiente text not null default 'producao' check (ambiente in ('producao', 'sandbox')),
  webhook_id text,
  webhook_token_hash text not null,
  nome_conta text,
  conectado_em timestamptz not null default now()
);

alter table public.asaas_conexoes enable row level security;
revoke all on public.asaas_conexoes from anon, authenticated;
grant all on public.asaas_conexoes to service_role;

-- Cada parcela guarda a cobrança do Asaas ligada a ela.
alter table public.lancamentos_financeiros add column if not exists asaas_cobranca_id text;
alter table public.lancamentos_financeiros add column if not exists asaas_link text;
alter table public.lancamentos_financeiros add column if not exists asaas_status text;
create unique index if not exists lancamentos_asaas_cobranca_unica
  on public.lancamentos_financeiros (asaas_cobranca_id) where asaas_cobranca_id is not null;
