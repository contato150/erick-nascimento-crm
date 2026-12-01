import type { NextRequest } from 'next/server';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';
import { exportarDadosConta, respostaArquivoJson } from '@/lib/exportar-conta';

// O administrador baixa todos os dados de uma conta (pedido de portabilidade
// ou saída do cliente). Pede código novo do autenticador e motivo.
export async function GET(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ codigoNaHora: true, permissao: 'exportar' });
  if (erro) return erro;

  const alvo = request.nextUrl.searchParams.get('user_id') || '';
  const motivo = (request.nextUrl.searchParams.get('motivo') || '').trim().slice(0, 500);
  if (!/^[0-9a-f-]{36}$/i.test(alvo)) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (motivo.length < 5) return respostaJson({ ok: false, error: 'Escreva o motivo (pelo menos 5 letras).' }, 400);

  const { data } = await sessao.admin.auth.admin.getUserById(alvo);
  const email = data?.user?.email || '';
  if (!data?.user) return respostaJson({ ok: false, error: 'Conta não encontrada.' }, 404);

  const registrado = await registrarAuditoria(sessao, request, { acao: 'exportar_dados', contaAlvo: alvo, contaAlvoEmail: email, motivo });
  if (!registrado) return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi exportado.' }, 500);

  const conteudo = await exportarDadosConta(sessao.admin, alvo, email);
  return respostaArquivoJson(conteudo, `dados-${email.replace(/[^a-z0-9]+/gi, '-') || alvo}-${new Date().toISOString().slice(0, 10)}.json`);
}
