import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErroAsaas } from '@/lib/asaas';
import { decifrarToken } from '@/lib/whatsapp-conexao';

// Asaas de cada conta do CRM, para cobrar os clientes dela (não é a mensalidade do CRM).
// A chave da API fica cifrada em asaas_conexoes (mesma chave de servidor do WhatsApp).
// O aviso de pagamento chega em /api/webhooks/asaas-recebimentos?conta=<user_id>,
// com um token próprio da conta; aqui só guardamos o hash dele.

export type AmbienteAsaas = 'producao' | 'sandbox';

export interface ConexaoAsaas {
  userId: string;
  chave: string;
  ambiente: AmbienteAsaas;
  webhookId: string | null;
  nomeConta: string | null;
  conectadoEm: string;
}

export const EVENTOS_WEBHOOK = [
  'PAYMENT_CREATED',
  'PAYMENT_UPDATED',
  'PAYMENT_CONFIRMED',
  'PAYMENT_RECEIVED',
  'PAYMENT_OVERDUE',
  'PAYMENT_DELETED',
  'PAYMENT_RESTORED',
  'PAYMENT_REFUNDED',
];

export const STATUS_RECEBIDO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];

function base(ambiente: AmbienteAsaas) {
  return ambiente === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
}

export async function chamarAsaas<T = Record<string, unknown>>(
  chave: string,
  ambiente: AmbienteAsaas,
  caminho: string,
  opcoes: { method?: string; body?: unknown } = {},
): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${base(ambiente)}${caminho}`, {
      method: opcoes.method || 'GET',
      headers: { access_token: chave, 'Content-Type': 'application/json', 'User-Agent': 'crm-recebimentos' },
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    throw new ErroAsaas('Não foi possível falar com o Asaas agora. Tente de novo em instantes.');
  }
  const dados = (await resposta.json().catch(() => ({}))) as { errors?: { description?: string }[] } & T;
  if (resposta.status === 401) throw new ErroAsaas('O Asaas não aceitou a chave da API. Confira se copiou a chave inteira e se o ambiente (teste ou real) está certo.');
  if (!resposta.ok) throw new ErroAsaas(dados.errors?.[0]?.description || `O Asaas recusou o pedido (${resposta.status}).`);
  return dados;
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function tokenConfere(recebido: string | null, hashGuardado: string | null | undefined) {
  if (!recebido || !hashGuardado) return false;
  const a = Buffer.from(hashToken(recebido), 'hex');
  const b = Buffer.from(hashGuardado, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function conexaoAsaasDoUsuario(admin: SupabaseClient, userId: string): Promise<ConexaoAsaas | null> {
  const { data, error } = await admin
    .from('asaas_conexoes')
    .select('user_id, chave_cifrada, ambiente, webhook_id, nome_conta, conectado_em')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const chave = decifrarToken(String(data.chave_cifrada));
  if (!chave) return null;
  return {
    userId: String(data.user_id),
    chave,
    ambiente: data.ambiente === 'sandbox' ? 'sandbox' : 'producao',
    webhookId: (data.webhook_id as string) || null,
    nomeConta: (data.nome_conta as string) || null,
    conectadoEm: String(data.conectado_em),
  };
}

/** Hoje no fuso de Maceió/São Paulo, AAAA-MM-DD. */
export function hojeBrasil() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function somenteDigitos(valor: unknown) {
  return String(valor ?? '').replace(/\D/g, '');
}

/** Celular no formato que o Asaas aceita (DDD + número, sem 55). */
export function celularParaAsaas(valor: unknown) {
  let digitos = somenteDigitos(valor);
  if (digitos.length >= 12 && digitos.startsWith('55')) digitos = digitos.slice(2);
  return digitos.length === 10 || digitos.length === 11 ? digitos : '';
}

/**
 * Cancela no Asaas as cobranças ainda não pagas da conta antiga e solta as parcelas
 * para gerar cobrança nova. Usado ao desconectar ou ao trocar de teste para real (ou o contrário),
 * para nenhuma parcela ficar presa a um link de outra conta.
 */
export async function liberarCobrancasAbertas(admin: SupabaseClient, conexaoAntiga: ConexaoAsaas) {
  const { data } = await admin
    .from('lancamentos_financeiros')
    .select('id, asaas_cobranca_id')
    .eq('user_id', conexaoAntiga.userId)
    .neq('status', 'pago')
    .not('asaas_cobranca_id', 'is', null)
    .limit(300);
  for (const linha of data || []) {
    await chamarAsaas(conexaoAntiga.chave, conexaoAntiga.ambiente, `/payments/${encodeURIComponent(String(linha.asaas_cobranca_id))}`, { method: 'DELETE' }).catch(() => null);
  }
  if (data?.length) {
    await admin
      .from('lancamentos_financeiros')
      .update({ asaas_cobranca_id: null, asaas_link: null, asaas_status: null })
      .in('id', data.map((linha) => linha.id))
      .eq('user_id', conexaoAntiga.userId);
  }
}
