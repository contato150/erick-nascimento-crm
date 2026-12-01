import type { NextRequest } from 'next/server';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';

// Avisos gerais: uma faixa no topo do CRM de todos os clientes.
export async function GET() {
  const { sessao, erro } = await exigirAdmin();
  if (erro) return erro;
  const { data, error } = await sessao.admin.from('avisos_gerais').select('*').order('criado_em', { ascending: false }).limit(50);
  if (error) return respostaJson({ ok: false, error: 'Não foi possível ler os avisos. A atualização do banco já rodou?' }, 500);
  const agora = Date.now();
  const avisos = (data || []).map((aviso) => ({ ...aviso, no_ar: Boolean(aviso.ativo) && (!aviso.expira_em || Date.parse(aviso.expira_em) > agora) }));
  return respostaJson({ ok: true, avisos });
}

export async function POST(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin();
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
  await registrarAuditoria(sessao, request, { acao: 'aviso_criar', detalhes: { id: data.id, mensagem, tipo, expira_em: expiraEm } });
  return respostaJson({ ok: true });
}
