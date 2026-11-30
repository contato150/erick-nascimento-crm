-- Caixa de entrada do WhatsApp (fase 2)
-- Guarda também as mensagens enviadas pelo CRM, marca lidas e liga o tempo real.
-- Seguro para rodar mais de uma vez.

alter table public.conversas_whatsapp
  add column if not exists direcao text not null default 'entrada',
  add column if not exists status_envio text,
  add column if not exists erro_envio text,
  add column if not exists lida_em timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'conversas_whatsapp_direcao_check'
  ) then
    alter table public.conversas_whatsapp
      add constraint conversas_whatsapp_direcao_check check (direcao in ('entrada', 'saida'));
  end if;
end
$$;

create index if not exists conversas_whatsapp_user_telefone_idx
  on public.conversas_whatsapp (user_id, cliente_telefone, created_at desc);

-- O dono pode marcar as próprias mensagens como lidas (só a coluna lida_em).
drop policy if exists conversas_whatsapp_update_own on public.conversas_whatsapp;
create policy conversas_whatsapp_update_own
  on public.conversas_whatsapp for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke update on public.conversas_whatsapp from authenticated;
grant update (lida_em) on public.conversas_whatsapp to authenticated;

-- Mensagens que o próprio Erick envia já nascem lidas.
update public.conversas_whatsapp
   set lida_em = coalesce(lida_em, created_at)
 where direcao = 'saida';

-- Só mensagem do CLIENTE conta como resposta no funil.
create or replace function public.orcamento_cliente_respondeu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if new.lead_id is null or coalesce(new.direcao, 'entrada') <> 'entrada' then
    return new;
  end if;

  select status into v_status from public.orcamentos_leads where id = new.lead_id;

  update public.orcamentos_leads
     set ultima_msg_cliente_em = coalesce(new.created_at, now()),
         status = case when status = 'follow_up' then 'proposta_enviada' else status end,
         etapa_desde = case when status = 'follow_up' then now() else etapa_desde end,
         proximo_followup_em = case when status = 'follow_up' then null else proximo_followup_em end
   where id = new.lead_id;

  if v_status = 'follow_up' then
    insert into public.orcamentos_historico (user_id, orcamento_id, de, para, origem, observacao)
    values (new.user_id, new.lead_id, 'follow_up', 'proposta_enviada', 'whatsapp', 'Cliente respondeu');
  end if;

  return new;
end;
$$;

revoke all on function public.orcamento_cliente_respondeu() from public, anon, authenticated;

-- Tempo real: a caixa de entrada recebe as mensagens novas na hora.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversas_whatsapp'
     ) then
    execute 'alter publication supabase_realtime add table public.conversas_whatsapp';
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orcamentos_leads'
     ) then
    execute 'alter publication supabase_realtime add table public.orcamentos_leads';
  end if;
end
$$;
