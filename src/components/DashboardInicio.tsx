'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  ChevronDown,
  CircleDollarSign,
  FileSignature,
  LayoutDashboard,
  Loader2,
  Plus,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AgendamentoCRM, EventoGoogle } from '@/components/AgendaCalendar';
import AgendaWorkspace, { buildAgendaWorkspaceItems } from '@/components/AgendaWorkspace';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type {
  ConfiguracoesFinanceiras,
  EtapaTrabalhoEdicao,
  NovoTrabalhoEdicaoInput,
  TrabalhoEdicaoCRM,
} from '@/lib/crm-service';
import { useModalBehavior } from '@/components/useModalBehavior';
import {
  chaveDataLocal,
  dataLocalHoje,
  formatarDataLocal,
  formatarMesLocal,
  parseLocalDate,
} from '@/lib/crm-format';

type PeriodoPainel = 'mes_atual' | 'mes_anterior' | 'ano_atual';
type FaixaDatas = { inicio: string; fim: string };
type AgendamentoPainel = AgendamentoCRM & {
  contrato_id?: string | null;
  tipo_trabalho?: string;
};
type FatiaGrafico = {
  label: string;
  count: number;
  amount: number;
  color: string;
};
type RascunhoTrabalho = {
  contratoId: string;
  nome: string;
  tipo: string;
  prazo: string;
};
type MesFinanceiro = { recebido: number; previsto: number };
type ResultadoPeriodo = {
  contratos: ContratoCRM[];
  contratosAnteriores: ContratoCRM[];
  eventos: AgendamentoPainel[];
  eventosAnteriores: AgendamentoPainel[];
  lancamentos: LancamentoFinanceiroCRM[];
  vendas: number;
  vendasAnteriores: number;
  conversao: number;
  conversaoAnterior: number;
  trabalhos: number;
  clientes: number;
  statusContratos: FatiaGrafico[];
  tiposTrabalho: FatiaGrafico[];
  situacaoFinanceira: FatiaGrafico[];
};

const subscribeNoop = () => () => {};
const getServerToday = () => '';
const FORMATADOR_MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const FORMATADOR_INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const CORES_DONUT = ['#0d6e4f', '#3b82a0', '#d08045', '#8b74b4', '#d05b62', '#63a68d', '#b58d37', '#5270a3', '#bd6f9e'];
const ETAPAS_EDICAO: Array<{ value: EtapaTrabalhoEdicao; label: string }> = [
  { value: 'backup', label: 'Backup' },
  { value: 'selecao', label: 'Seleção' },
  { value: 'edicao', label: 'Edição' },
  { value: 'revisao', label: 'Revisão' },
  { value: 'entregue', label: 'Entregue' },
];

export function formatarCompacto(valor: number) {
  const numero = Number.isFinite(valor) ? valor : 0;
  const absoluto = Math.abs(numero);
  if (absoluto < 1000) return FORMATADOR_INTEIRO.format(numero);
  const divisor = absoluto >= 1_000_000 ? 1_000_000 : 1000;
  const unidade = absoluto >= 1_000_000 ? 'mi' : 'k';
  const compacto = Number((numero / divisor).toFixed(1));
  return `${compacto.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unidade}`;
}

function moeda(valor: number) {
  return FORMATADOR_MOEDA.format(Number.isFinite(valor) ? valor : 0);
}

function dataMes(ano: number, mes: number, dia = 1) {
  const data = new Date(ano, mes, dia, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

function faixaDoMes(ano: number, mes: number): FaixaDatas {
  const inicio = new Date(ano, mes, 1, 12);
  const fim = new Date(ano, mes + 1, 0, 12);
  return {
    inicio: dataMes(inicio.getFullYear(), inicio.getMonth()),
    fim: dataMes(fim.getFullYear(), fim.getMonth(), fim.getDate()),
  };
}

function faixaPeriodo(periodo: PeriodoPainel, hoje: string): FaixaDatas {
  const [ano, mes] = hoje.split('-').map(Number);
  if (periodo === 'ano_atual') return { inicio: `${ano}-01-01`, fim: `${ano}-12-31` };
  return faixaDoMes(ano, mes - 1 - (periodo === 'mes_anterior' ? 1 : 0));
}

function faixaAnterior(periodo: PeriodoPainel, hoje: string): FaixaDatas {
  const [ano, mes] = hoje.split('-').map(Number);
  if (periodo === 'ano_atual') return { inicio: `${ano - 1}-01-01`, fim: `${ano - 1}-12-31` };
  return faixaDoMes(ano, mes - 1 - (periodo === 'mes_anterior' ? 2 : 1));
}

function dentroDaFaixa(data: string | null | undefined, faixa: FaixaDatas) {
  const chave = chaveDataLocal(data);
  return Boolean(chave && chave >= faixa.inicio && chave <= faixa.fim);
}

function dataDoLancamento(item: LancamentoFinanceiroCRM) {
  return item.status === 'pago'
    ? item.data_pagamento || item.data_vencimento
    : item.data_vencimento;
}

function normalizar(texto: string) {
  return texto.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function statusCancelado(status: string) {
  return ['cancelado', 'cancelada', 'canceled', 'excluido'].some((termo) => normalizar(status).includes(termo));
}

function percentual(atual: number, anterior: number) {
  if (anterior === 0) return atual === 0 ? '0%' : 'Novo';
  const resultado = (atual - anterior) / Math.abs(anterior) * 100;
  return `${resultado > 0 ? '+' : ''}${resultado.toFixed(1).replace('.', ',')}%`;
}

function chaveMes(ano: number, mes: number) {
  const data = new Date(ano, mes, 1, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function dataDaChave(chave: string) {
  return parseLocalDate(chave) || new Date();
}

function horaGreeting(hora: number | null) {
  if (hora === null) return 'Olá';
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

function dataPorExtenso(chave: string) {
  if (!chave) return '';
  const data = dataDaChave(chave);
  const texto = data.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

function periodoParaLabel(periodo: PeriodoPainel, faixa: FaixaDatas) {
  return periodo === 'ano_atual' ? faixa.inicio.slice(0, 4) : formatarMesLocal(faixa.inicio.slice(0, 7));
}

function contarConversao(contratos: ContratoCRM[]) {
  const assinados = contratos.filter((item) => normalizar(item.status) === 'assinado').length;
  const enviados = contratos.filter((item) => {
    const status = normalizar(item.status);
    return status === 'assinado' || status.includes('aguardando') || status === 'pendente';
  }).length;
  return enviados > 0 ? assinados / enviados : 0;
}

function identidadeCliente(nome?: string | null, whatsapp?: string | null, email?: string | null) {
  const telefone = (whatsapp || '').replace(/\D/g, '');
  if (telefone) return `tel:${telefone}`;
  const emailNormalizado = normalizar(email || '');
  if (emailNormalizado) return `email:${emailNormalizado}`;
  const nomeNormalizado = normalizar(nome || '');
  return nomeNormalizado ? `nome:${nomeNormalizado}` : '';
}

function mesesFinanceiros(
  lancamentos: LancamentoFinanceiroCRM[],
  ano: number,
  tipo: 'receita' | 'despesa',
): MesFinanceiro[] {
  return Array.from({ length: 12 }, (_, mes) => {
    const chave = chaveMes(ano, mes);
    return lancamentos.reduce<MesFinanceiro>((total, item) => {
      if (item.tipo !== tipo || statusCancelado(item.status)) return total;
      const data = chaveDataLocal(dataDoLancamento(item));
      if (!data.startsWith(`${chave}-`)) return total;
      const valor = Number(item.valor) || 0;
      if (item.status === 'pago') total.recebido += valor;
      else total.previsto += valor;
      return total;
    }, { recebido: 0, previsto: 0 });
  });
}

function totalMesLancamentos(
  lancamentos: LancamentoFinanceiroCRM[],
  ano: number,
  mes: number,
  tipo: 'receita' | 'despesa',
) {
  const chave = chaveMes(ano, mes);
  return lancamentos.reduce((total, item) => {
    if (item.tipo !== tipo || statusCancelado(item.status)) return total;
    return chaveDataLocal(dataDoLancamento(item)).startsWith(`${chave}-`)
      ? total + (Number(item.valor) || 0)
      : total;
  }, 0);
}

export default function DashboardInicio({
  agendamentos,
  eventosGoogle,
  contratos,
  lancamentos,
  configuracoes,
  trabalhosEdicao,
  metaMensal,
  onNovoContrato,
  onNavegarAba,
  carregandoAgenda,
  onSolicitarNovoAgendamento,
  onAbrirEventoAgenda,
  onAtualizarMeta,
  onCriarTrabalhoEdicao,
  onAtualizarEtapaTrabalhoEdicao,
  onExcluirTrabalhoEdicao,
}: {
  agendamentos: AgendamentoPainel[];
  eventosGoogle?: EventoGoogle[];
  contratos: ContratoCRM[];
  lancamentos: LancamentoFinanceiroCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  trabalhosEdicao: TrabalhoEdicaoCRM[];
  metaMensal: number;
  onNovoContrato: () => void;
  onNavegarAba: (aba: 'agenda' | 'financeiro') => void;
  carregandoAgenda?: boolean;
  onSolicitarNovoAgendamento: (data: string) => void;
  onAbrirEventoAgenda: (eventoId: string) => void;
  onAtualizarMeta: (valor: number) => Promise<boolean>;
  onCriarTrabalhoEdicao: (input: NovoTrabalhoEdicaoInput) => Promise<boolean>;
  onAtualizarEtapaTrabalhoEdicao: (id: string, etapa: EtapaTrabalhoEdicao) => Promise<boolean>;
  onExcluirTrabalhoEdicao: (id: string) => Promise<boolean>;
}) {
  const hojeSnapshot = useSyncExternalStore(subscribeNoop, dataLocalHoje, getServerToday);
  const hoje = hojeSnapshot || dataLocalHoje();
  const [periodo, setPeriodo] = useState<PeriodoPainel>('mes_atual');
  const [diaSelecionado, setDiaSelecionado] = useState('');
  const [mesVisivel, setMesVisivel] = useState('');
  const [barraAtiva, setBarraAtiva] = useState<string | null>(null);
  const [metaModalAberto, setMetaModalAberto] = useState(false);
  const [metaRascunho, setMetaRascunho] = useState(String(metaMensal));
  const [salvandoMeta, setSalvandoMeta] = useState(false);
  const [horaLocal, setHoraLocal] = useState<number | null>(null);
  const [formTrabalhoAberto, setFormTrabalhoAberto] = useState(false);
  const [rascunhoTrabalho, setRascunhoTrabalho] = useState<RascunhoTrabalho>({
    contratoId: '',
    nome: '',
    tipo: '',
    prazo: '',
  });
  const [salvandoTrabalho, setSalvandoTrabalho] = useState(false);
  const [trabalhoEmAcao, setTrabalhoEmAcao] = useState<string | null>(null);
  const fecharMetaModal = useCallback(() => setMetaModalAberto(false), []);
  useModalBehavior(metaModalAberto, fecharMetaModal);

  useEffect(() => {
    const atualizarHora = () => setHoraLocal(new Date().getHours());
    atualizarHora();
    const intervalo = window.setInterval(atualizarHora, 60_000);
    return () => window.clearInterval(intervalo);
  }, []);

  const faixa = useMemo(() => faixaPeriodo(periodo, hoje), [periodo, hoje]);
  const faixaComparacao = useMemo(() => faixaAnterior(periodo, hoje), [periodo, hoje]);
  const anoAtual = Number(hoje.slice(0, 4)) || new Date().getFullYear();
  const mesHoje = Number(hoje.slice(5, 7)) || 1;
  const diaAtivo = diaSelecionado || hoje;
  const mesCalendario = mesVisivel || diaAtivo.slice(0, 7);
  const periodoLabel = periodoParaLabel(periodo, faixa);

  const resultado = useMemo<ResultadoPeriodo>(() => {
    const contratosPeriodo = contratos.filter((item) => dentroDaFaixa(item.created_at, faixa));
    const contratosDoAnterior = contratos.filter((item) => dentroDaFaixa(item.created_at, faixaComparacao));
    const eventosPeriodo = agendamentos.filter((item) =>
      dentroDaFaixa(item.data_inicio, faixa) && !statusCancelado(item.status || '')
    );
    const eventosDoAnterior = agendamentos.filter((item) =>
      dentroDaFaixa(item.data_inicio, faixaComparacao) && !statusCancelado(item.status || '')
    );
    const lancamentosPeriodo = lancamentos.filter((item) =>
      dentroDaFaixa(dataDoLancamento(item), faixa) && !statusCancelado(item.status)
    );

    const trabalhosDoPeriodo = new Set<string>();
    for (const evento of eventosPeriodo) {
      trabalhosDoPeriodo.add(evento.contrato_id || `evento:${evento.id}`);
    }
    for (const contrato of contratosPeriodo) {
      if (normalizar(contrato.status) === 'assinado') trabalhosDoPeriodo.add(contrato.id);
    }

    const clientesUnicos = new Set<string>();
    for (const contrato of contratosPeriodo) {
      const identidade = identidadeCliente(
        contrato.clientes?.nome,
        contrato.clientes?.whatsapp,
        contrato.clientes?.email,
      );
      if (identidade) clientesUnicos.add(identidade);
    }
    for (const evento of eventosPeriodo) {
      const identidade = identidadeCliente(evento.clientes?.nome, evento.clientes?.whatsapp);
      if (identidade) clientesUnicos.add(identidade);
    }

    const valorContratos = (items: ContratoCRM[]) =>
      items.reduce((total, item) => total + (Number(item.valor_total) || 0), 0);
    const statusValues = new Map<string, { count: number; amount: number }>();
    const obterStatusContrato = (status: string) => {
      const valor = normalizar(status);
      if (statusCancelado(valor)) return 'Cancelados';
      if (valor.includes('aguardando') || valor === 'pendente') return 'Aguardando';
      return 'Assinados';
    };
    for (const contrato of contratosPeriodo) {
      const label = obterStatusContrato(contrato.status);
      const existente = statusValues.get(label) || { count: 0, amount: 0 };
      statusValues.set(label, {
        count: existente.count + 1,
        amount: existente.amount + (Number(contrato.valor_total) || 0),
      });
    }
    const statusContratos: FatiaGrafico[] = [
      { label: 'Assinados', color: '#0d6e4f' },
      { label: 'Aguardando', color: '#d08045' },
      { label: 'Cancelados', color: '#c45a63' },
    ].map(({ label, color }) => ({
      label,
      color,
      ...(statusValues.get(label) || { count: 0, amount: 0 }),
    }));

    const contratosIndexados = new Map(contratos.map((contrato) => [contrato.id, contrato]));
    const valoresTipos = new Map<string, { count: number; amount: number }>();
    const contratosRepresentados = new Set<string>();
    const incrementarTipo = (tipo: string, valor: number) => {
      const label = tipo.trim() || 'Outros';
      const existente = valoresTipos.get(label) || { count: 0, amount: 0 };
      valoresTipos.set(label, { count: existente.count + 1, amount: existente.amount + valor });
    };
    for (const evento of eventosPeriodo) {
      const contrato = evento.contrato_id ? contratosIndexados.get(evento.contrato_id) : undefined;
      if (evento.contrato_id && contratosRepresentados.has(evento.contrato_id)) continue;
      if (evento.contrato_id) contratosRepresentados.add(evento.contrato_id);
      incrementarTipo(
        evento.tipo_trabalho || contrato?.tipo_trabalho || 'Outros',
        Number(contrato?.valor_total) || 0,
      );
    }
    for (const contrato of contratosPeriodo) {
      if (contratosRepresentados.has(contrato.id)) continue;
      incrementarTipo(contrato.tipo_trabalho || 'Outros', Number(contrato.valor_total) || 0);
    }
    const tiposTrabalho = [...valoresTipos.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([label, valor], indice) => ({
        label,
        count: valor.count,
        amount: valor.amount,
        color: CORES_DONUT[indice % CORES_DONUT.length],
      }));

    const financeiros = new Map<string, { count: number; amount: number }>([
      ['Recebido', { count: 0, amount: 0 }],
      ['A Receber', { count: 0, amount: 0 }],
      ['Em Atraso', { count: 0, amount: 0 }],
    ]);
    for (const item of lancamentosPeriodo.filter((lancamento) => lancamento.tipo === 'receita')) {
      const atraso = item.status !== 'pago' && Boolean(hoje) && chaveDataLocal(item.data_vencimento) < hoje;
      const label = item.status === 'pago' ? 'Recebido' : atraso ? 'Em Atraso' : 'A Receber';
      const existente = financeiros.get(label) || { count: 0, amount: 0 };
      financeiros.set(label, {
        count: existente.count + 1,
        amount: existente.amount + (Number(item.valor) || 0),
      });
    }
    const situacaoFinanceira: FatiaGrafico[] = [
      { label: 'Recebido', color: '#0d6e4f' },
      { label: 'A Receber', color: '#4d96a8' },
      { label: 'Em Atraso', color: '#c45a63' },
    ].map(({ label, color }) => ({
      label,
      color,
      ...(financeiros.get(label) || { count: 0, amount: 0 }),
    }));
    const assinados = contratosPeriodo.filter((item) => normalizar(item.status) === 'assinado');
    const enviados = contratosPeriodo.filter((item) => {
      const status = normalizar(item.status);
      return status === 'assinado' || status.includes('aguardando') || status === 'pendente';
    });

    return {
      contratos: contratosPeriodo,
      contratosAnteriores: contratosDoAnterior,
      eventos: eventosPeriodo,
      eventosAnteriores: eventosDoAnterior,
      lancamentos: lancamentosPeriodo,
      vendas: valorContratos(contratosPeriodo),
      vendasAnteriores: valorContratos(contratosDoAnterior),
      conversao: enviados.length ? assinados.length / enviados.length : 0,
      conversaoAnterior: contarConversao(contratosDoAnterior),
      trabalhos: trabalhosDoPeriodo.size,
      clientes: clientesUnicos.size,
      statusContratos,
      tiposTrabalho,
      situacaoFinanceira,
    };
  }, [agendamentos, contratos, faixa, faixaComparacao, hoje, lancamentos]);

  const pagamentosReceita = useMemo(
    () => mesesFinanceiros(lancamentos, anoAtual, 'receita'),
    [anoAtual, lancamentos],
  );
  const pagamentosDespesa = useMemo(
    () => mesesFinanceiros(lancamentos, anoAtual, 'despesa'),
    [anoAtual, lancamentos],
  );
  const receitasAnoAnterior = useMemo(
    () => mesesFinanceiros(lancamentos, anoAtual - 1, 'receita').reduce((total, mes) => total + mes.recebido + mes.previsto, 0),
    [anoAtual, lancamentos],
  );
  const despesasAnoAnterior = useMemo(
    () => mesesFinanceiros(lancamentos, anoAtual - 1, 'despesa').reduce((total, mes) => total + mes.recebido + mes.previsto, 0),
    [anoAtual, lancamentos],
  );
  const dataMesSelecionado = new Date(anoAtual, mesHoje - 1 + (periodo === 'mes_anterior' ? -1 : 0), 1, 12);
  const dataMesComparado = new Date(dataMesSelecionado.getFullYear(), dataMesSelecionado.getMonth() - 1, 1, 12);
  const metaDoMes = Number(metaMensal) > 0 ? Number(metaMensal) : 0;
  const recebidoMesAtual = pagamentosReceita[mesHoje - 1]?.recebido || 0;
  const percentualMeta = metaDoMes > 0 ? Math.round(recebidoMesAtual / metaDoMes * 100) : 0;
  const deltaConversao = (resultado.conversao - resultado.conversaoAnterior) * 100;
  const periodoVariacao = periodo === 'ano_atual' ? 'vs ano anterior' : 'vs mês anterior';
  const deltaConversaoLabel = `${deltaConversao > 0 ? '+' : ''}${deltaConversao.toFixed(1).replace('.', ',')} p.p. ${periodoVariacao}`;
  const saudacao = horaGreeting(horaLocal);
  const regimes = {
    mei: 'MEI',
    simples: `Simples Nacional · ${configuracoes.aliquota_imposto}%`,
    personalizado: `Personalizado · ${configuracoes.aliquota_imposto}%`,
  };

  const contratosPorId = useMemo(() => new Map(contratos.map((contrato) => [contrato.id, contrato])), [contratos]);
  const agendaItems = useMemo(
    () => buildAgendaWorkspaceItems(agendamentos, eventosGoogle || [])
      .filter((item) => !statusCancelado(item.status)),
    [agendamentos, eventosGoogle],
  );
  const planilhaMesesReceitas = pagamentosReceita;
  const planilhaMesesDespesas = pagamentosDespesa;
  const selecionadoMesReceitas = periodo === 'ano_atual'
    ? pagamentosReceita.reduce((total, mes) => total + mes.recebido + mes.previsto, 0)
    : totalMesLancamentos(lancamentos, dataMesSelecionado.getFullYear(), dataMesSelecionado.getMonth(), 'receita');
  const selecionadoMesDespesas = periodo === 'ano_atual'
    ? pagamentosDespesa.reduce((total, mes) => total + mes.recebido + mes.previsto, 0)
    : totalMesLancamentos(lancamentos, dataMesSelecionado.getFullYear(), dataMesSelecionado.getMonth(), 'despesa');
  const valorAnteriorReceita = periodo === 'ano_atual'
    ? receitasAnoAnterior
    : totalMesLancamentos(lancamentos, dataMesComparado.getFullYear(), dataMesComparado.getMonth(), 'receita');
  const valorAnteriorDespesa = periodo === 'ano_atual'
    ? despesasAnoAnterior
    : totalMesLancamentos(lancamentos, dataMesComparado.getFullYear(), dataMesComparado.getMonth(), 'despesa');

  const moverMesCalendario = (delta: number) => {
    const [ano, mes] = mesCalendario.split('-').map(Number);
    const proximo = new Date(ano, mes - 1 + delta, 1, 12);
    const chave = dataMes(proximo.getFullYear(), proximo.getMonth());
    setMesVisivel(chave.slice(0, 7));
    setDiaSelecionado(chave.slice(0, 7) === hoje.slice(0, 7) ? hoje : chave);
  };

  const selecionarDia = (dia: string) => {
    setDiaSelecionado(dia);
    setMesVisivel(dia.slice(0, 7));
  };

  const salvarMeta = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const novaMeta = Number(metaRascunho);
    if (!Number.isFinite(novaMeta) || novaMeta <= 0) return;
    setSalvandoMeta(true);
    try {
      if (await onAtualizarMeta(novaMeta)) fecharMetaModal();
    } finally {
      setSalvandoMeta(false);
    }
  };

  const salvarTrabalho = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSalvandoTrabalho(true);
    try {
      const sucesso = await onCriarTrabalhoEdicao({
        nome: rascunhoTrabalho.nome.trim(),
        tipo: rascunhoTrabalho.tipo.trim(),
        etapa: 'backup',
        contrato_id: rascunhoTrabalho.contratoId || undefined,
        prazo_entrega: rascunhoTrabalho.prazo || undefined,
      });
      if (sucesso) {
        setRascunhoTrabalho({ contratoId: '', nome: '', tipo: '', prazo: '' });
        setFormTrabalhoAberto(false);
      }
    } finally {
      setSalvandoTrabalho(false);
    }
  };

  const avancarEtapa = async (trabalho: TrabalhoEdicaoCRM) => {
    const indice = ETAPAS_EDICAO.findIndex((etapa) => etapa.value === normalizar(trabalho.etapa));
    if (indice < 0 || indice >= ETAPAS_EDICAO.length - 1) return;
    setTrabalhoEmAcao(trabalho.id);
    try {
      await onAtualizarEtapaTrabalhoEdicao(trabalho.id, ETAPAS_EDICAO[indice + 1].value);
    } finally {
      setTrabalhoEmAcao(null);
    }
  };

  const excluirTrabalho = async (trabalho: TrabalhoEdicaoCRM) => {
    if (!window.confirm(`Remover "${trabalho.nome}" da lista de pós-produção?`)) return;
    setTrabalhoEmAcao(trabalho.id);
    try {
      await onExcluirTrabalhoEdicao(trabalho.id);
    } finally {
      setTrabalhoEmAcao(null);
    }
  };

  return (
    <div className="space-y-5 text-slate-900 sm:space-y-6">
      <section className="rounded-3xl bg-gradient-to-b from-[#1a3444] via-[#2b4d60] to-[#1e3a4c] p-4 pb-7 sm:p-6 sm:pb-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-emerald-100 backdrop-blur-md">
              <LayoutDashboard className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-100/80">Painel executivo</p>
              <h1 className="mt-0.5 text-2xl font-extrabold tracking-wide text-white sm:text-3xl">INÍCIO</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Período do painel" className="inline-flex min-h-11 rounded-xl border border-white/15 bg-white/10 p-1 backdrop-blur-md">
              {([
                ['mes_atual', 'Esse mês'],
                ['mes_anterior', 'Mês anterior'],
                ['ano_atual', 'Este ano'],
              ] as const).map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={periodo === id}
                  onClick={() => setPeriodo(id)}
                  className={`rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${periodo === id ? 'bg-white text-[#1a3444] shadow-sm' : 'text-white/85 hover:bg-white/10 hover:text-white'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onNovoContrato}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-3.5 text-sm font-bold text-[#102d25] transition hover:bg-emerald-300"
            >
              <Plus className="h-4 w-4" /> Novo contrato
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-300 px-3 py-1.5 text-xs font-extrabold text-emerald-950">
              {percentualMeta}% da meta
            </span>
            <button
              type="button"
              onClick={() => {
                setMetaRascunho(String(metaMensal));
                setMetaModalAberto(true);
              }}
              className="rounded-lg px-2.5 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              Alterar Meta
            </button>
            <p className="text-xs font-medium text-white/85">
              Meta do mês: R$ {formatarCompacto(recebidoMesAtual)} de R$ {formatarCompacto(metaDoMes)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavegarAba('financeiro')}
            className="inline-flex min-h-10 items-center gap-1.5 self-start rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-semibold text-white/90 backdrop-blur-md transition hover:bg-white/20 sm:self-auto"
          >
            Ver Potes &amp; Logística <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-white sm:text-2xl">{saudacao}, Erick!</h2>
            <p className="mt-1 text-sm capitalize text-white/85">{dataPorExtenso(hoje)}</p>
          </div>
          <p className="text-xs text-white/85">{periodoLabel}</p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 rounded-2xl border border-white/20 bg-white/15 p-4 text-white shadow-lg shadow-slate-950/10 backdrop-blur-md sm:p-5 lg:grid-cols-5">
          <KpiCard
            label="Vendas do mês"
            value={moeda(resultado.vendas)}
            icon={CircleDollarSign}
            note={`${percentual(resultado.vendas, resultado.vendasAnteriores)} ${periodoVariacao}`}
            change={resultado.vendas >= resultado.vendasAnteriores}
          />
          <KpiCard
            label="Contratos"
            value={FORMATADOR_INTEIRO.format(resultado.contratos.length)}
            icon={FileSignature}
            note="feitos no período"
          />
          <KpiCard
            label="Conversão"
            value={`${(resultado.conversao * 100).toFixed(1).replace('.', ',')}%`}
            icon={TrendingUp}
            note={deltaConversaoLabel}
            change={deltaConversao >= 0}
          />
          <KpiCard
            label="Trabalhos"
            value={FORMATADOR_INTEIRO.format(resultado.trabalhos)}
            icon={BriefcaseBusiness}
            note="fechados ou agendados"
          />
          <KpiCard
            label="Clientes"
            value={FORMATADOR_INTEIRO.format(resultado.clientes)}
            icon={Users}
            note="únicos no período"
          />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PrevisaoCard
          titulo="PREVISÃO DE FATURAMENTO"
          total={selecionadoMesReceitas}
          variacaoTexto={percentual(selecionadoMesReceitas, valorAnteriorReceita)}
          periodLabel={periodoVariacao}
          meses={planilhaMesesReceitas}
          mesAtual={mesHoje - 1}
          ano={anoAtual}
          tom="verde"
          pagoLabel="Recebido"
          anoTotal={planilhaMesesReceitas.reduce((total, mes) => total + mes.recebido + mes.previsto, 0)}
          barraAtiva={barraAtiva}
          onAtivar={setBarraAtiva}
        />
        <PrevisaoCard
          titulo="PREVISÃO DE DESPESAS"
          total={selecionadoMesDespesas}
          variacaoTexto={percentual(selecionadoMesDespesas, valorAnteriorDespesa)}
          periodLabel={periodoVariacao}
          meses={planilhaMesesDespesas}
          mesAtual={mesHoje - 1}
          ano={anoAtual}
          tom="terracota"
          pagoLabel="Pago"
          anoTotal={planilhaMesesDespesas.reduce((total, mes) => total + mes.recebido + mes.previsto, 0)}
          barraAtiva={barraAtiva}
          onAtivar={setBarraAtiva}
        />
      </section>

      <AgendaWorkspace
        items={agendaItems}
        selectedDate={diaAtivo}
        visibleMonth={mesCalendario}
        today={hoje}
        loading={carregandoAgenda}
        compact
        onSelectDate={selecionarDia}
        onMoveMonth={moverMesCalendario}
        onToday={() => {
          setDiaSelecionado(hoje);
          setMesVisivel(hoje.slice(0, 7));
        }}
        onCreate={onSolicitarNovoAgendamento}
        onEventClick={(event) => onAbrirEventoAgenda(event.id)}
        onOpenAgenda={() => onNavegarAba('agenda')}
      />

      <section className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Composição do período</h2>
            <p className="mt-1 text-xs text-slate-500">Passe o mouse ou toque em um anel para ver cada fatia.</p>
          </div>
          <span className="w-fit rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
            {regimes[configuracoes.regime_tributario]} · {periodoLabel}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <DonutCard title="Status dos Contratos" slices={resultado.statusContratos} unit="contratos" />
          <DonutCard title="Tipos de Trabalho" slices={resultado.tiposTrabalho} unit="trabalhos" />
          <DonutCard title="Situação Financeira" slices={resultado.situacaoFinanceira} unit="lançamentos" />
        </div>
      </section>

      <section className="rounded-2xl bg-gradient-to-br from-[#2d4857] to-[#3f5d6c] p-4 text-white shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="rounded-xl bg-white/10 p-2.5"><BriefcaseBusiness className="h-5 w-5" /></span>
            <div>
              <h2 className="text-lg font-bold">Trabalhos em Edição</h2>
              <p className="mt-1 text-xs text-white/85">Acompanhe o fluxo da pós-produção até a entrega.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setRascunhoTrabalho({ contratoId: '', nome: '', tipo: '', prazo: '' });
              setFormTrabalhoAberto((aberto) => !aberto);
            }}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 self-start rounded-xl bg-emerald-400 px-3.5 text-sm font-bold text-[#102d25] transition hover:bg-emerald-300 sm:self-auto"
          >
            {formTrabalhoAberto ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {formTrabalhoAberto ? 'Fechar' : 'Novo'}
          </button>
        </div>

        {formTrabalhoAberto && (
          <form onSubmit={(event) => void salvarTrabalho(event)} className="mt-4 grid gap-3 rounded-xl border border-white/10 bg-[#162b38]/50 p-3 sm:grid-cols-2 sm:p-4">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-white/85">Vincular contrato (opcional)</span>
              <select
                value={rascunhoTrabalho.contratoId}
                onChange={(event) => {
                  const contrato = contratosPorId.get(event.target.value);
                  setRascunhoTrabalho((atual) => ({
                    ...atual,
                    contratoId: event.target.value,
                    nome: contrato ? (contrato.clientes?.nome || contrato.titulo_projeto) : atual.nome,
                    tipo: contrato ? contrato.tipo_trabalho : atual.tipo,
                  }));
                }}
                className="min-h-11 w-full rounded-xl border border-white/15 bg-slate-900/60 px-3 text-base text-white outline-none focus:border-emerald-300 sm:text-sm"
              >
                <option value="">Criar trabalho manualmente</option>
                {contratos.map((contrato) => (
                  <option key={contrato.id} value={contrato.id}>
                    {contrato.clientes?.nome || contrato.titulo_projeto} · {contrato.titulo_projeto}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-white/85">Nome do cliente / trabalho</span>
              <input
                required
                value={rascunhoTrabalho.nome}
                onChange={(event) => setRascunhoTrabalho((atual) => ({ ...atual, nome: event.target.value }))}
                placeholder="Ex.: Casamento Ana e João"
                className="min-h-11 w-full rounded-xl border border-white/15 bg-slate-900/60 px-3 text-base text-white outline-none placeholder:text-white/70 focus:border-emerald-300 sm:text-sm"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-white/85">Tipo de trabalho</span>
              <input
                required
                value={rascunhoTrabalho.tipo}
                onChange={(event) => setRascunhoTrabalho((atual) => ({ ...atual, tipo: event.target.value }))}
                placeholder="Casamento, Ensaio, Evento..."
                className="min-h-11 w-full rounded-xl border border-white/15 bg-slate-900/60 px-3 text-base text-white outline-none placeholder:text-white/70 focus:border-emerald-300 sm:text-sm"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-white/85">Prazo de entrega (opcional)</span>
              <input
                type="date"
                value={rascunhoTrabalho.prazo}
                onChange={(event) => setRascunhoTrabalho((atual) => ({ ...atual, prazo: event.target.value }))}
                className="min-h-11 w-full rounded-xl border border-white/15 bg-slate-900/60 px-3 text-base text-white outline-none focus:border-emerald-300 sm:text-sm"
              />
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" onClick={() => setFormTrabalhoAberto(false)} className="min-h-10 rounded-lg px-3 text-xs font-semibold text-white/85 hover:bg-white/10">Cancelar</button>
              <button type="submit" disabled={salvandoTrabalho || !rascunhoTrabalho.nome.trim() || !rascunhoTrabalho.tipo.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-400 px-4 text-xs font-bold text-[#102d25] disabled:cursor-not-allowed disabled:opacity-50">
                {salvandoTrabalho && <Loader2 className="h-4 w-4 animate-spin" />}
                Adicionar à edição
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
          <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-[#162b38] px-3 py-3 text-[9px] font-bold uppercase tracking-[0.13em] text-white/85 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:gap-3 sm:px-4 sm:text-[10px]">
            <span>Nome</span><span>Tipo</span><span>Etapa</span><span className="w-7" />
          </div>
          {trabalhosEdicao.length ? (
            <div className="divide-y divide-white/10">
              {trabalhosEdicao.map((trabalho) => {
                const etapaIndice = ETAPAS_EDICAO.findIndex((etapa) => etapa.value === normalizar(trabalho.etapa));
                const etapaAtual = ETAPAS_EDICAO[Math.max(0, etapaIndice)];
                const contrato = trabalho.contrato_id ? contratosPorId.get(trabalho.contrato_id) : undefined;
                const nomePrincipal = contrato?.clientes?.nome || trabalho.nome || contrato?.titulo_projeto;
                const etapaEntregue = etapaIndice === ETAPAS_EDICAO.length - 1;
                const informacoesSecundarias = [
                  contrato?.titulo_projeto && contrato.titulo_projeto !== nomePrincipal ? contrato.titulo_projeto : '',
                  trabalho.prazo_entrega ? `Entrega ${formatarDataLocal(trabalho.prazo_entrega)}` : '',
                ].filter(Boolean).join(' · ');
                return (
                  <div key={trabalho.id} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-emerald-200"><UserRound className="h-4 w-4" /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-white sm:text-sm">{nomePrincipal}</span>
                        {informacoesSecundarias && <span className="mt-0.5 block truncate text-[9px] text-white/85 sm:text-[10px]">{informacoesSecundarias}</span>}
                      </span>
                    </div>
                    <span className="truncate text-[10px] text-white/85 sm:text-xs">{trabalho.tipo}</span>
                    <button
                      type="button"
                      disabled={etapaEntregue || trabalhoEmAcao === trabalho.id}
                      onClick={() => void avancarEtapa(trabalho)}
                      title={etapaEntregue ? 'Trabalho entregue' : `Avançar para ${ETAPAS_EDICAO[Math.max(0, etapaIndice + 1)].label}`}
                      className={`inline-flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-full px-2 text-[9px] font-bold transition sm:px-3 sm:text-[10px] ${etapaEntregue ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/10 text-white hover:bg-emerald-400/20 hover:text-emerald-100'} disabled:cursor-default`}
                    >
                      {trabalhoEmAcao === trabalho.id ? <Loader2 className="h-3 w-3 animate-spin" /> : etapaEntregue ? <BadgeCheck className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0 -rotate-90" />}
                      <span className="truncate">{etapaAtual?.label || trabalho.etapa}</span>
                    </button>
                    {etapaEntregue ? (
                      <button
                        type="button"
                        disabled={trabalhoEmAcao === trabalho.id}
                        onClick={() => void excluirTrabalho(trabalho)}
                        aria-label={`Remover ${trabalho.nome} da pós-produção`}
                        title="Remover trabalho entregue"
                        className="flex h-8 w-7 items-center justify-center rounded-lg text-white/40 transition hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : <span className="w-7" />}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="px-4 py-8 text-center">
              <BriefcaseBusiness className="mx-auto mb-2 h-6 w-6 text-white/35" />
              <p className="text-sm font-semibold text-white/80">Nenhum trabalho em edição</p>
              <p className="mt-1 text-xs text-white/85">Adicione um trabalho para acompanhar a pós-produção.</p>
            </div>
          )}
        </div>
      </section>

      {metaModalAberto && (
        <div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharMetaModal(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="meta-inicio-titulo"
            onSubmit={(event) => void salvarMeta(event)}
            className="w-full rounded-t-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="meta-inicio-titulo" className="text-lg font-bold text-white">Alterar meta mensal</h2>
                <p className="mt-1 text-sm text-slate-400">Defina a meta de faturamento da produtora.</p>
              </div>
              <button type="button" onClick={fecharMetaModal} aria-label="Fechar" className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <label className="mt-5 block space-y-2">
              <span className="text-xs font-semibold text-slate-300">Meta mensal (R$)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                inputMode="decimal"
                required
                value={metaRascunho}
                onChange={(event) => setMetaRascunho(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-base text-white outline-none focus:border-emerald-400 sm:text-sm"
              />
            </label>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={fecharMetaModal} className="min-h-11 flex-1 rounded-xl border border-slate-700 text-sm font-semibold text-slate-300 hover:bg-slate-800">Cancelar</button>
              <button type="submit" disabled={salvandoMeta} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
                {salvandoMeta && <Loader2 className="h-4 w-4 animate-spin" />} Salvar meta
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  note,
  change,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  note: string;
  change?: boolean;
}) {
  return (
    <article className="min-w-0">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-emerald-100">
          <Icon className="h-4 w-4" />
        </span>
        <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-white/85 sm:text-[11px]">{label}</p>
      </div>
      <p className="truncate text-base font-extrabold tracking-tight text-white sm:text-xl">{value}</p>
      <p className={`mt-1 truncate text-[10px] sm:text-[11px] ${change === undefined ? 'text-white/85' : change ? 'text-emerald-100' : 'text-rose-100'}`}>
        {note}
      </p>
    </article>
  );
}

function PrevisaoCard({
  titulo,
  total,
  variacaoTexto,
  periodLabel,
  meses,
  mesAtual,
  ano,
  tom,
  pagoLabel,
  anoTotal,
  barraAtiva,
  onAtivar,
}: {
  titulo: string;
  total: number;
  variacaoTexto: string;
  periodLabel: string;
  meses: MesFinanceiro[];
  mesAtual: number;
  ano: number;
  tom: 'verde' | 'terracota';
  pagoLabel: string;
  anoTotal: number;
  barraAtiva: string | null;
  onAtivar: (mes: string | null) => void;
}) {
  const maior = Math.max(...meses.map((mes) => mes.recebido + mes.previsto), 0);
  const paleta = tom === 'verde'
    ? { atual: 'bg-[#0d6e4f]', demais: 'bg-[#67b397]', texto: 'text-[#0d6e4f]', tooltip: 'text-emerald-800' }
    : { atual: 'bg-[#7c3519]', demais: 'bg-[#df9d7e]', texto: 'text-[#7c3519]', tooltip: 'text-orange-900' };
  const mostrarComparacao = variacaoTexto.startsWith('-')
    ? <TrendingDown className="h-3.5 w-3.5" />
    : <TrendingUp className="h-3.5 w-3.5" />;
  const totalPeriodoLabel = total === 0 ? 'Sem valores previstos neste período' : `${periodLabel}`;

  return (
    <article className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">{titulo}</p>
          <p className="mt-2 truncate text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{moeda(total)}</p>
          <div className={`mt-1.5 flex items-center gap-1.5 text-xs font-semibold ${paleta.texto}`}>
            {mostrarComparacao}<span>{variacaoTexto} {periodLabel}</span>
          </div>
        </div>
        <span className={`rounded-xl p-2.5 ${tom === 'verde' ? 'bg-emerald-50 text-emerald-800' : 'bg-orange-50 text-orange-900'}`}>
          {tom === 'verde' ? <ArrowDownRight className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
        </span>
      </div>

      <div className="mt-4 space-y-1">
        {meses.map((mes, indice) => {
          const totalMesAtual = mes.recebido + mes.previsto;
          const chave = `${ano}-${String(indice + 1).padStart(2, '0')}`;
          const selecionado = barraAtiva === `${tom}-${chave}`;
          const largura = maior > 0 ? totalMesAtual / maior * 100 : 0;
          return (
            <div key={chave}>
              <button
                type="button"
                onMouseEnter={() => onAtivar(`${tom}-${chave}`)}
                onFocus={() => onAtivar(`${tom}-${chave}`)}
                onClick={() => onAtivar(`${tom}-${chave}`)}
                aria-expanded={selecionado}
                aria-label={`${MESES[indice]}: ${moeda(totalMesAtual)} total, ${moeda(mes.recebido)} ${pagoLabel.toLocaleLowerCase('pt-BR')} e ${moeda(mes.previsto)} previsto`}
                className="grid min-h-6 w-full grid-cols-[2rem_minmax(0,1fr)_3.25rem] items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:grid-cols-[2.4rem_minmax(0,1fr)_3.75rem]"
              >
                <span className={`text-[10px] ${indice === mesAtual ? 'font-bold text-slate-800' : 'text-slate-500'}`}>{MESES[indice]}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <span
                    className={`block h-full rounded-full transition-[width] duration-300 ${indice === mesAtual ? paleta.atual : paleta.demais}`}
                    style={{ width: `${totalMesAtual > 0 ? Math.max(2, largura) : 0}%` }}
                  />
                </span>
                <span className={`text-right text-[10px] font-semibold tabular-nums ${totalMesAtual ? 'text-slate-700' : 'text-slate-400'}`}>
                  {totalMesAtual ? formatarCompacto(totalMesAtual) : '—'}
                </span>
              </button>
              {selecionado && (
                <div className={`ml-10 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] ${paleta.tooltip}`}>
                  <span className="font-bold">{MESES[indice]} {ano}</span>
                  <span>{pagoLabel}: {moeda(mes.recebido)}</span>
                  <span>Previsto: {moeda(mes.previsto)}</span>
                  <span className="font-bold">Total: {moeda(totalMesAtual)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!anoTotal && <p className="mt-2 text-[11px] text-slate-400">{totalPeriodoLabel}</p>}
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-600">
        No ano: <span className="text-slate-900">{moeda(anoTotal)}</span>
      </p>
    </article>
  );
}

function DonutCard({ title, slices, unit }: { title: string; slices: FatiaGrafico[]; unit: string }) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const total = slices.reduce((soma, slice) => soma + slice.count, 0);
  const selecionado = slices.find((slice) => slice.label === ativo);
  const segmentos = slices.reduce<Array<{ slice: FatiaGrafico; offset: number; length: number }>>((anteriores, slice) => {
    const previo = anteriores[anteriores.length - 1];
    const totalAnterior = previo ? previo.offset + previo.length : 0;
    const length = total > 0 ? slice.count / total * 2 * Math.PI * 58 : 0;
    return [...anteriores, { slice, offset: totalAnterior, length }];
  }, []);

  return (
    <article className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      <div className="mx-auto mt-2 w-full max-w-[220px]">
        <svg viewBox="0 0 180 180" className="w-full" role="img" aria-label={`${title}: ${total} ${unit}`}>
          <circle cx="90" cy="90" r="58" fill="none" stroke="#e2e8f0" strokeWidth="23" />
          {segmentos.map(({ slice, offset, length }) => (
            <circle
              key={slice.label}
              cx="90"
              cy="90"
              r="58"
              fill="none"
              stroke={slice.color}
              strokeWidth={ativo === slice.label ? 29 : 23}
              strokeDasharray={`${length} ${Math.max(0, 2 * Math.PI * 58 - length)}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 90 90)"
              className="cursor-pointer transition-all"
              role="button"
              tabIndex={slice.count ? 0 : -1}
              aria-label={`${slice.label}: ${slice.count} ${unit}, ${moeda(slice.amount)}`}
              onMouseEnter={() => slice.count && setAtivo(slice.label)}
              onFocus={() => slice.count && setAtivo(slice.label)}
              onClick={() => slice.count && setAtivo(slice.label)}
              onKeyDown={(event) => {
                if ((event.key === 'Enter' || event.key === ' ') && slice.count) {
                  event.preventDefault();
                  setAtivo(slice.label);
                }
              }}
            >
              <title>{`${slice.label}: ${slice.count} ${unit} · ${moeda(slice.amount)}`}</title>
            </circle>
          ))}
          <circle cx="90" cy="90" r="42" fill="#f8fafc" pointerEvents="none" />
          <text x="90" y="81" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="700">
            {selecionado ? selecionado.label.toLocaleUpperCase('pt-BR').slice(0, 16) : 'TOTAL'}
          </text>
          <text x="90" y="101" textAnchor="middle" fill="#0f172a" fontSize="18" fontWeight="800">
            {FORMATADOR_INTEIRO.format(selecionado ? selecionado.count : total)}
          </text>
          {selecionado && <text x="90" y="116" textAnchor="middle" fill="#64748b" fontSize="8">{moeda(selecionado.amount)}</text>}
        </svg>
      </div>
      <div className="mt-2 space-y-1">
        {slices.length ? slices.map((slice) => (
          <button
            type="button"
            key={slice.label}
            onMouseEnter={() => slice.count && setAtivo(slice.label)}
            onFocus={() => slice.count && setAtivo(slice.label)}
            onClick={() => slice.count && setAtivo(slice.label)}
            className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left transition ${ativo === slice.label ? 'bg-white shadow-sm' : 'hover:bg-white/70'}`}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-600">{slice.label}</span>
            <span className="text-[10px] font-bold text-slate-700">{slice.count}</span>
            <span className="w-20 truncate text-right text-[10px] text-slate-500">{moeda(slice.amount)}</span>
          </button>
        )) : (
          <p className="py-3 text-center text-xs text-slate-400">Sem dados neste período.</p>
        )}
      </div>
    </article>
  );
}
