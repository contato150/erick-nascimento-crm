import 'server-only';

// Integração com o Asaas (cobrança da mensalidade dos estúdios).
// Variáveis na Vercel:
//   ASAAS_API_KEY        chave da API (Asaas > Integrações > Chaves de API)
//   ASAAS_AMBIENTE       "sandbox" para testes; qualquer outro valor = produção
//   ASAAS_WEBHOOK_TOKEN  senha que o Asaas manda em cada aviso (header asaas-access-token)

export function asaasLigado() {
  return Boolean(process.env.ASAAS_API_KEY);
}

function base() {
  return process.env.ASAAS_AMBIENTE === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
}

export class ErroAsaas extends Error {}

export async function asaas<T = Record<string, unknown>>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  const resposta = await fetch(`${base()}${caminho}`, {
    method: opcoes.method || 'GET',
    headers: {
      access_token: process.env.ASAAS_API_KEY || '',
      'Content-Type': 'application/json',
      'User-Agent': 'crm-estudio',
    },
    body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  const dados = (await resposta.json().catch(() => ({}))) as { errors?: { description?: string }[] } & T;
  if (!resposta.ok) {
    throw new ErroAsaas(dados.errors?.[0]?.description || `O Asaas recusou o pedido (${resposta.status}).`);
  }
  return dados;
}

export interface CobrancaAsaas {
  id: string;
  customer: string;
  subscription?: string | null;
  value: number;
  dueDate: string;
  status: string;
  billingType: string;
  invoiceUrl?: string | null;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  externalReference?: string | null;
}

export function linhaCobranca(cobranca: CobrancaAsaas, userId: string) {
  return {
    id: cobranca.id,
    user_id: userId,
    assinatura_id: cobranca.subscription || null,
    valor: cobranca.value,
    vencimento: cobranca.dueDate,
    status: cobranca.status,
    forma: cobranca.billingType,
    link: cobranca.invoiceUrl || null,
    pago_em: cobranca.paymentDate || cobranca.clientPaymentDate || null,
    atualizado_em: new Date().toISOString(),
  };
}

export const STATUS_PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];

/** Data AAAA-MM-DD um mês depois (mantém o dia, ou o último dia do mês). */
export function proximoMes(data: string) {
  const [ano, mes, dia] = data.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const alvo = new Date(Date.UTC(ano, mes, Math.min(dia, ultimoDia)));
  return alvo.toISOString().slice(0, 10);
}
