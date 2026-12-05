import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { dataDoFim } from '@/lib/horario-evento';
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
      dateTime: `${dataDoFim(input.data, input.horaInicio, input.horaFim)}T${input.horaFim}:00`,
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
  if (horaFim === horaInicio) {
    return errorResponse('validacao', 'O horário de término não pode ser igual ao início.', 400);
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
        data_fim: localDateTimeToIso(dataDoFim(data, horaInicio, horaFim), horaFim, timeZone),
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

interface EdicaoAgendamentoBody {
  agendamentoId?: unknown;
  status?: unknown;
  titulo?: unknown;
  data?: unknown;
  horaInicio?: unknown;
  horaFim?: unknown;
  local?: unknown;
  categoria?: unknown;
  observacoesTecnicas?: unknown;
  prioridade?: unknown;
  bufferMinutos?: unknown;
  checklistEquipamentos?: unknown;
  equipe?: unknown;
  timeZone?: unknown;
  /** Evento só do Google (sem agendamento no CRM). */
  googleEventId?: unknown;
  calendarId?: unknown;
  diaInteiro?: unknown;
  dataFim?: unknown;
  descricao?: unknown;
  colorId?: unknown;
  /** Aplica cor/título/local/descrição na série inteira (evento que se repete). */
  aplicarNaSerie?: unknown;
  /** Cria cópias do evento nestes dias (AAAA-MM-DD), mesmo horário. */
  copiarPara?: unknown;
  /** Usa o novo horário (ou dia inteiro) em todas as repetições da série. */
  horarioNaSerie?: unknown;
}

function dataValida(data: unknown): data is string {
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const [year, month, day] = data.split('-').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  return calendarDate.getUTCFullYear() === year && calendarDate.getUTCMonth() === month - 1 && calendarDate.getUTCDate() === day;
}

/**
 * Edita um evento que existe só no Google Calendar (não foi criado pelo CRM):
 * data/horário (arrastar ou formulário), título, local, descrição e cor.
 */
async function atualizarEventoSoGoogle(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  input: EdicaoAgendamentoBody,
) {
  const eventId = isNonEmptyString(input.googleEventId) ? input.googleEventId.trim() : '';
  const calendarId = isNonEmptyString(input.calendarId) ? input.calendarId.trim() : 'primary';
  if (!eventId || eventId.length > 1024 || calendarId.length > 1024) {
    return errorResponse('validacao', 'Evento do Google inválido.', 400);
  }
  const timeZone = typeof input.timeZone === 'string' ? input.timeZone : 'America/Maceio';
  if (!validTimeZone(timeZone)) return errorResponse('validacao', 'Fuso horário inválido.', 400);

  const corpo: Record<string, unknown> = {};
  const editaHorario = input.data !== undefined || input.horaInicio !== undefined || input.horaFim !== undefined;
  if (editaHorario) {
    if (input.diaInteiro === true) {
      if (!dataValida(input.data)) return errorResponse('validacao', 'Data inválida.', 400);
      const [ano, mes, dia] = input.data.split('-').map(Number);
      const diaSeguinte = new Date(Date.UTC(ano, mes - 1, dia + 1)).toISOString().slice(0, 10);
      const fimExclusivo = dataValida(input.dataFim) && input.dataFim > input.data ? input.dataFim : diaSeguinte;
      corpo.start = { date: input.data, dateTime: null };
      corpo.end = { date: fimExclusivo, dateTime: null };
    } else {
      if (!isNonEmptyString(input.data) || !isNonEmptyString(input.horaInicio) || !isNonEmptyString(input.horaFim)) {
        return errorResponse('validacao', 'Para mudar o horário, informe data, início e fim.', 400);
      }
      if (!dataHoraValida(input.data, input.horaInicio) || !dataHoraValida(input.data, input.horaFim)) {
        return errorResponse('validacao', 'Data ou horário inválido.', 400);
      }
      if (input.horaFim === input.horaInicio) {
        return errorResponse('validacao', 'O horário de término não pode ser igual ao início.', 400);
      }
      corpo.start = { dateTime: `${input.data}T${input.horaInicio}:00`, timeZone, date: null };
      corpo.end = { dateTime: `${dataDoFim(input.data, input.horaInicio, input.horaFim)}T${input.horaFim}:00`, timeZone, date: null };
    }
  }
  if (input.titulo !== undefined) {
    if (!isNonEmptyString(input.titulo)) return errorResponse('validacao', 'O título não pode ficar vazio.', 400);
    corpo.summary = input.titulo.trim();
  }
  if (input.local !== undefined) corpo.location = isNonEmptyString(input.local) ? input.local.trim() : '';
  if (input.descricao !== undefined) corpo.description = isNonEmptyString(input.descricao) ? input.descricao : '';
  if (input.colorId !== undefined) {
    if (input.colorId === '' || input.colorId === null) corpo.colorId = null;
    else if (typeof input.colorId === 'string' && /^(?:[1-9]|1[01])$/.test(input.colorId)) corpo.colorId = input.colorId;
    else return errorResponse('validacao', 'Cor inválida.', 400);
  }
  const copiarPara = Array.isArray(input.copiarPara)
    ? [...new Set(input.copiarPara.filter((dia): dia is string => dataValida(dia)))]
    : [];
  if (Array.isArray(input.copiarPara) && copiarPara.length > 60) {
    return errorResponse('validacao', 'Escolha no máximo 60 dias para repetir.', 400);
  }
  if (!Object.keys(corpo).length && !copiarPara.length) return errorResponse('validacao', 'Nada para atualizar.', 400);

  const urlCalendario = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  const urlEvento = (id: string) => `${urlCalendario}/${encodeURIComponent(id)}`;
  const falha = (body: Record<string, unknown>, status: number) => errorResponse(
    'google_event_update',
    googleErrorMessage(body, `HTTP ${status}`),
    status,
    body
  );

  try {
    let evento: Record<string, unknown> | null = null;
    if (Object.keys(corpo).length) {
      const response = await googleCalendarRequest(supabase, userId, urlEvento(eventId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      if (!response) return errorResponse('google_auth', 'Conta Google não conectada.', 409);
      const body = await readGoogleResponse(response);
      if (!response.ok) return falha(body, response.status);
      evento = body as Record<string, unknown>;
    }

    // Série: muda a cor/título/local/descrição do evento "mãe", que vale para todas as repetições.
    let serieId: string | null = null;
    if (input.aplicarNaSerie === true || input.horarioNaSerie === true) {
      const corpoSerie: Record<string, unknown> = {};
      // Cor (que também define a prioridade alta = Tomate).
      if (input.aplicarNaSerie === true && 'colorId' in corpo) corpoSerie.colorId = corpo.colorId;
      const atual = evento ?? await (async () => {
        const resposta = await googleCalendarRequest(supabase, userId, urlEvento(eventId), { method: 'GET' });
        if (!resposta || !resposta.ok) return null;
        return await readGoogleResponse(resposta) as Record<string, unknown>;
      })();
      const recorrente = atual && typeof atual.recurringEventId === 'string' ? atual.recurringEventId : null;
      if (recorrente && input.horarioNaSerie === true && editaHorario) {
        // Horário da série: mantém o primeiro dia da série e troca só a hora (ou vira dia inteiro).
        const respostaMae = await googleCalendarRequest(supabase, userId, urlEvento(recorrente), { method: 'GET' });
        if (!respostaMae) return errorResponse('google_auth', 'Conta Google não conectada.', 409);
        const mae = await readGoogleResponse(respostaMae);
        if (!respostaMae.ok) return falha(mae, respostaMae.status);
        const inicioMae = (mae.start || {}) as { date?: string; dateTime?: string };
        const diaMae = inicioMae.date || (inicioMae.dateTime || '').slice(0, 10);
        if (dataValida(diaMae)) {
          const viraDiaInteiro = input.diaInteiro === true;
          if (viraDiaInteiro) {
            const [a, m, d] = diaMae.split('-').map(Number);
            corpoSerie.start = { date: diaMae, dateTime: null };
            corpoSerie.end = { date: new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10), dateTime: null };
          } else {
            corpoSerie.start = { dateTime: `${diaMae}T${input.horaInicio}:00`, timeZone, date: null };
            corpoSerie.end = { dateTime: `${dataDoFim(diaMae, input.horaInicio as string, input.horaFim as string)}T${input.horaFim}:00`, timeZone, date: null };
          }
          // A regra de repetição precisa do "até" no mesmo formato do evento.
          if (Array.isArray(mae.recurrence)) {
            corpoSerie.recurrence = (mae.recurrence as unknown[]).map((linha) => {
              if (typeof linha !== 'string') return linha;
              return linha.replace(/UNTIL=(\d{8})(T\d{6}Z?)?/, (_trecho, dia: string) => (
                viraDiaInteiro ? `UNTIL=${dia}` : `UNTIL=${dia}T235959Z`
              ));
            });
          }
        }
      }
      if (recorrente && Object.keys(corpoSerie).length) {
        const resposta = await googleCalendarRequest(supabase, userId, urlEvento(recorrente), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(corpoSerie),
        });
        if (!resposta) return errorResponse('google_auth', 'Conta Google não conectada.', 409);
        const corpoResposta = await readGoogleResponse(resposta);
        if (!resposta.ok) return falha(corpoResposta, resposta.status);
        serieId = recorrente;
      }
    }

    // Repetir em outros dias: copia o evento mantendo horário e duração.
    const criados: Array<Record<string, unknown>> = [];
    if (copiarPara.length) {
      const base = evento ?? await (async () => {
        const resposta = await googleCalendarRequest(supabase, userId, urlEvento(eventId), { method: 'GET' });
        if (!resposta) return null;
        const corpoResposta = await readGoogleResponse(resposta);
        return resposta.ok ? corpoResposta as Record<string, unknown> : null;
      })();
      if (!base) return errorResponse('google_event_update', 'Não foi possível ler o evento para repetir.', 502);
      const inicio = (base.start || {}) as { date?: string; dateTime?: string; timeZone?: string };
      const fim = (base.end || {}) as { date?: string; dateTime?: string; timeZone?: string };
      const somarDiasTexto = (dia: string, dias: number) => {
        const [a, m, d] = dia.split('-').map(Number);
        return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
      };
      for (const dia of copiarPara) {
        let start: Record<string, string>;
        let end: Record<string, string>;
        if (inicio.date) {
          const duracaoDias = fim.date
            ? Math.max(1, Math.round((Date.parse(`${fim.date}T00:00:00Z`) - Date.parse(`${inicio.date}T00:00:00Z`)) / 86_400_000))
            : 1;
          start = { date: dia };
          end = { date: somarDiasTexto(dia, duracaoDias) };
        } else if (inicio.dateTime && fim.dateTime) {
          const horaLocal = (valor: string) => valor.slice(11, 19);
          const diaLocal = (valor: string) => valor.slice(0, 10);
          const duracaoMs = Date.parse(fim.dateTime) - Date.parse(inicio.dateTime);
          const inicioUtcFicticio = Date.parse(`${dia}T${horaLocal(inicio.dateTime)}Z`);
          const fimFicticio = new Date(inicioUtcFicticio + Math.max(0, duracaoMs)).toISOString();
          const zona = inicio.timeZone || timeZone;
          start = { dateTime: `${dia}T${horaLocal(inicio.dateTime)}`, timeZone: zona };
          end = { dateTime: `${diaLocal(fimFicticio)}T${fimFicticio.slice(11, 19)}`, timeZone: fim.timeZone || zona };
        } else {
          continue;
        }
        const novo: Record<string, unknown> = {
          summary: base.summary,
          location: base.location,
          description: base.description,
          start,
          end,
          ...(typeof base.colorId === 'string' ? { colorId: base.colorId } : {}),
        };
        const resposta = await googleCalendarRequest(supabase, userId, urlCalendario, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(novo),
        });
        if (!resposta) return errorResponse('google_auth', 'Conta Google não conectada.', 409);
        const corpoResposta = await readGoogleResponse(resposta);
        if (!resposta.ok) {
          return errorResponse(
            'google_event_create',
            `${criados.length} cópia(s) criadas; falhou em ${dia}: ${googleErrorMessage(corpoResposta, `HTTP ${resposta.status}`)}`,
            resposta.status,
            corpoResposta
          );
        }
        criados.push(corpoResposta as Record<string, unknown>);
      }
    }

    return NextResponse.json({ evento, serieId, criados });
  } catch (error) {
    return errorResponse(
      'google_event_update',
      error instanceof Error ? error.message : 'Erro ao atualizar evento no Google Calendar.',
      502
    );
  }
}

function dataHoraValida(data: string, hora: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora)) return false;
  const [year, month, day] = data.split('-').map(Number);
  const [hour, minute] = hora.split(':').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  return calendarDate.getUTCFullYear() === year &&
    calendarDate.getUTCMonth() === month - 1 &&
    calendarDate.getUTCDate() === day &&
    hour <= 23 &&
    minute <= 59;
}

/**
 * Atualiza um agendamento do CRM. Aceita só o status (fluxo antigo) ou uma
 * edição completa/parcial: data e horário (reagendar/arrastar), título,
 * local, categoria, prioridade, buffer, checklist e equipe. Quando o
 * agendamento está ligado ao Google Calendar, o evento de lá é atualizado
 * primeiro; se o Google recusar, nada muda no CRM.
 */
export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return errorResponse('supabase_auth', authError?.message || 'Usuário não autenticado.', 401);
  }

  let input: EdicaoAgendamentoBody;
  try {
    input = (await request.json()) as EdicaoAgendamentoBody;
  } catch {
    return errorResponse('validacao', 'Corpo JSON inválido.', 400);
  }
  if (!isNonEmptyString(input.agendamentoId) && isNonEmptyString(input.googleEventId)) {
    return atualizarEventoSoGoogle(supabase, user.id, input);
  }
  if (!isNonEmptyString(input.agendamentoId)) {
    return errorResponse('validacao', 'Informe o agendamento.', 400);
  }
  if (input.status !== undefined && !isStatus(input.status)) {
    return errorResponse('validacao', 'Status inválido.', 400);
  }

  const editaHorario = input.data !== undefined || input.horaInicio !== undefined || input.horaFim !== undefined;
  const editaDetalhes = [
    input.titulo, input.local, input.categoria, input.observacoesTecnicas, input.prioridade,
    input.bufferMinutos, input.checklistEquipamentos, input.equipe,
  ].some((valor) => valor !== undefined);
  if (input.status === undefined && !editaHorario && !editaDetalhes) {
    return errorResponse('validacao', 'Nada para atualizar.', 400);
  }

  const timeZone = typeof input.timeZone === 'string' ? input.timeZone : 'America/Maceio';
  if (!validTimeZone(timeZone)) return errorResponse('validacao', 'Fuso horário inválido.', 400);

  if (editaHorario) {
    if (!isNonEmptyString(input.data) || !isNonEmptyString(input.horaInicio) || !isNonEmptyString(input.horaFim)) {
      return errorResponse('validacao', 'Para mudar o horário, informe data, início e fim.', 400);
    }
    if (!dataHoraValida(input.data, input.horaInicio) || !dataHoraValida(input.data, input.horaFim)) {
      return errorResponse('validacao', 'Data ou horário inválido.', 400);
    }
    if (input.horaFim === input.horaInicio) {
      return errorResponse('validacao', 'O horário de término não pode ser igual ao início.', 400);
    }
  }
  if (input.titulo !== undefined && !isNonEmptyString(input.titulo)) {
    return errorResponse('validacao', 'O título não pode ficar vazio.', 400);
  }
  if (input.prioridade !== undefined && !isPrioridade(input.prioridade)) {
    return errorResponse('validacao', 'Prioridade inválida.', 400);
  }
  if (input.bufferMinutos !== undefined && ![0, 30, 60, 120].includes(Number(input.bufferMinutos))) {
    return errorResponse('validacao', 'Buffer inválido.', 400);
  }
  const checklistNovo = input.checklistEquipamentos === undefined ? undefined : readChecklist(input.checklistEquipamentos);
  const equipeNova = input.equipe === undefined ? undefined : readTeam(input.equipe);
  if (checklistNovo === null || equipeNova === null) {
    return errorResponse('validacao', 'Checklist ou equipe inválidos.', 400);
  }

  const { data: agendamento, error: readError } = await supabase
    .from('agendamentos')
    .select('id, user_id, google_event_id, status, prioridade, tipo_trabalho, equipe, titulo, localizacao, observacoes_tecnicas')
    .eq('id', input.agendamentoId.trim())
    .eq('user_id', user.id)
    .maybeSingle();
  if (readError) return errorResponse('supabase_read', readError.message, 500);
  if (!agendamento) return errorResponse('supabase_read', 'Agendamento não encontrado.', 404);

  const equipeAtual = readTeam(agendamento.equipe);
  if (equipeAtual === null) return errorResponse('supabase_read', 'A equipe salva no agendamento é inválida.', 500);

  const status: StatusAgendamento = isStatus(input.status)
    ? input.status
    : isStatus(agendamento.status) ? agendamento.status : 'confirmado';
  const prioridade: Prioridade = isPrioridade(input.prioridade)
    ? input.prioridade
    : isPrioridade(agendamento.prioridade) ? agendamento.prioridade : 'media';
  const categoria = isNonEmptyString(input.categoria) ? input.categoria.trim() : (agendamento.tipo_trabalho || 'Outro');
  const titulo = isNonEmptyString(input.titulo) ? input.titulo.trim() : String(agendamento.titulo || '');
  const local = input.local === undefined
    ? String(agendamento.localizacao || '')
    : (isNonEmptyString(input.local) ? input.local.trim() : '');
  const observacoes = input.observacoesTecnicas === undefined
    ? String(agendamento.observacoes_tecnicas || '')
    : (isNonEmptyString(input.observacoesTecnicas) ? input.observacoesTecnicas.trim() : '');
  const equipe = equipeNova ?? equipeAtual;

  if (agendamento.google_event_id) {
    const corpoGoogle: Record<string, unknown> = {
      colorId: colorIdFor(prioridade),
      extendedProperties: {
        private: {
          crmAgendamentoId: agendamento.id,
          crmCategoria: categoria,
          crmPrioridade: prioridade,
          crmStatus: status,
        },
      },
    };
    if (editaDetalhes) {
      corpoGoogle.summary = titulo;
      corpoGoogle.location = local;
      corpoGoogle.description = observacoes ? `Observações técnicas:\n${observacoes}` : '';
      const attendees = equipe
        .filter((member): member is MembroEquipe & { email: string } => Boolean(member.email))
        .map((member) => ({ email: member.email, displayName: `${member.nome} · ${member.funcao}` }));
      if (equipeNova !== undefined) corpoGoogle.attendees = attendees;
    }
    if (editaHorario) {
      corpoGoogle.start = { dateTime: `${input.data}T${input.horaInicio}:00`, timeZone };
      corpoGoogle.end = { dateTime: `${dataDoFim(input.data as string, input.horaInicio as string, input.horaFim as string)}T${input.horaFim}:00`, timeZone };
    }
    try {
      const response = await googleCalendarRequest(
        supabase,
        user.id,
        googleEventUrl(agendamento.google_event_id, equipe),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(corpoGoogle),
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

  const alteracoes: Record<string, unknown> = { status };
  if (editaHorario) {
    alteracoes.data_inicio = localDateTimeToIso(input.data as string, input.horaInicio as string, timeZone);
    alteracoes.data_fim = localDateTimeToIso(dataDoFim(input.data as string, input.horaInicio as string, input.horaFim as string), input.horaFim as string, timeZone);
  }
  if (input.titulo !== undefined) alteracoes.titulo = titulo;
  if (input.local !== undefined) alteracoes.localizacao = local || null;
  if (input.categoria !== undefined) alteracoes.tipo_trabalho = categoria;
  if (input.observacoesTecnicas !== undefined) alteracoes.observacoes_tecnicas = observacoes || null;
  if (input.prioridade !== undefined) alteracoes.prioridade = prioridade;
  if (input.bufferMinutos !== undefined) alteracoes.buffer_minutos = Number(input.bufferMinutos);
  if (checklistNovo !== undefined) alteracoes.checklist_equipamentos = checklistNovo;
  if (equipeNova !== undefined) alteracoes.equipe = equipeNova;

  const { data: updated, error: updateError } = await supabase
    .from('agendamentos')
    .update(alteracoes)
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
