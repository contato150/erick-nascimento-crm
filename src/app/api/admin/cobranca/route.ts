import type { NextRequest } from 'next/server';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';
import { asaas, asaasLigado, ErroAsaas, linhaCobranca, type CobrancaAsaas } from '@/lib/asaas';

// Cobrança automática de uma conta pelo Asaas. Dono e financeiro usam.
const UUID = /^[0-9a-f-]{36}$/i;
const NOMES_PLANO: Record<string, string> = { basico: 'Básico', pro: 'Pro', personalizado: 'Personalizado' };

export async function GET(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ permissao: 'plano' });
  if (erro) return erro;
  const alvo = request.nextUrl.searchParams.get('user_id') || '';
  if (!UUID.test(alvo)) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  const [{ data: config }, { data: faturas, error }] = await Promise.all([
    sessao.admin.from('configuracoes_usuario').select('asaas_assinatura_id, cobranca_ativa_em, plano, plano_valor, plano_vencimento').eq('user_id', alvo).maybeSingle(),
    sessao.admin.from('cobrancas_asaas').select('id, valor, vencimento, status, forma, link, pago_em').eq('user_id', alvo).order('vencimento', { ascending: false }).limit(12),
  ]);
  if (error) return respostaJson({ ok: false, error: 'Não foi possível ler as cobranças. A atualização do banco já rodou?' }, 500);
  return respostaJson({
    ok: true,
    asaasLigado: asaasLigado(),
    sandbox: process.env.ASAAS_AMBIENTE === 'sandbox',
    ativa: Boolean(config?.asaas_assinatura_id),
    ativaEm: config?.cobranca_ativa_em || null,
    faturas: faturas || [],
  });
}

export async function POST(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ permissao: 'plano' });
  if (erro) return erro;
  const { admin } = sessao;
  if (!asaasLigado()) return respostaJson({ ok: false, error: 'O Asaas ainda não está ligado (falta a chave na Vercel).' }, 400);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const acao = body.acao === 'ativar' || body.acao === 'cancelar' ? body.acao : null;
  const alvo = typeof body.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : '';
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 500) : '';
  if (!acao || !alvo) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (motivo.length < 5) return respostaJson({ ok: false, error: 'Escreva o motivo (pelo menos 5 letras).' }, 400);

  const { data: usuario } = await admin.auth.admin.getUserById(alvo);
  const email = usuario?.user?.email || '';
  if (!usuario?.user) return respostaJson({ ok: false, error: 'Conta não encontrada.' }, 404);
  const { data: config } = await admin
    .from('configuracoes_usuario')
    .select('plano, plano_valor, plano_vencimento, asaas_cliente_id, asaas_assinatura_id, nome_produtora, nome_estudio')
    .eq('user_id', alvo)
    .maybeSingle();

  try {
    if (acao === 'cancelar') {
      if (!config?.asaas_assinatura_id) return respostaJson({ ok: false, error: 'Essa conta não tem cobrança automática ativa.' }, 400);
      const ok = await registrarAuditoria(sessao, request, { acao: 'cobranca_cancelar', contaAlvo: alvo, contaAlvoEmail: email, motivo, detalhes: { assinatura: config.asaas_assinatura_id } });
      if (!ok) return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi feito.' }, 500);
      await asaas(`/subscriptions/${encodeURIComponent(config.asaas_assinatura_id as string)}`, { method: 'DELETE' });
      await admin.from('configuracoes_usuario').update({ asaas_assinatura_id: null, cobranca_ativa_em: null }).eq('user_id', alvo);
      return respostaJson({ ok: true });
    }

    // Ativar: precisa de plano pago, valor e data do próximo vencimento.
    const plano = config?.plano as string | undefined;
    const valor = Number(config?.plano_valor || 0);
    const vencimento = config?.plano_vencimento as string | undefined;
    if (!plano || !NOMES_PLANO[plano] || !valor || !vencimento) {
      return respostaJson({ ok: false, error: 'Antes, defina em "Plano" um plano pago, o valor e o próximo vencimento.' }, 400);
    }
    if (config?.asaas_assinatura_id) return respostaJson({ ok: false, error: 'A cobrança automática dessa conta já está ativa.' }, 400);
    const documento = typeof body.cpf_cnpj === 'string' ? body.cpf_cnpj.replace(/\D/g, '') : '';
    if (documento.length !== 11 && documento.length !== 14) return respostaJson({ ok: false, error: 'Digite o CPF (11 números) ou o CNPJ (14 números) de quem paga.' }, 400);
    const nome = (typeof body.nome === 'string' ? body.nome.trim().slice(0, 120) : '') || (config?.nome_produtora as string) || (config?.nome_estudio as string) || email;
    const hoje = new Date().toISOString().slice(0, 10);
    const proxima = vencimento < hoje ? hoje : vencimento;

    const ok = await registrarAuditoria(sessao, request, { acao: 'cobranca_ativar', contaAlvo: alvo, contaAlvoEmail: email, motivo, detalhes: { plano, valor, primeira: proxima } });
    if (!ok) return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi feito.' }, 500);

    let clienteId = config?.asaas_cliente_id as string | null;
    if (!clienteId) {
      const cliente = await asaas<{ id: string }>('/customers', {
        method: 'POST',
        body: { name: nome, email, cpfCnpj: documento, externalReference: alvo, notificationDisabled: false },
      });
      clienteId = cliente.id;
      await admin.from('configuracoes_usuario').update({ asaas_cliente_id: clienteId }).eq('user_id', alvo);
    }
    const assinatura = await asaas<{ id: string }>('/subscriptions', {
      method: 'POST',
      body: {
        customer: clienteId,
        billingType: 'UNDEFINED', // o cliente escolhe Pix, boleto ou cartão na hora de pagar
        value: valor,
        nextDueDate: proxima,
        cycle: 'MONTHLY',
        description: `Mensalidade do CRM (plano ${NOMES_PLANO[plano]})`,
        externalReference: alvo,
      },
    });
    await admin.from('configuracoes_usuario').update({ asaas_assinatura_id: assinatura.id, cobranca_ativa_em: new Date().toISOString() }).eq('user_id', alvo);

    // Guarda já a primeira fatura (o aviso do Asaas também chega depois).
    const lista = await asaas<{ data: CobrancaAsaas[] }>(`/subscriptions/${encodeURIComponent(assinatura.id)}/payments`).catch(() => ({ data: [] as CobrancaAsaas[] }));
    if (lista.data.length) await admin.from('cobrancas_asaas').upsert(lista.data.map((item) => linhaCobranca(item, alvo)), { onConflict: 'id' });
    return respostaJson({ ok: true, link: lista.data[0]?.invoiceUrl || null });
  } catch (falha) {
    const mensagem = falha instanceof ErroAsaas ? falha.message : 'Não foi possível falar com o Asaas agora.';
    await registrarAuditoria(sessao, request, { acao: acao === 'ativar' ? 'cobranca_ativar' : 'cobranca_cancelar', contaAlvo: alvo, contaAlvoEmail: email, motivo, resultado: 'falhou', detalhes: { erro: mensagem.slice(0, 300) } });
    return respostaJson({ ok: false, error: `Asaas: ${mensagem}` }, 502);
  }
}
