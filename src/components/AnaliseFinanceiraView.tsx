'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  BarChart3,
  ChevronDown,
  CircleDollarSign,
  Printer,
  Settings2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { motion } from 'framer-motion';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type { ConfiguracoesFinanceiras } from '@/lib/crm-service';
import { chaveDataLocal, dataLocalHoje, formatarDataLocal, formatarMoeda, parseLocalDate } from '@/lib/crm-format';

type Periodo = 'mes_atual' | 'mes_anterior' | 'ultimos_3_meses' | 'ano_atual';
type FaixaDatas = { inicio: string; fim: string };
type LancamentoComCategoria = { nome: string; lancamentos: LancamentoFinanceiroCRM[]; valor: number };

const subscribeNoop = () => () => {};
const getServerToday = () => '';
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const CORES_CATEGORIAS = [
  '#10b981', '#38bdf8', '#f97316', '#a78bfa', '#f43f5e',
  '#eab308', '#14b8a6', '#6366f1', '#ec4899', '#84cc16',
];

function dataDoMes(ano: number, mes: number, dia = 1) {
  const data = new Date(ano, mes, dia, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

function faixaMes(ano: number, mes: number): FaixaDatas {
  const inicio = new Date(ano, mes, 1, 12);
  const fim = new Date(ano, mes + 1, 0, 12);
  return {
    inicio: dataDoMes(inicio.getFullYear(), inicio.getMonth()),
    fim: dataDoMes(fim.getFullYear(), fim.getMonth(), fim.getDate()),
  };
}

function obterFaixas(periodo: Periodo, hoje: string): { atual: FaixaDatas; anterior: FaixaDatas } {
  const [ano, mes] = hoje.split('-').map(Number);
  const mesAtual = mes - 1;
  if (periodo === 'mes_atual') {
    return { atual: faixaMes(ano, mesAtual), anterior: faixaMes(ano, mesAtual - 1) };
  }
  if (periodo === 'mes_anterior') {
    return { atual: faixaMes(ano, mesAtual - 1), anterior: faixaMes(ano, mesAtual - 2) };
  }
  if (periodo === 'ultimos_3_meses') {
    const inicio = new Date(ano, mesAtual - 2, 1, 12);
    const fim = new Date(ano, mesAtual + 1, 0, 12);
    const anteriorInicio = new Date(ano, mesAtual - 5, 1, 12);
    const anteriorFim = new Date(ano, mesAtual - 2, 0, 12);
    return {
      atual: {
        inicio: dataDoMes(inicio.getFullYear(), inicio.getMonth()),
        fim: dataDoMes(fim.getFullYear(), fim.getMonth(), fim.getDate()),
      },
      anterior: {
        inicio: dataDoMes(anteriorInicio.getFullYear(), anteriorInicio.getMonth()),
        fim: dataDoMes(anteriorFim.getFullYear(), anteriorFim.getMonth(), anteriorFim.getDate()),
      },
    };
  }
  return {
    atual: { inicio: `${ano}-01-01`, fim: `${ano}-12-31` },
    anterior: { inicio: `${ano - 1}-01-01`, fim: `${ano - 1}-12-31` },
  };
}

function dataReferencia(item: LancamentoFinanceiroCRM) {
  return item.status === 'pago'
    ? item.data_pagamento || item.data_vencimento
    : item.data_vencimento;
}

function dentroDaFaixa(item: LancamentoFinanceiroCRM, faixa: FaixaDatas) {
  const data = chaveDataLocal(dataReferencia(item));
  const dataLocal = parseLocalDate(data);
  const inicio = parseLocalDate(faixa.inicio);
  const fim = parseLocalDate(faixa.fim);
  return Boolean(dataLocal && inicio && fim && dataLocal >= inicio && dataLocal <= fim);
}

function somaLancamentos(items: LancamentoFinanceiroCRM[]) {
  return items.reduce((total, item) => total + (Number(item.valor) || 0), 0);
}

function mesesNaFaixa(faixa: FaixaDatas) {
  return Math.max(
    1,
    (Number(faixa.fim.slice(0, 4)) - Number(faixa.inicio.slice(0, 4))) * 12
      + Number(faixa.fim.slice(5, 7)) - Number(faixa.inicio.slice(5, 7)) + 1,
  );
}

function variacao(atual: number, anterior: number) {
  if (anterior === 0) return atual === 0 ? '0%' : 'Novo';
  const percentual = ((atual - anterior) / Math.abs(anterior)) * 100;
  const sinal = percentual > 0 ? '+' : '';
  return `${sinal}${percentual.toFixed(1).replace('.', ',')}%`;
}

function normalizar(texto: string) {
  return texto.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function ehCustoDireto(item: LancamentoFinanceiroCRM) {
  if (item.contrato_id) return true;
  const categoria = normalizar(item.categoria || '');
  return ['producao', 'freela', 'freelancer', 'transporte', 'alimentacao', 'equipamento', 'locacao', 'combustivel', 'job']
    .some((termo) => categoria.includes(termo));
}

function caminhoSuave(pontos: Array<{ x: number; y: number }>) {
  if (!pontos.length) return '';
  return pontos.reduce((path, ponto, indice) => {
    if (indice === 0) return `M ${ponto.x} ${ponto.y}`;
    const anterior = pontos[indice - 1];
    const meio = (anterior.x + ponto.x) / 2;
    return `${path} C ${meio} ${anterior.y}, ${meio} ${ponto.y}, ${ponto.x} ${ponto.y}`;
  }, '');
}

function valoresMensais(
  lancamentos: LancamentoFinanceiroCRM[],
  ano: number,
  tipo: 'receita' | 'despesa',
) {
  return Array.from({ length: 12 }, (_, mes) => lancamentos
    .filter((item) => {
      const data = chaveDataLocal(dataReferencia(item));
      return item.tipo === tipo
        && item.status === 'pago'
        && data.startsWith(`${ano}-`)
        && Number(data.slice(5, 7)) === mes + 1;
    })
    .reduce((total, item) => total + (Number(item.valor) || 0), 0));
}

function acumulados(valores: number[]) {
  let total = 0;
  return valores.map((valor) => {
    total += valor;
    return total;
  });
}

function Sparkline({ valores, cor, id }: { valores: number[]; cor: string; id: string }) {
  const largura = 180;
  const altura = 46;
  const maximo = Math.max(...valores, 0);
  const minimo = Math.min(...valores, 0);
  const amplitude = maximo - minimo || 1;
  const pontos = valores.map((valor, indice) => ({
    x: valores.length <= 1 ? largura / 2 : (indice / (valores.length - 1)) * largura,
    y: 4 + ((maximo - valor) / amplitude) * (altura - 8),
  }));
  const linha = caminhoSuave(pontos);
  const area = pontos.length ? `${linha} L ${largura} ${altura} L 0 ${altura} Z` : '';

  return (
    <svg viewBox={`0 0 ${largura} ${altura}`} className="h-12 w-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={cor} stopOpacity=".4" />
          <stop offset="100%" stopColor={cor} stopOpacity="0" />
        </linearGradient>
      </defs>
      {area && <motion.path d={area} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.3 }} />}
      {linha && <motion.path d={linha} fill="none" stroke={cor} strokeWidth="2.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />}
    </svg>
  );
}

function IndicadorTendencia({
  titulo,
  valor,
  variacaoTexto,
  legenda,
  cor,
  dados,
  id,
  icone: Icone,
  vazio,
}: {
  titulo: string;
  valor: number;
  variacaoTexto: string;
  legenda: string;
  cor: string;
  dados: number[];
  id: string;
  icone: typeof TrendingUp;
  vazio: boolean;
}) {
  const negativo = variacaoTexto.startsWith('-');
  return (
    <article className="min-w-0 rounded-2xl border border-white/15 bg-white/[0.09] p-4 shadow-lg shadow-black/40 backdrop-blur-xl sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-white/85">{titulo}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">{formatarMoeda(valor)}</p>
        </div>
        <span className="rounded-xl bg-white/10 p-2.5 text-white"><Icone className="h-5 w-5" /></span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${negativo ? 'bg-rose-400/15 text-rose-100' : 'bg-emerald-300/15 text-emerald-100'}`}>
          {variacaoTexto}
        </span>
        <span className="text-[10px] text-white/85">contra o período anterior</span>
      </div>
      <div className="mt-3 h-12">
        <Sparkline valores={dados} cor={cor} id={id} />
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-white/85">{legenda}</p>
      {vazio && <p className="mt-2 text-[11px] text-white/85">Sem lançamentos confirmados neste período.</p>}
    </article>
  );
}

function graficoAcumulado(
  recebidos: number[],
  gastos: number[],
  sobras: number[],
  largura: number,
  altura: number,
  topo: number,
  esquerda: number,
  direita: number,
  baixo: number,
) {
  const maximoDados = Math.max(...recebidos, ...gastos, ...sobras, 0);
  const minimoDados = Math.min(...recebidos, ...gastos, ...sobras, 0);
  const amplitudeDados = maximoDados - minimoDados;
  const maximo = amplitudeDados > 0 ? maximoDados + amplitudeDados * 0.12 : 1;
  const minimo = amplitudeDados > 0 && minimoDados < 0 ? minimoDados - amplitudeDados * 0.12 : 0;
  const amplitude = maximo - minimo || 1;
  const pontos = (valores: number[]) => valores.map((valor, indice) => ({
    x: esquerda + (indice / 11) * (largura - esquerda - direita),
    y: topo + ((maximo - valor) / amplitude) * (altura - topo - baixo),
  }));
  const recebido = pontos(recebidos);
  const gasto = pontos(gastos);
  const sobra = pontos(sobras);
  const baseline = altura - baixo;
  const areaRecebido = recebido.length
    ? `${caminhoSuave(recebido)} L ${recebido[recebido.length - 1].x} ${baseline} L ${recebido[0].x} ${baseline} Z`
    : '';
  return {
    maximo,
    minimo,
    baseline,
    recebido,
    gasto,
    sobra,
    linhaRecebido: caminhoSuave(recebido),
    linhaGasto: caminhoSuave(gasto),
    linhaSobra: caminhoSuave(sobra),
    areaRecebido,
  };
}

export default function AnaliseFinanceiraView({
  lancamentos,
  contratos,
  configuracoes,
  onIrParaConfigurarImpostos,
}: {
  lancamentos: LancamentoFinanceiroCRM[];
  contratos: ContratoCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  onIrParaConfigurarImpostos: () => void;
}) {
  const hojeSnapshot = useSyncExternalStore(subscribeNoop, dataLocalHoje, getServerToday);
  const hoje = hojeSnapshot || dataLocalHoje();
  const [periodo, setPeriodo] = useState<Periodo>('mes_atual');
  const [categoriaAberta, setCategoriaAberta] = useState<string | null>(null);
  const [impostosAberto, setImpostosAberto] = useState(false);
  const [dreAberto, setDreAberto] = useState(false);
  const [categoriaHover, setCategoriaHover] = useState<string | null>(null);
  const [mesGraficoAtivo, setMesGraficoAtivo] = useState<number | null>(null);
  const anoAtual = Number(hoje.slice(0, 4)) || new Date().getFullYear();
  const mesAtual = Number(hoje.slice(5, 7)) || 1;

  const faixas = useMemo(() => obterFaixas(periodo, hoje), [periodo, hoje]);
  const calculos = useMemo(() => {
    const itensPeriodo = lancamentos.filter((item) => dentroDaFaixa(item, faixas.atual));
    const itensAnteriores = lancamentos.filter((item) => dentroDaFaixa(item, faixas.anterior));
    const receitasPagas = itensPeriodo.filter((item) => item.tipo === 'receita' && item.status === 'pago');
    const despesasPagas = itensPeriodo.filter((item) => item.tipo === 'despesa' && item.status === 'pago');
    const receitasAnteriores = itensAnteriores.filter((item) => item.tipo === 'receita' && item.status === 'pago');
    const despesasAnteriores = itensAnteriores.filter((item) => item.tipo === 'despesa' && item.status === 'pago');
    const recebido = somaLancamentos(receitasPagas);
    const gasto = somaLancamentos(despesasPagas);
    const recebidoAnterior = somaLancamentos(receitasAnteriores);
    const gastoAnterior = somaLancamentos(despesasAnteriores);
    const despesasDiretas = despesasPagas.filter(ehCustoDireto);
    const despesasOperacionais = despesasPagas.filter((item) => !ehCustoDireto(item));
    const despesasNoPeriodo = itensPeriodo.filter((item) => item.tipo === 'despesa');
    const categoriasPorNome = new Map<string, LancamentoFinanceiroCRM[]>();
    for (const item of despesasNoPeriodo) {
      const nome = item.categoria?.trim() || 'Sem categoria';
      categoriasPorNome.set(nome, [...(categoriasPorNome.get(nome) || []), item]);
    }
    const categorias: LancamentoComCategoria[] = [...categoriasPorNome.entries()]
      .map(([nome, items]) => ({ nome, lancamentos: items, valor: somaLancamentos(items) }))
      .sort((a, b) => b.valor - a.valor);
    const despesasAbertas = despesasNoPeriodo.filter((item) => item.status !== 'pago');
    const fixosMensais = configuracoes.custos_fixos_mensais.reduce(
      (total, custo) => total + Math.max(0, Number(custo.valor) || 0),
      0,
    );
    const impostoMensalMei = configuracoes.custos_fixos_mensais
      .filter((custo) => custo.categoria === 'Imposto')
      .reduce((total, custo) => total + Math.max(0, Number(custo.valor) || 0), 0) || 86.05;
    const quantidadeMeses = mesesNaFaixa(faixas.atual);
    const imposto = configuracoes.regime_tributario === 'mei'
      ? impostoMensalMei * quantidadeMeses
      : recebido * Math.max(0, Number(configuracoes.aliquota_imposto) || 0) / 100;
    const margem = recebido > 0 ? (recebido - gasto) / recebido * 100 : 0;
    const lucroLiquido = recebido - imposto - somaLancamentos(despesasDiretas) - somaLancamentos(despesasOperacionais);
    const margemLiquida = recebido > 0 ? lucroLiquido / recebido * 100 : 0;
    const recebidosAnuais = valoresMensais(lancamentos, anoAtual, 'receita');
    const gastosAnuais = valoresMensais(lancamentos, anoAtual, 'despesa');
    const recebidosAcumulados = acumulados(recebidosAnuais);
    const gastosAcumulados = acumulados(gastosAnuais);
    const sobrasAcumuladas = recebidosAcumulados.map((valor, indice) => valor - gastosAcumulados[indice]);
    const faturamentoAno = somaLancamentos(lancamentos.filter((item) => {
      const data = chaveDataLocal(dataReferencia(item));
      return item.tipo === 'receita' && item.status === 'pago' && data.startsWith(`${anoAtual}-`);
    }));
    const gastoAno = somaLancamentos(lancamentos.filter((item) => {
      const data = chaveDataLocal(dataReferencia(item));
      return item.tipo === 'despesa' && item.status === 'pago' && data.startsWith(`${anoAtual}-`);
    }));
    return {
      itensPeriodo,
      recebido,
      gasto,
      recebidoAnterior,
      gastoAnterior,
      despesasDiretas: somaLancamentos(despesasDiretas),
      despesasOperacionais: somaLancamentos(despesasOperacionais),
      despesasAbertas: somaLancamentos(despesasAbertas),
      despesasPagasValor: gasto,
      categorias,
      fixosMensais,
      imposto,
      margem,
      lucroLiquido,
      margemLiquida,
      recebidosAnuais,
      gastosAnuais,
      recebidosAcumulados,
      gastosAcumulados,
      sobrasAcumuladas,
      faturamentoAno,
      gastoAno,
      hasLancamentosPeriodo: itensPeriodo.length > 0,
      hasReceitasPagas: receitasPagas.length > 0,
      hasDespesasPagas: despesasPagas.length > 0,
    };
  }, [anoAtual, configuracoes, faixas, lancamentos]);

  const contratosAtivos = contratos.filter((contrato) => {
    const status = normalizar(contrato.status || '');
    return !status.includes('cancel') && !status.includes('final') && !status.includes('conclu') && !status.includes('encerr');
  }).length;
  const saldoPeriodo = calculos.recebido - calculos.gasto;
  const regimetributarioLabel = configuracoes.regime_tributario === 'mei'
    ? 'MEI (Microempreendedor Individual)'
    : configuracoes.regime_tributario === 'simples'
      ? `Simples Nacional (${Number(configuracoes.aliquota_imposto) || 0}%)`
      : `Personalizado (${Number(configuracoes.aliquota_imposto) || 0}%)`;
  const [recebidoSpark, gastoSpark, sobraSpark] = useMemo(() => {
    const recebidos = calculos.recebidosAnuais.slice(0, mesAtual);
    const gastos = calculos.gastosAnuais.slice(0, mesAtual);
    return [recebidos, gastos, recebidos.map((valor, indice) => valor - gastos[indice])];
  }, [calculos.gastosAnuais, calculos.recebidosAnuais, mesAtual]);

  const chart = useMemo(
    () => graficoAcumulado(
      calculos.recebidosAcumulados,
      calculos.gastosAcumulados,
      calculos.sobrasAcumuladas,
      780,
      290,
      22,
      62,
      18,
      38,
    ),
    [calculos.gastosAcumulados, calculos.recebidosAcumulados, calculos.sobrasAcumuladas],
  );
  const totalDespesasCategorias = calculos.categorias.reduce((total, categoria) => total + categoria.valor, 0);
  const circumference = 2 * Math.PI * 58;
  const segmentosDonut = calculos.categorias.reduce<Array<{
    categoria: LancamentoComCategoria;
    comprimento: number;
    offset: number;
  }>>((segmentos, categoria) => {
    const anterior = segmentos[segmentos.length - 1];
    const offset = anterior ? anterior.offset + anterior.comprimento : 0;
    const proporcao = totalDespesasCategorias > 0 ? categoria.valor / totalDespesasCategorias : 0;
    return [...segmentos, { categoria, comprimento: proporcao * circumference, offset }];
  }, []);
  const categoriaSelecionada = calculos.categorias.find((categoria) => categoria.nome === categoriaAberta);

  return (
    <div className="contract-print-target min-w-0 space-y-5 rounded-3xl bg-obsidian p-3 text-zinc-50 sm:space-y-6 sm:p-5 print:space-y-4 print:rounded-none print:p-0">
      <section className="rounded-3xl bg-gradient-to-b from-[#121216] via-[#121216] to-[#09090B] p-4 pb-7 sm:p-6 sm:pb-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-emerald-200">
              <BarChart3 className="h-4 w-4" /> Gestão baseada em dados
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">ANÁLISE FINANCEIRA</h2>
            <p className="mt-2 text-sm text-zinc-200">Visão geral completa das suas finanças</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row print:hidden">
            <label className="sr-only" htmlFor="analise-financeira-periodo">Período da análise</label>
            <select
              id="analise-financeira-periodo"
              value={periodo}
              onChange={(event) => setPeriodo(event.target.value as Periodo)}
              className="min-h-11 rounded-xl border border-white/20 bg-card/40 px-3 text-base text-white outline-none focus:border-emerald-500/30 sm:text-sm"
            >
              <option value="mes_atual">Esse mês</option>
              <option value="mes_anterior">Mês anterior</option>
              <option value="ultimos_3_meses">Últimos 3 meses</option>
              <option value="ano_atual">Este ano</option>
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl obs-card px-4 text-sm font-bold text-zinc-100 transition hover:bg-emerald-500/10"
            >
              <Printer className="h-4 w-4" /> Relatório completo
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <IndicadorTendencia
            titulo="DINHEIRO RECEBIDO"
            valor={calculos.recebido}
            variacaoTexto={variacao(calculos.recebido, calculos.recebidoAnterior)}
            legenda="o que entrou na conta no período"
            cor="#34d399"
            dados={recebidoSpark}
            id="spark-recebido"
            icone={TrendingUp}
            vazio={!calculos.hasReceitasPagas}
          />
          <IndicadorTendencia
            titulo="DINHEIRO GASTO"
            valor={calculos.gasto}
            variacaoTexto={variacao(calculos.gasto, calculos.gastoAnterior)}
            legenda="o que saiu da conta no período"
            cor="#fb923c"
            dados={gastoSpark}
            id="spark-gasto"
            icone={TrendingDown}
            vazio={!calculos.hasDespesasPagas}
          />
          <IndicadorTendencia
            titulo="SOBROU NO PERÍODO"
            valor={saldoPeriodo}
            variacaoTexto={variacao(saldoPeriodo, calculos.recebidoAnterior - calculos.gastoAnterior)}
            legenda={`contra o período anterior · margem de ${calculos.margem.toFixed(1).replace('.', ',')}%`}
            cor="#67e8f9"
            dados={sobraSpark}
            id="spark-sobra"
            icone={CircleDollarSign}
            vazio={!calculos.hasLancamentosPeriodo}
          />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">CONTRATOS EM ANDAMENTO</p>
          <p className="mt-2 text-3xl font-bold text-zinc-50">{contratosAtivos}</p>
          <p className="mt-1 text-sm text-zinc-400">trabalhos ativos neste momento</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">CUSTO DIRETO</p>
          <p className="mt-2 text-2xl font-bold text-zinc-50">{formatarMoeda(calculos.despesasDiretas)}</p>
          <p className="mt-1 text-sm text-zinc-400">
            {calculos.recebido > 0 ? `${(calculos.despesasDiretas / calculos.recebido * 100).toFixed(1).replace('.', ',')}%` : '0%'} do que você recebeu
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">DESPESA OPERACIONAL</p>
          <p className="mt-2 text-2xl font-bold text-zinc-50">{formatarMoeda(calculos.despesasOperacionais)}</p>
          <p className="mt-1 text-sm text-zinc-400">A estrutura, que sai mesmo sem ensaio</p>
          <p className="mt-2 text-xs text-zinc-400">Custos fixos cadastrados: {formatarMoeda(calculos.fixosMensais)} / mês</p>
        </div>
      </section>

      <section className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-lg font-bold text-zinc-50">Evolução de {anoAtual}</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Apenas valores confirmados. O que ainda está no boleto de alguém não entra nesta linha.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs sm:flex sm:flex-wrap sm:justify-end sm:gap-4">
            <ResumoLegenda cor="#059669" titulo="Recebido" valor={calculos.faturamentoAno} />
            <ResumoLegenda cor="#ea580c" titulo="Gasto" valor={calculos.gastoAno} />
            <ResumoLegenda cor="#0e7490" titulo="Sobrou" valor={calculos.faturamentoAno - calculos.gastoAno} />
          </div>
        </div>
        {!calculos.faturamentoAno && !calculos.gastoAno && (
          <p className="mt-4 rounded-xl bg-elevated px-3 py-2 text-xs text-zinc-400">
            Ainda não há pagamentos confirmados neste ano. O gráfico será atualizado automaticamente.
          </p>
        )}
        <div className="mt-4 w-full overflow-x-auto">
          <svg
            viewBox="0 0 780 290"
            className="h-auto min-w-[620px] w-full"
            role="img"
            aria-label={`Evolução acumulada de receitas e despesas em ${anoAtual}`}
          >
            <defs>
              <linearGradient id="analise-area-recebido" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity=".18" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3].map((indice) => {
              const y = 22 + indice * ((290 - 22 - 38) / 3);
              const valor = chart.maximo - indice / 3 * (chart.maximo - chart.minimo);
              const absoluto = Math.abs(valor);
              const compacto = absoluto >= 1000 ? `${(absoluto / 1000).toFixed(1).replace('.', ',')}mil` : Math.round(absoluto).toString();
              const label = `${valor < 0 ? '-' : ''}${compacto}`;
              return (
                <g key={indice}>
                  <line x1="62" x2="762" y1={y} y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 5" />
                  <text x="54" y={y + 4} textAnchor="end" fill="#71717A" fontSize="10">{label}</text>
                </g>
              );
            })}
            <motion.path d={chart.areaRecebido} fill="url(#analise-area-recebido)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.4 }} />
            <motion.path d={chart.linhaRecebido} fill="none" stroke="#10B981" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 0.0, ease: [0.22, 1, 0.36, 1] }} />
            <motion.path d={chart.linhaGasto} fill="none" stroke="#F43F5E" strokeWidth="2.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 0.12, ease: [0.22, 1, 0.36, 1] }} />
            <motion.path d={chart.linhaSobra} fill="none" stroke="#D4AF37" strokeWidth="2.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 0.24, ease: [0.22, 1, 0.36, 1] }} />
            {MESES.map((mes, indice) => {
              const atual = indice === mesAtual - 1;
              const pontos = [
                { nome: 'Recebido', valor: calculos.recebidosAcumulados[indice], ponto: chart.recebido[indice], cor: '#10B981' },
                { nome: 'Gasto', valor: calculos.gastosAcumulados[indice], ponto: chart.gasto[indice], cor: '#F43F5E' },
                { nome: 'Sobrou', valor: calculos.sobrasAcumuladas[indice], ponto: chart.sobra[indice], cor: '#D4AF37' },
              ];
              return (
                <g key={mes}>
                  <text
                    x={chart.recebido[indice].x}
                    y="278"
                    textAnchor="middle"
                    fill={atual ? '#FAFAFA' : '#71717A'}
                    fontSize="10"
                    fontWeight={atual ? '700' : '400'}
                  >
                    {mes}
                  </text>
                  {pontos.map(({ nome, valor, ponto, cor }) => (
                    <circle
                      key={nome}
                      cx={ponto.x}
                      cy={ponto.y}
                      r={atual ? 5 : 3}
                      fill="#121216"
                      stroke={cor}
                      strokeWidth={atual ? 3 : 2}
                      tabIndex={0}
                      aria-label={`${mes}: ${nome} acumulado ${formatarMoeda(valor)}`}
                    >
                      <title>{`${mes} · ${nome}: ${formatarMoeda(valor)} acumulados`}</title>
                    </circle>
                  ))}
                  <rect
                    x={chart.recebido[indice].x - 18}
                    y="22"
                    width="36"
                    height="230"
                    fill="transparent"
                    role="button"
                    tabIndex={0}
                    aria-label={`${mes}: Recebido ${formatarMoeda(calculos.recebidosAcumulados[indice])}, gasto ${formatarMoeda(calculos.gastosAcumulados[indice])}, sobrou ${formatarMoeda(calculos.sobrasAcumuladas[indice])}`}
                    onMouseEnter={() => setMesGraficoAtivo(indice)}
                    onFocus={() => setMesGraficoAtivo(indice)}
                    onClick={() => setMesGraficoAtivo(indice)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setMesGraficoAtivo(indice);
                      }
                    }}
                  />
                </g>
              );
            })}
          </svg>
        </div>
        {mesGraficoAtivo !== null && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-elevated px-3 py-2 text-xs" aria-live="polite">
            <span className="font-bold text-zinc-300">{MESES[mesGraficoAtivo]} · acumulado</span>
            <span className="text-emerald-300">Recebido {formatarMoeda(calculos.recebidosAcumulados[mesGraficoAtivo])}</span>
            <span className="text-orange-300">Gasto {formatarMoeda(calculos.gastosAcumulados[mesGraficoAtivo])}</span>
            <span className="text-cyan-300">Sobrou {formatarMoeda(calculos.sobrasAcumuladas[mesGraficoAtivo])}</span>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-6">
        <div>
          <h3 className="text-lg font-bold text-zinc-50">Para onde foi o dinheiro</h3>
          <p className="mt-1 text-sm text-zinc-400">
            {calculos.categorias.length} categorias no período. Clique numa delas para ver despesa por despesa. A lista mostra o que já saiu e o que ainda vai sair.
          </p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-emerald-500/10 p-3 sm:p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">JÁ SAIU</p>
            <p className="mt-1 text-lg font-bold text-emerald-200 sm:text-xl">{formatarMoeda(calculos.despesasPagasValor)}</p>
          </div>
          <div className="rounded-xl bg-amber-500/10 p-3 sm:p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">AINDA A PAGAR</p>
            <p className="mt-1 text-lg font-bold text-amber-200 sm:text-xl">{formatarMoeda(calculos.despesasAbertas)}</p>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(230px,0.8fr)_minmax(0,1.2fr)] lg:items-center">
          <div className="mx-auto w-full max-w-[280px]">
            <svg viewBox="0 0 180 180" className="mx-auto w-full" role="img" aria-label="Despesas por categoria">
              <circle cx="90" cy="90" r="58" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="24" />
              {segmentosDonut.map(({ categoria, comprimento, offset }, indice) => {
                const cor = CORES_CATEGORIAS[indice % CORES_CATEGORIAS.length];
                const selecionada = categoriaHover === categoria.nome || categoriaAberta === categoria.nome;
                return (
                  <circle
                    key={categoria.nome}
                    cx="90"
                    cy="90"
                    r="58"
                    fill="none"
                    stroke={cor}
                    strokeWidth={selecionada ? 30 : 24}
                    strokeDasharray={`${comprimento} ${Math.max(0, circumference - comprimento)}`}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 90 90)"
                    className="cursor-pointer transition-all"
                    role="button"
                    tabIndex={0}
                    aria-label={`${categoria.nome}: ${formatarMoeda(categoria.valor)}. Clique para ver os lançamentos.`}
                    onMouseEnter={() => setCategoriaHover(categoria.nome)}
                    onMouseLeave={() => setCategoriaHover(null)}
                    onFocus={() => setCategoriaHover(categoria.nome)}
                    onBlur={() => setCategoriaHover(null)}
                    onClick={() => setCategoriaAberta((atual) => atual === categoria.nome ? null : categoria.nome)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setCategoriaAberta((atual) => atual === categoria.nome ? null : categoria.nome);
                      }
                    }}
                  >
                    <title>{`${categoria.nome}: ${formatarMoeda(categoria.valor)}`}</title>
                  </circle>
                );
              })}
              <circle cx="90" cy="90" r="43" fill="#121216" pointerEvents="none" />
              <text x="90" y="84" textAnchor="middle" fill="#71717A" fontSize="9" fontWeight="600">TOTAL</text>
              <text x="90" y="101" textAnchor="middle" fill="#FAFAFA" fontSize="12" fontWeight="700">
                {formatarMoeda(totalDespesasCategorias)}
              </text>
            </svg>
            {!calculos.categorias.length && (
              <p className="text-center text-xs text-zinc-400">Sem despesas neste período.</p>
            )}
          </div>

          <div className="space-y-2">
            {calculos.categorias.map((categoria, indice) => {
              const selecionada = categoriaAberta === categoria.nome;
              const cor = CORES_CATEGORIAS[indice % CORES_CATEGORIAS.length];
              const percentual = totalDespesasCategorias > 0 ? categoria.valor / totalDespesasCategorias * 100 : 0;
              return (
                <button
                  type="button"
                  key={categoria.nome}
                  onClick={() => setCategoriaAberta((atual) => atual === categoria.nome ? null : categoria.nome)}
                  onMouseEnter={() => setCategoriaHover(categoria.nome)}
                  onMouseLeave={() => setCategoriaHover(null)}
                  className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-2.5 text-left transition sm:gap-3 sm:px-3 ${selecionada ? 'bg-white/[0.06]' : 'hover:bg-white/[0.05]'}`}
                  aria-expanded={selecionada}
                >
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: cor }} />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-zinc-300 sm:text-sm">{categoria.nome}</span>
                  <span className="shrink-0 text-[10px] text-zinc-400">{categoria.lancamentos.length}x</span>
                  <span className="shrink-0 text-xs font-bold text-zinc-100 sm:text-sm">{formatarMoeda(categoria.valor)}</span>
                  <span className="w-10 shrink-0 text-right text-[10px] text-zinc-400">{percentual.toFixed(0)}%</span>
                </button>
              );
            })}
            {!calculos.categorias.length && (
              <p className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-sm text-zinc-400">
                Não há lançamentos de despesa para exibir nesta seleção.
              </p>
            )}
          </div>
        </div>

        {categoriaSelecionada && (
          <div className="mt-5 overflow-hidden rounded-xl border border-white/[0.08]">
            <div className="border-b border-white/[0.08] bg-elevated px-4 py-3">
              <h4 className="text-sm font-bold text-zinc-100">{categoriaSelecionada.nome}</h4>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {categoriaSelecionada.lancamentos.map((item) => (
                <div key={item.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">{item.descricao}</p>
                    <p className="mt-0.5 text-xs text-zinc-400">{formatarDataLocal(item.status === 'pago' ? item.data_pagamento || item.data_vencimento : item.data_vencimento)}</p>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${item.status === 'pago' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                      {item.status === 'pago' ? 'Pago' : 'A pagar'}
                    </span>
                    <span className="text-sm font-bold text-zinc-50">{formatarMoeda(item.valor)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <article className="overflow-hidden rounded-2xl bg-[#15120a] border border-[#D4AF37]/25 text-white shadow-sm">
          <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
            <button type="button" onClick={() => setImpostosAberto((aberto) => !aberto)} aria-expanded={impostosAberto} className="flex min-w-0 flex-1 items-start gap-3 text-left">
              <span className="rounded-xl bg-white/10 p-2.5"><Wallet className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-base font-bold">Calculadora de impostos</span>
                <span className="mt-1 block text-xs text-amber-100/80">{regimetributarioLabel}</span>
                <span className="mt-2 block text-sm font-semibold">Estimativa: {formatarMoeda(calculos.imposto)}</span>
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={onIrParaConfigurarImpostos} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-xs font-bold hover:bg-white/20 sm:px-3">
                <Settings2 className="h-4 w-4" /> Configurar
              </button>
              <button type="button" onClick={() => setImpostosAberto((aberto) => !aberto)} aria-label={impostosAberto ? 'Recolher calculadora de impostos' : 'Expandir calculadora de impostos'} className="rounded-lg p-2 hover:bg-white/10">
                <ChevronDown className={`h-5 w-5 transition-transform ${impostosAberto ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>
          {impostosAberto && (
            <div className="border-t border-white/15 px-4 py-4 text-sm sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-amber-100/80">Receita bruta confirmada no período</span>
                <span className="font-semibold">{formatarMoeda(calculos.recebido)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-amber-100/80">{configuracoes.regime_tributario === 'mei' ? `DAS mensal × ${mesesNaFaixa(faixas.atual)} mês(es)` : `Alíquota aplicada (${Number(configuracoes.aliquota_imposto) || 0}%)`}</span>
                <span className="font-bold">{formatarMoeda(calculos.imposto)}</span>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-amber-100/70">Estimativa informativa calculada com os dados e o regime tributário cadastrados. Confirme os valores com sua contabilidade.</p>
            </div>
          )}
        </article>

        <article className="overflow-hidden rounded-2xl bg-card text-white shadow-sm">
          <button type="button" onClick={() => setDreAberto((aberto) => !aberto)} aria-expanded={dreAberto} className="flex w-full items-start justify-between gap-3 p-4 text-left sm:p-5">
            <span className="flex min-w-0 items-start gap-3">
              <span className="rounded-xl bg-white/10 p-2.5"><Wallet className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-base font-bold">Balanço contábil (DRE)</span>
                <span className="mt-1 block text-xs text-zinc-300">Esse período · da receita bruta ao que sobrou de verdade</span>
                <span className="mt-3 block text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-100/75">LUCRO LÍQUIDO</span>
                <span className="mt-0.5 block text-2xl font-bold">{formatarMoeda(calculos.lucroLiquido)}</span>
                <span className={`mt-1 block text-xs font-semibold ${calculos.margemLiquida >= 0 ? 'text-emerald-200' : 'text-rose-200'}`}>
                  margem de {calculos.margemLiquida.toFixed(1).replace('.', ',')}%
                </span>
              </span>
            </span>
            <ChevronDown className={`mt-1 h-5 w-5 shrink-0 transition-transform ${dreAberto ? 'rotate-180' : ''}`} />
          </button>
          {dreAberto && (
            <div className="space-y-2 border-t border-white/15 px-4 py-4 text-sm sm:px-5">
              <LinhaDRE rotulo="(+) Receita Bruta Recebida" valor={calculos.recebido} positivo />
              <LinhaDRE rotulo="(-) Provisão de Impostos" valor={calculos.imposto} />
              <LinhaDRE rotulo="(-) Custos Diretos (Produção / Jobs)" valor={calculos.despesasDiretas} />
              <div className="my-3 border-t border-white/15" />
              <LinhaDRE rotulo="(=) Margem de Contribuição" valor={calculos.recebido - calculos.imposto - calculos.despesasDiretas} destaque />
              <LinhaDRE rotulo="(-) Despesas Operacionais (Estrutura Fixa)" valor={calculos.despesasOperacionais} />
              <div className="my-3 border-t border-white/15" />
              <LinhaDRE rotulo={`(=) Lucro Líquido Real (Margem ${calculos.margemLiquida.toFixed(1).replace('.', ',')}%)`} valor={calculos.lucroLiquido} destaque />
            </div>
          )}
        </article>
      </section>
    </div>
  );
}

function ResumoLegenda({ cor, titulo, valor }: { cor: string; titulo: string; valor: number }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 whitespace-nowrap text-[10px] font-semibold text-zinc-400 sm:text-xs">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: cor }} /> {titulo}
      </p>
      <p className="mt-1 truncate text-xs font-bold text-zinc-100 sm:text-sm">{formatarMoeda(valor)}</p>
    </div>
  );
}

function LinhaDRE({
  rotulo,
  valor,
  positivo = false,
  destaque = false,
}: {
  rotulo: string;
  valor: number;
  positivo?: boolean;
  destaque?: boolean;
}) {
  return (
    <div className={`flex items-start justify-between gap-3 ${destaque ? 'font-bold text-white' : 'text-zinc-200'}`}>
      <span className="text-xs leading-relaxed sm:text-sm">{rotulo}</span>
      <span className={`shrink-0 text-xs sm:text-sm ${positivo ? 'text-emerald-200' : ''}`}>{formatarMoeda(valor)}</span>
    </div>
  );
}
