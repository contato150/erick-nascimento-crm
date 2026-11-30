import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import { readIntegrationPayload, WebhookPayloadError } from '@/lib/integration-webhook-payload';

const noCache = { 'Cache-Control': 'no-store' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token');
    if (!token) return NextResponse.json({ error: 'Token inválido.' }, { status: 400 });
    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from('contratos')
      .select('*, clientes(nome, email)')
      .eq('token_assinatura', token)
      .single();
    if (error || !data) return NextResponse.json({ error: 'Contrato não encontrado.' }, { status: 404 });
    return NextResponse.json({ contrato: data }, { headers: noCache });
  } catch (err) {
    const message = err instanceof SupabaseAdminConfigurationError
      ? err.message
      : 'Não foi possível carregar o contrato.';
    return NextResponse.json({ error: message }, { status: 500, headers: noCache });
  }
}

export async function POST(req: NextRequest) {
  try {
    let payload: unknown;
    try {
      ({ payload } = await readIntegrationPayload(req, 2_500_000));
    } catch (error) {
      if (error instanceof WebhookPayloadError) {
        return NextResponse.json({ error: error.message }, { status: error.status, headers: noCache });
      }
      throw error;
    }
    if (!isRecord(payload)) {
      return NextResponse.json({ error: 'Os dados da assinatura são inválidos.' }, { status: 400, headers: noCache });
    }
    const token = typeof payload.token === 'string' ? payload.token.trim() : '';
    const clienteDados = payload.cliente_dados;
    const textoFinal = typeof payload.texto_final === 'string' ? payload.texto_final : '';
    const assinatura = typeof payload.assinatura_base64 === 'string' ? payload.assinatura_base64 : '';
    if (!token || !isRecord(clienteDados) || !textoFinal || !assinatura) {
      return NextResponse.json({ error: 'Token, dados do cliente, contrato e assinatura são obrigatórios.' }, { status: 400, headers: noCache });
    }
    if (payload.aceitou_lgpd !== true) {
      return NextResponse.json({ error: 'É necessário confirmar o aviso de privacidade.' }, { status: 400, headers: noCache });
    }

    const supabaseAdmin = createAdminClient();
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
    const userAgent = req.headers.get('user-agent') || '';
    const { data, error } = await supabaseAdmin.rpc('concluir_fechamento_contrato_v2', {
      p_token: token,
      p_cliente_dados: clienteDados,
      p_texto_final: textoFinal,
      p_assinatura_base64: assinatura,
      p_assinado_ip: ip,
      p_user_agent: userAgent,
      p_aceitou_termo_imagem: payload.aceitou_termo_imagem === true,
      p_aceitou_lgpd: true,
    });
    if (error || !data) {
      console.error('Falha ao concluir assinatura por endpoint legado.', error?.message || 'Sem resultado da RPC.');
      return NextResponse.json({ error: 'Não foi possível concluir a assinatura. Confira os dados e os aceites.' }, { status: 400, headers: noCache });
    }
    return NextResponse.json({ ok: true, resultado: data }, { status: 201, headers: noCache });
  } catch (err) {
    const message = err instanceof SupabaseAdminConfigurationError
      ? err.message
      : 'Não foi possível concluir a assinatura.';
    return NextResponse.json({ error: message }, { status: 500, headers: noCache });
  }
}
