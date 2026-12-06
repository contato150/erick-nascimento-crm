import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/lib/supabase/server';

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

    const { wabaId, phoneNumberId, displayPhone, accessToken } = await req.json();

    if (typeof wabaId !== 'string' || !wabaId.trim() || typeof phoneNumberId !== 'string' || !phoneNumberId.trim()) {
      return NextResponse.json(
        { ok: false, error: 'wabaId e phoneNumberId são obrigatórios.' },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from('configuracoes_usuario')
      .update({
        whatsapp_provider: 'meta_cloud',
        whatsapp_conectado: true,
        whatsapp_waba_id: wabaId.trim(),
        whatsapp_phone_number_id: phoneNumberId.trim(),
        whatsapp_display_phone: typeof displayPhone === 'string' ? displayPhone.trim() : null,
        whatsapp_meta_access_token:
          typeof accessToken === 'string' && accessToken.trim()
            ? accessToken.trim()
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
