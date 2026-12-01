import type { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;
type GoogleResponseBody = Record<string, unknown>;

function asRecord(value: unknown): GoogleResponseBody {
  return value !== null && typeof value === 'object'
    ? (value as GoogleResponseBody)
    : {};
}

export async function readGoogleResponse(
  response: Response
): Promise<GoogleResponseBody> {
  const text = await response.text();
  if (!text) return {};

  try {
    return asRecord(JSON.parse(text));
  } catch {
    return { message: text };
  }
}

export function googleErrorMessage(body: GoogleResponseBody, fallback: string) {
  const error = asRecord(body.error);
  const message = error.message ?? body.error_description ?? body.message;
  return typeof message === 'string' ? message : fallback;
}

async function refreshGoogleAccessToken(
  supabase: ServerSupabaseClient,
  userId: string
): Promise<string | null> {
  // Os tokens ficam numa tabela que só o servidor lê (google_tokens).
  const tokens = createAdminClient();
  const { data: linha, error: configError } = await tokens
    .from('google_tokens')
    .select('refresh_token')
    .eq('user_id', userId)
    .maybeSingle();

  if (configError) throw new Error(`Supabase: ${configError.message}`);
  const config = linha?.refresh_token ? { google_refresh_token: linha.refresh_token as string } : null;
  if (!config) return null;

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET não estão configurados.');
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: config.google_refresh_token,
      grant_type: 'refresh_token',
    }),
    cache: 'no-store',
  });
  const body = await readGoogleResponse(response);
  const accessToken = body.access_token;

  if (!response.ok || typeof accessToken !== 'string') {
    throw new Error(
      `Google OAuth: ${googleErrorMessage(body, `HTTP ${response.status}`)}`
    );
  }

  const { error: saveError } = await tokens
    .from('google_tokens')
    .upsert(
      {
        user_id: userId,
        access_token: accessToken,
        refresh_token: config.google_refresh_token,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

  if (saveError) throw new Error(`Supabase: ${saveError.message}`);
  return accessToken;
}

export async function getValidGoogleAccessToken(
  supabase: ServerSupabaseClient,
  userId: string,
  forceRefresh = false
): Promise<string | null> {
  const { data: linha, error } = await createAdminClient()
    .from('google_tokens')
    .select('access_token, refresh_token')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(`Supabase: ${error.message}`);
  const config = linha ? { google_access_token: linha.access_token as string | null, google_refresh_token: linha.refresh_token as string | null } : null;

  if (!forceRefresh && config?.google_access_token) {
    return config.google_access_token;
  }

  if (!config?.google_refresh_token) return null;
  return refreshGoogleAccessToken(supabase, userId);
}

export async function googleCalendarRequest(
  supabase: ServerSupabaseClient,
  userId: string,
  url: string,
  init: RequestInit = {}
): Promise<Response | null> {
  const accessToken = await getValidGoogleAccessToken(supabase, userId);
  if (!accessToken) return null;

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(url, { ...init, headers, cache: 'no-store' });
  if (response.status !== 401) return response;

  const refreshedToken = await getValidGoogleAccessToken(supabase, userId, true);
  if (!refreshedToken) return response;

  const retryHeaders = new Headers(init.headers);
  retryHeaders.set('Authorization', `Bearer ${refreshedToken}`);
  return fetch(url, { ...init, headers: retryHeaders, cache: 'no-store' });
}

export function localDateTimeToIso(
  date: string,
  time: string,
  timeZone: string
): string {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(new Date(localAsUtc));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const representedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute)
  );
  const offset = representedAsUtc - localAsUtc;
  return new Date(localAsUtc - offset).toISOString();
}

export function validTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

