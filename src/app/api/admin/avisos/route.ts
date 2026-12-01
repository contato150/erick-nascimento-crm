import type { NextRequest } from 'next/server';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';
import { emailAvisoGeral, emailLigado, enviarEmails } from '@/lib/email';

// Avisos gerais: uma faixa no topo do CRM de todos os clientes.
export async function GET() {
  const { sessao, erro } = await exigirAdmin();
  if (erro) return erro;
  const { data, error } = await sessao.admin.from('avisos_gerais').select('*').order('criado_em', { ascending: false }).limit(50);
  if (error) return respostaJson({ ok: false, error: 'Não foi possível ler os avisos. A atualização do banco já rodou?' }, 500);
  const agora = Date.now();
  const avisos = (data || []).map((aviso) => ({ ...aviso, no_ar: Boolean(aviso.ativo) && (!aviso.expira_em || Date.parse(aviso.expira_em) > agora) }));
  return respostaJson({ ok: true, avisos, emailLigado: emailLigado() });
}

export async function POST(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ permissao: 'avisos' });
  if (erro) return erro;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  }

  if (body.acao === 'desativar') {
    const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : '';
    if (!id) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
    const { error } = await sessao.admin.from('avisos_gerais').update({ ativo: false }).eq('id', id);
    if (error) return respostaJson({ ok: false, error: 'Não foi possível tirar o aviso.' }, 500);
    await registrarAuditoria(sessao, request, { acao: 'aviso_desativar', detalhes: { id } });
    return respostaJson({ ok: true });
  }

  const mensagem = typeof body.mensagem === 'string' ? body.mensagem.trim().slice(0, 400) : '';
  const tipo = body.tipo === 'alerta' ? 'alerta' : 'info';
  const dias = typeof body.dias === 'number' && body.dias > 0 && body.dias <= 90 ? Math.round(body.dias) : null;
  if (mensagem.length < 3) return respostaJson({ ok: false, error: 'Escreva a mensagem do aviso.' }, 400);
  const expiraEm = dias ? new Date(Date.now() + dias * 86_400_000).toISOString() : null;
  const { data, error } = await sessao.admin.from('avisos_gerais').insert({ mensagem, tipo, expira_em: expiraEm }).select('id').single();
  if (error) return respostaJson({ ok: false, error: 'Não foi possível publicar o aviso.' }, 500);
  await registrarAuditoria(sessao, request, { acao: 'aviso_criar', detalhes: { id: data.id, mensagem, tipo, expira_em: expiraEm, por_email: body.por_email === true } });

  // Também por e-mail: para todas as contas de clientes que ainda usam o CRM.
  let emailsEnviados = 0;
  if (body.por_email === true && emailLigado()) {
    const usuarios: { id: string; email?: string }[] = [];
    for (let pagina = 1; pagina <= 20; pagina += 1) {
      const { data: lista } = await sessao.admin.auth.admin.listUsers({ page: pagina, perPage: 1000 });
      usuarios.push(...(lista?.users || []));
      if (!lista || lista.users.length < 1000) break;
    }
    const { data: travadas } = await sessao.admin.from('configuracoes_usuario').select('user_id').in('status_conta', ['suspensa', 'encerrada']);
    const fora = new Set([sessao.userId, ...((travadas || []).map((linha) => linha.user_id as string))]);
    const destinos = usuarios.filter((usuario) => usuario.email && !fora.has(usuario.id));
    emailsEnviados = await enviarEmails(destinos.map((usuario) => emailAvisoGeral(usuario.email as string, mensagem)));
  }
  return respostaJson({ ok: true, emailsEnviados });
}
