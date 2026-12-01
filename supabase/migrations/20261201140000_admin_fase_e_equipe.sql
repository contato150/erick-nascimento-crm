-- Fase E (parte 1): equipe da administração com níveis de acesso.
-- dono: tudo | suporte: links, modo suporte, derrubar sessões
-- financeiro: planos, somente leitura | leitura: só olha
-- Pode rodar mais de uma vez.

alter table public.crm_administradores
  add column if not exists papel text not null default 'dono',
  add column if not exists adicionado_por uuid,
  add column if not exists adicionado_em timestamptz not null default now();

alter table public.crm_administradores drop constraint if exists crm_administradores_papel_check;
alter table public.crm_administradores
  add constraint crm_administradores_papel_check check (papel in ('dono', 'suporte', 'financeiro', 'leitura'));

-- Nunca deixa o CRM sem nenhum dono.
create or replace function public.crm_administradores_manter_dono()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (tg_op = 'DELETE' and old.papel = 'dono') or (tg_op = 'UPDATE' and old.papel = 'dono' and new.papel <> 'dono') then
    if not exists (select 1 from public.crm_administradores where papel = 'dono' and user_id <> old.user_id) then
      raise exception 'O CRM precisa ter pelo menos um dono.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists crm_administradores_manter_dono on public.crm_administradores;
create trigger crm_administradores_manter_dono
  before update or delete on public.crm_administradores
  for each row execute function public.crm_administradores_manter_dono();

grant all on public.crm_administradores to service_role;

select user_id, papel from public.crm_administradores;
