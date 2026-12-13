import { randomInt } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  cifrarToken,
  consultarNumeroNaMeta,
  criptografiaDisponivel,
  descobrirNumeroDoApp,
  gerarTokenWebhook,
  GRAPH_VERSION,
  iniciarSincronizacaoDoApp,
  inscreverAppNaWaba,
} from '@/lib/whatsapp-conexao';

// Fim do "Conectar WhatsApp" (Cadastro Incorporado da Meta).
// O navegador manda o código que a Meta devolveu e os IDs do número e da conta.
// Aqui o código vira um token, o app passa a receber as mensagens dessa conta
// e o número fica salvo (token cifrado) para a conta logada.

const headersNoCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: headersNoCache });
}

function soDigitos(valor: unknown) {
  return typeof valor === 'string' ? valor.replace(/\D/g, '') : '';
}

async function trocarCodigoPorToken(codigo: string) {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID?.trim();
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appId || !appSecret) return { erro: 'O servidor ainda não tem o ID e a chave secreta do app da Meta.' };
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
  url.searchParams.set('client_id', appId);
  url.searchParams.set('client_secret', appSecret);
  url.searchParams.set('code', codigo);
  const resposta = await fetch(url, { cache: 'no-store' });
  const dados = (await resposta.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
  if (!resposta.ok || !dados.access_token) {
    console.error('Meta recusou a troca do código do Cadastro Incorporado.', dados.error?.message || resposta.status);
    return { erro: 'A Meta não aceitou a conexão. Tente conectar de novo.' };
  }
  return { token: dados.access_token };
}

// Número novo (fora do app WhatsApp Business) precisa ser registrado na Cloud API.
async function registrarNumero(phoneNumberId: string, token: string) {
  const pin = String(randomInt(0, 1_000_000)).padStart(6, '0');
  try {
    const resposta = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/register`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', pin }),
      cache: 'no-store',
    });
    return resposta.ok;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);
  if (!criptografiaDisponivel()) {
    return json({ ok: false, error: 'Falta configurar a chave WHATSAPP_TOKEN_KEY no servidor.' }, 503);
  }

  let body: { code?: unknown; phone_number_id?: unknown; waba_id?: unknown; coexistencia?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const codigo = typeof body.code === 'string' ? body.code.trim() : '';
  let phoneNumberId = soDigitos(body.phone_number_id);
  const wabaId = soDigitos(body.waba_id);
  const coexistencia = body.coexistencia === true;
  if (!codigo || codigo.length > 2000) return json({ ok: false, error: 'A Meta não devolveu o código da conexão.' }, 400);
  // Na coexistência a Meta devolve só a conta: o número é descoberto logo abaixo.
  if (wabaId.length < 5 || (phoneNumberId.length < 5 && !coexistencia)) {
    return json({ ok: false, error: 'A Meta não informou qual número foi escolhido. Tente de novo até o fim.' }, 400);
  }

  const troca = await trocarCodigoPorToken(codigo);
  if (!troca.token) return json({ ok: false, error: troca.erro }, 502);
  const token = troca.token;

  if (phoneNumberId.length < 5) {
    phoneNumberId = (await descobrirNumeroDoApp(wabaId, token)) || '';
    if (!phoneNumberId) {
      return json({ ok: false, error: 'A Meta conectou a conta, mas não consegui identificar o número. Tente conectar de novo.' }, 502);
    }
  }

  const admin = createAdminClient();
  const { data: dono } = await admin
    .from('whatsapp_conexoes')
    .select('user_id')
    .eq('phone_number_id', phoneNumberId)
    .maybeSingle();
  if (dono && dono.user_id !== user.id) {
    return json({ ok: false, error: 'Esse número já está conectado em outra conta do CRM.' }, 409);
  }

  const inscrito = await inscreverAppNaWaba(wabaId, token);
  const registrado = coexistencia ? true : await registrarNumero(phoneNumberId, token);
  const meta = await consultarNumeroNaMeta(phoneNumberId, token);

  const agora = new Date().toISOString();
  const { error } = await admin.from('whatsapp_conexoes').upsert(
    {
      user_id: user.id,
      phone_number_id: phoneNumberId,
      waba_id: wabaId,
      numero_exibicao: meta.ok ? meta.numero : null,
      nome_exibicao: meta.ok ? meta.nome : null,
      token_cifrado: cifrarToken(token),
      origem: 'cadastro_incorporado',
      status: 'ativo',
      ultimo_erro: inscrito && registrado ? null : 'A conexão foi salva, mas a Meta não confirmou todos os passos. Se as mensagens não chegarem, conecte de novo.',
      conectado_em: agora,
      updated_at: agora,
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    console.error('Falha ao salvar o WhatsApp do Cadastro Incorporado.', error.message);
    return json({ ok: false, error: 'Não foi possível salvar a conexão agora.' }, 500);
  }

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

  // A Meta exige esse pedido em até 24 horas para manter o número ligado ao app do celular.
  const sincronizado = coexistencia ? await iniciarSincronizacaoDoApp(phoneNumberId, token) : true;
  if (!sincronizado) {
    await admin
      .from('whatsapp_conexoes')
      .update({ ultimo_erro: 'O número foi conectado, mas a Meta não confirmou a sincronização com o celular. Se as mensagens não chegarem, conecte de novo.' })
      .eq('user_id', user.id);
  }

  return json({ ok: true, sincronizado, numero: meta.ok ? meta.numero : null, nome: meta.ok ? meta.nome : null, inscrito, registrado });
}
