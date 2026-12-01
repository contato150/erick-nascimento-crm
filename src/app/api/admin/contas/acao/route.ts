import type { NextRequest } from 'next/server';
import { ehAdministrador } from '@/lib/whatsapp-conexao';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';

// Ações do administrador sobre uma conta de cliente.
// Todas pedem: código do autenticador digitado agora (últimos 5 minutos)
// e um motivo. Suspender também pede o e-mail da conta digitado.
// A ação só roda depois de gravada no registro de auditoria.

type Acao = 'suspender' | 'reativar' | 'derrubar_sessoes';
const ACOES: Acao[] = ['suspender', 'reativar', 'derrubar_sessoes'];
const SUSPENSAO_LONGA = '876000h'; // ~100 anos: até alguém reativar.

export async function POST(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ codigoNaHora: true });
  if (erro) return erro;
  const { admin } = sessao;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  }

  const acao = ACOES.find((item) => item === body.acao);
  const alvo = typeof body.user_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.user_id) ? body.user_id : '';
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 500) : '';
  const confirmacao = typeof body.confirmacao === 'string' ? body.confirmacao.trim().toLowerCase() : '';
  if (!acao || !alvo) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (motivo.length < 5) return respostaJson({ ok: false, error: 'Escreva o motivo (pelo menos 5 letras).' }, 400);

  if (alvo === sessao.userId) return respostaJson({ ok: false, error: 'Você não pode fazer isso com a sua própria conta.' }, 400);
  if ((await ehAdministrador(admin, alvo)) === true) {
    return respostaJson({ ok: false, error: 'Contas de administrador não podem ser suspensas por aqui.' }, 400);
  }

  const { data: alvoDados, error: erroAlvo } = await admin.auth.admin.getUserById(alvo);
  const emailAlvo = (alvoDados?.user?.email || '').toLowerCase();
  if (erroAlvo || !alvoDados?.user) return respostaJson({ ok: false, error: 'Conta não encontrada.' }, 404);
  if (acao === 'suspender' && confirmacao !== emailAlvo) {
    return respostaJson({ ok: false, error: 'Para suspender, digite o e-mail da conta exatamente como aparece.' }, 400);
  }

  const { data: configAntes } = await admin
    .from('configuracoes_usuario')
    .select('status_conta, suspensa_em')
    .eq('user_id', alvo)
    .maybeSingle();
  const antes = { status_conta: configAntes?.status_conta || 'ativa' };

  // Primeiro o registro. Se não der para registrar, a ação não acontece.
  const registrado = await registrarAuditoria(sessao, request, {
    acao,
    contaAlvo: alvo,
    contaAlvoEmail: emailAlvo,
    motivo,
    detalhes: { antes },
  });
  if (!registrado) {
    return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi feito. A atualização do banco já rodou?' }, 500);
  }

  const falhou = async (etapa: string, mensagem: string) => {
    await registrarAuditoria(sessao, request, {
      acao,
      contaAlvo: alvo,
      contaAlvoEmail: emailAlvo,
      motivo,
      resultado: 'falhou',
      detalhes: { etapa, erro: mensagem.slice(0, 300) },
    });
    return respostaJson({ ok: false, error: 'A ação não terminou. Tente de novo; o que aconteceu ficou no registro.' }, 500);
  };

  if (acao === 'suspender') {
    const { error: erroBan } = await admin.auth.admin.updateUserById(alvo, { ban_duration: SUSPENSAO_LONGA });
    if (erroBan) return falhou('bloquear_login', erroBan.message);
    const { error: erroConfig } = await admin
      .from('configuracoes_usuario')
      .upsert({ user_id: alvo, status_conta: 'suspensa', suspensa_em: new Date().toISOString() }, { onConflict: 'user_id' });
    if (erroConfig) return falhou('marcar_suspensa', erroConfig.message);
    const { error: erroSessoes } = await admin.rpc('admin_encerrar_sessoes', { alvo });
    if (erroSessoes) return falhou('derrubar_sessoes', erroSessoes.message);
    return respostaJson({ ok: true, statusConta: 'suspensa' });
  }

  if (acao === 'reativar') {
    const { error: erroBan } = await admin.auth.admin.updateUserById(alvo, { ban_duration: 'none' });
    if (erroBan) return falhou('liberar_login', erroBan.message);
    const { error: erroConfig } = await admin
      .from('configuracoes_usuario')
      .upsert({ user_id: alvo, status_conta: 'ativa', suspensa_em: null }, { onConflict: 'user_id' });
    if (erroConfig) return falhou('marcar_ativa', erroConfig.message);
    return respostaJson({ ok: true, statusConta: 'ativa' });
  }

  const { data: apagadas, error: erroSessoes } = await admin.rpc('admin_encerrar_sessoes', { alvo });
  if (erroSessoes) return falhou('derrubar_sessoes', erroSessoes.message);
  return respostaJson({ ok: true, sessoesEncerradas: typeof apagadas === 'number' ? apagadas : 0 });
}
