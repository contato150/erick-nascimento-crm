alter table public.configuracoes_usuario
  add column if not exists pct_fixos_manual numeric,
  add column if not exists custo_km_moto numeric not null default 0.80,
  add column if not exists custo_km_carro numeric not null default 1.60,
  add column if not exists taxa_cliente_km_moto numeric not null default 1.80,
  add column if not exists taxa_cliente_km_carro numeric not null default 3.00,
  add column if not exists raio_isento_km numeric not null default 15;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_pct_fixos_manual_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_pct_fixos_manual_check
      check (pct_fixos_manual is null or pct_fixos_manual between 0 and 100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'configuracoes_usuario_logistica_nao_negativa_check'
      and conrelid = 'public.configuracoes_usuario'::regclass
  ) then
    alter table public.configuracoes_usuario
      add constraint configuracoes_usuario_logistica_nao_negativa_check
      check (
        custo_km_moto >= 0
        and custo_km_carro >= 0
        and taxa_cliente_km_moto >= 0
        and taxa_cliente_km_carro >= 0
        and raio_isento_km >= 0
      );
  end if;
end
$$;
