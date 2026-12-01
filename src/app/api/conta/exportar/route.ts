import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { passouDoLimite, respostaJson } from '@/lib/admin-seguranca';
import { exportarDadosConta, respostaArquivoJson } from '@/lib/exportar-conta';

// O próprio cliente baixa todos os dados da conta dele.
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return respostaJson({ ok: false, error: 'Sessão expirada. Entre de novo.' }, 401);
  if (passouDoLimite(`exportar:${claims.sub}`, 5, 60 * 60 * 1000)) {
    return respostaJson({ ok: false, error: 'Você já baixou várias vezes nesta hora. Tente mais tarde.' }, 429);
  }
  const email = typeof claims.email === 'string' ? claims.email : '';
  const conteudo = await exportarDadosConta(createAdminClient(), claims.sub, email);
  return respostaArquivoJson(conteudo, `meus-dados-crm-${new Date().toISOString().slice(0, 10)}.json`);
}
