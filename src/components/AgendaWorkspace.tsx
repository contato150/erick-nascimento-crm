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
import { CalendarDays, ChevronLeft, ChevronRight, Clapperboard, Clock3, Lightbulb, MapPin, Plus } from 'lucide-react';
import { EASE_OUT_EXPO, SPRING_INDICADOR, SlidingTabIndicator } from '@/components/ui/MotionPrimitives';
import type { AgendamentoCRM, EventoGoogle, MembroEquipe } from '@/components/AgendaCalendar';
import { parseLocalDate } from '@/lib/crm-format';
import type { DadosCaptacoesAgenda } from '@/lib/conteudo';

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
  /** 'captacao' = dia de gravação do módulo Conteúdo (só no CRM, não vai para o Google). */
  origem: 'crm' | 'google' | 'captacao';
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
  prioridade?: string;
  /** colorId do evento no Google (1 a 11), quando o usuário escolheu uma cor lá. */
  corGoogle?: string;
  calendarCor?: string;
  /** Dados extras quando o item é uma captação do Conteúdo. */
  captacao?: ResumoCaptacaoAgenda;
}

export interface ResumoCaptacaoAgenda {
  id: string;
  perfilNome: string;
  perfilCor: string;
  checklistFeitos: number;
  checklistTotal: number;
  participantes: string[];
  posts: number;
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
  captacoes: DadosCaptacoesAgenda = { captacoes: [], perfis: [] },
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
      prioridade: agendamento.prioridade || 'media',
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
      prioridade: evento.origem === 'crm' ? evento.prioridade : undefined,
      corGoogle: evento.colorId,
      calendarCor: evento.calendarCor,
    };
  });

  return [...crm, ...google, ...captacoesParaAgenda(captacoes)]
    .filter((item) => !eventosOcultosOptimistas.has(item.id))
    .sort((a, b) => a.dataChave.localeCompare(b.dataChave) || compararItensDoDia(a, b));
}

/** Cor própria das captações do Conteúdo (lima: nenhum tipo do CRM usa). */
export const COR_CAPTACAO = '#A3E635';
export const ROTULO_CAPTACAO = 'Captação';

/**
 * Captações do Conteúdo como itens da Agenda. Canceladas não aparecem.
 * Sem horário = dia inteiro (não conta para o "Lotado"); com horário ocupa 1h na grade.
 */
export function captacoesParaAgenda({ captacoes, perfis }: DadosCaptacoesAgenda): AgendaWorkspaceEvent[] {
  const perfisPorId = new Map(perfis.map((perfil) => [perfil.id, perfil]));
  return captacoes
    .filter((captacao) => captacao.status === 'agendada' || captacao.status === 'gravada')
    .map((captacao): AgendaWorkspaceEvent | null => {
      const dia = (captacao.data || '').slice(0, 10);
      if (!parseLocalDate(dia)) return null;
      const hora = /^\d{2}:\d{2}/.test(captacao.hora || '') ? (captacao.hora || '').slice(0, 5) : '';
      const inicio = hora ? new Date(`${dia}T${hora}:00`) : null;
      const temHora = Boolean(inicio && !Number.isNaN(inicio.getTime()));
      const fim = temHora && inicio ? new Date(inicio.getTime() + 60 * 60_000) : null;
      const horarioFim = fim ? horaEvento(fim.toISOString()) : '';
      const perfil = captacao.perfil_id ? perfisPorId.get(captacao.perfil_id) : undefined;
      return {
        id: `captacao-${captacao.id}`,
        titulo: captacao.titulo || 'Captação',
        dataChave: dia,
        dataChaves: [dia],
        horarioInicio: temHora ? hora : '',
        horarioFim: temHora ? horarioFim : '',
        horario: temHora ? hora : 'Dia inteiro',
        categoria: ROTULO_CAPTACAO,
        local: captacao.local || '',
        cliente: '',
        clienteWhatsapp: '',
        descricao: captacao.roteiro || '',
        observacoesTecnicas: '',
        origem: 'captacao',
        status: captacao.status,
        checklist: [],
        equipe: [],
        bufferMinutos: 0,
        startRaw: temHora && inicio ? inicio.toISOString() : dia,
        endRaw: temHora && fim ? fim.toISOString() : dia,
        allDay: !temHora,
        captacao: {
          id: captacao.id,
          perfilNome: perfil?.nome || '',
          perfilCor: perfil?.cor || '',
          checklistFeitos: captacao.checklist.filter((item) => item.feito).length,
          checklistTotal: captacao.checklist.length,
          participantes: captacao.participantes.map((participante) => participante.nome).filter(Boolean),
          posts: captacao.item_ids.length,
        },
      };
    })
    .filter((item): item is AgendaWorkspaceEvent => Boolean(item));
}

/** Captação já gravada: aparece em tom apagado. */
export function captacaoGravadaAgenda(item: AgendaWorkspaceEvent) {
  return item.origem === 'captacao' && item.status === 'gravada';
}

/** Jornada usada para dizer se o dia está lotado (8 horas de compromissos com horário). */
export const JORNADA_MINUTOS = 8 * 60;

export interface ResumoOcupacao {
  estado: DisponibilidadeAgenda;
  /** 0..1 da jornada de 8h */
  fracao: number;
  /** minutos ocupados por compromissos com horário (com margem de deslocamento) */
  minutos: number;
  /** faixas ocupadas do dia, em minutos desde 00:00, já unidas */
  faixas: Array<{ inicio: number; fim: number }>;
  /** quantos compromissos com horário caem no dia */
  compromissos: number;
}

/**
 * Ocupação do dia. Eventos de "dia inteiro" (lembretes, rotinas, aniversários)
 * não bloqueiam horário, então não contam: só compromissos com hora marcada.
 */
export function resumoOcupacaoDia(items: AgendaWorkspaceEvent[], dia: string): ResumoOcupacao {
  const vazio: ResumoOcupacao = { estado: 'livre', fracao: 0, minutos: 0, faixas: [], compromissos: 0 };
  const data = parseLocalDate(dia);
  if (!data) return vazio;
  const inicioDia = data.getTime();
  const fimDia = new Date(data.getFullYear(), data.getMonth(), data.getDate() + 1).getTime();
  if (!Number.isFinite(inicioDia)) return vazio;
  const brutos = items
    .filter((item) => !item.allDay && item.startRaw && item.endRaw)
    .map((item) => {
      const inicio = new Date(item.startRaw).getTime();
      const fim = new Date(item.endRaw).getTime();
      const margem = Math.max(0, item.bufferMinutos) * 60_000;
      return { inicio: Math.max(inicioDia, inicio - margem), fim: Math.min(fimDia, fim + margem), real: inicio < fimDia && fim > inicioDia };
    })
    .filter((faixa) => Number.isFinite(faixa.inicio) && Number.isFinite(faixa.fim) && faixa.fim > faixa.inicio)
    .sort((x, y) => x.inicio - y.inicio);
  const faixas: Array<{ inicio: number; fim: number }> = [];
  for (const faixa of brutos) {
    const ultima = faixas[faixas.length - 1];
    if (ultima && faixa.inicio <= ultima.fim) ultima.fim = Math.max(ultima.fim, faixa.fim);
    else faixas.push({ inicio: faixa.inicio, fim: faixa.fim });
  }
  const minutos = Math.round(faixas.reduce((total, faixa) => total + (faixa.fim - faixa.inicio), 0) / 60_000);
  const compromissos = brutos.filter((faixa) => faixa.real).length;
  if (!faixas.length) return vazio;
  return {
    estado: minutos >= JORNADA_MINUTOS ? 'lotado' : 'ocupado',
    fracao: Math.min(1, minutos / JORNADA_MINUTOS),
    minutos,
    faixas: faixas.map((faixa) => ({ inicio: Math.round((faixa.inicio - inicioDia) / 60_000), fim: Math.round((faixa.fim - inicioDia) / 60_000) })),
    compromissos,
  };
}

export function calcularDisponibilidadeDia(items: AgendaWorkspaceEvent[], dia: string): DisponibilidadeAgenda {
  return resumoOcupacaoDia(items, dia).estado;
}

/** "5h", "1h30", "45min" */
export function formatarDuracao(minutos: number) {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/* ------------------------- tipo, cor e prioridade ------------------------- */

/** Cores do Google Agenda, clareadas para o tema escuro. */
export const CORES_GOOGLE: Record<string, { nome: string; cor: string }> = {
  '1': { nome: 'Lavanda', cor: '#A5B4FC' },
  '2': { nome: 'Sálvia', cor: '#6EE7B7' },
  '3': { nome: 'Uva', cor: '#C084FC' },
  '4': { nome: 'Flamingo', cor: '#FDA4AF' },
  '5': { nome: 'Banana', cor: '#FCD34D' },
  '6': { nome: 'Tangerina', cor: '#FB923C' },
  '7': { nome: 'Pavão', cor: '#38BDF8' },
  '8': { nome: 'Grafite', cor: '#A1A1AA' },
  '9': { nome: 'Mirtilo', cor: '#818CF8' },
  '10': { nome: 'Manjericão', cor: '#4ADE80' },
  '11': { nome: 'Tomate', cor: '#F87171' },
};

const CORES_CATEGORIA_CRM: Record<string, string> = {
  Casamento: '#F472B6', Gestante: '#C084FC', Aniversário: '#FB923C',
  Eventos: '#38BDF8', '15 Anos': '#A78BFA', Corporativo: '#2DD4BF',
  Ensaios: '#E879F9', Filmagem: '#60A5FA', Reunião: '#93C5FD', Pessoal: '#A1A1AA',
};

const TIPOS_GOOGLE: Array<{ chave: string; rotulo: string; cor: string; teste: RegExp }> = [
  { chave: 'folga', rotulo: 'Folga', cor: '#F9A8D4', teste: /\b(day ?off|folga|f[eé]rias|descanso|feriado)\b/i },
  { chave: 'reuniao', rotulo: 'Reunião / call', cor: '#60A5FA', teste: /(reuni|\bcall\b|\bmeet|alinhament|briefing|entrevista|apresenta|consultoria|mentoria|workshop)/i },
  { chave: 'captacao', rotulo: 'Gravação / sessão', cor: '#2DD4BF', teste: /(grava|capta|filmag|ensaio|sess[aã]o|est[uú]dio|cobertura|evento|casamento|anivers|15 anos|shoot|fotos?\b|v[ií]deo)/i },
  { chave: 'edicao', rotulo: 'Edição / entrega', cor: '#FB923C', teste: /(edi[cç]|entrega|prazo|render|tratament|deadline)/i },
  { chave: 'conteudo', rotulo: 'Conteúdo / marketing', cor: '#C084FC', teste: /(\bpost|reels?\b|conte[uú]do|\bmkt\b|marketing|stor(y|ies)|instagram|roteiro|tr[aá]fego)/i },
  { chave: 'rotina', rotulo: 'Rotina', cor: '#94A3B8', teste: /(leitura|academia|treino|rotina|h[aá]bito|medita|estudo|corrida)/i },
];

export interface TipoEventoAgenda {
  chave: string;
  rotulo: string;
  cor: string;
}

/** O que o evento é: tipo de trabalho do CRM ou tipo deduzido pelo título no Google. */
export function tipoEventoAgenda(item: AgendaWorkspaceEvent): TipoEventoAgenda {
  if (item.origem === 'captacao') return { chave: 'captacao-conteudo', rotulo: ROTULO_CAPTACAO, cor: COR_CAPTACAO };
  if (item.origem === 'crm') {
    return { chave: `crm-${item.categoria}`, rotulo: item.categoria || 'Trabalho', cor: CORES_CATEGORIA_CRM[item.categoria] || '#10B981' };
  }
  const tipo = TIPOS_GOOGLE.find((candidato) => candidato.teste.test(item.titulo));
  const corEscolhida = item.corGoogle ? CORES_GOOGLE[item.corGoogle] : undefined;
  if (tipo) return { chave: tipo.chave, rotulo: tipo.rotulo, cor: corEscolhida?.cor || tipo.cor };
  if (item.allDay) return { chave: 'rotina', rotulo: 'Rotina', cor: corEscolhida?.cor || '#94A3B8' };
  if (corEscolhida) return { chave: `google-${item.corGoogle}`, rotulo: `Pessoal (${corEscolhida.nome})`, cor: corEscolhida.cor };
  return { chave: 'pessoal', rotulo: 'Pessoal / Google', cor: '#A1A1AA' };
}

export function corEventoAgenda(item: AgendaWorkspaceEvent) {
  return tipoEventoAgenda(item).cor;
}

/** Prioridade alta: marcada no CRM ou cor "Tomate" no Google. */
export function prioridadeAltaAgenda(item: AgendaWorkspaceEvent) {
  return item.prioridade === 'alta' || item.corGoogle === '11';
}

/** Lembretes de dia inteiro ficam discretos no calendário (com horário aparecem normais). */
export function eventoDiscretoAgenda(item: AgendaWorkspaceEvent) {
  if (captacaoGravadaAgenda(item)) return true;
  if (prioridadeAltaAgenda(item)) return false;
  return item.origem === 'google' && item.allDay;
}

/** Ordem de exibição na célula do mês: prioridade alta, compromissos com horário, depois lembretes. */
function pesoExibicao(item: AgendaWorkspaceEvent) {
  if (prioridadeAltaAgenda(item)) return 0;
  if (eventoDiscretoAgenda(item)) return 3;
  if (item.allDay) return 2;
  return 1;
}

export function statusTextoAgenda(value?: string) {
  if (value === 'pre_reserva') return 'Pré-reserva';
  if (value === 'realizado') return 'Realizado';
  if (value === 'agendada') return 'Agendada';
  if (value === 'gravada') return 'Gravada';
  return 'Confirmado';
}

export function statusBadgeAgenda(value?: string) {
  if (value === 'pre_reserva') return 'border border-dashed border-[#D4AF37]/70 bg-[#D4AF37]/10 text-gold-text';
  if (value === 'realizado' || value === 'gravada') return 'border border-white/[0.08] bg-white/[0.06] text-zinc-400';
  if (value === 'agendada') return 'border border-lime-400/25 bg-lime-400/10 text-lime-300';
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

/** Pode arrastar: trabalhos do CRM com horário e qualquer evento do Google que tenha id. */
function podeArrastar(item: AgendaWorkspaceEvent) {
  if (item.origem === 'captacao') return false; // captações só mudam de data no Conteúdo
  if (item.origem === 'crm') return Boolean(item.agendamentoId) && !item.allDay && Boolean(item.horarioInicio && item.horarioFim);
  return Boolean(item.googleId) && (item.allDay || Boolean(item.horarioInicio && item.horarioFim));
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
  onShowDay,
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
  onShowDay?: (date: string) => void;
  /** Reagenda um agendamento do CRM (arrastar e soltar). */
  onReschedule?: (event: AgendaWorkspaceEvent, data: string, horaInicio: string, horaFim: string) => void;
}) {
  const reduzirMovimento = useReducedMotion();
  const toque = useSyncExternalStore(assinarPonteiro, ponteiroGrosso, ponteiroServidor);
  const agoraMinutos = useSyncExternalStore(assinarMinuto, minutoAtual, minutoServidor);
  const [painelModo, setPainelModo] = useState<'dia' | 'proximos'>('dia');
  const [modo, setModoState] = useState<ModoAgenda>('mes');
  const [arrastando, setArrastando] = useState<AgendaWorkspaceEvent | null>(null);
  const [mostrarDica, setMostrarDica] = useState(false);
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
        setMostrarDica(window.localStorage.getItem('crm_agenda_dica_oculta') !== '1');
      } catch { /* armazenamento indisponível */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const ocultarDica = () => {
    setMostrarDica(false);
    try { window.localStorage.setItem('crm_agenda_dica_oculta', '1'); } catch { /* armazenamento indisponível */ }
  };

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
    const mapa = new Map<string, ResumoOcupacao>();
    const dias = new Set<string>([...celulasMes.map((celula) => celula.chave), ...diasSemana]);
    if (effectiveSelectedDate) dias.add(effectiveSelectedDate);
    for (const dia of dias) {
      const vizinhos = new Set<AgendaWorkspaceEvent>([
        ...(todosEventosPorDia.get(somarDias(dia, -1)) || []),
        ...(todosEventosPorDia.get(dia) || []),
        ...(todosEventosPorDia.get(somarDias(dia, 1)) || []),
      ]);
      mapa.set(dia, resumoOcupacaoDia([...vizinhos], dia));
    }
    return mapa;
  }, [celulasMes, diasSemana, effectiveSelectedDate, todosEventosPorDia]);
  const ocupacao = (dia: string): ResumoOcupacao => mapaOcupacao.get(dia) || { estado: 'livre', fracao: 0, minutos: 0, faixas: [], compromissos: 0 };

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
    if (item.allDay) {
      // Lembrete de dia inteiro: muda só o dia, mesmo se soltar num horário.
      if (data !== item.dataChave) onReschedule(item, data, '', '');
      return;
    }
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

  const eventsSelectedDate = useMemo(
    () => [...(eventosPorDia.get(effectiveSelectedDate) || [])].sort((x, y) => pesoExibicao(x) - pesoExibicao(y) || compararItensDoDia(x, y)),
    [eventosPorDia, effectiveSelectedDate],
  );
  const allEventsSelectedDate = todosEventosPorDia.get(effectiveSelectedDate) || [];
  const resumoDia = effectiveSelectedDate ? ocupacao(effectiveSelectedDate) : null;
  const availability = resumoDia?.estado || 'livre';
  const upcoming = useMemo(
    () => effectiveToday ? items.filter((item) => item.dataChaves.some((dateKey) => dateKey >= effectiveToday)) : [],
    [items, effectiveToday],
  );
  const panelItems = painelModo === 'dia' ? eventsSelectedDate : upcoming;
  const noEventsForDate = allEventsSelectedDate.length === 0;
  const totalTrabalhos = allEventsSelectedDate.filter((item) => item.origem === 'crm').length;
  const totalPessoais = allEventsSelectedDate.filter((item) => item.origem === 'google').length;
  const totalCaptacoes = allEventsSelectedDate.filter((item) => item.origem === 'captacao').length;

  // Legenda com os tipos que aparecem no período que está na tela.
  const tiposVisiveis = useMemo(() => {
    const dias = modo === 'mes' ? celulasMes.filter((celula) => !celula.foraDoMes).map((celula) => celula.chave) : modo === 'semana' ? diasSemana : [effectiveSelectedDate];
    const mapa = new Map<string, TipoEventoAgenda & { total: number }>();
    for (const dia of dias) {
      for (const item of eventosPorDia.get(dia) || []) {
        const tipo = tipoEventoAgenda(item);
        const atual = mapa.get(tipo.rotulo);
        if (atual) atual.total += 1;
        else mapa.set(tipo.rotulo, { ...tipo, chave: tipo.rotulo, total: 1 });
      }
    }
    return [...mapa.values()].sort((x, y) => y.total - x.total).slice(0, 8);
  }, [modo, celulasMes, diasSemana, effectiveSelectedDate, eventosPorDia]);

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
          const { estado, minutos: minutosOcupados } = ocupacao(dateKey);
          const ordenados = [...dayItems].sort((x, y) => pesoExibicao(x) - pesoExibicao(y) || compararItensDoDia(x, y));
          const principais = ordenados.filter((item) => !eventoDiscretoAgenda(item));
          const visiveis = ordenados.slice(0, 3);
          const restantes = ordenados.length - visiveis.length;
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
              className={`group relative flex min-h-14 min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl p-1 outline-none transition-[background-color,box-shadow,transform] duration-150 focus-visible:ring-2 focus-visible:ring-emerald-500/70 sm:min-h-20 lg:min-h-[104px] lg:items-stretch lg:p-2 ${
                foraDoMes ? 'bg-transparent text-zinc-600 hover:bg-white/[0.03]' : totalDayItems.length ? 'border border-white/[0.06] bg-white/[0.055] text-zinc-50 hover:bg-white/[0.08]' : 'border border-white/[0.04] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]'
              } ${alvo ? 'z-10 scale-[1.03] ring-2 ring-[#D4AF37]/70 bg-[#D4AF37]/10 shadow-[0_0_28px_-6px_rgba(212,175,55,0.6)]' : ''}`}
            >
              {selected && (
                <motion.span
                  layoutId="agenda-dia-selecionado"
                  transition={reduzirMovimento ? { duration: 0 } : SPRING_INDICADOR}
                  className="pointer-events-none absolute inset-0 rounded-xl bg-emerald-500/[0.14] ring-1 ring-emerald-400/60 shadow-[0_0_24px_-8px_rgba(16,185,129,0.7)]"
                  aria-hidden="true"
                />
              )}
              <span className={`relative z-10 flex w-full items-center justify-center gap-1 lg:justify-between ${passado && !selected ? 'opacity-70' : ''}`}>
                <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-bold leading-none tabular-nums sm:text-[13px] ${
                  ehHoje ? 'bg-emerald-400 text-zinc-950 shadow-[0_0_14px_rgba(16,185,129,0.6)]' : ''
                }`}>
                  {dia}
                </span>
                {!foraDoMes && estado !== 'livre' && (
                  <span
                    title={estado === 'lotado'
                      ? `Lotado: ${formatarDuracao(minutosOcupados)} de compromissos com horário (jornada de ${formatarDuracao(JORNADA_MINUTOS)})`
                      : `${formatarDuracao(minutosOcupados)} ocupadas de ${formatarDuracao(JORNADA_MINUTOS)}`}
                    className={`hidden items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-semibold tabular-nums sm:inline-flex ${
                      estado === 'lotado' ? 'bg-rose-500/12 text-rose-300' : 'text-zinc-400'
                    }`}
                  >
                    {estado === 'lotado' ? <span className="hidden lg:inline">Lotado</span> : <Clock3 className="h-2.5 w-2.5" />}
                    {formatarDuracao(minutosOcupados)}
                  </span>
                )}
              </span>
              {!foraDoMes && (
                <>
                  <span className={`relative z-10 flex h-2 items-center justify-center gap-0.5 sm:hidden ${passado && !selected ? 'opacity-70' : ''}`} aria-hidden="true">
                    {principais.slice(0, 3).map((item) => <i key={item.id} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: corEventoAgenda(item) }} />)}
                    {principais.length > 3 && <span className="text-[8px] font-bold text-zinc-400">+{principais.length - 3}</span>}
                    {estado === 'lotado' && <i className="ml-0.5 h-1.5 w-1.5 rounded-full ring-1 ring-rose-400" />}
                  </span>
                  <span className={`relative z-10 hidden w-full min-w-0 flex-1 flex-col items-stretch gap-1 overflow-hidden sm:flex ${passado && !selected ? 'opacity-80' : ''}`}>
                    {visiveis.map((item) => {
                      const tipo = tipoEventoAgenda(item);
                      const alta = prioridadeAltaAgenda(item);
                      const discreto = eventoDiscretoAgenda(item);
                      const arrastavel = podeArrastar(item) && onReschedule && !toque;
                      if (discreto) {
                        return (
                          <button
                            type="button"
                            key={item.id}
                            {...propsArrastavel(item)}
                            onClick={(event) => { event.stopPropagation(); onEventClick(item); }}
                            aria-label={`Detalhes: ${item.titulo}`}
                            title={`${item.titulo} (${tipo.rotulo})`}
                            className={`flex max-w-full items-center gap-1 truncate rounded-md border border-white/[0.06] bg-white/[0.05] px-1.5 py-0.5 text-left text-[9px] font-medium leading-4 text-zinc-300 transition hover:bg-white/[0.09] hover:text-white sm:text-[10px] ${arrastavel ? 'cursor-grab active:cursor-grabbing' : ''} ${captacaoGravadaAgenda(item) ? 'opacity-60' : ''}`}
                          >
                            {item.origem === 'captacao'
                              ? <Clapperboard className="h-2.5 w-2.5 shrink-0" style={{ color: tipo.cor }} aria-hidden="true" />
                              : <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: tipo.cor }} />}
                            <span className="truncate">{item.titulo}</span>
                          </button>
                        );
                      }
                      return (
                        <button
                          type="button"
                          key={item.id}
                          {...propsArrastavel(item)}
                          onClick={(event) => { event.stopPropagation(); onEventClick(item); }}
                          aria-label={`Detalhes: ${item.horario} ${item.titulo}${alta ? ', prioridade alta' : ''}`}
                          className={`flex max-w-full items-center gap-1 rounded-md py-0.5 pl-1.5 pr-1 text-left text-[9px] font-semibold leading-4 text-zinc-100 transition-[transform,opacity,filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-400 sm:text-[10px] ${
                            item.status === 'pre_reserva' ? 'border border-dashed border-[#D4AF37]/80' : ''
                          } ${alta ? 'ring-1 ring-rose-400/60' : ''} ${arrastando?.id === item.id ? 'scale-95 opacity-40' : ''} ${arrastavel ? 'cursor-grab active:cursor-grabbing' : ''}`}
                          style={{ backgroundColor: `${tipo.cor}${item.origem === 'crm' ? '33' : '24'}`, boxShadow: `inset 3px 0 0 ${tipo.cor}` }}
                          title={`${item.horario} · ${item.titulo} · ${tipo.rotulo}${alta ? ' · prioridade alta' : ''}${arrastavel ? ' (arraste para mudar)' : ''}`}
                        >
                          {alta && <span className="flex h-3 w-3 shrink-0 items-center justify-center rounded-full bg-rose-500 text-[8px] font-black leading-none text-white">!</span>}
                          {item.origem === 'captacao' && <Clapperboard className="h-2.5 w-2.5 shrink-0" style={{ color: tipo.cor }} aria-hidden="true" />}
                          <span className="shrink-0 tabular-nums" style={{ color: tipo.cor }}>{item.horarioInicio || 'Dia'}</span>
                          <span className="min-w-0 truncate">{item.titulo}</span>
                        </button>
                      );
                    })}
                    {restantes > 0 && <span role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); (onShowDay ?? onSelectDate)(dateKey); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); (onShowDay ?? onSelectDate)(dateKey); } }} className="cursor-pointer rounded-md px-1 py-0.5 text-left text-[9px] font-bold text-emerald-300 transition hover:bg-emerald-500/15 hover:text-emerald-200">+{restantes} mais</span>}
                  </span>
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
          const alta = prioridadeAltaAgenda(item);
          return (
            <button
              type="button"
              key={item.id}
              {...propsArrastavel(item)}
              onClick={(event) => { event.stopPropagation(); onEventClick(item); }}
              className={`agenda-event-enter absolute flex flex-col items-stretch justify-start overflow-hidden rounded-lg px-2 py-1 text-left text-[10px] leading-tight transition-[filter,opacity] hover:brightness-125 ${arrastando?.id === item.id ? 'scale-95 opacity-40' : ''} focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                item.status === 'pre_reserva' ? 'border border-dashed border-[#D4AF37]/80' : ''
              } ${alta ? 'ring-1 ring-rose-400/70' : ''} ${podeArrastar(item) && onReschedule && !toque ? 'cursor-grab active:cursor-grabbing' : ''} ${captacaoGravadaAgenda(item) ? 'opacity-55' : ''}`}
              style={{
                top: topo,
                height: altura,
                left: `calc(${(coluna / total) * 100}% + 3px)`,
                width: `calc(${100 / total}% - 6px)`,
                backgroundColor: `${cor}${item.origem === 'crm' ? '38' : '2a'}`,
                boxShadow: `inset 3px 0 0 ${cor}`,
                animationDelay: `${indice * 30}ms`,
              }}
              title={`${item.horario} · ${item.titulo} · ${tipoEventoAgenda(item).rotulo}${alta ? ' · prioridade alta' : ''}`}
            >
              <span className="flex items-center gap-1 font-bold text-zinc-50">
                {alta && <span className="flex h-3 w-3 shrink-0 items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white">!</span>}
                {item.origem === 'captacao' && <Clapperboard className="h-3 w-3 shrink-0" style={{ color: cor }} aria-hidden="true" />}
                <span className="truncate">{item.titulo}</span>
              </span>
              <span className="block tabular-nums" style={{ color: cor }}>{item.horario}{captacaoGravadaAgenda(item) ? ' · gravada' : ''}</span>
              {largo && altura > 50 && <span className="mt-0.5 block truncate text-zinc-400">{tipoEventoAgenda(item).rotulo}</span>}
              {largo && item.local && altura > 66 && <span className="mt-0.5 flex items-center gap-1 truncate text-zinc-400"><MapPin className="h-3 w-3 shrink-0" />{item.local}</span>}
            </button>
          );
        })}
        {linhaAgora !== null && linhaAgora <= alturaGrade && (
          <span className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: linhaAgora }} aria-hidden="true">
            <i className="-ml-1 h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="h-px flex-1 bg-emerald-400/45" />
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
              <div
                key={dias[indice]}
                className={`flex min-w-0 flex-col gap-1 rounded-md px-0.5 ${alvoArraste === `todo-${dias[indice]}` && arrastando ? 'bg-[#D4AF37]/10' : ''}`}
                onDragOver={(event) => {
                  if (!arrastando) return;
                  event.preventDefault();
                  if (alvoArraste !== `todo-${dias[indice]}`) setAlvoArraste(`todo-${dias[indice]}`);
                }}
                onDrop={(event) => { event.preventDefault(); soltarEm(dias[indice]); }}
              >
                {lista.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    {...propsArrastavel(item)}
                    onClick={() => onEventClick(item)}
                    title={`${item.titulo} · ${tipoEventoAgenda(item).rotulo}`}
                    className={`flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left text-[10px] font-medium ${eventoDiscretoAgenda(item) ? 'border border-white/[0.06] bg-white/[0.05] text-zinc-300 hover:text-white' : 'text-zinc-100'} ${podeArrastar(item) && onReschedule && !toque ? 'cursor-grab active:cursor-grabbing' : ''} ${captacaoGravadaAgenda(item) ? 'opacity-60' : ''}`}
                    style={eventoDiscretoAgenda(item) ? undefined : { backgroundColor: `${corEventoAgenda(item)}26`, boxShadow: `inset 3px 0 0 ${corEventoAgenda(item)}` }}
                  >
                    {item.origem === 'captacao'
                      ? <Clapperboard className="h-3 w-3 shrink-0" style={{ color: corEventoAgenda(item) }} aria-hidden="true" />
                      : eventoDiscretoAgenda(item) && <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: corEventoAgenda(item) }} />}
                    <span className="truncate">{item.titulo}</span>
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

        <div className="scrollbar-subtle flex items-center gap-3 overflow-x-auto border-b border-white/[0.06] px-3 py-2 text-[11px] font-medium text-zinc-300 sm:gap-4 sm:px-4">
          {tiposVisiveis.map((tipo) => (
            <span key={tipo.chave} className="inline-flex shrink-0 items-center gap-1.5">
              {tipo.rotulo === ROTULO_CAPTACAO
                ? <Clapperboard className="h-3 w-3" style={{ color: tipo.cor }} aria-hidden="true" />
                : <i className="h-2 w-2 rounded-full" style={{ backgroundColor: tipo.cor }} />}
              {tipo.rotulo}
            </span>
          ))}
          <span className="inline-flex shrink-0 items-center gap-1.5"><i className="h-2 w-3 rounded-sm border border-dashed border-[#D4AF37]" />Pré-reserva</span>
          <span className="inline-flex shrink-0 items-center gap-1.5"><span className="flex h-3 w-3 items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white">!</span>Prioridade alta</span>
          <span className="inline-flex shrink-0 items-center gap-1.5" title="Conta só compromissos com horário marcado (lembretes de dia inteiro não contam)."><span className="rounded-full bg-rose-500/12 px-1.5 text-[9px] font-semibold text-rose-300">Lotado</span>= {formatarDuracao(JORNADA_MINUTOS)} ou mais de compromissos</span>
        </div>

        <AnimatePresence initial={false}>
          {mostrarDica && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
              className="overflow-hidden border-b border-white/[0.06]"
            >
              <div className="flex items-start gap-3 bg-emerald-500/[0.06] px-3 py-2.5 sm:px-4">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                <ol className="grid min-w-0 flex-1 gap-x-5 gap-y-1 text-xs text-zinc-200 sm:grid-cols-3">
                  <li><strong className="text-emerald-300">1.</strong> Toque num dia para ver o resumo e as horas livres.</li>
                  <li><strong className="text-emerald-300">2.</strong> Toque num evento para editar, mudar a cor ou repetir.</li>
                  <li><strong className="text-emerald-300">3.</strong> {toque ? 'Deslize para o lado para trocar de período.' : 'Arraste um evento para outro dia ou horário.'}</li>
                </ol>
                <button type="button" onClick={ocultarDica} aria-label="Esconder dicas" className="-mr-1 -mt-0.5 flex h-8 shrink-0 items-center rounded-lg px-2 text-[11px] font-semibold text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100">Entendi</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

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
          <header className="border-b border-white/[0.06] bg-gradient-to-br from-emerald-500/[0.10] via-[#131317] to-[#D4AF37]/[0.06] p-4 sm:p-5">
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
                  {loading ? 'Carregando compromissos...' : `${plural(totalTrabalhos, 'trabalho', 'trabalhos')} · ${plural(totalPessoais, 'pessoal', 'pessoais')}${totalCaptacoes ? ` · ${plural(totalCaptacoes, 'captação', 'captações')}` : ''}`}
                </p>
              </motion.div>
            </AnimatePresence>
            <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 p-3">
              <p className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className={`inline-flex items-center gap-1.5 ${
                  loading ? 'text-zinc-400' : availability === 'livre' ? 'text-emerald-300' : availability === 'ocupado' ? 'text-zinc-200' : 'text-rose-300'
                }`}>
                  <i className={`h-2 w-2 rounded-full ${
                    loading ? 'bg-zinc-500' : availability === 'livre' ? 'bg-emerald-400' : availability === 'ocupado' ? 'bg-[#D4AF37]' : 'bg-rose-400'
                  }`} />
                  {loading ? 'Atualizando agenda' : availability === 'livre' ? 'Livre para novos trabalhos' : availability === 'ocupado' ? 'Parcialmente ocupado' : 'Dia lotado'}
                </span>
                {!loading && resumoDia && resumoDia.minutos > 0 && (
                  <span className="tabular-nums text-zinc-400">{formatarDuracao(resumoDia.minutos)} de {formatarDuracao(JORNADA_MINUTOS)}</span>
                )}
              </p>
              {!loading && resumoDia && (
                <>
                  <div className="relative mt-2.5 h-2 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
                    {resumoDia.faixas.map((faixa) => {
                      const inicioGrade = 7 * 60;
                      const totalGrade = 17 * 60;
                      const esquerda = Math.max(0, (faixa.inicio - inicioGrade) / totalGrade);
                      const largura = Math.max(0.01, Math.min(1, (faixa.fim - inicioGrade) / totalGrade) - esquerda);
                      return (
                        <motion.span
                          key={`${faixa.inicio}-${faixa.fim}`}
                          className={`absolute inset-y-0 rounded-full ${availability === 'lotado' ? 'bg-rose-400/80' : 'bg-[#D4AF37]/80'}`}
                          style={{ left: `${esquerda * 100}%`, width: `${largura * 100}%`, originX: 0 }}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-1 flex justify-between text-[9px] tabular-nums text-zinc-600"><span>07h</span><span>12h</span><span>18h</span><span>24h</span></div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                    {resumoDia.minutos === 0
                      ? 'Nenhum compromisso com horário neste dia.'
                      : availability === 'lotado'
                        ? `Lotado porque tem ${formatarDuracao(resumoDia.minutos)} de compromissos com horário (${plural(resumoDia.compromissos, 'compromisso', 'compromissos')}, contando deslocamento), e a jornada é de ${formatarDuracao(JORNADA_MINUTOS)}.`
                        : `Ocupado: ${resumoDia.faixas.map((faixa) => `${horarioDosMinutos(faixa.inicio)}–${horarioDosMinutos(Math.min(faixa.fim, 24 * 60 - 1))}`).join(' · ')}. Ainda cabem ${formatarDuracao(Math.max(0, JORNADA_MINUTOS - resumoDia.minutos))}.`}
                    {' '}<span className="text-zinc-500">Lembretes de dia inteiro não contam.</span>
                  </p>
                </>
              )}
            </div>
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
                            className={`w-full rounded-xl border border-white/[0.08] border-l-4 bg-white/[0.02] p-3 text-left transition hover:-translate-y-0.5 hover:border-white/15 hover:bg-white/[0.04] ${item.status === 'pre_reserva' ? 'border-dashed' : ''} ${captacaoGravadaAgenda(item) ? 'opacity-60' : ''}`}
                            style={{ borderLeftColor: corEventoAgenda(item) }}
                          >
                            <span className="flex items-start justify-between gap-2">
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5 text-sm font-bold text-zinc-50">{prioridadeAltaAgenda(item) && <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white">!</span>}<span className="truncate">{item.titulo}</span></span>
                                <span className="mt-1 block text-xs font-semibold tabular-nums text-emerald-300">
                                  {painelModo === 'proximos' ? `${dataFormatada(item.dataChave)} · ` : ''}
                                  {item.horario || 'Dia inteiro'}
                                </span>
                              </span>
                              {item.origem === 'captacao'
                                ? <Clapperboard className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COR_CAPTACAO }} aria-hidden="true" />
                                : <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />}
                            </span>
                            <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                              <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-semibold" style={{ backgroundColor: `${corEventoAgenda(item)}1f`, color: corEventoAgenda(item) }}><i className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: corEventoAgenda(item) }} />{tipoEventoAgenda(item).rotulo}</span>
                              {prioridadeAltaAgenda(item) && <span className="rounded-full bg-rose-500/15 px-2 py-1 font-semibold text-rose-300">Prioridade alta</span>}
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
