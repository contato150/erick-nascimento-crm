'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Plus } from 'lucide-react';
import { EASE_OUT_EXPO, SPRING_INDICADOR, SlidingTabIndicator } from '@/components/ui/MotionPrimitives';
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
  criadoEm?: string;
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
      criadoEm: agendamento.created_at,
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
  if (value === 'pre_reserva') return 'border border-dashed border-[#D4AF37]/70 bg-[#D4AF37]/10 text-gold-text';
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

/* -------------------------------------------------------------------------- */
/* Ocupação do dia (usada pelos indicadores do calendário)                     */
/* -------------------------------------------------------------------------- */

const JORNADA_MS = 8 * 60 * 60_000;

/** Estado + fração ocupada da jornada de 8h (0..1) para um dia. */
export function ocupacaoDia(items: AgendaWorkspaceEvent[], dia: string): { estado: DisponibilidadeAgenda; fracao: number } {
  const estado = calcularDisponibilidadeDia(items, dia);
  if (estado === 'livre') return { estado, fracao: 0 };
  if (estado === 'lotado') return { estado, fracao: 1 };
  const data = parseLocalDate(dia);
  if (!data) return { estado, fracao: 0 };
  const inicioDia = data.getTime();
  const fimDia = inicioDia + 24 * 60 * 60_000;
  const intervalos = items
    .map((item) => {
      const intervalo = intervaloItem(item);
      const margem = Math.max(0, item.bufferMinutos) * 60_000;
      return { inicio: Math.max(inicioDia, intervalo.inicio - margem), fim: Math.min(fimDia, intervalo.fim + margem) };
    })
    .filter((intervalo) => intervalo.fim > intervalo.inicio)
    .sort((a, b) => a.inicio - b.inicio);
  let ocupado = 0;
  let fim = Number.NEGATIVE_INFINITY;
  for (const intervalo of intervalos) {
    if (intervalo.inicio > fim) ocupado += intervalo.fim - intervalo.inicio;
    else ocupado += Math.max(0, intervalo.fim - fim);
    fim = Math.max(fim, intervalo.fim);
  }
  return { estado, fracao: Math.min(1, Math.max(0.12, ocupado / JORNADA_MS)) };
}

function somarDias(chave: string, dias: number) {
  const data = dataDaChave(chave);
  if (!data) return chave;
  data.setDate(data.getDate() + dias);
  return dataLocalKey(data);
}

function inicioDaSemana(chave: string) {
  const data = dataDaChave(chave);
  if (!data) return chave;
  data.setDate(data.getDate() - data.getDay());
  return dataLocalKey(data);
}

function minutosDoHorario(hora: string) {
  if (!/^\d{2}:\d{2}$/.test(hora)) return null;
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

function horarioDosMinutos(minutos: number) {
  const limitado = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutos)));
  return `${String(Math.floor(limitado / 60)).padStart(2, '0')}:${String(limitado % 60).padStart(2, '0')}`;
}

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

const HORA_INICIO_GRADE = 7;
const HORA_FIM_GRADE = 24;
const ALTURA_HORA = 44;
const DIAS_SEMANA_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

type ModoAgenda = 'mes' | 'semana' | 'dia';

const assinarMinuto = (aviso: () => void) => {
  const timer = window.setInterval(aviso, 30_000);
  return () => window.clearInterval(timer);
};
const minutoAtual = () => {
  const agora = new Date();
  return agora.getHours() * 60 + agora.getMinutes();
};
const minutoServidor = () => -1;

const assinarPonteiro = (aviso: () => void) => {
  const consulta = window.matchMedia('(pointer: coarse)');
  consulta.addEventListener('change', aviso);
  return () => consulta.removeEventListener('change', aviso);
};
const ponteiroGrosso = () => window.matchMedia('(pointer: coarse)').matches;
const ponteiroServidor = () => false;

function corStatusPonto(item: AgendaWorkspaceEvent) {
  if (item.origem === 'google') return 'bg-zinc-300';
  return item.status === 'pre_reserva'
    ? 'bg-[#D4AF37] shadow-[0_0_6px_rgba(212,175,55,0.9)]'
    : 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]';
}

function podeArrastar(item: AgendaWorkspaceEvent) {
  return item.origem === 'crm' && Boolean(item.agendamentoId) && !item.allDay && Boolean(item.horarioInicio && item.horarioFim);
}

/** Distribui eventos sobrepostos em colunas (lanes) dentro do dia. */
function distribuirEmColunas(eventos: AgendaWorkspaceEvent[]) {
  const comHorario = eventos
    .map((item) => {
      const inicio = minutosDoHorario(item.horarioInicio) ?? HORA_INICIO_GRADE * 60;
      const fimBruto = minutosDoHorario(item.horarioFim) ?? inicio + 60;
      return { item, inicio, fim: fimBruto > inicio ? fimBruto : inicio + 60 };
    })
    .sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const colunas: number[] = [];
  const posicionados = comHorario.map((evento) => {
    let coluna = colunas.findIndex((fim) => fim <= evento.inicio);
    if (coluna === -1) {
      coluna = colunas.length;
      colunas.push(evento.fim);
    } else {
      colunas[coluna] = evento.fim;
    }
    return { ...evento, coluna };
  });
  return { posicionados, total: Math.max(1, colunas.length) };
}

const variantesPeriodo = {
  entrar: (direcao: number) => ({ opacity: 0, x: direcao * 28 }),
  centro: { opacity: 1, x: 0 },
  sair: (direcao: number) => ({ opacity: 0, x: direcao * -28 }),
};

export default function AgendaWorkspace({
  items,
  allItems = items,
  selectedDate,
  visibleMonth,
  today,
  loading = false,
  onSelectDate,
  onNavigateDate,
  onMoveMonth,
  onToday,
  onCreate,
  onEventClick,
  onReschedule,
}: {
  items: AgendaWorkspaceEvent[];
  allItems?: AgendaWorkspaceEvent[];
  selectedDate: string;
  visibleMonth: string;
  today: string;
  loading?: boolean;
  onSelectDate: (date: string) => void;
  /** Seleciona uma data sem abrir a janela do dia (setas, semana, dia). */
  onNavigateDate: (date: string) => void;
  onMoveMonth: (delta: number) => void;
  onToday: () => void;
  onCreate: (date: string, horaInicio?: string) => void;
  onEventClick: (event: AgendaWorkspaceEvent) => void;
  /** Reagenda um agendamento do CRM (arrastar e soltar). */
  onReschedule?: (event: AgendaWorkspaceEvent, data: string, horaInicio: string, horaFim: string) => void;
}) {
  const reduzirMovimento = useReducedMotion();
  const toque = useSyncExternalStore(assinarPonteiro, ponteiroGrosso, ponteiroServidor);
  const agoraMinutos = useSyncExternalStore(assinarMinuto, minutoAtual, minutoServidor);
  const [painelModo, setPainelModo] = useState<'dia' | 'proximos'>('dia');
  const [modo, setModoState] = useState<ModoAgenda>('mes');
  const [arrastando, setArrastando] = useState<AgendaWorkspaceEvent | null>(null);
  const [alvoArraste, setAlvoArraste] = useState<string | null>(null);
  const gradeRef = useRef<HTMLDivElement>(null);
  const focarAposNavegar = useRef(false);

  const setModo = useCallback((novo: ModoAgenda) => {
    setModoState(novo);
    try { window.localStorage.setItem('crm_agenda_modo', novo); } catch { /* armazenamento indisponível */ }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const salvo = window.localStorage.getItem('crm_agenda_modo');
        if (salvo === 'mes' || salvo === 'semana' || salvo === 'dia') setModoState(salvo);
      } catch { /* armazenamento indisponível */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const agrupar = (lista: AgendaWorkspaceEvent[]) => {
    const grouped = new Map<string, AgendaWorkspaceEvent[]>();
    for (const item of lista) {
      for (const dateKey of item.dataChaves) {
        const dayItems = grouped.get(dateKey) || [];
        dayItems.push(item);
        grouped.set(dateKey, dayItems);
      }
    }
    for (const dayItems of grouped.values()) dayItems.sort(compararItensDoDia);
    return grouped;
  };
  const eventosPorDia = useMemo(() => agrupar(items), [items]);
  const todosEventosPorDia = useMemo(() => agrupar(allItems), [allItems]);

  const effectiveToday = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : '';
  const effectiveSelectedDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) ? selectedDate : effectiveToday;
  const effectiveVisibleMonth = /^\d{4}-\d{2}$/.test(visibleMonth) ? visibleMonth : effectiveSelectedDate.slice(0, 7);
  const [year, month] = (effectiveVisibleMonth || '1970-01').split('-').map(Number);

  // Células do mês, com os dias dos meses vizinhos em cinza.
  const celulasMes = useMemo(() => {
    if (!effectiveVisibleMonth) return [];
    const primeiro = `${effectiveVisibleMonth}-01`;
    const inicio = inicioDaSemana(primeiro);
    const diasNoMes = new Date(year, month, 0, 12).getDate();
    const deslocamento = new Date(year, month - 1, 1, 12).getDay();
    const total = Math.ceil((deslocamento + diasNoMes) / 7) * 7;
    return Array.from({ length: total }, (_, indice) => {
      const chave = somarDias(inicio, indice);
      return { chave, dia: Number(chave.slice(8, 10)), foraDoMes: chave.slice(0, 7) !== effectiveVisibleMonth };
    });
  }, [effectiveVisibleMonth, year, month]);

  const inicioSemana = effectiveSelectedDate ? inicioDaSemana(effectiveSelectedDate) : '';
  const diasSemana = useMemo(
    () => (inicioSemana ? Array.from({ length: 7 }, (_, indice) => somarDias(inicioSemana, indice)) : []),
    [inicioSemana],
  );

  // Ocupação calculada uma vez por dia visível, olhando só os eventos do dia e dos vizinhos.
  const mapaOcupacao = useMemo(() => {
    const mapa = new Map<string, { estado: DisponibilidadeAgenda; fracao: number }>();
    const dias = new Set<string>([...celulasMes.map((celula) => celula.chave), ...diasSemana]);
    if (effectiveSelectedDate) dias.add(effectiveSelectedDate);
    for (const dia of dias) {
      const vizinhos = new Set<AgendaWorkspaceEvent>([
        ...(todosEventosPorDia.get(somarDias(dia, -1)) || []),
        ...(todosEventosPorDia.get(dia) || []),
        ...(todosEventosPorDia.get(somarDias(dia, 1)) || []),
      ]);
      mapa.set(dia, ocupacaoDia([...vizinhos], dia));
    }
    return mapa;
  }, [celulasMes, diasSemana, effectiveSelectedDate, todosEventosPorDia]);
  const ocupacao = (dia: string) => mapaOcupacao.get(dia) || { estado: 'livre' as DisponibilidadeAgenda, fracao: 0 };

  const chavePeriodo = modo === 'mes' ? effectiveVisibleMonth : modo === 'semana' ? inicioSemana : effectiveSelectedDate;
  const [periodoAnterior, setPeriodoAnterior] = useState(chavePeriodo);
  const [direcao, setDirecao] = useState(1);
  if (chavePeriodo !== periodoAnterior) {
    setDirecao(chavePeriodo > periodoAnterior ? 1 : -1);
    setPeriodoAnterior(chavePeriodo);
  }

  const tituloPeriodo = useMemo(() => {
    if (modo === 'mes') return effectiveVisibleMonth ? mesPorExtenso(effectiveVisibleMonth) : 'Carregando mês...';
    if (modo === 'semana' && diasSemana.length) {
      const primeiro = dataDaChave(diasSemana[0]);
      const ultimo = dataDaChave(diasSemana[6]);
      if (!primeiro || !ultimo) return '';
      const mesCurto = (data: Date) => data.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
      return primeiro.getMonth() === ultimo.getMonth()
        ? `${primeiro.getDate()} a ${ultimo.getDate()} de ${mesCurto(ultimo)} ${ultimo.getFullYear()}`
        : `${primeiro.getDate()} ${mesCurto(primeiro)} a ${ultimo.getDate()} ${mesCurto(ultimo)} ${ultimo.getFullYear()}`;
    }
    return effectiveSelectedDate ? dataPorExtenso(effectiveSelectedDate) : '';
  }, [modo, effectiveVisibleMonth, diasSemana, effectiveSelectedDate]);

  const navegar = useCallback((delta: number) => {
    if (modo === 'mes') { onMoveMonth(delta); return; }
    if (!effectiveSelectedDate) return;
    onNavigateDate(somarDias(effectiveSelectedDate, modo === 'semana' ? delta * 7 : delta));
  }, [modo, onMoveMonth, onNavigateDate, effectiveSelectedDate]);

  // Atalhos globais: T (hoje), N (novo), M/S/D (mês, semana, dia).
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.metaKey || evento.ctrlKey || evento.altKey) return;
      const alvo = evento.target as HTMLElement | null;
      if (alvo && (alvo.closest('input, textarea, select, [contenteditable="true"]'))) return;
      if (document.querySelector('[role="dialog"], [data-obsidian-sheet]')) return;
      const tecla = evento.key.toLowerCase();
      if (tecla === 't') { evento.preventDefault(); onToday(); }
      else if (tecla === 'n') { evento.preventDefault(); onCreate(effectiveSelectedDate || effectiveToday); }
      else if (tecla === 'm') setModo('mes');
      else if (tecla === 's') setModo('semana');
      else if (tecla === 'd') setModo('dia');
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [onToday, onCreate, effectiveSelectedDate, effectiveToday, setModo]);

  // Depois de andar com as setas, mantém o foco no dia novo.
  useEffect(() => {
    if (!focarAposNavegar.current) return;
    focarAposNavegar.current = false;
    const celula = gradeRef.current?.querySelector<HTMLElement>(`[data-dia="${effectiveSelectedDate}"]`);
    celula?.focus({ preventScroll: true });
  }, [effectiveSelectedDate, chavePeriodo]);

  const aoTeclarNaGrade = (evento: ReactKeyboardEvent<HTMLDivElement>) => {
    const passos: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (evento.key in passos && effectiveSelectedDate) {
      evento.preventDefault();
      focarAposNavegar.current = true;
      onNavigateDate(somarDias(effectiveSelectedDate, passos[evento.key]));
    } else if (evento.key === 'PageUp' || evento.key === 'PageDown') {
      evento.preventDefault();
      navegar(evento.key === 'PageUp' ? -1 : 1);
    }
  };

  const soltarEm = (data: string, horaInicio?: string) => {
    const item = arrastando;
    setArrastando(null);
    setAlvoArraste(null);
    if (!item || !onReschedule || !podeArrastar(item)) return;
    const inicioAtual = minutosDoHorario(item.horarioInicio) ?? 0;
    const fimAtual = minutosDoHorario(item.horarioFim) ?? inicioAtual + 60;
    const duracao = Math.max(15, fimAtual - inicioAtual);
    const novoInicio = horaInicio ? (minutosDoHorario(horaInicio) ?? inicioAtual) : inicioAtual;
    const novoFim = Math.min(23 * 60 + 59, novoInicio + duracao);
    const inicioTexto = horarioDosMinutos(novoInicio);
    if (data === item.dataChave && inicioTexto === item.horarioInicio) return;
    onReschedule(item, data, inicioTexto, horarioDosMinutos(novoFim));
  };

  const propsArrastavel = (item: AgendaWorkspaceEvent) => (onReschedule && podeArrastar(item) && !toque
    ? {
      draggable: true,
      onDragStart: (evento: DragEvent<HTMLElement>) => {
        evento.dataTransfer.effectAllowed = 'move';
        evento.dataTransfer.setData('text/plain', item.id);
        setArrastando(item);
      },
      onDragEnd: () => { setArrastando(null); setAlvoArraste(null); },
    }
    : {});

  const eventsSelectedDate = eventosPorDia.get(effectiveSelectedDate) || [];
  const allEventsSelectedDate = todosEventosPorDia.get(effectiveSelectedDate) || [];
  const availability = effectiveSelectedDate ? ocupacao(effectiveSelectedDate).estado : 'livre';
  const upcoming = useMemo(
    () => effectiveToday ? items.filter((item) => item.dataChaves.some((dateKey) => dateKey >= effectiveToday)) : [],
    [items, effectiveToday],
  );
  const panelItems = painelModo === 'dia' ? eventsSelectedDate : upcoming;
  const noEventsForDate = allEventsSelectedDate.length === 0;
  const totalTrabalhos = allEventsSelectedDate.filter((item) => item.origem === 'crm').length;
  const totalPessoais = allEventsSelectedDate.filter((item) => item.origem === 'google').length;

  /* ------------------------------ visão Mês ------------------------------ */
  const visaoMes = (
    <>
      <div className="mb-2 grid grid-cols-7 gap-1 text-center sm:gap-1.5">
        {DIAS_SEMANA.map((dia) => <span key={dia} className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 sm:text-[11px]">{dia}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {celulasMes.map(({ chave: dateKey, dia, foraDoMes }) => {
          const dayItems = eventosPorDia.get(dateKey) || [];
          const totalDayItems = todosEventosPorDia.get(dateKey) || [];
          const selected = effectiveSelectedDate === dateKey;
          const ehHoje = dateKey === effectiveToday;
          const passado = Boolean(effectiveToday) && dateKey < effectiveToday;
          const { estado, fracao } = ocupacao(dateKey);
          const alvo = alvoArraste === dateKey && arrastando;
          const dateLabel = dataDaChave(dateKey)?.toLocaleDateString('pt-BR', { month: 'long' }) || '';
          return (
            <div
              key={dateKey}
              data-dia={dateKey}
              role="gridcell"
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
              onClick={() => (foraDoMes ? onNavigateDate(dateKey) : onSelectDate(dateKey))}
              onDoubleClick={() => onCreate(dateKey)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectDate(dateKey);
                }
              }}
              onDragOver={(event) => {
                if (!arrastando) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (alvoArraste !== dateKey) setAlvoArraste(dateKey);
              }}
              onDragLeave={() => { if (alvoArraste === dateKey) setAlvoArraste(null); }}
              onDrop={(event) => { event.preventDefault(); soltarEm(dateKey); }}
              aria-label={`${dia} de ${dateLabel}, ${plural(totalDayItems.length, 'evento', 'eventos')}, ${estado === 'livre' ? 'livre' : estado === 'ocupado' ? 'parcialmente ocupado' : 'lotado'}`}
              className={`group relative flex min-h-14 min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl p-1 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-emerald-500/70 sm:min-h-20 lg:min-h-[104px] lg:items-stretch lg:p-2 ${
                foraDoMes ? 'bg-transparent text-zinc-600 hover:bg-white/[0.03]' : totalDayItems.length ? 'bg-white/[0.045] text-zinc-100 hover:bg-white/[0.07]' : 'bg-white/[0.02] text-zinc-400 hover:bg-white/[0.05]'
              } ${alvo ? 'ring-2 ring-[#D4AF37]/70 bg-[#D4AF37]/10' : ''}`}
            >
              {selected && (
                <motion.span
                  layoutId="agenda-dia-selecionado"
                  transition={reduzirMovimento ? { duration: 0 } : SPRING_INDICADOR}
                  className="pointer-events-none absolute inset-0 rounded-xl bg-emerald-500/[0.14] ring-1 ring-emerald-400/60 shadow-[0_0_24px_-8px_rgba(16,185,129,0.7)]"
                  aria-hidden="true"
                />
              )}
              <span className={`relative z-10 flex w-full items-center justify-center gap-1 lg:justify-between ${passado && !selected ? 'opacity-50' : ''}`}>
                <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-bold leading-none tabular-nums sm:text-[13px] ${
                  ehHoje ? 'bg-emerald-400 text-zinc-950 shadow-[0_0_14px_rgba(16,185,129,0.6)]' : ''
                }`}>
                  {dia}
                </span>
                {estado === 'lotado' && !foraDoMes && (
                  <span className="hidden rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300 lg:inline">Lotado</span>
                )}
              </span>
              {!foraDoMes && (
                <>
                  <span className={`relative z-10 flex h-2 items-center justify-center gap-0.5 sm:hidden ${passado && !selected ? 'opacity-50' : ''}`} aria-hidden="true">
                    {dayItems.slice(0, 3).map((item) => <i key={item.id} className={`h-1.5 w-1.5 rounded-full ${corStatusPonto(item)}`} />)}
                    {dayItems.length > 3 && <span className="text-[8px] font-bold text-zinc-400">+{dayItems.length - 3}</span>}
                  </span>
                  <span className={`relative z-10 hidden w-full min-w-0 flex-1 flex-col items-stretch gap-1 overflow-hidden sm:flex ${passado && !selected ? 'opacity-55' : ''}`}>
                    {dayItems.slice(0, 3).map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        {...propsArrastavel(item)}
                        onClick={(event) => { event.stopPropagation(); onEventClick(item); }}
                        aria-label={`Detalhes: ${item.horario} ${item.titulo}`}
                        className={`block max-w-full truncate rounded-md px-1.5 py-0.5 text-left text-[9px] font-semibold leading-4 transition-[transform,opacity] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-400 sm:text-[10px] ${
                          item.status === 'pre_reserva' ? 'border border-dashed border-[#D4AF37]/70' : ''
                        } ${arrastando?.id === item.id ? 'opacity-40' : ''} ${podeArrastar(item) && onReschedule && !toque ? 'cursor-grab active:cursor-grabbing' : ''}`}
                        style={{ backgroundColor: `${corEventoAgenda(item)}22`, color: corEventoAgenda(item), boxShadow: `inset 2px 0 0 ${corEventoAgenda(item)}` }}
                        title={`${item.horario} ${item.titulo}${podeArrastar(item) ? ' (arraste para reagendar)' : ''}`}
                      >
                        <span className="mr-1 tabular-nums opacity-90">{item.horarioInicio || 'Dia todo'}</span>
                        {item.titulo}
                      </button>
                    ))}
                    {dayItems.length > 3 && <span className="pl-1 text-left text-[9px] font-bold text-zinc-400">+{dayItems.length - 3} mais</span>}
                  </span>
                  {estado !== 'livre' && (
                    <span className="pointer-events-none absolute inset-x-2 bottom-1 z-10 h-[3px] overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
                      <motion.span
                        className={`block h-full rounded-full ${estado === 'lotado' ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]' : 'bg-[#D4AF37] shadow-[0_0_8px_rgba(212,175,55,0.7)]'}`}
                        initial={{ width: 0 }}
                        animate={{ width: `${fracao * 100}%` }}
                        transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
                      />
                    </span>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </>
  );

  /* -------------------------- visão Semana / Dia ------------------------- */
  const horas = Array.from({ length: HORA_FIM_GRADE - HORA_INICIO_GRADE }, (_, indice) => HORA_INICIO_GRADE + indice);
  const alturaGrade = horas.length * ALTURA_HORA;

  const colunaDoDia = (dia: string, largo: boolean) => {
    const eventosDia = (eventosPorDia.get(dia) || []).filter((item) => !item.allDay && item.horarioInicio);
    const { posicionados, total } = distribuirEmColunas(eventosDia);
    const ehHoje = dia === effectiveToday;
    const linhaAgora = ehHoje && agoraMinutos >= HORA_INICIO_GRADE * 60 ? ((agoraMinutos - HORA_INICIO_GRADE * 60) / 60) * ALTURA_HORA : null;

    // Janelas livres de 1h+ entre 08:00 e 22:00 (só na visão Dia)
    const livres: Array<{ inicio: number; fim: number }> = [];
    if (largo) {
      const ocupados = posicionados.map((evento) => ({ inicio: evento.inicio, fim: evento.fim })).sort((a, b) => a.inicio - b.inicio);
      let cursor = 8 * 60;
      for (const faixa of ocupados) {
        if (faixa.inicio - cursor >= 60) livres.push({ inicio: cursor, fim: faixa.inicio });
        cursor = Math.max(cursor, faixa.fim);
      }
      if (22 * 60 - cursor >= 60) livres.push({ inicio: cursor, fim: 22 * 60 });
    }

    return (
      <div
        key={dia}
        data-dia={dia}
        className={`relative border-l border-white/[0.05] ${alvoArraste === dia && arrastando ? 'bg-[#D4AF37]/[0.06]' : ehHoje ? 'bg-emerald-500/[0.03]' : ''}`}
        style={{ height: alturaGrade }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const minutos = HORA_INICIO_GRADE * 60 + Math.floor(((event.clientY - rect.top) / ALTURA_HORA) * 2) * 30;
          onCreate(dia, horarioDosMinutos(minutos));
        }}
        onDragOver={(event) => {
          if (!arrastando) return;
          event.preventDefault();
          if (alvoArraste !== dia) setAlvoArraste(dia);
        }}
        onDrop={(event) => {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          const minutos = HORA_INICIO_GRADE * 60 + Math.round(((event.clientY - rect.top) / ALTURA_HORA) * 4) * 15;
          soltarEm(dia, horarioDosMinutos(minutos));
        }}
      >
        {horas.map((hora) => (
          <span key={hora} className="pointer-events-none absolute inset-x-0 border-t border-white/[0.05]" style={{ top: (hora - HORA_INICIO_GRADE) * ALTURA_HORA }} />
        ))}
        {livres.map((faixa) => (
          <span
            key={`livre-${faixa.inicio}`}
            className="pointer-events-none absolute inset-x-2 flex items-start rounded-lg border border-dashed border-emerald-500/25 bg-emerald-500/[0.04] px-2 py-1 text-[10px] font-semibold text-emerald-300/80"
            style={{ top: ((faixa.inicio - HORA_INICIO_GRADE * 60) / 60) * ALTURA_HORA + 2, height: ((faixa.fim - faixa.inicio) / 60) * ALTURA_HORA - 4 }}
          >
            Livre {horarioDosMinutos(faixa.inicio)}–{horarioDosMinutos(faixa.fim)}
          </span>
        ))}
        {posicionados.map(({ item, inicio, fim, coluna }, indice) => {
          const topo = Math.max(0, ((inicio - HORA_INICIO_GRADE * 60) / 60) * ALTURA_HORA);
          const altura = Math.max(22, ((fim - Math.max(inicio, HORA_INICIO_GRADE * 60)) / 60) * ALTURA_HORA - 2);
          const cor = corEventoAgenda(item);
          return (
            <button
              type="button"
              key={item.id}
              {...propsArrastavel(item)}
              onClick={(event) => { event.stopPropagation(); onEventClick(item); }}
              className={`agenda-event-enter absolute flex flex-col items-stretch justify-start overflow-hidden rounded-lg px-2 py-1 text-left text-[10px] leading-tight transition-[filter,opacity] hover:brightness-125 ${arrastando?.id === item.id ? 'opacity-40' : ''} focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                item.status === 'pre_reserva' ? 'border border-dashed border-[#D4AF37]/70' : ''
              } ${podeArrastar(item) && onReschedule && !toque ? 'cursor-grab active:cursor-grabbing' : ''}`}
              style={{
                top: topo,
                height: altura,
                left: `calc(${(coluna / total) * 100}% + 3px)`,
                width: `calc(${100 / total}% - 6px)`,
                backgroundColor: `${cor}24`,
                color: cor,
                boxShadow: `inset 3px 0 0 ${cor}`,
                animationDelay: `${indice * 30}ms`,
              }}
              title={`${item.horario} ${item.titulo}`}
            >
              <span className="block truncate font-bold text-zinc-50">{item.titulo}</span>
              <span className="block tabular-nums opacity-90">{item.horario}</span>
              {largo && item.local && altura > 50 && <span className="mt-0.5 flex items-center gap-1 truncate text-zinc-400"><MapPin className="h-3 w-3 shrink-0" />{item.local}</span>}
            </button>
          );
        })}
        {linhaAgora !== null && linhaAgora <= alturaGrade && (
          <span className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: linhaAgora }} aria-hidden="true">
            <i className="-ml-1 h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
            <span className="h-px flex-1 bg-rose-500/80" />
          </span>
        )}
      </div>
    );
  };

  const visaoLinhaDoTempo = (dias: string[], largo: boolean) => {
    const diaInteiro = dias.map((dia) => (eventosPorDia.get(dia) || []).filter((item) => item.allDay || !item.horarioInicio));
    const temDiaInteiro = diaInteiro.some((lista) => lista.length > 0);
    return (
      <div className="min-w-0">
        <div className="grid" style={{ gridTemplateColumns: `3rem repeat(${dias.length}, minmax(0, 1fr))` }}>
          <span />
          {dias.map((dia) => {
            const data = dataDaChave(dia);
            const ehHoje = dia === effectiveToday;
            const selecionado = dia === effectiveSelectedDate;
            return (
              <button
                key={dia}
                type="button"
                onClick={() => (largo ? onSelectDate(dia) : onNavigateDate(dia))}
                onDoubleClick={() => { onNavigateDate(dia); setModo('dia'); }}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold uppercase tracking-wide transition-colors ${selecionado && !largo ? 'bg-emerald-500/10 text-emerald-200' : 'text-zinc-500 hover:bg-white/[0.04]'}`}
              >
                <span>{largo ? DIAS_SEMANA_LONGOS[data?.getDay() ?? 0] : DIAS_SEMANA[data?.getDay() ?? 0]}</span>
                <span className={`flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-bold tabular-nums normal-case ${ehHoje ? 'bg-emerald-400 text-zinc-950 shadow-[0_0_14px_rgba(16,185,129,0.6)]' : 'text-zinc-100'}`}>
                  {data?.getDate()}
                </span>
              </button>
            );
          })}
        </div>
        {temDiaInteiro && (
          <div className="mt-1 grid border-y border-white/[0.06] py-1" style={{ gridTemplateColumns: `3rem repeat(${dias.length}, minmax(0, 1fr))` }}>
            <span className="self-center pr-2 text-right text-[9px] font-semibold uppercase text-zinc-500">Dia todo</span>
            {diaInteiro.map((lista, indice) => (
              <div key={dias[indice]} className="flex min-w-0 flex-col gap-1 px-0.5">
                {lista.map((item) => (
                  <button key={item.id} type="button" onClick={() => onEventClick(item)} className="truncate rounded-md px-1.5 py-0.5 text-left text-[10px] font-semibold" style={{ backgroundColor: `${corEventoAgenda(item)}22`, color: corEventoAgenda(item) }}>
                    {item.titulo}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="scrollbar-subtle mt-1 max-h-[560px] overflow-y-auto" ref={(elemento) => {
          if (elemento && !elemento.dataset.rolado) {
            elemento.dataset.rolado = '1';
            elemento.scrollTop = ALTURA_HORA * (8 - HORA_INICIO_GRADE) - 12;
          }
        }}>
          <div className="grid" style={{ gridTemplateColumns: `3rem repeat(${dias.length}, minmax(0, 1fr))` }}>
            <div className="relative" style={{ height: alturaGrade }}>
              {horas.map((hora) => (
                <span key={hora} className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-zinc-500" style={{ top: (hora - HORA_INICIO_GRADE) * ALTURA_HORA }}>
                  {hora === HORA_INICIO_GRADE ? '' : `${String(hora).padStart(2, '0')}:00`}
                </span>
              ))}
            </div>
            {dias.map((dia) => colunaDoDia(dia, largo))}
          </div>
        </div>
      </div>
    );
  };

  const corpo = modo === 'mes' ? visaoMes : modo === 'semana' ? visaoLinhaDoTempo(diasSemana, false) : visaoLinhaDoTempo(effectiveSelectedDate ? [effectiveSelectedDate] : [], true);

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
      <section className="min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] obs-card lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-gradient-to-r from-emerald-500/[0.08] via-transparent to-[#D4AF37]/[0.06] px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <button type="button" onClick={() => navegar(-1)} aria-label="Anterior" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/[0.06] active:scale-95">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="relative min-w-0 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false} custom={direcao}>
                <motion.span
                  key={tituloPeriodo}
                  custom={direcao}
                  variants={variantesPeriodo}
                  initial="entrar"
                  animate="centro"
                  exit="sair"
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="block truncate px-1 text-sm font-bold text-zinc-50 sm:text-base"
                >
                  {tituloPeriodo || 'Agenda'}
                </motion.span>
              </AnimatePresence>
            </div>
            <button type="button" onClick={() => navegar(1)} aria-label="Próximo" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/[0.06] active:scale-95">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div role="tablist" aria-label="Modo de visualização" className="relative flex rounded-xl border border-white/[0.08] bg-black/30 p-1">
              {([['mes', 'Mês'], ['semana', 'Semana'], ['dia', 'Dia']] as const).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  role="tab"
                  aria-selected={modo === valor}
                  onClick={() => setModo(valor)}
                  className={`relative min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors sm:px-3 ${modo === valor ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'}`}
                >
                  {modo === valor && <SlidingTabIndicator layoutId="agenda-modo" className="rounded-lg bg-emerald-400 shadow-[0_0_16px_-4px_rgba(16,185,129,0.8)]" />}
                  <span className="relative">{rotulo}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={onToday} className="min-h-10 shrink-0 rounded-xl border border-white/[0.08] px-3 text-xs font-bold text-zinc-100 transition hover:bg-white/[0.06] active:scale-95">Hoje</button>
          </div>
        </div>

        <div className="scrollbar-subtle flex items-center gap-3 overflow-x-auto border-b border-white/[0.06] px-3 py-2 text-[10px] font-medium text-zinc-400 sm:gap-4 sm:px-4">
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]" />Confirmado</span>
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#D4AF37] shadow-[0_0_6px_rgba(212,175,55,0.9)]" />Pré-reserva</span>
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-zinc-300" />Pessoal / Google</span>
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-[3px] w-3 rounded-full bg-[#D4AF37]" />Ocupação do dia</span>
          <span className="ml-auto hidden shrink-0 text-zinc-500 lg:inline">Arraste um trabalho para reagendar · Atalhos: ← → T N M S D</span>
        </div>

        <motion.div
          ref={gradeRef}
          role="grid"
          aria-label="Calendário"
          onKeyDown={aoTeclarNaGrade}
          className="relative overflow-hidden p-2 sm:p-4"
          drag={toque && modo !== 'dia' ? 'x' : false}
          dragDirectionLock
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.18}
          dragSnapToOrigin
          onDragEnd={(_evento, info) => {
            if (Math.abs(info.offset.x) > 70 || Math.abs(info.velocity.x) > 500) navegar(info.offset.x < 0 ? 1 : -1);
          }}
          style={{ touchAction: 'pan-y' }}
        >
          <AnimatePresence mode="popLayout" initial={false} custom={direcao}>
            <motion.div
              key={`${modo}-${chavePeriodo}`}
              custom={direcao}
              variants={variantesPeriodo}
              initial="entrar"
              animate="centro"
              exit="sair"
              transition={{ duration: reduzirMovimento ? 0 : 0.28, ease: EASE_OUT_EXPO }}
            >
              {corpo}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </section>

      <aside className="min-w-0 self-start lg:sticky lg:top-4 lg:col-span-4">
        <div className="flex max-h-[calc(100vh-160px)] flex-col overflow-hidden rounded-2xl border border-white/[0.08] obs-card">
          <header className="border-b border-white/[0.06] bg-gradient-to-br from-emerald-500/[0.10] via-[#121216] to-[#D4AF37]/[0.06] p-4 sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-300">Painel da agenda</p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={effectiveSelectedDate}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              >
                <h3 className="mt-1 text-base font-bold text-zinc-50 sm:text-lg">{dataPorExtenso(effectiveSelectedDate)}</h3>
                <p className="mt-1 text-xs font-medium text-zinc-400 sm:text-sm">
                  {loading ? 'Carregando compromissos...' : `${plural(totalTrabalhos, 'trabalho', 'trabalhos')} · ${plural(totalPessoais, 'pessoal', 'pessoais')}`}
                </p>
              </motion.div>
            </AnimatePresence>
            <span className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
              loading ? 'bg-white/[0.06] text-zinc-400' : availability === 'livre' ? 'bg-emerald-500/15 text-emerald-300' :
                availability === 'ocupado' ? 'bg-[#D4AF37]/15 text-gold-text' : 'bg-rose-500/15 text-rose-300'
            }`}>
              <i className={`h-2 w-2 rounded-full ${
                loading ? 'bg-zinc-500' : availability === 'livre' ? 'bg-emerald-400' : availability === 'ocupado' ? 'bg-[#D4AF37]' : 'bg-rose-500'
              }`} />
              {loading ? 'Atualizando agenda' : availability === 'livre' ? 'Livre para novos trabalhos' : availability === 'ocupado' ? 'Parcialmente ocupado' : 'Dia lotado'}
            </span>
            <button
              type="button"
              onClick={() => onCreate(effectiveSelectedDate)}
              className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 shadow-[0_10px_30px_-12px_rgba(16,185,129,0.8)] transition hover:bg-emerald-400 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" /> Novo neste dia
            </button>
          </header>

          <div role="tablist" className="relative grid grid-cols-2 gap-1 border-b border-white/[0.06] bg-black/20 p-1.5">
            {([['dia', 'Dia selecionado'], ['proximos', 'Próximos']] as const).map(([valor, rotulo]) => (
              <button key={valor} type="button" role="tab" aria-selected={painelModo === valor} onClick={() => setPainelModo(valor)} className={`relative min-h-10 rounded-lg px-2 text-xs font-semibold transition-colors ${painelModo === valor ? 'text-emerald-200' : 'text-zinc-400 hover:text-zinc-100'}`}>
                {painelModo === valor && <SlidingTabIndicator layoutId="agenda-painel-aba" className="rounded-lg border border-emerald-500/25 bg-emerald-500/10" />}
                <span className="relative">{rotulo}</span>
              </button>
            ))}
          </div>

          <div className="min-h-0 overflow-y-auto p-3 sm:p-4 lg:max-h-[calc(100vh-390px)]">
            {loading ? (
              <div role="status" aria-label="Carregando eventos da agenda" className="space-y-2.5">
                {[0, 1, 2].map((skeleton) => <div key={skeleton} className="crm-skeleton-block h-20 rounded-xl" />)}
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${painelModo}-${painelModo === 'dia' ? effectiveSelectedDate : 'lista'}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  {panelItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-emerald-500/25 bg-emerald-500/[0.06] p-4 text-center sm:p-5">
                      <CalendarDays className="mx-auto h-6 w-6 text-emerald-300" />
                      <p className="mt-2 text-sm font-bold text-zinc-100">
                        {painelModo === 'proximos' ? 'Nenhum próximo agendamento.' : noEventsForDate ? 'Dia livre para novos trabalhos' : 'Nenhum evento corresponde aos filtros atuais.'}
                      </p>
                      {painelModo === 'dia' && noEventsForDate && (
                        <p className="mt-1 text-xs leading-relaxed text-zinc-400">Toque duas vezes num dia do calendário ou aperte N para agendar.</p>
                      )}
                    </div>
                  ) : (
                    <ol className="space-y-2.5">
                      {panelItems.map((item, indice) => (
                        <motion.li
                          key={item.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.28, delay: Math.min(indice, 8) * 0.04, ease: EASE_OUT_EXPO }}
                        >
                          <button
                            type="button"
                            onClick={() => onEventClick(item)}
                            className={`w-full rounded-xl border border-white/[0.08] border-l-4 bg-white/[0.02] p-3 text-left transition hover:-translate-y-0.5 hover:border-white/15 hover:bg-white/[0.04] ${item.status === 'pre_reserva' ? 'border-dashed' : ''}`}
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
                              <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                            </span>
                            <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                              <span className="rounded-full bg-white/[0.06] px-2 py-1">{item.origem === 'google' ? 'Pessoal / Google' : item.categoria}</span>
                              {item.status && <span className={`rounded-full px-2 py-1 ${statusBadgeAgenda(item.status)}`}>{statusTextoAgenda(item.status)}</span>}
                              {item.local && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{item.local}</span></span>}
                            </span>
                          </button>
                        </motion.li>
                      ))}
                    </ol>
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
