alter table public.notas_fiscais add column if not exists enviada_ao_cliente_em timestamptz;
notify pgrst, 'reload schema';
