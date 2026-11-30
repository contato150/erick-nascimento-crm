# Análise corretiva do CRM (30/11/2026)

Ponto de segurança: commit `4ec0765` guarda o estado anterior às correções.
Para desfazer tudo: `git reset --hard 4ec0765`.

## Problemas, causa e correção

| # | Problema | Risco | Correção | Status |
|---|----------|-------|----------|--------|
| 1 | Tabelas principais e RLS não estavam no repositório (só no SQL Editor). O SQL antigo liga o RLS mas não cria nenhuma política. | Banco impossível de recriar; dependendo do estado, ou o app não lê nada, ou a chave pública lê tudo. | `supabase/migrations/20261127000000_schema_base.sql`: cria as tabelas (se não existirem) e políticas "cada usuário só vê o que é seu" em configurações, clientes, modelos, contratos, agendamentos e lançamentos. | Aplicado (falta rodar no Supabase) |
| 2 | Tabela `trabalhos_edicao` usada no painel, mas nunca criada. | Painel de edição não salva nada. | Criada na migration `20261130120000_correcoes_integridade_seguranca.sql`, com RLS. | Aplicado (falta rodar) |
| 3 | SQL antigo e migrations divergem: `templates_contrato` (titulo/conteudo × nome/texto) e `agendamentos.equipe` (text[] × jsonb). | Salvar modelo de contrato ou equipe pode dar erro. | A migration de correção converte `equipe` para jsonb e cria/preenche `nome`/`texto` a partir das colunas antigas, só se precisar. | Aplicado (falta rodar) |
| 4 | Contrato cancelado ainda podia ser preenchido e assinado pelo link. | Cliente assina algo que você cancelou. | Funções `concluir_fechamento_contrato` e `salvar_dados_cliente_fechamento` agora só aceitam contratos aguardando assinatura; a página `/fechar/[token]` mostra aviso de cancelado. | Aplicado |
| 5 | Webhook do WhatsApp não verificava a assinatura da Meta. | Quem descobrir a URL cria leads falsos. | `src/app/api/webhooks/whatsapp/route.ts` valida `X-Hub-Signature-256` quando `WHATSAPP_APP_SECRET` está configurado. | Aplicado (falta configurar a variável) |
| 6 | Criação de contrato fazia 4 gravações separadas no navegador e nem conferia erro das parcelas. | Contrato sem agenda ou sem financeiro, sem aviso. | Nova função `criar_contrato_integrado` grava cliente, contrato, pré-reserva e parcelas numa transação; `crm-service.ts` passou a usá-la. | Aplicado (falta rodar) |
| 7 | Tokens do Google em texto puro em `configuracoes_usuario`, e o painel carrega essa linha inteira (`select('*')`) no navegador. | Um XSS ou extensão maliciosa leria o refresh token do Google. | Proposta: mover os tokens para uma tabela só do servidor e usar o client admin nas rotas Google. | Pendente (próximo passo) |
| 8 | Parcelas vencem a partir de hoje, não da data do evento. | Pode não ser o que você quer. | Decisão de negócio. | Pendente (confirmar) |

## O que você precisa fazer

1. Supabase > SQL Editor: rodar, nesta ordem, o conteúdo de
   - `supabase/migrations/20261127000000_schema_base.sql`
   - `supabase/migrations/20261130120000_correcoes_integridade_seguranca.sql`
   As duas podem rodar mais de uma vez sem estragar nada.
2. Antes do passo 1, conferir em Authentication > Policies se já existem políticas com outros nomes nessas tabelas. Políticas extras que liberem mais do que "user_id = auth.uid()" devem ser apagadas.
3. Vercel > Settings > Environment Variables: adicionar `WHATSAPP_APP_SECRET` (App Secret do app da Meta), se usar a API oficial do WhatsApp.
4. Só depois do passo 1 publicar o novo código: a criação de contrato depende da função nova.
