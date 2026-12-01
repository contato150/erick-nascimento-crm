alter table public.configuracoes_usuario
  add column if not exists avatar_url text not null default '',
  add column if not exists capa_url text not null default '',
  add column if not exists nome_completo text not null default '',
  add column if not exists email_contato text not null default '',
  add column if not exists telefone_contato text not null default '',
  add column if not exists fuso_horario text not null default 'America/Sao_Paulo',
  add column if not exists cep_produtora text not null default '',
  add column if not exists logradouro_produtora text not null default '',
  add column if not exists numero_produtora text not null default '',
  add column if not exists cidade_produtora text not null default '',
  add column if not exists estado_produtora text not null default '',
  add column if not exists telefone_produtora text not null default '',
  add column if not exists email_produtora text not null default '',
  add column if not exists instagram_produtora text not null default '',
  add column if not exists site_produtora text not null default '',
  add column if not exists portfolio_produtora text not null default '',
  add column if not exists moeda text not null default 'BRL',
  add column if not exists meta_contratos_mes integer not null default 5,
  add column if not exists meta_orcamentos_mes integer not null default 20,
  add column if not exists meta_taxa_conversao numeric(5,2) not null default 30,
  add column if not exists meta_ticket_medio numeric(12,2) not null default 2000,
  add column if not exists categorias_despesa text[] not null default array[
    'Equipamento', 'Freelancer / Equipe', 'Transporte',
    'Software / Assinatura', 'Marketing', 'Outros'
  ]::text[],
  add column if not exists tipos_trabalho jsonb not null default '[]'::jsonb,
  add column if not exists origens_orcamento text[] not null default array[
    'Instagram', 'Facebook', 'Google', 'Indicação', 'WhatsApp', 'Site', 'Outro'
  ]::text[],
  add column if not exists campos_personalizados_cliente jsonb not null default '[]'::jsonb,
  add column if not exists tags_clientes jsonb not null default '[]'::jsonb,
  add column if not exists modo_exibicao_contrato text not null default 'titulo_agendamento',
  add column if not exists preferencias_avisos jsonb not null default
    '{"produtora":{"novo_lead":true,"contrato_assinado":true,"pagamento_confirmado":true,"parcela_vencendo":true,"lembrete_agenda":true},"cliente":{"link_contrato_assinatura":true,"lembrete_assinatura":true,"confirmacao_data_sinal":true,"lembrete_pre_evento":true,"lembrete_vencimento":true}}'::jsonb;

alter table public.configuracoes_usuario
  drop constraint if exists configuracoes_usuario_moeda_check,
  add constraint configuracoes_usuario_moeda_check check (moeda in ('BRL', 'USD', 'EUR')),
  drop constraint if exists configuracoes_usuario_modo_exibicao_contrato_check,
  add constraint configuracoes_usuario_modo_exibicao_contrato_check
    check (modo_exibicao_contrato in ('titulo_agendamento', 'nome_cliente'));

create table if not exists public.equipe_membros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade
);

-- A tabela pode já existir numa versão antiga: garante cada coluna.
alter table public.equipe_membros
  add column if not exists nome text not null default '',
  add column if not exists email text not null default '',
  add column if not exists funcao text not null default 'Assistente',
  add column if not exists permissoes text[] not null default '{}'::text[],
  add column if not exists ativo boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists equipe_membros_user_email_idx
  on public.equipe_membros (user_id, lower(email));

create index if not exists equipe_membros_user_ativo_idx
  on public.equipe_membros (user_id, ativo);

alter table public.equipe_membros enable row level security;

drop policy if exists equipe_membros_select_own on public.equipe_membros;
create policy equipe_membros_select_own on public.equipe_membros
  for select using (auth.uid() = user_id);

drop policy if exists equipe_membros_insert_own on public.equipe_membros;
create policy equipe_membros_insert_own on public.equipe_membros
  for insert with check (auth.uid() = user_id);

drop policy if exists equipe_membros_update_own on public.equipe_membros;
create policy equipe_membros_update_own on public.equipe_membros
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists equipe_membros_delete_own on public.equipe_membros;
create policy equipe_membros_delete_own on public.equipe_membros
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.equipe_membros to authenticated;
grant all on public.equipe_membros to service_role;
