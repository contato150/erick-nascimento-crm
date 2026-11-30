alter table public.configuracoes_usuario
  add column if not exists regime_tributario text not null default 'mei',
  add column if not exists aliquota_imposto numeric(5, 2) not null default 6,
  add column if not exists pct_equipamentos numeric(5, 2) not null default 15,
  add column if not exists pct_caixa_livre numeric(5, 2) not null default 15,
  add column if not exists pct_operacional numeric(5, 2) not null default 13,
  add column if not exists pct_pro_labore numeric(5, 2) not null default 50;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_regime_tributario_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_regime_tributario_check
      check (regime_tributario in ('mei', 'simples', 'personalizado'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_aliquota_imposto_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_aliquota_imposto_check
      check (aliquota_imposto between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_equipamentos_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_equipamentos_check
      check (pct_equipamentos between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_caixa_livre_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_caixa_livre_check
      check (pct_caixa_livre between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_operacional_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_operacional_check
      check (pct_operacional between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_pro_labore_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_pro_labore_check
      check (pct_pro_labore between 0 and 100);
  end if;
end
$$;
