import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import { readIntegrationPayload, WebhookPayloadError } from '@/lib/integration-webhook-payload';

const noCache = { 'Cache-Control': 'no-store' };
const TOKEN = /^[a-f0-9]{64}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function texto(valor: unknown, max = 300) {
  return typeof valor === 'string' ? valor.trim().slice(0, max) : '';
}

function falha(mensagem: string, status: number) {
  return NextResponse.json({ error: mensagem }, { status, headers: noCache });
}

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token') || '';
    if (!TOKEN.test(token)) return falha('Link inválido.', 400);
    const supabase = createAdminClient();
    const { data: cadastro } = await supabase.from('cadastros_cliente').select('lead_id, dados, preenchido_em').eq('token', token).maybeSingle();
    if (!cadastro) return falha('Este link não existe ou foi trocado. Peça um novo ao fotógrafo.', 404);
    const { data: lead } = await supabase.from('orcamentos_leads').select('cliente_nome, cliente_telefone, cliente_email').eq('id', cadastro.lead_id).maybeSingle();
    return NextResponse.json({
      nome: lead?.cliente_nome || '',
      telefone: lead?.cliente_telefone || '',
      email: lead?.cliente_email || '',
      preenchido: Boolean(cadastro.preenchido_em),
      dados: isRecord(cadastro.dados) ? cadastro.dados : {},
    }, { headers: noCache });
  } catch (err) {
    return falha(err instanceof SupabaseAdminConfigurationError ? err.message : 'Não foi possível abrir o formulário.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    let payload: unknown;
    try {
      ({ payload } = await readIntegrationPayload(req, 100_000));
    } catch (error) {
      if (error instanceof WebhookPayloadError) return falha(error.message, error.status);
      throw error;
    }
    if (!isRecord(payload)) return falha('Dados inválidos.', 400);
    const token = texto(payload.token, 100);
    if (!TOKEN.test(token)) return falha('Link inválido.', 400);
    if (payload.aceitou_lgpd !== true) return falha('Confirme o aviso de privacidade para enviar.', 400);
    const d = isRecord(payload.dados) ? payload.dados : {};
    const extraBruto = isRecord(d.extra) ? d.extra : {};
    const extra: Record<string, string> = {};
    for (const [chave, valor] of Object.entries(extraBruto)) extra[chave.slice(0, 60)] = texto(valor, 200);
    const tipo = d.tipo_documento === 'cnpj' ? 'cnpj' : 'cpf';
    const dados = {
      tipo_documento: tipo,
      nome: texto(d.nome), email: texto(d.email), whatsapp: texto(d.whatsapp, 30),
      cpf: texto(d.cpf, 20), cnpj: texto(d.cnpj, 25), rg: texto(d.rg, 30), instagram: texto(d.instagram, 60),
      cep: texto(d.cep, 12), rua: texto(d.rua), numero: texto(d.numero, 20), complemento: texto(d.complemento, 80),
      bairro: texto(d.bairro, 80), cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(),
      local_evento: texto(d.local_evento, 500), extra,
      testemunha_nome: texto(d.testemunha_nome), testemunha_cpf: texto(d.testemunha_cpf, 20),
    };
    if (!dados.nome) return falha('Informe o nome.', 400);
    const supabase = createAdminClient();
    const { data: cadastro } = await supabase.from('cadastros_cliente').select('id, lead_id').eq('token', token).maybeSingle();
    if (!cadastro) return falha('Este link não existe ou foi trocado.', 404);
    const { error } = await supabase.from('cadastros_cliente').update({ dados, preenchido_em: new Date().toISOString() }).eq('id', cadastro.id);
    if (error) {
      console.error('Falha ao salvar cadastro do cliente.', error.message);
      return falha('Não foi possível enviar agora. Tente de novo em instantes.', 500);
    }
    // Atualiza o orçamento com o que o cliente informou (sem apagar o que já existe).
    const atualizacao: Record<string, string> = {};
    if (dados.email) atualizacao.cliente_email = dados.email;
    if (Object.keys(atualizacao).length) await supabase.from('orcamentos_leads').update(atualizacao).eq('id', cadastro.lead_id);
    return NextResponse.json({ ok: true }, { status: 201, headers: noCache });
  } catch (err) {
    return falha(err instanceof SupabaseAdminConfigurationError ? err.message : 'Não foi possível enviar.', 500);
  }
}
