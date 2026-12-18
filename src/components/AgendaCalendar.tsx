'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import {
  AlertTriangle,
  BellRing,
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  Copy,
  ExternalLink,
  ListChecks,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { EASE_OUT_EXPO, ObsidianSheet, SlidingTabIndicator } from '@/components/ui/MotionPrimitives';
import { formatarMoeda, parseLocalDate, type CodigoMoeda } from '@/lib/crm-format';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { situacaoContrato } from '@/lib/comunicacao-abas';
import { dataDoFim } from '@/lib/horario-evento';
import { marcarCaptacaoComoGravada } from '@/lib/conteudo';
import { useCaptacoesAgenda } from '@/lib/useCaptacoesAgenda';
import { whatsappInternacional } from '@/lib/envio-contrato';
import { useConfirmar } from '@/components/ui/Confirmar';
import LembretesAgenda from '@/components/LembretesAgenda';
import AgendaWorkspace, {
  buildAgendaWorkspaceItems,
  COR_CAPTACAO,
  calcularDisponibilidadeDia as disponibilidade,
  compararItensDoDia,
  corEventoAgenda as corEvento,
  CORES_GOOGLE,
  prioridadeAltaAgenda,
  tipoEventoAgenda,
  dataPorExtensoAgenda as dataPorExtenso,
  statusBadgeAgenda as statusBadgeClass,
  statusTextoAgenda as statusTexto,
  type AgendaWorkspaceEvent,
} from '@/components/AgendaWorkspace';

export type PrioridadeAgendamento = 'alta' | 'media' | 'baixa';
export type StatusAgendamento = 'pre_reserva' | 'confirmado' | 'realizado';

export interface MembroEquipe {
  nome: string;
  funcao: string;
  email?: string;
}

export interface AgendamentoCRM {
  id: string;
  titulo: string;
  tipo_trabalho?: string;
  data_inicio: string;
  data_fim?: string;
  localizacao?: string;
  status?: string;
  descricao?: string;
  prioridade?: PrioridadeAgendamento;
  checklist_equipamentos?: string[];
  equipe?: MembroEquipe[];
  observacoes_tecnicas?: string;
  buffer_minutos?: number;
  google_event_id?: string;
  created_at?: string;
  contrato_id?: string | null;
  clientes?: { nome?: string; whatsapp?: string } | null;
}

export interface EventoGoogle {
  id: string;
  calendarId?: string;
  calendarNome?: string;
  calendarCor?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  colorId?: string;
  categoria?: string;
  origem?: 'crm' | 'google';
  prioridade?: PrioridadeAgendamento;
  status?: string;
  checklist_equipamentos?: string[];
  equipe?: MembroEquipe[];
  observacoes_tecnicas?: string;
  buffer_minutos?: number;
  clienteNome?: string;
  clienteWhatsapp?: string;
  agendamentoId?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

interface AgendaCalendarProps {
  agendamentos?: AgendamentoCRM[] | null;
  eventosGoogle?: EventoGoogle[] | null;
  sincronizando?: boolean;
  conectadoGoogle?: boolean;
  statusConexaoGoogle?: 'conectado' | 'desconectado' | 'token_expirado' | 'erro_api';
  mensagemConexaoGoogle?: string;
  ultimaSincronizacao?: string;
  totalEventosGoogle?: number;
  carregandoDados?: boolean;
  onSincronizar?: () => boolean | void | Promise<boolean | void>;
  /** Telefone do perfil, sugerido como número que recebe os lembretes. */
  telefoneLembretes?: string | null;
  onEventoCriado?: (
    evento: EventoGoogle | null,
    agendamento: AgendamentoCRM | null,
    optimisticId?: string
  ) => void;
  onEventoAtualizado?: (agendamento: AgendamentoCRM) => void;
  /** Evento só do Google que foi editado/arrastado aqui. */
  onEventoGoogleAtualizado?: (evento: EventoGoogle) => void;
  onEventoExcluido?: (eventId: string, agendamentoId?: string, calendarId?: string) => void;
  acaoSolicitada?: AcaoAgendaSolicitada | null;
  onAcaoSolicitadaConcluida?: (id: number) => void;
  /** Para mostrar cliente, valor e pagamento dos eventos que vieram de contrato. */
  contratos?: ContratoCRM[];
  financeiro?: LancamentoFinanceiroCRM[];
  onVerContrato?: (contratoId: string) => void;
  modoExibicaoContrato?: 'titulo_agendamento' | 'nome_cliente';
  moeda?: CodigoMoeda;
  /** Abre a captação no Marketing → Conteúdo → Captação. */
  onAbrirCaptacao?: (captacaoId: string) => void;
}

export type AcaoAgendaSolicitada =
  | { id: number; tipo: 'novo'; data: string }
  | { id: number; tipo: 'abrir'; eventoId: string };

type ItemAgenda = AgendaWorkspaceEvent;

interface FormNovoEvento {
  titulo: string;
  data: string;
  horaInicio: string;
  horaFim: string;
  categoria: string;
  local: string;
  descricao: string;
  sincronizarGoogle: boolean;
  status: StatusAgendamento;
  bufferMinutos: number;
  checklistEquipamentos: string[];
  observacoesTecnicas: string;
  equipe: MembroEquipe[];
  /** Quando preenchido, o formulário edita este agendamento em vez de criar. */
  edicaoId?: string;
  prioridade: PrioridadeAgendamento;
  /** Edição de um evento que existe só no Google Agenda. */
  edicaoGoogle?: { id: string; calendarId: string; itemId: string };
  diaInteiro?: boolean;
  dataFim?: string;
  corGoogle?: string;
  /** Título quando a edição abriu (para achar os eventos iguais). */
  tituloOriginal?: string;
  /** Aplica cor/prioridade em todos os eventos com o mesmo nome. */
  aplicarEmTodos?: boolean;
  /** Usa o mesmo horário (ou dia inteiro) em todos os eventos com o mesmo nome. */
  horarioEmTodos?: boolean;
  /** Dias extras para criar uma cópia do evento. */
  copiarPara: string[];
}

const CATEGORIAS = [
  'Casamento', 'Gestante', 'Aniversário', 'Eventos', '15 Anos',
  'Corporativo', 'Ensaios', 'Filmagem', 'Pessoal', 'Reunião', 'Outro',
];
const EQUIPAMENTOS_SUGERIDOS: Record<string, string[]> = {
  Casamento: ['Câmera principal', 'Câmera reserva', 'Lentes', 'Flash', 'Baterias', 'Cartões de memória', 'Microfones', 'Estabilizador'],
  Gestante: ['Câmera', 'Lente retrato', 'Lente 50mm', 'Refletor', 'Baterias', 'Cartões de memória'],
  Aniversário: ['Câmera', 'Flash', 'Lentes', 'Baterias', 'Cartões de memória', 'Luz LED'],
  Eventos: ['Câmera', 'Lentes', 'Flash', 'Baterias', 'Cartões de memória', 'Microfone'],
  '15 Anos': ['Câmera principal', 'Câmera reserva', 'Lentes', 'Flash', 'Baterias', 'Cartões de memória', 'Luz LED'],
  Corporativo: ['Câmera', 'Lente retrato', 'Tripé', 'Microfone', 'Luz LED', 'Baterias'],
  Ensaios: ['Câmera', 'Lente retrato', 'Refletor', 'Baterias', 'Cartões de memória'],
  Filmagem: ['Câmera', 'Lentes', 'Microfone', 'Estabilizador', 'Tripé', 'Baterias', 'Cartões de memória'],
};
function subscribeNoop() {
  return () => undefined;
}

function dataAtualDoNavegador() {
  return dataLocalKey(new Date());
}

function dataInicialServidor() {
  return '';
}

function somarDiasChave(chave: string, dias: number) {
  const data = parseLocalDate(chave);
  if (!data) return chave;
  data.setDate(data.getDate() + dias);
  return dataLocalKey(data);
}

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

function dataLocalKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dataFormatada(value: string) {
  return value ? value.split('-').reverse().join('/') : 'Data não informada';
}

function horaUltimaSincronizacao(value: string) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'sem sincronização';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function novoFormulario(data?: string, horaInicio?: string): FormNovoEvento {
  const hoje = new Date();
  const inicio = horaInicio && /^\d{2}:\d{2}$/.test(horaInicio) ? horaInicio : '09:00';
  const [h, m] = inicio.split(':').map(Number);
  const fim = `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(h + 1 > 23 ? 59 : m).padStart(2, '0')}`;
  return {
    titulo: '',
    data: data || dataLocalKey(hoje),
    horaInicio: inicio,
    horaFim: fim,
    categoria: 'Casamento',
    local: '',
    descricao: '',
    sincronizarGoogle: true,
    status: 'confirmado',
    bufferMinutos: 0,
    checklistEquipamentos: EQUIPAMENTOS_SUGERIDOS.Casamento,
    observacoesTecnicas: '',
    equipe: [],
    prioridade: 'media',
    copiarPara: [],
  };
}

function intervaloItem(item: ItemAgenda): { inicio: number; fim: number } {
  if (item.allDay) {
    const dataInicio = parseLocalDate(item.dataChave);
    const inicio = dataInicio?.getTime() ?? Number.NaN;
    const dataFim = item.endRaw ? parseLocalDate(item.endRaw) : null;
    const fim = dataFim?.getTime() ?? inicio + 24 * 60 * 60 * 1000;
    return { inicio, fim: Number.isFinite(fim) && fim > inicio ? fim : inicio + 24 * 60 * 60 * 1000 };
  }
  const inicio = new Date(item.startRaw).getTime();
  const fim = new Date(item.endRaw).getTime();
  return { inicio, fim };
}

function getSlotsLivres(dia: string, items: ItemAgenda[]) {
  const data = parseLocalDate(dia);
  if (!data) return [];
  const inicio = new Date(data);
  inicio.setHours(8, 0, 0, 0);
  const fim = new Date(data);
  fim.setHours(22, 0, 0, 0);
  const inicioDia = inicio.getTime();
  const fimDia = fim.getTime();
  const ocupados = items
    .map((item) => {
      const interval = intervaloItem(item);
      const margem = Math.max(0, item.bufferMinutos) * 60_000;
      return {
        inicio: Math.max(inicioDia, interval.inicio - margem),
        fim: Math.min(fimDia, interval.fim + margem),
      };
    })
    .filter((interval) => interval.fim > interval.inicio)
    .sort((a, b) => a.inicio - b.inicio);

  const merged: Array<{ inicio: number; fim: number }> = [];
  for (const interval of ocupados) {
    const last = merged[merged.length - 1];
    if (last && interval.inicio <= last.fim) last.fim = Math.max(last.fim, interval.fim);
    else merged.push({ ...interval });
  }

  const free: Array<{ inicio: number; fim: number }> = [];
  let cursor = inicioDia;
  for (const interval of merged) {
    if (interval.inicio - cursor >= 60 * 60_000) free.push({ inicio: cursor, fim: interval.inicio });
    cursor = Math.max(cursor, interval.fim);
  }
  if (fimDia - cursor >= 60 * 60_000) free.push({ inicio: cursor, fim: fimDia });
  return free;
}

function horaTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function formatarMargem(minutos: number) {
  return minutos % 60 === 0 ? `${minutos / 60}h` : `${minutos} min`;
}

function calcularFaixaProtegida(horaInicio: string, horaFim: string, margemMinutos: number) {
  const minutosDoDia = (hora: string) => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hora);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  };
  const inicio = minutosDoDia(horaInicio);
  const fim = minutosDoDia(horaFim);
  if (inicio === null || fim === null || fim <= inicio || margemMinutos <= 0) return null;

  const formatarHora = (minutos: number) =>
    `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
  const inicioProtegido = Math.max(0, inicio - margemMinutos);
  const fimProtegido = Math.min(23 * 60 + 59, fim + margemMinutos);

  return `${formatarHora(inicioProtegido)} – ${formatarHora(fimProtegido)}`;
}

export function AgendaCalendar({
  agendamentos = [],
  eventosGoogle = [],
  sincronizando = false,
  conectadoGoogle = false,
  statusConexaoGoogle = conectadoGoogle ? 'conectado' : 'desconectado',
  mensagemConexaoGoogle = '',
  ultimaSincronizacao = '',
  totalEventosGoogle = 0,
  carregandoDados = false,
  onSincronizar = () => undefined,
  onEventoCriado = () => undefined,
  onEventoAtualizado = () => undefined,
  onEventoGoogleAtualizado = () => undefined,
  onEventoExcluido = () => undefined,
  acaoSolicitada = null,
  onAcaoSolicitadaConcluida = () => undefined,
  contratos = [],
  financeiro = [],
  onVerContrato,
  modoExibicaoContrato = 'titulo_agendamento',
  moeda = 'BRL',
  onAbrirCaptacao,
  telefoneLembretes = null,
}: AgendaCalendarProps) {
  const confirmar = useConfirmar();
  const [lembretesAbertos, setLembretesAbertos] = useState(false);
  const captacoesAgenda = useCaptacoesAgenda();
  const { captacoes: listaCaptacoes, perfis: perfisCaptacoes, carregadas: captacoesCarregadas, trocarCaptacaoLocal } = captacoesAgenda;
  const [captacaoDetalheId, setCaptacaoDetalheId] = useState<string | null>(null);
  const [marcandoGravada, setMarcandoGravada] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtroOrigem, setFiltroOrigem] = useState<'todos' | 'trabalho' | 'pessoal'>('todos');
  const hoje = useSyncExternalStore(
    subscribeNoop,
    dataAtualDoNavegador,
    dataInicialServidor
  );
  const [mesRestaurado, setMesRestaurado] = useState(false);
  const [mesManual, setMesManual] = useState<{ ano: number; mes: number } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const salvo = window.sessionStorage.getItem('crm_agenda_mes');
        if (salvo) {
          const parsed = JSON.parse(salvo) as { ano?: unknown; mes?: unknown; dia?: unknown };
          // Só lembra o mês durante o mesmo dia; em outro dia a agenda abre no mês atual.
          if (
            parsed.dia === new Date().toDateString() &&
            typeof parsed.ano === 'number' &&
            Number.isInteger(parsed.ano) &&
            parsed.ano >= 1900 &&
            parsed.ano <= 9999 &&
            typeof parsed.mes === 'number' &&
            Number.isInteger(parsed.mes) &&
            parsed.mes >= 0 &&
            parsed.mes < 12
          ) {
            setMesManual({ ano: parsed.ano, mes: parsed.mes });
          }
        }
      } catch (error) {
        console.warn('Não foi possível restaurar o mês da agenda.', error);
      }
      setMesRestaurado(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const mesAtual = useMemo(
    () => !mesRestaurado
      ? null
      : mesManual || (hoje
        ? { ano: Number(hoje.slice(0, 4)), mes: Number(hoje.slice(5, 7)) - 1 }
        : null),
    [mesManual, mesRestaurado, hoje]
  );

  useEffect(() => {
    if (!mesRestaurado || !mesAtual) return;
    try {
      window.sessionStorage.setItem('crm_agenda_mes', JSON.stringify({ ...mesAtual, dia: new Date().toDateString() }));
    } catch (error) {
      console.warn('Não foi possível salvar o mês da agenda.', error);
    }
  }, [mesAtual, mesRestaurado]);

  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);
  const [diaModal, setDiaModal] = useState<string | null>(null);
  const [eventoExpandido, setEventoExpandido] = useState<string | null>(null);
  const [modalNovo, setModalNovo] = useState(false);
  const [eventoDetalhe, setEventoDetalhe] = useState<ItemAgenda | null>(null);
  const [form, setForm] = useState<FormNovoEvento>(() => novoFormulario());
  const [itemChecklistNovo, setItemChecklistNovo] = useState('');
  const [conflitoConfirmado, setConflitoConfirmado] = useState(false);
  const [eventosOcultosOptimistas, setEventosOcultosOptimistas] = useState<Set<string>>(new Set());
  const [statusOptimista, setStatusOptimista] = useState<Record<string, StatusAgendamento>>({});
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [atualizandoStatus, setAtualizandoStatus] = useState(false);
  const [sincronizacaoConcluida, setSincronizacaoConcluida] = useState(false);
  const [toast, setToast] = useState<{ mensagem: string; erro: boolean; acao?: { rotulo: string; executar: () => void } } | null>(null);
  const [remarcacoes, setRemarcacoes] = useState<Record<string, { data_inicio: string; data_fim: string }>>({});
  // Ajustes otimistas de eventos só do Google, enquanto o Google confirma.
  const [ajustesGoogle, setAjustesGoogle] = useState<Record<string, Partial<EventoGoogle>>>({});
  const [diaParaCopiar, setDiaParaCopiar] = useState('');
  const botaoNovoRef = useRef<HTMLButtonElement>(null);
  const botaoNovoVisivel = useInView(botaoNovoRef, { initial: true });

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast?.acao ? 7000 : 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!sincronizacaoConcluida) return;
    const timer = window.setTimeout(() => setSincronizacaoConcluida(false), 2200);
    return () => window.clearTimeout(timer);
  }, [sincronizacaoConcluida]);

  const itens = useMemo(() => {
    const items = buildAgendaWorkspaceItems(
      (agendamentos || []).map((agendamento) => (remarcacoes[agendamento.id] ? { ...agendamento, ...remarcacoes[agendamento.id] } : agendamento)),
      (eventosGoogle || []).map((evento) => {
        const ajuste = ajustesGoogle[`${evento.calendarId || 'primary'}|${evento.id}`];
        return ajuste ? { ...evento, ...ajuste } : evento;
      }),
      statusOptimista,
      eventosOcultosOptimistas,
      { captacoes: listaCaptacoes, perfis: perfisCaptacoes },
    );
    if (modoExibicaoContrato !== 'nome_cliente') return items;
    return items.map((item) => item.origem === 'crm' && item.cliente
      ? { ...item, titulo: item.cliente }
      : item);
  }, [agendamentos, eventosGoogle, eventosOcultosOptimistas, statusOptimista, remarcacoes, ajustesGoogle, modoExibicaoContrato, listaCaptacoes, perfisCaptacoes]);

  const itensFiltrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase();
    const filtered = itens.filter((item) => {
      const matchesSearch = !termo || [item.titulo, item.cliente, item.categoria, item.local]
        .some((value) => value.toLocaleLowerCase().includes(termo));
      const matchesOrigin = filtroOrigem === 'todos' ||
        (filtroOrigem === 'trabalho' ? item.origem === 'crm' || item.origem === 'captacao' : item.origem === 'google');
      return matchesSearch && matchesOrigin;
    });
    return filtered.sort((a, b) => {
      const byDate = a.dataChave.localeCompare(b.dataChave);
      return byDate || compararItensDoDia(a, b);
    });
  }, [busca, filtroOrigem, itens]);

  const itensPorDia = useMemo(() => {
    const grouped = new Map<string, ItemAgenda[]>();
    for (const item of itensFiltrados) {
      for (const dateKey of item.dataChaves) {
        const dayItems = grouped.get(dateKey) || [];
        dayItems.push(item);
        grouped.set(dateKey, dayItems);
      }
    }
    for (const dayItems of grouped.values()) dayItems.sort(compararItensDoDia);
    return grouped;
  }, [itensFiltrados]);

  const todosItensPorDia = useMemo(() => {
    const grouped = new Map<string, ItemAgenda[]>();
    for (const item of itens) {
      for (const dateKey of item.dataChaves) {
        const dayItems = grouped.get(dateKey) || [];
        dayItems.push(item);
        grouped.set(dateKey, dayItems);
      }
    }
    for (const dayItems of grouped.values()) dayItems.sort(compararItensDoDia);
    return grouped;
  }, [itens]);

  const eventosDoDia = useMemo(
    () => (diaModal ? [...(itensPorDia.get(diaModal) || [])] : []),
    [itensPorDia, diaModal]
  );
  const todosEventosDoDiaModal = useMemo(
    () => (diaModal ? todosItensPorDia.get(diaModal) || [] : []),
    [todosItensPorDia, diaModal]
  );
  const dataDoModal = diaModal || '';
  const dataPainel = diaSelecionado || hoje;
  const conflitos = useMemo(() => {
    if (form.diaInteiro) return [];
    const inicio = new Date(`${form.data}T${form.horaInicio}:00`).getTime();
    const fim = new Date(`${dataDoFim(form.data, form.horaInicio, form.horaFim)}T${form.horaFim}:00`).getTime();
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim <= inicio) return [];
    const margemNova = Math.max(0, Number(form.bufferMinutos)) * 60_000;
    const inicioProtegido = inicio - margemNova;
    const fimProtegido = fim + margemNova;
    return itens.filter((item) => {
      if (form.edicaoId && item.agendamentoId === form.edicaoId) return false;
      if (form.edicaoGoogle && item.id === form.edicaoGoogle.itemId) return false;
      if (item.allDay) return false; // lembretes de dia inteiro não bloqueiam horário
      const interval = intervaloItem(item);
      const margemExistente = Math.max(0, item.bufferMinutos) * 60_000;
      return interval.inicio - margemExistente < fimProtegido &&
        interval.fim + margemExistente > inicioProtegido;
    });
  }, [itens, form.data, form.horaInicio, form.horaFim, form.bufferMinutos, form.edicaoId, form.edicaoGoogle, form.diaInteiro]);
  const faixaProtegida = useMemo(
    () => calcularFaixaProtegida(form.horaInicio, form.horaFim, form.bufferMinutos),
    [form.horaInicio, form.horaFim, form.bufferMinutos]
  );
  const disponibilidadeDia = useMemo(
    () => disponibilidade(itens, dataDoModal),
    [itens, dataDoModal]
  );
  const slotsLivres = useMemo(
    () => getSlotsLivres(dataDoModal, itens),
    [itens, dataDoModal]
  );

  const mudarMes = useCallback((delta: number) => {
    if (!mesAtual) return;
    const proximo = new Date(mesAtual.ano, mesAtual.mes + delta, 1);
    setMesManual({ ano: proximo.getFullYear(), mes: proximo.getMonth() });
    const mesKey = `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, '0')}`;
    setDiaSelecionado(mesKey === hoje.slice(0, 7) ? hoje : `${mesKey}-01`);
  }, [hoje, mesAtual]);

  const irParaHoje = useCallback(() => {
    if (!hoje) return;
    setMesManual(null);
    setDiaSelecionado(hoje);
  }, [hoje]);

  const abrirDia = useCallback((chave: string) => {
    setDiaSelecionado(chave);
    setEventoExpandido(null);
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setDiaModal(null);
    } else {
      setDiaModal(chave);
    }
  }, []);

  const fecharDia = useCallback(() => {
    setDiaModal(null);
    setEventoExpandido(null);
  }, []);

  const navegarPara = useCallback((chave: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(chave)) return;
    setDiaSelecionado(chave);
    setMesManual({ ano: Number(chave.slice(0, 4)), mes: Number(chave.slice(5, 7)) - 1 });
  }, []);

  const abrirNovoEvento = useCallback((data?: string, horaInicio?: string) => {
    setForm(novoFormulario(data || diaModal || diaSelecionado || undefined, horaInicio));
    setItemChecklistNovo('');
    setConflitoConfirmado(false);
    setModalNovo(true);
  }, [diaModal, diaSelecionado]);

  const abrirDetalhe = useCallback((item: ItemAgenda) => {
    setDiaSelecionado(item.dataChave);
    const [ano, mes] = item.dataChave.split('-').map(Number);
    if (ano && mes) setMesManual({ ano, mes: mes - 1 });
    if (item.origem === 'captacao') {
      setCaptacaoDetalheId(item.id);
      return;
    }
    setEventoDetalhe(item);
  }, []);

  const captacaoDetalhe = useMemo(
    () => (captacaoDetalheId ? itens.find((item) => item.id === captacaoDetalheId) || null : null),
    [captacaoDetalheId, itens],
  );
  const fecharCaptacao = useCallback(() => setCaptacaoDetalheId(null), []);

  const marcarGravada = useCallback(async (item: ItemAgenda) => {
    const original = listaCaptacoes.find((captacao) => captacao.id === item.captacao?.id);
    if (!original || marcandoGravada) return;
    setMarcandoGravada(true);
    try {
      const { captacao, postsProntos } = await marcarCaptacaoComoGravada(original);
      trocarCaptacaoLocal(captacao);
      setToast({
        mensagem: postsProntos
          ? `Captação gravada! ${postsProntos} post${postsProntos > 1 ? 's foram' : ' foi'} para Pronto.`
          : 'Captação marcada como gravada.',
        erro: false,
      });
    } catch (error) {
      setToast({ mensagem: error instanceof Error ? error.message : 'Não foi possível marcar como gravada.', erro: true });
    } finally {
      setMarcandoGravada(false);
    }
  }, [listaCaptacoes, marcandoGravada, trocarCaptacaoLocal]);

  useEffect(() => {
    if (!acaoSolicitada) return;
    const timer = window.setTimeout(() => {
      if (acaoSolicitada.tipo === 'novo') {
        abrirNovoEvento(acaoSolicitada.data);
        onAcaoSolicitadaConcluida(acaoSolicitada.id);
        return;
      }

      const item = itens.find((agendaItem) => agendaItem.id === acaoSolicitada.eventoId);
      if (item) {
        abrirDetalhe(item);
        onAcaoSolicitadaConcluida(acaoSolicitada.id);
      } else if (!carregandoDados && (captacoesCarregadas || !acaoSolicitada.eventoId.startsWith('captacao-'))) {
        onAcaoSolicitadaConcluida(acaoSolicitada.id);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    acaoSolicitada,
    abrirDetalhe,
    abrirNovoEvento,
    carregandoDados,
    captacoesCarregadas,
    itens,
    onAcaoSolicitadaConcluida,
  ]);

  const sincronizarAgora = useCallback(async () => {
    setSincronizacaoConcluida(false);
    try {
      const resultado = await onSincronizar();
      if (resultado !== false) setSincronizacaoConcluida(true);
    } catch (error) {
      setToast({
        mensagem: error instanceof Error ? error.message : 'Erro ao sincronizar agenda.',
        erro: true,
      });
    }
  }, [onSincronizar]);

  const enviarEdicao = useCallback(async (agendamentoId: string, campos: Record<string, unknown>) => {
    const response = await fetch('/api/google/events', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agendamentoId,
        ...campos,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Maceio',
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Não foi possível atualizar o agendamento.');
    return result.agendamento as AgendamentoCRM;
  }, []);

  /** Edita um evento que existe só no Google. Devolve o evento atualizado no formato da agenda. */
  const enviarEdicaoGoogle = useCallback(async (googleId: string, calendarId: string, campos: Record<string, unknown>) => {
    const response = await fetch('/api/google/events', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        googleEventId: googleId,
        calendarId,
        ...campos,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Maceio',
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Não foi possível atualizar o evento no Google.');
    const evento = (result.evento || {}) as Partial<EventoGoogle> & { colorId?: string };
    const atualizado: Partial<EventoGoogle> = {
      ...(evento.summary !== undefined ? { summary: evento.summary } : {}),
      ...(evento.location !== undefined ? { location: evento.location } : {}),
      ...(evento.description !== undefined ? { description: evento.description } : {}),
      ...(evento.start ? { start: evento.start } : {}),
      ...(evento.end ? { end: evento.end } : {}),
      colorId: typeof evento.colorId === 'string' ? evento.colorId : undefined,
    };
    return {
      atualizado: result.evento ? atualizado : null,
      serieId: typeof result.serieId === 'string' ? result.serieId as string : null,
      criados: Array.isArray(result.criados) ? result.criados as EventoGoogle[] : [],
    };
  }, []);

  /** Move um evento (CRM ou Google) com atualização otimista. Devolve true quando deu certo. */
  const aplicarReagendamento = useCallback(async (item: ItemAgenda, data: string, horaInicio: string, horaFim: string) => {
    setDiaSelecionado(data);
    if (item.agendamentoId && item.origem === 'crm') {
      const agendamentoId = item.agendamentoId;
      setRemarcacoes((atuais) => ({
        ...atuais,
        [agendamentoId]: {
          data_inicio: new Date(`${data}T${horaInicio}:00`).toISOString(),
          data_fim: new Date(`${dataDoFim(data, horaInicio, horaFim)}T${horaFim}:00`).toISOString(),
        },
      }));
      try {
        const atualizado = await enviarEdicao(agendamentoId, { data, horaInicio, horaFim });
        onEventoAtualizado(atualizado);
        return true;
      } catch (error) {
        setToast({ mensagem: error instanceof Error ? error.message : 'Não foi possível reagendar.', erro: true });
        return false;
      } finally {
        setRemarcacoes((atuais) => {
          const copia = { ...atuais };
          delete copia[agendamentoId];
          return copia;
        });
      }
    }
    if (!item.googleId) return false;
    const googleId = item.googleId;
    const calendarId = item.calendarId || 'primary';
    const chave = `${calendarId}|${googleId}`;
    let campos: Record<string, unknown>;
    let otimista: Partial<EventoGoogle>;
    if (item.allDay) {
      const inicioAntigo = parseLocalDate(item.dataChave);
      const fimAntigo = parseLocalDate(item.endRaw || item.dataChave);
      const dias = inicioAntigo && fimAntigo ? Math.max(1, Math.round((fimAntigo.getTime() - inicioAntigo.getTime()) / 86_400_000)) : 1;
      const novoFim = parseLocalDate(data);
      if (novoFim) novoFim.setDate(novoFim.getDate() + dias);
      const dataFim = novoFim ? dataLocalKey(novoFim) : data;
      campos = { diaInteiro: true, data, dataFim };
      otimista = { start: { date: data }, end: { date: dataFim } };
    } else {
      campos = { data, horaInicio, horaFim };
      otimista = {
        start: { dateTime: new Date(`${data}T${horaInicio}:00`).toISOString() },
        end: { dateTime: new Date(`${dataDoFim(data, horaInicio, horaFim)}T${horaFim}:00`).toISOString() },
      };
    }
    setAjustesGoogle((atuais) => ({ ...atuais, [chave]: { ...atuais[chave], ...otimista } }));
    try {
      const { atualizado } = await enviarEdicaoGoogle(googleId, calendarId, campos);
      const base = (eventosGoogle || []).find((evento) => evento.id === googleId && (evento.calendarId || 'primary') === calendarId);
      if (base && atualizado) onEventoGoogleAtualizado({ ...base, ...atualizado });
      return true;
    } catch (error) {
      setToast({ mensagem: error instanceof Error ? error.message : 'Não foi possível mudar o evento.', erro: true });
      return false;
    } finally {
      setAjustesGoogle((atuais) => {
        const copia = { ...atuais };
        delete copia[chave];
        return copia;
      });
    }
  }, [enviarEdicao, enviarEdicaoGoogle, eventosGoogle, onEventoAtualizado, onEventoGoogleAtualizado]);

  const reagendar = useCallback(async (item: ItemAgenda, data: string, horaInicio: string, horaFim: string) => {
    if (!item.agendamentoId && !item.googleId) return;
    const anterior = { data: item.dataChave, horaInicio: item.horarioInicio, horaFim: item.horarioFim };
    const ok = await aplicarReagendamento(item, data, horaInicio, horaFim);
    if (!ok) return;
    const itemMovido: ItemAgenda = item.allDay
      ? item
      : { ...item, dataChave: data, horarioInicio: horaInicio, horarioFim: horaFim };
    const itemMovidoDiaInteiro: ItemAgenda = item.allDay
      ? (() => {
        const inicioAntigo = parseLocalDate(item.dataChave);
        const fimAntigo = parseLocalDate(item.endRaw || item.dataChave);
        const dias = inicioAntigo && fimAntigo ? Math.max(1, Math.round((fimAntigo.getTime() - inicioAntigo.getTime()) / 86_400_000)) : 1;
        const fim = parseLocalDate(data);
        if (fim) fim.setDate(fim.getDate() + dias);
        return { ...item, dataChave: data, endRaw: fim ? dataLocalKey(fim) : data };
      })()
      : itemMovido;
    setToast({
      mensagem: item.allDay
        ? `${item.titulo} movido para ${dataFormatada(data)}.`
        : `${item.titulo} movido para ${dataFormatada(data)} às ${horaInicio}.`,
      erro: false,
      acao: {
        rotulo: 'Desfazer',
        executar: () => {
          void aplicarReagendamento(itemMovidoDiaInteiro, anterior.data, anterior.horaInicio, anterior.horaFim).then((desfeito) => {
            if (desfeito) setToast({ mensagem: 'Mudança desfeita.', erro: false });
          });
        },
      },
    });
  }, [aplicarReagendamento]);

  const abrirEdicao = useCallback((item: ItemAgenda) => {
    if (!item.agendamentoId && item.googleId) {
      setForm({
        ...novoFormulario(item.dataChave, item.horarioInicio || undefined),
        titulo: item.titulo,
        horaInicio: item.horarioInicio || '09:00',
        horaFim: item.horarioFim || '10:00',
        local: item.local,
        descricao: item.descricao,
        categoria: 'Pessoal',
        checklistEquipamentos: [],
        sincronizarGoogle: true,
        edicaoGoogle: { id: item.googleId, calendarId: item.calendarId || 'primary', itemId: item.id },
        diaInteiro: item.allDay,
        dataFim: item.allDay ? item.endRaw : undefined,
        corGoogle: item.corGoogle || '',
        tituloOriginal: item.titulo,
        aplicarEmTodos: false,
        horarioEmTodos: false,
        copiarPara: [],
      });
      setItemChecklistNovo('');
      setConflitoConfirmado(false);
      setEventoDetalhe(null);
      setModalNovo(true);
      return;
    }
    if (!item.agendamentoId) return;
    setForm({
      titulo: item.titulo,
      data: item.dataChave,
      horaInicio: item.horarioInicio || '09:00',
      horaFim: item.horarioFim || '10:00',
      categoria: item.categoria || 'Outro',
      local: item.local,
      descricao: item.descricao,
      sincronizarGoogle: Boolean(item.googleId),
      status: (item.status as StatusAgendamento) || 'confirmado',
      bufferMinutos: item.bufferMinutos,
      checklistEquipamentos: item.checklist,
      observacoesTecnicas: item.observacoesTecnicas,
      equipe: item.equipe,
      edicaoId: item.agendamentoId,
      prioridade: item.prioridade === 'alta' || item.prioridade === 'baixa' ? item.prioridade : 'media',
      tituloOriginal: item.titulo,
      aplicarEmTodos: false,
      copiarPara: [],
    });
    setItemChecklistNovo('');
    setConflitoConfirmado(false);
    setEventoDetalhe(null);
    setModalNovo(true);
  }, []);

  // Eventos com o mesmo nome do que está sendo editado (para mudar todos de uma vez).
  const eventosIguais = useMemo(() => {
    const nome = (form.tituloOriginal || '').trim().toLocaleLowerCase('pt-BR');
    if (!nome || (!form.edicaoGoogle && !form.edicaoId)) return [];
    return itens.filter((item) => {
      if (item.titulo.trim().toLocaleLowerCase('pt-BR') !== nome) return false;
      if (form.edicaoGoogle) return !item.agendamentoId && Boolean(item.googleId) && item.id !== form.edicaoGoogle.itemId;
      return Boolean(item.agendamentoId) && item.origem === 'crm' && item.agendamentoId !== form.edicaoId;
    });
  }, [itens, form.tituloOriginal, form.edicaoGoogle, form.edicaoId]);

  /** Roda tarefas com no máximo 4 ao mesmo tempo. */
  const emLotes = useCallback(async <T,>(lista: T[], tarefa: (item: T) => Promise<void>) => {
    let falhas = 0;
    for (let indice = 0; indice < lista.length; indice += 4) {
      const resultados = await Promise.allSettled(lista.slice(indice, indice + 4).map(tarefa));
      falhas += resultados.filter((resultado) => resultado.status === 'rejected').length;
    }
    return falhas;
  }, []);

  /** Cria cópias de um agendamento do CRM nos dias escolhidos. */
  const criarCopiasCRM = useCallback(async (dias: string[]) => {
    let criadas = 0;
    const falhas = await emLotes(dias, async (dia) => {
      const response = await fetch('/api/google/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titulo: form.titulo,
          data: dia,
          horaInicio: form.horaInicio,
          horaFim: form.horaFim,
          local: form.local,
          categoria: form.categoria,
          descricao: form.descricao,
          observacoesTecnicas: form.observacoesTecnicas,
          sincronizarGoogle: form.sincronizarGoogle && conectadoGoogle,
          ignorarGoogleSeDesconectado: true,
          prioridade: form.prioridade,
          status: form.status,
          bufferMinutos: form.bufferMinutos,
          checklistEquipamentos: form.checklistEquipamentos,
          equipe: form.equipe,
          salvarNoCRM: true,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Maceio',
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Falha ao copiar.');
      onEventoCriado(result.evento as EventoGoogle | null, result.agendamento as AgendamentoCRM | null);
      criadas += 1;
    });
    return { criadas, falhas };
  }, [conectadoGoogle, emLotes, form, onEventoCriado]);

  const salvarEvento = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (conflitos.length && !conflitoConfirmado) return;
    setSalvando(true);
    if (form.edicaoGoogle) {
      const { id, calendarId, itemId } = form.edicaoGoogle;
      const itemAtual = itens.find((item) => item.id === itemId);
      const campos: Record<string, unknown> = {
        titulo: form.titulo,
        local: form.local,
        descricao: form.descricao,
        colorId: form.corGoogle || '',
      };
      if (form.diaInteiro) {
        const mudouDia = !itemAtual || itemAtual.dataChave !== form.data || !itemAtual.allDay;
        if (mudouDia) {
          const inicioAntigo = itemAtual ? parseLocalDate(itemAtual.dataChave) : null;
          const fimAntigo = itemAtual ? parseLocalDate(itemAtual.endRaw || itemAtual.dataChave) : null;
          const dias = itemAtual?.allDay && inicioAntigo && fimAntigo ? Math.max(1, Math.round((fimAntigo.getTime() - inicioAntigo.getTime()) / 86_400_000)) : 1;
          const fim = parseLocalDate(form.data);
          if (fim) fim.setDate(fim.getDate() + dias);
          Object.assign(campos, { diaInteiro: true, data: form.data, dataFim: fim ? dataLocalKey(fim) : undefined });
        }
      } else {
        Object.assign(campos, { data: form.data, horaInicio: form.horaInicio, horaFim: form.horaFim });
      }
      if (form.aplicarEmTodos) campos.aplicarNaSerie = true;
      if (form.horarioEmTodos) {
        campos.horarioNaSerie = true;
        // Garante que o horário vá junto mesmo se este evento não mudou.
        if (form.diaInteiro) Object.assign(campos, { diaInteiro: true, data: form.data });
        else Object.assign(campos, { data: form.data, horaInicio: form.horaInicio, horaFim: form.horaFim });
      }
      if (form.copiarPara.length) campos.copiarPara = form.copiarPara;
      try {
        const { atualizado, serieId, criados } = await enviarEdicaoGoogle(id, calendarId, campos);
        const listaGoogle = eventosGoogle || [];
        const base = listaGoogle.find((evento) => evento.id === id && (evento.calendarId || 'primary') === calendarId);
        if (base && atualizado) onEventoGoogleAtualizado({ ...base, ...atualizado });
        const novaCor = form.corGoogle || undefined;
        let alterados = 0;
        let falhas = 0;
        if (form.aplicarEmTodos) {
          // Repetições da mesma série já mudaram no Google; só atualiza a tela.
          const daSerie = serieId ? listaGoogle.filter((evento) => evento.id !== id && evento.id.startsWith(`${serieId}_`)) : [];
          daSerie.forEach((evento) => onEventoGoogleAtualizado({ ...evento, colorId: novaCor }));
          const idsSerie = new Set(daSerie.map((evento) => evento.id));
          const outros = eventosIguais.filter((item) => item.googleId && !idsSerie.has(item.googleId));
          falhas = await emLotes(outros, async (item) => {
            const resposta = await enviarEdicaoGoogle(item.googleId as string, item.calendarId || 'primary', { colorId: form.corGoogle || '' });
            const original = listaGoogle.find((evento) => evento.id === item.googleId && (evento.calendarId || 'primary') === (item.calendarId || 'primary'));
            if (original) onEventoGoogleAtualizado({ ...original, ...(resposta.atualizado || {}), colorId: novaCor });
          });
          alterados = daSerie.length + outros.length - falhas;
        }
        let horariosAlterados = 0;
        if (form.horarioEmTodos) {
          const prefixoSerie = serieId ? `${serieId}_` : null;
          const outros = eventosIguais.filter((item) => item.googleId && !(prefixoSerie && item.googleId.startsWith(prefixoSerie)));
          const falhasHorario = await emLotes(outros, async (item) => {
            const camposHorario = form.diaInteiro
              ? { diaInteiro: true, data: item.dataChave }
              : { data: item.dataChave, horaInicio: form.horaInicio, horaFim: form.horaFim };
            const resposta = await enviarEdicaoGoogle(item.googleId as string, item.calendarId || 'primary', camposHorario);
            const original = listaGoogle.find((evento) => evento.id === item.googleId && (evento.calendarId || 'primary') === (item.calendarId || 'primary'));
            if (original && resposta.atualizado) onEventoGoogleAtualizado({ ...original, ...resposta.atualizado });
          });
          falhas += falhasHorario;
          horariosAlterados = outros.length - falhasHorario;
          // As repetições de uma série mudam de identificação no Google: recarrega a agenda.
          if (serieId) void onSincronizar();
        }
        criados.forEach((evento) => onEventoCriado({
          ...evento,
          calendarId,
          calendarNome: base?.calendarNome || 'Google Calendar',
          ...(base?.calendarCor ? { calendarCor: base.calendarCor } : {}),
          origem: 'google',
        }, null));
        navegarPara(form.data);
        setModalNovo(false);
        setForm(novoFormulario());
        const partes = ['Evento atualizado no Google Agenda.'];
        if (form.aplicarEmTodos) partes.push(`Cor aplicada em mais ${plural(alterados, 'evento', 'eventos')}${serieId ? ' e nas próximas repetições' : ''}.`);
        if (form.horarioEmTodos) partes.push(`${form.diaInteiro ? 'Dia inteiro' : `Horário ${form.horaInicio}–${form.horaFim}`} aplicado em mais ${plural(horariosAlterados, 'evento', 'eventos')}${serieId ? ' e em toda a série' : ''}.`);
        if (criados.length) partes.push(`${plural(criados.length, 'cópia criada', 'cópias criadas')}.`);
        if (falhas) partes.push(`${falhas} não puderam ser alterados.`);
        setToast({ mensagem: partes.join(' '), erro: falhas > 0 });
      } catch (error) {
        setToast({ mensagem: error instanceof Error ? error.message : 'Erro ao atualizar o evento.', erro: true });
      } finally {
        setSalvando(false);
      }
      return;
    }
    if (form.edicaoId) {
      try {
        const atualizado = await enviarEdicao(form.edicaoId, {
          titulo: form.titulo,
          data: form.data,
          horaInicio: form.horaInicio,
          horaFim: form.horaFim,
          local: form.local,
          categoria: form.categoria,
          observacoesTecnicas: form.observacoesTecnicas,
          status: form.status,
          prioridade: form.prioridade,
          bufferMinutos: form.bufferMinutos,
          checklistEquipamentos: form.checklistEquipamentos,
          equipe: form.equipe,
        });
        onEventoAtualizado(atualizado);
        let alterados = 0;
        let falhas = 0;
        if (form.aplicarEmTodos && eventosIguais.length) {
          falhas = await emLotes(eventosIguais, async (item) => {
            const outro = await enviarEdicao(item.agendamentoId as string, { prioridade: form.prioridade, categoria: form.categoria });
            onEventoAtualizado(outro);
          });
          alterados = eventosIguais.length - falhas;
        }
        const copias = form.copiarPara.length ? await criarCopiasCRM(form.copiarPara) : { criadas: 0, falhas: 0 };
        navegarPara(form.data);
        setModalNovo(false);
        setForm(novoFormulario());
        const partes = ['Agendamento atualizado.'];
        if (form.aplicarEmTodos) partes.push(`Prioridade e tipo aplicados em mais ${plural(alterados, 'agendamento', 'agendamentos')}.`);
        if (copias.criadas) partes.push(`${plural(copias.criadas, 'cópia criada', 'cópias criadas')}.`);
        if (falhas + copias.falhas) partes.push(`${falhas + copias.falhas} falharam.`);
        setToast({ mensagem: partes.join(' '), erro: falhas + copias.falhas > 0 });
      } catch (error) {
        setToast({ mensagem: error instanceof Error ? error.message : 'Erro ao atualizar agendamento.', erro: true });
      } finally {
        setSalvando(false);
      }
      return;
    }
    const optimisticId = `temp-${Date.now()}`;
    const optimisticAppointment: AgendamentoCRM = {
      id: optimisticId,
      titulo: form.titulo,
      tipo_trabalho: form.categoria,
      data_inicio: new Date(`${form.data}T${form.horaInicio}:00`).toISOString(),
      data_fim: new Date(`${dataDoFim(form.data, form.horaInicio, form.horaFim)}T${form.horaFim}:00`).toISOString(),
      localizacao: form.local,
      descricao: form.descricao,
      prioridade: form.prioridade,
      status: form.status,
      checklist_equipamentos: form.checklistEquipamentos,
      equipe: form.equipe,
      observacoes_tecnicas: form.observacoesTecnicas,
      buffer_minutos: form.bufferMinutos,
    };
    onEventoCriado(null, optimisticAppointment, optimisticId);
    setDiaSelecionado(form.data);
    setMesManual({
      ano: Number(form.data.slice(0, 4)),
      mes: Number(form.data.slice(5, 7)) - 1,
    });
    try {
      const response = await fetch('/api/google/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titulo: form.titulo,
          data: form.data,
          horaInicio: form.horaInicio,
          horaFim: form.horaFim,
          local: form.local,
          categoria: form.categoria,
          descricao: form.descricao,
          observacoesTecnicas: form.observacoesTecnicas,
          sincronizarGoogle: form.sincronizarGoogle && conectadoGoogle,
          ignorarGoogleSeDesconectado: true,
          prioridade: form.prioridade,
          status: form.status,
          bufferMinutos: form.bufferMinutos,
          checklistEquipamentos: form.checklistEquipamentos,
          equipe: form.equipe,
          salvarNoCRM: true,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Maceio',
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar o agendamento.');

      const evento = result.evento as EventoGoogle | null;
      const agendamento = result.agendamento as AgendamentoCRM | null;
      onEventoCriado(evento, agendamento, optimisticId);
      const copias = form.copiarPara.length ? await criarCopiasCRM(form.copiarPara) : { criadas: 0, falhas: 0 };
      setModalNovo(false);
      setForm(novoFormulario());
      setToast({
        mensagem: `${evento ? 'Agendamento salvo e sincronizado com o Google Agenda.' : 'Agendamento salvo no CRM.'}${copias.criadas ? ` ${plural(copias.criadas, 'cópia criada', 'cópias criadas')}.` : ''}${copias.falhas ? ` ${copias.falhas} cópias falharam.` : ''}`,
        erro: copias.falhas > 0,
      });
    } catch (error) {
      onEventoCriado(null, null, optimisticId);
      setToast({
        mensagem: error instanceof Error ? error.message : 'Erro ao salvar agendamento.',
        erro: true,
      });
    } finally {
      setSalvando(false);
    }
  }, [
    conectadoGoogle,
    conflitoConfirmado,
    conflitos.length,
    criarCopiasCRM,
    emLotes,
    enviarEdicao,
    enviarEdicaoGoogle,
    eventosGoogle,
    eventosIguais,
    form,
    itens,
    navegarPara,
    onEventoAtualizado,
    onEventoCriado,
    onEventoGoogleAtualizado,
    onSincronizar,
    setMesManual,
  ]);

  const excluirEvento = useCallback(async (item: ItemAgenda) => {
    const aviso = item.googleId
      ? 'Ele também sai do seu Google Agenda e não dá para desfazer.'
      : 'Não dá para desfazer.';
    if (!(await confirmar({ titulo: `Excluir "${item.titulo}"?`, texto: aviso, botao: 'Excluir' }))) return;
    setExcluindo(true);
    setEventosOcultosOptimistas((atuais) => new Set(atuais).add(item.id));
    try {
      const params = new URLSearchParams();
      params.set('id', item.googleId || item.id);
      if (item.agendamentoId) params.set('agendamentoId', item.agendamentoId);
      if (item.googleId) params.set('calendarId', item.calendarId || 'primary');
      const response = await fetch(`/api/google/events?${params}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível excluir o evento.');

      onEventoExcluido(item.googleId || item.id, item.agendamentoId, item.calendarId);
      setEventosOcultosOptimistas((atuais) => {
        const updated = new Set(atuais);
        updated.delete(item.id);
        return updated;
      });
      if (eventoDetalhe?.id === item.id) setEventoDetalhe(null);
      setEventoExpandido(null);
      setToast({ mensagem: 'Agendamento excluído.', erro: false });
    } catch (error) {
      setEventosOcultosOptimistas((atuais) => {
        const updated = new Set(atuais);
        updated.delete(item.id);
        return updated;
      });
      setToast({
        mensagem: error instanceof Error ? error.message : 'Erro ao excluir evento.',
        erro: true,
      });
    } finally {
      setExcluindo(false);
    }
  }, [confirmar, eventoDetalhe, onEventoExcluido]);

  const atualizarStatus = useCallback(async (item: ItemAgenda, status: StatusAgendamento) => {
    const agendamentoId = item.agendamentoId;
    if (!agendamentoId) return;
    const statusAnterior = item.status;
    setStatusOptimista((atual) => ({ ...atual, [agendamentoId]: status }));
    setEventoDetalhe({ ...item, status });
    setAtualizandoStatus(true);
    try {
      const response = await fetch('/api/google/events', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agendamentoId, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível atualizar o status.');
      const updated = result.agendamento as AgendamentoCRM;
      onEventoAtualizado(updated);
      setStatusOptimista((atual) => {
        const copy = { ...atual };
        delete copy[agendamentoId];
        return copy;
      });
      setToast({ mensagem: `Status atualizado: ${statusTexto(status)}.`, erro: false });
    } catch (error) {
      setStatusOptimista((atual) => {
        const copy = { ...atual };
        delete copy[agendamentoId];
        return copy;
      });
      setEventoDetalhe({ ...item, status: statusAnterior });
      setToast({
        mensagem: error instanceof Error ? error.message : 'Erro ao atualizar o status.',
        erro: true,
      });
    } finally {
      setAtualizandoStatus(false);
    }
  }, [onEventoAtualizado]);

  const addChecklistItem = useCallback(() => {
    const value = itemChecklistNovo.trim();
    if (!value || form.checklistEquipamentos.includes(value)) return;
    setForm({ ...form, checklistEquipamentos: [...form.checklistEquipamentos, value] });
    setItemChecklistNovo('');
  }, [form, itemChecklistNovo]);

  const preReservasPendentes = useMemo(() => {
    if (!hoje) return [];
    const referencia = (parseLocalDate(hoje)?.getTime() ?? 0) + 12 * 60 * 60_000;
    const limite = referencia - 3 * 24 * 60 * 60_000;
    return itens
      .filter((item) => item.origem === 'crm' && item.status === 'pre_reserva' && item.dataChave >= hoje)
      .map((item) => {
        const criado = item.criadoEm ? new Date(item.criadoEm).getTime() : Number.NaN;
        const diasAteEvento = Math.round(((parseLocalDate(item.dataChave)?.getTime() ?? 0) - (parseLocalDate(hoje)?.getTime() ?? 0)) / 86_400_000);
        const diasParado = Number.isFinite(criado) ? Math.floor((referencia - criado) / 86_400_000) : null;
        return { item, diasAteEvento, diasParado, parado: Number.isFinite(criado) && criado < limite };
      })
      .filter((registro) => registro.parado || registro.diasAteEvento <= 15)
      .sort((a, b) => a.diasAteEvento - b.diasAteEvento);
  }, [itens, hoje]);
  const [alertaPreReservaAberto, setAlertaPreReservaAberto] = useState(true);

  const googleConectado = statusConexaoGoogle === 'conectado' && conectadoGoogle;

  return (
    <section className="obs-card relative mx-auto w-full max-w-7xl overflow-visible rounded-3xl border text-texto max-lg:overflow-x-hidden">
      <header className="obs-hero space-y-3 rounded-t-3xl border-0 border-b p-3.5 text-texto sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-linha bg-superficie-suave text-texto-suave"><Calendar className="h-4 w-4" /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold tracking-tight sm:text-xl">Agenda</h2>
              <p className="hidden text-xs text-texto-suave sm:block">Trabalhos, compromissos pessoais e disponibilidade em um só lugar.</p>
            </div>
          </div>
          {googleConectado ? (
            <button type="button" onClick={() => void sincronizarAgora()} title={mensagemConexaoGoogle || 'Sincronizar agora'} className="inline-flex min-h-9 max-w-[60%] items-center gap-1.5 truncate rounded-full border border-sucesso/50 bg-superficie px-3 text-xs font-semibold text-sucesso transition hover:bg-superficie-suave">
              <span className="relative flex h-2 w-2 shrink-0"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primaria opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-primaria" /></span>
              <span className="truncate"><span className="sm:hidden">Google</span><span className="hidden sm:inline">Google · {totalEventosGoogle} eventos · {horaUltimaSincronizacao(ultimaSincronizacao)}</span></span>
            </button>
          ) : (
            <a href="/api/google/auth" title={mensagemConexaoGoogle || 'Reconectar Google Calendar'} className="inline-flex min-h-9 max-w-[60%] items-center gap-1.5 truncate rounded-full border border-destaque bg-destaque/30 px-3 text-xs font-semibold text-texto-destaque transition hover:bg-destaque/40">
              <span className={`h-2 w-2 shrink-0 rounded-full ${statusConexaoGoogle === 'erro_api' || statusConexaoGoogle === 'token_expirado' ? 'bg-alerta' : 'bg-destaque'}`} />
              <span className="truncate">
                <span className="sm:hidden">Reconectar Google</span>
                <span className="hidden sm:inline">{statusConexaoGoogle === 'token_expirado' ? 'Google expirou · clique para reconectar' : statusConexaoGoogle === 'erro_api' ? 'Erro no Google · clique para reconectar' : 'Google Agenda opcional · clique para conectar'}</span>
              </span>
            </a>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label className="relative block min-w-0 flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" />
            <input
              type="search"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Buscar cliente, tipo ou local..."
              aria-label="Buscar agendamentos"
              className="min-h-11 w-full rounded-xl border border-linha bg-superficie-suave py-2.5 pl-10 pr-3 text-base text-texto placeholder:text-texto-suave focus:border-primaria/70 focus:outline-none sm:text-sm"
            />
          </label>
          <button
            type="button"
            onClick={() => void sincronizarAgora()}
            disabled={sincronizando}
            aria-label="Sincronizar"
            className={`flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-all duration-200 active:scale-95 disabled:opacity-50 ${
              sincronizacaoConcluida ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha bg-superficie-suave hover:bg-linha/50'
            }`}
          >
            {sincronizando ? <RefreshCw className="h-4 w-4 animate-spin" /> : sincronizacaoConcluida ? <Check className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
            <span className="hidden md:inline">{sincronizando ? 'Sincronizando...' : sincronizacaoConcluida ? 'Sincronizado' : 'Sincronizar'}</span>
          </button>
          <button
            type="button"
            onClick={() => setLembretesAbertos(true)}
            title="Lembretes no celular (WhatsApp)"
            aria-label="Lembretes no celular"
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-linha bg-superficie-suave px-3 text-sm font-semibold transition hover:bg-linha/50 active:scale-95"
          >
            <BellRing className="h-4 w-4" />
            <span className="hidden md:inline">Lembretes</span>
          </button>
          <a href="/api/google/auth" title="Conectar ou reconectar Google Agenda" aria-label="Conectar ou reconectar Google Agenda" className="hidden h-11 w-11 items-center justify-center rounded-xl border border-linha bg-superficie-suave transition hover:bg-linha/50 sm:flex">
            <Settings className="h-4 w-4" />
          </a>
          <button
            ref={botaoNovoRef}
            type="button"
            onClick={() => abrirNovoEvento()}
            className="flex min-h-11 items-center gap-1.5 rounded-xl bg-primaria px-3.5 text-sm font-semibold text-texto-sobre-primaria transition hover:bg-primaria/90 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Novo
          </button>
        </div>

        <div className="flex min-w-0 items-center gap-3">
          <div role="tablist" aria-label="Filtrar por origem" className="relative flex rounded-xl border border-linha bg-superficie-suave p-1">
            {([
              ['todos', 'Todos'],
              ['trabalho', 'Trabalho'],
              ['pessoal', 'Pessoal'],
            ] as const).map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={filtroOrigem === value} onClick={() => setFiltroOrigem(value)} className={`relative min-h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${filtroOrigem === value ? 'text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
                {filtroOrigem === value && <SlidingTabIndicator layoutId="agenda-filtro-origem" className="rounded-lg bg-primaria" />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
          {busca && <span className="truncate text-xs text-texto-suave">{itensFiltrados.length} resultado(s)</span>}
        </div>

        <AnimatePresence initial={false}>
          {preReservasPendentes.length > 0 && alertaPreReservaAberto && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
              className="overflow-hidden"
            >
              <div className="rounded-2xl border border-destaque bg-destaque/30 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-center gap-2 text-xs font-semibold text-texto-destaque">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {preReservasPendentes.length === 1 ? '1 pré-reserva esperando confirmação' : `${preReservasPendentes.length} pré-reservas esperando confirmação`}
                  </p>
                  <button type="button" onClick={() => setAlertaPreReservaAberto(false)} aria-label="Esconder aviso" className="flex h-7 w-7 items-center justify-center rounded-lg text-texto-suave hover:bg-superficie-suave"><X className="h-3.5 w-3.5" /></button>
                </div>
                <ul className="mt-2 flex gap-2 overflow-x-auto pb-1 scrollbar-subtle">
                  {preReservasPendentes.slice(0, 6).map(({ item, diasAteEvento, diasParado }) => (
                    <li key={item.id} className="shrink-0">
                      <button type="button" onClick={() => abrirDetalhe(item)} className="flex min-w-48 flex-col rounded-xl border border-linha bg-superficie px-3 py-2 text-left transition hover:border-destaque">
                        <span className="truncate text-xs font-semibold text-texto">{item.titulo}</span>
                        <span className="text-xs text-texto-suave">
                          {diasAteEvento <= 0 ? 'É hoje' : diasAteEvento === 1 ? 'Amanhã' : `Em ${diasAteEvento} dias`}
                          {diasParado !== null && diasParado >= 3 ? ` · parada há ${diasParado} dias` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <div className="p-0 sm:p-0">
        <AgendaWorkspace
          items={itensFiltrados}
          allItems={itens}
          selectedDate={dataPainel}
          visibleMonth={mesAtual ? `${mesAtual.ano}-${String(mesAtual.mes + 1).padStart(2, '0')}` : hoje.slice(0, 7)}
          today={hoje}
          loading={carregandoDados}
          onSelectDate={abrirDia}
          onNavigateDate={navegarPara}
          onMoveMonth={mudarMes}
          onToday={irParaHoje}
          onCreate={abrirNovoEvento}
          onEventClick={abrirDetalhe}
          onShowDay={(chave) => { setDiaSelecionado(chave); setEventoExpandido(null); setDiaModal(chave); }}
          onReschedule={(item, data, horaInicio, horaFim) => void reagendar(item, data, horaInicio, horaFim)}
        />
      </div>

      <AnimatePresence>
        {!modalNovo && !eventoDetalhe && !captacaoDetalhe && !diaModal && !botaoNovoVisivel && (
          <motion.button
            key="agenda-fab"
            type="button"
            onClick={() => abrirNovoEvento(dataPainel || undefined)}
            aria-label="Criar novo agendamento"
            initial={{ opacity: 0, scale: 0.6, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, y: 12 }}
            whileTap={{ scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primaria text-texto-sobre-primaria lg:hidden"
          >
            <Plus className="h-6 w-6" />
          </motion.button>
        )}
      </AnimatePresence>

      <LembretesAgenda open={lembretesAbertos} onClose={() => setLembretesAbertos(false)} telefoneSugerido={telefoneLembretes} />

      <ObsidianSheet open={Boolean(diaModal)} onClose={fecharDia} zClassName="z-50" className="max-w-2xl sm:max-w-lg" labelledBy="agenda-day-title">
        {diaModal && (
          <>
            <header className="flex items-start justify-between gap-4 border-b border-linha bg-superficie-suave px-5 pb-4 pt-5 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.02em] text-sucesso">Agenda do dia</p>
                <h3 id="agenda-day-title" className="mt-1 text-lg font-bold leading-tight first-letter:uppercase sm:text-xl">{dataPorExtenso(dataDoModal)}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex rounded-full bg-superficie px-2.5 py-1 text-xs font-semibold text-sucesso border-sucesso/50 border">
                    {eventosDoDia.length} {eventosDoDia.length === 1 ? 'evento' : 'eventos'}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${disponibilidadeDia === 'livre' ? 'border border-sucesso/50 bg-superficie text-sucesso' : disponibilidadeDia === 'ocupado' ? 'bg-superficie text-aviso border border-aviso/40' : 'bg-superficie text-alerta border-alerta/40 border'}`}>
                    <i className={`h-1.5 w-1.5 rounded-full ${disponibilidadeDia === 'livre' ? 'bg-primaria' : disponibilidadeDia === 'ocupado' ? 'bg-aviso' : 'bg-alerta'}`} />
                    {disponibilidadeDia === 'livre' ? 'Livre' : disponibilidadeDia === 'ocupado' ? 'Parcialmente ocupado' : 'Dia lotado'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-texto-suave">
                  {eventosDoDia.filter((item) => item.origem === 'crm').length} trabalhos · {eventosDoDia.filter((item) => item.origem === 'google').length} pessoais
                  {eventosDoDia.some((item) => item.origem === 'captacao') ? ` · ${eventosDoDia.filter((item) => item.origem === 'captacao').length} captação(ões)` : ''}
                  {slotsLivres.length > 0 ? ` · Livre ${slotsLivres.slice(0, 2).map((slot) => `${horaTimestamp(slot.inicio)}–${horaTimestamp(slot.fim)}`).join(', ')}` : ' · Sem janela livre de 1h entre 08:00 e 22:00'}
                </p>
              </div>
              <button type="button" onClick={(event) => { event.stopPropagation(); fecharDia(); }} aria-label="Fechar agenda do dia" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-texto-suave transition hover:bg-superficie-suave hover:text-texto">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
              {eventosDoDia.length === 0 ? (
                carregandoDados ? (
                  <div role="status" aria-label="Carregando eventos do dia" className="space-y-3">
                    {[0, 1, 2].map((skeleton) => <div key={skeleton} className="crm-skeleton-block h-20 rounded-xl" />)}
                  </div>
                ) : (
                  <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-linha bg-superficie px-5 text-center">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-superficie-suave text-texto-suave"><Calendar className="h-5 w-5" /></span>
                    <p className="font-semibold text-texto">
                      {todosEventosDoDiaModal.length === 0 ? 'Dia livre para novos trabalhos' : 'Nenhum evento corresponde aos filtros atuais'}
                    </p>
                    <p className="mt-1 text-sm text-texto-suave">
                      {todosEventosDoDiaModal.length === 0 ? 'Aproveite para reservar este horário na sua agenda.' : 'Altere os filtros para ver os compromissos deste dia.'}
                    </p>
                    {todosEventosDoDiaModal.length === 0 && (
                      <button type="button" onClick={() => abrirNovoEvento(dataDoModal)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria shadow-cartao transition hover:-translate-y-0.5 hover:bg-primaria/90">
                        <Plus className="h-4 w-4" /> Agendar para este dia
                      </button>
                    )}
                  </div>
                )
              ) : (
                <ol className="space-y-3">
                  {eventosDoDia.map((item, index) => {
                    const expanded = eventoExpandido === item.id;
                    return (
                      <li key={item.id} className="agenda-event-enter" style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
                        <article className={`overflow-hidden rounded-xl border border-linha obs-card transition-shadow hover:shadow-cartao ${item.status === 'pre_reserva' ? 'border-dashed' : ''}`} style={{ borderLeftWidth: 4, borderLeftColor: corEvento(item) }}>
                          <button type="button" aria-expanded={expanded} onClick={() => setEventoExpandido(expanded ? null : item.id)} className="flex w-full items-center gap-3 px-3 py-3.5 text-left sm:px-4">
                            <span className="w-[5.2rem] shrink-0 text-sm font-extrabold tabular-nums text-sucesso sm:w-24">{item.horario}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="block truncate text-sm font-bold text-texto">{item.titulo}</span>
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-texto-suave">
                                <span className="font-semibold text-texto-suave">{tipoEventoAgenda(item).rotulo}</span>
                                {item.status && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(item.status)}`}>{statusTexto(item.status)}</span>}
                                {item.local && <><span>·</span><span className="inline-flex min-w-0 items-center gap-1 truncate"><MapPin className="h-3 w-3 shrink-0" />{item.local}</span></>}
                              </span>
                            </span>
                            <ChevronDown className={`h-4 w-4 shrink-0 text-texto-suave transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
                          </button>
                          <AnimatePresence initial={false}>
                            {expanded && (
                              <motion.div
                                key="detalhe"
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                                className="overflow-hidden"
                              >
                            <div className="space-y-3 border-t border-linha bg-superficie px-4 py-3 sm:ml-[6.2rem] sm:px-4">
                              {item.descricao && <p className="whitespace-pre-wrap text-sm leading-relaxed text-texto">{item.descricao}</p>}
                              {item.observacoesTecnicas && <p className="whitespace-pre-wrap text-sm leading-relaxed text-texto-suave"><strong>Call sheet:</strong> {item.observacoesTecnicas}</p>}
                              <div className="flex flex-wrap items-center gap-2">
                                {item.link && <a href={item.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-linha obs-card px-3 py-2 text-xs font-semibold text-texto transition hover:border-sucesso hover:text-sucesso"><ExternalLink className="h-3.5 w-3.5" />Abrir no Google Calendar</a>}
                                <button type="button" onClick={() => abrirDetalhe(item)} className="rounded-lg border border-linha obs-card px-3 py-2 text-xs font-semibold text-texto hover:border-sucesso">{item.origem === 'captacao' ? 'Ver captação' : 'Ver detalhes'}</button>
                                {item.origem !== 'captacao' && <button type="button" onClick={() => void excluirEvento(item)} disabled={excluindo} className="inline-flex items-center gap-1.5 rounded-lg border border-alerta/25 obs-card px-3 py-2 text-xs font-semibold text-alerta transition hover:bg-superficie-suave disabled:opacity-60">
                                  {excluindo ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Excluir
                                </button>}
                              </div>
                            </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </article>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <footer className="sticky bottom-0 border-t border-linha bg-superficie p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
              <button type="button" onClick={() => abrirNovoEvento(dataDoModal)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 py-3 text-sm font-semibold text-texto-sobre-primaria transition hover:bg-primaria/90 active:scale-[0.98]">
                <Plus className="h-4 w-4" /> Novo evento neste dia
              </button>
            </footer>
          </>
        )}
      </ObsidianSheet>

      <ObsidianSheet open={modalNovo} onClose={() => setModalNovo(false)} as="form" onSubmit={salvarEvento} className="max-w-2xl">
        {modalNovo && (
          <>
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-linha obs-card px-4 py-4 sm:px-6">
              <div>
                <h3 className="text-lg font-bold">{form.edicaoGoogle ? 'Editar evento do Google' : form.edicaoId ? 'Editar agendamento' : 'Novo agendamento'}</h3>
                <p className="text-xs text-texto-suave">{form.edicaoGoogle ? 'As mudanças vão direto para o seu Google Agenda.' : 'Organize horário, classificação e produção.'}</p>
              </div>
              <button type="button" onClick={(event) => { event.stopPropagation(); setModalNovo(false); }} aria-label="Fechar" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-texto-suave hover:bg-superficie-suave">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
              <section className="space-y-3 rounded-2xl border border-linha p-4">
                <div>
                  <h4 className="text-sm font-bold text-texto">1. Quando &amp; o quê</h4>
                  <p className="mt-0.5 text-xs text-texto-suave">Defina o compromisso e o horário previsto.</p>
                </div>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Título</span>
                  <input required value={form.titulo} onChange={(event) => setForm({ ...form, titulo: event.target.value })} className="min-h-11 w-full rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                </label>
                {form.edicaoGoogle && (
                  <div className="relative grid grid-cols-2 gap-1 rounded-xl border border-linha bg-superficie-suave p-1" role="radiogroup" aria-label="Tipo de horário">
                    {([[true, 'Dia inteiro'], [false, 'Com horário']] as const).map(([valor, rotulo]) => {
                      const ativo = Boolean(form.diaInteiro) === valor;
                      return (
                        <button
                          key={rotulo}
                          type="button"
                          role="radio"
                          aria-checked={ativo}
                          onClick={() => { setForm({ ...form, diaInteiro: valor }); setConflitoConfirmado(false); }}
                          className={`relative min-h-10 rounded-lg text-sm font-semibold transition-colors ${ativo ? 'text-texto-sobre-primaria' : 'text-texto hover:text-texto'}`}
                        >
                          {ativo && <motion.span layoutId="form-tipo-horario" className="absolute inset-0 rounded-lg bg-primaria" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                          <span className="relative inline-flex items-center gap-1.5">{valor ? <Calendar className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}{rotulo}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className={`grid grid-cols-1 gap-3 ${form.diaInteiro ? '' : 'sm:grid-cols-3'}`}>
                  <label className="space-y-1 text-sm font-medium">
                    <span>{form.diaInteiro ? 'Dia' : 'Data'}</span>
                    <input required type="date" value={form.data} onChange={(event) => { setForm({ ...form, data: event.target.value }); setConflitoConfirmado(false); }} className="min-h-11 w-full rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                  </label>
                  {!form.diaInteiro && <label className="space-y-1 text-sm font-medium">
                    <span>Hora de início</span>
                    <input required type="time" value={form.horaInicio} onChange={(event) => { setForm({ ...form, horaInicio: event.target.value }); setConflitoConfirmado(false); }} className="min-h-11 w-full rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                  </label>}
                  {!form.diaInteiro && <label className="space-y-1 text-sm font-medium">
                    <span>Hora de fim</span>
                    <input required type="time" value={form.horaFim} onChange={(event) => { setForm({ ...form, horaFim: event.target.value }); setConflitoConfirmado(false); }} className="min-h-11 w-full rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                  </label>}
                </div>
                {!form.edicaoGoogle && <p className="text-xs text-texto-suave">Inclua a margem de deslocamento e montagem para visualizar o tempo protegido antes e depois do evento.</p>}
                {conflitos.length > 0 && (
                  <div className="rounded-xl border border-aviso/30 bg-superficie p-3 text-sm text-aviso">
                    <p className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="h-4 w-4" />
                      {form.bufferMinutos > 0
                        ? `Conflito de horário detectado (considerando a margem de deslocamento de ${form.bufferMinutos} min)`
                        : 'Conflito de horário detectado'}
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs">{conflitos.map((item) => <li key={item.id}>• {item.titulo} ({item.origem === 'google' ? 'Pessoal / Google' : item.categoria}) — {item.horario}</li>)}</ul>
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={conflitoConfirmado} onChange={(event) => setConflitoConfirmado(event.target.checked)} className="accent-primaria" />Entendi o conflito e quero continuar mesmo assim</label>
                  </div>
                )}
              </section>

              {form.edicaoGoogle ? (
                <section className="space-y-3 rounded-2xl border border-linha p-4">
                  <div>
                    <h4 className="text-sm font-bold text-texto">2. Cor e destaque</h4>
                    <p className="mt-0.5 text-xs text-texto-suave">A cor aparece aqui e no Google Agenda. Tomate (vermelho) marca prioridade alta.</p>
                  </div>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cor do evento">
                    <button type="button" role="radio" aria-checked={!form.corGoogle} onClick={() => setForm({ ...form, corGoogle: '' })} className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition ${!form.corGoogle ? 'border border-sucesso/50 bg-superficie text-sucesso' : 'border-linha text-texto-suave hover:text-texto'}`}>Automática</button>
                    {Object.entries(CORES_GOOGLE).map(([id, cor]) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={form.corGoogle === id}
                        aria-label={cor.nome}
                        title={id === '11' ? `${cor.nome} (prioridade alta)` : cor.nome}
                        onClick={() => setForm({ ...form, corGoogle: id })}
                        className={`relative flex h-9 w-9 items-center justify-center rounded-full transition ${form.corGoogle === id ? 'ring-2 ring-superficie ring-offset-2 ring-offset-fundo' : 'hover:scale-110'}`}
                        style={{ backgroundColor: cor.cor }}
                      >
                        {id === '11' && <span className="text-xs font-black text-texto">!</span>}
                        {form.corGoogle === id && id !== '11' && <Check className="h-4 w-4 text-texto" />}
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
              <section className="space-y-3 rounded-2xl border border-linha p-4">
                <div>
                  <h4 className="text-sm font-bold text-texto">2. Classificação</h4>
                  <p className="mt-0.5 text-xs text-texto-suave">Tipo e status ajudam a organizar sua agenda.</p>
                </div>
                <div className="space-y-1.5">
                  <span className="text-sm font-medium">Prioridade</span>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Prioridade">
                    {([['alta', 'Alta', 'border-alerta bg-superficie text-alerta'], ['media', 'Normal', 'border-sucesso bg-superficie-suave text-sucesso'], ['baixa', 'Baixa', 'border-linha-forte bg-superficie-suave text-texto']] as const).map(([valor, rotulo, ativo]) => (
                      <button key={valor} type="button" role="radio" aria-checked={form.prioridade === valor} onClick={() => setForm({ ...form, prioridade: valor })} className={`min-h-10 rounded-xl border text-sm font-semibold transition ${form.prioridade === valor ? ativo : 'border-linha text-texto-suave hover:text-texto'}`}>
                        {valor === 'alta' && <span className="mr-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-alerta text-xs font-black text-sobre-status">!</span>}{rotulo}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm font-medium">
                    <span>Tipo de trabalho</span>
                    <select value={form.categoria} onChange={(event) => { const categoria = event.target.value; const suggested = EQUIPAMENTOS_SUGERIDOS[categoria] || []; const knownSuggestions = Object.values(EQUIPAMENTOS_SUGERIDOS).flat(); const custom = form.checklistEquipamentos.filter((item) => !knownSuggestions.includes(item)); setForm({ ...form, categoria, checklistEquipamentos: [...suggested, ...custom] }); }} className="min-h-11 w-full rounded-xl border border-linha obs-card px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm">
                      {CATEGORIAS.map((categoria) => <option key={categoria}>{categoria}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm font-medium">
                    <span>Status</span>
                    <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as StatusAgendamento })} className="min-h-11 w-full rounded-xl border border-linha obs-card px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm">
                      <option value="pre_reserva">Pré-reserva</option><option value="confirmado">Confirmado</option><option value="realizado">Realizado</option>
                    </select>
                  </label>
                </div>
              </section>
              )}

              <section className="space-y-3 rounded-2xl border border-linha p-4">
                <div>
                  <h4 className="flex items-center gap-2 text-sm font-bold text-texto"><Copy className="h-4 w-4 text-sucesso" />Vários de uma vez</h4>
                  <p className="mt-0.5 text-xs text-texto-suave">Mude todos os eventos iguais ou repita este em outros dias.</p>
                </div>
                {(form.edicaoGoogle || form.edicaoId) && eventosIguais.length > 0 && (
                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition ${form.aplicarEmTodos ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha hover:bg-superficie-suave'}`}>
                    <input type="checkbox" checked={Boolean(form.aplicarEmTodos)} onChange={(event) => setForm({ ...form, aplicarEmTodos: event.target.checked })} className="mt-0.5 h-4 w-4 accent-primaria" />
                    <span>
                      <span className="block font-semibold text-texto">
                        {form.edicaoGoogle ? 'Aplicar esta cor' : 'Aplicar esta prioridade e tipo'} em todos os “{form.tituloOriginal}”
                      </span>
                      <span className="mt-0.5 block text-xs text-texto-suave">
                        Mais {plural(eventosIguais.length, 'evento com o mesmo nome', 'eventos com o mesmo nome')}{form.edicaoGoogle ? ', incluindo as próximas repetições se ele se repete no Google. Escolha "Automática" para tirar a cor e a prioridade alta de todos.' : '.'} Horário e data mudam só neste.
                      </span>
                    </span>
                  </label>
                )}
                {form.edicaoGoogle && eventosIguais.length > 0 && (
                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition ${form.horarioEmTodos ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha hover:bg-superficie-suave'}`}>
                    <input type="checkbox" checked={Boolean(form.horarioEmTodos)} onChange={(event) => setForm({ ...form, horarioEmTodos: event.target.checked })} className="mt-0.5 h-4 w-4 accent-primaria" />
                    <span>
                      <span className="block font-semibold text-texto">
                        {form.diaInteiro ? 'Deixar todos' : `Usar ${form.horaInicio}–${form.horaFim} em todos`} os “{form.tituloOriginal}”{form.diaInteiro ? ' como dia inteiro' : ''}
                      </span>
                      <span className="mt-0.5 block text-xs text-texto-suave">
                        Cada um continua no seu dia; muda só o horário. Vale também para as próximas repetições se ele se repete no Google.
                      </span>
                    </span>
                  </label>
                )}
                <div className="space-y-2">
                  <p className="text-sm font-medium text-texto">Repetir em outros dias</p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="date"
                      aria-label="Escolher dia para repetir"
                      value={diaParaCopiar}
                      onChange={(event) => setDiaParaCopiar(event.target.value)}
                      className="min-h-10 rounded-xl border border-linha px-3 text-base outline-none focus:border-primaria sm:text-sm"
                    />
                    <button
                      type="button"
                      disabled={!diaParaCopiar || diaParaCopiar === form.data || form.copiarPara.includes(diaParaCopiar) || form.copiarPara.length >= 60}
                      onClick={() => { setForm({ ...form, copiarPara: [...form.copiarPara, diaParaCopiar].sort() }); setDiaParaCopiar(''); }}
                      className="min-h-10 rounded-xl bg-superficie-suave px-3 text-xs font-semibold text-texto transition hover:bg-linha/50 disabled:opacity-40"
                    >
                      Adicionar dia
                    </button>
                    <button type="button" onClick={() => setForm({ ...form, copiarPara: [...new Set([...form.copiarPara, ...[1, 2, 3, 4].map((semana) => somarDiasChave(form.data, semana * 7))])].sort() })} className="min-h-10 rounded-xl border border-linha px-3 text-xs font-semibold text-texto transition hover:bg-superficie-suave">
                      Próximas 4 semanas
                    </button>
                    <button type="button" onClick={() => setForm({ ...form, copiarPara: [...new Set([...form.copiarPara, ...[1, 2, 3, 4, 5, 6].map((dia) => somarDiasChave(form.data, dia))])].sort() })} className="min-h-10 rounded-xl border border-linha px-3 text-xs font-semibold text-texto transition hover:bg-superficie-suave">
                      Próximos 6 dias
                    </button>
                  </div>
                  {form.copiarPara.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {form.copiarPara.map((dia) => (
                        <span key={dia} className="inline-flex items-center gap-1 rounded-full border border-sucesso/50 bg-superficie py-1 pl-2.5 pr-1 text-xs font-semibold text-sucesso">
                          {dataFormatada(dia)}
                          <button type="button" aria-label={`Remover ${dataFormatada(dia)}`} onClick={() => setForm({ ...form, copiarPara: form.copiarPara.filter((item) => item !== dia) })} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-superficie-suave"><X className="h-3 w-3" /></button>
                        </span>
                      ))}
                      <button type="button" onClick={() => setForm({ ...form, copiarPara: [] })} className="px-1 text-xs text-texto-suave hover:text-texto">Limpar</button>
                    </div>
                  ) : (
                    <p className="text-xs text-texto-suave">Cria uma cópia em cada dia escolhido, no mesmo horário.</p>
                  )}
                </div>
              </section>

              <section className="space-y-3 rounded-2xl border border-linha p-4">
                <div>
                  <h4 className="text-sm font-bold text-texto">{form.edicaoGoogle ? '3. Local e descrição' : '3. Logística audiovisual'}</h4>
                  <p className="mt-0.5 text-xs text-texto-suave">{form.edicaoGoogle ? 'Onde vai ser e o que anotar.' : 'Local, equipe, equipamentos e informações de produção.'}</p>
                </div>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Local</span>
                  <input value={form.local} onChange={(event) => setForm({ ...form, local: event.target.value })} placeholder="Endereço ou local" className="min-h-11 w-full rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                </label>
                {!form.edicaoGoogle && <>
                <div className="space-y-2">
                  <div>
                    <h5 className="text-sm font-semibold text-texto">Tempo de deslocamento e montagem</h5>
                    <p className="mt-1 text-xs leading-relaxed text-texto-suave">
                      Evita marcar trabalhos colados um no outro. Reserva uma folga automática antes e depois do horário do evento.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Escolha o tempo de deslocamento e montagem">
                    {([
                      [0, 'Sem margem'],
                      [30, '+30 min'],
                      [60, '+1 hora'],
                      [120, '+2 horas'],
                    ] as const).map(([minutos, texto]) => (
                      <button
                        key={minutos}
                        type="button"
                        aria-pressed={form.bufferMinutos === minutos}
                        onClick={() => {
                          setForm({ ...form, bufferMinutos: minutos });
                          setConflitoConfirmado(false);
                        }}
                        className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition ${
                          form.bufferMinutos === minutos
                            ? 'border-sucesso bg-primaria text-texto-sobre-primaria shadow-cartao'
                            : 'border-linha obs-card text-texto hover:border-sucesso hover:bg-superficie-suave'
                        }`}
                      >
                        {texto}
                      </button>
                    ))}
                  </div>
                  {form.bufferMinutos > 0 && form.horaInicio && form.horaFim && faixaProtegida && (
                    <div className="rounded-xl border border-linha bg-superficie p-3 text-xs text-texto">
                      <p><strong>Horário do compromisso:</strong> {form.horaInicio} – {form.horaFim}</p>
                      <p className="mt-1"><strong>Faixa protegida na agenda:</strong> {faixaProtegida}</p>
                      <p className="mt-1 text-texto-suave">Inclui {formatarMargem(form.bufferMinutos)} antes e depois para deslocamento e montagem.</p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-linha p-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-bold text-texto"><Briefcase className="h-4 w-4 text-sucesso" />Checklist de equipamentos</div>
                  <p className="mb-2 text-xs text-texto-suave">Sugestões preenchidas conforme o tipo de trabalho; você pode editar a lista.</p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(EQUIPAMENTOS_SUGERIDOS[form.categoria] || []).map((item) => (
                      <label key={item} className="flex min-h-11 items-center gap-2 text-xs text-texto-suave"><input type="checkbox" checked={form.checklistEquipamentos.includes(item)} onChange={(event) => setForm({ ...form, checklistEquipamentos: event.target.checked ? [...form.checklistEquipamentos, item] : form.checklistEquipamentos.filter((selected) => selected !== item) })} className="accent-primaria" />{item}</label>
                    ))}
                    {form.checklistEquipamentos.filter((item) => !(EQUIPAMENTOS_SUGERIDOS[form.categoria] || []).includes(item)).map((item) => (
                      <label key={item} className="flex min-h-11 items-center gap-2 text-xs text-texto-suave"><input type="checkbox" checked onChange={() => setForm({ ...form, checklistEquipamentos: form.checklistEquipamentos.filter((selected) => selected !== item) })} className="accent-primaria" />{item}</label>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input value={itemChecklistNovo} onChange={(event) => setItemChecklistNovo(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addChecklistItem(); } }} placeholder="Adicionar equipamento" className="min-h-11 min-w-0 flex-1 rounded-lg border border-linha px-2.5 py-2 text-base sm:text-sm" />
                    <button type="button" onClick={addChecklistItem} className="min-h-11 shrink-0 rounded-lg bg-superficie-suave px-3 text-xs font-semibold text-texto hover:bg-linha/50">Adicionar</button>
                  </div>
                </div>

                <div className="rounded-xl border border-linha p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-texto"><Users className="h-4 w-4 text-sucesso" />Equipe / freelancers</div>
                    <button type="button" onClick={() => setForm({ ...form, equipe: [...form.equipe, { nome: '', funcao: '', email: '' }] })} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-superficie-suave px-2.5 text-xs font-semibold text-sucesso hover:bg-superficie-suave"><Plus className="h-3 w-3" />Adicionar</button>
                  </div>
                  {form.equipe.length === 0 ? (
                    <p className="text-xs text-texto-suave">Adicione pessoas; e-mails válidos recebem convite no Google Calendar.</p>
                  ) : (
                    <div className="space-y-2">
                      {form.equipe.map((member, index) => (
                        <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                          <input value={member.nome} onChange={(event) => setForm({ ...form, equipe: form.equipe.map((person, i) => i === index ? { ...person, nome: event.target.value } : person) })} placeholder="Nome" className="min-h-11 min-w-0 rounded-lg border border-linha px-2.5 py-2 text-base sm:text-sm" />
                          <input value={member.funcao} onChange={(event) => setForm({ ...form, equipe: form.equipe.map((person, i) => i === index ? { ...person, funcao: event.target.value } : person) })} placeholder="Função" className="min-h-11 min-w-0 rounded-lg border border-linha px-2.5 py-2 text-base sm:text-sm" />
                          <input type="email" value={member.email || ''} onChange={(event) => setForm({ ...form, equipe: form.equipe.map((person, i) => i === index ? { ...person, email: event.target.value } : person) })} placeholder="E-mail (opcional)" className="min-h-11 min-w-0 rounded-lg border border-linha px-2.5 py-2 text-base sm:text-sm" />
                          <button type="button" onClick={() => setForm({ ...form, equipe: form.equipe.filter((_, i) => i !== index) })} aria-label="Remover membro" className="min-h-11 min-w-11 rounded-lg p-2 text-alerta hover:bg-superficie-suave"><X className="h-4 w-4" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                </>}

                <label className="block space-y-1 text-sm font-medium">
                  <span>Descrição</span>
                  <textarea rows={2} value={form.descricao} onChange={(event) => setForm({ ...form, descricao: event.target.value })} className="w-full resize-y rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                </label>
                {!form.edicaoGoogle && <label className="block space-y-1 text-sm font-medium">
                  <span>Observações técnicas / Call sheet</span>
                  <textarea rows={3} value={form.observacoesTecnicas} onChange={(event) => setForm({ ...form, observacoesTecnicas: event.target.value })} placeholder="Briefing, referências, cronograma, observações de produção..." className="w-full resize-y rounded-xl border border-linha px-3 py-2.5 text-base outline-none focus:border-primaria sm:text-sm" />
                </label>}
                {!form.edicaoId && !form.edicaoGoogle && <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-superficie-suave px-3 py-2.5 text-sm text-texto">
                  <input type="checkbox" checked={form.sincronizarGoogle && conectadoGoogle} disabled={!conectadoGoogle} onChange={(event) => setForm({ ...form, sincronizarGoogle: event.target.checked })} className="h-4 w-4 accent-primaria disabled:opacity-50" />
                  <span>Sincronizar com Google Agenda</span>
                </label>}
                {!form.edicaoId && !form.edicaoGoogle && !conectadoGoogle && <p className="text-xs text-texto-suave">Seu Google Agenda não está conectado, e tudo bem: o evento fica salvo só no CRM. Se quiser, conecte depois em Integrações.</p>}
                {form.edicaoId && form.sincronizarGoogle && <p className="text-xs text-texto-suave">As alterações também serão enviadas ao Google Agenda.</p>}
              </section>
            </div>

            <footer className="flex shrink-0 gap-2 border-t border-linha obs-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
              <button type="button" onClick={(event) => { event.stopPropagation(); setModalNovo(false); }} className="relative z-20 min-h-11 cursor-pointer rounded-xl border border-linha px-4 text-sm font-semibold text-texto transition hover:bg-superficie-suave">
                Cancelar
              </button>
              <button type="submit" disabled={salvando || (conflitos.length > 0 && !conflitoConfirmado)} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria transition hover:bg-primaria/90 disabled:opacity-60">
                {salvando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{salvando ? 'Salvando...' : form.edicaoId || form.edicaoGoogle ? 'Salvar alterações' : 'Salvar agendamento'}
              </button>
            </footer>
          </>
        )}
      </ObsidianSheet>

      <ObsidianSheet open={Boolean(eventoDetalhe)} onClose={() => setEventoDetalhe(null)} as="div" className="max-w-lg">
        {eventoDetalhe && (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div><p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: corEvento(eventoDetalhe) }} />{tipoEventoAgenda(eventoDetalhe).rotulo}{prioridadeAltaAgenda(eventoDetalhe) && <span className="rounded-full bg-superficie px-2 py-0.5 text-xs tracking-[0.02em] text-alerta border-alerta/40 border">Prioridade alta</span>}</p><h3 className="mt-1 text-xl font-extrabold">{eventoDetalhe.titulo}</h3></div>
              <button type="button" onClick={(event) => { event.stopPropagation(); setEventoDetalhe(null); }} aria-label="Fechar detalhes" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 rounded-xl bg-superficie p-4 text-sm text-texto">
              <p className="flex items-center gap-2"><Calendar className="h-4 w-4 text-sucesso" />{dataFormatada(eventoDetalhe.dataChave)}</p>
              <p className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-sucesso" />{eventoDetalhe.horarioInicio && eventoDetalhe.horarioFim ? `${eventoDetalhe.horarioInicio}–${eventoDetalhe.horarioFim}` : 'Dia inteiro'}</p>
              <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-sucesso" />{eventoDetalhe.local || 'Local não informado'}</p>
              {eventoDetalhe.bufferMinutos > 0 && (
                <p className="flex items-center gap-2">
                  <Clock3 className="h-4 w-4 text-sucesso" />
                  Margem de deslocamento: {formatarMargem(eventoDetalhe.bufferMinutos)} antes e depois
                </p>
              )}
              {eventoDetalhe.agendamentoId && <label className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">Status</span><select value={eventoDetalhe.status || 'confirmado'} disabled={atualizandoStatus} onChange={(event) => void atualizarStatus(eventoDetalhe, event.target.value as StatusAgendamento)} className="min-h-11 rounded-lg border border-linha obs-card px-2.5 py-1.5 text-base sm:text-sm"><option value="pre_reserva">Pré-reserva</option><option value="confirmado">Confirmado</option><option value="realizado">Realizado</option></select>{atualizandoStatus && <LoaderCircle className="h-4 w-4 animate-spin text-sucesso" />}</label>}
            </div>
            {(() => {
              const agendamento = eventoDetalhe.agendamentoId ? (agendamentos || []).find((item) => item.id === eventoDetalhe.agendamentoId) : undefined;
              const contrato = agendamento?.contrato_id ? contratos.find((item) => item.id === agendamento.contrato_id) : undefined;
              if (!contrato) return null;
              const situacao = situacaoContrato(contrato, financeiro);
              const parcelas = financeiro.filter((item) => item.contrato_id === contrato.id && item.tipo === 'receita');
              const pagas = parcelas.filter((item) => item.status === 'pago');
              const recebido = pagas.reduce((total, item) => total + (Number(item.valor) || 0), 0);
              return (
                <div className="space-y-2 rounded-xl border border-linha bg-fundo p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Contrato</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${situacao.classe}`}>{situacao.rotulo}</span>
                  </div>
                  <p className="text-texto"><span className="text-texto-suave">Cliente:</span> {contrato.clientes?.nome || 'Não informado'}</p>
                  <p className="text-texto"><span className="text-texto-suave">Valor:</span> {formatarMoeda(Number(contrato.valor_total) || 0, moeda)} · <span className="text-sucesso">{formatarMoeda(recebido, moeda)} recebido</span> ({pagas.length} de {parcelas.length} {parcelas.length === 1 ? 'parcela' : 'parcelas'})</p>
                  {onVerContrato && (
                    <button type="button" onClick={() => { setEventoDetalhe(null); onVerContrato(contrato.id); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:border-linha-forte">Ver contrato</button>
                  )}
                </div>
              );
            })()}
            <div><h4 className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Descrição</h4><p className="mt-1 whitespace-pre-wrap text-sm text-texto">{eventoDetalhe.descricao || 'Sem descrição.'}</p></div>
            {eventoDetalhe.observacoesTecnicas && <div><h4 className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Call sheet / observações técnicas</h4><p className="mt-1 whitespace-pre-wrap text-sm text-texto">{eventoDetalhe.observacoesTecnicas}</p></div>}
            {eventoDetalhe.checklist.length > 0 && <div><h4 className="mb-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Equipamentos</h4><ul className="grid grid-cols-2 gap-1 text-xs text-texto">{eventoDetalhe.checklist.map((item) => <li key={item} className="flex items-center gap-1.5"><Check className="h-3 w-3 text-sucesso" />{item}</li>)}</ul></div>}
            {eventoDetalhe.equipe.length > 0 && <div><h4 className="mb-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Equipe</h4><ul className="space-y-1 text-xs text-texto">{eventoDetalhe.equipe.map((member, index) => <li key={`${member.nome}-${index}`} className="flex items-center gap-1.5"><Users className="h-3 w-3 text-texto-suave" />{member.nome} · {member.funcao}{member.email ? ` · ${member.email}` : ''}</li>)}</ul></div>}
            <div className="flex flex-wrap justify-between gap-2 border-t border-linha pt-4">
              <div className="flex flex-wrap gap-2">
                {(eventoDetalhe.agendamentoId || eventoDetalhe.googleId) && (
                  <button type="button" onClick={() => abrirEdicao(eventoDetalhe)} className="inline-flex items-center gap-2 rounded-xl border border-linha bg-superficie px-3 py-2 text-sm font-semibold text-sucesso transition hover:bg-superficie-suave">
                    <Pencil className="h-4 w-4" />Editar / reagendar
                  </button>
                )}
                {eventoDetalhe.link && <a href={eventoDetalhe.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-linha px-3 py-2 text-sm font-medium text-texto hover:bg-superficie-suave"><ExternalLink className="h-4 w-4" />Google Calendar</a>}
                {eventoDetalhe.local && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(eventoDetalhe.local)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-linha px-3 py-2 text-sm font-medium text-texto hover:bg-superficie-suave"><MapPin className="h-4 w-4" />Google Maps</a>}
                <a href={`https://wa.me/${whatsappInternacional(eventoDetalhe.clienteWhatsapp) || eventoDetalhe.clienteWhatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Lembrete: ${eventoDetalhe.titulo} — ${dataFormatada(eventoDetalhe.dataChave)}, ${eventoDetalhe.horario}${eventoDetalhe.local ? `, ${eventoDetalhe.local}` : ''}.`)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-linha bg-superficie px-3 py-2 text-sm font-medium text-sucesso hover:bg-superficie-suave"><MessageCircle className="h-4 w-4" />WhatsApp</a>
              </div>
              <button type="button" onClick={() => void excluirEvento(eventoDetalhe)} disabled={excluindo} className="inline-flex items-center gap-2 rounded-xl bg-alerta px-3 py-2 text-sm font-semibold text-sobre-status hover:bg-alerta/90 disabled:opacity-60">
                {excluindo ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}{excluindo ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        )}
      </ObsidianSheet>

      <ObsidianSheet open={Boolean(captacaoDetalhe)} onClose={fecharCaptacao} as="div" className="max-w-lg" labelledBy="agenda-captacao-titulo">
        {captacaoDetalhe && (() => {
          const resumo = captacaoDetalhe.captacao;
          const gravada = captacaoDetalhe.status === 'gravada';
          const total = resumo?.checklistTotal || 0;
          const feitos = resumo?.checklistFeitos || 0;
          return (
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[0.02em]" style={{ color: COR_CAPTACAO }}>
                    <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />Captação · Conteúdo
                    <span className={`rounded-full px-2 py-0.5 text-xs normal-case tracking-[0.02em] ${statusBadgeClass(captacaoDetalhe.status)}`}>{statusTexto(captacaoDetalhe.status)}</span>
                  </p>
                  <h3 id="agenda-captacao-titulo" className="mt-1 break-words text-xl font-extrabold">{captacaoDetalhe.titulo}</h3>
                </div>
                <button type="button" onClick={(event) => { event.stopPropagation(); fecharCaptacao(); }} aria-label="Fechar captação" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button>
              </div>
              <div className="space-y-3 rounded-xl bg-superficie p-4 text-sm text-texto">
                <p className="flex items-center gap-2"><Calendar className="h-4 w-4 shrink-0 text-sucesso" />{dataFormatada(captacaoDetalhe.dataChave)}</p>
                <p className="flex items-center gap-2"><Clock3 className="h-4 w-4 shrink-0 text-sucesso" />{captacaoDetalhe.horarioInicio || 'Dia inteiro (sem horário marcado)'}</p>
                <p className="flex min-w-0 items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-sucesso" /><span className="min-w-0 break-words">{captacaoDetalhe.local || 'Local não informado'}</span></p>
                <p className="flex items-center gap-2">
                  {resumo?.perfilNome
                    ? <><i className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: resumo.perfilCor || COR_CAPTACAO }} />Perfil: {resumo.perfilNome}</>
                    : <><i className="h-3 w-3 shrink-0 rounded-full bg-linha-forte" />Vários perfis / nenhum</>}
                </p>
                {Boolean(resumo?.posts) && <p className="flex items-center gap-2"><Clapperboard className="h-4 w-4 shrink-0 text-sucesso" />{resumo?.posts} post{(resumo?.posts || 0) > 1 ? 's' : ''} para gravar</p>}
              </div>
              <div>
                <h4 className="mb-1.5 flex items-center justify-between text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">
                  <span className="inline-flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" />Checklist de equipamentos</span>
                  <span className="tabular-nums text-texto">{feitos}/{total}</span>
                </h4>
                {total > 0 ? (
                  <div role="progressbar" aria-label="Checklist de equipamentos" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitos} className="h-2 overflow-hidden rounded-full bg-superficie-suave">
                    <span className="block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.round((feitos / total) * 100)}%`, backgroundColor: feitos === total ? 'var(--sucesso)' : 'var(--aviso)' }} />
                  </div>
                ) : <p className="text-xs text-texto-suave">Nenhum item no checklist.</p>}
              </div>
              <div>
                <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave"><Users className="h-3.5 w-3.5" />Quem vai</h4>
                {resumo?.participantes.length ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {resumo.participantes.map((nome, indice) => <li key={`${nome}-${indice}`} className="rounded-full border border-linha px-2.5 py-1 text-xs font-semibold text-texto">{nome}</li>)}
                  </ul>
                ) : <p className="text-xs text-texto-suave">Ninguém escolhido ainda.</p>}
              </div>
              {captacaoDetalhe.descricao && <div><h4 className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Roteiro do dia</h4><p className="mt-1 line-clamp-6 whitespace-pre-wrap text-sm text-texto">{captacaoDetalhe.descricao}</p></div>}
              <p className="text-xs leading-relaxed text-texto-suave">Captações ficam só no CRM (não vão para o Google Agenda). Para mudar data, horário ou checklist, abra no Conteúdo.</p>
              <div className="flex flex-col gap-2 border-t border-linha pt-4 sm:flex-row sm:flex-wrap">
                {onAbrirCaptacao && resumo && (
                  <button type="button" onClick={() => { fecharCaptacao(); onAbrirCaptacao(resumo.id); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha bg-superficie px-3 py-2 text-sm font-semibold text-sucesso transition hover:bg-superficie-suave">
                    <ExternalLink className="h-4 w-4" />Abrir no Conteúdo
                  </button>
                )}
                {!gravada && (
                  <button type="button" onClick={() => void marcarGravada(captacaoDetalhe)} disabled={marcandoGravada} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-3 py-2 text-sm font-semibold text-texto-sobre-primaria transition hover:bg-primaria/90 disabled:opacity-60">
                    {marcandoGravada ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{marcandoGravada ? 'Salvando...' : 'Marcar como gravada'}
                  </button>
                )}
                {captacaoDetalhe.local && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(captacaoDetalhe.local)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha px-3 py-2 text-sm font-medium text-texto hover:bg-superficie-suave"><MapPin className="h-4 w-4" />Google Maps</a>}
              </div>
            </div>
          );
        })()}
      </ObsidianSheet>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.mensagem}
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className={`fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-cartao lg:bottom-5 lg:right-5 ${toast.erro ? 'border-alerta/30 bg-superficie text-alerta' : 'border-sucesso/30 bg-superficie text-sucesso'}`}
          >
            <span>{toast.mensagem}</span>
            {toast.acao && (
              <button type="button" onClick={() => { const acao = toast.acao; setToast(null); acao?.executar(); }} className="shrink-0 rounded-lg border border-linha-forte px-2.5 py-1 text-xs font-bold text-texto transition hover:bg-superficie-suave">
                {toast.acao.rotulo}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
