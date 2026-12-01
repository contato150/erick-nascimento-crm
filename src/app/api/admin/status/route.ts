import type { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { papelDoAdministrador } from '@/lib/whatsapp-conexao';
import { emailAparelhoNovo, enviarEmail } from '@/lib/email';
import {
  VALIDADE_AUTENTICADOR_MS,
  assinaturaDoAparelho,
  ipDoPedido,
  navegadorDoPedido,
  registrarAuditoria,
  respostaJson,
  ultimoCodigoAutenticador,
} from '@/lib/admin-seguranca';

// Diz à tela se quem está logado é administrador e em que passo do
// autenticador está. Não devolve nenhum dado de cliente.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return respostaJson({ admin: false });

  const admin = createAdminClient();
  const papel = await papelDoAdministrador(admin, claims.sub);
  if (!papel) return respostaJson({ admin: false });

  const { data: fatores } = await admin.auth.admin.mfa.listFactors({ userId: claims.sub });
  const temFator = (fatores?.factors || []).some((fator) => fator.factor_type === 'totp' && fator.status === 'verified');
  if (!temFator) return respostaJson({ admin: true, autenticador: 'sem_fator' });

  const ultimoCodigo = ultimoCodigoAutenticador(claims.amr);
  const valido = claims.aal === 'aal2' && ultimoCodigo !== null && Date.now() - ultimoCodigo <= VALIDADE_AUTENTICADOR_MS;
  if (!valido) return respostaJson({ admin: true, autenticador: 'precisa_codigo' });

  // Aparelho novo para o administrador vira alerta no registro.
  const sessao = { userId: claims.sub, email: typeof claims.email === 'string' ? claims.email : '', admin, papel };
  const assinatura = assinaturaDoAparelho(request);
  const { data: conhecido } = await admin
    .from('admin_aparelhos')
    .select('assinatura')
    .eq('admin_id', claims.sub)
    .eq('assinatura', assinatura)
    .maybeSingle();
  if (conhecido) {
    await admin.from('admin_aparelhos').update({ ultimo_acesso: new Date().toISOString() }).eq('admin_id', claims.sub).eq('assinatura', assinatura);
  } else {
    const { count } = await admin.from('admin_aparelhos').select('assinatura', { count: 'exact', head: true }).eq('admin_id', claims.sub);
    await admin.from('admin_aparelhos').insert({ admin_id: claims.sub, assinatura, navegador: navegadorDoPedido(request) });
    if ((count || 0) > 0) {
      await registrarAuditoria(sessao, request, { acao: 'login_aparelho_novo', resultado: 'alerta' });
      await enviarEmail(emailAparelhoNovo(sessao.email, navegadorDoPedido(request), ipDoPedido(request)));
    }
  }

  const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { count: alertas } = await admin
    .from('admin_auditoria')
    .select('id', { count: 'exact', head: true })
    .eq('resultado', 'alerta')
    .gte('criado_em', desde);

  return respostaJson({ admin: true, autenticador: 'ok', papel, alertasSemana: alertas || 0 });
}
