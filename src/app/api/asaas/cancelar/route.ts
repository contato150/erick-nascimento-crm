import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { chamarAsaas, conexaoAsaasDoUsuario } from '@/lib/asaas-recebimentos';

// Cancela no Asaas as cobranças ainda não pagas de parcelas que vão ser apagadas
// (ou de um contrato apagado/cancelado). Sem isso o cliente continuaria com um
// link de pagamento válido para algo que não existe mais no CRM.
// Parcela já paga não é mexida.

const semCache = { 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f-]{36}$/i;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: semCache });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);

  const corpo = (await request.json().catch(() => ({}))) as { lancamento_ids?: unknown; contrato_id?: unknown; cobranca_ids?: unknown };
  // Cobranças de parcelas que a edição do contrato já apagou (usa a chave da própria conta).
  const cobrancasSoltas = Array.isArray(corpo.cobranca_ids)
    ? corpo.cobranca_ids.filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_]{4,60}$/.test(id)).slice(0, 100)
    : [];
  const ids = Array.isArray(corpo.lancamento_ids)
    ? corpo.lancamento_ids.filter((id): id is string => typeof id === 'string' && UUID.test(id)).slice(0, 200)
    : [];
  const contratoId = typeof corpo.contrato_id === 'string' && UUID.test(corpo.contrato_id) ? corpo.contrato_id : '';
  if (!ids.length && !contratoId && !cobrancasSoltas.length) return json({ ok: false, error: 'Nada para cancelar.' }, 400);

  const admin = createAdminClient();
  const conexao = await conexaoAsaasDoUsuario(admin, user.id);
  if (!conexao) return json({ ok: true, canceladas: 0 }); // Asaas não conectado: não há cobrança para cancelar.

  if (cobrancasSoltas.length && !ids.length && !contratoId) {
    let canceladasSoltas = 0;
    for (const cobrancaId of cobrancasSoltas) {
      await chamarAsaas(conexao.chave, conexao.ambiente, `/payments/${encodeURIComponent(cobrancaId)}`, { method: 'DELETE' })
        .then(() => { canceladasSoltas += 1; })
        .catch(() => null);
    }
    return json({ ok: true, canceladas: canceladasSoltas });
  }

  let consulta = admin
    .from('lancamentos_financeiros')
    .select('id, asaas_cobranca_id')
    .eq('user_id', user.id)
    .neq('status', 'pago')
    .not('asaas_cobranca_id', 'is', null)
    .limit(200);
  consulta = contratoId ? consulta.eq('contrato_id', contratoId) : consulta.in('id', ids);
  const { data, error } = await consulta;
  if (error) return json({ ok: false, error: 'Não foi possível ler as parcelas.' }, 500);

  const canceladas: string[] = [];
  for (const linha of data || []) {
    try {
      await chamarAsaas(conexao.chave, conexao.ambiente, `/payments/${encodeURIComponent(String(linha.asaas_cobranca_id))}`, { method: 'DELETE' });
      canceladas.push(String(linha.id));
    } catch {
      // Já paga ou já apagada no Asaas: segue com as outras.
    }
  }
  if (canceladas.length) {
    await admin
      .from('lancamentos_financeiros')
      .update({ asaas_cobranca_id: null, asaas_link: null, asaas_status: null })
      .in('id', canceladas)
      .eq('user_id', user.id);
  }
  return json({ ok: true, canceladas: canceladas.length, total: data?.length || 0 });
}
