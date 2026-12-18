import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ANTECEDENCIAS_POSSIVEIS, CONFIG_PADRAO, enviarTeste, normalizarConfig } from '@/lib/lembretes-agenda';
import { pushDisponivel } from '@/lib/push';
import { ponteConfigurada } from '@/lib/whatsapp-ponte';
import { whatsappInternacional } from '@/lib/envio-contrato';

// Preferências dos lembretes da agenda da conta logada.
// GET: lê. PUT: salva. POST: manda um teste agora.

export const maxDuration = 30;

const semCache = { 'Cache-Control': 'no-store' };
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: semCache });

async function usuarioLogado() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

async function lerConfig(userId: string) {
  const { data, error } = await createAdminClient().from('lembretes_agenda').select('*').eq('user_id', userId).maybeSingle();
  return { config: normalizarConfig(data, userId), salvo: Boolean(data), tabelaExiste: !error };
}

export async function GET() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const { config, salvo, tabelaExiste } = await lerConfig(user.id);
  return json({
    ok: true,
    config,
    salvo,
    tabelaExiste,
    whatsappDisponivel: ponteConfigurada(),
    pushDisponivel: pushDisponivel(),
    antecedenciasPossiveis: ANTECEDENCIAS_POSSIVEIS,
  });
}

export async function PUT(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const corpo = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const config = normalizarConfig({ ...CONFIG_PADRAO, ...corpo } as never, user.id);
  if (config.telefone && !whatsappInternacional(config.telefone)) {
    return json({ ok: false, error: 'Confira o número: use DDD + número, ex.: (82) 99999-9999.' }, 400);
  }
  if (config.ativo && !config.telefone) {
    return json({ ok: false, error: 'Informe o número que vai receber os lembretes.' }, 400);
  }
  const { error } = await createAdminClient().from('lembretes_agenda').upsert(
    { ...config, atualizado_em: new Date().toISOString() },
    { onConflict: 'user_id' },
  );
  if (error) {
    return json({ ok: false, error: /does not exist|schema cache/i.test(error.message) ? 'Falta rodar o SQL dos lembretes no Supabase.' : 'Não foi possível salvar.' }, 500);
  }
  return json({ ok: true, config });
}

export async function POST() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const { config } = await lerConfig(user.id);
  const resultado = await enviarTeste(createAdminClient(), config);
  return json({ ok: resultado.whatsapp || resultado.push, ...resultado });
}
