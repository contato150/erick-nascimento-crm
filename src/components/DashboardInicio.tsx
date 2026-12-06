'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import {
  ArrowDownRight,
  BriefcaseBusiness,
  CircleDollarSign,
  FileSignature,
  Loader2,
  Plus,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { CURVA } from '@/components/ui/movimento';

// Cada bloco da tela Início surge suavemente quando entra na tela.
const REVELAR = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.12 },
  transition: { duration: 0.32, ease: CURVA.saida },
} as const;
import {
  AnimatedCurrency,
  AnimatedNumber,
  AnimatedPercent,
  SlidingTabIndicator,
  StaggerCard,
  StaggerGrid,
  JanelaNoTopo,
} from '@/components/ui/MotionPrimitives';
import type { AgendamentoCRM, EventoGoogle } from '@/components/AgendaCalendar';
import { buildAgendaWorkspaceItems } from '@/components/AgendaWorkspace';
import MiniAgenda from '@/components/ui/MiniAgenda';
import { useCaptacoesAgenda } from '@/lib/useCaptacoesAgenda';
import ResumoProjetosInicio from '@/components/ResumoProjetosInicio';
import { AreaComparisonChart, RadialProgress, Sparkline } from '@/components/ui/ObsidianCharts';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type {
  ConfiguracoesFinanceiras,
  EtapaTrabalhoEdicao,
  NovoTrabalhoEdicaoInput,
  TrabalhoEdicaoCRM,
} from '@/lib/crm-service';
import { useModalBehavior } from '@/components/useModalBehavior';
import { useConta } from '@/components/ContaContext';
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
const CORES_DONUT = ['#10B981', '#D4AF37', '#38BDF8', '#F59E0B', '#A78BFA', '#F43F5E', '#2DD4BF', '#E5C158', '#F472B6'];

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
}: {
  agendamentos: AgendamentoPainel[];
  eventosGoogle?: EventoGoogle[];
  contratos: ContratoCRM[];
  lancamentos: LancamentoFinanceiroCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  trabalhosEdicao: TrabalhoEdicaoCRM[];
  metaMensal: number;
  onNovoContrato: () => void;
  onNavegarAba: (aba: 'agenda' | 'financeiro' | 'producao' | 'projetos') => void;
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
  const [metaModalAberto, setMetaModalAberto] = useState(false);
  const [metaRascunho, setMetaRascunho] = useState(String(metaMensal));
  const [salvandoMeta, setSalvandoMeta] = useState(false);
  const [horaLocal, setHoraLocal] = useState<number | null>(null);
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
      { label: 'Assinados', color: '#10B981' },
      { label: 'Aguardando', color: '#F59E0B' },
      { label: 'Cancelados', color: '#F43F5E' },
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
      { label: 'Recebido', color: '#10B981' },
      { label: 'A Receber', color: '#D4AF37' },
      { label: 'Em Atraso', color: '#F43F5E' },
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
  const metaDoMes = Number(metaMensal) > 0 ? Number(metaMensal) : 0;
  const recebidoMesAtual = pagamentosReceita[mesHoje - 1]?.recebido || 0;
  const percentualMeta = metaDoMes > 0 ? Math.round(recebidoMesAtual / metaDoMes * 100) : 0;
  const deltaConversao = (resultado.conversao - resultado.conversaoAnterior) * 100;
  const periodoVariacao = periodo === 'ano_atual' ? 'vs ano anterior' : 'vs mês anterior';
  const deltaConversaoLabel = `${deltaConversao > 0 ? '+' : ''}${deltaConversao.toFixed(1).replace('.', ',')} p.p. ${periodoVariacao}`;
  const saudacao = horaGreeting(horaLocal);
  const conta = useConta();
  const regimes = {
    mei: 'MEI',
    simples: `Simples Nacional · ${configuracoes.aliquota_imposto}%`,
    personalizado: `Personalizado · ${configuracoes.aliquota_imposto}%`,
  };

  const { captacoes: captacoesConteudo, perfis: perfisConteudo } = useCaptacoesAgenda();
  const agendaItems = useMemo(
    () => buildAgendaWorkspaceItems(agendamentos, eventosGoogle || [], {}, new Set(), { captacoes: captacoesConteudo, perfis: perfisConteudo })
      .filter((item) => !statusCancelado(item.status)),
    [agendamentos, eventosGoogle, captacoesConteudo, perfisConteudo],
  );
  const planilhaMesesReceitas = pagamentosReceita;
  const planilhaMesesDespesas = pagamentosDespesa;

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

  const vendasMensais = useMemo(() => {
    const meses = Array.from({ length: 12 }, () => 0);
    for (const contrato of contratos) {
      if (!contrato.created_at || statusCancelado(contrato.status)) continue;
      const data = chaveDataLocal(contrato.created_at);
      if (!data.startsWith(`${anoAtual}-`)) continue;
      const indice = Number(data.slice(5, 7)) - 1;
      if (indice >= 0 && indice < 12) meses[indice] += Number(contrato.valor_total) || 0;
    }
    return meses;
  }, [anoAtual, contratos]);
  const inicioSpark = Math.max(0, mesHoje - 7);
  const recebidoPeriodo = resultado.lancamentos
    .filter((item) => item.tipo === 'receita' && item.status === 'pago')
    .reduce((total, item) => total + (Number(item.valor) || 0), 0);
  const aReceberPeriodo = resultado.lancamentos
    .filter((item) => item.tipo === 'receita' && item.status !== 'pago')
    .reduce((total, item) => total + (Number(item.valor) || 0), 0);
  const faturamentoAno = planilhaMesesReceitas.map((mes) => mes.recebido + mes.previsto);
  const despesasAno = planilhaMesesDespesas.map((mes) => mes.recebido + mes.previsto);
  const totalFaturamentoAno = faturamentoAno.reduce((total, valor) => total + valor, 0);
  const totalDespesasAno = despesasAno.reduce((total, valor) => total + valor, 0);

  return (
    <div className="space-y-5 text-zinc-50 sm:space-y-6">
      {/* Cabeçalho */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/90">Painel executivo</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl">
            {conta.nomeEstudio} <span className="font-light text-zinc-500">— CRM</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {saudacao}{conta.nomeResponsavel ? `, ${conta.nomeResponsavel}` : ''} · <span className="capitalize">{dataPorExtenso(hoje)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Período do painel" className="inline-flex min-h-11 rounded-xl border border-white/[0.08] bg-card p-1">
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
                className={`relative rounded-lg px-3 text-xs font-semibold transition-colors sm:text-sm ${periodo === id ? 'text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                {periodo === id && <SlidingTabIndicator layoutId="periodo-painel" className="rounded-lg border border-white/[0.12] bg-elevated shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]" />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onNovoContrato}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition-[background-color,box-shadow,transform] hover:bg-emerald-400 hover:shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" /> Novo contrato
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          {/* KPIs */}
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">KPI</p>
            <StaggerGrid className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <KpiSparkCard
                label="Vendas do período"
                valor={resultado.vendas}
                serie={vendasMensais.slice(inicioSpark, mesHoje)}
                cor="#10B981"
                nota={`${percentual(resultado.vendas, resultado.vendasAnteriores)} ${periodoVariacao}`}
                positivo={resultado.vendas >= resultado.vendasAnteriores}
                icon={CircleDollarSign}
              />
              <KpiSparkCard
                label="Recebido"
                valor={recebidoPeriodo}
                serie={planilhaMesesReceitas.slice(inicioSpark, mesHoje).map((mes) => mes.recebido)}
                cor="#D4AF37"
                nota="pagamentos confirmados"
                icon={Wallet}
              />
              <KpiSparkCard
                label="A receber"
                valor={aReceberPeriodo}
                serie={planilhaMesesReceitas.slice(inicioSpark, Math.min(12, mesHoje + 2)).map((mes) => mes.previsto)}
                cor="#E5C158"
                nota="parcelas e sinais em aberto"
                icon={ArrowDownRight}
              />
            </StaggerGrid>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat label="Contratos" valor={<AnimatedNumber value={resultado.contratos.length} />} icon={FileSignature} />
              <MiniStat label="Conversão" valor={<AnimatedPercent value={resultado.conversao * 100} decimals={1} />} nota={deltaConversaoLabel} positivo={deltaConversao >= 0} icon={TrendingUp} />
              <MiniStat label="Trabalhos" valor={<AnimatedNumber value={resultado.trabalhos} />} icon={BriefcaseBusiness} />
              <MiniStat label="Clientes" valor={<AnimatedNumber value={resultado.clientes} />} icon={Users} />
            </div>
          </div>

          {/* Análise financeira */}
          <motion.section {...REVELAR} className="obs-card relative overflow-hidden rounded-2xl border p-4 sm:p-6">
            <div className="pointer-events-none absolute -top-24 left-1/3 h-48 w-72 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />
            <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-zinc-50">Análise Financeira</h2>
                <p className="text-sm text-zinc-400">Faturamento vs. Despesas · {anoAtual}</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex gap-4 text-xs text-zinc-400">
                  <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]" />Faturamento <b className="tabular-nums text-zinc-100">{formatarCompacto(totalFaturamentoAno)}</b></span>
                  <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#D4AF37] shadow-[0_0_8px_rgba(212,175,55,0.9)]" />Despesas <b className="tabular-nums text-zinc-100">{formatarCompacto(totalDespesasAno)}</b></span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavegarAba('financeiro')}
                  className="hidden items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-white/15 hover:text-white sm:inline-flex"
                >
                  <TrendingUp className="h-3.5 w-3.5" /> Financeiro
                </button>
              </div>
            </div>
            <div className="relative mt-4">
              <AreaComparisonChart
                rotulos={MESES}
                destaqueIndice={mesHoje - 1}
                series={[
                  { nome: 'Faturamento', cor: '#10B981', valores: faturamentoAno },
                  { nome: 'Despesas', cor: '#D4AF37', valores: despesasAno },
                ]}
              />
            </div>
          </motion.section>

          {/* Trabalhos em edição */}
          <motion.section {...REVELAR} className="obs-card rounded-2xl border p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Produção</p>
                <h2 className="mt-0.5 text-base font-semibold text-zinc-50">Trabalhos em andamento</h2>
              </div>
              <button type="button" onClick={() => onNavegarAba('producao')} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/20">Abrir Produção</button>
            </div>
            {(() => {
              const hojeProducao = dataLocalHoje();
              const abertos = trabalhosEdicao.filter((t) => t.etapa !== 'entregue' && !t.arquivado);
              const atrasados = abertos.filter((t) => t.prazo_entrega && t.prazo_entrega.slice(0, 10) < hojeProducao);
              const proximos = abertos.filter((t) => t.prazo_entrega && t.prazo_entrega.slice(0, 10) >= hojeProducao).sort((a, b) => String(a.prazo_entrega).localeCompare(String(b.prazo_entrega))).slice(0, 3);
              return (
                <>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"><p className="text-xl font-bold text-zinc-50">{abertos.length}</p><p className="text-[11px] text-zinc-400">Em andamento</p></div>
                    <div className={`rounded-xl border p-3 ${atrasados.length ? 'border-rose-400/40 bg-rose-500/10' : 'border-white/[0.08] bg-white/[0.03]'}`}><p className={`text-xl font-bold ${atrasados.length ? 'text-rose-300' : 'text-zinc-50'}`}>{atrasados.length}</p><p className="text-[11px] text-zinc-400">Atrasados</p></div>
                    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"><p className="text-xl font-bold text-zinc-50">{trabalhosEdicao.filter((t) => t.etapa === 'entregue').length}</p><p className="text-[11px] text-zinc-400">Entregues</p></div>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {[...atrasados, ...proximos].slice(0, 4).map((t) => (
                      <button key={t.id} type="button" onClick={() => onNavegarAba('producao')} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 text-left text-sm hover:bg-white/[0.06]">
                        <span className="truncate text-zinc-100">{t.nome}</span>
                        <span className={`shrink-0 text-xs font-semibold ${t.prazo_entrega && t.prazo_entrega.slice(0, 10) < hojeProducao ? 'text-rose-300' : 'text-amber-200'}`}>{t.prazo_entrega ? formatarDataLocal(t.prazo_entrega) : ''}</span>
                      </button>
                    ))}
                    {!abertos.length && <p className="py-4 text-center text-sm text-zinc-400">Nenhum trabalho em andamento. Contratos novos entram sozinhos em Backup.</p>}
                  </div>
                </>
              );
            })()}
          </motion.section>

          <ResumoProjetosInicio onAbrirProjetos={() => onNavegarAba('projetos')} />
        </div>

        {/* Coluna direita */}
        <aside className="min-w-0 space-y-5 xl:self-start">
          <motion.section {...REVELAR} className="obs-card relative overflow-hidden rounded-2xl border p-4 sm:p-5">
            <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#D4AF37]/10 blur-2xl" aria-hidden="true" />
            <div className="relative flex items-center gap-4">
              <RadialProgress percent={percentualMeta}>
                <span className="text-xl font-bold tabular-nums text-zinc-50"><AnimatedPercent value={percentualMeta} /></span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-400">da meta</span>
              </RadialProgress>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-gold-text">Meta mensal</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-50"><AnimatedCurrency value={recebidoMesAtual} compact /></p>
                <p className="text-xs tabular-nums text-zinc-400">de R$ {formatarCompacto(metaDoMes)} recebidos</p>
                <button
                  type="button"
                  onClick={() => {
                    setMetaRascunho(String(metaMensal));
                    setMetaModalAberto(true);
                  }}
                  className="mt-2 rounded-lg border border-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition-colors hover:border-[#D4AF37]/40 hover:text-gold-text"
                >
                  Alterar meta
                </button>
              </div>
            </div>
          </motion.section>

          <MiniAgenda
            items={agendaItems}
            today={hoje}
            selectedDate={diaAtivo}
            visibleMonth={mesCalendario}
            loading={carregandoAgenda}
            onSelectDate={selecionarDia}
            onMoveMonth={moverMesCalendario}
            onOpenAgenda={() => onNavegarAba('agenda')}
            onEventClick={(evento) => onAbrirEventoAgenda(evento.id)}
            onCreate={onSolicitarNovoAgendamento}
          />
        </aside>
      </div>

      <motion.section {...REVELAR} className="obs-card rounded-2xl border p-4 sm:p-5">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-50">Composição do período</h2>
            <p className="mt-1 text-xs text-zinc-400">Passe o mouse ou toque em um anel para ver cada fatia.</p>
          </div>
          <span className="w-fit rounded-full border border-white/[0.08] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-zinc-400">
            {regimes[configuracoes.regime_tributario]} · {periodoLabel}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <DonutCard title="Status dos Contratos" slices={resultado.statusContratos} unit="contratos" />
          <DonutCard title="Tipos de Trabalho" slices={resultado.tiposTrabalho} unit="trabalhos" />
          <DonutCard title="Situação Financeira" slices={resultado.situacaoFinanceira} unit="lançamentos" />
        </div>
      </motion.section>

      {metaModalAberto && (
        <JanelaNoTopo><div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharMetaModal(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="meta-inicio-titulo"
            onSubmit={(event) => void salvarMeta(event)}
            className="w-full rounded-t-3xl border border-white/[0.12] bg-card p-5 shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="meta-inicio-titulo" className="text-lg font-bold text-white">Alterar meta mensal</h2>
                <p className="mt-1 text-sm text-zinc-400">Defina a meta de faturamento da produtora.</p>
              </div>
              <button type="button" onClick={fecharMetaModal} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <label className="mt-5 block space-y-2">
              <span className="text-xs font-semibold text-zinc-300">Meta mensal (R$)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                inputMode="decimal"
                required
                value={metaRascunho}
                onChange={(event) => setMetaRascunho(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none focus:border-emerald-400 sm:text-sm"
              />
            </label>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={fecharMetaModal} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="submit" disabled={salvandoMeta} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50">
                {salvandoMeta && <Loader2 className="h-4 w-4 animate-spin" />} Salvar meta
              </button>
            </div>
          </form>
        </div></JanelaNoTopo>
      )}
    </div>
  );
}

function KpiSparkCard({
  label,
  valor,
  serie,
  cor,
  nota,
  positivo,
  icon: Icon,
}: {
  label: string;
  valor: number;
  serie: number[];
  cor: string;
  nota: string;
  positivo?: boolean;
  icon: LucideIcon;
}) {
  return (
    <StaggerCard className="obs-card group relative min-w-0 overflow-hidden rounded-2xl border p-4">
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100" style={{ backgroundColor: `${cor}22` }} aria-hidden="true" />
      <div className="relative flex items-center justify-between gap-2">
        <p className="truncate text-sm text-zinc-400">{label}</p>
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03]" style={{ color: cor }}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <p className="relative mt-2 truncate text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
        <AnimatedCurrency value={valor} />
      </p>
      <div className="relative mt-3 flex items-end justify-between gap-3 border-t border-white/[0.06] pt-3">
        <p className={`flex min-w-0 items-center gap-1 truncate text-[11px] tabular-nums ${positivo === undefined ? 'text-zinc-400' : positivo ? 'text-emerald-300' : 'text-rose-300'}`}>
          {positivo !== undefined && (positivo ? <TrendingUp className="h-3 w-3 shrink-0" /> : <TrendingDown className="h-3 w-3 shrink-0" />)}
          <span className="truncate">{nota}</span>
        </p>
        <Sparkline data={serie} color={cor} className="h-9 w-24 shrink-0" />
      </div>
    </StaggerCard>
  );
}

function MiniStat({
  label,
  valor,
  nota,
  positivo,
  icon: Icon,
}: {
  label: string;
  valor: ReactNode;
  nota?: string;
  positivo?: boolean;
  icon: LucideIcon;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5" title={nota}>
      <Icon className="h-4 w-4 shrink-0 text-zinc-500" />
      <div className="min-w-0">
        <p className="truncate text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
        <p className="flex items-baseline gap-1.5 text-sm font-semibold tabular-nums text-zinc-100">
          {valor}
          {nota && <span className={`hidden truncate text-[10px] font-medium lg:inline ${positivo ? 'text-emerald-300' : 'text-rose-300'}`}>{nota.split(' ')[0]} p.p.</span>}
        </p>
      </div>
    </div>
  );
}

const RAIO_ANEL = 66;

function DonutCard({ title, slices, unit }: { title: string; slices: FatiaGrafico[]; unit: string }) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const total = slices.reduce((soma, slice) => soma + slice.count, 0);
  const selecionado = slices.find((slice) => slice.label === ativo);
  const comDados = slices.filter((slice) => slice.count > 0).length;
  const espaco = comDados > 1 ? 4 : 0;
  const segmentos = slices.reduce<Array<{ slice: FatiaGrafico; offset: number; length: number }>>((anteriores, slice) => {
    const previo = anteriores[anteriores.length - 1];
    const totalAnterior = previo ? previo.offset + previo.length : 0;
    const length = total > 0 ? slice.count / total * 2 * Math.PI * RAIO_ANEL : 0;
    return [...anteriores, { slice, offset: totalAnterior, length }];
  }, []);

  return (
    <article className="min-w-0 rounded-2xl border border-white/[0.06] bg-elevated/70 p-4">
      <h3 className="text-sm font-bold text-zinc-100">{title}</h3>
      <div className="mx-auto mt-3 w-full max-w-[180px]">
        <motion.svg viewBox="0 0 180 180" className="w-full" role="img" aria-label={`${title}: ${total} ${unit}`} initial={{ rotate: -120, scale: 0.85, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>
          <circle cx="90" cy="90" r={RAIO_ANEL} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="9" />
          {segmentos.map(({ slice, offset, length }) => (
            <motion.circle
              key={slice.label}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.15 }}
              cx="90"
              cy="90"
              r={RAIO_ANEL}
              fill="none"
              stroke={slice.color}
              strokeLinecap="butt"
              strokeWidth={ativo === slice.label ? 13 : 9}
              style={{ filter: `drop-shadow(0 0 5px ${slice.color}66)` }}
              strokeDasharray={`${Math.max(0, length - espaco)} ${2 * Math.PI * RAIO_ANEL - Math.max(0, length - espaco)}`}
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
            </motion.circle>
          ))}
          <text x="90" y="80" textAnchor="middle" fill="#71717A" fontSize="8" fontWeight="600" letterSpacing="1">
            {selecionado ? selecionado.label.toLocaleUpperCase('pt-BR').slice(0, 16) : 'TOTAL'}
          </text>
          <text x="90" y="106" textAnchor="middle" fill="#FAFAFA" fontSize="26" fontWeight="700">
            {FORMATADOR_INTEIRO.format(selecionado ? selecionado.count : total)}
          </text>
          {selecionado && <text x="90" y="122" textAnchor="middle" fill="#A1A1AA" fontSize="9">{moeda(selecionado.amount)}</text>}
        </motion.svg>
      </div>
      <div className="mt-2 space-y-1">
        {slices.length ? slices.map((slice) => (
          <button
            type="button"
            key={slice.label}
            onMouseEnter={() => slice.count && setAtivo(slice.label)}
            onFocus={() => slice.count && setAtivo(slice.label)}
            onClick={() => slice.count && setAtivo(slice.label)}
            className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left transition ${slice.count ? '' : 'opacity-40'} ${ativo === slice.label ? 'bg-white/[0.05] ' : 'hover:bg-white/[0.03]'}`}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: slice.color, boxShadow: `0 0 8px ${slice.color}88` }} />
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-400">{slice.label}</span>
            <span className="text-[11px] font-semibold tabular-nums text-zinc-200">{slice.count}</span>
            <span className="w-20 truncate text-right text-[10px] text-zinc-400">{moeda(slice.amount)}</span>
          </button>
        )) : (
          <p className="py-3 text-center text-xs text-zinc-400">Sem dados neste período.</p>
        )}
      </div>
    </article>
  );
}
