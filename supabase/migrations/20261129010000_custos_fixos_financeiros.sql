alter table public.configuracoes_usuario
  add column if not exists custos_fixos_mensais jsonb not null default
    '[{"id":"das-mei","nome":"DAS-MEI Serviços","valor":86.05,"categoria":"Imposto"},{"id":"adobe","nome":"Adobe","valor":130,"categoria":"Software"},{"id":"nuvem-galeria","nome":"Nuvem/Galeria","valor":60,"categoria":"Infraestrutura"}]'::jsonb,
  add column if not exists margem_seguranca_fixos integer not null default 100,
  add column if not exists destino_transbordo_fixos text not null default 'caixa_livre';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_margem_seguranca_fixos_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_margem_seguranca_fixos_check
      check (margem_seguranca_fixos in (70, 100));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_destino_transbordo_fixos_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_destino_transbordo_fixos_check
      check (destino_transbordo_fixos in ('caixa_livre', 'equipamentos'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_custos_fixos_mensais_array_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_custos_fixos_mensais_array_check
      check (jsonb_typeof(custos_fixos_mensais) = 'array');
  end if;
end
$$;
