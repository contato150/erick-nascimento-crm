import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const h = { 'Cache-Control': 'no-store' };

// Texto do aviso: a última mensagem recebida de cliente (usada pelo service worker).
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401, headers: h });
  const { data } = await supabase
    .from('conversas_whatsapp')
    .select('cliente_nome, cliente_telefone, mensagem, direcao')
    .eq('user_id', user.id)
    .neq('direcao', 'saida')
    .order('created_at', { ascending: false })
    .limit(1);
  const m = data?.[0] as { cliente_nome?: string; cliente_telefone?: string; mensagem?: string } | undefined;
  if (!m) return NextResponse.json({ ok: true }, { headers: h });
  const quem = m.cliente_nome?.trim() || m.cliente_telefone || 'Cliente';
  const texto = (m.mensagem || '').trim();
  return NextResponse.json({
    ok: true,
    titulo: `WhatsApp · ${quem}`,
    corpo: texto.length > 120 ? `${texto.slice(0, 120)}…` : texto || 'Nova mensagem',
    tag: `whatsapp-${m.cliente_telefone || 'novo'}`,
  }, { headers: h });
}
