import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function compararSeguro(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('hub.mode');
  const token = req.nextUrl.searchParams.get('hub.verify_token') || '';
  const challenge = req.nextUrl.searchParams.get('hub.challenge');
  const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN || '';

  if (mode === 'subscribe' && expectedToken && compararSeguro(token, expectedToken)) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: 'Token de verificação inválido.' }, { status: 403 });
}

export async function POST(req: NextRequest) {
  try {
    const appSecret = process.env.META_APP_SECRET;
    if (!appSecret) {
      return NextResponse.json({ ok: false, error: 'Webhook não configurado.' }, { status: 500 });
    }

    const assinatura = req.headers.get('x-hub-signature-256') || '';
    if (!assinatura.startsWith('sha256=')) {
      return NextResponse.json({ ok: false, error: 'Assinatura ausente.' }, { status: 401 });
    }

    const rawBody = await req.text();
    const esperado = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex')}`;

    if (!compararSeguro(assinatura, esperado)) {
      return NextResponse.json({ ok: false, error: 'Assinatura inválida.' }, { status: 401 });
    }

    const body = JSON.parse(rawBody);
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

    const echo = field === 'smb_message_echoes' ? value?.message_echoes?.[0] : null;
    if (echo) {
      const telefone = String(echo.to || '').replace(/\D/g, '');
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
          .update({ mensagens: lista, total_mensagens: lista.length, ultima_mensagem_em: agora })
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

    const message = value?.messages?.[0];
    if (!message) {
      return NextResponse.json({ ok: true });
    }

    const telefone = String(message.from || '').replace(/\D/g, '');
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
        .update({ mensagens: lista, total_mensagens: lista.length, ultima_mensagem_em: agora })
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
  } catch {
    return NextResponse.json({ ok: false, error: 'Erro no webhook.' }, { status: 500 });
  }
}
