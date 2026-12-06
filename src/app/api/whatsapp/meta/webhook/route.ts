import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('hub.mode');
  const token = req.nextUrl.searchParams.get('hub.verify_token');
  const challenge = req.nextUrl.searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: 'Token de verificação inválido.' }, { status: 403 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const changeObj = body?.entry?.[0]?.changes?.[0];
    const field = changeObj?.field;
    const value = changeObj?.value;
    const phoneNumberId = value?.metadata?.phone_number_id;

    if (!phoneNumberId) {
      return NextResponse.json({ ok: true });
    }

    const { data: config } = await supabaseAdmin
      .from('configuracoes_usuario')
      .select('user_id, whatsapp_criar_cards_auto')
      .eq('whatsapp_phone_number_id', phoneNumberId)
      .maybeSingle();

    if (!config) {
      return NextResponse.json({ ok: true, ignored: 'phone_number_id não vinculado' });
    }

    // 1. Mensagem enviada pelo próprio celular (Coexistência: smb_message_echoes)
    const echo = field === 'smb_message_echoes' ? value?.message_echoes?.[0] : null;
    if (echo) {
      const telefone = echo.to;
      const texto = echo.text?.body || '[Mídia enviada pelo celular]';
      const agora = new Date().toISOString();
      const novaMsg = { remetente: 'voce', autor: 'voce', texto, timestamp: agora, id: echo.id };

      const { data: conversa } = await supabaseAdmin
        .from('conversas_whatsapp')
        .select('id, mensagens')
        .eq('user_id', config.user_id)
        .eq('contato_telefone', telefone)
        .maybeSingle();

      if (conversa) {
        const lista = Array.isArray(conversa.mensagens) ? [...conversa.mensagens, novaMsg] : [novaMsg];
        await supabaseAdmin
          .from('conversas_whatsapp')
          .update({
            mensagens: lista,
            total_mensagens: lista.length,
            ultima_mensagem_em: agora,
          })
          .eq('id', conversa.id);
      } else {
        await supabaseAdmin.from('conversas_whatsapp').insert({
          user_id: config.user_id,
          contato_nome: telefone,
          contato_telefone: telefone,
          origem: 'WhatsApp',
          total_mensagens: 1,
          mensagens: [novaMsg],
          ultima_mensagem_em: agora,
        });
      }

      return NextResponse.json({ ok: true, type: 'echo' });
    }

    // 2. Mensagem recebida de cliente (messages)
    const message = value?.messages?.[0];
    if (!message) {
      return NextResponse.json({ ok: true });
    }

    const telefone = message.from;
    const nome = value?.contacts?.[0]?.profile?.name || telefone;
    const texto = message.text?.body || '[Mídia recebida]';
    const agora = new Date().toISOString();

    let { data: lead } = await supabaseAdmin
      .from('orcamentos_leads')
      .select('id')
      .eq('user_id', config.user_id)
      .eq('cliente_telefone', telefone)
      .maybeSingle();

    if (!lead && config.whatsapp_criar_cards_auto !== false) {
      const { data: novoLead } = await supabaseAdmin
        .from('orcamentos_leads')
        .insert({
          user_id: config.user_id,
          cliente_nome: nome,
          cliente_telefone: telefone,
          origem: 'WhatsApp',
          status: 'novo',
        })
        .select('id')
        .single();
      lead = novoLead;
    }

    const { data: conversa } = await supabaseAdmin
      .from('conversas_whatsapp')
      .select('id, mensagens')
      .eq('user_id', config.user_id)
      .eq('contato_telefone', telefone)
      .maybeSingle();

    const novaMsg = { remetente: 'cliente', autor: 'cliente', texto, timestamp: agora, id: message.id };

    if (conversa) {
      const lista = Array.isArray(conversa.mensagens) ? [...conversa.mensagens, novaMsg] : [novaMsg];
      await supabaseAdmin
        .from('conversas_whatsapp')
        .update({
          mensagens: lista,
          total_mensagens: lista.length,
          ultima_mensagem_em: agora,
        })
        .eq('id', conversa.id);
    } else {
      await supabaseAdmin.from('conversas_whatsapp').insert({
        user_id: config.user_id,
        lead_id: lead?.id || null,
        contato_nome: nome,
        contato_telefone: telefone,
        origem: 'WhatsApp',
        total_mensagens: 1,
        mensagens: [novaMsg],
        ultima_mensagem_em: agora,
      });
    }

    return NextResponse.json({ ok: true, type: 'message' });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro no webhook.' },
      { status: 500 }
    );
  }
}
