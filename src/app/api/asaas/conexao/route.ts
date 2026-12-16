import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ErroAsaas } from '@/lib/asaas';
import { cifrarToken, criptografiaDisponivel, gerarTokenWebhook } from '@/lib/whatsapp-conexao';
import {
  EVENTOS_WEBHOOK,
  chamarAsaas,
  conexaoAsaasDoUsuario,
  hashToken,
  liberarCobrancasAbertas,
  type AmbienteAsaas,
} from '@/lib/asaas-recebimentos';

// Asaas da conta logada (para cobrar os clientes dela): ver, conectar e desconectar.

const semCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: semCache });
}

async function usuarioLogado() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

function enderecoDoCrm(request: NextRequest) {
  const configurado = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  return configurado || request.nextUrl.origin;
}

export async function GET() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('asaas_conexoes')
    .select('ambiente, nome_conta, conectado_em, webhook_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) return json({ ok: true, bancoPronto: false, conexao: null });
  return json({
    ok: true,
    bancoPronto: true,
    criptografia: criptografiaDisponivel(),
    conexao: data
      ? { ambiente: data.ambiente, nome: data.nome_conta, conectadoEm: data.conectado_em, avisosLigados: Boolean(data.webhook_id) }
      : null,
  });
}

export async function POST(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);
  if (!criptografiaDisponivel()) return json({ ok: false, error: 'Falta a chave de segurança do servidor (WHATSAPP_TOKEN_KEY) para guardar a chave do Asaas.' }, 503);

  let body: { chave?: unknown; ambiente?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const chave = typeof body.chave === 'string' ? body.chave.trim() : '';
  const ambiente: AmbienteAsaas = body.ambiente === 'sandbox' ? 'sandbox' : 'producao';
  if (chave.length < 30 || chave.length > 400 || /\s/.test(chave)) return json({ ok: false, error: 'Confira a chave da API: ela começa com $aact_ e é bem longa.' }, 400);

  try {
    // 1. A chave funciona? Pega o nome da conta para mostrar na tela.
    const conta = await chamarAsaas<{ name?: string; companyName?: string; tradingName?: string }>(chave, ambiente, '/myAccount/commercialInfo/').catch(() => null);
    await chamarAsaas(chave, ambiente, '/customers?limit=1');

    // 2. Liga o aviso de pagamento (webhook) na conta Asaas da pessoa.
    const admin = createAdminClient();
    const anterior = await conexaoAsaasDoUsuario(admin, user.id);
    if (anterior?.webhookId) {
      await chamarAsaas(anterior.chave, anterior.ambiente, `/webhooks/${encodeURIComponent(anterior.webhookId)}`, { method: 'DELETE' }).catch(() => null);
    }
    // Trocou de teste para real (ou o contrário): as cobranças abertas do outro ambiente não valem mais.
    if (anterior && anterior.ambiente !== ambiente) {
      await liberarCobrancasAbertas(admin, anterior);
    }
    const tokenAviso = gerarTokenWebhook();
    const webhook = await chamarAsaas<{ id?: string }>(chave, ambiente, '/webhooks', {
      method: 'POST',
      body: {
        name: 'CRM - baixa automática das parcelas',
        url: `${enderecoDoCrm(request)}/api/webhooks/asaas-recebimentos?conta=${user.id}`,
        email: user.email,
        enabled: true,
        interrupted: false,
        apiVersion: 3,
        authToken: tokenAviso,
        sendType: 'SEQUENTIALLY',
        events: EVENTOS_WEBHOOK,
      },
    });

    const { error } = await admin.from('asaas_conexoes').upsert({
      user_id: user.id,
      chave_cifrada: cifrarToken(chave),
      ambiente,
      webhook_id: webhook.id || null,
      webhook_token_hash: hashToken(tokenAviso),
      nome_conta: conta?.tradingName || conta?.companyName || conta?.name || null,
      conectado_em: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (error) return json({ ok: false, error: 'O banco ainda não tem a tabela do Asaas. Rode o SQL de atualização no Supabase.' }, 500);
    return json({ ok: true });
  } catch (erro) {
    const mensagem = erro instanceof ErroAsaas ? erro.message : 'Não foi possível conectar o Asaas.';
    return json({ ok: false, error: mensagem }, 400);
  }
}

export async function DELETE() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const admin = createAdminClient();
  const conexao = await conexaoAsaasDoUsuario(admin, user.id);
  if (conexao?.webhookId) {
    await chamarAsaas(conexao.chave, conexao.ambiente, `/webhooks/${encodeURIComponent(conexao.webhookId)}`, { method: 'DELETE' }).catch(() => null);
  }
  if (conexao) await liberarCobrancasAbertas(admin, conexao);
  await admin.from('asaas_conexoes').delete().eq('user_id', user.id);
  return json({ ok: true });
}
