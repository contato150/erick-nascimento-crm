import type { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { processarLembretesAgenda } from '@/lib/lembretes-agenda';
import { chavePonteConfere } from '@/lib/whatsapp-ponte';

// Rodada dos lembretes da agenda. Normalmente quem dispara é a ponte do WhatsApp (a cada 5 min,
// em /api/webhooks/whatsapp-ponte); esta rota serve para um agendador externo ou teste manual.
// Aceita o CRON_SECRET (Bearer) ou a chave da ponte (x-ponte-chave).

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  const porCron = Boolean(segredo) && request.headers.get('authorization') === `Bearer ${segredo}`;
  if (!porCron && !chavePonteConfere(request.headers.get('x-ponte-chave'))) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const resultado = await processarLembretesAgenda(createAdminClient(), { forcar: true });
  return Response.json({ ok: true, ...resultado });
}
