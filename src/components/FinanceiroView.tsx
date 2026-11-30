'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  PlayCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { AnimatedCurrency, SlidingTabIndicator, StaggerCard, StaggerGrid } from '@/components/ui/MotionPrimitives';
import { AreaComparisonChart, Sparkline } from '@/components/ui/ObsidianCharts';

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import AnaliseFinanceiraView from '@/components/AnaliseFinanceiraView';
import GuiaCaixaAudiovisual from '@/components/GuiaCaixaAudiovisual';
import PlanejamentoProdutora from '@/components/PlanejamentoProdutora';
import { useModalBehavior } from '@/components/useModalBehavior';
import type {
  ConfiguracoesFinanceiras,
  LancamentoFinanceiroAtualizacao,
  NovaDespesaInput,
} from '@/lib/crm-service';
import {
  chaveDataLocal,
  chaveMesLocal,
  dataLocalHoje,
  formatarDataLocal,
  formatarMesLocal,
  formatarMoeda,
} from '@/lib/crm-format';

type FiltroLancamento = 'todos' | 'sinais' | 'receitas' | 'despesas' | 'pendentes' | 'pagos';
const subscribeNoop = () => () => {};
const getServerToday = () => '';
const classesInput = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 sm:text-sm';
type VisaoFinanceiro = 'lancamentos' | 'analise' | 'planejamento' | 'guia';

interface FinanceiroViewProps {
  lancamentos: LancamentoFinanceiroCRM[];
  contratos: ContratoCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  metaMensal: number;
  visao: VisaoFinanceiro;
  salvando: boolean;
  onVisaoChange: (visao: VisaoFinanceiro) => void;
  onAtualizarConfiguracoes: (dados: Partial<ConfiguracoesFinanceiras>) => Promise<boolean>;
  onAtualizarMeta: (valor: number) => Promise<boolean>;
  onDarBaixa: (item: LancamentoFinanceiroCRM) => void;
  onEstornarBaixa: (item: LancamentoFinanceiroCRM) => void;
  onEditarLancamento: (item: LancamentoFinanceiroCRM, dados: LancamentoFinanceiroAtualizacao) => Promise<boolean>;
  onExcluirLancamento: (item: LancamentoFinanceiroCRM) => Promise<boolean>;
  onCriarDespesa: (input: NovaDespesaInput) => Promise<boolean>;
}

interface FormDespesa {
  descricao: string;
  categoria: string;
  valor: string;
  dataVencimento: string;
  contratoId: string;
}

interface FormEdicao {
  descricao: string;
  tipo: 'receita' | 'despesa';
  categoria: string;
  valor: string;
  data_vencimento: string;
}

function periodoAnterior(periodo: string, delta: number) {
  const [ano, mes] = periodo.split('-').map(Number);
  const data = new Date(ano, mes - 1 + delta, 1, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function tituloStatus(item: LancamentoFinanceiroCRM, hoje: string) {
  if (item.status === 'pago') return 'Pago';
  return chaveDataLocal(item.data_vencimento) < hoje ? 'Atrasado' : 'Pendente';
}

function estaVencido(item: LancamentoFinanceiroCRM, hoje: string) {
  return item.status !== 'pago' && Boolean(hoje) && chaveDataLocal(item.data_vencimento) < hoje;
}

export default function FinanceiroView({
  lancamentos,
  contratos,
  configuracoes,
  metaMensal,
  visao,
  salvando,
  onVisaoChange,
  onAtualizarConfiguracoes,
  onAtualizarMeta,
  onDarBaixa,
  onEstornarBaixa,
  onEditarLancamento,
  onExcluirLancamento,
  onCriarDespesa,
}: FinanceiroViewProps) {
  const hoje = useSyncExternalStore(subscribeNoop, dataLocalHoje, getServerToday);
  const totalCustosFixos = configuracoes.custos_fixos_mensais.reduce(
    (total, custo) => total + Math.max(0, Number(custo.valor) || 0),
    0,
  );
  const baseFixos = metaMensal * (configuracoes.margem_seguranca_fixos === 70 ? 0.7 : 1);
  const pctFixosAutomatico = baseFixos > 0
    ? Number((totalCustosFixos / baseFixos * 100).toFixed(1))
    : 0;
  const pctFixosAtivo = configuracoes.pct_fixos_manual ?? pctFixosAutomatico;
  const [periodoEscolhido, setPeriodoEscolhido] = useState('');
  const [filtro, setFiltro] = useState<FiltroLancamento>('todos');
  const [busca, setBusca] = useState('');
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<LancamentoFinanceiroCRM | null>(null);
  const [excluindo, setExcluindo] = useState<LancamentoFinanceiroCRM | null>(null);
  const [form, setForm] = useState<FormDespesa>({
    descricao: '',
    categoria: 'Equipamento',
    valor: '',
    dataVencimento: '',
    contratoId: '',
  });
  const [formEdicao, setFormEdicao] = useState<FormEdicao>({
    descricao: '',
    tipo: 'receita',
    categoria: '',
    valor: '',
    data_vencimento: '',
  });
  const periodoAtual = hoje.slice(0, 7);
  const periodo = periodoEscolhido || periodoAtual;
  const todosPeriodos = periodoEscolhido === 'todos';
  const periodoLabel = todosPeriodos ? 'Todos os períodos' : periodo ? formatarMesLocal(periodo) : 'Mês atual';
  const fecharModal = useCallback(() => setModalAberto(false), []);
  const fecharEdicao = useCallback(() => setEditando(null), []);
  const fecharExclusao = useCallback(() => setExcluindo(null), []);
  useModalBehavior(modalAberto, fecharModal);
  useModalBehavior(Boolean(editando), fecharEdicao);
  useModalBehavior(Boolean(excluindo), fecharExclusao);

  const linhasPeriodo = useMemo(() => lancamentos.filter((item) => {
    if (todosPeriodos || !periodo) return true;
    const dataReferencia = item.status === 'pago'
      ? item.data_pagamento || item.data_vencimento
      : item.data_vencimento;
    return chaveMesLocal(dataReferencia) === periodo;
  }), [lancamentos, periodo, todosPeriodos]);

  const resumo = useMemo(() => {
    const recebido = linhasPeriodo.filter((item) => item.tipo === 'receita' && item.status === 'pago');
    const pendentes = linhasPeriodo.filter((item) => item.tipo === 'receita' && item.status !== 'pago');
    const despesas = linhasPeriodo.filter((item) => item.tipo === 'despesa');
    const vencidos = pendentes.filter((item) => estaVencido(item, hoje));
    const soma = (items: LancamentoFinanceiroCRM[]) => items.reduce((total, item) => total + Number(item.valor || 0), 0);
    return {
      recebido: soma(recebido),
      aReceber: soma(pendentes),
      despesas: soma(despesas),
      vencidos: vencidos.length,
      valorVencido: soma(vencidos),
    };
  }, [hoje, linhasPeriodo]);

  const anoFluxo = Number(hoje.slice(0, 4)) || new Date().getFullYear();
  const mesFluxo = Number(hoje.slice(5, 7)) || 1;
  const fluxoAnual = useMemo(() => {
    const base = () => Array.from({ length: 12 }, () => 0);
    const recebido = base();
    const aReceber = base();
    const despesas = base();
    for (const item of lancamentos) {
      if (String(item.status).toLowerCase().includes('cancel')) continue;
      const data = String(item.data_pagamento || item.data_vencimento || '').slice(0, 10);
      if (!data.startsWith(`${anoFluxo}-`)) continue;
      const indice = Number(data.slice(5, 7)) - 1;
      if (indice < 0 || indice > 11) continue;
      const valor = Number(item.valor) || 0;
      if (item.tipo === 'despesa') despesas[indice] += valor;
      else if (item.status === 'pago') recebido[indice] += valor;
      else aReceber[indice] += valor;
    }
    const saldo = recebido.map((valor, indice) => valor - despesas[indice]);
    return { recebido, aReceber, despesas, saldo };
  }, [anoFluxo, lancamentos]);
  const inicioSerie = Math.max(0, mesFluxo - 7);
  const recorte = (serie: number[], extra = 0) => serie.slice(inicioSerie, Math.min(12, mesFluxo + extra));

  const contagens = useMemo(() => ({
    todos: linhasPeriodo.length,
    sinais: linhasPeriodo.filter((item) => item.eh_sinal).length,
    receitas: linhasPeriodo.filter((item) => item.tipo === 'receita').length,
    despesas: linhasPeriodo.filter((item) => item.tipo === 'despesa').length,
    pendentes: linhasPeriodo.filter((item) => item.status !== 'pago').length,
    pagos: linhasPeriodo.filter((item) => item.status === 'pago').length,
  }), [linhasPeriodo]);

  const listaFiltrada = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return linhasPeriodo
      .filter((item) => {
        if (filtro === 'sinais' && !item.eh_sinal) return false;
        if (filtro === 'receitas' && item.tipo !== 'receita') return false;
        if (filtro === 'despesas' && item.tipo !== 'despesa') return false;
        if (filtro === 'pendentes' && item.status === 'pago') return false;
        if (filtro === 'pagos' && item.status !== 'pago') return false;
        if (!termo) return true;
        const contrato = item.contrato_id ? contratos.find((row) => row.id === item.contrato_id) : undefined;
        return [
          item.descricao,
          item.categoria,
          item.contratos?.titulo_projeto,
          contrato?.titulo_projeto,
          contrato?.clientes?.nome,
        ].some((campo) => campo?.toLocaleLowerCase('pt-BR').includes(termo));
      })
      .sort((a, b) => chaveDataLocal(a.data_vencimento).localeCompare(chaveDataLocal(b.data_vencimento)));
  }, [busca, contratos, filtro, linhasPeriodo]);

  function abrirModal() {
    setForm({
      descricao: '',
      categoria: 'Equipamento',
      valor: '',
      dataVencimento: dataLocalHoje(),
      contratoId: '',
    });
    setModalAberto(true);
  }

  async function enviarDespesa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sucesso = await onCriarDespesa({
      descricao: form.descricao.trim(),
      categoria: form.categoria,
      valor: Number(form.valor),
      dataVencimento: form.dataVencimento,
      ...(form.contratoId ? { contratoId: form.contratoId } : {}),
    });
    if (sucesso) fecharModal();
  }

  function abrirEdicao(item: LancamentoFinanceiroCRM) {
    setFormEdicao({
      descricao: item.descricao,
      tipo: item.tipo,
      categoria: item.categoria,
      valor: String(item.valor),
      data_vencimento: item.data_vencimento,
    });
    setEditando(item);
  }

  async function salvarEdicao(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editando) return;
    const sucesso = await onEditarLancamento(editando, {
      descricao: formEdicao.descricao.trim(),
      tipo: formEdicao.tipo,
      categoria: formEdicao.categoria.trim(),
      valor: Number(formEdicao.valor),
      data_vencimento: formEdicao.data_vencimento,
    });
    if (sucesso) fecharEdicao();
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    const sucesso = await onExcluirLancamento(excluindo);
    if (sucesso) fecharExclusao();
  }

  const filtros: Array<[FiltroLancamento, string]> = [
    ['todos', 'Todos'],
    ['sinais', 'Sinais'],
    ['receitas', 'Receitas'],
    ['despesas', 'Despesas'],
    ['pendentes', 'Pendentes'],
    ['pagos', 'Pagos'],
  ];

  return (
    <div className="space-y-6">
      <section className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-80 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-10 h-48 w-64 rounded-full bg-[#D4AF37]/[0.06] blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
              <CircleDollarSign className="h-4 w-4" /> Fluxo financeiro
            </p>
            <h1 className="text-2xl font-bold text-white sm:text-3xl">Financeiro</h1>
            <p className="mt-2 text-sm text-zinc-300">
              {visao === 'lancamentos'
                ? 'Acompanhe recebimentos, despesas e vencimentos com clareza.'
                : visao === 'analise'
                  ? 'Entenda seus resultados, custos e evolução financeira em tempo real.'
                  : visao === 'planejamento'
                    ? 'Planeje suas metas, reservas e provisões da produtora.'
                    : 'Aprenda como separar cada recebimento e cuidar do caixa da produtora.'}
            </p>
          </div>
          {visao === 'lancamentos' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-h-11 items-center rounded-xl border border-white/10 bg-white/5 p-1">
              <button
                type="button"
                aria-label="Período anterior"
                disabled={!periodo}
                onClick={() => setPeriodoEscolhido(periodoAnterior(todosPeriodos ? periodoAtual : periodo, -1))}
                className="rounded-lg p-2 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-36 px-2 text-center text-xs font-semibold capitalize text-zinc-100">{periodoLabel}</span>
              <button
                type="button"
                aria-label="Próximo período"
                disabled={todosPeriodos || !periodo}
                onClick={() => setPeriodoEscolhido(periodoAnterior(periodo, 1))}
                className="rounded-lg p-2 text-zinc-300 hover:bg-white/10 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPeriodoEscolhido(todosPeriodos ? periodoAtual : 'todos')}
              className={`min-h-11 rounded-xl border px-3 text-xs font-semibold ${todosPeriodos ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-white/[0.12] text-zinc-300 hover:bg-elevated'}`}
            >
              {todosPeriodos ? 'Ver mês' : 'Todos os períodos'}
            </button>
            <button
              type="button"
              onClick={abrirModal}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 text-sm font-semibold text-rose-100 transition-[background-color,box-shadow] hover:bg-rose-500/25 hover:shadow-[0_0_24px_-6px_rgba(244,63,94,0.5)]"
            >
              <Plus className="h-4 w-4" /> Nova despesa
            </button>
          </div>
          )}
        </div>
      </section>

      <div role="tablist" aria-label="Seção financeira" className="scrollbar-subtle flex gap-2 overflow-x-auto rounded-2xl border border-white/[0.08] bg-card p-1.5">
        <button
          type="button"
          role="tab"
          aria-selected={visao === 'analise'}
          onClick={() => onVisaoChange('analise')}
          className={`relative min-h-11 shrink-0 rounded-xl px-4 text-xs font-semibold transition-colors sm:text-sm ${visao === 'analise' ? 'text-zinc-950' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
        >
          {visao === 'analise' && <SlidingTabIndicator layoutId="financeiro-subtab" className="rounded-xl bg-emerald-500 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]" />}
          <span className="relative">Análise Financeira</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={visao === 'lancamentos'}
          onClick={() => onVisaoChange('lancamentos')}
          className={`relative min-h-11 shrink-0 rounded-xl px-4 text-xs font-semibold transition-colors sm:text-sm ${visao === 'lancamentos' ? 'text-zinc-950' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
        >
          {visao === 'lancamentos' && <SlidingTabIndicator layoutId="financeiro-subtab" className="rounded-xl bg-emerald-500 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]" />}
          <span className="relative">Lançamentos</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={visao === 'planejamento'}
          onClick={() => onVisaoChange('planejamento')}
          className={`relative min-h-11 shrink-0 rounded-xl px-4 text-xs font-semibold transition-colors sm:text-sm ${visao === 'planejamento' ? 'text-zinc-950' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
        >
          {visao === 'planejamento' && <SlidingTabIndicator layoutId="financeiro-subtab" className="rounded-xl bg-emerald-500 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]" />}
          <span className="relative">Metas &amp; Caixa</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={visao === 'guia'}
          onClick={() => onVisaoChange('guia')}
          className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors sm:text-sm ${visao === 'guia' ? 'text-zinc-950' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
        >
          {visao === 'guia' && <SlidingTabIndicator layoutId="financeiro-subtab" className="rounded-xl bg-emerald-500 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]" />}
          <PlayCircle className="relative h-4 w-4" /> <span className="relative">Guia &amp; Vídeo</span>
        </button>
      </div>

      <div key={visao} className="crm-subview-enter min-w-0 space-y-5 overflow-x-clip">
      {visao === 'lancamentos' ? (
      <>
      <StaggerGrid className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ResumoCard label="Total recebido" valor={resumo.recebido} serie={recorte(fluxoAnual.recebido)} cor="#10B981" icon={ArrowDownLeft} />
        <ResumoCard label="A receber" valor={resumo.aReceber} serie={recorte(fluxoAnual.aReceber, 2)} cor="#D4AF37" icon={ArrowUpRight} detail={resumo.vencidos ? `${resumo.vencidos} vencido(s) · ${formatarMoeda(resumo.valorVencido)}` : undefined} />
        <ResumoCard label="Despesas" valor={resumo.despesas} serie={recorte(fluxoAnual.despesas)} cor="#F43F5E" icon={Wallet} />
        <ResumoCard label="Saldo do período" valor={resumo.recebido - resumo.despesas} serie={recorte(fluxoAnual.saldo)} cor="#E5C158" icon={CircleDollarSign} />
      </StaggerGrid>

      <section className="obs-card relative overflow-hidden rounded-2xl border p-4 sm:p-6">
        <div className="pointer-events-none absolute -top-24 right-1/4 h-48 w-72 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-50">Fluxo de caixa {anoFluxo}</h2>
            <p className="text-sm text-zinc-400">Recebido, a receber e despesas mês a mês. Passe o mouse para ver os valores.</p>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]" />Recebido</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#D4AF37] shadow-[0_0_8px_rgba(212,175,55,0.9)]" />A receber</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />Despesas</span>
          </div>
        </div>
        <div className="relative mt-4">
          <AreaComparisonChart
            rotulos={MESES_CURTOS}
            destaqueIndice={mesFluxo - 1}
            altura={300}
            largura={1100}
            series={[
              { nome: 'Recebido', cor: '#10B981', valores: fluxoAnual.recebido },
              { nome: 'A receber', cor: '#D4AF37', valores: fluxoAnual.aReceber },
              { nome: 'Despesas', cor: '#F43F5E', valores: fluxoAnual.despesas },
            ]}
          />
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="scrollbar-subtle flex gap-2 overflow-x-auto pb-1">
            {filtros.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFiltro(id)}
                className={`flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                  filtro === id
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/[0.08] bg-card text-zinc-400 hover:text-white'
                }`}
              >
                {label}<span className="rounded-full bg-obsidian/70 px-2 py-0.5 text-[10px]">{contagens[id]}</span>
              </button>
            ))}
          </div>
          <label className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-white/[0.08] bg-card px-3 lg:max-w-sm">
            <Search className="h-4 w-4 shrink-0 text-zinc-400" />
            <input
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
              placeholder="Buscar descrição, cliente ou categoria..."
              className="w-full bg-transparent text-base text-white outline-none placeholder:text-zinc-400 sm:text-sm"
            />
          </label>
        </div>

        {listaFiltrada.length ? (
          <>
            <div className="obs-card hidden overflow-hidden rounded-2xl border lg:block">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left">
                  <thead className="bg-obsidian/70 text-[11px] uppercase tracking-wide text-zinc-400">
                    <tr>
                      <th className="px-5 py-4 font-semibold">Lançamento</th>
                      <th className="px-4 py-4 font-semibold">Vencimento</th>
                      <th className="px-4 py-4 font-semibold">Valor</th>
                      <th className="px-4 py-4 font-semibold">Status</th>
                      <th className="px-5 py-4 text-right font-semibold">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    {listaFiltrada.map((item) => (
                      <tr key={item.id} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-4">
                          <LancamentoTitulo item={item} contratos={contratos} />
                        </td>
                        <td className="px-4 py-4 text-sm text-zinc-300">{formatarDataLocal(item.data_vencimento)}</td>
                        <td className={`px-4 py-4 text-sm font-semibold ${item.tipo === 'receita' ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {item.tipo === 'receita' ? '+' : '−'} {formatarMoeda(item.valor)}
                        </td>
                        <td className="px-4 py-4"><StatusLancamento item={item} hoje={hoje} /></td>
                        <td className="px-5 py-4 text-right">
                          <LancamentoAcoes
                            item={item}
                            salvando={salvando}
                            onDarBaixa={onDarBaixa}
                            onEstornarBaixa={onEstornarBaixa}
                            onEditar={abrirEdicao}
                            onExcluir={setExcluindo}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="space-y-3 lg:hidden">
              {listaFiltrada.map((item) => (
                <article key={item.id} className="rounded-2xl border border-white/[0.08] bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <LancamentoTitulo item={item} contratos={contratos} />
                    <StatusLancamento item={item} hoje={hoje} />
                  </div>
                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-white/[0.08] pt-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-zinc-400">Vencimento</p>
                      <p className="mt-1 text-xs text-zinc-300">{formatarDataLocal(item.data_vencimento)}</p>
                      <p className={`mt-2 text-base font-bold ${item.tipo === 'receita' ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {item.tipo === 'receita' ? '+' : '−'} {formatarMoeda(item.valor)}
                      </p>
                    </div>
                    <LancamentoAcoes
                      item={item}
                      salvando={salvando}
                      onDarBaixa={onDarBaixa}
                      onEstornarBaixa={onEstornarBaixa}
                      onEditar={abrirEdicao}
                      onExcluir={setExcluindo}
                    />
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/[0.12] bg-card/60 p-8 text-center">
            <Wallet className="mx-auto mb-3 h-7 w-7 text-zinc-400" />
            <p className="font-medium text-zinc-200">Nenhum lançamento encontrado</p>
            <p className="mt-1 text-sm text-zinc-400">Tente mudar os filtros ou registre uma nova despesa.</p>
          </div>
        )}
      </section>
      </>
      ) : visao === 'planejamento' ? (
        <PlanejamentoProdutora
          financeiro={lancamentos}
          contratos={contratos}
          configuracoes={configuracoes}
          metaMensal={metaMensal}
          onAtualizarConfiguracoes={onAtualizarConfiguracoes}
          onAtualizarMeta={onAtualizarMeta}
          onIrParaGuia={() => onVisaoChange('guia')}
        />
      ) : visao === 'analise' ? (
        <AnaliseFinanceiraView
          lancamentos={lancamentos}
          contratos={contratos}
          configuracoes={configuracoes}
          onIrParaConfigurarImpostos={() => onVisaoChange('planejamento')}
        />
      ) : (
        <GuiaCaixaAudiovisual
          pctEquipamentos={configuracoes.pct_equipamentos}
          pctCaixaLivre={configuracoes.pct_caixa_livre}
          pctProLabore={configuracoes.pct_pro_labore}
          aliquotaImposto={configuracoes.aliquota_imposto}
          regimeTributario={configuracoes.regime_tributario}
          custosFixosMensais={configuracoes.custos_fixos_mensais}
          pctFixosAtivo={pctFixosAtivo}
          destinoTransbordoFixos={configuracoes.destino_transbordo_fixos}
          onIrParaSimulador={() => onVisaoChange('planejamento')}
        />
      )}
      </div>

      {editando && (
        <div
          role="presentation"
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharEdicao(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="editar-lancamento-titulo"
            onSubmit={(event) => void salvarEdicao(event)}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-xl sm:rounded-3xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Lançamento financeiro</p>
                <h2 id="editar-lancamento-titulo" className="mt-1 text-lg font-bold text-white">Editar lançamento</h2>
              </div>
              <button type="button" onClick={fecharEdicao} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              <FormField label="Descrição">
                <input required autoFocus value={formEdicao.descricao} onChange={(event) => setFormEdicao((atual) => ({ ...atual, descricao: event.target.value }))} className={classesInput} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Tipo">
                  <select
                    value={formEdicao.tipo}
                    onChange={(event) => setFormEdicao((atual) => ({
                      ...atual,
                      tipo: event.target.value === 'despesa' ? 'despesa' : 'receita',
                    }))}
                    className={classesInput}
                  >
                    <option value="receita">Receita</option>
                    <option value="despesa">Despesa</option>
                  </select>
                </FormField>
                <FormField label="Categoria">
                  <input required value={formEdicao.categoria} onChange={(event) => setFormEdicao((atual) => ({ ...atual, categoria: event.target.value }))} className={classesInput} />
                </FormField>
                <FormField label="Valor (R$)">
                  <input type="number" min="0.01" step="0.01" required value={formEdicao.valor} onChange={(event) => setFormEdicao((atual) => ({ ...atual, valor: event.target.value }))} className={classesInput} />
                </FormField>
                <FormField label="Data de vencimento">
                  <input type="date" required value={formEdicao.data_vencimento} onChange={(event) => setFormEdicao((atual) => ({ ...atual, data_vencimento: event.target.value }))} className={classesInput} />
                </FormField>
              </div>
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-white/[0.08] bg-card px-5 py-4 sm:px-6">
              <button type="button" onClick={fecharEdicao} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="submit" disabled={salvando} className="min-h-11 flex-[1.5] rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60">
                {salvando ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {excluindo && (
        <div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharExclusao(); }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="excluir-lancamento-titulo"
            className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-white/[0.12] bg-card p-5 shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-300"><Trash2 className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h2 id="excluir-lancamento-titulo" className="font-bold text-white">Excluir lançamento?</h2>
                <p className="mt-2 break-words text-sm text-zinc-300">{excluindo.descricao}</p>
                <p className="mt-1 text-sm font-semibold text-white">{formatarMoeda(excluindo.valor)}</p>
              </div>
              <button type="button" onClick={fecharExclusao} aria-label="Fechar" className="ml-auto rounded-lg p-2 text-zinc-400 hover:bg-elevated"><X className="h-4 w-4" /></button>
            </div>
            {excluindo.eh_sinal && (
              <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-200">
                Este lançamento é um sinal vinculado a um trabalho. Se estiver pago e não houver outro sinal pago, a pré-reserva correspondente voltará para a Agenda.
              </p>
            )}
            <p className="mt-4 text-xs text-zinc-400">Esta ação remove o lançamento financeiro definitivamente.</p>
            <footer className="mt-5 flex gap-3">
              <button type="button" onClick={fecharExclusao} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="button" disabled={salvando} onClick={() => void confirmarExclusao()} className="min-h-11 flex-1 rounded-xl bg-rose-500 px-3 text-sm font-bold text-white hover:bg-rose-400 disabled:opacity-60">
                {salvando ? 'Excluindo...' : 'Sim, excluir'}
              </button>
            </footer>
          </section>
        </div>
      )}

      {modalAberto && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharModal(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="nova-despesa-titulo"
            onSubmit={(event) => void enviarDespesa(event)}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-xl sm:rounded-3xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">Saída financeira</p>
                <h2 id="nova-despesa-titulo" className="mt-1 text-lg font-bold text-white">Nova despesa</h2>
              </div>
              <button type="button" onClick={fecharModal} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              <FormField label="Descrição">
                <input required autoFocus value={form.descricao} onChange={(event) => setForm((atual) => ({ ...atual, descricao: event.target.value }))} placeholder="Ex.: Freelancer de vídeo" className={classesInput} />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Categoria">
                  <select value={form.categoria} onChange={(event) => setForm((atual) => ({ ...atual, categoria: event.target.value }))} className={classesInput}>
                    {['Equipamento', 'Freelancer / Equipe', 'Transporte', 'Software / Assinatura', 'Marketing', 'Outros'].map((categoria) => <option key={categoria}>{categoria}</option>)}
                  </select>
                </FormField>
                <FormField label="Valor (R$)">
                  <input type="number" min="0.01" step="0.01" required value={form.valor} onChange={(event) => setForm((atual) => ({ ...atual, valor: event.target.value }))} placeholder="0,00" className={classesInput} />
                </FormField>
              </div>
              <FormField label="Data da despesa">
                <input type="date" required value={form.dataVencimento} onChange={(event) => setForm((atual) => ({ ...atual, dataVencimento: event.target.value }))} className={classesInput} />
              </FormField>
              <FormField label="Vincular a um contrato (opcional)">
                <select value={form.contratoId} onChange={(event) => setForm((atual) => ({ ...atual, contratoId: event.target.value }))} className={classesInput}>
                  <option value="">Sem vínculo</option>
                  {contratos.map((contrato) => (
                    <option key={contrato.id} value={contrato.id}>
                      {contrato.titulo_projeto} · {contrato.clientes?.nome || 'Cliente'}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-zinc-400">A despesa aparecerá relacionada a esse trabalho.</span>
              </FormField>
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-white/[0.08] bg-card px-5 py-4 sm:px-6">
              <button type="button" onClick={fecharModal} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="submit" disabled={salvando} className="min-h-11 flex-[1.5] rounded-xl bg-rose-500 px-4 text-sm font-bold text-white hover:bg-rose-400 disabled:cursor-wait disabled:opacity-60">
                {salvando ? 'Registrando...' : 'Registrar despesa'}
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}

function ResumoCard({
  label,
  valor,
  serie,
  cor,
  icon: Icon,
  detail,
}: {
  label: string;
  valor: number;
  serie: number[];
  cor: string;
  icon: typeof Wallet;
  detail?: string;
}) {
  return (
    <StaggerCard className="obs-card group relative min-w-0 overflow-hidden rounded-2xl border p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100" style={{ backgroundColor: `${cor}26` }} aria-hidden="true" />
      <div className="relative flex items-center justify-between gap-2">
        <p className="truncate text-sm text-zinc-400">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03]" style={{ color: cor }}><Icon className="h-4 w-4" /></span>
      </div>
      <p className="relative mt-2 truncate text-xl font-semibold tracking-tight text-zinc-50 tabular-nums sm:text-2xl"><AnimatedCurrency value={valor} /></p>
      <div className="relative mt-3 flex items-end justify-between gap-3 border-t border-white/[0.06] pt-3">
        {detail
          ? <p className="flex min-w-0 items-center gap-1 truncate text-[11px] font-medium text-amber-300"><AlertCircle className="h-3 w-3 shrink-0" /><span className="truncate">{detail}</span></p>
          : <p className="truncate text-[11px] text-zinc-500">últimos meses</p>}
        <Sparkline data={serie} color={cor} className="h-9 w-24 shrink-0" />
      </div>
    </StaggerCard>
  );
}

function LancamentoTitulo({ item, contratos }: { item: LancamentoFinanceiroCRM; contratos: ContratoCRM[] }) {
  const contrato = item.contrato_id ? contratos.find((row) => row.id === item.contrato_id) : undefined;
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-100">
        <span className="max-w-full truncate">{item.descricao}</span>
        {item.eh_sinal && <span className="obs-gold-badge shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide">Sinal</span>}
      </p>
      <p className="mt-1 text-xs text-zinc-400">{item.categoria}{contrato?.clientes?.nome ? ` · ${contrato.clientes.nome}` : ''}</p>
      {item.eh_sinal && <p className="mt-2 max-w-md text-[11px] leading-relaxed text-gold-text/80">Ao dar baixa neste sinal, a pré-reserva correspondente é confirmada na Agenda.</p>}
    </div>
  );
}

function StatusLancamento({ item, hoje }: { item: LancamentoFinanceiroCRM; hoje: string }) {
  const status = tituloStatus(item, hoje);
  const classe = status === 'Pago'
    ? 'bg-emerald-500/10 text-emerald-300'
    : status === 'Atrasado'
      ? 'bg-rose-500/10 text-rose-300'
      : 'bg-amber-500/10 text-amber-300';
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${classe}`}>{status}</span>;
}

function LancamentoAcoes({
  item,
  salvando,
  onDarBaixa,
  onEstornarBaixa,
  onEditar,
  onExcluir,
}: {
  item: LancamentoFinanceiroCRM;
  salvando: boolean;
  onDarBaixa: (item: LancamentoFinanceiroCRM) => void;
  onEstornarBaixa: (item: LancamentoFinanceiroCRM) => void;
  onEditar: (item: LancamentoFinanceiroCRM) => void;
  onExcluir: (item: LancamentoFinanceiroCRM) => void;
}) {
  const pago = item.status === 'pago';
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {pago ? (
        <button
          type="button"
          disabled={salvando}
          onClick={() => onEstornarBaixa(item)}
          aria-label={`Estornar baixa de ${item.descricao}`}
          title="Desfazer baixa"
          className="inline-flex min-h-9 min-w-9 animate-[crm-view-enter_220ms_cubic-bezier(0.22,1,0.36,1)_both] items-center justify-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" /><span>Estornar</span>
        </button>
      ) : (
        <BotaoDarBaixa item={item} salvando={salvando} onDarBaixa={onDarBaixa} />
      )}
      <button
        type="button"
        disabled={salvando}
        onClick={() => onEditar(item)}
        aria-label={`Editar ${item.descricao}`}
        title="Editar"
        className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/[0.12] text-zinc-300 hover:bg-elevated disabled:opacity-50"
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        disabled={salvando}
        onClick={() => onExcluir(item)}
        aria-label={`Excluir ${item.descricao}`}
        title="Excluir"
        className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-rose-500/20 text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

function BotaoDarBaixa({
  item,
  salvando,
  onDarBaixa,
}: {
  item: LancamentoFinanceiroCRM;
  salvando: boolean;
  onDarBaixa: (item: LancamentoFinanceiroCRM) => void;
}) {
  const [confirmado, setConfirmado] = useState(false);

  useEffect(() => {
    if (!confirmado) return;
    // Se a baixa não se confirmar (erro), o botão volta ao estado normal.
    const timer = window.setTimeout(() => setConfirmado(false), 2400);
    return () => window.clearTimeout(timer);
  }, [confirmado]);

  return (
    <motion.button
      type="button"
      disabled={salvando}
      onClick={() => {
        setConfirmado(true);
        onDarBaixa(item);
      }}
      aria-label={`Dar baixa em ${item.descricao}`}
      whileTap={{ scale: 0.92 }}
      animate={confirmado
        ? { scale: [1, 1.08, 1], backgroundColor: '#10B981', color: '#09090B' }
        : { scale: 1, backgroundColor: 'rgba(16,185,129,0.15)', color: '#A7F3D0' }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={`inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-xs font-semibold disabled:opacity-50 ${confirmado ? 'shadow-[0_0_24px_-6px_rgba(16,185,129,0.6)]' : 'hover:brightness-125'}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={confirmado ? 'ok' : 'idle'}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.4, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 26 }}
          className="inline-flex"
        >
          <CheckCircle2 className="h-4 w-4" />
        </motion.span>
      </AnimatePresence>
      <span>{confirmado ? 'Baixado' : 'Dar baixa'}</span>
    </motion.button>
  );
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-xs font-medium text-zinc-400">{label}</span>{children}</label>;
}
