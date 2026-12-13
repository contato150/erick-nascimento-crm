import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { POST as receberWhatsApp } from '@/app/api/webhooks/whatsapp/route';

// Endereço cadastrado no painel da Meta (URL de callback do app).
// A confirmação do endereço usa META_WEBHOOK_VERIFY_TOKEN. As mensagens seguem
// para o mesmo processamento de /api/webhooks/whatsapp, que confere a assinatura
// da Meta e descobre a conta pelo número que recebeu a mensagem.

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
  return receberWhatsApp(req);
}
