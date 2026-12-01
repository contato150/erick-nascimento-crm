import type { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ehAdministrador } from '@/lib/whatsapp-conexao';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';

// Modo suporte: o administrador vê a conta de um cliente SÓ PARA LEITURA,
// por 30 minutos, com motivo, e só se o cliente liberou o acesso.
// Esta rota nunca grava nada nas tabelas do cliente.

const DURACAO_MS = 30 * 60 * 1000;
const UUID = /^[0-9a-f-]{36}$/i;

function mascararDocumento(valor: unknown) {
  if (typeof valor !== 'string' || !valor.trim()) return null;
  const digitos = valor.replace(/\D/g, '');
  return digitos.length >= 4 ? `•••${digitos.slice(-2)}` : '•••';
}

async function sessaoAtiva(admin: SupabaseClient, adminId: string, sessaoId: string) {
  const { data } = await admin
    .from('admin_sessoes_suporte')
    .select('id, conta_alvo, motivo, iniciada_em, expira_em, encerrada_em')
    .eq('id', sessaoId)
    .eq('admin_id', adminId)
    .maybeSingle();
  if (!data || data.encerrada_em) return null;
  if (Date.parse(data.expira_em as string) <= Date.now()) {
    await admin.from('admin_sessoes_suporte').update({ encerrada_em: new Date().toISOString(), encerrada_por: 'tempo' }).eq('id', sessaoId).is('encerrada_em', null);
    return null;
  }
  return data;
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const acao = body.acao === 'encerrar' ? 'encerrar' : body.acao === 'iniciar' ? 'iniciar' : '';
  if (!acao) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);

  const { sessao, erro } = await exigirAdmin({ codigoNaHora: acao === 'iniciar', permissao: acao === 'iniciar' ? 'suporte' : 'ver' });
  if (erro) return erro;
  const { admin } = sessao;

  if (acao === 'encerrar') {
    const sessaoId = typeof body.sessao_id === 'string' && UUID.test(body.sessao_id) ? body.sessao_id : '';
    if (!sessaoId) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
    const { data } = await admin
      .from('admin_sessoes_suporte')
      .update({ encerrada_em: new Date().toISOString(), encerrada_por: 'admin' })
      .eq('id', sessaoId)
      .eq('admin_id', sessao.userId)
      .is('encerrada_em', null)
      .select('conta_alvo')
      .maybeSingle();
    if (data) await registrarAuditoria(sessao, request, { acao: 'suporte_encerrar', contaAlvo: data.conta_alvo as string, detalhes: { sessao: sessaoId } });
    return respostaJson({ ok: true });
  }

  const alvo = typeof body.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : '';
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 500) : '';
  if (!alvo) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (motivo.length < 5) return respostaJson({ ok: false, error: 'Escreva o motivo (pelo menos 5 letras).' }, 400);
  if (alvo === sessao.userId || (await ehAdministrador(admin, alvo)) === true) {
    return respostaJson({ ok: false, error: 'O modo suporte é só para contas de clientes.' }, 400);
  }

  const { data: config } = await admin.from('configuracoes_usuario').select('suporte_permitido').eq('user_id', alvo).maybeSingle();
  if (!config?.suporte_permitido) {
    return respostaJson({
      ok: false,
      codigo: 'sem_permissao',
      error: 'Este cliente não liberou o acesso do suporte. Peça para ele ligar "Permitir acesso do suporte" em Integrações.',
    }, 403);
  }

  const { data: alvoDados } = await admin.auth.admin.getUserById(alvo);
  const emailAlvo = alvoDados?.user?.email || '';
  const expiraEm = new Date(Date.now() + DURACAO_MS).toISOString();

  const registrado = await registrarAuditoria(sessao, request, { acao: 'suporte_iniciar', contaAlvo: alvo, contaAlvoEmail: emailAlvo, motivo, detalhes: { expira_em: expiraEm } });
  if (!registrado) return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então o acesso não foi aberto.' }, 500);

  const { data: nova, error: erroSessao } = await admin
    .from('admin_sessoes_suporte')
    .insert({ admin_id: sessao.userId, conta_alvo: alvo, motivo, expira_em: expiraEm })
    .select('id, expira_em')
    .single();
  if (erroSessao || !nova) return respostaJson({ ok: false, error: 'Não foi possível abrir o modo suporte. A atualização do banco já rodou?' }, 500);

  return respostaJson({ ok: true, sessaoId: nova.id, expiraEm: nova.expira_em });
}

export async function GET(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin();
  if (erro) return erro;
  const { admin } = sessao;

  const sessaoId = request.nextUrl.searchParams.get('sessao') || '';
  if (!UUID.test(sessaoId)) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  const ativa = await sessaoAtiva(admin, sessao.userId, sessaoId);
  if (!ativa) return respostaJson({ ok: false, codigo: 'sessao_encerrada', error: 'O modo suporte terminou. Abra de novo se precisar.' }, 410);

  const uid = ativa.conta_alvo as string;
  // Confere de novo: se o cliente desligou a permissão, o acesso para na hora.
  const { data: configBruta } = await admin.from('configuracoes_usuario').select('*').eq('user_id', uid).maybeSingle();
  if (!configBruta?.suporte_permitido) {
    await admin.from('admin_sessoes_suporte').update({ encerrada_em: new Date().toISOString(), encerrada_por: 'cliente' }).eq('id', sessaoId).is('encerrada_em', null);
    return respostaJson({ ok: false, codigo: 'sessao_encerrada', error: 'O cliente desligou o acesso do suporte.' }, 410);
  }

  // Configurações sem nenhum token, segredo ou chave.
  const configuracoes = Object.fromEntries(
    Object.entries(configBruta).filter(([chave]) => !/token|secret|senha|key|cifrad|channel|resource|sync/i.test(chave)),
  );

  const [clientes, orcamentos, contratos, agenda, financeiro, mensagens, whatsapp] = await Promise.all([
    admin.from('clientes').select('id, nome, whatsapp, email, cidade, estado, origem, cpf, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(300),
    admin.from('orcamentos_leads').select('id, cliente_nome, tipo_trabalho, status, valor_estimado, data_evento, proximo_followup_em, updated_at').eq('user_id', uid).order('updated_at', { ascending: false }).limit(300),
    admin.from('contratos').select('id, numero_contrato, titulo_projeto, status, valor_total, data_evento, assinado_em, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(300),
    admin.from('agendamentos').select('id, titulo, tipo_trabalho, data_inicio, data_fim, status, localizacao').eq('user_id', uid).order('data_inicio', { ascending: false }).limit(300),
    admin.from('lancamentos_financeiros').select('id, tipo, categoria, descricao, valor, data_vencimento, data_pagamento, status').eq('user_id', uid).order('data_vencimento', { ascending: false }).limit(300),
    admin.from('conversas_whatsapp').select('id, created_at, direcao, cliente_nome, mensagem, status_envio, erro_envio').eq('user_id', uid).order('created_at', { ascending: false }).limit(100),
    admin.from('whatsapp_conexoes').select('numero_exibicao, status, ultimo_erro, origem, updated_at').eq('user_id', uid).maybeSingle(),
  ]);

  return respostaJson({
    ok: true,
    sessao: { id: ativa.id, expiraEm: ativa.expira_em, motivo: ativa.motivo },
    configuracoes,
    whatsapp: whatsapp.data || null,
    clientes: (clientes.data || []).map(({ cpf, ...resto }) => ({ ...resto, documento: mascararDocumento(cpf) })),
    orcamentos: orcamentos.data || [],
    contratos: contratos.data || [],
    agenda: agenda.data || [],
    financeiro: financeiro.data || [],
    mensagens: (mensagens.data || []).map((item) => ({ ...item, mensagem: typeof item.mensagem === 'string' ? item.mensagem.slice(0, 400) : item.mensagem })),
  });
}
