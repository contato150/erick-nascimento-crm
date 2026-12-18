import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const h = { 'Cache-Control': 'no-store' };

// Texto do aviso (usado pelo service worker): um lembrete da agenda recém-enviado ou,
// senão, a última mensagem recebida de cliente.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401, headers: h });
  // Lembrete da agenda enviado agora há pouco tem prioridade (o push foi por causa dele).
  const { data: lembretes } = await supabase
    .from('lembretes_agenda_enviados')
    .select('titulo, corpo, chave, enviado_em')
    .eq('user_id', user.id)
    .gte('enviado_em', new Date(Date.now() - 2 * 60_000).toISOString())
    .order('enviado_em', { ascending: false })
    .limit(1);
  const lembrete = lembretes?.[0] as { titulo?: string; corpo?: string; chave?: string } | undefined;
  if (lembrete?.titulo) {
    return NextResponse.json({
      ok: true,
      titulo: `📅 ${lembrete.titulo}`,
      corpo: lembrete.corpo || 'Abra a agenda do CRM.',
      tag: `agenda-${lembrete.chave || 'aviso'}`,
    }, { headers: h });
  }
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
