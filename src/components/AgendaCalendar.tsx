'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  Clock3,
  ExternalLink,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { parseLocalDate } from '@/lib/crm-format';
import AgendaWorkspace, {
  buildAgendaWorkspaceItems,
  calcularDisponibilidadeDia as disponibilidade,
  compararItensDoDia,
  corEventoAgenda as corEvento,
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
  onEventoCriado?: (
    evento: EventoGoogle | null,
    agendamento: AgendamentoCRM | null,
    optimisticId?: string
  ) => void;
  onEventoAtualizado?: (agendamento: AgendamentoCRM) => void;
  onEventoExcluido?: (eventId: string, agendamentoId?: string, calendarId?: string) => void;
  acaoSolicitada?: AcaoAgendaSolicitada | null;
  onAcaoSolicitadaConcluida?: (id: number) => void;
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

function novoFormulario(data?: string): FormNovoEvento {
  const hoje = new Date();
  return {
    titulo: '',
    data: data || dataLocalKey(hoje),
    horaInicio: '09:00',
    horaFim: '10:00',
    categoria: 'Casamento',
    local: '',
    descricao: '',
    sincronizarGoogle: true,
    status: 'confirmado',
    bufferMinutos: 0,
    checklistEquipamentos: EQUIPAMENTOS_SUGERIDOS.Casamento,
    observacoesTecnicas: '',
    equipe: [],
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
  onEventoExcluido = () => undefined,
  acaoSolicitada = null,
  onAcaoSolicitadaConcluida = () => undefined,
}: AgendaCalendarProps) {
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
          const parsed = JSON.parse(salvo) as { ano?: unknown; mes?: unknown };
          if (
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
      window.sessionStorage.setItem('crm_agenda_mes', JSON.stringify(mesAtual));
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
  const [toast, setToast] = useState<{ mensagem: string; erro: boolean } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!sincronizacaoConcluida) return;
    const timer = window.setTimeout(() => setSincronizacaoConcluida(false), 2200);
    return () => window.clearTimeout(timer);
  }, [sincronizacaoConcluida]);

  useEffect(() => {
    if (!modalNovo && !eventoDetalhe && !diaModal) return;
    function fecharComEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (modalNovo) setModalNovo(false);
      else if (eventoDetalhe) setEventoDetalhe(null);
      else {
        setDiaModal(null);
        setEventoExpandido(null);
      }
    }
    window.addEventListener('keydown', fecharComEscape);
    return () => window.removeEventListener('keydown', fecharComEscape);
  }, [diaModal, modalNovo, eventoDetalhe]);

  useEffect(() => {
    if (!modalNovo && !eventoDetalhe && !diaModal) return;
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflowAnterior;
    };
  }, [diaModal, eventoDetalhe, modalNovo]);

  const itens = useMemo(
    () => buildAgendaWorkspaceItems(agendamentos || [], eventosGoogle || [], statusOptimista, eventosOcultosOptimistas),
    [agendamentos, eventosGoogle, eventosOcultosOptimistas, statusOptimista],
  );

  const itensFiltrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase();
    const filtered = itens.filter((item) => {
      const matchesSearch = !termo || [item.titulo, item.cliente, item.categoria, item.local]
        .some((value) => value.toLocaleLowerCase().includes(termo));
      const matchesOrigin = filtroOrigem === 'todos' ||
        (filtroOrigem === 'trabalho' ? item.origem === 'crm' : item.origem === 'google');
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
    const inicio = new Date(`${form.data}T${form.horaInicio}:00`).getTime();
    const fim = new Date(`${form.data}T${form.horaFim}:00`).getTime();
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim <= inicio) return [];
    const margemNova = Math.max(0, Number(form.bufferMinutos)) * 60_000;
    const inicioProtegido = inicio - margemNova;
    const fimProtegido = fim + margemNova;
    return itens.filter((item) => {
      const interval = intervaloItem(item);
      const margemExistente = Math.max(0, item.bufferMinutos) * 60_000;
      return interval.inicio - margemExistente < fimProtegido &&
        interval.fim + margemExistente > inicioProtegido;
    });
  }, [itens, form.data, form.horaInicio, form.horaFim, form.bufferMinutos]);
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

  const abrirNovoEvento = useCallback((data?: string) => {
    setForm(novoFormulario(data || diaModal || diaSelecionado || undefined));
    setItemChecklistNovo('');
    setConflitoConfirmado(false);
    setModalNovo(true);
  }, [diaModal, diaSelecionado]);

  const abrirDetalhe = useCallback((item: ItemAgenda) => {
    setDiaSelecionado(item.dataChave);
    const [ano, mes] = item.dataChave.split('-').map(Number);
    if (ano && mes) setMesManual({ ano, mes: mes - 1 });
    setEventoDetalhe(item);
  }, []);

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
      } else if (!carregandoDados) {
        onAcaoSolicitadaConcluida(acaoSolicitada.id);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    acaoSolicitada,
    abrirDetalhe,
    abrirNovoEvento,
    carregandoDados,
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

  const salvarEvento = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (conflitos.length && !conflitoConfirmado) return;
    setSalvando(true);
    const optimisticId = `temp-${Date.now()}`;
    const optimisticAppointment: AgendamentoCRM = {
      id: optimisticId,
      titulo: form.titulo,
      tipo_trabalho: form.categoria,
      data_inicio: new Date(`${form.data}T${form.horaInicio}:00`).toISOString(),
      data_fim: new Date(`${form.data}T${form.horaFim}:00`).toISOString(),
      localizacao: form.local,
      descricao: form.descricao,
      prioridade: 'media',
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
          sincronizarGoogle: form.sincronizarGoogle,
          prioridade: 'media',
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
      setModalNovo(false);
      setForm(novoFormulario());
      setToast({
        mensagem: evento
          ? 'Agendamento salvo e sincronizado com o Google Agenda.'
          : 'Agendamento salvo no CRM.',
        erro: false,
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
    conflitoConfirmado,
    conflitos.length,
    form,
    onEventoCriado,
    setMesManual,
  ]);

  const excluirEvento = useCallback(async (item: ItemAgenda) => {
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
  }, [eventoDetalhe, onEventoExcluido]);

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

  const filterPill = (active: boolean) =>
    `min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
      active
        ? 'border-emerald-500/30 bg-emerald-400/20 text-emerald-100'
        : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
    }`;

  return (
    <section className="relative mx-auto w-full max-w-7xl overflow-visible rounded-3xl border border-white/[0.08] bg-elevated text-zinc-50 shadow-xl max-lg:overflow-x-hidden">
      <header className="space-y-3 rounded-t-3xl bg-gradient-to-br from-[#09090B] via-[#121216] to-cyan-950 p-4 text-white sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <Calendar className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-widest">AGENDA</h2>
              <p className="text-xs text-zinc-300">Trabalhos, compromissos pessoais e disponibilidade em um só lugar.</p>
            </div>
          </div>
          {statusConexaoGoogle === 'conectado' && conectadoGoogle ? (
            <button type="button" onClick={() => void sincronizarAgora()} title={mensagemConexaoGoogle || 'Sincronizar agora'} className="min-h-11 max-w-full truncate rounded-full border border-emerald-400/40 bg-emerald-400/15 px-3 py-2 text-left text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-400/25">
              <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Google conectado · {totalEventosGoogle} eventos · Sincronizado às {horaUltimaSincronizacao(ultimaSincronizacao)}
            </button>
          ) : (
            <a href="/api/google/auth" title={mensagemConexaoGoogle || 'Reconectar Google Calendar'} className="inline-flex min-h-11 max-w-full items-center truncate rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-400/20">
              <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${statusConexaoGoogle === 'erro_api' || statusConexaoGoogle === 'token_expirado' ? 'bg-rose-400' : 'bg-amber-300'}`} />
              {statusConexaoGoogle === 'token_expirado'
                ? 'Google token expirado — Clique para reconectar'
                : statusConexaoGoogle === 'erro_api'
                  ? 'Erro na sincronização — Clique para reconectar'
                  : 'Google desconectado — Clique para reconectar'}
            </a>
          )}
        </div>
        <div className="grid gap-2.5 xl:grid-cols-[minmax(14rem,1fr)_auto] xl:items-center">
          <label className="relative block min-w-0">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" />
            <input
              type="search"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Buscar por nome, cliente, tipo ou local..."
              aria-label="Buscar agendamentos"
              className="min-h-11 w-full rounded-xl border border-white/20 bg-white/10 py-2.5 pl-10 pr-4 text-base text-white placeholder:text-zinc-300 focus:border-emerald-400 focus:outline-none sm:text-sm"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void sincronizarAgora()}
              disabled={sincronizando}
              className={`flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-all duration-200 disabled:opacity-50 ${
                sincronizacaoConcluida
                  ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-100'
                  : 'border-white/25 bg-white/15 hover:bg-white/25'
              }`}
            >
              {sincronizando ? <RefreshCw className="h-4 w-4 animate-spin" /> : sincronizacaoConcluida ? <Check className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
              {sincronizando ? 'Sincronizando...' : sincronizacaoConcluida ? 'Sincronizado' : 'Sincronizar'}
            </button>
            <a
              href="/api/google/auth"
              title="Conectar ou reconectar Google Agenda"
              aria-label="Conectar ou reconectar Google Agenda"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/25 bg-white/15 transition hover:bg-white/25"
            >
              <Settings className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={() => abrirNovoEvento()}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-white transition hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              Novo
            </button>
          </div>
        </div>

        <div className="scrollbar-subtle flex min-w-0 items-center gap-2 overflow-x-auto pb-1">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-zinc-300">Origem</span>
          {([
            ['todos', 'Todos'],
            ['trabalho', 'Só Trabalho'],
            ['pessoal', 'Só Pessoal'],
          ] as const).map(([value, label]) => (
            <button key={value} type="button" className={filterPill(filtroOrigem === value)} onClick={() => setFiltroOrigem(value)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <AgendaWorkspace
        items={itensFiltrados}
        allItems={itens}
        selectedDate={dataPainel}
        visibleMonth={mesAtual ? `${mesAtual.ano}-${String(mesAtual.mes + 1).padStart(2, '0')}` : hoje.slice(0, 7)}
        today={hoje}
        loading={carregandoDados}
        onSelectDate={abrirDia}
        onMoveMonth={mudarMes}
        onToday={irParaHoje}
        onCreate={abrirNovoEvento}
        onEventClick={abrirDetalhe}
      />

      {!modalNovo && !eventoDetalhe && !diaModal && (
        <button
          type="button"
          onClick={() => abrirNovoEvento(dataPainel || undefined)}
          aria-label="Criar novo agendamento"
          className="fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-950/25 transition hover:scale-105 hover:bg-emerald-500 active:scale-95 lg:hidden"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {diaModal && typeof document !== 'undefined' && createPortal(
        <div className="agenda-modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md lg:items-center lg:p-5" onClick={fecharDia}>
          <section role="dialog" aria-modal="true" aria-labelledby="agenda-day-title" onClick={(event) => event.stopPropagation()} className="agenda-modal-card flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl obs-card text-zinc-50 shadow-2xl sm:max-w-lg sm:rounded-2xl">
            <div className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-zinc-600 sm:hidden" aria-hidden="true" />
            <header className="flex items-start justify-between gap-4 border-b border-white/[0.08] bg-gradient-to-r from-emerald-500/10 via-[#121216] to-sky-500/10 px-5 pb-4 pt-5 sm:px-6">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">Agenda do dia</p>
                <h3 id="agenda-day-title" className="mt-1 text-lg font-extrabold capitalize leading-tight sm:text-xl">{dataPorExtenso(dataDoModal)}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                    {eventosDoDia.length} {eventosDoDia.length === 1 ? 'evento' : 'eventos'}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${disponibilidadeDia === 'livre' ? 'bg-emerald-500/15 text-emerald-300' : disponibilidadeDia === 'ocupado' ? 'bg-amber-500/15 text-amber-300' : 'bg-rose-500/15 text-rose-300'}`}>
                    <i className={`h-1.5 w-1.5 rounded-full ${disponibilidadeDia === 'livre' ? 'bg-emerald-500' : disponibilidadeDia === 'ocupado' ? 'bg-amber-500' : 'bg-rose-600'}`} />
                    {disponibilidadeDia === 'livre' ? 'Livre' : disponibilidadeDia === 'ocupado' ? 'Parcialmente ocupado' : 'Dia lotado'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-zinc-400">
                  {eventosDoDia.filter((item) => item.origem === 'crm').length} trabalhos · {eventosDoDia.filter((item) => item.origem === 'google').length} pessoais
                  {slotsLivres.length > 0 ? ` · Livre ${slotsLivres.slice(0, 2).map((slot) => `${horaTimestamp(slot.inicio)}–${horaTimestamp(slot.fim)}`).join(', ')}` : ' · Sem janela livre de 1h entre 08:00 e 22:00'}
                </p>
              </div>
              <button type="button" onClick={(event) => { event.stopPropagation(); fecharDia(); }} aria-label="Fechar agenda do dia" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-50">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
              {eventosDoDia.length === 0 ? (
                carregandoDados ? (
                  <div role="status" aria-label="Carregando eventos do dia" className="space-y-3">
                    {[0, 1, 2].map((skeleton) => <div key={skeleton} className="h-20 animate-pulse rounded-xl bg-white/[0.06]" />)}
                  </div>
                ) : (
                  <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-elevated px-5 text-center">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300"><Calendar className="h-5 w-5" /></span>
                    <p className="font-semibold text-zinc-100">
                      {todosEventosDoDiaModal.length === 0 ? 'Dia livre para novos trabalhos' : 'Nenhum evento corresponde aos filtros atuais'}
                    </p>
                    <p className="mt-1 text-sm text-zinc-400">
                      {todosEventosDoDiaModal.length === 0 ? 'Aproveite para reservar este horário na sua agenda.' : 'Altere os filtros para ver os compromissos deste dia.'}
                    </p>
                    {todosEventosDoDiaModal.length === 0 && (
                      <button type="button" onClick={() => abrirNovoEvento(dataDoModal)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-emerald-500">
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
                        <article className={`overflow-hidden rounded-xl border border-white/[0.08] obs-card transition-shadow hover:shadow-md ${item.status === 'pre_reserva' ? 'border-dashed' : ''}`} style={{ borderLeftWidth: 4, borderLeftColor: corEvento(item) }}>
                          <button type="button" aria-expanded={expanded} onClick={() => setEventoExpandido(expanded ? null : item.id)} className="flex w-full items-center gap-3 px-3 py-3.5 text-left sm:px-4">
                            <span className="w-[5.2rem] shrink-0 text-sm font-extrabold tabular-nums text-emerald-300 sm:w-24">{item.horario}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="block truncate text-sm font-bold text-zinc-50">{item.titulo}</span>
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-zinc-400">
                                <span className="font-semibold text-zinc-400">{item.origem === 'google' ? 'Pessoal / Google' : item.categoria}</span>
                                {item.status && <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(item.status)}`}>{statusTexto(item.status)}</span>}
                                {item.local && <><span>·</span><span className="inline-flex min-w-0 items-center gap-1 truncate"><MapPin className="h-3 w-3 shrink-0" />{item.local}</span></>}
                              </span>
                            </span>
                            <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
                          </button>
                          {expanded && (
                            <div className="space-y-3 border-t border-white/[0.06] bg-elevated/80 px-4 py-3 sm:ml-[6.2rem] sm:px-4">
                              {item.descricao && <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">{item.descricao}</p>}
                              {item.observacoesTecnicas && <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-400"><strong>Call sheet:</strong> {item.observacoesTecnicas}</p>}
                              <div className="flex flex-wrap items-center gap-2">
                                {item.link && <a href={item.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] obs-card px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-emerald-400 hover:text-emerald-300"><ExternalLink className="h-3.5 w-3.5" />Abrir no Google Calendar</a>}
                                <button type="button" onClick={() => abrirDetalhe(item)} className="rounded-lg border border-white/[0.12] obs-card px-3 py-2 text-xs font-semibold text-zinc-300 hover:border-emerald-400">Ver detalhes</button>
                                <button type="button" onClick={() => void excluirEvento(item)} disabled={excluindo} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/25 obs-card px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/10 disabled:opacity-60">
                                  {excluindo ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Excluir
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <footer className="sticky bottom-0 border-t border-white/[0.08] bg-card/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-6">
              <button type="button" onClick={() => abrirNovoEvento(dataDoModal)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-emerald-500 active:translate-y-0">
                <Plus className="h-4 w-4" /> Novo evento neste dia
              </button>
            </footer>
          </section>
        </div>,
        document.body
      )}

      {modalNovo && typeof document !== 'undefined' && createPortal(
        <div className="agenda-modal-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4" onClick={() => setModalNovo(false)}>
          <form onSubmit={salvarEvento} onClick={(event) => event.stopPropagation()} className="agenda-modal-card relative z-10 flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-white/[0.08] obs-card text-zinc-50 shadow-2xl sm:rounded-2xl">
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] obs-card px-4 py-4 sm:px-6">
              <div>
                <h3 className="text-lg font-bold">Novo Agendamento</h3>
                <p className="text-xs text-zinc-400">Organize horário, classificação e produção.</p>
              </div>
              <button type="button" onClick={(event) => { event.stopPropagation(); setModalNovo(false); }} aria-label="Fechar" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.06]">
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
              <section className="space-y-3 rounded-2xl border border-white/[0.08] p-4">
                <div>
                  <h4 className="text-sm font-bold text-zinc-50">1. Quando &amp; o quê</h4>
                  <p className="mt-0.5 text-xs text-zinc-400">Defina o compromisso e o horário previsto.</p>
                </div>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Título</span>
                  <input required value={form.titulo} onChange={(event) => setForm({ ...form, titulo: event.target.value })} className="min-h-11 w-full rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-sm font-medium">
                    <span>Data</span>
                    <input required type="date" value={form.data} onChange={(event) => { setForm({ ...form, data: event.target.value }); setConflitoConfirmado(false); }} className="min-h-11 w-full rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                  </label>
                  <label className="space-y-1 text-sm font-medium">
                    <span>Hora de início</span>
                    <input required type="time" value={form.horaInicio} onChange={(event) => { setForm({ ...form, horaInicio: event.target.value }); setConflitoConfirmado(false); }} className="min-h-11 w-full rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                  </label>
                  <label className="space-y-1 text-sm font-medium">
                    <span>Hora de fim</span>
                    <input required type="time" value={form.horaFim} onChange={(event) => { setForm({ ...form, horaFim: event.target.value }); setConflitoConfirmado(false); }} className="min-h-11 w-full rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                  </label>
                </div>
                <p className="text-xs text-zinc-400">Inclua a margem de deslocamento e montagem para visualizar o tempo protegido antes e depois do evento.</p>
                {conflitos.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                    <p className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="h-4 w-4" />
                      {form.bufferMinutos > 0
                        ? `Conflito de horário detectado (considerando a margem de deslocamento de ${form.bufferMinutos} min)`
                        : 'Conflito de horário detectado'}
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs">{conflitos.map((item) => <li key={item.id}>• {item.titulo} ({item.origem === 'google' ? 'Pessoal / Google' : item.categoria}) — {item.horario}</li>)}</ul>
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={conflitoConfirmado} onChange={(event) => setConflitoConfirmado(event.target.checked)} className="accent-amber-700" />Entendi o conflito e quero continuar mesmo assim</label>
                  </div>
                )}
              </section>

              <section className="space-y-3 rounded-2xl border border-white/[0.08] p-4">
                <div>
                  <h4 className="text-sm font-bold text-zinc-50">2. Classificação</h4>
                  <p className="mt-0.5 text-xs text-zinc-400">Tipo e status ajudam a organizar sua agenda.</p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm font-medium">
                    <span>Tipo de trabalho</span>
                    <select value={form.categoria} onChange={(event) => { const categoria = event.target.value; const suggested = EQUIPAMENTOS_SUGERIDOS[categoria] || []; const knownSuggestions = Object.values(EQUIPAMENTOS_SUGERIDOS).flat(); const custom = form.checklistEquipamentos.filter((item) => !knownSuggestions.includes(item)); setForm({ ...form, categoria, checklistEquipamentos: [...suggested, ...custom] }); }} className="min-h-11 w-full rounded-xl border border-white/[0.12] obs-card px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm">
                      {CATEGORIAS.map((categoria) => <option key={categoria}>{categoria}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm font-medium">
                    <span>Status</span>
                    <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as StatusAgendamento })} className="min-h-11 w-full rounded-xl border border-white/[0.12] obs-card px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm">
                      <option value="pre_reserva">Pré-reserva</option><option value="confirmado">Confirmado</option><option value="realizado">Realizado</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="space-y-3 rounded-2xl border border-white/[0.08] p-4">
                <div>
                  <h4 className="text-sm font-bold text-zinc-50">3. Logística audiovisual</h4>
                  <p className="mt-0.5 text-xs text-zinc-400">Local, equipe, equipamentos e informações de produção.</p>
                </div>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Local</span>
                  <input value={form.local} onChange={(event) => setForm({ ...form, local: event.target.value })} placeholder="Endereço ou local" className="min-h-11 w-full rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                </label>
                <div className="space-y-2">
                  <div>
                    <h5 className="text-sm font-semibold text-zinc-100">Tempo de deslocamento e montagem</h5>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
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
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                            : 'border-white/[0.12] obs-card text-zinc-300 hover:border-emerald-400 hover:bg-emerald-500/10'
                        }`}
                      >
                        {texto}
                      </button>
                    ))}
                  </div>
                  {form.bufferMinutos > 0 && form.horaInicio && form.horaFim && faixaProtegida && (
                    <div className="rounded-xl border border-white/[0.08] bg-elevated p-3 text-xs text-zinc-300">
                      <p><strong>Horário do compromisso:</strong> {form.horaInicio} – {form.horaFim}</p>
                      <p className="mt-1"><strong>Faixa protegida na agenda:</strong> {faixaProtegida}</p>
                      <p className="mt-1 text-zinc-400">Inclui {formatarMargem(form.bufferMinutos)} antes e depois para deslocamento e montagem.</p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-white/[0.08] p-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-bold text-zinc-100"><Briefcase className="h-4 w-4 text-emerald-300" />Checklist de equipamentos</div>
                  <p className="mb-2 text-xs text-zinc-400">Sugestões preenchidas conforme o tipo de trabalho; você pode editar a lista.</p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(EQUIPAMENTOS_SUGERIDOS[form.categoria] || []).map((item) => (
                      <label key={item} className="flex min-h-11 items-center gap-2 text-xs text-zinc-400"><input type="checkbox" checked={form.checklistEquipamentos.includes(item)} onChange={(event) => setForm({ ...form, checklistEquipamentos: event.target.checked ? [...form.checklistEquipamentos, item] : form.checklistEquipamentos.filter((selected) => selected !== item) })} className="accent-emerald-600" />{item}</label>
                    ))}
                    {form.checklistEquipamentos.filter((item) => !(EQUIPAMENTOS_SUGERIDOS[form.categoria] || []).includes(item)).map((item) => (
                      <label key={item} className="flex min-h-11 items-center gap-2 text-xs text-zinc-400"><input type="checkbox" checked onChange={() => setForm({ ...form, checklistEquipamentos: form.checklistEquipamentos.filter((selected) => selected !== item) })} className="accent-emerald-600" />{item}</label>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input value={itemChecklistNovo} onChange={(event) => setItemChecklistNovo(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addChecklistItem(); } }} placeholder="Adicionar equipamento" className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/[0.12] px-2.5 py-2 text-base sm:text-sm" />
                    <button type="button" onClick={addChecklistItem} className="min-h-11 shrink-0 rounded-lg bg-white/[0.06] px-3 text-xs font-semibold text-zinc-300 hover:bg-white/10">Adicionar</button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-zinc-100"><Users className="h-4 w-4 text-emerald-300" />Equipe / freelancers</div>
                    <button type="button" onClick={() => setForm({ ...form, equipe: [...form.equipe, { nome: '', funcao: '', email: '' }] })} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15"><Plus className="h-3 w-3" />Adicionar</button>
                  </div>
                  {form.equipe.length === 0 ? (
                    <p className="text-xs text-zinc-400">Adicione pessoas; e-mails válidos recebem convite no Google Calendar.</p>
                  ) : (
                    <div className="space-y-2">
                      {form.equipe.map((member, index) => (
                        <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                          <input value={member.nome} onChange={(event) => setForm({ ...form, equipe: form.equipe.map((person, i) => i === index ? { ...person, nome: event.target.value } : person) })} placeholder="Nome" className="min-h-11 min-w-0 rounded-lg border border-white/[0.12] px-2.5 py-2 text-base sm:text-sm" />
                          <input value={member.funcao} onChange={(event) => setForm({ ...form, equipe: form.equipe.map((person, i) => i === index ? { ...person, funcao: event.target.value } : person) })} placeholder="Função" className="min-h-11 min-w-0 rounded-lg border border-white/[0.12] px-2.5 py-2 text-base sm:text-sm" />
                          <input type="email" value={member.email || ''} onChange={(event) => setForm({ ...form, equipe: form.equipe.map((person, i) => i === index ? { ...person, email: event.target.value } : person) })} placeholder="E-mail (opcional)" className="min-h-11 min-w-0 rounded-lg border border-white/[0.12] px-2.5 py-2 text-base sm:text-sm" />
                          <button type="button" onClick={() => setForm({ ...form, equipe: form.equipe.filter((_, i) => i !== index) })} aria-label="Remover membro" className="min-h-11 min-w-11 rounded-lg p-2 text-rose-400 hover:bg-rose-500/10"><X className="h-4 w-4" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="block space-y-1 text-sm font-medium">
                  <span>Descrição</span>
                  <textarea rows={2} value={form.descricao} onChange={(event) => setForm({ ...form, descricao: event.target.value })} className="w-full resize-y rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Observações técnicas / Call sheet</span>
                  <textarea rows={3} value={form.observacoesTecnicas} onChange={(event) => setForm({ ...form, observacoesTecnicas: event.target.value })} placeholder="Briefing, referências, cronograma, observações de produção..." className="w-full resize-y rounded-xl border border-white/[0.12] px-3 py-2.5 text-base outline-none focus:border-emerald-500 sm:text-sm" />
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-sm text-zinc-300">
                  <input type="checkbox" checked={form.sincronizarGoogle} onChange={(event) => setForm({ ...form, sincronizarGoogle: event.target.checked })} className="h-4 w-4 accent-emerald-600" />
                  <span>Sincronizar com Google Agenda</span>
                </label>
              </section>
            </div>

            <footer className="flex shrink-0 gap-2 border-t border-white/[0.08] obs-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
              <button type="button" onClick={(event) => { event.stopPropagation(); setModalNovo(false); }} className="relative z-20 min-h-11 cursor-pointer rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 transition hover:bg-white/[0.05]">
                Cancelar
              </button>
              <button type="submit" disabled={salvando || (conflitos.length > 0 && !conflitoConfirmado)} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60">
                {salvando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{salvando ? 'Salvando...' : 'Salvar Agendamento'}
              </button>
            </footer>
          </form>
        </div>,
        document.body
      )}

      {eventoDetalhe && typeof document !== 'undefined' && createPortal(
        <div className="agenda-modal-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4" onClick={() => setEventoDetalhe(null)}>
          <div onClick={(event) => event.stopPropagation()} className="agenda-modal-card relative z-10 my-0 max-h-[90dvh] w-full max-w-lg space-y-5 overflow-y-auto rounded-t-3xl border border-white/[0.08] obs-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-zinc-50 shadow-2xl sm:my-8 sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-300">{eventoDetalhe.origem === 'google' ? 'Pessoal / Google' : eventoDetalhe.categoria}</p><h3 className="mt-1 text-xl font-extrabold">{eventoDetalhe.titulo}</h3></div>
              <button type="button" onClick={(event) => { event.stopPropagation(); setEventoDetalhe(null); }} aria-label="Fechar detalhes" className="relative z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06]"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 rounded-xl bg-elevated p-4 text-sm text-zinc-300">
              <p className="flex items-center gap-2"><Calendar className="h-4 w-4 text-emerald-300" />{dataFormatada(eventoDetalhe.dataChave)}</p>
              <p className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-emerald-300" />{eventoDetalhe.horarioInicio && eventoDetalhe.horarioFim ? `${eventoDetalhe.horarioInicio}–${eventoDetalhe.horarioFim}` : 'Dia inteiro'}</p>
              <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-emerald-300" />{eventoDetalhe.local || 'Local não informado'}</p>
              {eventoDetalhe.bufferMinutos > 0 && (
                <p className="flex items-center gap-2">
                  <Clock3 className="h-4 w-4 text-emerald-300" />
                  Margem de deslocamento: {formatarMargem(eventoDetalhe.bufferMinutos)} antes e depois
                </p>
              )}
              {eventoDetalhe.agendamentoId && <label className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">Status</span><select value={eventoDetalhe.status || 'confirmado'} disabled={atualizandoStatus} onChange={(event) => void atualizarStatus(eventoDetalhe, event.target.value as StatusAgendamento)} className="min-h-11 rounded-lg border border-white/[0.12] obs-card px-2.5 py-1.5 text-base sm:text-sm"><option value="pre_reserva">Pré-reserva</option><option value="confirmado">Confirmado</option><option value="realizado">Realizado</option></select>{atualizandoStatus && <LoaderCircle className="h-4 w-4 animate-spin text-emerald-300" />}</label>}
            </div>
            <div><h4 className="text-xs font-bold uppercase tracking-wide text-zinc-400">Descrição</h4><p className="mt-1 whitespace-pre-wrap text-sm text-zinc-300">{eventoDetalhe.descricao || 'Sem descrição.'}</p></div>
            {eventoDetalhe.observacoesTecnicas && <div><h4 className="text-xs font-bold uppercase tracking-wide text-zinc-400">Call sheet / observações técnicas</h4><p className="mt-1 whitespace-pre-wrap text-sm text-zinc-300">{eventoDetalhe.observacoesTecnicas}</p></div>}
            {eventoDetalhe.checklist.length > 0 && <div><h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-zinc-400">Equipamentos</h4><ul className="grid grid-cols-2 gap-1 text-xs text-zinc-300">{eventoDetalhe.checklist.map((item) => <li key={item} className="flex items-center gap-1.5"><Check className="h-3 w-3 text-emerald-400" />{item}</li>)}</ul></div>}
            {eventoDetalhe.equipe.length > 0 && <div><h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-zinc-400">Equipe</h4><ul className="space-y-1 text-xs text-zinc-300">{eventoDetalhe.equipe.map((member, index) => <li key={`${member.nome}-${index}`} className="flex items-center gap-1.5"><Users className="h-3 w-3 text-zinc-400" />{member.nome} · {member.funcao}{member.email ? ` · ${member.email}` : ''}</li>)}</ul></div>}
            <div className="flex flex-wrap justify-between gap-2 border-t border-white/[0.08] pt-4">
              <div className="flex flex-wrap gap-2">
                {eventoDetalhe.link && <a href={eventoDetalhe.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] px-3 py-2 text-sm font-medium text-zinc-300 hover:bg-white/[0.05]"><ExternalLink className="h-4 w-4" />Google Calendar</a>}
                {eventoDetalhe.local && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(eventoDetalhe.local)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] px-3 py-2 text-sm font-medium text-zinc-300 hover:bg-white/[0.05]"><MapPin className="h-4 w-4" />Google Maps</a>}
                <a href={`https://wa.me/${eventoDetalhe.clienteWhatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Lembrete: ${eventoDetalhe.titulo} — ${dataFormatada(eventoDetalhe.dataChave)}, ${eventoDetalhe.horario}${eventoDetalhe.local ? `, ${eventoDetalhe.local}` : ''}.`)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/15"><MessageCircle className="h-4 w-4" />WhatsApp</a>
              </div>
              <button type="button" onClick={() => void excluirEvento(eventoDetalhe)} disabled={excluindo} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60">
                {excluindo ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}{excluindo ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {toast && <div role="status" className={`fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-[70] max-w-[calc(100vw-2rem)] rounded-xl border px-4 py-3 text-sm font-medium shadow-lg lg:bottom-5 lg:right-5 ${toast.erro ? 'border-rose-500/25 bg-rose-500/10 text-rose-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'}`}>{toast.mensagem}</div>}
    </section>
  );
}
