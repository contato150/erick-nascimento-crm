import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { STATUS_RECEBIDO, hojeBrasil, tokenConfere } from '@/lib/asaas-recebimentos';

// Aviso do Asaas de cada conta do CRM sobre as cobranças dos clientes dela.
// O CRM cria este webhook sozinho quando a pessoa conecta o Asaas em Integrações.
// URL: /api/webhooks/asaas-recebimentos?conta=<user_id>, com token próprio da conta.

interface PagamentoAviso {
  id?: string;
  status?: string;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  externalReference?: string | null;
}

export async function POST(request: NextRequest) {
  const conta = request.nextUrl.searchParams.get('conta') || '';
  if (!/^[0-9a-f-]{36}$/i.test(conta)) return Response.json({ ok: false }, { status: 400 });

  const admin = createAdminClient();
  const { data: conexao } = await admin.from('asaas_conexoes').select('webhook_token_hash').eq('user_id', conta).maybeSingle();
  if (!tokenConfere(request.headers.get('asaas-access-token'), conexao?.webhook_token_hash as string | undefined)) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const evento = (await request.json().catch(() => null)) as { event?: string; payment?: PagamentoAviso } | null;
  const pagamento = evento?.payment;
  if (!evento?.event?.startsWith('PAYMENT_') || !pagamento?.id) return Response.json({ ok: true });

  const { data: parcela } = await admin
    .from('lancamentos_financeiros')
    .select('id, status')
    .eq('user_id', conta)
    .eq('asaas_cobranca_id', pagamento.id)
    .maybeSingle();
  if (!parcela) return Response.json({ ok: true, ignorado: true }); // cobrança criada fora do CRM

  const status = evento.event === 'PAYMENT_DELETED' ? 'DELETED' : String(pagamento.status || '');
  const mudancas: Record<string, unknown> = { asaas_status: status };

  if (STATUS_RECEBIDO.includes(status) && parcela.status !== 'pago') {
    // Pagou: dá baixa sozinho (e o sinal pago confirma a reserva na agenda, pelo gatilho do banco).
    mudancas.status = 'pago';
    mudancas.data_pagamento = String(pagamento.paymentDate || pagamento.clientPaymentDate || pagamento.confirmedDate || hojeBrasil()).slice(0, 10);
  } else if ((status === 'REFUNDED' || evento.event === 'PAYMENT_REFUNDED') && parcela.status === 'pago') {
    mudancas.status = 'pendente';
    mudancas.data_pagamento = null;
  } else if (status === 'DELETED') {
    // Cobrança apagada no Asaas: a parcela fica livre para gerar outra.
    mudancas.asaas_cobranca_id = null;
    mudancas.asaas_link = null;
  }

  const { error } = await admin.from('lancamentos_financeiros').update(mudancas).eq('id', parcela.id).eq('user_id', conta);
  if (error) return Response.json({ ok: false }, { status: 500 });
  return Response.json({ ok: true });
}
