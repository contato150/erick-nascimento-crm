import type { NextRequest } from 'next/server';
import { exigirAdmin, respostaJson } from '@/lib/admin-seguranca';

// Registro de auditoria do painel (somente leitura).
export async function GET(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin();
  if (erro) return erro;

  const conta = request.nextUrl.searchParams.get('conta');
  let consulta = sessao.admin
    .from('admin_auditoria')
    .select('id, criado_em, admin_email, acao, conta_alvo, conta_alvo_email, motivo, resultado, detalhes, ip, navegador')
    .order('criado_em', { ascending: false })
    .limit(300);
  if (conta && /^[0-9a-f-]{36}$/i.test(conta)) consulta = consulta.eq('conta_alvo', conta);

  const { data, error } = await consulta;
  if (error) return respostaJson({ ok: false, error: 'Não foi possível ler o registro. A atualização do banco já rodou?' }, 500);
  return respostaJson({ ok: true, registros: data || [] });
}
