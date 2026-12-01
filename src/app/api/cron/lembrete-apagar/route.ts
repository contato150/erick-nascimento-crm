import type { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { emailApagarEmBreve, emailLigado, enviarEmail } from '@/lib/email';

// Roda uma vez por dia (vercel.json). Avisa por e-mail quem tem a conta
// encerrada e vai ter os dados apagados daqui a 7 dias.
// A Vercel manda "Authorization: Bearer <CRON_SECRET>" quando CRON_SECRET existe.
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get('authorization') !== `Bearer ${segredo}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  if (!emailLigado()) return Response.json({ ok: true, enviados: 0, motivo: 'e-mail desligado' });

  const admin = createAdminClient();
  const agora = Date.now();
  const inicio = new Date(agora + 6 * 86_400_000).toISOString();
  const fim = new Date(agora + 7 * 86_400_000).toISOString();
  const { data, error } = await admin
    .from('configuracoes_usuario')
    .select('user_id, apagar_apos, nome_produtora, nome_estudio')
    .eq('status_conta', 'encerrada')
    .gt('apagar_apos', inicio)
    .lte('apagar_apos', fim);
  if (error) return Response.json({ ok: false }, { status: 500 });

  let enviados = 0;
  for (const linha of data || []) {
    const { data: usuario } = await admin.auth.admin.getUserById(linha.user_id as string);
    const email = usuario?.user?.email;
    if (!email) continue;
    const nome = (linha.nome_produtora as string) || (linha.nome_estudio as string) || '';
    if (await enviarEmail(emailApagarEmBreve(email, nome, linha.apagar_apos as string))) enviados += 1;
  }
  return Response.json({ ok: true, enviados });
}
