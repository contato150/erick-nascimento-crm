import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  try {
    const { userId, wabaId, phoneNumberId, displayPhone, accessToken } = await req.json();

    if (!userId || !wabaId || !phoneNumberId) {
      return NextResponse.json(
        { ok: false, error: 'userId, wabaId e phoneNumberId são obrigatórios.' },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from('configuracoes_usuario')
      .update({
        whatsapp_provider: 'meta_cloud',
        whatsapp_conectado: true,
        whatsapp_waba_id: wabaId,
        whatsapp_phone_number_id: phoneNumberId,
        whatsapp_display_phone: displayPhone || null,
        whatsapp_meta_access_token: accessToken || process.env.META_SYSTEM_USER_TOKEN || null,
        whatsapp_meta_conectado_em: new Date().toISOString(),
      })
      .eq('user_id', userId);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro interno.' },
      { status: 500 }
    );
  }
}
