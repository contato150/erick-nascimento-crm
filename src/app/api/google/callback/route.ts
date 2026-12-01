import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { googleErrorMessage, readGoogleResponse } from '@/lib/google-calendar';

function voltarComErro(appUrl: string, motivo: string) {
  const url = new URL(appUrl);
  url.searchParams.set('aba', 'agenda');
  url.searchParams.set('google', 'erro');
  url.searchParams.set('motivo', motivo);
  return NextResponse.redirect(url.toString());
}

export async function GET(request: NextRequest) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, '');
  const code = request.nextUrl.searchParams.get('code');
  const googleError = request.nextUrl.searchParams.get('error');
  const state = request.nextUrl.searchParams.get('state');

  if (googleError) {
    return voltarComErro(appUrl, googleError === 'access_denied' ? 'negado' : 'google');
  }

  if (!code) {
    return voltarComErro(appUrl, 'google');
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { etapa: 'supabase_auth', erro: authError?.message || 'Usuário não autenticado.' },
      { status: 401 }
    );
  }

  if (!state || request.cookies.get('google_oauth_state')?.value !== state) {
    return voltarComErro(appUrl, 'expirou');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { etapa: 'google_config', erro: 'Credenciais OAuth do Google não configuradas.' },
      { status: 500 }
    );
  }

  let tokenResponse: Response;
  try {
    tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${appUrl}/api/google/callback`,
        grant_type: 'authorization_code',
      }),
      cache: 'no-store',
    });
  } catch (error) {
    return NextResponse.json(
      {
        etapa: 'google_token_exchange',
        erro: error instanceof Error ? error.message : 'Falha ao contatar o Google.',
      },
      { status: 502 }
    );
  }
  const tokens = await readGoogleResponse(tokenResponse);
  if (!tokenResponse.ok || typeof tokens.access_token !== 'string') {
    return NextResponse.json(
      {
        etapa: 'google_token_exchange',
        erro: googleErrorMessage(tokens, `HTTP ${tokenResponse.status}`),
        google: tokens,
      },
      { status: 400 }
    );
  }

  const tokensDb = createAdminClient();
  const { data: tokenSalvo, error: readError } = await tokensDb
    .from('google_tokens')
    .select('refresh_token')
    .eq('user_id', user.id)
    .maybeSingle();
  const existingConfig = tokenSalvo ? { google_refresh_token: tokenSalvo.refresh_token as string | null } : null;
  if (readError) {
    return NextResponse.json(
      { etapa: 'supabase_read', erro: readError.message },
      { status: 500 }
    );
  }

  const refreshToken =
    typeof tokens.refresh_token === 'string'
      ? tokens.refresh_token
      : existingConfig?.google_refresh_token;
  if (!refreshToken) {
    return NextResponse.json(
      {
        etapa: 'google_token_exchange',
        erro: 'O Google não retornou um refresh_token. Revogue o acesso do app na conta Google e tente conectar novamente.',
      },
      { status: 400 }
    );
  }

  const { error: saveError } = await tokensDb
    .from('google_tokens')
    .upsert(
      {
        user_id: user.id,
        access_token: tokens.access_token,
        refresh_token: refreshToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  if (saveError) {
    return NextResponse.json(
      { etapa: 'supabase_upsert', erro: saveError.message },
      { status: 500 }
    );
  }

  const response = NextResponse.redirect(`${appUrl}/?google=conectado`);
  response.cookies.set('google_oauth_state', '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: appUrl.startsWith('https://'),
    path: '/api/google/callback',
    maxAge: 0,
  });
  return response;
}
  
