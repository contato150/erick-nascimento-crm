import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { callbackMetaSchema, parseJsonBody } from '@/lib/validation';

const supabaseAdmin = createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ ok: false, error: 'Não autorizado.' }, { status: 401 });
    }

    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: 'JSON inválido.' }, { status: 400 });
    }

    const parsed = parseJsonBody(rawJson, callbackMetaSchema);
    if (!parsed.ok) return parsed.response;

    const { wabaId, phoneNumberId, displayPhone, accessToken } = parsed.data;

    const { error } = await supabaseAdmin
      .from('configuracoes_usuario')
      .update({
        whatsapp_provider: 'meta_cloud',
        whatsapp_conectado: true,
        whatsapp_waba_id: wabaId,
        whatsapp_phone_number_id: phoneNumberId,
        whatsapp_display_phone: displayPhone || null,
        whatsapp_meta_access_token:
          accessToken && accessToken.length > 0
            ? accessToken
            : process.env.META_SYSTEM_USER_TOKEN || null,
        whatsapp_meta_conectado_em: new Date().toISOString(),
      })
      .eq('user_id', user.id);

    if (error) {
      return NextResponse.json({ ok: false, error: 'Erro ao guardar configuração.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: 'Erro interno.' }, { status: 500 });
  }
}
