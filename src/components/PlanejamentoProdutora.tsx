'use client';

import { type FormEvent, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Circle,
  Pencil,
  PieChart,
  Plus,
  Save,
  Settings2,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { useModalBehavior } from '@/components/useModalBehavior';
import {
  CONFIGURACOES_FINANCEIRAS_PADRAO,
  CUSTOS_FIXOS_MENSAIS_PADRAO,
  type CategoriaCustoFixo,
  type CustoFixoMensal,
  type ConfiguracoesFinanceiras,
  type RegimeTributario,
} from '@/lib/crm-service';
import { chaveDataLocal, chaveMesLocal, dataLocalHoje, formatarMoeda, formatarMesLocal } from '@/lib/crm-format';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';

const DAS_MEI_SERVICOS_2026 = 86.05;
const TETO_MEI_ANUAL = 81000;
const ALERTA_MEI_ANUAL = TETO_MEI_ANUAL * 0.8;
const subscribeNoop = () => () => {};
const getServerToday = () => '';
const campoInput = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none transition focus:border-emerald-500 sm:text-sm';
const CATEGORIAS_CUSTO_FIXO: CategoriaCustoFixo[] = ['Imposto', 'Software', 'Infraestrutura', 'Outros'];

interface PlanejamentoProdutoraProps {
  financeiro: LancamentoFinanceiroCRM[];
  contratos: ContratoCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  metaMensal: number;
  variant?: 'completo' | 'resumo';
  periodoReferencia?: string;
  onAtualizarConfiguracoes: (dados: Partial<ConfiguracoesFinanceiras>) => Promise<boolean>;
  onAtualizarMeta: (valor: number) => Promise<boolean>;
  onAbrirPlanejamento?: () => void;
  onIrParaGuia?: () => void;
  /** Quais blocos mostrar: meta e custos, divisão do caixa, ou tudo. */
  secao?: 'meta' | 'divisao' | 'tudo';
  /** Valor vindo da calculadora de precificação para simular a divisão. */
  simulacaoExterna?: { valor: number; nonce: number } | null;
}

interface DistribuicaoPote {
  nome: string;
  descricao: string;
  valor: number;
  percentual: number;
  transbordo?: number;
  cor: string;
  barra: string;
}

interface FormCustoFixo {
  id: string;
  nome: string;
  categoria: CategoriaCustoFixo;
  valor: string;
}

type MeioTransporte = 'nenhum' | 'moto' | 'carro' | 'uber';

type ConfiguracaoLogistica = Pick<
  ConfiguracoesFinanceiras,
  'custo_km_moto' | 'custo_km_carro' | 'taxa_cliente_km_moto' | 'taxa_cliente_km_carro' | 'raio_isento_km'
>;

interface ValoresPotes {
  equipamentos: number;
  caixaLivre: number;
  proLabore: number;
  imposto: number;
}

function somarMeses(chave: string, delta: number) {
  const [ano, mes] = chave.split('-').map(Number);
  const data = new Date(ano, mes - 1 + delta, 1, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function valorNumerico(valor: string | number | null | undefined) {
  const numero = Number(valor);
  return Number.isFinite(numero) ? Math.max(0, numero) : 0;
}

function estimarImposto(
  regime: RegimeTributario,
  valor: number,
  aliquota: number,
) {
  if (valor <= 0) return 0;
  if (regime === 'mei') return 0;
  return valor * (Math.max(0, Math.min(100, aliquota)) / 100);
}

function dividirSaldoEntrePotes(
  valor: number,
  configuracoes: ConfiguracoesFinanceiras,
  regime: RegimeTributario,
  aliquota: number,
): ValoresPotes {
  const imposto = estimarImposto(regime, valor, aliquota);
  const disponivel = Math.max(0, valor - imposto);
  const pesos = [
    valorNumerico(configuracoes.pct_equipamentos),
    valorNumerico(configuracoes.pct_caixa_livre),
    valorNumerico(configuracoes.pct_pro_labore),
  ];
  const pesoTotal = pesos.reduce((total, peso) => total + peso, 0);

  if (pesoTotal <= 0) {
    return { equipamentos: 0, caixaLivre: 0, proLabore: disponivel, imposto };
  }

  const equipamentos = disponivel * pesos[0] / pesoTotal;
  const caixaLivre = disponivel * pesos[1] / pesoTotal;
  return {
    equipamentos,
    caixaLivre,
    proLabore: Math.max(0, disponivel - equipamentos - caixaLivre),
    imposto,
  };
}

export default function PlanejamentoProdutora({
  financeiro,
  contratos,
  configuracoes,
  metaMensal,
  variant = 'completo',
  periodoReferencia,
  onAtualizarConfiguracoes,
  onAtualizarMeta,
  onAbrirPlanejamento,
  onIrParaGuia,
  secao = 'tudo',
  simulacaoExterna = null,
}: PlanejamentoProdutoraProps) {
  const hoje = useSyncExternalStore(subscribeNoop, dataLocalHoje, getServerToday);
  const mostrarMeta = secao !== 'divisao';
  const mostrarDivisao = secao !== 'meta';
  const [periodoEscolhido, setPeriodoEscolhido] = useState<string | null>(null);
  const [separados, setSeparados] = useState<Record<string, boolean>>({});
  const [valorReferencia, setValorReferencia] = useState('3000');
  const [simulacaoAtiva, setSimulacaoAtiva] = useState(false);
  const [valorSimulacao, setValorSimulacao] = useState('400');
  const [outrosCustosDiretos, setOutrosCustosDiretos] = useState('0');
  const [meioTransporte, setMeioTransporte] = useState<MeioTransporte>('nenhum');
  const [distanciaKmInput, setDistanciaKmInput] = useState('0');
  const [idaEVolta, setIdaEVolta] = useState(true);
  const [repassarTaxaDeslocamento, setRepassarTaxaDeslocamento] = useState(true);
  const [valorUberInput, setValorUberInput] = useState('0');
  const [repassarUber, setRepassarUber] = useState(true);
  const [alimentacaoAtiva, setAlimentacaoAtiva] = useState(false);
  const [valorAlimentacaoInput, setValorAlimentacaoInput] = useState('0');
  const [repassarAlimentacao, setRepassarAlimentacao] = useState(false);
  const [mensagemCopiaOrcamento, setMensagemCopiaOrcamento] = useState('');
  const [fixosJaQuitados, setFixosJaQuitados] = useState(false);
  const [modalMeta, setModalMeta] = useState(false);
  const [modalDistribuicao, setModalDistribuicao] = useState(false);
  const [modalCustoFixo, setModalCustoFixo] = useState(false);
  const [modalLogistica, setModalLogistica] = useState(false);
  const [rascunhoMeta, setRascunhoMeta] = useState(String(metaMensal || 10000));
  const [rascunhoAliquota, setRascunhoAliquota] = useState(String(configuracoes.aliquota_imposto));
  const [rascunhoDistribuicao, setRascunhoDistribuicao] = useState<ConfiguracoesFinanceiras>(configuracoes);
  const [rascunhoPctFixosManual, setRascunhoPctFixosManual] = useState<string | null>(null);
  const [configuracaoLogisticaRascunho, setConfiguracaoLogisticaRascunho] = useState<ConfiguracaoLogistica>({
    custo_km_moto: configuracoes.custo_km_moto,
    custo_km_carro: configuracoes.custo_km_carro,
    taxa_cliente_km_moto: configuracoes.taxa_cliente_km_moto,
    taxa_cliente_km_carro: configuracoes.taxa_cliente_km_carro,
    raio_isento_km: configuracoes.raio_isento_km,
  });
  const [formCustoFixo, setFormCustoFixo] = useState<FormCustoFixo>({
    id: '',
    nome: '',
    categoria: 'Software',
    valor: '',
  });
  const [salvandoMeta, setSalvandoMeta] = useState(false);
  const [salvandoConfiguracao, setSalvandoConfiguracao] = useState(false);
  const [salvandoAliquota, setSalvandoAliquota] = useState(false);
  const [salvandoCustoFixo, setSalvandoCustoFixo] = useState(false);
  const [nonceSimulacao, setNonceSimulacao] = useState<number | null>(null);
  if (simulacaoExterna && simulacaoExterna.nonce !== nonceSimulacao) {
    setNonceSimulacao(simulacaoExterna.nonce);
    setValorSimulacao(String(Math.round(simulacaoExterna.valor * 100) / 100));
    setSimulacaoAtiva(true);
  }
  const completo = variant === 'completo';
  const periodo = periodoReferencia || hoje.slice(0, 7);
  const periodoDivisao = periodoEscolhido || periodo;
  const anoAtual = hoje.slice(0, 4);
  const aliquotaRascunho = rascunhoAliquota.trim() ? Number(rascunhoAliquota) : Number.NaN;
  const aliquotaAtual = Number.isFinite(aliquotaRascunho)
    ? aliquotaRascunho
    : configuracoes.aliquota_imposto;
  const custosFixos = Array.isArray(configuracoes.custos_fixos_mensais)
    ? configuracoes.custos_fixos_mensais
    : CUSTOS_FIXOS_MENSAIS_PADRAO;
  const totalCustosFixos = custosFixos.reduce((total, custo) => total + valorNumerico(custo.valor), 0);
  const margemSeguranca = configuracoes.margem_seguranca_fixos === 70 ? 70 : 100;
  const baseCalculoFixos = Math.max(0, metaMensal * margemSeguranca / 100);
  const pctFixosAutomatico = baseCalculoFixos > 0
    ? Number((totalCustosFixos / baseCalculoFixos * 100).toFixed(1))
    : 0;
  const pctFixosAtivo = configuracoes.pct_fixos_manual ?? pctFixosAutomatico;
  const percentualFixos = valorNumerico(pctFixosAtivo) / 100;
  const modoManualSelecionado = configuracoes.pct_fixos_manual !== null || rascunhoPctFixosManual !== null;
  const pctFixosManualInput = rascunhoPctFixosManual ?? String(configuracoes.pct_fixos_manual ?? pctFixosAutomatico);

  const receitasPagas = useMemo(
    () => financeiro.filter((item) => item.tipo === 'receita' && item.status === 'pago'),
    [financeiro],
  );
  const recebidosPorMes = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const item of receitasPagas) {
      const chave = chaveMesLocal(item.data_pagamento || item.data_vencimento);
      if (!chave) continue;
      mapa.set(chave, (mapa.get(chave) || 0) + valorNumerico(item.valor));
    }
    return mapa;
  }, [receitasPagas]);
  const entradasDoMes = useMemo(
    () => receitasPagas
      .filter((item) => chaveMesLocal(item.data_pagamento || item.data_vencimento) === periodoDivisao)
      .sort((a, b) => String(b.data_pagamento || b.data_vencimento).localeCompare(String(a.data_pagamento || a.data_vencimento))),
    [periodoDivisao, receitasPagas],
  );
  // Um contrato = uma linha: sinal e parcelas do mesmo trabalho aparecem somados, com o detalhe embaixo.
  const entradasAgrupadas = useMemo(() => {
    const grupos = new Map<string, { id: string; descricao: string; valor: number; data_pagamento?: string | null; data_vencimento: string; partes: string[] }>();
    entradasDoMes.forEach((item) => {
      const nome = (item.descricao || 'Recebimento').replace(/^(Sinal|Parcela\s+\d+\/\d+)\s*-\s*/i, '').trim() || 'Recebimento';
      const parte = /^Sinal/i.test(item.descricao || '') ? 'Sinal' : (item.descricao || '').match(/^Parcela\s+\d+\/\d+/i)?.[0] || '';
      const chave = item.contrato_id || nome.toLowerCase();
      const atual = grupos.get(chave) || { id: chave, descricao: nome, valor: 0, data_pagamento: item.data_pagamento, data_vencimento: item.data_vencimento, partes: [] };
      atual.valor += valorNumerico(item.valor);
      atual.partes.push(`${parte || 'Recebimento'} ${formatarMoeda(valorNumerico(item.valor))}`);
      grupos.set(chave, atual);
    });
    return [...grupos.values()];
  }, [entradasDoMes]);
  const recebidoMes = recebidosPorMes.get(periodoDivisao) || 0;
  const ultimosMeses = useMemo(() => {
    if (!periodo) return [];
    const [ano, mes] = periodo.split('-').map(Number);
    return Array.from({ length: 12 }, (_, indice) => {
      const data = new Date(ano, mes - 1 - (11 - indice), 1, 12);
      const chave = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
      return { chave, total: recebidosPorMes.get(chave) || 0, rotulo: data.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') };
    });
  }, [periodo, recebidosPorMes]);
  const maiorMes = Math.max(1, ...ultimosMeses.map((mes) => mes.total));

  // "Já separei" de cada pote, por mês (fica salvo neste navegador).
  const chaveSeparados = `crm_caixa_separado_${periodoDivisao}`;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const salvo = window.localStorage.getItem(chaveSeparados);
        setSeparados(salvo ? JSON.parse(salvo) as Record<string, boolean> : {});
      } catch {
        setSeparados({});
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [chaveSeparados]);
  const alternarSeparado = (nome: string) => {
    setSeparados((atual) => {
      const novo = { ...atual, [nome]: !atual[nome] };
      try { window.localStorage.setItem(chaveSeparados, JSON.stringify(novo)); } catch { /* sem armazenamento */ }
      return novo;
    });
  };
  const recebidoAno = useMemo(
    () => receitasPagas
      .filter((item) => chaveDataLocal(item.data_pagamento || item.data_vencimento).slice(0, 4) === anoAtual)
      .reduce((total, item) => total + valorNumerico(item.valor), 0),
    [anoAtual, receitasPagas],
  );
  const contratosValidos = useMemo(
    () => contratos.filter((item) => !['cancelado', 'encerrado'].includes(item.status.toLowerCase())),
    [contratos],
  );
  const ticketMedioContratos = useMemo(() => {
    if (!contratosValidos.length) return 0;
    return contratosValidos.reduce((total, item) => total + valorNumerico(item.valor_total), 0) / contratosValidos.length;
  }, [contratosValidos]);
  const ticketMedio = ticketMedioContratos || valorNumerico(valorReferencia);
  const recebidoNoPeriodo = periodo
    ? receitasPagas
      .filter((item) => chaveMesLocal(item.data_pagamento || item.data_vencimento) === periodo)
      .reduce((total, item) => total + valorNumerico(item.valor), 0)
    : 0;
  const faltaMeta = Math.max(0, metaMensal - recebidoNoPeriodo);
  const trabalhosRestantes = faltaMeta > 0 && ticketMedio > 0 ? Math.ceil(faltaMeta / ticketMedio) : 0;
  const progressoMeta = metaMensal > 0
    ? Math.min(100, Math.round((recebidoNoPeriodo / metaMensal) * 100))
    : 0;
  const acumuladoFixos = recebidoMes * percentualFixos;
  const valorFixosAlocadoMes = Math.min(recebidoMes, acumuladoFixos, totalCustosFixos);
  const excedenteFixos = Math.max(0, acumuladoFixos - totalCustosFixos);
  const transbordoMensal = Math.min(excedenteFixos, Math.max(0, recebidoMes - valorFixosAlocadoMes));
  const fixosQuitados = totalCustosFixos > 0 && valorFixosAlocadoMes >= totalCustosFixos;
  const distribuicaoMensalLivre = dividirSaldoEntrePotes(
    Math.max(0, recebidoMes - valorFixosAlocadoMes - transbordoMensal),
    configuracoes,
    configuracoes.regime_tributario,
    aliquotaAtual,
  );
  // O excedente dos fixos (passou da meta do mês) é repartido entre os outros potes pelos mesmos pesos.
  const excedenteMensalPotes = dividirSaldoEntrePotes(transbordoMensal, configuracoes, configuracoes.regime_tributario, aliquotaAtual);
  const distribuicaoMensal: DistribuicaoPote[] = [
    {
      nome: 'Custos Fixos (MEI + Softwares)',
      descricao: totalCustosFixos > 0
        ? `${formatarMoeda(valorFixosAlocadoMes)} de ${formatarMoeda(totalCustosFixos)} do mês${fixosQuitados ? ' · quitado' : ` · faltam ${formatarMoeda(Math.max(0, totalCustosFixos - valorFixosAlocadoMes))}`}${transbordoMensal > 0 ? ` · excedente de ${formatarMoeda(transbordoMensal)} repartido nos outros potes` : ''}`
        : `${pctFixosAtivo.toFixed(1)}% ${configuracoes.pct_fixos_manual === null ? 'automático' : 'manual'} · contribuição mensal`,
      valor: valorFixosAlocadoMes,
      percentual: recebidoMes > 0 ? valorFixosAlocadoMes / recebidoMes * 100 : 0,
      cor: 'text-amber-300',
      barra: 'bg-amber-400',
    },
    {
      nome: 'Equipamentos & Manutenção',
      descricao: 'Depreciação, limpeza de sensor, SSDs e upgrades',
      valor: distribuicaoMensalLivre.equipamentos + excedenteMensalPotes.equipamentos,
      percentual: recebidoMes > 0 ? (distribuicaoMensalLivre.equipamentos + excedenteMensalPotes.equipamentos) / recebidoMes * 100 : 0,
      transbordo: excedenteMensalPotes.equipamentos,
      cor: 'text-gold-text',
      barra: 'bg-[#D4AF37]',
    },
    {
      nome: 'Reserva da Produtora',
      descricao: 'Reserva para meses fracos, marketing e freelas',
      valor: distribuicaoMensalLivre.caixaLivre + excedenteMensalPotes.caixaLivre,
      percentual: recebidoMes > 0 ? (distribuicaoMensalLivre.caixaLivre + excedenteMensalPotes.caixaLivre) / recebidoMes * 100 : 0,
      transbordo: excedenteMensalPotes.caixaLivre,
      cor: 'text-zinc-200',
      barra: 'bg-zinc-300',
    },
    {
      nome: 'Impostos (Simples %)',
      descricao: configuracoes.regime_tributario === 'mei'
        ? 'DAS-MEI incluído nos custos fixos; sem cobrança duplicada'
        : `Provisão de ${aliquotaAtual}% depois dos custos fixos`,
      valor: distribuicaoMensalLivre.imposto + excedenteMensalPotes.imposto,
      percentual: recebidoMes > 0 ? (distribuicaoMensalLivre.imposto + excedenteMensalPotes.imposto) / recebidoMes * 100 : 0,
      cor: 'text-rose-300',
      barra: 'bg-rose-400',
    },
    {
      nome: 'Seu Pró-Labore (Salário)',
      descricao: 'Valor líquido para sua conta pessoal',
      valor: distribuicaoMensalLivre.proLabore + excedenteMensalPotes.proLabore,
      percentual: recebidoMes > 0 ? (distribuicaoMensalLivre.proLabore + excedenteMensalPotes.proLabore) / recebidoMes * 100 : 0,
      transbordo: excedenteMensalPotes.proLabore,
      cor: 'text-emerald-300',
      barra: 'bg-emerald-400',
    },
  ];

  const valorBrutoSimulacao = valorNumerico(valorSimulacao);
  const distanciaKm = valorNumerico(distanciaKmInput);
  const kmTotais = distanciaKm * (idaEVolta ? 2 : 1);
  const valorUber = meioTransporte === 'uber' ? valorNumerico(valorUberInput) : 0;
  const valorAlimentacao = alimentacaoAtiva ? valorNumerico(valorAlimentacaoInput) : 0;
  const valorOutrosCustosDiretos = valorNumerico(outrosCustosDiretos);
  const custoKmAtual = meioTransporte === 'moto'
    ? valorNumerico(configuracoes.custo_km_moto)
    : meioTransporte === 'carro'
      ? valorNumerico(configuracoes.custo_km_carro)
      : 0;
  const taxaClienteKmAtual = meioTransporte === 'moto'
    ? valorNumerico(configuracoes.taxa_cliente_km_moto)
    : meioTransporte === 'carro'
      ? valorNumerico(configuracoes.taxa_cliente_km_carro)
      : 0;
  const custoRealVeiculo = kmTotais * custoKmAtual;
  const dentroRaioIsento = distanciaKm <= valorNumerico(configuracoes.raio_isento_km);
  const taxaDeslocamentoCalculada = (meioTransporte === 'moto' || meioTransporte === 'carro') && !dentroRaioIsento
    ? kmTotais * taxaClienteKmAtual
    : 0;
  const taxaDeslocamentoRepassada = repassarTaxaDeslocamento ? taxaDeslocamentoCalculada : 0;
  const uberRepassado = repassarUber ? valorUber : 0;
  const alimentacaoRepassada = repassarAlimentacao ? valorAlimentacao : 0;
  const totalRepassadoCliente = taxaDeslocamentoRepassada + uberRepassado + alimentacaoRepassada;
  const totalOrcamento = valorBrutoSimulacao + totalRepassadoCliente;
  const reembolsoTotal = custoRealVeiculo + valorUber + valorAlimentacao + valorOutrosCustosDiretos;
  const valorLiquidoJob = Math.max(0, totalOrcamento - reembolsoTotal);
  const custosDiretosSuperamServico = reembolsoTotal > valorBrutoSimulacao;
  const reservaFixosPlanejadaJob = valorLiquidoJob * percentualFixos;
  const fixosJaQuitadosParaJob = fixosJaQuitados || fixosQuitados;
  const saldoCustosFixosMes = Math.max(0, totalCustosFixos - acumuladoFixos);
  const valorFixosJob = fixosJaQuitadosParaJob
    ? 0
    : Math.min(reservaFixosPlanejadaJob, saldoCustosFixosMes, valorLiquidoJob);
  const transbordoJob = fixosJaQuitadosParaJob
    ? Math.min(reservaFixosPlanejadaJob, Math.max(0, valorLiquidoJob - valorFixosJob))
    : Math.min(
      Math.max(0, reservaFixosPlanejadaJob - valorFixosJob),
      Math.max(0, valorLiquidoJob - valorFixosJob),
    );
  const saldoJobParaPotes = Math.max(0, valorLiquidoJob - valorFixosJob - transbordoJob);
  const distribuicaoJobLivre = dividirSaldoEntrePotes(
    saldoJobParaPotes,
    configuracoes,
    configuracoes.regime_tributario,
    aliquotaAtual,
  );
  const excedenteJobPotes = dividirSaldoEntrePotes(transbordoJob, configuracoes, configuracoes.regime_tributario, aliquotaAtual);
  const distribuicaoSimulacao: DistribuicaoPote[] = [
    {
      nome: 'Custos Fixos (MEI + Softwares)',
      descricao: fixosJaQuitadosParaJob
        ? 'Custos do mês já quitados; contribuição redirecionada'
        : `${pctFixosAtivo.toFixed(1)}% ${configuracoes.pct_fixos_manual === null ? 'automático' : 'manual'} sobre o valor líquido`,
      valor: valorFixosJob,
      percentual: valorLiquidoJob > 0 ? valorFixosJob / valorLiquidoJob * 100 : 0,
      cor: 'text-amber-300',
      barra: 'bg-amber-400',
    },
    {
      nome: 'Equipamentos & Manutenção',
      descricao: 'Depreciação, limpeza de sensor, SSDs e upgrades',
      valor: distribuicaoJobLivre.equipamentos + excedenteJobPotes.equipamentos,
      percentual: valorLiquidoJob > 0 ? (distribuicaoJobLivre.equipamentos + excedenteJobPotes.equipamentos) / valorLiquidoJob * 100 : 0,
      transbordo: excedenteJobPotes.equipamentos,
      cor: 'text-gold-text',
      barra: 'bg-[#D4AF37]',
    },
    {
      nome: 'Reserva da Produtora',
      descricao: 'Reserva para meses fracos, marketing e freelas',
      valor: distribuicaoJobLivre.caixaLivre + excedenteJobPotes.caixaLivre,
      percentual: valorLiquidoJob > 0 ? (distribuicaoJobLivre.caixaLivre + excedenteJobPotes.caixaLivre) / valorLiquidoJob * 100 : 0,
      transbordo: excedenteJobPotes.caixaLivre,
      cor: 'text-zinc-200',
      barra: 'bg-zinc-300',
    },
    {
      nome: 'Impostos (Simples %)',
      descricao: configuracoes.regime_tributario === 'mei'
        ? 'DAS-MEI incluído nos custos fixos; sem cobrança duplicada'
        : `Provisão de ${aliquotaAtual}% depois dos custos fixos`,
      valor: distribuicaoJobLivre.imposto + excedenteJobPotes.imposto,
      percentual: valorLiquidoJob > 0 ? (distribuicaoJobLivre.imposto + excedenteJobPotes.imposto) / valorLiquidoJob * 100 : 0,
      cor: 'text-rose-300',
      barra: 'bg-rose-400',
    },
    {
      nome: 'Seu Pró-Labore (Salário)',
      descricao: 'O saldo restante, dividido pelo peso configurado',
      valor: distribuicaoJobLivre.proLabore + excedenteJobPotes.proLabore,
      percentual: valorLiquidoJob > 0 ? (distribuicaoJobLivre.proLabore + excedenteJobPotes.proLabore) / valorLiquidoJob * 100 : 0,
      transbordo: excedenteJobPotes.proLabore,
      cor: 'text-emerald-300',
      barra: 'bg-emerald-400',
    },
  ];
  const valorBaseDistribuicao = simulacaoAtiva ? totalOrcamento : recebidoMes;
  const distribuicao = simulacaoAtiva ? distribuicaoSimulacao : distribuicaoMensal;
  const impostoDistribuicao = simulacaoAtiva
    ? distribuicaoJobLivre.imposto + excedenteJobPotes.imposto
    : distribuicaoMensalLivre.imposto + excedenteMensalPotes.imposto;
  const temDasMeiNosCustos = custosFixos.some((custo) => custo.nome.toLocaleLowerCase('pt-BR').includes('das-mei'));
  const percentualTetoMei = Math.min(100, recebidoAno / TETO_MEI_ANUAL * 100);
  const mesAtualNumero = Math.max(1, Number(hoje.slice(5, 7)) || 1);
  const ritmoAnualEstimado = recebidoAno / mesAtualNumero * 12;
  const alertaMei = configuracoes.regime_tributario === 'mei' &&
    (metaMensal > 6750 || ritmoAnualEstimado >= ALERTA_MEI_ANUAL || recebidoAno >= ALERTA_MEI_ANUAL);
  const somaConfigurada = (
    pctFixosAtivo +
    rascunhoDistribuicao.pct_equipamentos +
    rascunhoDistribuicao.pct_caixa_livre +
    rascunhoDistribuicao.pct_pro_labore +
    (configuracoes.regime_tributario === 'mei' ? 0 : aliquotaAtual)
  );
  const percentualSemProLaboreRascunho = (
    pctFixosAtivo +
    rascunhoDistribuicao.pct_equipamentos +
    rascunhoDistribuicao.pct_caixa_livre +
    (configuracoes.regime_tributario === 'mei' ? 0 : aliquotaAtual)
  );
  const percentualInvalido = [
    pctFixosAtivo,
    rascunhoDistribuicao.pct_equipamentos,
    rascunhoDistribuicao.pct_caixa_livre,
    rascunhoDistribuicao.pct_pro_labore,
    configuracoes.regime_tributario === 'mei' ? 0 : aliquotaAtual,
  ].some((valor) => !Number.isFinite(valor) || valor < 0 || valor > 100);
  const percentualSemProLabore = (
    pctFixosAtivo +
    valorNumerico(configuracoes.pct_equipamentos) +
    valorNumerico(configuracoes.pct_caixa_livre) +
    (configuracoes.regime_tributario === 'mei' ? 0 : aliquotaAtual)
  );
  const percentualTotalAtual = percentualSemProLabore + valorNumerico(configuracoes.pct_pro_labore);
  const fecharModalMeta = useCallback(() => setModalMeta(false), []);
  const fecharModalDistribuicao = useCallback(() => setModalDistribuicao(false), []);
  const fecharModalCustoFixo = useCallback(() => setModalCustoFixo(false), []);
  const fecharModalLogistica = useCallback(() => setModalLogistica(false), []);
  useModalBehavior(modalMeta, fecharModalMeta);
  useModalBehavior(modalDistribuicao, fecharModalDistribuicao);
  useModalBehavior(modalCustoFixo, fecharModalCustoFixo);
  useModalBehavior(modalLogistica, fecharModalLogistica);

  async function salvarMeta() {
    const valor = Number(rascunhoMeta);
    if (!Number.isFinite(valor) || valor <= 0) return;
    setSalvandoMeta(true);
    try {
      if (await onAtualizarMeta(valor)) setModalMeta(false);
    } finally {
      setSalvandoMeta(false);
    }
  }

  async function salvarDistribuicao() {
    if (percentualInvalido || somaConfigurada > 100) return;
    setSalvandoConfiguracao(true);
    const dados: Partial<ConfiguracoesFinanceiras> = {
      pct_equipamentos: rascunhoDistribuicao.pct_equipamentos,
      pct_caixa_livre: rascunhoDistribuicao.pct_caixa_livre,
      pct_pro_labore: rascunhoDistribuicao.pct_pro_labore,
    };
    try {
      if (await onAtualizarConfiguracoes(dados)) setModalDistribuicao(false);
    } finally {
      setSalvandoConfiguracao(false);
    }
  }

  async function salvarRegime(regime: RegimeTributario) {
    setSalvandoConfiguracao(true);
    try {
      await onAtualizarConfiguracoes({ regime_tributario: regime });
    } finally {
      setSalvandoConfiguracao(false);
    }
  }

  async function salvarAliquota() {
    const valor = aliquotaRascunho;
    if (!Number.isFinite(valor) || valor < 0 || valor > 100) return;
    setSalvandoAliquota(true);
    try {
      if (await onAtualizarConfiguracoes({ aliquota_imposto: valor })) {
        setRascunhoAliquota(String(valor));
      }
    } finally {
      setSalvandoAliquota(false);
    }
  }

  async function salvarPctFixosManual(valor: number | null) {
    if (valor !== null && (!Number.isFinite(valor) || valor < 0 || valor > 100)) return false;
    setSalvandoConfiguracao(true);
    try {
      const salvo = await onAtualizarConfiguracoes({ pct_fixos_manual: valor });
      if (salvo) {
        setRascunhoPctFixosManual(valor === null ? null : String(valor));
      }
      return salvo;
    } finally {
      setSalvandoConfiguracao(false);
    }
  }

  async function salvarPctFixosManualRascunho() {
    const valor = pctFixosManualInput.trim() ? Number(pctFixosManualInput) : Number.NaN;
    await salvarPctFixosManual(valor);
  }

  function selecionarModoManual() {
    setRascunhoPctFixosManual(String(configuracoes.pct_fixos_manual ?? pctFixosAutomatico));
  }

  function abrirConfiguracaoLogistica() {
    setConfiguracaoLogisticaRascunho({
      custo_km_moto: configuracoes.custo_km_moto,
      custo_km_carro: configuracoes.custo_km_carro,
      taxa_cliente_km_moto: configuracoes.taxa_cliente_km_moto,
      taxa_cliente_km_carro: configuracoes.taxa_cliente_km_carro,
      raio_isento_km: configuracoes.raio_isento_km,
    });
    setModalLogistica(true);
  }

  async function salvarConfiguracaoLogistica(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valores = Object.values(configuracaoLogisticaRascunho);
    if (valores.some((valor) => !Number.isFinite(valor) || valor < 0)) return;
    setSalvandoConfiguracao(true);
    try {
      if (await onAtualizarConfiguracoes(configuracaoLogisticaRascunho)) fecharModalLogistica();
    } finally {
      setSalvandoConfiguracao(false);
    }
  }

  async function copiarTextoOrcamento() {
    const formaDeslocamento = idaEVolta ? 'ida e volta' : 'somente ida';
    const texto = `Taxa de deslocamento e logística (${formaDeslocamento}): ${formatarMoeda(taxaDeslocamentoCalculada)}`;
    try {
      await navigator.clipboard.writeText(texto);
      setMensagemCopiaOrcamento('Texto copiado para o orçamento.');
    } catch {
      setMensagemCopiaOrcamento('Não foi possível copiar. Você pode informar: ' + texto);
    }
  }

  function abrirModalMeta() {
    setRascunhoMeta(String(metaMensal || 10000));
    setModalMeta(true);
  }

  function abrirModalDistribuicao() {
    setRascunhoDistribuicao({ ...configuracoes });
    setRascunhoAliquota(String(configuracoes.aliquota_imposto));
    setModalDistribuicao(true);
  }

  function abrirNovoCustoFixo() {
    setFormCustoFixo({ id: '', nome: '', categoria: 'Software', valor: '' });
    setModalCustoFixo(true);
  }

  function editarCustoFixo(custo: CustoFixoMensal) {
    setFormCustoFixo({
      id: custo.id,
      nome: custo.nome,
      categoria: custo.categoria,
      valor: String(custo.valor),
    });
    setModalCustoFixo(true);
  }

  async function salvarCustoFixo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nome = formCustoFixo.nome.trim();
    const valor = Number(formCustoFixo.valor);
    if (!nome || !Number.isFinite(valor) || valor < 0) return;

    const custo: CustoFixoMensal = {
      id: formCustoFixo.id || `custo-${Date.now()}`,
      nome,
      categoria: formCustoFixo.categoria,
      valor,
    };
    const listaAtualizada = formCustoFixo.id
      ? custosFixos.map((item) => item.id === formCustoFixo.id ? custo : item)
      : [...custosFixos, custo];

    setSalvandoCustoFixo(true);
    try {
      if (await onAtualizarConfiguracoes({ custos_fixos_mensais: listaAtualizada })) {
        fecharModalCustoFixo();
      }
    } finally {
      setSalvandoCustoFixo(false);
    }
  }

  async function excluirCustoFixo(id: string) {
    const listaAtualizada = custosFixos.filter((item) => item.id !== id);
    setSalvandoCustoFixo(true);
    try {
      await onAtualizarConfiguracoes({ custos_fixos_mensais: listaAtualizada });
    } finally {
      setSalvandoCustoFixo(false);
    }
  }

  async function salvarMargemSeguranca(margem: 70 | 100) {
    setSalvandoConfiguracao(true);
    try {
      await onAtualizarConfiguracoes({ margem_seguranca_fixos: margem });
    } finally {
      setSalvandoConfiguracao(false);
    }
  }

  async function reequilibrarProLabore() {
    if (percentualSemProLabore > 100) return;
    setSalvandoConfiguracao(true);
    try {
      await onAtualizarConfiguracoes({
        pct_pro_labore: Number((100 - percentualSemProLabore).toFixed(1)),
      });
    } finally {
      setSalvandoConfiguracao(false);
    }
  }

  function restaurarPadroes() {
    setRascunhoDistribuicao((atual) => ({
      ...atual,
      pct_equipamentos: CONFIGURACOES_FINANCEIRAS_PADRAO.pct_equipamentos,
      pct_caixa_livre: CONFIGURACOES_FINANCEIRAS_PADRAO.pct_caixa_livre,
      pct_pro_labore: CONFIGURACOES_FINANCEIRAS_PADRAO.pct_pro_labore,
    }));
  }

  return (
    <div className={completo ? 'space-y-5' : 'space-y-4'}>
      {mostrarMeta && (
      <section className={`obs-hero overflow-hidden rounded-2xl ${completo ? 'p-5 sm:p-6' : 'p-4 sm:p-5'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-300">
              <Target className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-semibold text-white">Termômetro da meta mensal</h2>
              <p className="mt-1 text-xs text-zinc-400">
                {periodo ? formatarMesLocal(periodo) : 'Mês atual'} · recebido versus meta
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={abrirModalMeta}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-emerald-300 transition hover:bg-elevated"
          >
            <Pencil className="h-3.5 w-3.5" /> Editar Meta
          </button>
        </div>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
          <p className="text-2xl font-bold text-white">{formatarMoeda(recebidoNoPeriodo)}</p>
          <p className="text-sm text-zinc-400">Meta: {formatarMoeda(metaMensal)}</p>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-elevated">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-[#D4AF37] shadow-[0_0_14px_-3px_rgba(16,185,129,0.6)] transition-[width] duration-700"
            style={{ width: `${progressoMeta}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-emerald-300">{progressoMeta}% atingido</span>
          <span className="text-zinc-400">
            {faltaMeta > 0 ? `Faltam ${formatarMoeda(faltaMeta)}` : 'Meta atingida'}
          </span>
        </div>
        {ticketMedioContratos === 0 && (
          <label className="mt-4 flex max-w-sm items-center gap-3 text-xs text-zinc-400">
            Ticket médio de referência
            <span className="flex min-h-10 flex-1 items-center rounded-xl border border-white/[0.12] bg-obsidian px-3">
              <span className="mr-2">R$</span>
              <input
                type="number"
                min="1"
                step="50"
                value={valorReferencia}
                onChange={(event) => setValorReferencia(event.target.value)}
                className="w-full bg-transparent text-base text-white outline-none sm:text-sm"
                aria-label="Ticket médio de referência"
              />
            </span>
          </label>
        )}
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">
          {faltaMeta > 0
            ? <>Faltam <strong className="text-white">{formatarMoeda(faltaMeta)}</strong> para a meta ≈ <strong className="text-emerald-300">{trabalhosRestantes} {trabalhosRestantes === 1 ? 'trabalho' : 'trabalhos'}</strong> no ticket médio atual ({formatarMoeda(ticketMedio)}).</>
            : 'Parabéns! A meta mensal já foi atingida.'}
        </p>
        {ticketMedioContratos > 0 && (
          <p className="mt-1 text-[11px] text-zinc-400">
            Ticket médio calculado com {contratosValidos.length} {contratosValidos.length === 1 ? 'contrato' : 'contratos'}.
          </p>
        )}
        {!completo && (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-4">
              {[
                ['Equipamentos', distribuicao.find((item) => item.nome.startsWith('Equipamentos'))?.valor || 0],
                ['Caixa livre', distribuicao.find((item) => item.nome.startsWith('Reserva'))?.valor || 0],
                ['Impostos', impostoDistribuicao],
              ].map(([label, valor]) => (
                <div key={String(label)} className="min-w-0 rounded-xl bg-obsidian/70 p-3">
                  <p className="truncate text-[10px] text-zinc-400">{label}</p>
                  <p className="mt-1 truncate text-sm font-bold text-white">{formatarMoeda(Number(valor))}</p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={onAbrirPlanejamento}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400"
            >
              Abrir Planejamento Completo <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </section>
      )}

      {completo && (
        <>
          {mostrarMeta && (
          <section className="rounded-2xl border border-white/[0.08] bg-card p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-semibold text-white">Custos Fixos da Produtora (MEI + Softwares)</h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">
                  Contas que se repetem todo mês. Quando o ponto de equilíbrio é atingido, elas deixam de pesar no resto do caixa.
                </p>
              </div>
              <button
                type="button"
                onClick={abrirNovoCustoFixo}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Plus className="h-4 w-4" /> Adicionar custo fixo
              </button>
            </div>

            <div className="mt-4 divide-y divide-white/[0.08] rounded-xl border border-white/[0.08] bg-obsidian/60">
              {custosFixos.length ? custosFixos.map((custo) => (
                <div key={custo.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{custo.nome}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">{custo.categoria}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <strong className="mr-1 text-sm text-zinc-200">{formatarMoeda(valorNumerico(custo.valor))}</strong>
                    <button
                      type="button"
                      disabled={salvandoCustoFixo}
                      onClick={() => editarCustoFixo(custo)}
                      aria-label={`Editar ${custo.nome}`}
                      className="flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/[0.12] text-zinc-300 transition hover:bg-elevated disabled:opacity-50"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={salvandoCustoFixo}
                      onClick={() => void excluirCustoFixo(custo.id)}
                      aria-label={`Remover ${custo.nome}`}
                      className="flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-rose-500/20 text-rose-300 transition hover:bg-rose-500/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )) : (
                <p className="p-4 text-sm text-zinc-400">Adicione os custos recorrentes da produtora para calcular a reserva automática.</p>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-zinc-300">
                Modo de cálculo
                <select
                  value={margemSeguranca}
                  disabled={salvandoConfiguracao}
                  onChange={(event) => void salvarMargemSeguranca(Number(event.target.value) === 70 ? 70 : 100)}
                  className={`${campoInput} mt-2`}
                >
                  <option value={100}>Normal (100% da meta)</option>
                  <option value={70}>Seguro (70% da meta — protege em meses fracos)</option>
                </select>
              </label>
              <div className="rounded-xl border border-white/[0.08] bg-obsidian/60 p-3 text-xs text-zinc-300">
                <p className="font-semibold text-zinc-100">Quando os custos fixos forem atingidos</p>
                <p className="mt-1">O excedente é repartido automaticamente entre Pró-labore, Reserva e Equipamentos, pelos mesmos pesos que você configurou.</p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/[0.08] bg-obsidian/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">Ponto de Equilíbrio (MEI + Softwares)</h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    {formatarMoeda(Math.min(totalCustosFixos, acumuladoFixos))} de {formatarMoeda(totalCustosFixos)} · {totalCustosFixos > 0 ? Math.min(100, acumuladoFixos / totalCustosFixos * 100).toFixed(1) : '100.0'}%
                  </p>
                </div>
                {fixosQuitados && (
                  <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Custos Fixos 100% Quitados neste mês!
                  </span>
                )}
              </div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-elevated">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-emerald-400 shadow-[0_0_14px_-3px_rgba(212,175,55,0.6)] transition-[width] duration-700"
                  style={{ width: `${totalCustosFixos > 0 ? Math.min(100, acumuladoFixos / totalCustosFixos * 100) : 100}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                Guardado para os fixos neste mês: {formatarMoeda(acumuladoFixos)}. O que passar disso é repartido nos outros potes.
              </p>
            </div>

            <details className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-emerald-100">Como cheguei nesses números <span className="font-normal text-emerald-300/70">(toque para abrir)</span></summary>
              <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <p className="rounded-lg bg-obsidian/60 p-3 text-zinc-300">
                  Total de Custos Fixos: <strong className="text-white">{formatarMoeda(totalCustosFixos)}/mês</strong>
                </p>
                <p className="rounded-lg bg-obsidian/60 p-3 text-zinc-300">
                  Base de cálculo ({margemSeguranca}% da Meta): <strong className="text-white">{formatarMoeda(baseCalculoFixos)}</strong>
                </p>
              </div>
              <p className="mt-3 text-xs text-zinc-300">
                Fórmula:{' '}
                <strong className="text-white">
                  {baseCalculoFixos > 0
                    ? `${formatarMoeda(totalCustosFixos)} ÷ ${formatarMoeda(baseCalculoFixos)} = ${pctFixosAutomatico.toFixed(1)}% por trabalho`
                    : 'indisponível até configurar uma meta mensal maior que zero'}
                </strong>
              </p>
              {baseCalculoFixos <= 0 && (
                <p className="mt-1 text-xs text-amber-200">A meta precisa ser maior que zero para calcular o percentual automático.</p>
              )}
              {configuracoes.regime_tributario === 'mei' && temDasMeiNosCustos && (
                <p className="mt-2 text-[11px] text-emerald-200/80">DAS-MEI já incluído nos Custos Fixos.</p>
              )}
              <div className="mt-4 border-t border-emerald-500/15 pt-4">
                <p className="mb-2 text-xs font-semibold text-zinc-200">Percentual aplicado aos jobs</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={salvandoConfiguracao}
                    onClick={() => void salvarPctFixosManual(null)}
                    className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition ${!modoManualSelecionado ? 'bg-emerald-500 text-zinc-950' : 'border border-white/[0.12] text-zinc-300 hover:bg-elevated'}`}
                  >
                    Automático ({pctFixosAutomatico.toFixed(1)}%)
                  </button>
                  <button
                    type="button"
                    onClick={selecionarModoManual}
                    className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition ${modoManualSelecionado ? 'bg-emerald-500 text-zinc-950' : 'border border-white/[0.12] text-zinc-300 hover:bg-elevated'}`}
                  >
                    Manual
                  </button>
                </div>
                {modoManualSelecionado && (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="min-w-36 flex-1 text-xs font-semibold text-zinc-300">
                      Porcentagem manual
                      <span className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-obsidian px-3">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={pctFixosManualInput}
                          onChange={(event) => setRascunhoPctFixosManual(event.target.value)}
                          className="w-full bg-transparent text-base text-white outline-none sm:text-sm"
                          aria-label="Percentual manual de custos fixos"
                        />
                        <span className="text-zinc-400">%</span>
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={salvandoConfiguracao || !pctFixosManualInput.trim() || !Number.isFinite(Number(pctFixosManualInput)) || Number(pctFixosManualInput) < 0 || Number(pctFixosManualInput) > 100}
                      onClick={() => void salvarPctFixosManualRascunho()}
                      className="min-h-11 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Salvar percentual
                    </button>
                    <button
                      type="button"
                      disabled={salvandoConfiguracao}
                      onClick={() => void salvarPctFixosManual(null)}
                      className="min-h-11 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 transition hover:bg-elevated disabled:opacity-50"
                    >
                      Voltar ao automático
                    </button>
                  </div>
                )}
                {configuracoes.pct_fixos_manual !== null && configuracoes.pct_fixos_manual > pctFixosAutomatico && (
                  <p className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-200">
                    Modo acelerado: quita MEI + Softwares mais rápido e antecipa o excedente, que é repartido entre Pró-labore, Reserva e Equipamentos.
                  </p>
                )}
                {configuracoes.pct_fixos_manual !== null && configuracoes.pct_fixos_manual < pctFixosAutomatico && (
                  <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-100">
                    Atenção: abaixo do mínimo calculado ({pctFixosAutomatico.toFixed(1)}%). Pode faltar caixa para quitar os custos fixos no mês.
                  </p>
                )}
              </div>
            </details>

            {percentualTotalAtual > 100 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                <p className="flex min-w-0 items-start gap-2 text-xs leading-relaxed text-amber-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  As reservas somam {percentualTotalAtual.toFixed(1)}%, acima de 100%. Reequilibre os percentuais para não alocar mais que o valor líquido.
                </p>
                <button
                  type="button"
                  disabled={salvandoConfiguracao || percentualSemProLabore > 100}
                  onClick={() => void reequilibrarProLabore()}
                  className="min-h-9 shrink-0 rounded-lg border border-amber-400/30 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Reequilibrar Pró-Labore automaticamente
                </button>
              </div>
            )}
          </section>
          )}

          {mostrarDivisao && (
          <section className="rounded-2xl border border-white/[0.08] bg-card p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-300">
                  <PieChart className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-semibold text-white">Divisão do caixa</h2>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-400">
                    Cada real que entra é dividido automaticamente: primeiro os custos fixos, depois impostos, equipamentos, reserva e o seu pró-labore.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {onIrParaGuia && (
                  <button
                    type="button"
                    onClick={onIrParaGuia}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 transition hover:bg-elevated hover:text-white"
                  >
                    <BookOpen className="h-4 w-4" /> Como funciona? (Guia + Vídeo)
                  </button>
                )}
                <button
                  type="button"
                  onClick={abrirModalDistribuicao}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 transition hover:bg-elevated"
                >
                  <Settings2 className="h-4 w-4" /> Configurar %
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSimulacaoAtiva(false)}
                className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition ${!simulacaoAtiva ? 'bg-emerald-500 text-zinc-950' : 'border border-white/[0.12] text-zinc-300 hover:bg-elevated'}`}
              >
                Recebido por mês
              </button>
              <button
                type="button"
                onClick={() => setSimulacaoAtiva(true)}
                className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition ${simulacaoAtiva ? 'bg-emerald-500 text-zinc-950' : 'border border-white/[0.12] text-zinc-300 hover:bg-elevated'}`}
              >
                Simular um trabalho
              </button>
              {simulacaoAtiva && (
                <>
                  <label className="flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-obsidian px-3">
                    <span className="whitespace-nowrap text-xs text-zinc-400">Valor do serviço</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={valorSimulacao}
                      onChange={(event) => setValorSimulacao(event.target.value)}
                      className="w-28 bg-transparent text-base text-white outline-none sm:text-sm"
                      aria-label="Valor do serviço simulado"
                    />
                  </label>
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={fixosJaQuitados}
                      onChange={(event) => setFixosJaQuitados(event.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                    Fixos do mês já quitados
                  </label>
                </>
              )}
            </div>

            {simulacaoAtiva && (
              <div className="mt-4 space-y-4 rounded-2xl border border-white/[0.08] bg-obsidian/50 p-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Logística & Deslocamento</h3>
                  <p className="mt-1 text-xs text-zinc-400">Separe o custo real que sai do caixa e, quando aplicável, cobre uma taxa profissional de logística.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {([
                    ['nenhum', 'Sem deslocamento'],
                    ['moto', 'Moto'],
                    ['carro', 'Carro'],
                    ['uber', 'Uber / App'],
                  ] as const).map(([valor, rotulo]) => (
                    <button
                      key={valor}
                      type="button"
                      aria-pressed={meioTransporte === valor}
                      onClick={() => setMeioTransporte(valor)}
                      className={`min-h-10 rounded-full px-4 text-xs font-semibold transition ${meioTransporte === valor ? 'bg-emerald-500 text-zinc-950' : 'border border-white/[0.12] text-zinc-300 hover:bg-elevated'}`}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>

                {(meioTransporte === 'moto' || meioTransporte === 'carro') && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="min-w-40 flex-1 text-xs font-semibold text-zinc-300">
                        Distância até o local (km - somente ida)
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={distanciaKmInput}
                          onChange={(event) => setDistanciaKmInput(event.target.value)}
                          className={`${campoInput} mt-1`}
                        />
                      </label>
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs text-zinc-300">
                        <input
                          type="checkbox"
                          checked={idaEVolta}
                          onChange={(event) => setIdaEVolta(event.target.checked)}
                          className="h-4 w-4 accent-emerald-500"
                        />
                        Calcular ida e volta (×2)
                      </label>
                      <button
                        type="button"
                        onClick={abrirConfiguracaoLogistica}
                        className="min-h-11 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 transition hover:bg-elevated"
                      >
                        Configurar R$/km e Raio
                      </button>
                    </div>

                    {dentroRaioIsento ? (
                      <div className="rounded-xl border border-white/[0.12] bg-card p-3 text-xs leading-relaxed text-zinc-300">
                        Dentro do raio local (até {valorNumerico(configuracoes.raio_isento_km)} km): sem taxa extra no orçamento. Separe <strong className="text-white">{formatarMoeda(custoRealVeiculo)}</strong> internamente para o veículo.
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 to-[#D4AF37]/10 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-200">Sugestão para o Orçamento (Logística / Taxa de Deslocamento)</p>
                        <p className="mt-1 text-2xl font-bold text-white">{formatarMoeda(taxaDeslocamentoCalculada)}</p>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-xs text-zinc-200">
                            <input
                              type="checkbox"
                              checked={repassarTaxaDeslocamento}
                              onChange={(event) => setRepassarTaxaDeslocamento(event.target.checked)}
                              className="h-4 w-4 accent-emerald-500"
                            />
                            Repassar taxa de deslocamento ao cliente (somar ao orçamento)
                          </label>
                          <button
                            type="button"
                            onClick={() => void copiarTextoOrcamento()}
                            className="min-h-9 rounded-lg border border-emerald-400/30 px-3 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/10"
                          >
                            Copiar texto pro orçamento
                          </button>
                        </div>
                        {mensagemCopiaOrcamento && <p role="status" className="mt-2 text-[11px] text-emerald-200">{mensagemCopiaOrcamento}</p>}
                        <p className="mt-2 text-[11px] text-zinc-400">Custo real interno: {formatarMoeda(custoRealVeiculo)} · {kmTotais.toFixed(1)} km no total.</p>
                      </div>
                    )}
                  </div>
                )}

                {meioTransporte === 'uber' && (
                  <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                    <label className="block text-xs font-semibold text-zinc-300">
                      Valor total Uber (ida + volta) em R$
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={valorUberInput}
                        onChange={(event) => setValorUberInput(event.target.value)}
                        className={`${campoInput} mt-1`}
                      />
                    </label>
                    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={repassarUber}
                        onChange={(event) => setRepassarUber(event.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      Repassar ao cliente no orçamento
                    </label>
                  </div>
                )}

                <div className="border-t border-white/[0.08] pt-3">
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-zinc-200">
                    <input
                      type="checkbox"
                      checked={alimentacaoAtiva}
                      onChange={(event) => setAlimentacaoAtiva(event.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                    + Adicionar alimentação / viagem
                  </label>
                  {alimentacaoAtiva && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:items-end">
                      <label className="block text-xs font-semibold text-zinc-300">
                        Alimentação (R$)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={valorAlimentacaoInput}
                          onChange={(event) => setValorAlimentacaoInput(event.target.value)}
                          className={`${campoInput} mt-1`}
                        />
                      </label>
                      <div>
                        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs text-zinc-300">
                          <input
                            type="checkbox"
                            checked={repassarAlimentacao}
                            onChange={(event) => setRepassarAlimentacao(event.target.checked)}
                            className="h-4 w-4 accent-emerald-500"
                          />
                          Repassar ao cliente?
                        </label>
                        <p className="mt-1 text-[11px] text-zinc-400">Use apenas em viagens ou turnos longos em que não leva comida de casa.</p>
                      </div>
                    </div>
                  )}
                </div>

                <label className="block max-w-sm text-xs font-semibold text-zinc-300">
                  Freela / Taxa de cartão (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={outrosCustosDiretos}
                    onChange={(event) => setOutrosCustosDiretos(event.target.value)}
                    className={`${campoInput} mt-1`}
                  />
                </label>
              </div>
            )}

            {simulacaoAtiva ? (
              <div className="mt-4 rounded-2xl border border-white/[0.08] bg-obsidian/70 p-4">
                <h3 className="text-sm font-semibold text-white">Extrato transparente do job</h3>
                <div className="mt-3 space-y-2 text-xs">
                  <LinhaExtrato titulo="Valor do serviço" valor={valorBrutoSimulacao} destaque />
                  {taxaDeslocamentoRepassada > 0 && <LinhaExtrato titulo="(+) Logística / Taxa de Deslocamento (cliente paga)" valor={taxaDeslocamentoRepassada} />}
                  {uberRepassado > 0 && <LinhaExtrato titulo="(+) Uber / App repassado ao cliente" valor={uberRepassado} />}
                  {alimentacaoRepassada > 0 && <LinhaExtrato titulo="(+) Alimentação / Viagem repassada ao cliente" valor={alimentacaoRepassada} />}
                  <LinhaExtrato titulo="(=) Total do Orçamento para o Cliente" valor={totalOrcamento} destaque />
                  {custoRealVeiculo > 0 && <LinhaExtrato titulo="(-) Reembolso Interno do Veículo (combustível + manutenção)" valor={custoRealVeiculo} />}
                  {valorUber > 0 && <LinhaExtrato titulo="(-) Custo do Uber / App" valor={valorUber} />}
                  {valorAlimentacao > 0 && <LinhaExtrato titulo="(-) Alimentação / Viagem" valor={valorAlimentacao} />}
                  {valorOutrosCustosDiretos > 0 && <LinhaExtrato titulo="(-) Freela / Taxas" valor={valorOutrosCustosDiretos} />}
                  <LinhaExtrato titulo="(=) Valor Líquido Real para Dividir nos Potes" valor={valorLiquidoJob} destaque />
                </div>
                <p className="mt-3 rounded-lg bg-card p-3 text-xs leading-relaxed text-zinc-300">
                  Guarde primeiro <strong className="text-white">{formatarMoeda(reembolsoTotal)}</strong> para veículo, Uber, alimentação e freela/taxas; distribua os <strong className="text-emerald-200">{formatarMoeda(valorLiquidoJob)}</strong> restantes nos potes abaixo.
                </p>
                {custosDiretosSuperamServico && (
                  <p role="alert" className="mt-3 rounded-lg border border-rose-500/25 bg-rose-500/5 p-3 text-xs text-rose-200">
                    Atenção: os custos diretos ({formatarMoeda(reembolsoTotal)}) superam o valor do serviço ({formatarMoeda(valorBrutoSimulacao)}). Revise o preço e as despesas para preservar a margem. Valor líquido para os potes: {formatarMoeda(valorLiquidoJob)}.
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-5 rounded-2xl border border-white/[0.08] bg-obsidian/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label="Mês anterior" onClick={() => setPeriodoEscolhido(somarMeses(periodoDivisao, -1))} className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/[0.06]"><ChevronLeft className="h-4 w-4" /></button>
                    <div className="min-w-0 px-1">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500">Recebido em</p>
                      <p className="text-sm font-semibold text-zinc-50 first-letter:uppercase">{formatarMesLocal(periodoDivisao)}</p>
                    </div>
                    <button type="button" aria-label="Próximo mês" disabled={periodoDivisao >= periodo} onClick={() => setPeriodoEscolhido(somarMeses(periodoDivisao, 1))} className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/[0.06] disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
                  </div>
                  <strong className="text-xl font-bold tabular-nums text-white">{formatarMoeda(valorBaseDistribuicao)}</strong>
                </div>
                <div className="mt-4 flex h-20 items-end gap-1.5" role="group" aria-label="Escolha o mês">
                  {ultimosMeses.map((mes, indice) => {
                    const ativo = mes.chave === periodoDivisao;
                    return (
                      <button
                        key={mes.chave}
                        type="button"
                        onClick={() => setPeriodoEscolhido(mes.chave)}
                        aria-pressed={ativo}
                        title={`${formatarMesLocal(mes.chave)}: ${formatarMoeda(mes.total)}`}
                        className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                      >
                        <motion.span
                          className={`w-full rounded-md ${ativo ? 'bg-emerald-400 shadow-[0_0_14px_-2px_rgba(16,185,129,0.8)]' : mes.total > 0 ? 'bg-emerald-500/30 group-hover:bg-emerald-500/50' : 'bg-white/[0.06]'}`}
                          initial={{ height: 0 }}
                          animate={{ height: `${Math.max(6, (mes.total / maiorMes) * 100)}%` }}
                          transition={{ duration: 0.5, delay: indice * 0.025, ease: [0.22, 1, 0.36, 1] }}
                        />
                        <span className={`text-[9px] capitalize ${ativo ? 'font-bold text-emerald-300' : 'text-zinc-500'}`}>{mes.rotulo}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {simulacaoAtiva && configuracoes.regime_tributario === 'mei' && (
              <p className="mt-2 text-[11px] text-emerald-300">
                DAS-MEI {temDasMeiNosCustos ? 'já incluído nos Custos Fixos' : 'não cadastrado nos custos fixos'}; não há cobrança percentual duplicada.
              </p>
            )}

            {!simulacaoAtiva && entradasDoMes.length > 0 && (
              <div className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.06] p-4 shadow-[0_0_24px_-12px_rgba(16,185,129,0.7)]">
                <h3 className="text-sm font-semibold text-emerald-200">Entradas de {formatarMesLocal(periodoDivisao)}</h3>
                <p className="mt-0.5 text-[11px] text-zinc-400">Quanto de cada entrada vai para cada pote.</p>
                <ul className="mt-3 divide-y divide-white/[0.06]">
                  {entradasAgrupadas.map((entrada) => {
                    const fracao = recebidoMes > 0 ? valorNumerico(entrada.valor) / recebidoMes : 0;
                    return (
                      <li key={entrada.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-zinc-100">{entrada.descricao || 'Recebimento'}</p>
                            <p className="text-[11px] text-zinc-500">{chaveDataLocal(entrada.data_pagamento || entrada.data_vencimento).split('-').reverse().join('/')}{entrada.partes.length > 1 ? ` · ${entrada.partes.join(' + ')}` : ''}</p>
                          </div>
                          <strong className="shrink-0 text-sm tabular-nums text-white">{formatarMoeda(valorNumerico(entrada.valor))}</strong>
                        </div>
                        <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/[0.04]">
                          {distribuicao.filter((pote) => pote.valor > 0).map((pote) => (
                            <span key={pote.nome} className={pote.barra} style={{ width: `${pote.percentual}%` }} title={`${pote.nome}: ${formatarMoeda(pote.valor * fracao)}`} />
                          ))}
                        </div>
                        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-400">
                          {distribuicao.filter((pote) => pote.valor > 0).map((pote) => (
                            <span key={pote.nome}><span className={pote.cor}>●</span> {pote.nome.split(' (')[0].replace('Seu ', '')}: {formatarMoeda(pote.valor * fracao)}</span>
                          ))}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {valorBaseDistribuicao > 0 ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {distribuicao.map((pote) => (
                  <article key={pote.nome} className="rounded-xl border border-white/[0.08] bg-obsidian/60 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className={`text-sm font-semibold ${pote.cor}`}>{pote.nome}</h3>
                        <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{pote.descricao}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <strong className="block text-sm text-white">{formatarMoeda(pote.valor)}</strong>
                        {pote.transbordo ? <span className="text-[10px] font-medium text-emerald-300">+ {formatarMoeda(pote.transbordo)} de transbordo</span> : null}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-elevated">
                        <div
                          className={`h-full rounded-full transition-[width] duration-500 ${pote.barra}`}
                          style={{ width: `${Math.min(100, pote.percentual)}%` }}
                        />
                      </div>
                      <span className="w-12 text-right text-[10px] text-zinc-400">{pote.percentual.toFixed(1)}%</span>
                    </div>
                    {!simulacaoAtiva && pote.valor > 0 && (
                      <button
                        type="button"
                        onClick={() => alternarSeparado(pote.nome)}
                        aria-pressed={Boolean(separados[pote.nome])}
                        className={`mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition ${separados[pote.nome] ? 'bg-emerald-500/15 text-emerald-300' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'}`}
                      >
                        {separados[pote.nome] ? <CircleCheck className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                        {separados[pote.nome] ? 'Já separei na conta' : 'Marcar como separado'}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-white/[0.12] p-5 text-center text-sm text-zinc-400">
                {simulacaoAtiva ? 'Digite o valor do trabalho para ver a divisão.' : `Nenhum recebimento pago em ${formatarMesLocal(periodoDivisao)}. Escolha outro mês no gráfico acima.`}
              </div>
            )}

          </section>
          )}

          {mostrarMeta && configuracoes.regime_tributario === 'mei' && (
              <div className="rounded-2xl border border-white/[0.08] bg-card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Termômetro do teto MEI</h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      Receitas pagas em {anoAtual || '...'} · limite anual de {formatarMoeda(TETO_MEI_ANUAL)} (média de {formatarMoeda(6750)}/mês)
                    </p>
                  </div>
                  <strong className="text-sm text-amber-200">{percentualTetoMei.toFixed(1)}%</strong>
                </div>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-elevated">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ${percentualTetoMei >= 80 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                    style={{ width: `${percentualTetoMei}%` }}
                  />
                </div>
                <div className="mt-2 flex justify-between gap-2 text-xs text-zinc-400">
                  <span>{formatarMoeda(recebidoAno)} recebidos</span>
                  <span>{formatarMoeda(Math.max(0, TETO_MEI_ANUAL - recebidoAno))} até o limite</span>
                </div>
                {alertaMei && (
                  <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-100">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Atenção: neste ritmo você ultrapassa o limite do MEI (R$ 81 mil/ano). Vale planejar a migração para Simples Nacional (Anexo III — a partir de 6%) com seu contador.
                  </p>
                )}
              </div>
            )}

          {mostrarMeta && (
          <details className="group rounded-2xl border border-white/[0.08] bg-card p-5 sm:p-6">
            <summary className="flex cursor-pointer list-none items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                <Calculator className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-semibold text-white">Calculadora de impostos audiovisual</h2>
                <p className="mt-1 text-xs text-zinc-400">Ferramenta extra · toque para abrir e simular impostos</p>
              </div>
            </summary>

            <div className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <label className="block">
                <span className="mb-2 block text-xs font-semibold text-zinc-300">Regime tributário</span>
                <select
                  value={configuracoes.regime_tributario}
                  disabled={salvandoConfiguracao}
                  onChange={(event) => void salvarRegime(event.target.value as RegimeTributario)}
                  className={campoInput}
                >
                  <option value="mei">MEI — Serviços</option>
                  <option value="simples">Simples Nacional — Anexo III</option>
                  <option value="personalizado">Personalizado (%)</option>
                </select>
              </label>

              {configuracoes.regime_tributario === 'mei' ? (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                  <p className="text-xs font-semibold text-amber-200">DAS-MEI Serviços · valor fixo mensal</p>
                  <p className="mt-1 text-2xl font-bold text-white">{formatarMoeda(DAS_MEI_SERVICOS_2026)}</p>
                  <p className="mt-1 text-[11px] text-zinc-400">R$ 81,05 de INSS + R$ 5,00 de ISS.</p>
                </div>
              ) : (
                <div className="rounded-xl border border-white/[0.08] bg-obsidian/60 p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="min-w-32 flex-1">
                      <span className="mb-2 block text-xs font-semibold text-zinc-300">Alíquota (%)</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={rascunhoAliquota}
                        onChange={(event) => setRascunhoAliquota(event.target.value)}
                        className={campoInput}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={salvandoAliquota || !Number.isFinite(aliquotaRascunho) || aliquotaRascunho < 0 || aliquotaRascunho > 100}
                      onClick={() => void salvarAliquota()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" /> Salvar
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-zinc-400">
                    Provisão estimada para o mês: <strong className="text-white">{formatarMoeda(estimarImposto(configuracoes.regime_tributario, recebidoMes, aliquotaAtual))}</strong>
                    {configuracoes.regime_tributario === 'simples' && ' · reserve para o DAS do dia 20.'}
                  </p>
                </div>
              )}
            </div>

            <p className="mt-4 border-t border-white/[0.08] pt-4 text-[11px] leading-relaxed text-zinc-400">
              Estimativa gerencial para provisão de caixa. Confirme o enquadramento final com seu contador.
            </p>
          </details>
          )}
        </>
      )}

      {modalMeta && (
        <JanelaNoTopo><div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharModalMeta(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="meta-modal-titulo"
            onSubmit={(event) => { event.preventDefault(); void salvarMeta(); }}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-md sm:rounded-3xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Planejamento mensal</p>
                <h2 id="meta-modal-titulo" className="mt-1 font-bold text-white">Editar meta mensal</h2>
              </div>
              <button type="button" onClick={fecharModalMeta} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <label className="block text-xs font-semibold text-zinc-300">
                Valor da meta (R$)
                <input
                  required
                  autoFocus
                  type="number"
                  min="1"
                  step="0.01"
                  value={rascunhoMeta}
                  onChange={(event) => setRascunhoMeta(event.target.value)}
                  className={`${campoInput} mt-2`}
                />
              </label>
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-white/[0.08] bg-card px-5 py-4">
              <button type="button" onClick={fecharModalMeta} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="submit" disabled={salvandoMeta} className="min-h-11 flex-1 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60">
                {salvandoMeta ? 'Salvando...' : 'Salvar meta'}
              </button>
            </footer>
          </form>
        </div></JanelaNoTopo>
      )}

      {modalDistribuicao && (
        <JanelaNoTopo><div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharModalDistribuicao(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="distribuicao-modal-titulo"
            onSubmit={(event) => { event.preventDefault(); void salvarDistribuicao(); }}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-xl sm:rounded-3xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Divisão do caixa</p>
                <h2 id="distribuicao-modal-titulo" className="mt-1 font-bold text-white">Configurar distribuição</h2>
              </div>
              <button type="button" onClick={fecharModalDistribuicao} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              {([
                ['pct_equipamentos', 'Equipamentos & Manutenção'],
                ['pct_caixa_livre', 'Reserva da Produtora'],
                ['pct_pro_labore', 'Seu Pró-Labore'],
              ] as const).map(([campo, label]) => (
                <label key={campo} className="block text-xs font-semibold text-zinc-300">
                  {label}
                  <span className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-obsidian px-3">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={rascunhoDistribuicao[campo]}
                      onChange={(event) => setRascunhoDistribuicao((atual) => ({
                        ...atual,
                        [campo]: Number(event.target.value),
                      }))}
                      className="w-full bg-transparent text-base text-white outline-none sm:text-sm"
                    />
                    <span className="text-zinc-400">%</span>
                  </span>
                </label>
              ))}
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-100">
                Custos Fixos (MEI + Softwares): <strong>{pctFixosAtivo.toFixed(1)}% {configuracoes.pct_fixos_manual === null ? 'automático' : 'manual'}</strong>
                <span className="mt-1 block text-amber-100/70">A contribuição fixa é aplicada antes dos potes; o excedente após quitação vai para o destino de transbordo configurado.</span>
              </div>
              <div className={`rounded-xl border p-3 text-xs ${somaConfigurada > 100 || percentualInvalido ? 'border-rose-500/30 bg-rose-500/5 text-rose-200' : 'border-white/[0.12] bg-obsidian/70 text-zinc-300'}`}>
                Total configurado: <strong>{somaConfigurada.toFixed(1)}%</strong>
                {configuracoes.regime_tributario === 'mei' && <span className="ml-1 text-zinc-400">· DAS-MEI contabilizado nos custos fixos</span>}
                {somaConfigurada > 100 && <p className="mt-1">Reduza os valores para que a soma não ultrapasse 100%.</p>}
                {percentualInvalido && <p className="mt-1">Informe percentuais entre 0% e 100%.</p>}
              </div>
              <p className="text-xs leading-relaxed text-zinc-400">
                Após custos fixos e impostos, os potes dividem o saldo disponível proporcionalmente; o cálculo nunca aloca mais que 100% do valor líquido.
              </p>
              {somaConfigurada > 100 && percentualSemProLaboreRascunho <= 100 && (
                <button
                  type="button"
                  disabled={salvandoConfiguracao}
                  onClick={() => setRascunhoDistribuicao((atual) => ({
                    ...atual,
                    pct_pro_labore: Number((100 - percentualSemProLaboreRascunho).toFixed(1)),
                  }))}
                  className="min-h-10 rounded-xl border border-amber-400/30 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-500/10 disabled:opacity-50"
                >
                  Reequilibrar Pró-Labore automaticamente
                </button>
              )}
              <button
                type="button"
                onClick={restaurarPadroes}
                className="min-h-10 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 transition hover:bg-elevated"
              >
                Restaurar padrão Audiovisual
              </button>
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-white/[0.08] bg-card px-5 py-4 sm:px-6">
              <button type="button" onClick={fecharModalDistribuicao} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="submit" disabled={salvandoConfiguracao || somaConfigurada > 100 || percentualInvalido} className="min-h-11 flex-1 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50">
                {salvandoConfiguracao ? 'Salvando...' : 'Salvar percentuais'}
              </button>
            </footer>
          </form>
        </div></JanelaNoTopo>
      )}

      {modalCustoFixo && (
        <JanelaNoTopo><div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharModalCustoFixo(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="custo-fixo-modal-titulo"
            onSubmit={(event) => void salvarCustoFixo(event)}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-lg sm:rounded-3xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Custos recorrentes</p>
                <h2 id="custo-fixo-modal-titulo" className="mt-1 font-bold text-white">
                  {formCustoFixo.id ? 'Editar custo fixo' : 'Adicionar custo fixo'}
                </h2>
              </div>
              <button type="button" onClick={fecharModalCustoFixo} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              <label className="block text-xs font-semibold text-zinc-300">
                Nome
                <input
                  required
                  autoFocus
                  maxLength={80}
                  value={formCustoFixo.nome}
                  onChange={(event) => setFormCustoFixo((atual) => ({ ...atual, nome: event.target.value }))}
                  placeholder="Ex.: Adobe, DAS-MEI, internet"
                  className={`${campoInput} mt-2`}
                />
              </label>
              <label className="block text-xs font-semibold text-zinc-300">
                Categoria
                <select
                  value={formCustoFixo.categoria}
                  onChange={(event) => setFormCustoFixo((atual) => ({
                    ...atual,
                    categoria: event.target.value as CategoriaCustoFixo,
                  }))}
                  className={`${campoInput} mt-2`}
                >
                  {CATEGORIAS_CUSTO_FIXO.map((categoria) => <option key={categoria} value={categoria}>{categoria}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-zinc-300">
                Valor mensal (R$)
                <input
                  required
                  min="0"
                  step="0.01"
                  type="number"
                  value={formCustoFixo.valor}
                  onChange={(event) => setFormCustoFixo((atual) => ({ ...atual, valor: event.target.value }))}
                  className={`${campoInput} mt-2`}
                />
              </label>
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-white/[0.08] bg-card px-5 py-4">
              <button type="button" onClick={fecharModalCustoFixo} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button type="submit" disabled={salvandoCustoFixo} className="min-h-11 flex-1 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60">
                {salvandoCustoFixo ? 'Salvando...' : formCustoFixo.id ? 'Salvar alterações' : 'Adicionar custo'}
              </button>
            </footer>
          </form>
        </div></JanelaNoTopo>
      )}

      {modalLogistica && (
        <JanelaNoTopo><div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget) fecharModalLogistica(); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="logistica-modal-titulo"
            onSubmit={(event) => void salvarConfiguracaoLogistica(event)}
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-xl sm:rounded-3xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Parâmetros de deslocamento</p>
                <h2 id="logistica-modal-titulo" className="mt-1 font-bold text-white">Configurar R$/km e raio</h2>
              </div>
              <button type="button" onClick={fecharModalLogistica} aria-label="Fechar" className="rounded-xl p-2 text-zinc-400 hover:bg-elevated"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              {([
                ['custo_km_moto', 'Custo Real/km — Moto', 'O que sai do seu bolso (combustível + revisão/pneu).'],
                ['taxa_cliente_km_moto', 'Taxa Cliente/km — Moto', 'O que vai no orçamento (paga veículo + seu tempo no trânsito).'],
                ['custo_km_carro', 'Custo Real/km — Carro', 'O que sai do seu bolso (combustível + manutenção, pneu e depreciação).'],
                ['taxa_cliente_km_carro', 'Taxa Cliente/km — Carro', 'O que vai no orçamento (paga veículo + seu tempo no trânsito).'],
                ['raio_isento_km', 'Raio local isento (km - ida)', 'Até essa distância você não cobra taxa separada; acima dela, o sistema sugere a Taxa de Deslocamento.'],
              ] as const).map(([campo, titulo, dica]) => (
                <label key={campo} className="block text-xs font-semibold text-zinc-300">
                  {titulo}
                  <span className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-obsidian px-3">
                    <span className="text-zinc-400">{campo === 'raio_isento_km' ? 'km' : 'R$'}</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={configuracaoLogisticaRascunho[campo]}
                      onChange={(event) => setConfiguracaoLogisticaRascunho((atual) => ({
                        ...atual,
                        [campo]: Number(event.target.value),
                      }))}
                      className="w-full bg-transparent text-base text-white outline-none sm:text-sm"
                    />
                  </span>
                  <span className="mt-1 block font-normal leading-relaxed text-zinc-400">{dica}</span>
                </label>
              ))}
            </div>
            <footer className="flex shrink-0 gap-3 border-t border-white/[0.08] bg-card px-5 py-4">
              <button type="button" onClick={fecharModalLogistica} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
              <button
                type="submit"
                disabled={salvandoConfiguracao || Object.values(configuracaoLogisticaRascunho).some((valor) => !Number.isFinite(valor) || valor < 0)}
                className="min-h-11 flex-1 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {salvandoConfiguracao ? 'Salvando...' : 'Salvar configuração'}
              </button>
            </footer>
          </form>
        </div></JanelaNoTopo>
      )}
    </div>
  );
}

function LinhaExtrato({
  titulo,
  valor,
  destaque = false,
}: {
  titulo: string;
  valor: number;
  destaque?: boolean;
}) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-2 ${destaque ? 'border-t border-white/[0.08] pt-2 font-semibold text-zinc-100' : 'text-zinc-400'}`}>
      <span>{titulo}</span>
      <strong className={destaque ? 'text-emerald-200' : 'text-zinc-200'}>{formatarMoeda(valor)}</strong>
    </div>
  );
}
