import type { NextRequest } from 'next/server';
import { ehAdministrador } from '@/lib/whatsapp-conexao';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';
import { emailMudancaConta, enviarEmail } from '@/lib/email';
import { pode } from '@/lib/admin-permissoes';

// Ações do administrador sobre uma conta de cliente.
// Todas pedem: código do autenticador digitado agora (últimos 5 minutos)
// e um motivo. Suspender também pede o e-mail da conta digitado.
// A ação só roda depois de gravada no registro de auditoria.

type Acao = 'suspender' | 'reativar' | 'derrubar_sessoes' | 'somente_leitura' | 'definir_plano' | 'encerrar' | 'apagar';
const ACOES: Acao[] = ['suspender', 'reativar', 'derrubar_sessoes', 'somente_leitura', 'definir_plano', 'encerrar', 'apagar'];
const DIAS_PARA_APAGAR = 30;
const PLANOS = ['sem_plano', 'teste', 'basico', 'pro', 'personalizado', 'cortesia'];

function dataOuNulo(valor: unknown) {
  return typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null;
}
const SUSPENSAO_LONGA = '876000h'; // ~100 anos: até alguém reativar.

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const acao = ACOES.find((item) => item === body.acao);

  // Mudar o plano é risco médio: pede só o autenticador da sessão.
  // As outras ações pedem um código novo, digitado agora.
  const PERMISSAO = {
    suspender: 'suspender', reativar: 'ver', derrubar_sessoes: 'derrubar_sessoes', somente_leitura: 'somente_leitura',
    definir_plano: 'plano', encerrar: 'encerrar', apagar: 'apagar',
  } as const;
  const { sessao, erro } = await exigirAdmin({ codigoNaHora: acao !== 'definir_plano', permissao: acao ? PERMISSAO[acao] : 'equipe' });
  if (erro) return erro;
  const { admin } = sessao;

  const alvo = typeof body.user_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.user_id) ? body.user_id : '';
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 500) : '';
  const confirmacao = typeof body.confirmacao === 'string' ? body.confirmacao.trim().toLowerCase() : '';
  if (!acao || !alvo) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (motivo.length < 5) return respostaJson({ ok: false, error: 'Escreva o motivo (pelo menos 5 letras).' }, 400);

  if (alvo === sessao.userId) return respostaJson({ ok: false, error: 'Você não pode fazer isso com a sua própria conta.' }, 400);
  if ((await ehAdministrador(admin, alvo)) === true) {
    return respostaJson({ ok: false, error: 'Essa pessoa faz parte da equipe da administração. Tire ela da equipe primeiro.' }, 400);
  }

  const { data: alvoDados, error: erroAlvo } = await admin.auth.admin.getUserById(alvo);
  const emailAlvo = (alvoDados?.user?.email || '').toLowerCase();
  if (erroAlvo || !alvoDados?.user) return respostaJson({ ok: false, error: 'Conta não encontrada.' }, 404);
  if ((acao === 'suspender' || acao === 'encerrar' || acao === 'apagar') && confirmacao !== emailAlvo) {
    return respostaJson({ ok: false, error: 'Digite o e-mail da conta exatamente como aparece para confirmar.' }, 400);
  }

  const { data: configAntes } = await admin
    .from('configuracoes_usuario')
    .select('status_conta, suspensa_em, encerrada_em, apagar_apos, nome_produtora, nome_estudio, plano, plano_valor, plano_vencimento, teste_ate, observacao_admin')
    .eq('user_id', alvo)
    .maybeSingle();
  const antes = acao === 'definir_plano'
    ? {
      plano: configAntes?.plano ?? null,
      plano_valor: configAntes?.plano_valor ?? null,
      plano_vencimento: configAntes?.plano_vencimento ?? null,
      teste_ate: configAntes?.teste_ate ?? null,
    }
    : { status_conta: configAntes?.status_conta || 'ativa', apagar_apos: configAntes?.apagar_apos ?? null };

  // Reativar: o financeiro só tira do somente leitura; suspensa/encerrada é com o dono.
  if (acao === 'reativar') {
    const permissaoReativar = configAntes?.status_conta === 'somente_leitura' ? 'reativar_leitura' : 'reativar';
    if (!pode(sessao.papel, permissaoReativar)) {
      return respostaJson({ ok: false, error: 'O seu nível de acesso não permite reativar esta conta. Fale com o dono do CRM.' }, 403);
    }
  }

  if (acao === 'apagar') {
    const liberado = configAntes?.status_conta === 'encerrada' && configAntes?.apagar_apos && new Date(configAntes.apagar_apos).getTime() <= Date.now();
    if (!liberado) return respostaJson({ ok: false, error: `Só dá para apagar de vez uma conta encerrada há ${DIAS_PARA_APAGAR} dias.` }, 400);
  }

  let novoPlano: Record<string, unknown> | null = null;
  if (acao === 'definir_plano') {
    const plano = typeof body.plano === 'string' && PLANOS.includes(body.plano) ? body.plano : '';
    const valor = typeof body.plano_valor === 'number' && Number.isFinite(body.plano_valor) && body.plano_valor >= 0 && body.plano_valor < 100000
      ? Math.round(body.plano_valor * 100) / 100
      : null;
    if (!plano) return respostaJson({ ok: false, error: 'Escolha um plano.' }, 400);
    novoPlano = {
      plano,
      plano_valor: valor,
      plano_vencimento: dataOuNulo(body.plano_vencimento),
      teste_ate: dataOuNulo(body.teste_ate),
      observacao_admin: typeof body.observacao === 'string' ? body.observacao.trim().slice(0, 500) || null : null,
    };
  }

  // Primeiro o registro. Se não der para registrar, a ação não acontece.
  const registrado = await registrarAuditoria(sessao, request, {
    acao,
    contaAlvo: alvo,
    contaAlvoEmail: emailAlvo,
    motivo,
    detalhes: novoPlano ? { antes, depois: novoPlano } : { antes },
  });
  if (!registrado) {
    return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi feito. A atualização do banco já rodou?' }, 500);
  }

  // Avisa o cliente por e-mail (se o envio estiver ligado). Nunca trava a ação.
  const nomeEstudio = (configAntes?.nome_produtora as string) || (configAntes?.nome_estudio as string) || '';
  const avisarCliente = (tipo: 'suspender' | 'somente_leitura' | 'encerrar' | 'reativar', apagarApos?: string) =>
    body.avisar_cliente === false ? Promise.resolve(false) : enviarEmail(emailMudancaConta(emailAlvo, nomeEstudio, tipo, apagarApos));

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
    await avisarCliente('suspender');
    return respostaJson({ ok: true, statusConta: 'suspensa' });
  }

  if (acao === 'encerrar') {
    const agora = new Date();
    const apagarApos = new Date(agora.getTime() + DIAS_PARA_APAGAR * 86_400_000).toISOString();
    const { error: erroBan } = await admin.auth.admin.updateUserById(alvo, { ban_duration: SUSPENSAO_LONGA });
    if (erroBan) return falhou('bloquear_login', erroBan.message);
    const { error: erroConfig } = await admin
      .from('configuracoes_usuario')
      .upsert({ user_id: alvo, status_conta: 'encerrada', encerrada_em: agora.toISOString(), apagar_apos: apagarApos }, { onConflict: 'user_id' });
    if (erroConfig) return falhou('marcar_encerrada', erroConfig.message);
    const { error: erroSessoes } = await admin.rpc('admin_encerrar_sessoes', { alvo });
    if (erroSessoes) return falhou('derrubar_sessoes', erroSessoes.message);
    await avisarCliente('encerrar', apagarApos);
    return respostaJson({ ok: true, statusConta: 'encerrada', apagarApos });
  }

  if (acao === 'apagar') {
    const { data: linhas, error: erroDados } = await admin.rpc('admin_apagar_dados_conta', { alvo });
    if (erroDados) return falhou('apagar_dados', erroDados.message);
    const { error: erroUsuario } = await admin.auth.admin.deleteUser(alvo);
    if (erroUsuario) return falhou('apagar_login', erroUsuario.message);
    await registrarAuditoria(sessao, request, {
      acao, contaAlvo: alvo, contaAlvoEmail: emailAlvo, motivo, resultado: 'ok',
      detalhes: { etapa: 'concluido', linhas_apagadas: typeof linhas === 'number' ? linhas : null },
    });
    return respostaJson({ ok: true, apagada: true });
  }

  if (acao === 'definir_plano' && novoPlano) {
    const { error: erroPlano } = await admin
      .from('configuracoes_usuario')
      .upsert({ user_id: alvo, ...novoPlano }, { onConflict: 'user_id' });
    if (erroPlano) return falhou('salvar_plano', erroPlano.message);
    return respostaJson({ ok: true });
  }

  if (acao === 'somente_leitura') {
    const { error: erroConfig } = await admin
      .from('configuracoes_usuario')
      .upsert({ user_id: alvo, status_conta: 'somente_leitura' }, { onConflict: 'user_id' });
    if (erroConfig) return falhou('marcar_somente_leitura', erroConfig.message);
    await avisarCliente('somente_leitura');
    return respostaJson({ ok: true, statusConta: 'somente_leitura' });
  }

  if (acao === 'reativar') {
    const { error: erroBan } = await admin.auth.admin.updateUserById(alvo, { ban_duration: 'none' });
    if (erroBan) return falhou('liberar_login', erroBan.message);
    const { error: erroConfig } = await admin
      .from('configuracoes_usuario')
      .upsert({ user_id: alvo, status_conta: 'ativa', suspensa_em: null, encerrada_em: null, apagar_apos: null }, { onConflict: 'user_id' });
    if (erroConfig) return falhou('marcar_ativa', erroConfig.message);
    await avisarCliente('reativar');
    return respostaJson({ ok: true, statusConta: 'ativa' });
  }

  const { data: apagadas, error: erroSessoes } = await admin.rpc('admin_encerrar_sessoes', { alvo });
  if (erroSessoes) return falhou('derrubar_sessoes', erroSessoes.message);
  return respostaJson({ ok: true, sessoesEncerradas: typeof apagadas === 'number' ? apagadas : 0 });
}
