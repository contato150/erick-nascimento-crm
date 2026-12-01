import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const noCache = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).origin !== request.nextUrl.origin) {
    return NextResponse.json({ ok: false, error: 'Origem da solicitação inválida.' }, { status: 403, headers: noCache });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ ok: false, error: 'Faça login para desconectar o Google Agenda.' }, { status: 401, headers: noCache });
  }

  const tokensDb = createAdminClient();
  const { data: linha, error: readError } = await tokensDb
    .from('google_tokens')
    .select('access_token, refresh_token')
    .eq('user_id', user.id)
    .maybeSingle();
  const config = linha ? { google_access_token: linha.access_token as string | null, google_refresh_token: linha.refresh_token as string | null } : null;
  if (readError) {
    return NextResponse.json({ ok: false, error: 'Não foi possível consultar a conexão Google.' }, { status: 500, headers: noCache });
  }
  const token = config?.google_refresh_token || config?.google_access_token;
  if (!token) return NextResponse.json({ ok: true, desconectado: true }, { headers: noCache });

  let revokeResponse: Response;
  try {
    revokeResponse = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Não foi possível contatar o Google para revogar o acesso.' }, { status: 502, headers: noCache });
  }
  if (!revokeResponse.ok) {
    return NextResponse.json({ ok: false, error: 'O Google não confirmou a revogação. A conexão foi mantida.' }, { status: 502, headers: noCache });
  }

  const { error: saveError } = await tokensDb
    .from('google_tokens')
    .delete()
    .eq('user_id', user.id);
  // Limpa também as colunas antigas, caso ainda tenham algo.
  await supabase
    .from('configuracoes_usuario')
    .update({ google_access_token: null, google_refresh_token: null })
    .eq('user_id', user.id);
  if (saveError) {
    console.error('A autorização Google foi revogada, mas não foi possível limpar os tokens locais.', saveError.message);
    return NextResponse.json({ ok: false, error: 'A autorização foi revogada, mas o CRM não conseguiu limpar os tokens locais.' }, { status: 500, headers: noCache });
  }
  return NextResponse.json({ ok: true, desconectado: true }, { headers: noCache });
}
