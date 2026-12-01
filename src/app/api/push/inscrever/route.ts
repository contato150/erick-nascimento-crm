import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const h = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: 'Sessão expirada.' }, { status: 401, headers: h });
  const corpo = await request.json().catch(() => null) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  const endpoint = corpo?.endpoint || '';
  const p256dh = corpo?.keys?.p256dh || '';
  const auth = corpo?.keys?.auth || '';
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) {
    return NextResponse.json({ ok: false, error: 'Inscrição inválida.' }, { status: 400, headers: h });
  }
  const { error } = await createAdminClient()
    .from('push_inscricoes')
    .upsert({ user_id: user.id, endpoint, p256dh, auth }, { onConflict: 'endpoint' });
  if (error) return NextResponse.json({ ok: false, error: 'Não foi possível salvar o aviso.' }, { status: 500, headers: h });
  return NextResponse.json({ ok: true }, { headers: h });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401, headers: h });
  const corpo = await request.json().catch(() => null) as { endpoint?: string } | null;
  if (corpo?.endpoint) await createAdminClient().from('push_inscricoes').delete().eq('user_id', user.id).eq('endpoint', corpo.endpoint);
  return NextResponse.json({ ok: true }, { headers: h });
}
