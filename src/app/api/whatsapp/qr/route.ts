import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { gerarTokenWebhook } from '@/lib/whatsapp-conexao';
import { chamarPonte, enderecoDaPonte, estadoDaPonte, PonteIndisponivel, ponteConfigurada } from '@/lib/whatsapp-ponte';

// WhatsApp por QR Code (como o WhatsApp Web).
// GET: situação da conexão da conta logada (e o QR Code, quando há um para escanear).
// POST: começa a conexão e devolve o QR Code. DELETE: desconecta e apaga a sessão.

const semCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: semCache });
}

async function usuarioLogado() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

function origemPublica(request: NextRequest) {
  const env = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  return env && /^https:\/\//.test(env) ? env : request.nextUrl.origin;
}

function erro(e: unknown) {
  if (e instanceof PonteIndisponivel) return json({ ok: false, error: e.message }, 503);
  console.error('[whatsapp-qr] falha inesperada', e);
  return json({ ok: false, error: 'Não foi possível falar com o servidor do WhatsApp.' }, 500);
}

export async function GET() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  if (!ponteConfigurada()) return json({ ok: true, disponivel: false });
  const admin = createAdminClient();
  const { url, online } = await enderecoDaPonte(admin);
  if (!url || !online) return json({ ok: true, disponivel: true, online: false, estado: null });
  try {
    const dados = await chamarPonte(admin, `/sessoes/${user.id}`);
    return json({ ok: true, disponivel: true, online: true, estado: estadoDaPonte(dados.estado) });
  } catch (e) {
    if (e instanceof PonteIndisponivel) return json({ ok: true, disponivel: true, online: false, estado: null, error: e.message });
    return erro(e);
  }
}

export async function POST(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);
  if (!ponteConfigurada()) return json({ ok: false, error: 'A conexão por QR Code ainda não está disponível.' }, 503);
  const admin = createAdminClient();

  // As mensagens entram pelo webhook da conta, que pede o WhatsApp ligado e o token interno.
  const { data: config } = await admin
    .from('configuracoes_usuario')
    .select('whatsapp_webhook_token')
    .eq('user_id', user.id)
    .maybeSingle();
  const token = typeof config?.whatsapp_webhook_token === 'string' && /^[a-f0-9]{64}$/i.test(config.whatsapp_webhook_token)
    ? config.whatsapp_webhook_token
    : gerarTokenWebhook();
  const { error: erroConfig } = await admin.from('configuracoes_usuario').upsert(
    { user_id: user.id, whatsapp_conectado: true, whatsapp_webhook_token: token, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  );
  if (erroConfig) {
    console.error('[whatsapp-qr] falha ao ligar o recebimento', erroConfig.message);
    return json({ ok: false, error: 'Não foi possível preparar o recebimento agora.' }, 500);
  }

  const webhook = `${origemPublica(request)}/api/webhooks/whatsapp?token=${token}`;
  try {
    const dados = await chamarPonte(admin, `/sessoes/${user.id}`, { method: 'POST', body: { webhook } });
    return json({ ok: true, estado: estadoDaPonte(dados.estado) });
  } catch (e) {
    return erro(e);
  }
}

export async function DELETE() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  if (!ponteConfigurada()) return json({ ok: false, error: 'A conexão por QR Code não está disponível.' }, 503);
  try {
    await chamarPonte(createAdminClient(), `/sessoes/${user.id}`, { method: 'DELETE' });
    return json({ ok: true });
  } catch (e) {
    return erro(e);
  }
}
