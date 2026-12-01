-- Avisos push (celular/computador) quando chega mensagem de WhatsApp, mesmo com o CRM fechado.
create table if not exists public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_inscricoes enable row level security;

drop policy if exists push_inscricoes_proprias on public.push_inscricoes;
create policy push_inscricoes_proprias on public.push_inscricoes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant all on public.push_inscricoes to service_role;
grant select, insert, delete on public.push_inscricoes to authenticated;
