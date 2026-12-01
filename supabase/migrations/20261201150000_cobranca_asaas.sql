-- Fase E (parte 2): cobrança automática da mensalidade pelo Asaas.
-- Pode rodar mais de uma vez.

alter table public.configuracoes_usuario
  add column if not exists asaas_cliente_id text,
  add column if not exists asaas_assinatura_id text,
  add column if not exists cobranca_ativa_em timestamptz;

create table if not exists public.cobrancas_asaas (
  id text primary key,                 -- id da cobrança no Asaas (pay_...)
  user_id uuid not null references auth.users(id) on delete cascade,
  assinatura_id text,
  valor numeric(10,2),
  vencimento date,
  status text not null,                -- PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED...
  forma text,                          -- PIX, BOLETO, CREDIT_CARD, UNDEFINED
  link text,                           -- página do Asaas para o cliente pagar
  pago_em date,
  atualizado_em timestamptz not null default now()
);

create index if not exists cobrancas_asaas_user_idx on public.cobrancas_asaas (user_id, vencimento desc);

alter table public.cobrancas_asaas enable row level security;

-- O cliente vê só as próprias faturas. Quem grava é o servidor.
drop policy if exists cobrancas_asaas_ver_proprias on public.cobrancas_asaas;
create policy cobrancas_asaas_ver_proprias on public.cobrancas_asaas
  for select to authenticated using (user_id = auth.uid());

revoke all on public.cobrancas_asaas from anon, authenticated;
grant select on public.cobrancas_asaas to authenticated;
grant all on public.cobrancas_asaas to service_role;

select count(*) as faturas from public.cobrancas_asaas;
