-- Lembretes da agenda pelo WhatsApp (e aviso no celular).
-- lembretes_agenda: preferências de cada conta (uma linha por usuário).
-- lembretes_agenda_enviados: o que já foi avisado (evita mandar duas vezes) e texto do último aviso.

create table if not exists public.lembretes_agenda (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ativo boolean not null default false,
  telefone text,
  antecedencias integer[] not null default '{120,60}',
  resumo_noite boolean not null default true,
  hora_noite integer not null default 20 check (hora_noite between 0 and 23),
  resumo_manha boolean not null default true,
  hora_manha integer not null default 7 check (hora_manha between 0 and 23),
  fuso text not null default 'America/Maceio',
  atualizado_em timestamptz not null default now()
);
alter table public.lembretes_agenda enable row level security;
drop policy if exists lembretes_agenda_proprios on public.lembretes_agenda;
create policy lembretes_agenda_proprios on public.lembretes_agenda for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.lembretes_agenda to authenticated;
grant all on public.lembretes_agenda to service_role;

create table if not exists public.lembretes_agenda_enviados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  chave text not null,
  titulo text,
  corpo text,
  canal text,
  enviado_em timestamptz not null default now(),
  unique (user_id, chave)
);
create index if not exists lembretes_agenda_enviados_recentes on public.lembretes_agenda_enviados (user_id, enviado_em desc);
alter table public.lembretes_agenda_enviados enable row level security;
drop policy if exists lembretes_agenda_enviados_leitura on public.lembretes_agenda_enviados;
create policy lembretes_agenda_enviados_leitura on public.lembretes_agenda_enviados for select using (auth.uid() = user_id);
grant select on public.lembretes_agenda_enviados to authenticated;
grant all on public.lembretes_agenda_enviados to service_role;

notify pgrst, 'reload schema';
