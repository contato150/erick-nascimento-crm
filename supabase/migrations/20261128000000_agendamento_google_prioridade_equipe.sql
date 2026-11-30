alter table public.agendamentos
  add column if not exists google_event_id text,
  add column if not exists prioridade text not null default 'media',
  add column if not exists checklist_equipamentos jsonb not null default '[]'::jsonb,
  add column if not exists equipe jsonb not null default '[]'::jsonb,
  add column if not exists observacoes_tecnicas text,
  add column if not exists buffer_minutos integer not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'agendamentos_prioridade_check'
      and conrelid = 'public.agendamentos'::regclass
  ) then
    alter table public.agendamentos
      add constraint agendamentos_prioridade_check
      check (prioridade in ('alta', 'media', 'baixa'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'agendamentos_buffer_minutos_check'
      and conrelid = 'public.agendamentos'::regclass
  ) then
    alter table public.agendamentos
      add constraint agendamentos_buffer_minutos_check
      check (buffer_minutos in (0, 30, 60, 120));
  end if;
end
$$;

create index if not exists agendamentos_user_google_event_id_idx
  on public.agendamentos (user_id, google_event_id)
  where google_event_id is not null;
