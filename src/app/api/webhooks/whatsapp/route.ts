import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { enviarPushAoUsuario } from '@/lib/push';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import {
  boundedText,
  getPayloadField,
  parseWebhookDate,
  readIntegrationPayload,
  WebhookPayloadError,
} from '@/lib/integration-webhook-payload';
import { contaDoNumero, marcarSaidaDaConta, phoneNumberIdDoAmbiente } from '@/lib/whatsapp-conexao';
import { normalizarTelefone } from '@/lib/whatsapp-telefone';

type WhatsAppConfig = {
  user_id: string;
  whatsapp_webhook_token: string;
  whatsapp_conectado: boolean;
  whatsapp_criar_cards_auto: boolean;
  whatsapp_instancia_nome: string;
};
type IncomingMessage = {
  provider_message_id: string | null;
  cliente_nome: string;
  cliente_telefone: string;
  mensagem: string;
  autor: 'cliente' | 'voce';
  timestamp: string;
  tipo_trabalho: string;
  pacote_interesse: string;
  data_evento: string | null;
  payload: Record<string, unknown>;
  /** Número do CRM que recebeu a mensagem (só no formato da Meta). */
  phone_number_id?: string;
};

const headersNoCache = { 'Cache-Control': 'no-store' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function errorJson(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: headersNoCache });
}

function getWebhookToken(request: NextRequest) {
  return (
    request.nextUrl.searchParams.get('token')?.trim() ||
    request.headers.get('x-webhook-token')?.trim() ||
    request.nextUrl.searchParams.get('hub.verify_token')?.trim() ||
    ''
  );
}

async function findConfig(token: string): Promise<
  | { config: WhatsAppConfig; error?: never }
  | { config?: never; error: Response }
> {
  const normalizedToken = token.trim();
  if (!/^[a-f0-9]{64}$/i.test(normalizedToken)) {
    return { error: errorJson('Webhook do WhatsApp não encontrado.', 404) };
  }
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('configuracoes_usuario')
      .select('user_id, whatsapp_webhook_token, whatsapp_conectado, whatsapp_criar_cards_auto, whatsapp_instancia_nome')
      .eq('whatsapp_webhook_token', normalizedToken)
      .maybeSingle();
    if (error) {
      console.error('Falha ao consultar as configurações do webhook WhatsApp.', error.message);
      return { error: errorJson('Não foi possível validar o webhook do WhatsApp.', 503) };
    }
    if (!data || data.whatsapp_webhook_token !== normalizedToken) {
      return { error: errorJson('Webhook do WhatsApp não encontrado.', 404) };
    }
    return { config: data as WhatsAppConfig };
  } catch (error) {
    if (error instanceof SupabaseAdminConfigurationError) {
      return { error: errorJson(error.message, 500) };
    }
    console.error('Configuração do Supabase Admin indisponível para webhook WhatsApp.', error);
    return { error: errorJson('Integração temporariamente indisponível.', 503) };
  }
}

function ehEventoMeta(payload: unknown) {
  return isRecord(payload) && payload.object === 'whatsapp_business_account' && Array.isArray(payload.entry);
}

const CAMPOS_DE_SINCRONIZACAO = new Set(['history', 'smb_app_state_sync']);

/** Contas (waba_id) que a Meta avisou que saíram do CRM. */
function contasDesconectadas(payload: unknown): string[] {
  if (!isRecord(payload)) return [];
  const contas = new Set<string>();
  for (const entry of asArray(payload.entry)) {
    if (!isRecord(entry)) continue;
    for (const change of asArray(entry.changes)) {
      if (!isRecord(change) || change.field !== 'account_update' || !isRecord(change.value)) continue;
      const evento = text(change.value.event);
      const info = isRecord(change.value.waba_info) ? change.value.waba_info : {};
      const conta = evento === 'PARTNER_REMOVED' ? text(info.waba_id) : evento === 'ACCOUNT_OFFBOARDED' ? text(entry.id) : '';
      if (conta) contas.add(conta);
    }
  }
  return [...contas];
}

function metaMessages(payload: unknown): IncomingMessage[] {
  if (!isRecord(payload)) return [];
  const messages: IncomingMessage[] = [];
  for (const entryValue of asArray(payload.entry)) {
    if (!isRecord(entryValue)) continue;
    for (const changeValue of asArray(entryValue.changes)) {
      if (!isRecord(changeValue) || !isRecord(changeValue.value)) continue;
      // Conversas e contatos antigos do celular não viram mensagens nem cards no CRM.
      if (CAMPOS_DE_SINCRONIZACAO.has(text(changeValue.field))) continue;
      const value = changeValue.value;
      const metadata = isRecord(value.metadata) ? value.metadata : {};
      const phoneNumberId = text(metadata.phone_number_id);
      const contacts = new Map<string, string>();
      for (const contactValue of asArray(value.contacts)) {
        if (!isRecord(contactValue)) continue;
        const profile = isRecord(contactValue.profile) ? contactValue.profile : {};
        const waId = text(contactValue.wa_id);
        const name = text(profile.name);
        if (waId && name) contacts.set(waId, name);
      }
      for (const messageValue of asArray(value.messages)) {
        if (!isRecord(messageValue)) continue;
        const phone = boundedText(text(messageValue.from), 40);
        if (!phone) continue;
        const messageType = text(messageValue.type) || 'mensagem';
        const textBody = isRecord(messageValue.text) ? text(messageValue.text.body) : '';
        const imageCaption = isRecord(messageValue.image) ? text(messageValue.image.caption) : '';
        const documentCaption = isRecord(messageValue.document) ? text(messageValue.document.caption) : '';
        const interactive = isRecord(messageValue.interactive) ? messageValue.interactive : {};
        const buttonReply = isRecord(interactive.button_reply) ? text(interactive.button_reply.title) : '';
        const listReply = isRecord(interactive.list_reply) ? text(interactive.list_reply.title) : '';
        const content = textBody || imageCaption || documentCaption || buttonReply || listReply || `Mensagem recebida (${messageType}).`;
        messages.push({
          provider_message_id: boundedText(text(messageValue.id), 200) || null,
          cliente_nome: boundedText(contacts.get(phone) || '', 160),
          cliente_telefone: phone,
          mensagem: boundedText(content, 10000),
          autor: 'cliente',
          timestamp: dataMetaTimestamp(messageValue.timestamp),
          tipo_trabalho: '',
          pacote_interesse: '',
          data_evento: null,
          payload: { provider: 'whatsapp-cloud', message_type: messageType },
          phone_number_id: phoneNumberId || undefined,
        });
      }
      // Mensagens que a pessoa mandou pelo app WhatsApp Business no celular (smb_message_echoes).
      for (const echoValue of asArray(value.message_echoes)) {
        if (!isRecord(echoValue)) continue;
        const phone = boundedText(text(echoValue.to), 40);
        if (!phone) continue;
        const messageType = text(echoValue.type) || 'mensagem';
        const textBody = isRecord(echoValue.text) ? text(echoValue.text.body) : '';
        const imageCaption = isRecord(echoValue.image) ? text(echoValue.image.caption) : '';
        const documentCaption = isRecord(echoValue.document) ? text(echoValue.document.caption) : '';
        messages.push({
          provider_message_id: boundedText(text(echoValue.id), 200) || null,
          cliente_nome: '',
          cliente_telefone: phone,
          mensagem: boundedText(textBody || imageCaption || documentCaption || `Mensagem enviada pelo celular (${messageType}).`, 10000),
          autor: 'voce',
          timestamp: dataMetaTimestamp(echoValue.timestamp),
          tipo_trabalho: '',
          pacote_interesse: '',
          data_evento: null,
          payload: { provider: 'whatsapp-cloud', message_type: messageType, origem: 'app-celular' },
          phone_number_id: phoneNumberId || undefined,
        });
      }
    }
  }
  return messages;
}

function dataMetaTimestamp(value: unknown) {
  const segundos = Number(value);
  return Number.isFinite(segundos) && segundos > 0
    ? new Date(segundos * 1000).toISOString()
    : new Date().toISOString();
}

function dataGenericTimestamp(value: string) {
  const numero = Number(value);
  const data = Number.isFinite(numero) && numero > 0
    ? new Date(numero < 10_000_000_000 ? numero * 1000 : numero)
    : new Date(value);
  return Number.isFinite(data.getTime()) ? data.toISOString() : new Date().toISOString();
}

function campoBooleano(fields: Array<{ key: string; value: string }>, aliases: string[]) {
  const value = getPayloadField(fields, aliases).toLocaleLowerCase('pt-BR');
  return ['true', '1', 'yes', 'sim'].includes(value);
}

function genericMessages(fields: Array<{ key: string; value: string }>): IncomingMessage[] {
  const rawPhone = getPayloadField(fields, [
    'telefone', 'whatsapp', 'phone', 'from', 'mobile', 'celular', 'phone number', 'remoteJid', 'chatId',
  ]);
  if (/@g\.us$|status@broadcast/i.test(rawPhone) ||
      campoBooleano(fields, ['isGroup', 'group', 'is_group'])) return [];
  const phone = boundedText(rawPhone.replace(/@s\.whatsapp\.net$/i, '').replace(/:\d+$/, ''), 40);
  const content = boundedText(getPayloadField(fields, [
    'mensagem', 'message', 'text', 'body', 'message body', 'conversation', 'caption',
  ]), 10000);
  if (!phone || !normalizarTelefone(phone) || !content) return [];
  const direcaoInformada = getPayloadField(fields, ['direcao', 'direction', 'author', 'sender']).toLocaleLowerCase('pt-BR');
  const fromMe = campoBooleano(fields, ['fromMe', 'from_me', 'isFromMe', 'sentByMe', 'enviado por mim']) ||
    ['saida', 'outgoing', 'outbound', 'sent', 'you', 'me'].includes(direcaoInformada);
  const timestamp = getPayloadField(fields, ['messageTimestamp', 'message_timestamp', 'timestamp', 'date']);
  const viaQr = getPayloadField(fields, ['provider']) === 'whatsapp-qr';
  const payload: Record<string, string | boolean> = { provider: viaQr ? 'whatsapp-qr' : 'generic-whatsapp-webhook' };
  if (viaQr && fromMe) payload.origem = 'app-celular';
  if (campoBooleano(fields, ['raio_x_test'])) payload.raio_x_test = true;
  const eventRaw = getPayloadField(fields, ['data do evento', 'data_evento', 'event date', 'date']);
  const eventDate = eventRaw ? parseWebhookDate(eventRaw) : null;
  return [{
    provider_message_id: boundedText(getPayloadField(fields, ['message id', 'message_id', 'wamid', 'id']), 200) || null,
    cliente_nome: boundedText(getPayloadField(fields, ['nome', 'name', 'profile name', 'contact name', 'pushName']), 160),
    cliente_telefone: phone,
    mensagem: content,
    autor: fromMe ? 'voce' : 'cliente',
    timestamp: dataGenericTimestamp(timestamp),
    tipo_trabalho: boundedText(getPayloadField(fields, ['tipo de trabalho', 'tipo_trabalho', 'service', 'event type']), 120),
    pacote_interesse: boundedText(getPayloadField(fields, ['pacote', 'package', 'package interest']), 120),
    data_evento: eventDate,
    payload,
  }];
}

const MAX_WEBHOOK_BYTES = 256 * 1024;
// O histórico do celular chega em lotes grandes, sempre assinados pela Meta.
const MAX_WEBHOOK_ASSINADO_BYTES = 4 * 1024 * 1024;

// A Meta assina cada POST com HMAC-SHA256 do corpo usando o App Secret
// (cabeçalho X-Hub-Signature-256). Com WHATSAPP_APP_SECRET configurado,
// mensagens no formato da Meta só são aceitas com assinatura válida.
function assinaturaMetaValida(rawBody: Buffer, header: string, secret: string) {
  const match = header.match(/^sha256=([a-f0-9]{64})$/i);
  if (!match) return false;
  const esperado = createHmac('sha256', secret).update(rawBody).digest();
  const recebido = Buffer.from(match[1], 'hex');
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const result = await findConfig(getWebhookToken(request));
  if (result.error) return result.error;
  const config = result.config;
  const mode = params.get('hub.mode');
  const challenge = params.get('hub.challenge');

  if (mode === 'subscribe' && challenge) {
    if (!config.whatsapp_conectado) return errorJson('Webhook do WhatsApp está desconectado.', 403);
    return new Response(challenge, { status: 200, headers: { ...headersNoCache, 'Content-Type': 'text/plain' } });
  }

  return NextResponse.json(
    {
      ok: true,
      conectado: Boolean(config.whatsapp_conectado),
      criarCardsAutomaticamente: config.whatsapp_criar_cards_auto !== false,
      instancia: config.whatsapp_instancia_nome || '',
    },
    { headers: headersNoCache },
  );
}

type Destino = { userId: string; token: string };

// Mesmo formato da função normalizar_telefone do banco.
function telefoneNormalizado(telefone: string) {
  let d = (telefone || '').replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`;
  if (d.length > 11) d = d.slice(-11);
  return d;
}

// Contatos bloqueados (pessoais): as mensagens continuam no WhatsApp da pessoa,
// mas não entram no CRM nem geram aviso.
async function telefonesBloqueados(supabase: ReturnType<typeof createAdminClient>, userId: string) {
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .select('telefone_normalizado')
    .eq('user_id', userId)
    .eq('bloqueado', true);
  if (error) {
    console.warn('[whatsapp-webhook] não foi possível ler os contatos bloqueados', error.message);
    return new Set<string>();
  }
  return new Set((data || []).map((r) => String(r.telefone_normalizado || '')).filter(Boolean));
}

// Resposta que a pessoa mandou pelo celular (WhatsApp por QR Code) só entra no CRM
// quando o contato já é um orçamento: conversa pessoal não vira card.
async function contatoJaEhOrcamento(
  supabase: ReturnType<typeof createAdminClient>,
  userId: string,
  telefone: string,
) {
  const normalizado = telefoneNormalizado(telefone);
  if (!normalizado) return false;
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .select('id')
    .eq('user_id', userId)
    .eq('telefone_normalizado', normalizado)
    .limit(1);
  if (error) {
    console.warn('[whatsapp-webhook] não foi possível conferir o orçamento do contato', error.message);
    return false;
  }
  return Boolean(data?.length);
}

// Quem respondeu pelo celular já leu as mensagens do cliente: elas deixam de contar como não lidas.
async function marcarEntradasComoLidas(
  supabase: ReturnType<typeof createAdminClient>,
  userId: string,
  leadId: string,
  ate: string,
) {
  const { error } = await supabase
    .from('conversas_whatsapp')
    .update({ lida_em: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('lead_id', leadId)
    .eq('direcao', 'entrada')
    .is('lida_em', null)
    .lte('created_at', ate);
  if (error) console.warn('[whatsapp-webhook] não foi possível marcar as mensagens como lidas', error.message);
}

// Descobre de qual conta é o número que recebeu a mensagem.
// Número cadastrado em whatsapp_conexoes vai para a conta dona dele.
// Número das variáveis de ambiente (ou mensagem sem número) vai para a conta do token da URL.
async function destinoDaMensagem(
  supabase: ReturnType<typeof createAdminClient>,
  message: IncomingMessage,
  padrao: Destino | null,
  cache: Map<string, Destino | null>,
): Promise<Destino | null> {
  const phoneNumberId = message.phone_number_id;
  if (!phoneNumberId) return padrao;
  if (cache.has(phoneNumberId)) return cache.get(phoneNumberId) ?? null;

  let destino: Destino | null = null;
  const conta = await contaDoNumero(supabase, phoneNumberId);
  if (conta) {
    if (conta.status !== 'desconectado') {
      const { data } = await supabase
        .from('configuracoes_usuario')
        .select('whatsapp_webhook_token, whatsapp_conectado')
        .eq('user_id', conta.userId)
        .maybeSingle();
      const token = typeof data?.whatsapp_webhook_token === 'string' ? data.whatsapp_webhook_token : '';
      if (data?.whatsapp_conectado && /^[a-f0-9]{64}$/i.test(token)) destino = { userId: conta.userId, token };
    }
  } else {
    const numeroDoAmbiente = phoneNumberIdDoAmbiente();
    if (!numeroDoAmbiente || numeroDoAmbiente === phoneNumberId) destino = padrao;
  }
  cache.set(phoneNumberId, destino);
  return destino;
}

export async function POST(request: NextRequest) {
  const token = getWebhookToken(request);
  // Com token na URL: conta padrão (como sempre foi). Sem token: só eventos assinados pela Meta.
  let config: WhatsAppConfig | null = null;
  if (token) {
    const result = await findConfig(token);
    if (result.error) return result.error;
    config = result.config;
  }

  try {
    const declaredLength = Number(request.headers.get('content-length') || '0');
    const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
    const signatureHeader = request.headers.get('x-hub-signature-256')?.trim() || '';
    const limite = appSecret && signatureHeader ? MAX_WEBHOOK_ASSINADO_BYTES : MAX_WEBHOOK_BYTES;
    if (declaredLength > limite) return errorJson('O corpo do webhook excedeu o tamanho permitido.', 413);
    const rawBody = Buffer.from(await request.clone().arrayBuffer());
    if (rawBody.length > limite) return errorJson('O corpo do webhook excedeu o tamanho permitido.', 413);
    if (rawBody.length > MAX_WEBHOOK_BYTES) {
      // Só a sincronização do celular passa do limite normal: confirma e não guarda.
      if (!appSecret || !assinaturaMetaValida(rawBody, signatureHeader, appSecret)) return errorJson('Assinatura do webhook inválida.', 401);
      console.info('[whatsapp-webhook] evento ignorado', { motivo: 'lote grande de sincronização', bytes: rawBody.length });
      return NextResponse.json({ ok: true, recebidas: 0, ignorado: 'sincronização do celular' }, { headers: headersNoCache });
    }
    const { payload, fields } = await readIntegrationPayload(request, MAX_WEBHOOK_BYTES);
    const eventoMeta = ehEventoMeta(payload);
    const messages = metaMessages(payload);
    if (appSecret && (signatureHeader || eventoMeta || messages.length)) {
      if (!signatureHeader || !assinaturaMetaValida(rawBody, signatureHeader, appSecret)) {
        return errorJson('Assinatura do webhook inválida.', 401);
      }
    } else if ((eventoMeta || messages.length) && !appSecret) {
      console.warn('WHATSAPP_APP_SECRET não configurado: assinatura da Meta não foi verificada.');
    }

    if (!config && !(eventoMeta && appSecret)) return errorJson('Webhook do WhatsApp não encontrado.', 404);
    if (config && !config.whatsapp_conectado && !eventoMeta) return errorJson('Webhook do WhatsApp está desconectado.', 403);

    // Número desconectado pelo celular: a tela passa a mostrar "Precisa reconectar".
    if (eventoMeta && appSecret) {
      const desconectadas = contasDesconectadas(payload);
      if (desconectadas.length) {
        const admin = createAdminClient();
        for (const conta of desconectadas) await marcarSaidaDaConta(admin, conta);
      }
    }

    // Avisos de entrega/leitura (sem mensagem nova): só confirma o recebimento para a Meta.
    if (eventoMeta && !messages.length) {
      console.info('[whatsapp-webhook] evento ignorado', { motivo: 'status/ack sem mensagem nova' });
      return NextResponse.json({ ok: true, recebidas: 0, ignorado: 'sem mensagens novas' }, { headers: headersNoCache });
    }

    const incoming = messages.length ? messages : config ? genericMessages(fields) : [];
    if (!incoming.length) {
      const evento = getPayloadField(fields, ['event', 'type', 'status', 'ack']).toLocaleLowerCase('pt-BR');
      const eventoStatus = evento.includes('ack') || evento.includes('status') ||
        evento.includes('receipt') || evento.includes('update') ||
        fields.some(({ key }) => /(^|\.)(status|ack|receipt)$/i.test(key));
      if (eventoStatus ||
        fields.some(({ key, value }) =>
        (/remotejid|chatid|jid/i.test(key) && /@g\.us$|status@broadcast/i.test(value))
      )) {
        const motivo = eventoStatus ? 'status/ack' : 'grupo';
        console.info('[whatsapp-webhook] evento ignorado', { motivo });
        return NextResponse.json({ ok: true, recebidas: 0, ignorado: motivo }, { headers: headersNoCache });
      }
      return errorJson('Não foi possível identificar telefone e mensagem no webhook recebido.', 400);
    }
    if (incoming.length > 25) return errorJson('O lote excedeu o limite de 25 mensagens.', 413);

    const supabase = createAdminClient();
    const padrao: Destino | null = config?.whatsapp_conectado ? { userId: config.user_id, token } : null;
    const cache = new Map<string, Destino | null>();
    const results: Array<{ duplicate: boolean; leadId: string | null }> = [];
    let semDestino = 0;
    let bloqueadas = 0;
    let pessoais = 0;
    const bloqueadosPorConta = new Map<string, Set<string>>();
    const avisarUsuarios = new Set<string>();
    for (const message of incoming) {
      const destino = await destinoDaMensagem(supabase, message, padrao, cache);
      if (!destino) {
        semDestino += 1;
        continue;
      }
      const { phone_number_id: _numero, ...mensagem } = message;
      void _numero;
      let bloqueados = bloqueadosPorConta.get(destino.userId);
      if (!bloqueados) {
        bloqueados = await telefonesBloqueados(supabase, destino.userId);
        bloqueadosPorConta.set(destino.userId, bloqueados);
      }
      if (bloqueados.has(telefoneNormalizado(mensagem.cliente_telefone))) {
        bloqueadas += 1;
        continue;
      }
      const respostaPeloCelular = mensagem.autor === 'voce' && mensagem.payload.provider !== 'whatsapp-cloud';
      if (respostaPeloCelular && !(await contatoJaEhOrcamento(supabase, destino.userId, mensagem.cliente_telefone))) {
        pessoais += 1;
        continue;
      }
      const { data, error } = await supabase.rpc('capturar_mensagem_whatsapp', {
        p_user_id: destino.userId,
        p_token: destino.token,
        p_mensagem: mensagem,
      });
      if (error) {
        console.error('[whatsapp-webhook] falha ao gravar mensagem', {
          userId: destino.userId,
          direcao: mensagem.autor === 'voce' ? 'saida' : 'entrada',
          error: error.message,
        });
        return errorJson('Não foi possível processar a mensagem recebida.', 500);
      }
      if (!isRecord(data)) {
        console.error('A RPC capturar_mensagem_whatsapp retornou um resultado inesperado.');
        return errorJson('Não foi possível confirmar o processamento da mensagem.', 500);
      }
      if (data.duplicate !== true && mensagem.autor === 'cliente') avisarUsuarios.add(destino.userId);
      if (data.duplicate !== true && mensagem.autor === 'voce' && typeof data.leadId === 'string') {
        await marcarEntradasComoLidas(supabase, destino.userId, data.leadId, mensagem.timestamp);
      }
      results.push({
        duplicate: data.duplicate === true,
        leadId: typeof data.leadId === 'string' ? data.leadId : null,
      });
    }
    // Aviso push (celular/computador) mesmo com o CRM fechado
    await Promise.allSettled([...avisarUsuarios].map((id) => enviarPushAoUsuario(supabase, id)));
    if (semDestino) console.warn('[whatsapp-webhook] mensagens sem conta conectada', { quantidade: semDestino });
    if (pessoais) console.info('[whatsapp-webhook] respostas a contatos pessoais ignoradas', { quantidade: pessoais });
    if (bloqueadas) console.info('[whatsapp-webhook] mensagens de contatos bloqueados ignoradas', { quantidade: bloqueadas });
    console.info('[whatsapp-webhook] lote processado', {
      recebidas: incoming.length,
      gravadas: results.filter((item) => !item.duplicate).length,
      duplicadas: results.filter((item) => item.duplicate).length,
      semConta: semDestino,
      direcoes: {
        entrada: incoming.filter((item) => item.autor === 'cliente').length,
        saida: incoming.filter((item) => item.autor === 'voce').length,
      },
    });
    return NextResponse.json({
      ok: true,
      recebidas: incoming.length,
      processadas: results.filter((item) => !item.duplicate).length,
      duplicadas: results.filter((item) => item.duplicate).length,
      sem_conta: semDestino,
      leads: [...new Set(results.map((item) => item.leadId).filter((id): id is string => Boolean(id)))],
    }, { headers: headersNoCache });
  } catch (error) {
    if (error instanceof WebhookPayloadError) return errorJson(error.message, error.status);
    console.error('Erro inesperado no webhook WhatsApp.', error);
    return errorJson('Não foi possível processar o webhook do WhatsApp.', 500);
  }
}
