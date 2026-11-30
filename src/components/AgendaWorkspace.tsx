'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Plus } from 'lucide-react';
import type { AgendamentoCRM, EventoGoogle, MembroEquipe } from '@/components/AgendaCalendar';
import { parseLocalDate } from '@/lib/crm-format';

export interface AgendaWorkspaceEvent {
  id: string;
  titulo: string;
  dataChave: string;
  dataChaves: string[];
  horario: string;
  horarioInicio: string;
  horarioFim: string;
  categoria: string;
  local: string;
  cliente: string;
  clienteWhatsapp: string;
  descricao: string;
  observacoesTecnicas: string;
  origem: 'crm' | 'google';
  status: string;
  checklist: string[];
  equipe: MembroEquipe[];
  bufferMinutos: number;
  startRaw: string;
  endRaw: string;
  allDay: boolean;
  googleId?: string;
  calendarId?: string;
  calendarNome?: string;
  agendamentoId?: string;
  link?: string;
}

export type DisponibilidadeAgenda = 'livre' | 'ocupado' | 'lotado';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function dataLocalKey(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

function dataEventoKey(value?: string) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return parseLocalDate(value) ? value : '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dataLocalKey(date);
}

function datasEvento(start: string, end: string, allDay: boolean) {
  const firstKey = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : dataEventoKey(start);
  if (!firstKey) return [];
  if (!end) return [firstKey];

  const endKey = /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : dataEventoKey(end);
  if (!endKey) return [firstKey];
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(end) ? parseLocalDate(end) : new Date(end);
  if (!endDate || Number.isNaN(endDate.getTime())) return [firstKey];
  const endIsExclusive = allDay ||
    (endKey !== firstKey && endDate.getHours() === 0 && endDate.getMinutes() === 0);
  const lastDate = parseLocalDate(endKey);
  const cursor = parseLocalDate(firstKey);
  if (!lastDate || !cursor) return [firstKey];
  if (!endIsExclusive) lastDate.setDate(lastDate.getDate() + 1);

  const result: string[] = [];
  while (cursor < lastDate && result.length < 370) {
    result.push(dataLocalKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return result.length ? result : [firstKey];
}

function horaEvento(value?: string) {
  if (!value || !value.includes('T')) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function compararItensDoDia(a: AgendaWorkspaceEvent, b: AgendaWorkspaceEvent) {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return (a.horarioInicio || '').localeCompare(b.horarioInicio || '') || a.titulo.localeCompare(b.titulo);
}

export function buildAgendaWorkspaceItems(
  agendamentos: AgendamentoCRM[] = [],
  eventosGoogle: EventoGoogle[] = [],
  statusOptimista: Record<string, string> = {},
  eventosOcultosOptimistas: Set<string> = new Set(),
): AgendaWorkspaceEvent[] {
  const eventosGooglePorId = new Map(eventosGoogle.map((evento) => [evento.id, evento]));
  const crm = agendamentos.map((agendamento): AgendaWorkspaceEvent => {
    const inicio = agendamento.data_inicio;
    const fim = agendamento.data_fim || agendamento.data_inicio;
    const horarioInicio = horaEvento(inicio);
    const horarioFim = horaEvento(fim);
    const dataChaves = datasEvento(inicio, fim, false);
    const eventoGoogleVinculado = agendamento.google_event_id
      ? eventosGooglePorId.get(agendamento.google_event_id)
      : undefined;
    return {
      id: `crm-${agendamento.id}`,
      titulo: agendamento.titulo || 'Agendamento',
      dataChave: dataChaves[0] || dataEventoKey(inicio),
      dataChaves,
      horarioInicio,
      horarioFim,
      horario: horarioInicio && horarioFim ? `${horarioInicio}–${horarioFim}` : horarioInicio || 'Dia inteiro',
      categoria: agendamento.tipo_trabalho || 'Trabalho',
      local: agendamento.localizacao || '',
      cliente: agendamento.clientes?.nome || '',
      clienteWhatsapp: agendamento.clientes?.whatsapp || '',
      descricao: agendamento.descricao || '',
      observacoesTecnicas: agendamento.observacoes_tecnicas || '',
      origem: 'crm',
      status: statusOptimista[agendamento.id] || agendamento.status || 'confirmado',
      checklist: agendamento.checklist_equipamentos || [],
      equipe: agendamento.equipe || [],
      bufferMinutos: Number(agendamento.buffer_minutos || 0),
      startRaw: inicio,
      endRaw: fim,
      allDay: false,
      agendamentoId: agendamento.id,
      googleId: agendamento.google_event_id,
      link: eventoGoogleVinculado?.htmlLink,
      calendarId: eventoGoogleVinculado?.calendarId,
      calendarNome: eventoGoogleVinculado?.calendarNome,
    };
  });

  const eventosGoogleNaoVinculados = eventosGoogle.filter((evento) =>
    !(evento.id && agendamentos.some((agendamento) =>
      Boolean(agendamento.google_event_id) && agendamento.google_event_id === evento.id
    ))
  );
  const google = eventosGoogleNaoVinculados.map((evento): AgendaWorkspaceEvent => {
    const inicio = evento.start?.dateTime || evento.start?.date || '';
    const fim = evento.end?.dateTime || evento.end?.date || '';
    const allDay = Boolean(evento.start?.date);
    const dataChaves = datasEvento(inicio, fim, allDay);
    return {
      id: `google-${evento.calendarId || 'primary'}-${evento.id}`,
      titulo: evento.summary || '(Sem título)',
      dataChave: dataChaves[0] || dataEventoKey(inicio),
      dataChaves,
      horarioInicio: horaEvento(evento.start?.dateTime),
      horarioFim: horaEvento(evento.end?.dateTime),
      horario: evento.start?.dateTime && evento.end?.dateTime
        ? `${horaEvento(evento.start.dateTime)}–${horaEvento(evento.end.dateTime)}`
        : 'Dia inteiro',
      categoria: 'Pessoal / Google',
      local: evento.location || '',
      cliente: evento.clienteNome || '',
      clienteWhatsapp: evento.clienteWhatsapp || '',
      descricao: evento.description || '',
      observacoesTecnicas: evento.observacoes_tecnicas || '',
      origem: 'google',
      status: evento.origem === 'crm'
        ? statusOptimista[evento.agendamentoId || ''] || evento.status || ''
        : '',
      checklist: evento.checklist_equipamentos || [],
      equipe: evento.equipe || [],
      bufferMinutos: Number(evento.buffer_minutos || 0),
      startRaw: inicio,
      endRaw: fim,
      allDay,
      googleId: evento.id,
      calendarId: evento.calendarId || 'primary',
      calendarNome: evento.calendarNome || 'Google Calendar',
      agendamentoId: evento.agendamentoId,
      link: evento.htmlLink,
    };
  });

  return [...crm, ...google]
    .filter((item) => !eventosOcultosOptimistas.has(item.id))
    .sort((a, b) => a.dataChave.localeCompare(b.dataChave) || compararItensDoDia(a, b));
}

function intervaloItem(item: AgendaWorkspaceEvent) {
  if (item.allDay) {
    const inicioData = parseLocalDate(item.dataChave);
    const inicio = inicioData?.getTime() ?? Number.NaN;
    const fimData = item.endRaw ? parseLocalDate(item.endRaw) : null;
    const fim = fimData?.getTime() ?? inicio + 24 * 60 * 60 * 1000;
    return { inicio, fim: Number.isFinite(fim) && fim > inicio ? fim : inicio + 24 * 60 * 60 * 1000 };
  }
  return { inicio: new Date(item.startRaw).getTime(), fim: new Date(item.endRaw).getTime() };
}

export function calcularDisponibilidadeDia(items: AgendaWorkspaceEvent[], dia: string): DisponibilidadeAgenda {
  const data = parseLocalDate(dia);
  if (!data) return 'livre';
  const inicioDia = data.getTime();
  const fim = new Date(data);
  fim.setHours(23, 59, 59, 999);
  const fimDia = fim.getTime();
  if (!Number.isFinite(inicioDia) || !Number.isFinite(fimDia)) return 'livre';
  if (items.some((item) => {
    if (!item.allDay) return false;
    const interval = intervaloItem(item);
    return interval.inicio < fimDia && interval.fim > inicioDia;
  })) return 'lotado';

  const intervals = items
    .map((item) => {
      const interval = intervaloItem(item);
      const margin = Math.max(0, item.bufferMinutos) * 60_000;
      return {
        inicio: Math.max(inicioDia, interval.inicio - margin),
        fim: Math.min(fimDia, interval.fim + margin),
      };
    })
    .filter((interval) => interval.fim > interval.inicio)
    .sort((a, b) => a.inicio - b.inicio);

  let occupied = 0;
  let end = Number.NEGATIVE_INFINITY;
  for (const interval of intervals) {
    if (interval.inicio > end) occupied += interval.fim - interval.inicio;
    else occupied += Math.max(0, interval.fim - end);
    end = Math.max(end, interval.fim);
  }
  if (occupied >= 8 * 60 * 60_000) return 'lotado';
  return intervals.length > 0 ? 'ocupado' : 'livre';
}

export function corEventoAgenda(item: AgendaWorkspaceEvent) {
  if (item.origem === 'google') return '#A1A1AA';
  const cores: Record<string, string> = {
    Casamento: '#F472B6', Gestante: '#C084FC', Aniversário: '#FB923C',
    Eventos: '#38BDF8', '15 Anos': '#A78BFA', Corporativo: '#2DD4BF',
    Ensaios: '#A78BFA', Filmagem: '#60A5FA', Pessoal: '#A1A1AA',
  };
  return cores[item.categoria] || '#10B981';
}

export function statusTextoAgenda(value?: string) {
  if (value === 'pre_reserva') return 'Pré-reserva';
  if (value === 'realizado') return 'Realizado';
  return 'Confirmado';
}

export function statusBadgeAgenda(value?: string) {
  if (value === 'pre_reserva') return 'border border-dashed border-amber-400 bg-amber-500/10 text-amber-300';
  if (value === 'realizado') return 'border border-white/[0.08] bg-white/[0.06] text-zinc-400';
  return 'border border-emerald-500/25 bg-emerald-500/10 text-emerald-300';
}

function dataDaChave(chave: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chave)) return null;
  const [ano, mes, dia] = chave.split('-').map(Number);
  return new Date(ano, mes - 1, dia, 12);
}

function dataPorExtenso(chave: string) {
  const data = dataDaChave(chave);
  if (!data) return 'Carregando data...';
  const texto = data.toLocaleDateString('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

export function dataPorExtensoAgenda(chave: string) {
  return dataPorExtenso(chave);
}

function mesPorExtenso(chave: string) {
  const [ano, mes] = chave.split('-').map(Number);
  if (!ano || !mes) return '';
  const nome = new Date(ano, mes - 1, 1, 12).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return nome.charAt(0).toLocaleUpperCase('pt-BR') + nome.slice(1);
}

function dataFormatada(chave: string) {
  return chave ? chave.split('-').reverse().join('/') : 'Data não informada';
}

export default function AgendaWorkspace({
  items,
  allItems = items,
  selectedDate,
  visibleMonth,
  today,
  loading = false,
  compact = false,
  onSelectDate,
  onMoveMonth,
  onToday,
  onCreate,
  onEventClick,
  onOpenAgenda,
}: {
  items: AgendaWorkspaceEvent[];
  allItems?: AgendaWorkspaceEvent[];
  selectedDate: string;
  visibleMonth: string;
  today: string;
  loading?: boolean;
  compact?: boolean;
  onSelectDate: (date: string) => void;
  onMoveMonth: (delta: number) => void;
  onToday: () => void;
  onCreate: (date: string) => void;
  onEventClick: (event: AgendaWorkspaceEvent) => void;
  onOpenAgenda?: () => void;
}) {
  const [painelModo, setPainelModo] = useState<'dia' | 'proximos'>('dia');
  const eventosPorDia = useMemo(() => {
    const grouped = new Map<string, AgendaWorkspaceEvent[]>();
    for (const item of items) {
      for (const dateKey of item.dataChaves) {
        const dayItems = grouped.get(dateKey) || [];
        dayItems.push(item);
        grouped.set(dateKey, dayItems);
      }
    }
    for (const dayItems of grouped.values()) dayItems.sort(compararItensDoDia);
    return grouped;
  }, [items]);
  const todosEventosPorDia = useMemo(() => {
    const grouped = new Map<string, AgendaWorkspaceEvent[]>();
    for (const item of allItems) {
      for (const dateKey of item.dataChaves) {
        const dayItems = grouped.get(dateKey) || [];
        dayItems.push(item);
        grouped.set(dateKey, dayItems);
      }
    }
    for (const dayItems of grouped.values()) dayItems.sort(compararItensDoDia);
    return grouped;
  }, [allItems]);
  const effectiveToday = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : '';
  const effectiveSelectedDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) ? selectedDate : effectiveToday;
  const effectiveVisibleMonth = /^\d{4}-\d{2}$/.test(visibleMonth)
    ? visibleMonth
    : effectiveSelectedDate.slice(0, 7);
  const [year, month] = (effectiveVisibleMonth || '1970-01').split('-').map(Number);
  const firstDay = effectiveVisibleMonth ? new Date(year, month - 1, 1, 12).getDay() : 0;
  const monthLength = effectiveVisibleMonth ? new Date(year, month, 0, 12).getDate() : 0;
  const cellCount = Math.ceil((firstDay + monthLength) / 7) * 7;
  const calendarDays = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstDay + 1;
    return day > 0 && day <= monthLength ? day : null;
  });
  const monthTitle = effectiveVisibleMonth ? mesPorExtenso(effectiveVisibleMonth) : 'Carregando mês...';
  const eventsSelectedDate = eventosPorDia.get(effectiveSelectedDate) || [];
  const allEventsSelectedDate = todosEventosPorDia.get(effectiveSelectedDate) || [];
  const availability = calcularDisponibilidadeDia(allItems, effectiveSelectedDate);
  const upcoming = useMemo(
    () => effectiveToday
      ? items.filter((item) => item.dataChaves.some((dateKey) => dateKey >= effectiveToday))
      : [],
    [items, effectiveToday],
  );
  const panelItems = painelModo === 'dia' ? eventsSelectedDate : upcoming;
  const noEventsForDate = allEventsSelectedDate.length === 0;

  const workspace = (
    <div className={`grid min-w-0 grid-cols-1 gap-4 ${compact ? 'xl:grid-cols-12' : 'lg:grid-cols-12 lg:gap-6'}`}>
      <section className={`min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] obs-card ${compact ? 'xl:col-span-8' : 'lg:col-span-8'}`}>
        <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-500/[0.08] via-transparent to-[#D4AF37]/[0.06] px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button type="button" onClick={() => onMoveMonth(-1)} aria-label="Mês anterior" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-card/90 text-zinc-300 shadow-sm transition hover:bg-elevated">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="truncate px-1 text-xs font-extrabold uppercase tracking-wide text-zinc-100 sm:text-sm">
              {monthTitle || 'Agenda'}
            </span>
            <button type="button" onClick={() => onMoveMonth(1)} aria-label="Próximo mês" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-card/90 text-zinc-300 shadow-sm transition hover:bg-elevated">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button type="button" onClick={onToday} className="min-h-11 shrink-0 rounded-xl bg-card/90 px-3.5 text-xs font-bold text-zinc-100 shadow-sm transition hover:bg-elevated">Hoje</button>
        </div>

        <div className="scrollbar-subtle flex items-center gap-3 overflow-x-auto border-b border-white/[0.06] px-3 py-2.5 text-[10px] font-medium text-zinc-400 sm:gap-4 sm:px-4">
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]" />Trabalho confirmado</span>
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.9)]" />Pré-reserva</span>
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-violet-400" />Pessoal / Google</span>
        </div>

        <div key={effectiveVisibleMonth} className="agenda-month-change p-2 sm:p-4">
          <div className="mb-2 grid grid-cols-7 gap-1 text-center sm:gap-1.5">
            {DIAS_SEMANA.map((dia) => <span key={dia} className="text-[10px] font-semibold text-zinc-400 sm:text-[11px]">{dia}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarDays.map((day, index) => {
              if (!day) return <div key={`vazio-${index}`} className="min-h-14 sm:min-h-20 lg:min-h-[108px]" aria-hidden="true" />;
              const dateKey = `${effectiveVisibleMonth}-${String(day).padStart(2, '0')}`;
              const dayItems = eventosPorDia.get(dateKey) || [];
              const totalDayItems = todosEventosPorDia.get(dateKey) || [];
              const selected = effectiveSelectedDate === dateKey;
              const state = calcularDisponibilidadeDia(allItems, dateKey);
              const availabilityColor = state === 'livre' ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]' : state === 'ocupado' ? 'bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.9)]' : 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)]';
              const dateLabel = new Date(year, month - 1, day, 12).toLocaleDateString('pt-BR', { month: 'long' });
              return (
                <div
                  key={dateKey}
                  role="group"
                  tabIndex={0}
                  onClick={() => onSelectDate(dateKey)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectDate(dateKey);
                    }
                  }}
                  aria-label={`${day} de ${dateLabel}, ${totalDayItems.length} evento(s), ${state === 'livre' ? 'livre' : state === 'ocupado' ? 'parcialmente ocupado' : 'lotado'}`}
                  className={`relative flex min-h-14 min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl p-1 transition-all duration-150 hover:bg-emerald-500/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 sm:min-h-20 lg:items-stretch lg:p-2 ${
                    selected ? 'bg-emerald-500/20 text-white ring-1 ring-emerald-400/60 shadow-[0_0_20px_-6px_rgba(16,185,129,0.6)] hover:bg-emerald-500/25' : totalDayItems.length ? 'bg-white/[0.05] text-zinc-100' : 'bg-white/[0.02] text-zinc-400'
                  }`}
                >
                  <span className="flex w-full items-center justify-center gap-1 text-xs font-bold leading-none sm:text-sm lg:justify-between lg:px-0.5">
                    <span>{day}</span>
                    <span title={state} className={`hidden h-1.5 w-1.5 rounded-full lg:inline-block ${availabilityColor}`} />
                    <span className={`hidden text-[9px] font-semibold lg:inline ${selected ? 'text-emerald-100' : 'text-zinc-400'}`}>
                      {state === 'livre' ? 'Livre' : state === 'ocupado' ? 'Parcial' : 'Lotado'}
                    </span>
                  </span>
                  <span className="flex h-2 items-center justify-center gap-0.5 sm:hidden" aria-hidden="true">
                    {dayItems.slice(0, 3).map((item) => <i key={item.id} className={`h-1.5 w-1.5 rounded-full ${item.status === 'pre_reserva' ? 'bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.9)]' : 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]'}`} />)}
                    {dayItems.length > 3 && <span className={`text-[8px] font-bold ${selected ? 'text-emerald-100' : 'text-zinc-400'}`}>+{dayItems.length - 3}</span>}
                  </span>
                  <span className="hidden w-full min-w-0 flex-1 flex-col items-stretch gap-1 overflow-hidden sm:flex">
                    {dayItems.slice(0, 3).map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        onClick={(event) => { event.stopPropagation(); onEventClick(item); }}
                        aria-label={`Detalhes: ${item.horario} ${item.titulo}`}
                        className={`block max-w-full truncate rounded-md px-1.5 py-0.5 text-left text-[9px] font-semibold leading-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/[0.06] sm:text-[10px] ${item.status === 'pre_reserva' ? 'border border-dashed border-amber-500' : ''}`}
                        style={{ backgroundColor: `${corEventoAgenda(item)}26`, color: corEventoAgenda(item), boxShadow: `inset 2px 0 0 ${corEventoAgenda(item)}` }}
                        title={`${item.horario} ${item.titulo}`}
                      >
                        <span className="mr-1 tabular-nums opacity-90">{item.horarioInicio || 'Dia todo'}</span>
                        {item.titulo}
                      </button>
                    ))}
                    {dayItems.length > 3 && <span className={`pl-1 text-left text-[9px] font-bold ${selected ? 'text-emerald-100' : 'text-zinc-400'}`}>+{dayItems.length - 3}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <aside className={`min-w-0 self-start ${compact ? 'xl:col-span-4' : 'lg:col-span-4'}`}>
        <div className="flex max-h-[calc(100vh-160px)] flex-col overflow-hidden rounded-2xl border border-white/[0.08] obs-card ">
          <header className="border-b border-white/[0.06] bg-gradient-to-br from-emerald-500/[0.10] via-[#121216] to-[#D4AF37]/[0.06] p-4 sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-300">Painel da agenda</p>
            <h3 className="mt-1 text-base font-bold text-zinc-50 first-letter:uppercase sm:text-lg">{dataPorExtenso(effectiveSelectedDate)}</h3>
            <p className="mt-1 text-xs font-medium text-zinc-400 sm:text-sm">
              {loading ? 'Carregando compromissos...' : `${allEventsSelectedDate.filter((item) => item.origem === 'crm').length} trabalhos · ${allEventsSelectedDate.filter((item) => item.origem === 'google').length} pessoais`}
            </p>
            <span className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
              loading ? 'bg-white/[0.06] text-zinc-400' : availability === 'livre' ? 'bg-emerald-500/15 text-emerald-300' :
                availability === 'ocupado' ? 'bg-amber-500/15 text-amber-300' : 'bg-rose-500/15 text-rose-300'
            }`}>
              <i className={`h-2 w-2 rounded-full ${
                loading ? 'bg-zinc-500' : availability === 'livre' ? 'bg-emerald-500' :
                  availability === 'ocupado' ? 'bg-amber-500' : 'bg-rose-600'
              }`} />
              {loading ? 'Atualizando agenda' : availability === 'livre' ? 'Livre para novos jobs' :
                availability === 'ocupado' ? 'Parcialmente ocupado' : 'Dia lotado'}
            </span>
            <button
              type="button"
              onClick={() => onCreate(effectiveSelectedDate)}
              className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" /> Novo neste dia
            </button>
          </header>

          <div className="grid grid-cols-2 gap-1 border-b border-white/[0.06] bg-elevated p-2">
            <button type="button" aria-pressed={painelModo === 'dia'} onClick={() => setPainelModo('dia')} className={`min-h-11 rounded-lg px-2 text-xs font-semibold transition ${painelModo === 'dia' ? 'obs-card text-emerald-300 ' : 'text-zinc-400 hover:bg-elevated/70'}`}>
              Dia selecionado
            </button>
            <button type="button" aria-pressed={painelModo === 'proximos'} onClick={() => setPainelModo('proximos')} className={`min-h-11 rounded-lg px-2 text-xs font-semibold transition ${painelModo === 'proximos' ? 'obs-card text-emerald-300 ' : 'text-zinc-400 hover:bg-elevated/70'}`}>
              Ver próximos
            </button>
          </div>

          <div className="min-h-0 overflow-y-auto p-3 sm:p-4 lg:max-h-[calc(100vh-390px)]">
            {loading ? (
              <div role="status" aria-label="Carregando eventos da agenda" className="space-y-2.5">
                {[0, 1, 2].map((skeleton) => <div key={skeleton} className="h-20 animate-pulse rounded-xl bg-white/[0.06]" />)}
              </div>
            ) : panelItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-500/25 bg-emerald-500/10 p-4 text-center sm:p-5">
                <CalendarDays className="mx-auto h-6 w-6 text-emerald-300" />
                <p className="mt-2 text-sm font-bold text-zinc-100">
                  {painelModo === 'proximos' ? 'Nenhum próximo agendamento.' : noEventsForDate ? 'Dia livre para novos trabalhos' : 'Nenhum evento corresponde aos filtros atuais.'}
                </p>
                {painelModo === 'dia' && noEventsForDate && (
                  <>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">Aproveite a disponibilidade para reservar um novo job.</p>
                    <button type="button" onClick={() => onCreate(effectiveSelectedDate)} className="mt-4 min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500">
                      + Agendar para este dia
                    </button>
                  </>
                )}
              </div>
            ) : (
              <ol className="space-y-2.5">
                {panelItems.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onEventClick(item)}
                      className={`agenda-event-enter w-full rounded-xl border border-white/[0.08] border-l-4 obs-card p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md ${item.status === 'pre_reserva' ? 'border-dashed' : ''}`}
                      style={{ borderLeftColor: corEventoAgenda(item) }}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-zinc-50">{item.titulo}</span>
                          <span className="mt-1 block text-xs font-semibold tabular-nums text-emerald-300">
                            {painelModo === 'proximos' ? `${dataFormatada(item.dataChave)} · ` : ''}
                            {item.horario || 'Dia inteiro'}
                          </span>
                        </span>
                        <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                      </span>
                      <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                        <span className="rounded-full bg-white/[0.06] px-2 py-1">{item.origem === 'google' ? 'Pessoal / Google' : item.categoria}</span>
                        {item.status && <span className={`rounded-full px-2 py-1 ${statusBadgeAgenda(item.status)}`}>{statusTextoAgenda(item.status)}</span>}
                        {item.local && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{item.local}</span></span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </aside>
    </div>
  );

  if (!compact) return workspace;

  return (
    <section className="rounded-2xl border border-white/[0.08] obs-card p-3 sm:p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-300"><CalendarDays className="h-5 w-5" /></span>
          <div>
            <h2 className="text-lg font-bold text-zinc-50">Agenda</h2>
            <p className="mt-0.5 text-xs text-zinc-400">Trabalhos, compromissos pessoais e disponibilidade em tempo real.</p>
          </div>
        </div>
        <button type="button" onClick={onOpenAgenda} className="inline-flex min-h-11 items-center gap-1 self-start rounded-xl px-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/10 sm:self-auto">
          Abrir aba Agenda <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
      {workspace}
    </section>
  );
}
