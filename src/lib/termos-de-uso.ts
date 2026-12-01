// Texto dos Termos de Uso mostrado no primeiro acesso. Rascunho: revisar com advogado.
// Ao mudar o texto de forma relevante, troque a versão (os aceites guardam qual versão foi aceita).
export const TERMOS_VERSAO = '2026-12-01-rascunho';

export const TERMOS_SECOES: Array<{ titulo: string; itens: string[] }> = [
  { titulo: 'O que é o CRM', itens: ['O CRM ajuda estúdios de foto e vídeo a organizar orçamentos, contratos, agenda, financeiro e conversas de WhatsApp. Funções podem ser atualizadas ou removidas, com aviso quando a mudança for relevante.'] },
  { titulo: 'Conta e acesso', itens: ['O acesso é pessoal. Você é responsável por guardar a senha e por tudo o que for feito na sua conta.', 'É proibido compartilhar o acesso com pessoas de fora da equipe do estúdio.'] },
  { titulo: 'Plano e pagamento', itens: ['Valor, vencimento e forma de pagamento são os combinados no seu plano. A cobrança é feita por provedor de pagamento (Asaas); o CRM não guarda dados de cartão.', 'Em caso de atraso, você será avisado antes de a conta ficar em modo somente leitura ou ser suspensa. Você pode cancelar quando quiser pelo contato@ericknascimento.com.br.'] },
  { titulo: 'WhatsApp e mensagens', itens: ['A conexão usa a plataforma oficial da Meta. Você deve cumprir as regras do WhatsApp para mensagens comerciais e ter base legal para falar com seus contatos. É proibido spam e conteúdo ilegal ou enganoso.', 'A disponibilidade do WhatsApp e decisões da Meta, como bloqueio de número, não dependem do CRM.'] },
  { titulo: 'Seus dados e a LGPD', itens: ['Sobre os dados dos seus clientes (nomes, telefones, contratos, mensagens), você é o controlador e o CRM é o operador: só trata os dados para prestar o serviço.', 'Os dados ficam em provedores de nuvem (Supabase e Vercel) com acesso restrito. Você pode exportar seus dados e pedir a exclusão da conta.', 'O suporte só acessa os seus dados se você autorizar o modo de suporte, e todo acesso administrativo é registrado.'] },
  { titulo: 'Uso proibido', itens: ['Usar o CRM para fins ilegais, tentar acessar contas de outros clientes, copiar ou revender o sistema sem autorização, ou tentar burlar a segurança.'] },
  { titulo: 'Disponibilidade e responsabilidade', itens: ['O CRM busca ficar sempre no ar, mas podem ocorrer manutenções e falhas de terceiros (Meta, Google, provedores de nuvem). Mantenha cópias dos seus contratos importantes.', 'Na medida permitida pela lei, a responsabilidade do fornecedor fica limitada ao valor pago nos últimos meses, sem lucros cessantes ou danos indiretos.'] },
  { titulo: 'Mudanças e foro', itens: ['Estes termos podem ser atualizados, com aviso por e-mail ou no CRM. Valem as leis do Brasil.'] },
];
