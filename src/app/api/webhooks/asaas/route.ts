import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { linhaCobranca, proximoMes, STATUS_PAGO, type CobrancaAsaas } from '@/lib/asaas';

// Avisos do Asaas sobre as cobranças (criada, paga, vencida, estornada...).
// No painel do Asaas: Integrações > Webhooks, URL .../api/webhooks/asaas,
// com o "Token de autenticação" igual a ASAAS_WEBHOOK_TOKEN.

function tokenConfere(recebido: string | null) {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN || '';
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!tokenConfere(request.headers.get('asaas-access-token'))) return Response.json({ ok: false }, { status: 401 });

  const evento = (await request.json().catch(() => null)) as { event?: string; payment?: CobrancaAsaas } | null;
  const cobranca = evento?.payment;
  if (!evento?.event?.startsWith('PAYMENT_') || !cobranca?.id) return Response.json({ ok: true });

  const admin = createAdminClient();
  // Descobre de qual conta é: pela referência que o CRM manda, ou pelo cliente/assinatura.
  let userId = cobranca.externalReference && /^[0-9a-f-]{36}$/i.test(cobranca.externalReference) ? cobranca.externalReference : '';
  const seguro = (valor?: string | null) => (valor && /^[A-Za-z0-9_-]+$/.test(valor) ? valor : 'nenhum');
  if (!userId) {
    const { data } = await admin
      .from('configuracoes_usuario')
      .select('user_id')
      .or(`asaas_cliente_id.eq.${seguro(cobranca.customer)},asaas_assinatura_id.eq.${seguro(cobranca.subscription)}`)
      .limit(1)
      .maybeSingle();
    userId = (data?.user_id as string) || '';
  }
  if (!userId) return Response.json({ ok: true, ignorado: true });

  if (evento.event === 'PAYMENT_DELETED') {
    await admin.from('cobrancas_asaas').update({ status: 'DELETED', atualizado_em: new Date().toISOString() }).eq('id', cobranca.id);
    return Response.json({ ok: true });
  }

  const { error } = await admin.from('cobrancas_asaas').upsert(linhaCobranca(cobranca, userId), { onConflict: 'id' });
  if (error) return Response.json({ ok: false }, { status: 500 });

  // Pagou: o próximo vencimento do plano passa a ser um mês depois desta fatura.
  if (STATUS_PAGO.includes(cobranca.status)) {
    const { data: config } = await admin.from('configuracoes_usuario').select('plano_vencimento').eq('user_id', userId).maybeSingle();
    const proximo = proximoMes(cobranca.dueDate);
    if (!config?.plano_vencimento || String(config.plano_vencimento) < proximo) {
      await admin.from('configuracoes_usuario').update({ plano_vencimento: proximo }).eq('user_id', userId);
    }
  }
  return Response.json({ ok: true });
}
