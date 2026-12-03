'use client';

import { useMemo, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CalendarClock,
  ChevronDown,
  CircleDollarSign,
  Info,
  PiggyBank,
  Plus,
  Printer,
  Receipt,
  Scale,
  Settings2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type { ConfiguracoesFinanceiras } from '@/lib/crm-service';
import { chaveDataLocal, dataLocalHoje, formatarDataLocal, formatarMoeda, parseLocalDate } from '@/lib/crm-format';
import { AnimatedCurrency, SlidingTabIndicator } from '@/components/ui/MotionPrimitives';
import Recolhivel from '@/components/ui/Recolhivel';
import AjudaTermo from '@/components/ui/AjudaTermo';

type Periodo = 'mes_atual' | 'mes_anterior' | 'ultimos_3_meses' | 'ano_atual';
type FaixaDatas = { inicio: string; fim: string };
type CategoriaGasto = { nome: string; lancamentos: LancamentoFinanceiroCRM[]; valor: number };
type Balde = {
  rotulo: string;
  rotuloLongo: string;
  faixa: FaixaDatas;
  futuro: boolean;
  recebido: number;
  gasto: number;
};

const subscribeNoop = () => () => {};
const getServerToday = () => '';
const NOMES_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const CORES_CATEGORIAS = [
  '#10B981', '#D4AF37', '#F43F5E', '#F59E0B', '#34D399',
  '#E5C158', '#2DD4BF', '#A1A1AA', '#FB7185', '#84CC16',
];
const PERIODOS: Array<{ id: Periodo; rotulo: string }> = [
  { id: 'mes_atual', rotulo: 'Este mês' },
  { id: 'mes_anterior', rotulo: 'Mês passado' },
  { id: 'ultimos_3_meses', rotulo: 'Últimos 3 meses' },
  { id: 'ano_atual', rotulo: 'Este ano' },
];
const CATEGORIAS_VISIVEIS = 5;

/* -------------------------------------------------------------------------- */
/* Datas e períodos                                                            */
/* -------------------------------------------------------------------------- */

function dataDoMes(ano: number, mes: number, dia = 1) {
  const data = new Date(ano, mes, dia, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

function faixaMes(ano: number, mes: number): FaixaDatas {
  const fim = new Date(ano, mes + 1, 0, 12);
  return {
    inicio: dataDoMes(ano, mes),
    fim: dataDoMes(fim.getFullYear(), fim.getMonth(), fim.getDate()),
  };
}

function faixaEntreMeses(ano: number, mesInicio: number, mesFim: number): FaixaDatas {
  const inicio = new Date(ano, mesInicio, 1, 12);
  const fim = new Date(ano, mesFim + 1, 0, 12);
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
    return { atual: faixaEntreMeses(ano, mesAtual - 2, mesAtual), anterior: faixaEntreMeses(ano, mesAtual - 5, mesAtual - 3) };
  }
  // Ano: compara com o mesmo trecho do ano passado (jan. até o mês atual), para a comparação ser justa.
  return {
    atual: { inicio: `${ano}-01-01`, fim: `${ano}-12-31` },
    anterior: faixaEntreMeses(ano - 1, 0, mesAtual),
  };
}

/** "YYYY-MM" de cada mês dentro da faixa. */
function mesesDaFaixa(faixa: FaixaDatas) {
  const meses: string[] = [];
  let ano = Number(faixa.inicio.slice(0, 4));
  let mes = Number(faixa.inicio.slice(5, 7));
  const fim = faixa.fim.slice(0, 7);
  for (let guarda = 0; guarda < 36; guarda += 1) {
    const chave = `${ano}-${String(mes).padStart(2, '0')}`;
    if (chave > fim) break;
    meses.push(chave);
    mes += 1;
    if (mes > 12) { mes = 1; ano += 1; }
  }
  return meses;
}

/** Nome do período para usar no meio de uma frase: "em novembro de 2026", "de setembro a novembro de 2026", "em 2026". */
function frasePeriodo(faixa: FaixaDatas) {
  const anoInicio = Number(faixa.inicio.slice(0, 4));
  const anoFim = Number(faixa.fim.slice(0, 4));
  const mesInicio = Number(faixa.inicio.slice(5, 7)) - 1;
  const mesFim = Number(faixa.fim.slice(5, 7)) - 1;
  if (anoInicio === anoFim && mesInicio === 0 && mesFim === 11) return `em ${anoInicio}`;
  if (anoInicio === anoFim && mesInicio === mesFim) return `em ${NOMES_MESES[mesInicio]} de ${anoInicio}`;
  if (anoInicio === anoFim) return `de ${NOMES_MESES[mesInicio]} a ${NOMES_MESES[mesFim]} de ${anoInicio}`;
  return `de ${NOMES_MESES[mesInicio]} de ${anoInicio} a ${NOMES_MESES[mesFim]} de ${anoFim}`;
}

/** Nome curto do período anterior para comparações: "outubro", "junho a agosto", "jan. a nov. de 2025". */
function nomeComparacao(faixa: FaixaDatas, anoReferencia: number) {
  const anoInicio = Number(faixa.inicio.slice(0, 4));
  const anoFim = Number(faixa.fim.slice(0, 4));
  const mesInicio = Number(faixa.inicio.slice(5, 7)) - 1;
  const mesFim = Number(faixa.fim.slice(5, 7)) - 1;
  const sufixo = anoFim === anoReferencia ? '' : ` de ${anoFim}`;
  if (anoInicio === anoFim && mesInicio === mesFim) return `${NOMES_MESES[mesInicio]}${sufixo}`;
  if (anoInicio === anoFim) return `${NOMES_MESES[mesInicio]} a ${NOMES_MESES[mesFim]}${sufixo}`;
  return `${NOMES_MESES[mesInicio]} de ${anoInicio} a ${NOMES_MESES[mesFim]} de ${anoFim}`;
}

function capitalizar(texto: string) {
  return texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

function plural(quantidade: number, singular: string, pluralTexto: string) {
  return `${quantidade} ${quantidade === 1 ? singular : pluralTexto}`;
}

/* -------------------------------------------------------------------------- */
/* Lançamentos                                                                 */
/* -------------------------------------------------------------------------- */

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

function normalizar(texto: string) {
  return texto.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Despesa que é pagamento de imposto (DAS, Simples, INSS…). Nunca entra como custo do trabalho nem gasto fixo. */
function ehImposto(item: LancamentoFinanceiroCRM) {
  const categoria = normalizar(item.categoria || '');
  if (/\b(imposto|impostos|tributo|tributos|das|das-mei|simples|inss|iss|darf)\b/.test(categoria)) return true;
  const descricao = item.descricao || '';
  return /\bDAS\b/.test(descricao) || /\bimposto/.test(normalizar(descricao));
}

function ehCustoDoTrabalho(item: LancamentoFinanceiroCRM) {
  if (ehImposto(item)) return false;
  if (item.contrato_id) return true;
  const categoria = normalizar(item.categoria || '');
  return ['producao', 'freela', 'freelancer', 'equipe', 'transporte', 'alimentacao', 'equipamento', 'locacao', 'combustivel', 'job']
    .some((termo) => categoria.includes(termo));
}

function valorDasMensal(configuracoes: ConfiguracoesFinanceiras) {
  return configuracoes.custos_fixos_mensais
    .filter((custo) => custo.categoria === 'Imposto')
    .reduce((total, custo) => total + Math.max(0, Number(custo.valor) || 0), 0);
}

/** Resume uma faixa de datas sem contar imposto duas vezes. */
function resumirFaixa(
  lancamentos: LancamentoFinanceiroCRM[],
  faixa: FaixaDatas,
  configuracoes: ConfiguracoesFinanceiras,
  hoje: string,
) {
  const itens = lancamentos.filter((item) => dentroDaFaixa(item, faixa));
  const receitasPagas = itens.filter((item) => item.tipo === 'receita' && item.status === 'pago');
  const despesasPagas = itens.filter((item) => item.tipo === 'despesa' && item.status === 'pago');
  const impostosPagosItens = despesasPagas.filter(ehImposto);
  const outrasDespesas = despesasPagas.filter((item) => !ehImposto(item));
  const recebido = somaLancamentos(receitasPagas);
  const gasto = somaLancamentos(despesasPagas);
  const impostosPagos = somaLancamentos(impostosPagosItens);
  const custosTrabalhos = somaLancamentos(outrasDespesas.filter(ehCustoDoTrabalho));
  const gastosFixos = somaLancamentos(outrasDespesas.filter((item) => !ehCustoDoTrabalho(item)));
  const aliquota = Math.max(0, Number(configuracoes.aliquota_imposto) || 0);
  const dasMensal = valorDasMensal(configuracoes);
  const mei = configuracoes.regime_tributario === 'mei';

  let impostoConfigurado: boolean;
  let impostoPrevisto = 0;
  let mesesPrevistos = 0;
  if (mei) {
    impostoConfigurado = dasMensal > 0;
    // Só os meses que já começaram e ainda não têm DAS pago lançado.
    const mesesComDasPago = new Set(impostosPagosItens.map((item) => chaveDataLocal(dataReferencia(item)).slice(0, 7)));
    mesesPrevistos = mesesDaFaixa(faixa).filter((mes) => mes <= hoje.slice(0, 7) && !mesesComDasPago.has(mes)).length;
    impostoPrevisto = impostoConfigurado ? dasMensal * mesesPrevistos : 0;
  } else {
    impostoConfigurado = aliquota > 0;
    impostoPrevisto = Math.max(0, recebido * aliquota / 100 - impostosPagos);
  }

  const imposto = impostosPagos + impostoPrevisto;
  const lucro = recebido - gasto - impostoPrevisto;
  const margem = recebido > 0 ? lucro / recebido * 100 : 0;

  return {
    itens,
    receitasPagas,
    despesasPagas,
    recebido,
    gasto,
    impostosPagos,
    impostoPrevisto,
    imposto,
    mesesPrevistos,
    impostoConfigurado,
    dasMensal,
    aliquota,
    custosTrabalhos,
    gastosFixos,
    lucro,
    margem,
    temDados: itens.length > 0,
  };
}

function baldesDoPeriodo(periodo: Periodo, faixa: FaixaDatas, hoje: string, lancamentos: LancamentoFinanceiroCRM[]): Balde[] {
  const pagos = lancamentos.filter((item) => item.status === 'pago' && dentroDaFaixa(item, faixa));
  const preencher = (rotulo: string, rotuloLongo: string, intervalo: FaixaDatas): Balde => {
    const dentro = pagos.filter((item) => dentroDaFaixa(item, intervalo));
    return {
      rotulo,
      rotuloLongo,
      faixa: intervalo,
      futuro: intervalo.inicio > hoje,
      recebido: somaLancamentos(dentro.filter((item) => item.tipo === 'receita')),
      gasto: somaLancamentos(dentro.filter((item) => item.tipo === 'despesa')),
    };
  };

  if (periodo === 'mes_atual' || periodo === 'mes_anterior') {
    const ano = Number(faixa.inicio.slice(0, 4));
    const mes = Number(faixa.inicio.slice(5, 7)) - 1;
    const ultimoDia = Number(faixa.fim.slice(8, 10));
    const nomeMes = MESES_CURTOS[mes].toLocaleLowerCase('pt-BR');
    const baldes: Balde[] = [];
    for (let dia = 1; dia <= ultimoDia; dia += 7) {
      const fimSemana = Math.min(dia + 6, ultimoDia);
      // Uma "semana" de 1 ou 2 dias no fim do mês entra na anterior.
      const fim = ultimoDia - fimSemana < 3 ? ultimoDia : fimSemana;
      baldes.push(preencher(`${dia}–${fim}`, `${dia} a ${fim} de ${nomeMes}.`, { inicio: dataDoMes(ano, mes, dia), fim: dataDoMes(ano, mes, fim) }));
      if (fim === ultimoDia) break;
    }
    return baldes;
  }

  return mesesDaFaixa(faixa).map((chave) => {
    const ano = Number(chave.slice(0, 4));
    const mes = Number(chave.slice(5, 7)) - 1;
    return preencher(MESES_CURTOS[mes], `${NOMES_MESES[mes]} de ${ano}`, faixaMes(ano, mes));
  });
}

function variacaoPercentual(atual: number, anterior: number): number | null {
  if (anterior === 0) return null;
  return ((atual - anterior) / Math.abs(anterior)) * 100;
}

function formatarPercentual(valor: number, casas = 1) {
  return `${valor.toFixed(casas).replace('.', ',')}%`;
}

function formatarCompacto(valor: number) {
  const absoluto = Math.abs(valor);
  const sinal = valor < 0 ? '-' : '';
  if (absoluto >= 1000) return `${sinal}R$ ${(absoluto / 1000).toFixed(1).replace('.', ',').replace(',0', '')} mil`;
  return `${sinal}R$ ${Math.round(absoluto)}`;
}

/* -------------------------------------------------------------------------- */
/* Peças visuais                                                               */
/* -------------------------------------------------------------------------- */

function caminhoSuave(pontos: Array<{ x: number; y: number }>) {
  if (!pontos.length) return '';
  return pontos.reduce((path, ponto, indice) => {
    if (indice === 0) return `M ${ponto.x} ${ponto.y}`;
    const anterior = pontos[indice - 1];
    const meio = (anterior.x + ponto.x) / 2;
    return `${path} C ${meio} ${anterior.y}, ${meio} ${ponto.y}, ${ponto.x} ${ponto.y}`;
  }, '');
}

function Sparkline({ valores, cor, id }: { valores: number[]; cor: string; id: string }) {
  if (valores.length < 2) return null;
  const largura = 180;
  const altura = 40;
  const maximo = Math.max(...valores, 0);
  const minimo = Math.min(...valores, 0);
  const amplitude = maximo - minimo || 1;
  const pontos = valores.map((valor, indice) => ({
    x: (indice / (valores.length - 1)) * largura,
    y: 4 + ((maximo - valor) / amplitude) * (altura - 8),
  }));
  const linha = caminhoSuave(pontos);
  const area = `${linha} L ${largura} ${altura} L 0 ${altura} Z`;

  return (
    <svg viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" className="h-10 w-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={cor} stopOpacity=".35" />
          <stop offset="100%" stopColor={cor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path d={area} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.3 }} />
      <motion.path d={linha} fill="none" stroke={cor} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
    </svg>
  );
}

function ChipVariacao({ valor, aumentoEhBom = true, comparacao }: { valor: number | null; aumentoEhBom?: boolean; comparacao: string }) {
  if (valor === null) {
    return <p className="text-[11px] text-zinc-400">Sem dados de {comparacao} para comparar</p>;
  }
  const bom = valor === 0 ? true : (valor > 0) === aumentoEhBom;
  const sinal = valor > 0 ? '+' : '';
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${bom ? 'bg-emerald-300/15 text-emerald-100' : 'bg-rose-400/15 text-rose-100'}`}>
        {sinal}{formatarPercentual(valor)}
      </span>
      <span className="text-[11px] text-zinc-400">em relação a {comparacao}</span>
    </p>
  );
}

function CardValor({
  titulo,
  valor,
  icone: Icone,
  corValor,
  descricao,
  chip,
  serie,
  corSerie,
  idSerie,
  destaque = false,
  rodape,
}: {
  titulo: string;
  valor: number;
  icone: typeof TrendingUp;
  corValor: string;
  descricao: ReactNode;
  chip: ReactNode;
  serie: number[];
  corSerie: string;
  idSerie: string;
  destaque?: boolean;
  rodape?: ReactNode;
}) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${destaque ? 'border-[#D4AF37]/30 bg-[radial-gradient(120%_120%_at_0%_0%,rgba(212,175,55,0.14),transparent_60%)] obs-card' : 'border-white/[0.08] obs-card'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-zinc-400">{titulo}</p>
          <AnimatedCurrency value={valor} className={`mt-2 block font-bold tracking-tight ${destaque ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'} ${corValor}`} />
        </div>
        <span className="shrink-0 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5 text-zinc-200"><Icone className="h-5 w-5" aria-hidden="true" /></span>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">{descricao}</p>
      <div className="mt-3">{chip}</div>
      <div className="mt-3 h-10"><Sparkline valores={serie} cor={corSerie} id={idSerie} /></div>
      {rodape && <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">{rodape}</p>}
    </motion.article>
  );
}

type Aviso = {
  id: string;
  tom: 'perigo' | 'atencao' | 'info';
  texto: string;
  acao?: { rotulo: string; onClick: () => void };
};

const TONS_AVISO: Record<Aviso['tom'], string> = {
  perigo: 'border-rose-400/30 bg-rose-500/10 text-rose-100',
  atencao: 'border-amber-400/30 bg-amber-500/10 text-amber-100',
  info: 'border-[#D4AF37]/30 bg-[#D4AF37]/10 text-amber-50',
};

function LinhaResultado({ rotulo, explicacao, valor, sinal, destaque = false, ajuda }: { rotulo: string; explicacao?: string; valor: number; sinal: '+' | '−' | '='; destaque?: boolean; ajuda?: string }) {
  const corValor = sinal === '+' ? 'text-emerald-200' : sinal === '−' ? 'text-rose-200' : valor >= 0 ? 'text-white' : 'text-rose-200';
  return (
    <div className={`flex items-start justify-between gap-3 ${destaque ? 'rounded-xl bg-white/[0.04] px-3 py-2.5' : 'px-3 py-1.5'}`}>
      <span className="min-w-0">
        <span className={`block text-sm ${destaque ? 'font-bold text-white' : 'text-zinc-200'}`}>
          <span className="mr-1.5 inline-block w-3 text-center text-zinc-400" aria-hidden="true">{sinal}</span>{rotulo}{ajuda && <> <AjudaTermo termo={rotulo} texto={ajuda} /></>}
        </span>
        {explicacao && <span className="ml-[1.125rem] block text-[11px] leading-relaxed text-zinc-400">{explicacao}</span>}
      </span>
      <span className={`shrink-0 text-sm tabular-nums ${destaque ? 'font-bold' : 'font-semibold'} ${corValor}`}>
        {sinal === '−' && valor > 0 ? '− ' : ''}{formatarMoeda(valor)}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tela                                                                        */
/* -------------------------------------------------------------------------- */

export default function AnaliseFinanceiraView({
  lancamentos,
  contratos,
  configuracoes,
  onIrParaConfigurarImpostos,
  onIrParaLancamentos,
}: {
  lancamentos: LancamentoFinanceiroCRM[];
  contratos: ContratoCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  onIrParaConfigurarImpostos: () => void;
  /** Abre a lista de lançamentos, para registrar um recebimento ou uma despesa. */
  onIrParaLancamentos?: () => void;
}) {
  const hojeSnapshot = useSyncExternalStore(subscribeNoop, dataLocalHoje, getServerToday);
  const hoje = hojeSnapshot || dataLocalHoje();
  const anoAtual = Number(hoje.slice(0, 4)) || new Date().getFullYear();
  const [periodo, setPeriodo] = useState<Periodo>('mes_atual');
  const [painelGastos, setPainelGastos] = useState<'pagas' | 'abertas'>('pagas');
  const [categoriaAberta, setCategoriaAberta] = useState<string | null>(null);
  const [categoriaHover, setCategoriaHover] = useState<string | null>(null);
  const [todasCategorias, setTodasCategorias] = useState(false);
  const [detalhesAbertos, setDetalhesAbertos] = useState(false);
  const [graficoAberto, setGraficoAberto] = useState(false);
  const [gastosAberto, setGastosAberto] = useState(false);
  const [baldeEscolhido, setBaldeEscolhido] = useState<{ periodo: Periodo; indice: number } | null>(null);

  const faixas = useMemo(() => obterFaixas(periodo, hoje), [periodo, hoje]);
  const atual = useMemo(() => resumirFaixa(lancamentos, faixas.atual, configuracoes, hoje), [lancamentos, faixas, configuracoes, hoje]);
  const anterior = useMemo(() => resumirFaixa(lancamentos, faixas.anterior, configuracoes, hoje), [lancamentos, faixas, configuracoes, hoje]);
  const baldes = useMemo(() => baldesDoPeriodo(periodo, faixas.atual, hoje, lancamentos), [periodo, faixas, hoje, lancamentos]);

  const nomePeriodo = frasePeriodo(faixas.atual);
  const comparacao = nomeComparacao(faixas.anterior, anoAtual);
  const emAndamento = faixas.atual.inicio <= hoje && faixas.atual.fim >= hoje;
  const anteriorTemDados = anterior.temDados;

  const categorias = useMemo<CategoriaGasto[]>(() => {
    const porNome = new Map<string, LancamentoFinanceiroCRM[]>();
    for (const item of atual.despesasPagas) {
      const nome = item.categoria?.trim() || 'Sem categoria';
      porNome.set(nome, [...(porNome.get(nome) || []), item]);
    }
    return [...porNome.entries()]
      .map(([nome, items]) => ({ nome, lancamentos: items, valor: somaLancamentos(items) }))
      .sort((a, b) => b.valor - a.valor);
  }, [atual.despesasPagas]);

  const contasAbertas = useMemo(
    () => atual.itens
      .filter((item) => item.tipo === 'despesa' && item.status !== 'pago')
      .sort((a, b) => chaveDataLocal(a.data_vencimento).localeCompare(chaveDataLocal(b.data_vencimento))),
    [atual.itens],
  );
  const totalAberto = somaLancamentos(contasAbertas);

  const contratosEmAndamento = contratos.filter((contrato) => {
    const status = normalizar(contrato.status || '');
    return !['cancel', 'final', 'conclu', 'encerr', 'entreg', 'arquiv', 'perd'].some((termo) => status.includes(termo));
  }).length;
  const custosFixosCadastrados = configuracoes.custos_fixos_mensais
    .filter((custo) => custo.categoria !== 'Imposto')
    .reduce((total, custo) => total + Math.max(0, Number(custo.valor) || 0), 0);
  const regimeTributarioLabel = configuracoes.regime_tributario === 'mei'
    ? 'MEI (Microempreendedor Individual)'
    : configuracoes.regime_tributario === 'simples'
      ? `Simples Nacional (${atual.aliquota}%)`
      : `Personalizado (${atual.aliquota}%)`;

  const baldesPassados = baldes.filter((balde) => !balde.futuro);
  const serieRecebido = baldesPassados.map((balde) => balde.recebido);
  const serieGasto = baldesPassados.map((balde) => balde.gasto);
  const serieSobra = baldesPassados.map((balde) => balde.recebido - balde.gasto);
  const maiorBalde = Math.max(...baldes.map((balde) => Math.max(balde.recebido, balde.gasto)), 0);
  const indicePadrao = Math.max(0, baldes.reduce((ultimo, balde, indice) => (balde.futuro ? ultimo : indice), 0));
  const indiceBalde = baldeEscolhido && baldeEscolhido.periodo === periodo && baldeEscolhido.indice < baldes.length
    ? baldeEscolhido.indice
    : indicePadrao;
  const baldeAtivo = baldes[indiceBalde];
  const tituloGrafico = periodo === 'mes_atual' || periodo === 'mes_anterior' ? 'Semana a semana' : 'Mês a mês';

  const totalCategorias = categorias.reduce((total, categoria) => total + categoria.valor, 0);
  const categoriasMostradas = todasCategorias ? categorias : categorias.slice(0, CATEGORIAS_VISIVEIS);
  const circunferencia = 2 * Math.PI * 58;
  const segmentosDonut = categorias.reduce<Array<{ categoria: CategoriaGasto; comprimento: number; offset: number; cor: string }>>(
    (segmentos, categoria, indice) => {
      const ultimo = segmentos[segmentos.length - 1];
      const offset = ultimo ? ultimo.offset + ultimo.comprimento : 0;
      const proporcao = totalCategorias > 0 ? categoria.valor / totalCategorias : 0;
      return [...segmentos, { categoria, comprimento: proporcao * circunferencia, offset, cor: CORES_CATEGORIAS[indice % CORES_CATEGORIAS.length] }];
    },
    [],
  );

  const irParaGastos = () => { setGastosAberto(true); window.setTimeout(() => document.getElementById('analise-para-onde-foi')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const sobraCaixa = atual.recebido - atual.gasto;

  const avisos: Aviso[] = [];
  if (atual.temDados && atual.lucro < 0) {
    avisos.push({
      id: 'negativo',
      tom: 'perigo',
      texto: `Saiu mais dinheiro do que entrou ${nomePeriodo}.`,
      acao: categorias.length ? { rotulo: 'Ver maiores despesas', onClick: () => { setPainelGastos('pagas'); irParaGastos(); } } : undefined,
    });
  }
  if (totalAberto > 0 && totalAberto > Math.max(0, sobraCaixa)) {
    avisos.push({
      id: 'a-pagar',
      tom: 'atencao',
      texto: sobraCaixa > 0
        ? `Ainda faltam pagar ${formatarMoeda(totalAberto)} ${nomePeriodo}, mais do que sobrou até agora (${formatarMoeda(sobraCaixa)}).`
        : `Ainda faltam pagar ${formatarMoeda(totalAberto)} ${nomePeriodo}, e o que entrou não cobriu nem o que já saiu.`,
      acao: { rotulo: 'Ver o que vence primeiro', onClick: () => { setPainelGastos('abertas'); irParaGastos(); } },
    });
  }
  if (!atual.impostoConfigurado) {
    avisos.push({
      id: 'imposto',
      tom: 'info',
      texto: 'Cadastre seu imposto para ver o lucro de verdade. Sem ele, o lucro aparece maior do que é.',
      acao: { rotulo: 'Configurar', onClick: onIrParaConfigurarImpostos },
    });
  }

  const variacaoLucro = anteriorTemDados ? variacaoPercentual(atual.lucro, anterior.lucro) : null;

  const teclasGrafico = (event: KeyboardEvent<HTMLDivElement>) => {
    const ultimoIndice = baldes.length - 1;
    let proximo = indiceBalde;
    if (event.key === 'ArrowRight') proximo = Math.min(ultimoIndice, indiceBalde + 1);
    else if (event.key === 'ArrowLeft') proximo = Math.max(0, indiceBalde - 1);
    else if (event.key === 'Home') proximo = 0;
    else if (event.key === 'End') proximo = ultimoIndice;
    else return;
    event.preventDefault();
    setBaldeEscolhido({ periodo, indice: proximo });
  };

  const alternarCategoria = (nome: string) => setCategoriaAberta((aberta) => (aberta === nome ? null : nome));

  return (
    <div className="contract-print-target min-w-0 space-y-5 text-zinc-50 sm:space-y-6 print:space-y-4 print:rounded-none print:p-0">
      {/* ------------------------------------------------------------ Topo */}
      <section className="obs-hero rounded-3xl p-4 pb-6 sm:p-6 sm:pb-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-emerald-200">
              <BarChart3 className="h-4 w-4" aria-hidden="true" /> Análise financeira
            </p>
            <h2 className="sr-only">Análise financeira {nomePeriodo}</h2>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center print:hidden">
            <div role="group" aria-label="Período da análise" className="grid grid-cols-2 gap-1 rounded-2xl border border-white/[0.08] bg-black/30 p-1 sm:flex">
              {PERIODOS.map((opcao) => {
                const ativo = periodo === opcao.id;
                return (
                  <button
                    key={opcao.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => { setPeriodo(opcao.id); setCategoriaAberta(null); setTodasCategorias(false); }}
                    className={`relative min-h-11 rounded-xl px-3 text-xs font-semibold transition-colors sm:text-sm ${ativo ? 'text-zinc-950' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'}`}
                  >
                    {ativo && <SlidingTabIndicator layoutId="analise-periodo" className="rounded-xl bg-emerald-500 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]" />}
                    <span className="relative z-10 whitespace-nowrap">{opcao.rotulo}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 text-sm font-semibold text-zinc-100 transition hover:bg-emerald-500/10"
            >
              <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir ou salvar PDF
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={periodo}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="mt-5 max-w-3xl"
            aria-live="polite"
          >
            {atual.temDados ? (
              <>
                <p className="text-xl font-semibold leading-snug text-white sm:text-2xl sm:leading-snug">
                  {capitalizar(emAndamento ? `até agora, ${nomePeriodo},` : `${nomePeriodo},`)} entrou{' '}
                  <span className="whitespace-nowrap text-emerald-300 tabular-nums">{formatarMoeda(atual.recebido)}</span> e saiu{' '}
                  <span className="whitespace-nowrap text-rose-300 tabular-nums">{formatarMoeda(atual.gasto)}</span>.{' '}
                  {atual.impostoPrevisto > 0 && (
                    <>Separando <span className="whitespace-nowrap text-gold-text tabular-nums">{formatarMoeda(atual.impostoPrevisto)}</span> de imposto, </>
                  )}
                  {atual.impostoPrevisto > 0 ? (atual.lucro >= 0 ? 'sobrou ' : 'faltou ') : (atual.lucro >= 0 ? 'Sobrou ' : 'Faltou ')}
                  <span className={`whitespace-nowrap font-bold tabular-nums ${atual.lucro >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{formatarMoeda(Math.abs(atual.lucro))}</span>.
                </p>
                <p className="mt-2 text-sm text-zinc-300">
                  {variacaoLucro === null
                    ? `Não há dados de ${comparacao} para comparar.`
                    : variacaoLucro === 0
                      ? `O lucro ficou igual ao de ${comparacao}.`
                      : `O lucro ficou ${formatarPercentual(Math.abs(variacaoLucro))} ${variacaoLucro > 0 ? 'maior' : 'menor'} que em ${comparacao}.`}
                </p>
              </>
            ) : (
              <p className="text-xl font-semibold leading-snug text-white sm:text-2xl">
                Ainda não há nada lançado {nomePeriodo}.
              </p>
            )}
          </motion.div>
        </AnimatePresence>

        {avisos.length > 0 && (
          <ul className="mt-4 space-y-2 print:hidden">
            {avisos.slice(0, 2).map((aviso) => (
              <motion.li
                key={aviso.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between ${TONS_AVISO[aviso.tom]}`}
              >
                <span className="flex items-start gap-2">
                  {aviso.tom === 'info' ? <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                  {aviso.texto}
                </span>
                {aviso.acao && (
                  <button type="button" onClick={aviso.acao.onClick} className="min-h-10 shrink-0 self-start rounded-lg bg-white/10 px-3 text-xs font-bold hover:bg-white/20 sm:self-auto">
                    {aviso.acao.rotulo}
                  </button>
                )}
              </motion.li>
            ))}
          </ul>
        )}
      </section>

      {!atual.temDados ? (
        <section className="rounded-2xl border border-dashed border-white/[0.12] obs-card p-8 text-center">
          <PiggyBank className="mx-auto mb-3 h-9 w-9 text-emerald-300" aria-hidden="true" />
          <p className="font-semibold text-zinc-100">Nenhum recebimento ou despesa {nomePeriodo}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-400">
            Lance um recebimento ou uma despesa para ver quanto entrou, quanto saiu e quanto sobrou. Você também pode escolher outro período acima.
          </p>
          {onIrParaLancamentos && (
            <button type="button" onClick={onIrParaLancamentos} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400">
              <Plus className="h-4 w-4" aria-hidden="true" /> Ir para os lançamentos
            </button>
          )}
        </section>
      ) : (
        <>
          {/* ------------------------------------------------------- Cards */}
          <section className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[1.35fr_1fr_1fr]" aria-label="Resumo do período">
            <div className="md:col-span-2 lg:col-span-1">
              <CardValor
                destaque
                titulo="Lucro de verdade"
                valor={atual.lucro}
                icone={CircleDollarSign}
                corValor={atual.lucro >= 0 ? 'text-emerald-200' : 'text-rose-200'}
                descricao={atual.recebido <= 0
                  ? 'Ainda não entrou dinheiro neste período'
                  : atual.lucro >= 0
                    ? `${formatarPercentual(atual.margem)} do que entrou virou lucro`
                    : `O prejuízo equivale a ${formatarPercentual(Math.min(Math.abs(atual.margem), 999))} do que entrou`}
                chip={<ChipVariacao valor={variacaoLucro} comparacao={comparacao} />}
                serie={serieSobra}
                corSerie="#D4AF37"
                idSerie="spark-lucro"
                rodape={atual.imposto > 0 ? `Já descontando ${formatarMoeda(atual.imposto)} de imposto${atual.impostoPrevisto > 0 ? ' (parte é estimativa)' : ''}.` : undefined}
              />
            </div>
            <CardValor
              titulo="Dinheiro que entrou"
              valor={atual.recebido}
              icone={TrendingUp}
              corValor="text-white"
              descricao="Recebimentos já confirmados"
              chip={<ChipVariacao valor={anteriorTemDados ? variacaoPercentual(atual.recebido, anterior.recebido) : null} comparacao={comparacao} />}
              serie={serieRecebido}
              corSerie="#10B981"
              idSerie="spark-recebido"
            />
            <CardValor
              titulo="Dinheiro que saiu"
              valor={atual.gasto}
              icone={TrendingDown}
              corValor="text-white"
              descricao="Despesas já pagas"
              chip={<ChipVariacao valor={anteriorTemDados ? variacaoPercentual(atual.gasto, anterior.gasto) : null} aumentoEhBom={false} comparacao={comparacao} />}
              serie={serieGasto}
              corSerie="#F43F5E"
              idSerie="spark-gasto"
            />
          </section>

          {/* ----------------------------------------------------- Gráfico */}
          <Recolhivel titulo={tituloGrafico} dica="Veja quanto entrou e saiu em cada período." aberto={graficoAberto} onAlternar={() => setGraficoAberto((v) => !v)}>
          <section className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-50">{tituloGrafico}</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Só entra o que já foi pago ou recebido. Toque numa barra para ver os valores.</p>
              </div>
              <div className="flex gap-4 text-xs text-zinc-300">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Entrou</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Saiu</span>
              </div>
            </div>

            <div
              role="group"
              tabIndex={0}
              onKeyDown={teclasGrafico}
              aria-label={`${tituloGrafico}: use as setas para trocar. Selecionado: ${baldeAtivo?.rotuloLongo ?? ''}`}
              className="relative mt-5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 bottom-7" aria-hidden="true">
                {[0, 0.5, 1].map((fracao) => (
                  <div key={fracao} className="absolute inset-x-0 border-t border-dashed border-white/[0.07]" style={{ top: `${fracao * 100}%` }}>
                    {fracao < 1 && maiorBalde > 0 && (
                      <span className="absolute -top-2 left-0 bg-[var(--obs-card)] pr-1 text-[10px] text-zinc-500 tabular-nums">{formatarCompacto(maiorBalde * (1 - fracao))}</span>
                    )}
                  </div>
                ))}
              </div>
              <div className="relative flex h-52 items-stretch gap-1 pl-11 sm:gap-2 sm:pl-14">
                {baldes.map((balde, indice) => {
                  const ativo = indice === indiceBalde;
                  const alturaRecebido = maiorBalde > 0 ? (balde.recebido / maiorBalde) * 100 : 0;
                  const alturaGasto = maiorBalde > 0 ? (balde.gasto / maiorBalde) * 100 : 0;
                  return (
                    <button
                      key={`${periodo}-${balde.rotulo}`}
                      type="button"
                      tabIndex={-1}
                      onClick={() => setBaldeEscolhido({ periodo, indice })}
                      aria-label={`${balde.rotuloLongo}: entrou ${formatarMoeda(balde.recebido)}, saiu ${formatarMoeda(balde.gasto)}`}
                      className={`group flex min-w-0 flex-1 flex-col rounded-lg transition-colors ${ativo ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'}`}
                    >
                      <span className="flex min-h-0 flex-1 items-end justify-center gap-0.5 px-0.5 pt-2 sm:gap-1">
                        {!balde.futuro && (
                          <>
                            <motion.span
                              className="w-full max-w-[22px] origin-bottom rounded-t-md bg-emerald-500"
                              style={{ height: `${Math.max(alturaRecebido, balde.recebido > 0 ? 2 : 0)}%` }}
                              initial={{ scaleY: 0 }}
                              animate={{ scaleY: 1 }}
                              transition={{ duration: 0.6, delay: indice * 0.04, ease: [0.22, 1, 0.36, 1] }}
                            />
                            <motion.span
                              className="w-full max-w-[22px] origin-bottom rounded-t-md bg-rose-500"
                              style={{ height: `${Math.max(alturaGasto, balde.gasto > 0 ? 2 : 0)}%` }}
                              initial={{ scaleY: 0 }}
                              animate={{ scaleY: 1 }}
                              transition={{ duration: 0.6, delay: indice * 0.04 + 0.05, ease: [0.22, 1, 0.36, 1] }}
                            />
                          </>
                        )}
                      </span>
                      <span className={`mt-1 h-6 truncate pt-1 text-center text-[10px] sm:text-xs ${ativo ? 'font-bold text-white' : balde.futuro ? 'text-zinc-600' : 'text-zinc-400'}`}>
                        {balde.rotulo}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {baldeAtivo && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-elevated px-3 py-2.5 text-xs sm:text-sm" aria-live="polite">
                <span className="font-bold text-zinc-100">{capitalizar(baldeAtivo.rotuloLongo)}</span>
                {baldeAtivo.futuro ? (
                  <span className="text-zinc-400">Ainda não chegou.</span>
                ) : (
                  <>
                    <span className="text-emerald-300 tabular-nums">Entrou {formatarMoeda(baldeAtivo.recebido)}</span>
                    <span className="text-rose-300 tabular-nums">Saiu {formatarMoeda(baldeAtivo.gasto)}</span>
                    <span className={`font-semibold tabular-nums ${baldeAtivo.recebido - baldeAtivo.gasto >= 0 ? 'text-gold-text' : 'text-rose-300'}`}>
                      Diferença {formatarMoeda(baldeAtivo.recebido - baldeAtivo.gasto)}
                    </span>
                  </>
                )}
              </div>
            )}
          </section>
          </Recolhivel>

          {/* ------------------------------------------- Para onde foi */}
          <Recolhivel id="analise-para-onde-foi" titulo="Para onde foi o dinheiro" dica="Veja os gastos por categoria, despesa por despesa." aberto={gastosAberto} onAlternar={() => setGastosAberto((v) => !v)}>
          <section className="rounded-2xl border border-white/[0.08] obs-card p-4 sm:p-6">
            <h3 className="text-lg font-bold text-zinc-50">Para onde foi o dinheiro</h3>
            <p className="mt-1 text-sm text-zinc-400">Escolha uma categoria para ver despesa por despesa.</p>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-3" role="group" aria-label="Despesas pagas ou a pagar">
              <button
                type="button"
                aria-pressed={painelGastos === 'pagas'}
                onClick={() => setPainelGastos('pagas')}
                className={`rounded-xl border p-3 text-left transition sm:p-4 ${painelGastos === 'pagas' ? 'border-emerald-400/40 bg-emerald-500/15' : 'border-transparent bg-emerald-500/[0.06] hover:bg-emerald-500/10'}`}
              >
                <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-300">Já pago</span>
                <span className="mt-1 block text-lg font-bold text-emerald-100 tabular-nums sm:text-xl">{formatarMoeda(atual.gasto)}</span>
              </button>
              <button
                type="button"
                aria-pressed={painelGastos === 'abertas'}
                onClick={() => setPainelGastos('abertas')}
                className={`rounded-xl border p-3 text-left transition sm:p-4 ${painelGastos === 'abertas' ? 'border-amber-400/40 bg-amber-500/15' : 'border-transparent bg-amber-500/[0.06] hover:bg-amber-500/10'}`}
              >
                <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">Ainda a pagar</span>
                <span className="mt-1 block text-lg font-bold text-amber-100 tabular-nums sm:text-xl">{formatarMoeda(totalAberto)}</span>
                <span className="mt-0.5 block text-[11px] text-amber-200/80">{plural(contasAbertas.length, 'conta', 'contas')}</span>
              </button>
            </div>

            {painelGastos === 'abertas' ? (
              <div className="mt-4">
                {contasAbertas.length ? (
                  <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08]">
                    {contasAbertas.map((item) => {
                      const vencida = chaveDataLocal(item.data_vencimento) < hoje;
                      return (
                        <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-zinc-100">{item.descricao}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
                              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                              {vencida ? 'Venceu em' : 'Vence em'} {formatarDataLocal(item.data_vencimento)}
                              {item.categoria ? ` · ${item.categoria}` : ''}
                            </span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-1">
                            <span className="text-sm font-bold text-zinc-50 tabular-nums">{formatarMoeda(item.valor)}</span>
                            {vencida && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">Vencida</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-sm text-zinc-400">Nenhuma conta em aberto {nomePeriodo}.</p>
                )}
              </div>
            ) : (
              <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(220px,0.7fr)_minmax(0,1.3fr)] lg:items-start">
                <div className="mx-auto hidden w-full max-w-[260px] lg:block">
                  <svg viewBox="0 0 180 180" className="mx-auto w-full" role="img" aria-label="Despesas pagas por categoria">
                    <circle cx="90" cy="90" r="58" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="24" />
                    {segmentosDonut.map(({ categoria, comprimento, offset, cor }) => {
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
                          strokeDasharray={`${comprimento} ${Math.max(0, circunferencia - comprimento)}`}
                          strokeDashoffset={-offset}
                          transform="rotate(-90 90 90)"
                          className="cursor-pointer transition-all"
                          onMouseEnter={() => setCategoriaHover(categoria.nome)}
                          onMouseLeave={() => setCategoriaHover(null)}
                          onClick={() => alternarCategoria(categoria.nome)}
                        >
                          <title>{`${categoria.nome}: ${formatarMoeda(categoria.valor)}`}</title>
                        </circle>
                      );
                    })}
                    <circle cx="90" cy="90" r="43" style={{ fill: 'var(--obs-card)' }} pointerEvents="none" />
                    <text x="90" y="84" textAnchor="middle" fill="#A1A1AA" fontSize="9" fontWeight="600">TOTAL PAGO</text>
                    <text x="90" y="101" textAnchor="middle" fill="#FAFAFA" fontSize="12" fontWeight="700">{formatarMoeda(totalCategorias)}</text>
                  </svg>
                </div>

                <div className="space-y-1.5">
                  {categoriasMostradas.map((categoria) => {
                    const indice = categorias.indexOf(categoria);
                    const cor = CORES_CATEGORIAS[indice % CORES_CATEGORIAS.length];
                    const percentual = totalCategorias > 0 ? categoria.valor / totalCategorias * 100 : 0;
                    const aberta = categoriaAberta === categoria.nome;
                    return (
                      <div key={categoria.nome} className={`rounded-xl transition ${aberta ? 'bg-white/[0.05]' : ''}`}>
                        <button
                          type="button"
                          onClick={() => alternarCategoria(categoria.nome)}
                          onMouseEnter={() => setCategoriaHover(categoria.nome)}
                          onMouseLeave={() => setCategoriaHover(null)}
                          aria-expanded={aberta}
                          className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-white/[0.04]"
                        >
                          <span className="flex items-center gap-2 sm:gap-3">
                            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: cor }} />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-200">{categoria.nome}</span>
                            <span className="shrink-0 text-sm font-bold text-zinc-50 tabular-nums">{formatarMoeda(categoria.valor)}</span>
                            <span className="w-10 shrink-0 text-right text-xs text-zinc-400 tabular-nums">{percentual.toFixed(0)}%</span>
                            <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${aberta ? 'rotate-180' : ''}`} aria-hidden="true" />
                          </span>
                          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                            <motion.span
                              className="block h-full rounded-full"
                              style={{ backgroundColor: cor }}
                              initial={{ width: 0 }}
                              animate={{ width: `${percentual}%` }}
                              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                            />
                          </span>
                        </button>
                        <AnimatePresence initial={false}>
                          {aberta && (
                            <motion.ul
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.25 }}
                              className="overflow-hidden px-3"
                            >
                              {categoria.lancamentos.map((item) => (
                                <li key={item.id} className="flex items-center justify-between gap-3 border-t border-white/[0.06] py-2.5">
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm text-zinc-100">{item.descricao}</span>
                                    <span className="text-xs text-zinc-400">Pago em {formatarDataLocal(item.data_pagamento || item.data_vencimento)}</span>
                                  </span>
                                  <span className="shrink-0 text-sm font-semibold text-zinc-50 tabular-nums">{formatarMoeda(item.valor)}</span>
                                </li>
                              ))}
                            </motion.ul>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                  {categorias.length > CATEGORIAS_VISIVEIS && (
                    <button
                      type="button"
                      onClick={() => setTodasCategorias((todas) => !todas)}
                      className="min-h-11 w-full rounded-xl text-sm font-semibold text-emerald-300 hover:bg-white/[0.04]"
                    >
                      {todasCategorias ? 'Mostrar só as 5 maiores' : `Ver todas as ${categorias.length} categorias`}
                    </button>
                  )}
                  {!categorias.length && (
                    <p className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-sm text-zinc-400">Nenhuma despesa paga {nomePeriodo}.</p>
                  )}
                </div>
              </div>
            )}
          </section>
          </Recolhivel>

          {/* ------------------------------------------- Detalhes */}
          <section className="rounded-2xl border border-white/[0.08] obs-card">
            <button
              type="button"
              onClick={() => setDetalhesAbertos((aberto) => !aberto)}
              aria-expanded={detalhesAbertos}
              className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left sm:p-5 print:hidden"
            >
              <span>
                <span className="block text-base font-bold text-zinc-50">Entender os detalhes</span>
                <span className="mt-0.5 block text-xs text-zinc-400">Custos dos trabalhos, gastos fixos, impostos e o resultado passo a passo</span>
              </span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-zinc-300 transition-transform ${detalhesAbertos ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>

            <div className={`${detalhesAbertos ? 'block' : 'hidden print:block'} space-y-3 border-t border-white/[0.08] p-4 sm:p-5`}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-xl bg-white/[0.03] p-4">
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-400"><Briefcase className="h-4 w-4" aria-hidden="true" /> Contratos em andamento</p>
                  <p className="mt-2 text-2xl font-bold text-zinc-50 tabular-nums">{contratosEmAndamento}</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">Trabalhos que não foram cancelados nem encerrados.</p>
                </div>
                <div className="rounded-xl bg-white/[0.03] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-400">Custos dos trabalhos</p>
                  <p className="mt-2 text-2xl font-bold text-zinc-50 tabular-nums">{formatarMoeda(atual.custosTrabalhos)}</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Gastos que só existem porque houve trabalho: equipe, transporte, locação.
                    {atual.recebido > 0 && ` Foram ${formatarPercentual(atual.custosTrabalhos / atual.recebido * 100)} do que entrou.`}
                  </p>
                </div>
                <div className="rounded-xl bg-white/[0.03] p-4">
                  <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-400">Gastos fixos do negócio <AjudaTermo termo="Gastos fixos" texto="Contas que você paga todo mês, mesmo sem nenhum trabalho: programas, internet, aluguel." /></p>
                  <p className="mt-2 text-2xl font-bold text-zinc-50 tabular-nums">{formatarMoeda(atual.gastosFixos)}</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">Gastos que existem mesmo sem trabalho marcado, como programas e internet.</p>
                  {custosFixosCadastrados > 0 && <p className="mt-1.5 text-xs text-zinc-300">Cadastrados: {formatarMoeda(custosFixosCadastrados)} por mês</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
                <article className="rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/[0.06] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="flex items-center gap-2 text-base font-bold text-zinc-50"><Receipt className="h-5 w-5 text-gold-text" aria-hidden="true" /> Impostos</p>
                    <button type="button" onClick={onIrParaConfigurarImpostos} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-bold hover:bg-white/20 print:hidden">
                      <Settings2 className="h-4 w-4" aria-hidden="true" /> Configurar
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-amber-100/80">{regimeTributarioLabel}</p>
                  {atual.impostoConfigurado ? (
                    <div className="mt-3 space-y-2 text-sm">
                      {configuracoes.regime_tributario === 'mei' ? (
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-zinc-300">DAS mensal cadastrado</span>
                          <span className="font-semibold tabular-nums">{formatarMoeda(atual.dasMensal)}</span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-zinc-300">{atual.aliquota}% sobre {formatarMoeda(atual.recebido)} recebidos</span>
                          <span className="font-semibold tabular-nums">{formatarMoeda(atual.recebido * atual.aliquota / 100)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-zinc-300">Já pago {nomePeriodo}</span>
                        <span className="font-semibold tabular-nums">{formatarMoeda(atual.impostosPagos)}</span>
                      </div>
                      {(configuracoes.regime_tributario !== 'mei' || atual.mesesPrevistos > 0) && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-zinc-300">
                          {configuracoes.regime_tributario === 'mei'
                            ? `Previsto (${plural(atual.mesesPrevistos, 'mês', 'meses')} sem DAS lançado)`
                            : 'Ainda a separar'}
                        </span>
                        <span className="font-semibold tabular-nums">{formatarMoeda(atual.impostoPrevisto)}</span>
                      </div>
                      )}
                      <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
                        <span className="font-bold text-white">Total de imposto</span>
                        <span className="font-bold text-gold-text tabular-nums">{formatarMoeda(atual.imposto)}</span>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm leading-relaxed text-amber-50">
                      Você ainda não cadastrou seu imposto. Sem ele, o lucro aparece maior do que é. Toque em Configurar e informe o valor do DAS ou a sua alíquota.
                    </p>
                  )}
                  <p className="mt-3 text-[11px] leading-relaxed text-amber-100/70">Estimativa feita com os dados cadastrados. Confirme os valores com sua contabilidade.</p>
                </article>

                <article className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                  <p className="flex items-center gap-2 text-base font-bold text-zinc-50">
                    <Scale className="h-5 w-5 text-emerald-300" aria-hidden="true" /> Resultado do período
                    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400">DRE</span>
                    <AjudaTermo termo="DRE" texto="É o resumo do período: tudo o que entrou, menos impostos e gastos, até chegar no lucro." />
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">{capitalizar(nomePeriodo)}: do dinheiro que entrou até o lucro de verdade, passo a passo.</p>
                  <div className="mt-3 space-y-1">
                    <LinhaResultado sinal="+" rotulo="Dinheiro recebido" valor={atual.recebido} />
                    <LinhaResultado sinal="−" rotulo="Impostos" valor={atual.imposto} />
                    <LinhaResultado sinal="−" rotulo="Custos dos trabalhos" explicacao="Equipe, locação, deslocamento" valor={atual.custosTrabalhos} />
                    <LinhaResultado sinal="=" destaque rotulo="Sobra depois dos custos de cada trabalho" ajuda="Dinheiro que sobrou depois de pagar imposto e os custos de cada trabalho, antes dos gastos fixos do mês." valor={atual.recebido - atual.imposto - atual.custosTrabalhos} />
                    <LinhaResultado sinal="−" rotulo="Gastos fixos do negócio" valor={atual.gastosFixos} />
                    <LinhaResultado
                      sinal="="
                      destaque
                      rotulo="Lucro de verdade"
                      ajuda="O que realmente ficou para você: o que entrou menos impostos, custos dos trabalhos e gastos fixos."
                      explicacao={atual.recebido > 0 ? `${formatarPercentual(Math.max(atual.margem, -999))} do que entrou` : undefined}
                      valor={atual.lucro}
                    />
                  </div>
                </article>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
