import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { parseJsonBody, sendMetaSchema } from '@/lib/validation';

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

    const parsed = parseJsonBody(rawJson, sendMetaSchema);
    if (!parsed.ok) return parsed.response;

    const { telefone: telefoneLimpo, mensagem: mensagemLimpa } = parsed.data;
    const userId = user.id;

    const { data: config } = await supabaseAdmin
      .from('configuracoes_usuario')
      .select('whatsapp_phone_number_id, whatsapp_meta_access_token')
      .eq('user_id', userId)
      .maybeSingle();

    const phoneNumberId = config?.whatsapp_phone_number_id;
    const accessToken = config?.whatsapp_meta_access_token || process.env.META_SYSTEM_USER_TOKEN;

    if (!phoneNumberId || !accessToken) {
      return NextResponse.json(
        { ok: false, error: 'WhatsApp oficial ainda não conectado (falta Phone Number ID ou Token).' },
        { status: 400 }
      );
    }

    const metaRes = await fetch(`https://graph.facebook.com/v22.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: telefoneLimpo,
        type: 'text',
        text: { body: mensagemLimpa },
      }),
    });

    const metaData = await metaRes.json();

    if (!metaRes.ok) {
      return NextResponse.json(
        { ok: false, error: metaData?.error?.message || 'Erro ao enviar mensagem pela Meta.' },
        { status: metaRes.status }
      );
    }

    const agora = new Date().toISOString();
    const novaMsg = {
      remetente: 'voce',
      autor: 'voce',
      texto: mensagemLimpa,
      timestamp: agora,
      id: metaData?.messages?.[0]?.id || undefined,
    };

    const { data: conversa } = await supabaseAdmin
      .from('conversas_whatsapp')
      .select('id, mensagens')
      .eq('user_id', userId)
      .eq('contato_telefone', telefoneLimpo)
      .maybeSingle();

    if (conversa) {
      const lista = Array.isArray(conversa.mensagens) ? [...conversa.mensagens, novaMsg] : [novaMsg];
      await supabaseAdmin
        .from('conversas_whatsapp')
        .update({ mensagens: lista, total_mensagens: lista.length, ultima_mensagem_em: agora })
        .eq('id', conversa.id);
    } else {
      await supabaseAdmin.from('conversas_whatsapp').insert({
        user_id: userId,
        contato_nome: telefoneLimpo,
        contato_telefone: telefoneLimpo,
        origem: 'WhatsApp',
        total_mensagens: 1,
        mensagens: [novaMsg],
        ultima_mensagem_em: agora,
      });
    }

    return NextResponse.json({ ok: true, messageId: metaData?.messages?.[0]?.id || null });
  } catch {
    return NextResponse.json({ ok: false, error: 'Erro interno ao enviar mensagem.' }, { status: 500 });
  }
}
