-- Funil de orçamentos (fase 1)
-- Etapas guardadas em orcamentos_leads.status:
--   novo | em_atendimento | proposta_enviada | follow_up | fechado | perdido
-- Valores antigos ('aberto', etc.) continuam aparecendo em "Novos orçamentos".
-- Seguro para rodar mais de uma vez.

alter table public.orcamentos_leads
  add column if not exists posicao double precision not null default 0,
  add column if not exists etapa_desde timestamptz not null default now(),
  add column if not exists proximo_followup_em timestamptz,
  add column if not exists followups_enviados integer not null default 0,
  add column if not exists ultima_msg_cliente_em timestamptz,
  add column if not exists local_evento text,
  add column if not exists contrato_id uuid references public.contratos(id) on delete set null;

-- Quem já estava parado conta a partir da última atualização.
update public.orcamentos_leads
   set etapa_desde = coalesce(updated_at, created_at, now())
 where etapa_desde is null or etapa_desde > coalesce(updated_at, created_at, now());

create index if not exists orcamentos_leads_user_status_posicao_idx
  on public.orcamentos_leads (user_id, status, posicao);

create index if not exists orcamentos_leads_user_followup_idx
  on public.orcamentos_leads (user_id, proximo_followup_em)
  where proximo_followup_em is not null;

-- Histórico de mudanças de etapa
create table if not exists public.orcamentos_historico (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  orcamento_id uuid not null references public.orcamentos_leads(id) on delete cascade,
  de text,
  para text not null,
  origem text not null default 'manual',
  observacao text,
  created_at timestamptz not null default now()
);

alter table public.orcamentos_historico enable row level security;

drop policy if exists orcamentos_historico_select_own on public.orcamentos_historico;
create policy orcamentos_historico_select_own
  on public.orcamentos_historico for select
  using (auth.uid() = user_id);

drop policy if exists orcamentos_historico_insert_own on public.orcamentos_historico;
create policy orcamentos_historico_insert_own
  on public.orcamentos_historico for insert
  with check (auth.uid() = user_id);

create index if not exists orcamentos_historico_orcamento_idx
  on public.orcamentos_historico (orcamento_id, created_at desc);

grant select, insert on public.orcamentos_historico to authenticated;
grant all on public.orcamentos_historico to service_role;

-- Move um orçamento de etapa, guarda o histórico e agenda o follow-up.
create or replace function public.mover_orcamento_etapa(
  p_id uuid,
  p_status text,
  p_posicao double precision default null,
  p_motivo_perda text default null,
  p_origem text default 'manual'
)
returns public.orcamentos_leads
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_atual public.orcamentos_leads%rowtype;
  v_novo public.orcamentos_leads%rowtype;
  v_status text := lower(trim(coalesce(p_status, '')));
  v_mudou boolean;
begin
  if v_status not in ('novo', 'em_atendimento', 'proposta_enviada', 'follow_up', 'fechado', 'perdido') then
    raise exception 'Etapa inválida: %', p_status;
  end if;

  select * into v_atual
    from public.orcamentos_leads
   where id = p_id and user_id = auth.uid()
   for update;

  if not found then
    raise exception 'Orçamento não encontrado.';
  end if;

  if v_status = 'perdido' and nullif(trim(coalesce(p_motivo_perda, v_atual.motivo_perda, '')), '') is null then
    raise exception 'Informe o motivo da perda.';
  end if;

  v_mudou := lower(coalesce(v_atual.status, '')) <> v_status;

  update public.orcamentos_leads
     set status = v_status,
         posicao = coalesce(p_posicao, posicao),
         etapa_desde = case when v_mudou then now() else etapa_desde end,
         motivo_perda = case
           when v_status = 'perdido' then coalesce(nullif(trim(p_motivo_perda), ''), motivo_perda)
           else null end,
         etapa_perda = case
           when v_status = 'perdido' and v_mudou then v_atual.status
           when v_status = 'perdido' then etapa_perda
           else null end,
         proximo_followup_em = case
           when v_status in ('fechado', 'perdido', 'novo', 'em_atendimento') then null
           when v_mudou and v_status in ('proposta_enviada', 'follow_up') then now() + interval '2 days'
           else proximo_followup_em end,
         followups_enviados = case
           when v_mudou and v_status = 'proposta_enviada' then 0
           else followups_enviados end,
         updated_at = now()
   where id = p_id
   returning * into v_novo;

  if v_mudou then
    insert into public.orcamentos_historico (user_id, orcamento_id, de, para, origem, observacao)
    values (v_atual.user_id, p_id, v_atual.status, v_status, coalesce(p_origem, 'manual'),
            case when v_status = 'perdido' then v_novo.motivo_perda end);
  end if;

  return v_novo;
end;
$$;

revoke all on function public.mover_orcamento_etapa(uuid, text, double precision, text, text) from public, anon;
grant execute on function public.mover_orcamento_etapa(uuid, text, double precision, text, text) to authenticated;

-- Quando o cliente manda mensagem no WhatsApp: registra a hora e,
-- se o orçamento estava em "Follow-up", volta para "Proposta enviada".
create or replace function public.orcamento_cliente_respondeu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if new.lead_id is null then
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

drop trigger if exists conversas_whatsapp_cliente_respondeu on public.conversas_whatsapp;
create trigger conversas_whatsapp_cliente_respondeu
  after insert on public.conversas_whatsapp
  for each row execute function public.orcamento_cliente_respondeu();
