import { NextRequest, NextResponse } from 'next/server';
import { googleCalendarRequest, getValidGoogleAccessToken, localDateTimeToIso, readGoogleResponse, validTimeZone } from '@/lib/google-calendar';
import { readIntegrationPayload, WebhookPayloadError } from '@/lib/integration-webhook-payload';
import { createAdminClient } from '@/lib/supabase/admin';

const noCache = { 'Cache-Control': 'no-store' };
const MAX_BODY_BYTES = 32 * 1024;
const MAX_RETURNED_RECORDS = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorJson(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: noCache });
}

async function getAccount(request: NextRequest) {
  const authorization = request.headers.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!tokenMatch) return { error: errorJson('Envie o token no cabeçalho Authorization: Bearer.', 401) } as const;

  const supabase = createAdminClient();
  const { data: config, error } = await supabase
    .from('configuracoes_usuario')
    .select('user_id')
    .eq('assistente_api_token', tokenMatch[1])
    .maybeSingle();
  if (error) {
    console.error('Falha ao validar token da API do assistente.', error.message);
    return { error: errorJson('Não foi possível validar o token de acesso.', 503) } as const;
  }
  if (!config) return { error: errorJson('Token inválido ou revogado.', 401) } as const;
  return { supabase, userId: config.user_id } as const;
}

export async function GET(request: NextRequest) {
  let account: Awaited<ReturnType<typeof getAccount>>;
  try {
    account = await getAccount(request);
  } catch (error) {
    console.error('API do assistente indisponível.', error);
    return errorJson('Integração temporariamente indisponível.', 503);
  }
  if ('error' in account) return account.error;

  const resource = request.nextUrl.searchParams.get('recurso') || 'resumo';
  if (resource === 'leads') {
    const { data, error } = await account.supabase
      .from('orcamentos_leads')
      .select('id, cliente_nome, cliente_telefone, cliente_email, tipo_trabalho, pacote_interesse, origem, valor_estimado, status, created_at, updated_at')
      .eq('user_id', account.userId)
      .order('updated_at', { ascending: false })
      .limit(MAX_RETURNED_RECORDS);
    if (error) return errorJson('Não foi possível consultar os orçamentos/leads.', 500);
    return NextResponse.json({ ok: true, recurso: 'leads', items: data || [] }, { headers: noCache });
  }
  if (resource === 'agenda') {
    const { data, error } = await account.supabase
      .from('agendamentos')
      .select('id, titulo, tipo_trabalho, data_inicio, data_fim, localizacao, status')
      .eq('user_id', account.userId)
      .gte('data_inicio', new Date().toISOString())
      .order('data_inicio', { ascending: true })
      .limit(MAX_RETURNED_RECORDS);
    if (error) return errorJson('Não foi possível consultar a agenda.', 500);
    return NextResponse.json({ ok: true, recurso: 'agenda', items: data || [] }, { headers: noCache });
  }
  if (resource !== 'resumo') return errorJson('Recurso inválido. Use resumo, leads ou agenda.', 400);

  const [leads, appointments, contracts] = await Promise.all([
    account.supabase.from('orcamentos_leads').select('id, status, valor_estimado').eq('user_id', account.userId).limit(500),
    account.supabase.from('agendamentos').select('id, status, data_inicio').eq('user_id', account.userId).gte('data_inicio', new Date().toISOString()).limit(500),
    account.supabase.from('contratos').select('id, status, valor_total').eq('user_id', account.userId).limit(500),
  ]);
  const failed = [leads.error, appointments.error, contracts.error].find(Boolean);
  if (failed) return errorJson('Não foi possível montar o resumo da conta.', 500);

  const abertos = (leads.data || []).filter((item) => !['fechado', 'assinado', 'perdido', 'cancelado'].includes(String(item.status).toLowerCase()));
  const fechados = (leads.data || []).filter((item) => ['fechado', 'assinado', 'ganho'].includes(String(item.status).toLowerCase()));
  const contratosAssinados = (contracts.data || []).filter((item) => String(item.status).toLowerCase() === 'assinado');
  return NextResponse.json({
    ok: true,
    recurso: 'resumo',
    leadsAbertos: abertos.length,
    leadsFechados: fechados.length,
    contratosAssinados: contratosAssinados.length,
    valorContratosAssinados: contratosAssinados.reduce((total, item) => total + (Number(item.valor_total) || 0), 0),
    proximosAgendamentos: appointments.data?.length || 0,
    recursos: ['GET ?recurso=resumo', 'GET ?recurso=leads', 'GET ?recurso=agenda'],
    acoes: ['POST atualizar_lead (confirmado: true)', 'POST criar_agendamento (confirmado: true)'],
    exclusoesDisponiveis: false,
  }, { headers: noCache });
}

export async function POST(request: NextRequest) {
  let account: Awaited<ReturnType<typeof getAccount>>;
  try {
    account = await getAccount(request);
  } catch (error) {
    console.error('API do assistente indisponível.', error);
    return errorJson('Integração temporariamente indisponível.', 503);
  }
  if ('error' in account) return account.error;

  let payload: unknown;
  try {
    ({ payload } = await readIntegrationPayload(request, MAX_BODY_BYTES));
  } catch (error) {
    if (error instanceof WebhookPayloadError) return errorJson(error.message, error.status);
    return errorJson('Corpo da solicitação inválido.', 400);
  }
  if (!isRecord(payload) || payload.confirmado !== true) {
    return errorJson('A ação exige confirmado: true depois da confirmação do usuário.', 400);
  }

  if (payload.acao === 'atualizar_lead') {
    if (typeof payload.leadId !== 'string' || !payload.leadId.trim()) return errorJson('Informe leadId.', 400);
    if (payload.status !== 'fechado' && payload.status !== 'perdido') {
      return errorJson('O status permitido para esta ação é fechado ou perdido.', 400);
    }
    const update: Record<string, string> = { status: payload.status };
    if (payload.status === 'perdido') {
      if (typeof payload.motivo_perda !== 'string' || !payload.motivo_perda.trim()) {
        return errorJson('Informe motivo_perda ao marcar o lead como perdido.', 400);
      }
      update.motivo_perda = payload.motivo_perda.trim().slice(0, 120);
      if (typeof payload.etapa_perda === 'string') update.etapa_perda = payload.etapa_perda.trim().slice(0, 80);
    }
    const { data, error } = await account.supabase
      .from('orcamentos_leads')
      .update(update)
      .eq('id', payload.leadId.trim())
      .eq('user_id', account.userId)
      .select('id, cliente_nome, status')
      .maybeSingle();
    if (error) return errorJson('Não foi possível atualizar o orçamento.', 500);
    if (!data) return errorJson('Orçamento não encontrado nesta conta.', 404);
    return NextResponse.json({ ok: true, lead: data }, { headers: noCache });
  }

  if (payload.acao === 'criar_agendamento') {
    const titulo = typeof payload.titulo === 'string' ? payload.titulo.trim().slice(0, 160) : '';
    const data = typeof payload.data === 'string' ? payload.data : '';
    const horaInicio = typeof payload.horaInicio === 'string' ? payload.horaInicio : '';
    const horaFim = typeof payload.horaFim === 'string' ? payload.horaFim : '';
    const timeZone = typeof payload.timeZone === 'string' ? payload.timeZone : 'America/Maceio';
    const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : '';
    const isoStart = /^\d{2}:\d{2}$/.test(horaInicio) ? horaInicio : '';
    const isoEnd = /^\d{2}:\d{2}$/.test(horaFim) ? horaFim : '';
    if (!titulo || !isoDate || !isoStart || !isoEnd || `${isoDate}T${isoEnd}` <= `${isoDate}T${isoStart}` || !validTimeZone(timeZone)) {
      return errorJson('Informe título, data, início, fim posterior e fuso horário válidos.', 400);
    }
    const [year, month, day] = data.split('-').map(Number);
    const dateCheck = new Date(Date.UTC(year, month - 1, day));
    const [startHour, startMinute] = horaInicio.split(':').map(Number);
    const [endHour, endMinute] = horaFim.split(':').map(Number);
    if (
      dateCheck.getUTCFullYear() !== year || dateCheck.getUTCMonth() !== month - 1 || dateCheck.getUTCDate() !== day ||
      startHour > 23 || startMinute > 59 || endHour > 23 || endMinute > 59
    ) return errorJson('Data ou horário inválido.', 400);

    const localizacao = typeof payload.localizacao === 'string' ? payload.localizacao.trim().slice(0, 500) : '';
    const tipoTrabalho = typeof payload.tipo_trabalho === 'string' ? payload.tipo_trabalho.trim().slice(0, 120) : 'Ensaio';
    const { data: appointment, error: insertError } = await account.supabase
      .from('agendamentos')
      .insert({
        user_id: account.userId,
        titulo,
        tipo_trabalho: tipoTrabalho || 'Ensaio',
        data_inicio: localDateTimeToIso(data, horaInicio, timeZone),
        data_fim: localDateTimeToIso(data, horaFim, timeZone),
        localizacao: localizacao || null,
        status: 'pre_reserva',
        prioridade: 'media',
        buffer_minutos: 0,
      })
      .select('id, titulo, tipo_trabalho, data_inicio, data_fim, localizacao, status')
      .single();
    if (insertError || !appointment) return errorJson('Não foi possível criar a pré-reserva na agenda do CRM.', 500);

    let googleSincronizado = false;
    try {
      const accessToken = await getValidGoogleAccessToken(account.supabase, account.userId);
      if (accessToken) {
        const eventResponse = await googleCalendarRequest(
          account.supabase,
          account.userId,
          'https://www.googleapis.com/calendar/v3/calendars/primary/events',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              summary: titulo,
              location: localizacao,
              start: { dateTime: localDateTimeToIso(data, horaInicio, timeZone), timeZone },
              end: { dateTime: localDateTimeToIso(data, horaFim, timeZone), timeZone },
              extendedProperties: { private: { crmAgendamentoId: appointment.id, crmCategoria: tipoTrabalho || 'Ensaio', crmPrioridade: 'media', crmStatus: 'pre_reserva' } },
            }),
          },
        );
        if (!eventResponse) throw new Error('A conta Google não está conectada.');
        const googleEvent = await readGoogleResponse(eventResponse);
        if (!eventResponse.ok || typeof googleEvent.id !== 'string') {
          throw new Error(`O evento CRM foi criado, mas o Google recusou a sincronização (HTTP ${eventResponse.status}).`);
        }
        const { error: linkError } = await account.supabase
          .from('agendamentos')
          .update({ google_event_id: googleEvent.id })
          .eq('id', appointment.id)
          .eq('user_id', account.userId);
        if (linkError) {
          await googleCalendarRequest(
            account.supabase,
            account.userId,
            `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(googleEvent.id)}`,
            { method: 'DELETE' },
          );
          throw new Error('Não foi possível vincular o evento Google ao CRM.');
        }
        googleSincronizado = true;
      }
    } catch (error) {
      const { error: cleanupError } = await account.supabase
        .from('agendamentos')
        .delete()
        .eq('id', appointment.id)
        .eq('user_id', account.userId);
      if (cleanupError) {
        console.error('Não foi possível remover pré-reserva após falha do assistente ao sincronizar com Google.', cleanupError.message);
      }
      return errorJson(error instanceof Error ? error.message : 'Falha ao sincronizar o agendamento.', 502);
    }

    return NextResponse.json({
      ok: true,
      agendamento: appointment,
      googleSincronizado,
      observacao: googleSincronizado ? undefined : 'Pré-reserva criada no CRM; conecte o Google Agenda para sincronizar externamente.',
    }, { status: 201, headers: noCache });
  }

  return errorJson('Ação não suportada. Use atualizar_lead ou criar_agendamento.', 400);
}
