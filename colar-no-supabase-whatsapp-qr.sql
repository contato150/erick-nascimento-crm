-- Cole tudo no Supabase: SQL Editor > New query > Run.
-- Cria a tabela usada pela conexão do WhatsApp por QR Code.

-- WhatsApp por QR Code: endereço atual da ponte (programa que mantém a conexão do WhatsApp).
-- A ponte roda fora da Vercel e, quando usa o túnel gratuito da Cloudflare, o endereço muda
-- a cada reinício; ela mesma avisa o endereço novo ao CRM, que guarda aqui (uma linha só).
-- Só o servidor (service_role) lê e escreve. Pode rodar mais de uma vez sem estragar nada.

create table if not exists public.whatsapp_ponte (
  id smallint primary key default 1,
  url text not null,
  atualizado_em timestamptz not null default now(),
  constraint whatsapp_ponte_uma_linha check (id = 1),
  constraint whatsapp_ponte_url_https check (url ~ '^https://')
);

alter table public.whatsapp_ponte enable row level security;
revoke all on public.whatsapp_ponte from anon, authenticated;
grant all on public.whatsapp_ponte to service_role;
