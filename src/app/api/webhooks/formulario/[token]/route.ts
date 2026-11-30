import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import {
  boundedText,
  getPayloadField,
  parseWebhookAmount,
  parseWebhookDate,
  readIntegrationPayload,
  WebhookPayloadError,
} from '@/lib/integration-webhook-payload';

type RouteContext = { params: Promise<{ token: string }> };
type WebhookForm = {
  id: string;
  nome: string;
  user_id: string;
  origem: string;
  especialidade_padrao: string;
  ativo: boolean;
};

const headersNoCache = { 'Cache-Control': 'no-store' };

function jsonError(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: headersNoCache });
}

async function buscarWebhook(token: string): Promise<
  | { webhook: WebhookForm; error?: never }
  | { webhook?: never; error: Response }
> {
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return { error: jsonError('Webhook não encontrado.', 404) };
  }
  let supabase: ReturnType<typeof createAdminClient>;
  try {
    supabase = createAdminClient();
  } catch (error) {
    if (error instanceof SupabaseAdminConfigurationError) {
      return { error: jsonError(error.message, 500) };
    }
    console.error('Configuração do Supabase Admin indisponível para webhook de formulário.', error);
    return { error: jsonError('Integração temporariamente indisponível.', 503) };
  }

  const { data, error } = await supabase
    .from('webhooks_formularios')
    .select('id, user_id, nome, origem, especialidade_padrao, ativo')
    .eq('token', token)
    .maybeSingle();
  if (error) {
    console.error('Falha ao consultar webhook de formulário.', error.message);
    return { error: jsonError('Não foi possível validar este webhook.', 503) };
  }
  if (!data) return { error: jsonError('Webhook não encontrado.', 404) };
  return { webhook: data as WebhookForm };
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { token } = await context.params;
  const result = await buscarWebhook(token);
  if (result.error) return result.error;
  if (!result.webhook.ativo) return jsonError('Este webhook está pausado.', 403);
  return NextResponse.json(
    {
      ok: true,
      nome: result.webhook.nome,
      origem: result.webhook.origem,
      modo: 'captura',
    },
    { headers: headersNoCache },
  );
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { token } = await context.params;
  const result = await buscarWebhook(token);
  if (result.error) return result.error;
  const webhook = result.webhook;
  if (!webhook.ativo) return jsonError('Este webhook está pausado.', 403);

  try {
    const { fields } = await readIntegrationPayload(request);
    const nome = boundedText(getPayloadField(fields, [
      'nome', 'nome completo', 'name', 'full name', 'your-name', 'customer name', 'client name',
    ]), 160);
    const telefone = boundedText(getPayloadField(fields, [
      'telefone', 'whatsapp', 'phone', 'phone number', 'mobile', 'celular', 'tel', 'your-phone',
    ]), 40);
    const email = boundedText(getPayloadField(fields, [
      'email', 'e-mail', 'your-email', 'email address', 'customer email',
    ]), 254);
    const tipo = boundedText(getPayloadField(fields, [
      'tipo de trabalho', 'tipo trabalho', 'tipo_trabalho', 'service', 'serviço', 'evento', 'event type',
    ]), 120);
    const pacote = boundedText(getPayloadField(fields, [
      'pacote', 'pacote de interesse', 'package', 'package interest', 'plano',
    ]), 120);
    const dataEventoRaw = getPayloadField(fields, [
      'data do evento', 'data_evento', 'event date', 'date of event', 'data',
    ]);
    const observacoes = boundedText(getPayloadField(fields, [
      'mensagem', 'message', 'observações', 'observacoes', 'notes', 'comments', 'your-message',
    ]), 4000);
    const valorRaw = getPayloadField(fields, [
      'valor estimado', 'valor_estimado', 'estimated value', 'budget', 'orcamento', 'orçamento',
    ]);
    if (!nome && !telefone && !email) {
      return jsonError('Informe pelo menos nome, telefone/WhatsApp ou e-mail no formulário.', 400);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError('O e-mail enviado pelo formulário não é válido.', 400);
    }
    const dataEvento = dataEventoRaw ? parseWebhookDate(dataEventoRaw) : null;
    if (dataEventoRaw && !dataEvento) {
      return jsonError('A data do evento deve estar no formato AAAA-MM-DD ou DD/MM/AAAA.', 400);
    }
    const valorEstimado = valorRaw ? parseWebhookAmount(valorRaw) : 0;
    if (valorEstimado === null) return jsonError('O valor estimado enviado não é válido.', 400);

    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc('capturar_lead_formulario', {
      p_token: token,
      p_lead: {
        cliente_nome: nome,
        cliente_telefone: telefone,
        cliente_email: email,
        tipo_trabalho: tipo || webhook.especialidade_padrao,
        pacote_interesse: pacote,
        data_evento: dataEvento,
        observacoes,
        valor_estimado: valorEstimado,
      },
    });
    if (error) {
      console.error('Falha ao salvar lead recebido pelo webhook de formulário.', error.message);
      if (error.message.includes('Webhook inexistente ou inativo')) {
        return jsonError('Este webhook foi pausado ou removido.', 403);
      }
      return jsonError('Não foi possível salvar o lead. Tente novamente mais tarde.', 500);
    }
    const result = data as { leadId?: unknown; origem?: unknown } | null;
    if (typeof result?.leadId !== 'string' || typeof result.origem !== 'string') {
      console.error('A RPC capturar_lead_formulario retornou um resultado inesperado.');
      return jsonError('O lead foi recebido, mas não foi possível confirmar o resultado.', 500);
    }
    return NextResponse.json(
      { ok: true, leadId: result.leadId, origem: result.origem },
      { status: 201, headers: headersNoCache },
    );
  } catch (error) {
    if (error instanceof WebhookPayloadError) {
      return jsonError(error.message, error.status);
    }
    console.error('Erro inesperado ao processar webhook de formulário.', error);
    return jsonError('Não foi possível processar o formulário.', 500);
  }
}
