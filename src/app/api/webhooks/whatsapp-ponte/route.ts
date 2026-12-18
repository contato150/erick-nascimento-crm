import { after, NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { processarLembretesAgenda } from '@/lib/lembretes-agenda';
import { chavePonteConfere, enderecoDePonteValido, salvarEnderecoDaPonte } from '@/lib/whatsapp-ponte';

// A ponte do WhatsApp por QR Code informa aqui o endereço em que está respondendo
// (muda quando o túnel gratuito reinicia). Só aceita com a chave PONTE_CHAVE.

const semCache = { 'Cache-Control': 'no-store' };

// A ponte chama aqui a cada 5 minutos: aproveitamos para rodar os lembretes da agenda.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  if (!chavePonteConfere(request.headers.get('x-ponte-chave'))) {
    return NextResponse.json({ ok: false }, { status: 401, headers: semCache });
  }
  const corpo = (await request.json().catch(() => ({}))) as { url?: unknown };
  if (!enderecoDePonteValido(corpo.url)) {
    return NextResponse.json({ ok: false, error: 'Endereço inválido.' }, { status: 400, headers: semCache });
  }
  const url = new URL(corpo.url).origin;
  const ok = await salvarEnderecoDaPonte(createAdminClient(), url);
  if (!ok) return NextResponse.json({ ok: false, error: 'Não foi possível salvar.' }, { status: 500, headers: semCache });
  after(async () => {
    try {
      await processarLembretesAgenda(createAdminClient());
    } catch (falha) {
      console.warn('[lembretes-agenda] rodada falhou', falha instanceof Error ? falha.message : falha);
    }
  });
  return NextResponse.json({ ok: true }, { headers: semCache });
}
