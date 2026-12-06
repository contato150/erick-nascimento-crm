import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import { ipDaRequisicao, localizacaoDaRequisicao } from '@/lib/localizacao-ip';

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
    const tamanho = Number(req.headers.get('content-length') || '0');
    if (tamanho > 2_500_000) {
      return NextResponse.json({ error: 'A assinatura enviada é grande demais.' }, { status: 413, headers: noCache });
    }
    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: 'Os dados da assinatura são inválidos.' }, { status: 400, headers: noCache });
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
    // IP e localização vêm do servidor (não do navegador), para valerem no log de auditoria.
    const ip = ipDaRequisicao(req);
    const localizacao = localizacaoDaRequisicao(req);
    const userAgent = (req.headers.get('user-agent') || '').slice(0, 500);
    const base = {
      p_token: token,
      p_cliente_dados: clienteDados,
      p_texto_final: textoFinal,
      p_assinatura_base64: assinatura,
      p_assinado_ip: ip,
      p_user_agent: userAgent,
      p_aceitou_termo_imagem: payload.aceitou_termo_imagem === true,
      p_aceitou_lgpd: true,
    };
    let { data, error } = await supabaseAdmin.rpc('concluir_fechamento_contrato_v3', { ...base, p_localizacao: localizacao });
    if (error && (error.code === 'PGRST202' || /concluir_fechamento_contrato_v3/.test(error.message))) {
      // O SQL novo ainda não foi aplicado no Supabase: assina do jeito antigo (sem localização).
      ({ data, error } = await supabaseAdmin.rpc('concluir_fechamento_contrato_v2', base));
    }
    if (error || !data) {
      console.error('Falha ao concluir assinatura.', error?.message || 'Sem resultado da RPC.');
      const jaAssinado = /já foi assinado/i.test(error?.message || '');
      return NextResponse.json({ error: jaAssinado ? 'Este contrato já foi assinado.' : 'Não foi possível concluir a assinatura. Confira os dados e os aceites.' }, { status: 400, headers: noCache });
    }
    return NextResponse.json({ ok: true, resultado: data }, { status: 201, headers: noCache });
  } catch (err) {
    const message = err instanceof SupabaseAdminConfigurationError
      ? err.message
      : 'Não foi possível concluir a assinatura.';
    return NextResponse.json({ error: message }, { status: 500, headers: noCache });
  }
}
