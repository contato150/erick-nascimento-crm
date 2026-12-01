-- Ações em massa do funil: responsável pelo orçamento e contato bloqueado.
alter table public.orcamentos_leads
  add column if not exists responsavel text not null default '',
  add column if not exists bloqueado boolean not null default false;
