import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  googleCalendarRequest,
  googleErrorMessage,
  getValidGoogleAccessToken,
  localDateTimeToIso,
  readGoogleResponse,
  validTimeZone,
} from '@/lib/google-calendar';

type Prioridade = 'alta' | 'media' | 'baixa';
type StatusAgendamento = 'pre_reserva' | 'confirmado' | 'realizado';
interface MembroEquipe {
  nome: string;
  funcao: string;
  email?: string;
}

interface NovoEventoBody {
  titulo?: unknown;
  data?: unknown;
  horaInicio?: unknown;
  horaFim?: unknown;
  local?: unknown;
  categoria?: unknown;
  descricao?: unknown;
  observacoesTecnicas?: unknown;
  timeZone?: unknown;
  sincronizarGoogle?: unknown;
  salvarNoCRM?: unknown;
  ignorarGoogleSeDesconectado?: unknown;
  agendamentoId?: unknown;
  prioridade?: unknown;
  status?: unknown;
  bufferMinutos?: unknown;
  checklistEquipamentos?: unknown;
  equipe?: unknown;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPrioridade(value: unknown): value is Prioridade {
  return value === 'alta' || value === 'media' || value === 'baixa';
}

function isStatus(value: unknown): value is StatusAgendamento {
  return value === 'pre_reserva' || value === 'confirmado' || value === 'realizado';
}

function readChecklist(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return null;
  return value.map((item) => item.trim()).filter(Boolean).slice(0, 100);
}

function readTeam(value: unknown): MembroEquipe[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;

  const team: MembroEquipe[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') return null;
    const member = candidate as Record<string, unknown>;
    if (!isNonEmptyString(member.nome) || !isNonEmptyString(member.funcao)) return null;
    if (
      member.email !== undefined &&
      member.email !== '' &&
      (typeof member.email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email.trim()))
    ) {
      return null;
    }

    team.push({
      nome: member.nome.trim(),
      funcao: member.funcao.trim(),
      ...(isNonEmptyString(member.email) ? { email: member.email.trim() } : {}),
    });
  }
  return team;
}

function errorResponse(
  etapa: string,
  error: string,
  status: number,
  google?: unknown,
  cleanupError?: string
) {
  return NextResponse.json(
    { etapa, error, ...(google ? { google } : {}), ...(cleanupError ? { cleanupError } : {}) },
    { status }
  );
}

function colorIdFor(priority: Prioridade) {
  if (priority === 'alta') return '11';
  if (priority === 'baixa') return '8';
  return '7';
}

function buildGoogleEventBody(input: {
  titulo: string;
  data: string;
  horaInicio: string;
  horaFim: string;
  timeZone: string;
  local: string;
  categoria: string;
  descricao: string;
  observacoesTecnicas: string;
  prioridade: Prioridade;
  status: StatusAgendamento;
  equipe: MembroEquipe[];
  agendamentoId?: string;
}) {
  const privateProperties = {
    ...(input.agendamentoId ? { crmAgendamentoId: input.agendamentoId } : {}),
    crmCategoria: input.categoria,
    crmPrioridade: input.prioridade,
    crmStatus: input.status,
  };
  const description = [
    input.descricao,
    input.observacoesTecnicas
      ? `Observações técnicas:\n${input.observacoesTecnicas}`
      : '',
  ].filter(Boolean).join('\n\n');
  const attendees = input.equipe
    .filter((member): member is MembroEquipe & { email: string } => Boolean(member.email))
    .map((member) => ({ email: member.email, displayName: `${member.nome} · ${member.funcao}` }));

  return {
    summary: input.titulo,
    description,
    location: input.local,
    colorId: colorIdFor(input.prioridade),
    start: {
      dateTime: `${input.data}T${input.horaInicio}:00`,
      timeZone: input.timeZone,
    },
    end: {
      dateTime: `${input.data}T${input.horaFim}:00`,
      timeZone: input.timeZone,
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 1440 },
        { method: 'popup', minutes: 120 },
      ],
    },
    ...(attendees.length > 0 ? { attendees } : {}),
    extendedProperties: { private: privateProperties },
  };
}

function googleEventUrl(eventId: string, attendees: MembroEquipe[]) {
  const url = new URL(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`
  );
  if (attendees.some((member) => member.email)) url.searchParams.set('sendUpdates', 'all');
  return url.toString();
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return errorResponse('supabase_auth', authError?.message || 'Usuário não autenticado.', 401);
  }

  let input: NovoEventoBody;
  try {
    input = (await request.json()) as NovoEventoBody;
  } catch {
    return errorResponse('validacao', 'Corpo JSON inválido.', 400);
  }

  const { titulo, data, horaInicio, horaFim } = input;
  if (
    !isNonEmptyString(titulo) ||
    !isNonEmptyString(data) ||
    !isNonEmptyString(horaInicio) ||
    !isNonEmptyString(horaFim) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data) ||
    !/^\d{2}:\d{2}$/.test(horaInicio) ||
    !/^\d{2}:\d{2}$/.test(horaFim)
  ) {
    return errorResponse(
      'validacao',
      'Informe título, data, hora de início e hora de fim em formatos válidos.',
      400
    );
  }

  const [year, month, day] = data.split('-').map(Number);
  const [startHour, startMinute] = horaInicio.split(':').map(Number);
  const [endHour, endMinute] = horaFim.split(':').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day ||
    startHour > 23 ||
    startMinute > 59 ||
    endHour > 23 ||
    endMinute > 59
  ) {
    return errorResponse('validacao', 'Data ou horário inválido.', 400);
  }

  const timeZone = typeof input.timeZone === 'string' ? input.timeZone : 'America/Maceio';
  if (!validTimeZone(timeZone)) {
    return errorResponse('validacao', 'Fuso horário inválido.', 400);
  }
  if (`${data}T${horaFim}` <= `${data}T${horaInicio}`) {
    return errorResponse('validacao', 'O horário de término deve ser posterior ao início.', 400);
  }

  const prioridade = input.prioridade === undefined ? 'media' : input.prioridade;
  const status = input.status === undefined ? 'confirmado' : input.status;
  const bufferMinutos = input.bufferMinutos === undefined ? 0 : input.bufferMinutos;
  const checklist = readChecklist(input.checklistEquipamentos);
  const equipe = readTeam(input.equipe);
  if (
    !isPrioridade(prioridade) ||
    !isStatus(status) ||
    ![0, 30, 60, 120].includes(Number(bufferMinutos)) ||
    checklist === null ||
    equipe === null
  ) {
    return errorResponse('validacao', 'Prioridade, status, buffer, checklist ou equipe inválidos.', 400);
  }

  const sincronizarGoogle = input.sincronizarGoogle !== false;
  const salvarNoCRM = input.salvarNoCRM !== false;
  const ignorarGoogleSeDesconectado = input.ignorarGoogleSeDesconectado === true;
  const existingAppointmentId = isNonEmptyString(input.agendamentoId)
    ? input.agendamentoId.trim()
    : undefined;
  if (!sincronizarGoogle && !salvarNoCRM) {
    return errorResponse('validacao', 'O evento não foi marcado para ser salvo.', 400);
  }
  if (existingAppointmentId && salvarNoCRM) {
    return errorResponse('validacao', 'Um agendamento existente não pode ser inserido novamente.', 400);
  }

  let accessToken: string | null = null;
  if (sincronizarGoogle) {
    try {
      accessToken = await getValidGoogleAccessToken(supabase, user.id);
      if (!accessToken && !ignorarGoogleSeDesconectado) {
        return errorResponse(
          'google_auth',
          'Conecte sua conta Google antes de sincronizar este evento.',
          409
        );
      }
    } catch (error) {
      return errorResponse(
        'google_auth',
        error instanceof Error ? error.message : 'Não foi possível validar a conta Google.',
        500
      );
    }
  }

  let agendamento: Record<string, unknown> | null = null;
  if (existingAppointmentId) {
    const { data: existing, error } = await supabase
      .from('agendamentos')
      .select('*')
      .eq('id', existingAppointmentId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) return errorResponse('supabase_read', error.message, 500);
    if (!existing) return errorResponse('supabase_read', 'Agendamento não encontrado.', 404);
    agendamento = existing as Record<string, unknown>;
  } else if (salvarNoCRM) {
    const { data: saved, error: saveError } = await supabase
      .from('agendamentos')
      .insert({
        user_id: user.id,
        titulo: titulo.trim(),
        tipo_trabalho: isNonEmptyString(input.categoria) ? input.categoria.trim() : 'Outro',
        data_inicio: localDateTimeToIso(data, horaInicio, timeZone),
        data_fim: localDateTimeToIso(data, horaFim, timeZone),
        localizacao: isNonEmptyString(input.local) ? input.local.trim() : null,
        status,
        prioridade,
        checklist_equipamentos: checklist,
        equipe,
        observacoes_tecnicas: isNonEmptyString(input.observacoesTecnicas)
          ? input.observacoesTecnicas.trim()
          : null,
        buffer_minutos: Number(bufferMinutos),
      })
      .select('*')
      .single();

    if (saveError || !saved) {
      return errorResponse(
        'supabase_insert',
        saveError?.message || 'Não foi possível salvar o agendamento no CRM.',
        500
      );
    }
    agendamento = saved as Record<string, unknown>;
  }

  if (!sincronizarGoogle || !accessToken) {
    return NextResponse.json({
      evento: null,
      googleSincronizado: false,
      agendamento: agendamento
        ? { ...agendamento, descricao: isNonEmptyString(input.descricao) ? input.descricao : '' }
        : null,
    });
  }

  const eventBody = buildGoogleEventBody({
    titulo: titulo.trim(),
    data,
    horaInicio,
    horaFim,
    timeZone,
    local: isNonEmptyString(input.local) ? input.local.trim() : '',
    categoria: isNonEmptyString(input.categoria) ? input.categoria.trim() : 'Outro',
    descricao: isNonEmptyString(input.descricao) ? input.descricao.trim() : '',
    observacoesTecnicas: isNonEmptyString(input.observacoesTecnicas)
      ? input.observacoesTecnicas.trim()
      : '',
    prioridade,
    status,
    equipe,
    ...(agendamento?.id ? { agendamentoId: String(agendamento.id) } : {}),
  });

  try {
    const createUrl = new URL(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events'
    );
    if (equipe.some((member) => member.email)) createUrl.searchParams.set('sendUpdates', 'all');
    const response = await googleCalendarRequest(supabase, user.id, createUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventBody),
    });

    if (!response) {
      if (agendamento?.id && !existingAppointmentId) {
        const { error } = await supabase.from('agendamentos')
          .delete().eq('id', String(agendamento.id)).eq('user_id', user.id);
        return errorResponse('google_auth', 'Conta Google não conectada.', 409, undefined, error?.message);
      }
      return errorResponse('google_auth', 'Conta Google não conectada.', 409);
    }

    const body = await readGoogleResponse(response);
    if (!response.ok || typeof body.id !== 'string') {
      let cleanupError: string | undefined;
      if (agendamento?.id && !existingAppointmentId) {
        const { error } = await supabase.from('agendamentos')
          .delete().eq('id', String(agendamento.id)).eq('user_id', user.id);
        cleanupError = error?.message;
      }
      return errorResponse(
        'google_event_create',
        googleErrorMessage(body, `HTTP ${response.status}`),
        response.status || 502,
        body,
        cleanupError
      );
    }

    if (agendamento?.id) {
      const { error: linkError } = await supabase
        .from('agendamentos')
        .update({ google_event_id: body.id })
        .eq('id', String(agendamento.id))
        .eq('user_id', user.id);
      if (linkError) {
        const rollback = await googleCalendarRequest(
          supabase,
          user.id,
          googleEventUrl(body.id, equipe),
          { method: 'DELETE' }
        );
        const rollbackError = rollback && !rollback.ok && rollback.status !== 404
          ? googleErrorMessage(await readGoogleResponse(rollback), `HTTP ${rollback.status}`)
          : undefined;
        let appointmentCleanupError: string | undefined;
        if (!existingAppointmentId) {
          const { error: deleteError } = await supabase.from('agendamentos')
            .delete().eq('id', String(agendamento.id)).eq('user_id', user.id);
          appointmentCleanupError = deleteError?.message;
        }
        return errorResponse(
          'supabase_link',
          linkError.message,
          500,
          undefined,
          [rollbackError, appointmentCleanupError].filter(Boolean).join(' | ') || undefined
        );
      }
      agendamento.google_event_id = body.id;
    }

    return NextResponse.json({
      evento: {
        ...body,
        calendarId: 'primary',
        calendarNome: 'Principal',
        origem: 'crm',
        categoria: eventBody.extendedProperties.private.crmCategoria,
        prioridade,
        status,
        ...(agendamento?.id ? { agendamentoId: String(agendamento.id) } : {}),
      },
      googleSincronizado: true,
      agendamento: agendamento
        ? { ...agendamento, descricao: isNonEmptyString(input.descricao) ? input.descricao : '' }
        : null,
    });
  } catch (error) {
    let cleanupError: string | undefined;
    if (agendamento?.id && !existingAppointmentId) {
      const { error: deleteError } = await supabase.from('agendamentos')
        .delete().eq('id', String(agendamento.id)).eq('user_id', user.id);
      cleanupError = deleteError?.message;
    }
    return errorResponse(
      'google_event_create',
      error instanceof Error ? error.message : 'Erro ao criar evento no Google Calendar.',
      502,
      undefined,
      cleanupError
    );
  }
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return errorResponse('supabase_auth', authError?.message || 'Usuário não autenticado.', 401);
  }

  let input: { agendamentoId?: unknown; status?: unknown };
  try {
    input = await request.json();
  } catch {
    return errorResponse('validacao', 'Corpo JSON inválido.', 400);
  }
  if (!isNonEmptyString(input.agendamentoId) || !isStatus(input.status)) {
    return errorResponse('validacao', 'Informe o agendamento e um status válido.', 400);
  }

  const { data: agendamento, error: readError } = await supabase
    .from('agendamentos')
    .select('id, user_id, google_event_id, status, prioridade, tipo_trabalho, equipe')
    .eq('id', input.agendamentoId.trim())
    .eq('user_id', user.id)
    .maybeSingle();
  if (readError) return errorResponse('supabase_read', readError.message, 500);
  if (!agendamento) return errorResponse('supabase_read', 'Agendamento não encontrado.', 404);

  const team = readTeam(agendamento.equipe);
  if (team === null) return errorResponse('supabase_read', 'A equipe salva no agendamento é inválida.', 500);
  if (agendamento.google_event_id) {
    try {
      const response = await googleCalendarRequest(
        supabase,
        user.id,
        googleEventUrl(agendamento.google_event_id, team),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            colorId: colorIdFor(isPrioridade(agendamento.prioridade) ? agendamento.prioridade : 'media'),
            extendedProperties: {
              private: {
                crmAgendamentoId: agendamento.id,
                crmCategoria: agendamento.tipo_trabalho || 'Outro',
                crmPrioridade: agendamento.prioridade || 'media',
                crmStatus: input.status,
              },
            },
          }),
        }
      );
      if (!response) return errorResponse('google_auth', 'Conta Google não conectada.', 409);
      const body = await readGoogleResponse(response);
      if (!response.ok) {
        return errorResponse(
          'google_event_update',
          googleErrorMessage(body, `HTTP ${response.status}`),
          response.status,
          body
        );
      }
    } catch (error) {
      return errorResponse(
        'google_event_update',
        error instanceof Error ? error.message : 'Erro ao atualizar evento no Google Calendar.',
        502
      );
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from('agendamentos')
    .update({ status: input.status })
    .eq('id', agendamento.id)
    .eq('user_id', user.id)
    .select('*')
    .single();
  if (updateError || !updated) {
    return errorResponse(
      'supabase_update',
      updateError?.message || 'Não foi possível atualizar o agendamento.',
      500
    );
  }
  return NextResponse.json({ agendamento: updated });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return errorResponse('supabase_auth', authError?.message || 'Usuário não autenticado.', 401);
  }

  const eventId = request.nextUrl.searchParams.get('id');
  let agendamentoId = request.nextUrl.searchParams.get('agendamentoId');
  const calendarId = request.nextUrl.searchParams.get('calendarId') || 'primary';
  if (!eventId) return errorResponse('validacao', 'Informe o id do evento.', 400);

  if (eventId.startsWith('crm-')) {
    const { error } = await supabase
      .from('agendamentos')
      .delete()
      .eq('id', eventId.slice(4))
      .eq('user_id', user.id);
    if (error) return errorResponse('supabase_delete', error.message, 500);
    return NextResponse.json({ ok: true });
  }

  if (!agendamentoId) {
    const { data: linked, error } = await supabase
      .from('agendamentos')
      .select('id')
      .eq('user_id', user.id)
      .eq('google_event_id', eventId)
      .maybeSingle();
    if (error) return errorResponse('supabase_read', error.message, 500);
    agendamentoId = linked?.id || null;
  }

  try {
    const response = await googleCalendarRequest(
      supabase,
      user.id,
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' }
    );

    if (!response) return errorResponse('google_auth', 'Conta Google não conectada.', 409);
    if (!response.ok && response.status !== 404) {
      const body = await readGoogleResponse(response);
      return errorResponse(
        'google_event_delete',
        googleErrorMessage(body, `HTTP ${response.status}`),
        response.status,
        body
      );
    }

    if (agendamentoId) {
      const { error } = await supabase
        .from('agendamentos')
        .delete()
        .eq('id', agendamentoId)
        .eq('user_id', user.id);
      if (error) return errorResponse('supabase_delete', error.message, 500);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(
      'google_event_delete',
      error instanceof Error ? error.message : 'Erro ao excluir evento do Google Calendar.',
      502
    );
  }
}
