import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  googleCalendarRequest,
  googleErrorMessage,
  readGoogleResponse,
} from '@/lib/google-calendar';

type ConnectionStatus = 'conectado' | 'desconectado' | 'token_expirado' | 'erro_api';
type CalendarInfo = {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
};

type GoogleEventOutput = {
  id: string;
  calendarId: string;
  calendarNome: string;
  calendarCor?: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  status?: string;
  colorId?: string;
  origem?: 'crm' | 'google';
  categoria?: string;
  prioridade?: string;
  checklist_equipamentos?: string[];
  equipe?: unknown[];
  observacoes_tecnicas?: string;
  buffer_minutos?: number;
  clienteNome?: string;
  clienteWhatsapp?: string;
  agendamentoId?: string;
};

class CalendarReadError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
  }
}

function syncResponse(
  statusConexao: ConnectionStatus,
  eventos: GoogleEventOutput[],
  calendariosLidos: string[],
  mensagem?: string,
  httpStatus = 200
) {
  return NextResponse.json(
    {
      conectado: statusConexao === 'conectado' || (statusConexao === 'erro_api' && calendariosLidos.length > 0),
      statusConexao,
      ...(mensagem ? { mensagem } : {}),
      totalEventos: eventos.length,
      calendariosLidos,
      ultimaSincronizacao: new Date().toISOString(),
      eventos,
    },
    { status: httpStatus }
  );
}

function isTokenExpiredError(error: unknown) {
  return error instanceof CalendarReadError && error.status === 401 ||
    error instanceof Error && /invalid_grant|token.*(expired|revoked)|unauthorized/i.test(error.message);
}

async function fetchCalendarEvents(
  userId: string,
  supabase: Awaited<ReturnType<typeof createClient>>,
  calendar: CalendarInfo,
  timeMin: string,
  timeMax: string
) {
  const allEvents: Record<string, unknown>[] = [];
  let pageToken: string | undefined;

  do {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: 'true',
      orderBy: 'startTime',
      showDeleted: 'false',
      maxResults: '1000',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const response = await googleCalendarRequest(
      supabase,
      userId,
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events?${params}`
    );
    if (!response) {
      throw new CalendarReadError('Não há tokens Google válidos salvos para este usuário.');
    }

    const body = await readGoogleResponse(response);
    if (!response.ok) {
      throw new CalendarReadError(
        googleErrorMessage(body, `HTTP ${response.status}`),
        response.status
      );
    }

    if (Array.isArray(body.items)) {
      allEvents.push(...body.items.filter(
        (item): item is Record<string, unknown> => item !== null && typeof item === 'object'
      ));
    }
    pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : undefined;
  } while (pageToken);

  return allEvents.map((event) => ({ calendar, event }));
}

export async function GET() {
  let supabase: Awaited<ReturnType<typeof createClient>>;
  let userId: string;
  try {
    supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return syncResponse(
        'erro_api',
        [],
        [],
        authError?.message || 'Usuário não autenticado.',
        401
      );
    }
    userId = user.id;
  } catch (error) {
    return syncResponse(
      'erro_api',
      [],
      [],
      error instanceof Error ? error.message : 'Falha ao autenticar no Supabase.',
      500
    );
  }

  const timeMinDate = new Date();
  timeMinDate.setMonth(timeMinDate.getMonth() - 6);
  const timeMaxDate = new Date();
  timeMaxDate.setMonth(timeMaxDate.getMonth() + 12);
  const timeMin = timeMinDate.toISOString();
  const timeMax = timeMaxDate.toISOString();
  const calendarListParams = new URLSearchParams({ minAccessRole: 'reader' });
  let calendars: CalendarInfo[] = [];
  let calendarListWarning = '';
  const calendarListItems: Record<string, unknown>[] = [];

  try {
    let calendarPageToken: string | undefined;
    let calendarListFailed = false;
    do {
      const params = new URLSearchParams(calendarListParams);
      params.set('maxResults', '250');
      if (calendarPageToken) params.set('pageToken', calendarPageToken);
      const calendarListResponse = await googleCalendarRequest(
        supabase,
        userId,
        `https://www.googleapis.com/calendar/v3/users/me/calendarList?${params}`
      );
      if (!calendarListResponse) {
        return syncResponse(
          'desconectado',
          [],
          [],
          'Nenhum access token ou refresh token Google está salvo para este usuário.'
        );
      }

      const calendarListBody = await readGoogleResponse(calendarListResponse);
      if (!calendarListResponse.ok) {
        calendarListWarning = `Não foi possível listar os calendários (${googleErrorMessage(calendarListBody, `HTTP ${calendarListResponse.status}`)}); usando primary como fallback.`;
        calendarListFailed = true;
        break;
      }

      if (Array.isArray(calendarListBody.items)) {
        calendarListItems.push(...calendarListBody.items.filter(
          (item): item is Record<string, unknown> => item !== null && typeof item === 'object'
        ));
      }
      calendarPageToken = typeof calendarListBody.nextPageToken === 'string'
        ? calendarListBody.nextPageToken
        : undefined;
    } while (calendarPageToken);

    calendars = calendarListItems
      .filter((item) => item.selected !== false && typeof item.id === 'string')
      .map((item) => ({
        id: item.id as string,
        summary: typeof item.summary === 'string'
          ? item.summary
          : item.primary === true ? 'Principal' : item.id as string,
        ...(typeof item.backgroundColor === 'string' ? { backgroundColor: item.backgroundColor } : {}),
        ...(item.primary === true ? { primary: true } : {}),
      }));

    if (calendarListFailed && !calendars.some((calendar) => calendar.primary)) {
      calendars.push({ id: 'primary', summary: 'Principal', primary: true });
    }

    if (!calendars.length) {
      calendars = [{ id: 'primary', summary: 'Principal', primary: true }];
      if (!calendarListWarning) {
        calendarListWarning = 'A lista não retornou calendários selecionados; usando primary como fallback.';
      }
    }

    const settled = await Promise.allSettled(
      calendars.map((calendar) =>
        fetchCalendarEvents(userId, supabase, calendar, timeMin, timeMax)
      )
    );
    const calendariosLidos: string[] = [];
    const eventsWithCalendar: Array<{ calendar: CalendarInfo; event: Record<string, unknown> }> = [];
    const errors: string[] = [];
    let hasExpiredToken = false;

    for (let index = 0; index < settled.length; index++) {
      const result = settled[index];
      if (result.status === 'fulfilled') {
        calendariosLidos.push(calendars[index].id);
        eventsWithCalendar.push(...result.value);
      } else {
        const reason: unknown = result.reason;
        if (isTokenExpiredError(reason)) hasExpiredToken = true;
        errors.push(`${calendars[index].summary}: ${reason instanceof Error ? reason.message : String(reason)}`);
      }
    }

    if (hasExpiredToken && eventsWithCalendar.length === 0) {
      return syncResponse('token_expirado', [], calendariosLidos, errors.join(' | '));
    }

    const uniqueEvents = new Map<string, { calendar: CalendarInfo; event: Record<string, unknown> }>();
    for (const entry of eventsWithCalendar) {
      const id = entry.event.id;
      if (typeof id !== 'string') continue;
      uniqueEvents.set(`${entry.calendar.id}:${id}`, entry);
    }

    const { data: agendamentos, error: agendamentosError } = await supabase
      .from('agendamentos')
      .select('*, clientes(nome, whatsapp)')
      .eq('user_id', userId)
      .gte('data_inicio', timeMin)
      .lte('data_inicio', timeMax);

    if (agendamentosError) {
      errors.push(`Eventos Google carregados, mas não foi possível relacionar os agendamentos do CRM: ${agendamentosError.message}`);
    }

    const appointments = agendamentos || [];
    const porGoogleId = new Map(
      appointments
        .filter((appointment) => typeof appointment.google_event_id === 'string' && appointment.google_event_id)
        .map((appointment) => [appointment.google_event_id as string, appointment])
    );
    const porAgendamentoId = new Map(
      appointments.map((appointment) => [appointment.id as string, appointment])
    );

    const mappedEvents = Array.from(uniqueEvents.values()).map(
      ({ calendar, event }): GoogleEventOutput & { appointmentIdToLink?: string } => {
      const privateProperties = (
        event.extendedProperties as { private?: Record<string, string> } | undefined
      )?.private;
      const appointment =
        porGoogleId.get(event.id as string) ||
        (privateProperties?.crmAgendamentoId
          ? porAgendamentoId.get(privateProperties.crmAgendamentoId)
          : undefined);
      const cliente = appointment?.clientes as
        | { nome?: string; whatsapp?: string }
        | null
        | undefined;
      const start = event.start && typeof event.start === 'object'
        ? event.start as GoogleEventOutput['start']
        : {};
      const end = event.end && typeof event.end === 'object'
        ? event.end as GoogleEventOutput['end']
        : {};
      const shouldRepairLink = Boolean(
        appointment?.id &&
        !appointment.google_event_id &&
        typeof event.id === 'string'
      );

      return {
        id: event.id as string,
        calendarId: calendar.id,
        calendarNome: calendar.summary,
        ...(calendar.backgroundColor ? { calendarCor: calendar.backgroundColor } : {}),
        summary: appointment?.titulo || (typeof event.summary === 'string' ? event.summary : '(Sem título)'),
        ...(typeof event.description === 'string' ? { description: event.description } : {}),
        ...(typeof event.location === 'string' ? { location: event.location } : {}),
        ...(typeof event.htmlLink === 'string' ? { htmlLink: event.htmlLink } : {}),
        start,
        end,
        ...(typeof event.status === 'string' ? { status: event.status } : {}),
        ...(typeof event.colorId === 'string' ? { colorId: event.colorId } : {}),
        origem: appointment ? 'crm' : 'google',
        categoria: appointment?.tipo_trabalho || 'Pessoal / Google',
        prioridade: appointment?.prioridade || 'baixa',
        checklist_equipamentos: Array.isArray(appointment?.checklist_equipamentos)
          ? appointment.checklist_equipamentos
          : [],
        equipe: Array.isArray(appointment?.equipe) ? appointment.equipe : [],
        observacoes_tecnicas: appointment?.observacoes_tecnicas || '',
        buffer_minutos: Number(appointment?.buffer_minutos || 0),
        clienteNome: cliente?.nome || '',
        clienteWhatsapp: cliente?.whatsapp || '',
        ...(appointment?.id ? { agendamentoId: String(appointment.id) } : {}),
        ...(shouldRepairLink ? { appointmentIdToLink: String(appointment.id) } : {}),
      };
      }
    );

    const linksToRepair = mappedEvents.filter(
      (event): event is GoogleEventOutput & { appointmentIdToLink: string } =>
        'appointmentIdToLink' in event
    );
    const repairResults = await Promise.all(linksToRepair.map((event) =>
      supabase
        .from('agendamentos')
        .update({ google_event_id: event.id })
        .eq('id', event.appointmentIdToLink)
        .eq('user_id', userId)
    ));
    for (const result of repairResults) {
      if (result.error) {
        errors.push(`Não foi possível salvar o vínculo do evento Google no CRM: ${result.error.message}`);
      }
    }

    const eventos: GoogleEventOutput[] = mappedEvents.map((event) => {
      const output = { ...event };
      delete output.appointmentIdToLink;
      return output;
    });
    const statusConexao: ConnectionStatus =
      errors.length > 0 ? hasExpiredToken && eventos.length === 0 ? 'token_expirado' : 'erro_api' : 'conectado';
    const mensagens = [calendarListWarning, ...errors].filter(Boolean);
    return syncResponse(
      statusConexao,
      eventos,
      calendariosLidos,
      mensagens.length ? mensagens.join(' | ') : undefined
    );
  } catch (error) {
    const expired = isTokenExpiredError(error);
    return syncResponse(
      expired ? 'token_expirado' : 'erro_api',
      [],
      [],
      error instanceof Error ? error.message : 'Erro inesperado ao sincronizar Google Calendar.'
    );
  }
}
