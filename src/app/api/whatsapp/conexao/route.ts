import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  cifrarToken,
  conexaoDoUsuario,
  consultarNumeroNaMeta,
  criptografiaDisponivel,
  gerarTokenWebhook,
  inscreverAppNaWaba,
} from '@/lib/whatsapp-conexao';

// WhatsApp da conta logada: ver, conectar (com os dados da Meta) e desconectar.

const headersNoCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: headersNoCache });
}

async function usuarioLogado() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

export async function GET() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const conexao = await conexaoDoUsuario(createAdminClient(), user.id);
  return json({
    ok: true,
    criptografia: criptografiaDisponivel(),
    conexao: conexao
      ? {
          origem: conexao.origem,
          status: conexao.status,
          numero: conexao.numeroExibicao,
          nome: conexao.nomeExibicao,
          phoneNumberId: conexao.phoneNumberId,
          ultimoErro: conexao.ultimoErro,
          conectadoEm: conexao.conectadoEm,
          funcionando: Boolean(conexao.token),
        }
      : null,
  });
}

export async function POST(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);
  if (!criptografiaDisponivel()) {
    return json({ ok: false, error: 'Falta configurar a chave WHATSAPP_TOKEN_KEY no servidor para guardar o token com segurança.' }, 503);
  }

  let body: { phone_number_id?: unknown; waba_id?: unknown; token?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const phoneNumberId = typeof body.phone_number_id === 'string' ? body.phone_number_id.replace(/\D/g, '') : '';
  const wabaId = typeof body.waba_id === 'string' ? body.waba_id.replace(/\D/g, '') : '';
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (phoneNumberId.length < 5 || phoneNumberId.length > 30) return json({ ok: false, error: 'Confira o ID do número de telefone.' }, 400);
  if (wabaId && (wabaId.length < 5 || wabaId.length > 30)) return json({ ok: false, error: 'Confira o ID da conta do WhatsApp Business.' }, 400);
  if (token.length < 20 || token.length > 1000 || /\s/.test(token)) return json({ ok: false, error: 'Confira o token de acesso.' }, 400);

  const admin = createAdminClient();
  const { data: dono } = await admin
    .from('whatsapp_conexoes')
    .select('user_id')
    .eq('phone_number_id', phoneNumberId)
    .maybeSingle();
  if (dono && dono.user_id !== user.id) {
    return json({ ok: false, error: 'Esse número já está conectado em outra conta do CRM.' }, 409);
  }

  const meta = await consultarNumeroNaMeta(phoneNumberId, token);
  if (!meta.ok) return json({ ok: false, error: meta.erro }, 400);

  const inscrito = wabaId ? await inscreverAppNaWaba(wabaId, token) : false;
  const agora = new Date().toISOString();
  const { error } = await admin.from('whatsapp_conexoes').upsert(
    {
      user_id: user.id,
      phone_number_id: phoneNumberId,
      waba_id: wabaId || null,
      numero_exibicao: meta.numero,
      nome_exibicao: meta.nome,
      token_cifrado: cifrarToken(token),
      origem: 'manual',
      status: 'ativo',
      ultimo_erro: null,
      conectado_em: agora,
      updated_at: agora,
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    console.error('Falha ao salvar o WhatsApp da conta.', error.message);
    return json({ ok: false, error: 'Não foi possível salvar a conexão agora.' }, 500);
  }

  // As mensagens recebidas entram pela mesma função de sempre, que pede o WhatsApp ligado e um token interno.
  const { data: config } = await admin
    .from('configuracoes_usuario')
    .select('whatsapp_webhook_token')
    .eq('user_id', user.id)
    .maybeSingle();
  const tokenWebhook = typeof config?.whatsapp_webhook_token === 'string' && /^[a-f0-9]{64}$/i.test(config.whatsapp_webhook_token)
    ? config.whatsapp_webhook_token
    : gerarTokenWebhook();
  await admin.from('configuracoes_usuario').upsert(
    { user_id: user.id, whatsapp_conectado: true, whatsapp_webhook_token: tokenWebhook, updated_at: agora },
    { onConflict: 'user_id' },
  );

  return json({ ok: true, numero: meta.numero, nome: meta.nome, inscrito });
}

export async function DELETE() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const admin = createAdminClient();
  const { error } = await admin
    .from('whatsapp_conexoes')
    .update({ status: 'desconectado', token_cifrado: null, updated_at: new Date().toISOString() })
    .eq('user_id', user.id);
  if (error) return json({ ok: false, error: 'Não foi possível desconectar agora.' }, 500);
  return json({ ok: true });
}
