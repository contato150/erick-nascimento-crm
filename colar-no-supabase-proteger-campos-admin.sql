-- Revisão geral 2026-12-18: proteger os campos que só a Administração pode mudar.
-- Antes, qualquer conta logada podia alterar a própria linha de configuracoes_usuario
-- direto pelo Supabase (com a chave pública) e se dar plano "pro", vencimento em 2099
-- ou trocar a situação da conta. Agora esses campos só mudam pelo servidor
-- (painel de Administração / Asaas), que usa a chave de serviço.
-- Pode rodar mais de uma vez sem estragar nada.

create or replace function public.proteger_campos_admin_configuracoes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_papel text := coalesce(auth.jwt() ->> 'role', '');
begin
  -- Servidor (service_role) e SQL Editor passam direto.
  if v_papel not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.plano := 'sem_plano';
    new.plano_valor := null;
    new.plano_vencimento := null;
    new.teste_ate := null;
    new.observacao_admin := null;
    new.status_conta := 'ativa';
    new.suspensa_em := null;
    new.encerrada_em := null;
    new.apagar_apos := null;
    return new;
  end if;

  -- UPDATE: mantém o que já estava, em silêncio (a tela continua salvando o resto).
  new.plano := old.plano;
  new.plano_valor := old.plano_valor;
  new.plano_vencimento := old.plano_vencimento;
  new.teste_ate := old.teste_ate;
  new.observacao_admin := old.observacao_admin;
  new.status_conta := old.status_conta;
  new.suspensa_em := old.suspensa_em;
  new.encerrada_em := old.encerrada_em;
  new.apagar_apos := old.apagar_apos;
  return new;
end;
$$;

drop trigger if exists trg_proteger_campos_admin on public.configuracoes_usuario;
create trigger trg_proteger_campos_admin
  before insert or update on public.configuracoes_usuario
  for each row execute function public.proteger_campos_admin_configuracoes();

-- Conferência: deve mostrar 1 linha com o nome do gatilho.
select tgname as gatilho_criado
from pg_trigger
where tgname = 'trg_proteger_campos_admin';
