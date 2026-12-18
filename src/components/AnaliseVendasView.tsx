'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  BarChart3,
  Check,
  CircleDollarSign,
  Clock3,
  FileSignature,
  Lightbulb,
  Loader2,
  MessageCircle,
  Plus,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { motion } from 'framer-motion';
import type { AgendamentoCRM } from '@/components/AgendaCalendar';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { useModalBehavior } from '@/components/useModalBehavior';
import { CONFIGURACOES_USUARIO_PADRAO, salvarConfiguracoesDinheiro } from '@/lib/crm-service';
import type {
  AtualizacaoOrcamentoLeadInput,
  AtualizacaoConversaWhatsappInput,
  ConfiguracoesFinanceiras,
  ConversaWhatsappCRM,
  NovoOrcamentoLeadInput,
  OrcamentoLeadCRM,
  TipoTrabalhoConfigurado,
} from '@/lib/crm-service';
import { chaveDataLocal, dataLocalHoje, parseLocalDate, type CodigoMoeda } from '@/lib/crm-format';
import { normalizarTelefone } from '@/lib/whatsapp-telefone';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { useConfirmar } from '@/components/ui/Confirmar';

type PeriodoVendas = 'mes_atual' | 'mes_anterior' | 'ano_atual';
type FaixaVendas = { inicio: string; fim: string };
type OrigemLead = string;
type TipoModal = 'novo_orcamento' | 'registrar_perda' | 'metas' | null;
type AgendamentoVendas = AgendamentoCRM & { contrato_id?: string | null; tipo_trabalho?: string };
type ConfiguracoesVendas = ConfiguracoesFinanceiras & {
  meta_mensal?: number;
  whatsapp_conectado?: boolean;
  whatsapp_webhook_token?: string;
  moeda?: 'BRL' | 'USD' | 'EUR';
  meta_contratos_mes?: number;
  meta_orcamentos_mes?: number;
  meta_taxa_conversao?: number;
  meta_ticket_medio?: number;
  categorias_despesa?: string[];
  origens_orcamento?: string[];
  tipos_trabalho?: TipoTrabalhoConfigurado[];
};
type MetasVendas = { orcamentos: number; contratos: number; ticket: number; conversao: number };
type RegistroFunil = {
  chave: string;
  status: 'aberto' | 'fechado' | 'perdido';
  origem: OrigemLead;
  valor: number;
  dataFechamento: string;
  cliente: string;
  tipo: string;
  pacote: string;
  lead?: OrcamentoLeadCRM;
  contrato?: ContratoCRM;
  temLead: boolean;
  temContrato: boolean;
};
type FatiaOrigem = { origem: OrigemLead; total: number; leads: number; contratos: number; fechados: number; receita: number; cor: string };
type ItemRanking = { nome: string; quantidade: number; receita: number };
type BarraReceita = { mes: string; vendido: number; recebido: number };
type StatusConversaLocal = 'aberto' | 'fechado' | 'perdido';
type ConversaLocal = {
  id: string;
  trecho: string;
  status: StatusConversaLocal;
  origem: OrigemLead;
  motivoPerda: string | null;
  valor: number;
  minutosPrimeiraResposta: number | null;
  diasParaFechar: number | null;
  mensagens: number | null;
  createdAt: string;
};
type AtendimentoRaioX = {
  status: StatusConversaLocal;
  origem: OrigemLead;
  valor: number;
  dataInicio: string;
  dataFechamento: string;
  primeiroRetornoMinutos: number | null;
  diasParaFechar: number | null;
  mensagens: number | null;
  contratoCRM: boolean;
  pacote: string;
  trecho?: string;
};
type MensagemRaioX = { autor: 'cliente' | 'voce'; texto: string; timestamp: string };
type ConversaWhatsappRaioX = {
  ids: string[];
  telefone: string;
  nome: string;
  leadId: string | null;
  origem: OrigemLead;
  status: StatusConversaLocal | 'follow_up';
  valor: number;
  inicio: string;
  dataFechamento: string;
  ultimaAtividade: string;
  statusAtualizadoEm: string;
  tempoPrimeiraResposta: number | null;
  totalMensagens: number;
  mensagens: MensagemRaioX[];
  trecho: string;
  tipo: string;
  contrato: ContratoCRM | null;
  motivoPerda: string | null;
  etapaPerda: string | null;
};

const subscribeNoop = () => () => {};
const getServerToday = () => '';
const FORMATADOR_NUMERO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const ORIGENS: OrigemLead[] = ['WhatsApp', 'Instagram', 'Google', 'Indicação', 'Outro'];
const CORES_ORIGENS: Record<string, string> = {
  WhatsApp: '#2C6A43',
  Instagram: '#6B6B3A',
  Google: '#5E6E64',
  'Indicação': '#B8A27A',
  Outro: '#7F7A6F',
};
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MOTIVOS_PERDA = [
  'Preço',
  'Data indisponível',
  'Parou de responder',
  'Adiou o evento',
  'Outro',
] as const;
const ETAPAS_PERDA = [
  ['contato', 'Primeiro contato'],
  ['orcamento_enviado', 'Orçamento enviado'],
  ['negociacao', 'Negociação'],
  ['follow_up', 'Follow-up'],
  ['fechamento', 'Fechamento'],
] as const;
const CONVERSAS_RAIO_X_STORAGE_KEY = 'crm_raio_x_conversas';

const moeda = (valor: number, codigo: CodigoMoeda = 'BRL') => new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: codigo,
}).format(Number.isFinite(valor) ? valor : 0);

function formatarCompacto(valor: number) {
  const numero = Number.isFinite(valor) ? valor : 0;
  const abs = Math.abs(numero);
  if (abs < 1000) return FORMATADOR_NUMERO.format(numero);
  const divisor = abs >= 1_000_000 ? 1_000_000 : 1000;
  const unidade = abs >= 1_000_000 ? 'mi' : 'k';
  return `${(numero / divisor).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unidade}`;
}

function normalizar(valor: string | null | undefined) {
  return (valor || '').toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function dataMes(ano: number, mes: number, dia = 1) {
  const data = new Date(ano, mes, dia, 12);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

function faixaMes(ano: number, mes: number): FaixaVendas {
  const inicio = new Date(ano, mes, 1, 12);
  const fim = new Date(ano, mes + 1, 0, 12);
  return {
    inicio: dataMes(inicio.getFullYear(), inicio.getMonth()),
    fim: dataMes(fim.getFullYear(), fim.getMonth(), fim.getDate()),
  };
}

function faixaDoPeriodo(periodo: PeriodoVendas, hoje: string): FaixaVendas {
  const [ano, mes] = hoje.split('-').map(Number);
  if (periodo === 'ano_atual') return { inicio: `${ano}-01-01`, fim: `${ano}-12-31` };
  return faixaMes(ano, mes - 1 - (periodo === 'mes_anterior' ? 1 : 0));
}

function faixaAnterior(periodo: PeriodoVendas, hoje: string): FaixaVendas {
  const [ano, mes] = hoje.split('-').map(Number);
  if (periodo === 'ano_atual') return { inicio: `${ano - 1}-01-01`, fim: `${ano - 1}-12-31` };
  return faixaMes(ano, mes - 1 - (periodo === 'mes_anterior' ? 2 : 1));
}

function naFaixa(data: string | null | undefined, faixa: FaixaVendas) {
  const chave = chaveDataLocal(data);
  return Boolean(chave && chave >= faixa.inicio && chave <= faixa.fim);
}

function chaveIdentidade(telefone: string | null | undefined, nome: string, tipo: string, fallback: string) {
  const numero = (telefone || '').replace(/\D/g, '');
  const identidade = numero || normalizar(nome);
  return identidade ? `${identidade}|${normalizar(tipo)}` : fallback;
}

function origemCanonica(origem?: string | null): OrigemLead {
  const valor = normalizar(origem);
  if (valor.includes('whats')) return 'WhatsApp';
  if (valor.includes('insta')) return 'Instagram';
  if (valor.includes('google')) return 'Google';
  if (valor.includes('indic') || valor.includes('refer')) return 'Indicação';
  return origem?.trim() || 'Outro';
}

function statusLead(status: string) {
  const valor = normalizar(status);
  if (valor.includes('perdid') || valor.includes('cancel')) return 'perdido' as const;
  if (valor.includes('fech') || valor.includes('ganh') || valor.includes('convert') || valor === 'assinado') return 'fechado' as const;
  return 'aberto' as const;
}

function dataFechamentoLead(lead: OrcamentoLeadCRM) {
  return lead.updated_at || lead.created_at || '';
}

function dataFechamentoContrato(contrato: ContratoCRM) {
  return contrato.assinado_em || contrato.created_at || '';
}

function criarFunil(
  leads: OrcamentoLeadCRM[],
  contratos: ContratoCRM[],
  faixa: FaixaVendas,
): RegistroFunil[] {
  const itens = new Map<string, RegistroFunil>();
  const leadsDaFaixa = leads.filter((lead) => naFaixa(lead.created_at, faixa));
  const contratosDaFaixa = contratos.filter((contrato) =>
    naFaixa(contrato.created_at, faixa) ||
    (normalizar(contrato.status) === 'assinado' && naFaixa(dataFechamentoContrato(contrato), faixa))
  );

  // Contrato criado a partir de um orçamento cai na mesma linha do orçamento (não conta duas vezes).
  const chavePorLead = new Map<string, string>();
  for (const lead of leadsDaFaixa) {
    const chave = chaveIdentidade(lead.cliente_telefone, lead.cliente_nome, lead.tipo_trabalho, `lead:${lead.id}`);
    chavePorLead.set(lead.id, chave);
    const status = statusLead(lead.status);
    itens.set(chave, {
      chave,
      status,
      origem: origemCanonica(lead.origem),
      valor: Number(lead.valor_estimado) || 0,
      dataFechamento: status === 'fechado' ? dataFechamentoLead(lead) : '',
      cliente: lead.cliente_nome,
      tipo: lead.tipo_trabalho,
      pacote: lead.pacote_interesse || '',
      lead,
      temLead: true,
      temContrato: false,
    });
  }

  for (const contrato of contratosDaFaixa) {
    const telefone = contrato.clientes?.whatsapp;
    const nome = contrato.clientes?.nome || contrato.titulo_projeto;
    const chave = (contrato.orcamento_id && chavePorLead.get(contrato.orcamento_id))
      || chaveIdentidade(telefone, nome, contrato.tipo_trabalho, `contrato:${contrato.id}`);
    const statusContrato = normalizar(contrato.status);
    const existente = itens.get(chave);
    // Contrato registrado já é venda, mesmo que o cliente ainda não tenha assinado.
    const fechado = statusContrato === 'assinado' || statusContrato === 'aguardando_assinatura';
    const cancelado = statusContrato.includes('cancel');
    const status = fechado ? 'fechado' : cancelado ? 'perdido' : existente?.status || 'aberto';
    itens.set(chave, {
      chave,
      status,
      origem: existente?.origem || origemCanonica(contrato.clientes?.origem),
      valor: fechado ? Number(contrato.valor_total) || 0 : existente?.valor || Number(contrato.valor_total) || 0,
      dataFechamento: fechado ? dataFechamentoContrato(contrato) : existente?.dataFechamento || '',
      cliente: existente?.cliente || nome,
      tipo: contrato.tipo_trabalho || existente?.tipo || '',
      pacote: existente?.pacote || '',
      lead: existente?.lead,
      contrato,
      temLead: Boolean(existente?.temLead),
      temContrato: true,
    });
  }
  return [...itens.values()];
}

function somarReceitaFechada(registros: RegistroFunil[]) {
  return registros.reduce((total, item) => item.status === 'fechado' ? total + item.valor : total, 0);
}

function motivoCanonico(motivo?: string | null): string {
  const valor = normalizar(motivo);
  if (valor.includes('preco') || valor.includes('valor') || valor.includes('caro')) return 'Preço';
  if (valor.includes('data') || valor.includes('dispon')) return 'Data indisponível';
  if (valor.includes('responde') || valor.includes('sumiu')) return 'Parou de responder';
  if (valor.includes('adiou') || valor.includes('adiamento')) return 'Adiou o evento';
  return 'Outro';
}

function totalLancamentoRecebido(
  lancamentos: LancamentoFinanceiroCRM[],
  faixa: FaixaVendas,
) {
  return lancamentos.reduce((total, item) => {
    if (item.tipo !== 'receita' || item.status !== 'pago') return total;
    return naFaixa(item.data_pagamento || item.data_vencimento, faixa)
      ? total + (Number(item.valor) || 0)
      : total;
  }, 0);
}

function percentual(atual: number, anterior: number) {
  if (anterior === 0) return atual === 0 ? '0%' : 'Novo';
  const valor = (atual - anterior) / Math.abs(anterior) * 100;
  return `${valor > 0 ? '+' : ''}${valor.toFixed(1).replace('.', ',')}%`;
}

function tendenciaMes(
  leads: OrcamentoLeadCRM[],
  contratos: ContratoCRM[],
  ano: number,
  mes: number,
) {
  const faixa = faixaMes(ano, mes);
  const funil = criarFunil(leads, contratos, faixa);
  const fechados = funil.filter((item) => item.status === 'fechado' && naFaixa(item.dataFechamento, faixa));
  return {
    orcamentos: funil.length,
    fechados: fechados.length,
    conversao: funil.length ? fechados.length / funil.length * 100 : 0,
    vendido: somarReceitaFechada(fechados),
  };
}

function faixaUltimos90Dias(hoje: string): FaixaVendas {
  const fim = parseLocalDate(hoje);
  if (!fim) return { inicio: '', fim: '' };
  const inicio = new Date(fim);
  inicio.setDate(inicio.getDate() - 89);
  return {
    inicio: dataMes(inicio.getFullYear(), inicio.getMonth(), inicio.getDate()),
    fim: hoje,
  };
}

function diasEntre(inicio?: string | null, fim?: string | null): number | null {
  if (!inicio || !fim) return null;
  const parseTimestamp = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? parseLocalDate(value)?.getTime() ?? Number.NaN
    : new Date(value).getTime();
  const inicioMs = parseTimestamp(inicio);
  const fimMs = parseTimestamp(fim);
  if (!Number.isFinite(inicioMs) || !Number.isFinite(fimMs) || fimMs < inicioMs) return null;
  return (fimMs - inicioMs) / 86_400_000;
}

function mediaValores(valores: Array<number | null | undefined>): number | null {
  const validos = valores.filter((valor): valor is number =>
    typeof valor === 'number' && Number.isFinite(valor) && valor >= 0
  );
  return validos.length ? validos.reduce((total, valor) => total + valor, 0) / validos.length : null;
}

function limparTrecho(texto: string) {
  return texto.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[e-mail]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[telefone]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function tempoRelativo(data: string, agora: number) {
  const timestamp = Date.parse(data);
  if (!Number.isFinite(timestamp)) return 'sem atividade registrada';
  const minutos = Math.max(0, Math.floor((agora - timestamp) / 60_000));
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  return `há ${Math.floor(horas / 24)} d`;
}

function formatarMinutos(valor: number | null) {
  if (valor === null || !Number.isFinite(valor)) return '—';
  if (valor < 60) return `${Math.round(valor)} min`;
  const horas = Math.floor(valor / 60);
  const minutos = Math.round(valor % 60);
  return minutos ? `${horas}h ${minutos}min` : `${horas}h`;
}

function formatarDias(valor: number | null) {
  return valor === null || !Number.isFinite(valor)
    ? '—'
    : `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
}

function validarConversaLocal(value: unknown): value is ConversaLocal {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ConversaLocal>;
  const numeroValido = (numero: number | null | undefined) =>
    numero === null || (typeof numero === 'number' && Number.isFinite(numero) && numero >= 0);
  return typeof item.id === 'string' &&
    typeof item.trecho === 'string' &&
    (item.status === 'aberto' || item.status === 'fechado' || item.status === 'perdido') &&
    typeof item.origem === 'string' && item.origem.trim().length > 0 &&
    (item.motivoPerda === null || MOTIVOS_PERDA.includes(item.motivoPerda as (typeof MOTIVOS_PERDA)[number])) &&
    typeof item.createdAt === 'string' &&
    Number.isFinite(new Date(item.createdAt).getTime()) &&
    numeroValido(item.valor) &&
    numeroValido(item.minutosPrimeiraResposta) &&
    numeroValido(item.diasParaFechar) &&
    numeroValido(item.mensagens);
}

function etapaPerdaTexto(etapa?: string | null) {
  const normalizada = normalizar(etapa);
  return ETAPAS_PERDA.find(([valor]) => normalizar(valor) === normalizada)?.[1] || 'Etapa não informada';
}

export default function AnaliseVendasView({
  orcamentosLeads,
  conversasWhatsapp,
  contratos,
  agendamentos,
  lancamentos,
  configuracoes,
  onCriarOrcamentoLead,
  onAtualizarOrcamentoLead,
  onExcluirOrcamentoLead,
  onAtualizarConversasWhatsapp,
  onNaoCliente,
  onRecarregar,
}: {
  orcamentosLeads: OrcamentoLeadCRM[];
  conversasWhatsapp: ConversaWhatsappCRM[];
  contratos: ContratoCRM[];
  agendamentos: AgendamentoVendas[];
  lancamentos: LancamentoFinanceiroCRM[];
  configuracoes: ConfiguracoesVendas;
  onCriarOrcamentoLead: (input: NovoOrcamentoLeadInput) => Promise<OrcamentoLeadCRM | null>;
  onAtualizarOrcamentoLead: (id: string, input: AtualizacaoOrcamentoLeadInput) => Promise<OrcamentoLeadCRM | null>;
  onExcluirOrcamentoLead: (id: string) => Promise<boolean>;
  onAtualizarConversasWhatsapp: (
    ids: string[],
    atualizacao: AtualizacaoConversaWhatsappInput,
  ) => Promise<void>;
  onNaoCliente?: (telefone: string, nome: string) => Promise<void>;
  onRecarregar: () => Promise<void>;
}) {
  const confirmar = useConfirmar();
  const hojeSnapshot = useSyncExternalStore(subscribeNoop, dataLocalHoje, getServerToday);
  const hoje = hojeSnapshot || dataLocalHoje();
  const moedaAtiva = configuracoes.moeda || 'BRL';
  const simboloMoeda = moedaAtiva === 'USD' ? 'US$' : moedaAtiva === 'EUR' ? '€' : 'R$';
  const [periodo, setPeriodo] = useState<PeriodoVendas>('mes_atual');
  const [modal, setModal] = useState<TipoModal>(null);
  const [leadEdicao, setLeadEdicao] = useState<OrcamentoLeadCRM | null>(null);
  const [leadEmAcao, setLeadEmAcao] = useState<string | null>(null);
  const [salvandoFormulario, setSalvandoFormulario] = useState(false);
  const [salvandoMetas, setSalvandoMetas] = useState(false);
  const [origemAtiva, setOrigemAtiva] = useState<OrigemLead | null>(null);
  const [mesAtivo, setMesAtivo] = useState<number | null>(null);
  const [leadDraft, setLeadDraft] = useState({
    cliente_nome: '',
    cliente_telefone: '',
    tipo_trabalho: '',
    pacote_interesse: '',
    origem: 'WhatsApp' as OrigemLead,
    valor_estimado: '',
  });
  const [motivoDraft, setMotivoDraft] = useState<string>('Preço');
  const [etapaPerdaDraft, setEtapaPerdaDraft] = useState<string>('negociacao');
  const [metas, setMetas] = useState<MetasVendas>(() => ({
    orcamentos: configuracoes.meta_orcamentos_mes ?? 20,
    contratos: configuracoes.meta_contratos_mes ?? 5,
    ticket: configuracoes.meta_ticket_medio ?? Math.max(100, Number(configuracoes.meta_mensal || 10000) / 5),
    conversao: configuracoes.meta_taxa_conversao ?? 30,
  }));
  const [metasDraft, setMetasDraft] = useState<MetasVendas>(metas);
  const [erroMetas, setErroMetas] = useState('');
  const fecharModal = useCallback(() => {
    setModal(null);
    setLeadEdicao(null);
  }, []);
  useModalBehavior(Boolean(modal), fecharModal);
  const origensDisponiveis = useMemo(
    () => {
      const origens = configuracoes.origens_orcamento?.filter((origem) => origem.trim()) || [];
      return [...new Set(origens.length ? origens : ORIGENS)];
    },
    [configuracoes.origens_orcamento],
  );
  const tiposTrabalhoDisponiveis = useMemo(
    () => {
      const tipos = configuracoes.tipos_trabalho?.map((tipo) => tipo.nome).filter(Boolean) || [];
      return tipos.length ? tipos : ['Casamento', 'Ensaio', 'Evento', 'Aniversário', 'Corporativo', 'Formatura', 'Outro'];
    },
    [configuracoes.tipos_trabalho],
  );

  const faixas = useMemo(() => ({
    atual: faixaDoPeriodo(periodo, hoje),
    anterior: faixaAnterior(periodo, hoje),
  }), [hoje, periodo]);
  const [anoAtual, mesAtualNumero] = hoje.split('-').map(Number);
  const ano = anoAtual || new Date().getFullYear();
  const mesAtual = (mesAtualNumero || 1) - 1;
  const registros = useMemo(
    () => criarFunil(orcamentosLeads, contratos, faixas.atual),
    [contratos, faixas.atual, orcamentosLeads],
  );
  const registrosAnteriores = useMemo(
    () => criarFunil(orcamentosLeads, contratos, faixas.anterior),
    [contratos, faixas.anterior, orcamentosLeads],
  );
  const fechados = registros.filter((item) =>
    item.status === 'fechado' && naFaixa(item.dataFechamento, faixas.atual)
  );
  const fechadosAnteriores = registrosAnteriores.filter((item) =>
    item.status === 'fechado' && naFaixa(item.dataFechamento, faixas.anterior)
  );
  const totalVendido = somarReceitaFechada(fechados);
  const totalVendidoAnterior = somarReceitaFechada(fechadosAnteriores);
  const taxaConversao = registros.length ? fechados.length / registros.length * 100 : 0;
  const ticketMedio = fechados.length ? totalVendido / fechados.length : 0;
  const leadsAbertos = orcamentosLeads
    .filter((lead) => statusLead(lead.status) === 'aberto')
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  const variacaoVendas = percentual(totalVendido, totalVendidoAnterior);
  const progressoLeads = Math.min(100, registros.length / Math.max(1, metas.orcamentos) * 100);
  const progressoContratos = Math.min(100, fechados.length / Math.max(1, metas.contratos) * 100);

  const historico = Array.from({ length: 12 }, (_, mes) =>
    tendenciaMes(orcamentosLeads, contratos, ano, mes)
  );
  const barrasReceita: BarraReceita[] = historico.map((mes, indice) => ({
    mes: MESES[indice],
    vendido: mes.vendido,
    recebido: totalLancamentoRecebido(lancamentos, faixaMes(ano, indice)),
  }));
  const maiorReceita = Math.max(...barrasReceita.map((item) => item.vendido), 0);
  const receitaAnual = barrasReceita.reduce((total, item) => total + item.vendido, 0);
  const rendaRecebidaPeriodo = totalLancamentoRecebido(lancamentos, faixas.atual);
  const ticketComparacao = metas.ticket > 0 ? ticketMedio / metas.ticket * 100 : 0;

  const origemPerformance = useMemo(() => {
    const origensNoPeriodo = [...new Set([...origensDisponiveis, ...registros.map((item) => item.origem)])];
    const mapa = new Map<OrigemLead, FatiaOrigem>(origensNoPeriodo.map((origem) => [origem, {
      origem,
      total: 0,
      leads: 0,
      contratos: 0,
      fechados: 0,
      receita: 0,
      cor: CORES_ORIGENS[origem] || '#7F7A6F',
    }]));
    for (const item of registros) {
      const linha = mapa.get(item.origem);
      if (!linha) continue;
      linha.total += 1;
      linha.leads += Number(item.temLead);
      linha.contratos += Number(item.temContrato);
      if (item.status === 'fechado' && naFaixa(item.dataFechamento, faixas.atual)) {
        linha.fechados += 1;
        linha.receita += item.valor;
      }
    }
    return origensNoPeriodo.map((origem) => mapa.get(origem)!);
  }, [faixas.atual, origensDisponiveis, registros]);

  const motivosPerda = useMemo(() => {
    const perdas = orcamentosLeads.filter((lead) =>
      statusLead(lead.status) === 'perdido' && naFaixa(dataFechamentoLead(lead), faixas.atual)
    );
    const counts = new Map<string, number>(MOTIVOS_PERDA.map((motivo) => [motivo, 0]));
    for (const lead of perdas) {
      const motivo = motivoCanonico(lead.motivo_perda);
      counts.set(motivo, (counts.get(motivo) || 0) + 1);
    }
    const maior = Math.max(...counts.values(), 0);
    return MOTIVOS_PERDA.map((motivo) => ({
      motivo,
      total: counts.get(motivo) || 0,
      percentual: perdas.length ? (counts.get(motivo) || 0) / perdas.length * 100 : 0,
      largura: maior ? (counts.get(motivo) || 0) / maior * 100 : 0,
    }));
  }, [faixas.atual, orcamentosLeads]);
  const totalPerdas = motivosPerda.reduce((total, item) => total + item.total, 0);

  const rankingPacotes = (() => {
    const mapa = new Map<string, ItemRanking>();
    for (const item of fechados) {
      const nome = item.pacote || item.contrato?.tipo_trabalho || 'Sem pacote informado';
      const atual = mapa.get(nome) || { nome, quantidade: 0, receita: 0 };
      mapa.set(nome, { nome, quantidade: atual.quantidade + 1, receita: atual.receita + item.valor });
    }
    return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade || b.receita - a.receita).slice(0, 5);
  })();

  const rankingTipos = (() => {
    const mapa = new Map<string, ItemRanking>();
    const eventos = agendamentos.filter((evento) =>
      naFaixa(evento.data_inicio, faixas.atual) && !normalizar(evento.status).includes('cancel')
    );
    const contratosRepresentados = new Set<string>();
    const contratosPorId = new Map(contratos.map((contrato) => [contrato.id, contrato]));
    for (const evento of eventos) {
      if (evento.contrato_id && contratosRepresentados.has(evento.contrato_id)) continue;
      if (evento.contrato_id) contratosRepresentados.add(evento.contrato_id);
      const contrato = evento.contrato_id ? contratosPorId.get(evento.contrato_id) : undefined;
      const nome = evento.tipo_trabalho || contrato?.tipo_trabalho || 'Outros';
      const atual = mapa.get(nome) || { nome, quantidade: 0, receita: 0 };
      mapa.set(nome, {
        nome,
        quantidade: atual.quantidade + 1,
        receita: atual.receita + (Number(contrato?.valor_total) || 0),
      });
    }
    for (const item of fechados) {
      if (item.contrato && contratosRepresentados.has(item.contrato.id)) continue;
      const nome = item.tipo || 'Outros';
      const atual = mapa.get(nome) || { nome, quantidade: 0, receita: 0 };
      mapa.set(nome, { nome, quantidade: atual.quantidade + 1, receita: atual.receita + item.valor });
    }
    return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade || b.receita - a.receita).slice(0, 5);
  })();

  const maxRankingPacotes = Math.max(...rankingPacotes.map((item) => item.quantidade), 0);
  const maxRankingTipos = Math.max(...rankingTipos.map((item) => item.quantidade), 0);
  const origemSelecionada = origemAtiva ? origemPerformance.find((item) => item.origem === origemAtiva) : undefined;

  const abrirNovaLead = () => {
    setLeadDraft({
      cliente_nome: '',
      cliente_telefone: '',
      tipo_trabalho: '',
      pacote_interesse: '',
      origem: 'WhatsApp',
      valor_estimado: '',
    });
    setModal('novo_orcamento');
  };

  const enviarLead = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const valor = Number(leadDraft.valor_estimado || 0);
    if (!Number.isFinite(valor) || valor < 0) return;
    setSalvandoFormulario(true);
    try {
      const novo = await onCriarOrcamentoLead({
        cliente_nome: leadDraft.cliente_nome.trim(),
        cliente_telefone: leadDraft.cliente_telefone.trim(),
        tipo_trabalho: leadDraft.tipo_trabalho.trim(),
        pacote_interesse: leadDraft.pacote_interesse.trim(),
        origem: leadDraft.origem,
        valor_estimado: valor,
        status: 'aberto',
      });
      if (novo) fecharModal();
    } finally {
      setSalvandoFormulario(false);
    }
  };

  const marcarFechado = async (lead: OrcamentoLeadCRM) => {
    setLeadEmAcao(lead.id);
    try {
      await onAtualizarOrcamentoLead(lead.id, { status: 'fechado' });
    } finally {
      setLeadEmAcao(null);
    }
  };

  const abrirRegistroPerda = (lead: OrcamentoLeadCRM) => {
    setLeadEdicao(lead);
    setMotivoDraft('Preço');
    setEtapaPerdaDraft('negociacao');
    setModal('registrar_perda');
  };

  const registrarPerda = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!leadEdicao) return;
    setSalvandoFormulario(true);
    try {
      const atualizado = await onAtualizarOrcamentoLead(leadEdicao.id, {
        status: 'perdido',
        motivo_perda: motivoDraft,
        etapa_perda: etapaPerdaDraft,
      });
      if (atualizado) fecharModal();
    } finally {
      setSalvandoFormulario(false);
    }
  };

  const removerLead = async (lead: OrcamentoLeadCRM) => {
    if (!(await confirmar({ titulo: `Excluir o orçamento de ${lead.cliente_nome}?`, texto: 'Ele vai para a Lixeira. Dá para recuperar por 30 dias em Configurações › Lixeira.', botao: 'Excluir' }))) return;
    setLeadEmAcao(lead.id);
    try {
      await onExcluirOrcamentoLead(lead.id);
    } finally {
      setLeadEmAcao(null);
    }
  };

  const salvarMetas = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const novasMetas = {
      orcamentos: Number(metasDraft.orcamentos),
      contratos: Number(metasDraft.contratos),
      ticket: Number(metasDraft.ticket),
      conversao: Number(metasDraft.conversao),
    };
    if (Object.values(novasMetas).some((valor) => !Number.isFinite(valor) || valor <= 0)) {
      setErroMetas('Informe valores maiores que zero para todas as metas.');
      return;
    }
    setSalvandoMetas(true);
    try {
      await salvarConfiguracoesDinheiro({
        moeda: configuracoes.moeda || 'BRL',
        meta_contratos_mes: novasMetas.contratos,
        meta_orcamentos_mes: novasMetas.orcamentos,
        meta_taxa_conversao: novasMetas.conversao,
        meta_ticket_medio: novasMetas.ticket,
        categorias_despesa: configuracoes.categorias_despesa?.length
          ? configuracoes.categorias_despesa
          : [...CONFIGURACOES_USUARIO_PADRAO.categorias_despesa],
      });
      setMetas(novasMetas);
      setErroMetas('');
      await onRecarregar();
      fecharModal();
    } catch (error) {
      setErroMetas(error instanceof Error ? error.message : 'Não foi possível salvar as metas.');
    } finally {
      setSalvandoMetas(false);
    }
  };

  const abrirMetas = () => {
    setMetasDraft(metas);
    setErroMetas('');
    setModal('metas');
  };

  const periodoVariacao = periodo === 'ano_atual' ? 'vs ano anterior' : 'vs período anterior';
  const taxaCor = taxaConversao >= metas.conversao ? 'text-sucesso' : 'text-texto/85';
  const recebidoPeriodo = rendaRecebidaPeriodo;

  return (
    <div className="space-y-5 text-texto sm:space-y-6">
      <section className="obs-hero rounded-3xl p-4 pb-7 sm:p-6 sm:pb-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.02em] text-sucesso">
              <BarChart3 className="h-4 w-4" /> Inteligência comercial
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-texto sm:text-3xl">Análise de vendas</h1>
            <p className="mt-2 text-sm text-texto">Funil, origem dos clientes, ticket médio e motivos de perda</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <div role="group" aria-label="Período da análise de vendas" className="inline-flex min-h-11 rounded-xl border border-linha bg-superficie-suave p-1">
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
                  className={`rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${periodo === id ? 'obs-card text-texto ' : 'text-texto/85 hover:bg-superficie-suave hover:text-texto'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={abrirMetas} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha bg-superficie px-3 text-sm font-semibold text-texto hover:bg-superficie-suave">
              <Target className="h-4 w-4" /> Metas
            </button>
            <button type="button" onClick={abrirNovaLead} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria transition hover:bg-primaria/90">
              <Plus className="h-4 w-4" /> Novo Orçamento
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          <ProgressoCard
            titulo="ORÇAMENTOS ENVIADOS"
            valor={registros.length}
            meta={metas.orcamentos}
            tendencia={historico.map((item) => item.orcamentos)}
            cor="var(--sucesso)"
            icone={MessageCircle}
            detalhe={`${Math.round(progressoLeads)}% da meta mensal`}
          />
          <ProgressoCard
            titulo="CONTRATOS FECHADOS"
            valor={fechados.length}
            meta={metas.contratos}
            tendencia={historico.map((item) => item.fechados)}
            cor="var(--primaria)"
            icone={FileSignature}
            detalhe={`${Math.round(progressoContratos)}% da meta mensal`}
          />
          <ProgressoCard
            titulo="TAXA DE CONVERSÃO"
            valor={taxaConversao}
            meta={metas.conversao}
            tendencia={historico.map((item) => item.conversao)}
            cor="var(--texto-destaque)"
            icone={TrendingUp}
            detalhe={`Meta ${metas.conversao}% · ${registros.length} oportunidades`}
            percentual
            extraClass={taxaCor}
          />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <ResumoComercial
          titulo="Total vendido no período"
          valor={moeda(totalVendido, moedaAtiva)}
          detalhe={`${variacaoVendas} ${periodoVariacao}`}
          icon={CircleDollarSign}
          positivo={!variacaoVendas.startsWith('-')}
        />
        <ResumoComercial
          titulo="Ticket médio"
          valor={moeda(ticketMedio, moedaAtiva)}
          detalhe={`${ticketComparacao.toFixed(0)}% da meta de ${moeda(metas.ticket, moedaAtiva)}`}
          icon={Target}
          positivo={ticketMedio >= metas.ticket}
        />
        <ResumoComercial
          titulo="Em negociação / Follow-up"
          valor={FORMATADOR_NUMERO.format(leadsAbertos.length)}
          detalhe="orçamentos aguardando resposta ou fechamento"
          icon={Clock3}
          positivo={undefined}
        >
          <button type="button" onClick={abrirMetas} className="mt-2 text-xs font-semibold text-sucesso hover:underline">Ajustar metas de vendas</button>
        </ResumoComercial>
      </section>

      <RaioXAtendimento
        leads={orcamentosLeads}
        contratos={contratos}
        conversasWhatsapp={conversasWhatsapp}
        origensDisponiveis={origensDisponiveis}
        hoje={hoje}
        codigoMoeda={moedaAtiva}
        webhookToken={configuracoes.whatsapp_webhook_token || ''}
        whatsappConectado={configuracoes.whatsapp_conectado === true}
        onAtualizarConversasWhatsapp={onAtualizarConversasWhatsapp}
        onNaoCliente={onNaoCliente}
        onRecarregar={onRecarregar}
      />

      <section className="rounded-2xl border border-linha obs-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-texto">Receita mês a mês</h2>
            <p className="mt-1 text-xs text-texto-suave">Vendas fechadas em {ano} · recebido em caixa usa os lançamentos pagos.</p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-semibold text-texto-suave">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-primaria" /> Vendas fechadas</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-destaque" /> Recebido em caixa: {moeda(recebidoPeriodo, moedaAtiva)}</span>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <svg viewBox="0 0 780 250" className="h-auto min-w-[640px] w-full sm:min-w-0" role="img" aria-label={`Vendas mês a mês em ${ano}`}>
            {[0, 1, 2, 3].map((nivel) => {
              const y = 192 - nivel * 50;
              const valor = maiorReceita * nivel / 3;
              return (
                <g key={nivel}>
                  <line x1="38" x2="770" y1={y} y2={y} stroke="var(--linha)" strokeDasharray="4 5" />
                  <text x="32" y={y + 3} textAnchor="end" fill="var(--texto-suave)" fontSize="9">
                    {valor >= 1000 ? `${(valor / 1000).toFixed(1).replace('.', ',')}k` : Math.round(valor)}
                  </text>
                </g>
              );
            })}
            <line x1="38" x2="770" y1="192" y2="192" stroke="var(--linha-forte)" />
            {barrasReceita.map((item, indice) => {
              const x = 56 + indice * 60;
              const alturaVendido = maiorReceita > 0 ? item.vendido / maiorReceita * 145 : 0;
              const alturaRecebido = maiorReceita > 0 ? item.recebido / maiorReceita * 145 : 0;
              const ehMesAtual = indice === mesAtual;
              return (
                <g key={item.mes}>
                  <motion.rect
                    x={x}
                    y={192 - alturaVendido}
                    width="28"
                    height={alturaVendido}
                    rx="6"
                    fill="var(--sucesso)"
                    fillOpacity={ehMesAtual ? 1 : 0.35}
                    style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.6, delay: indice * 0.025, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <title>{`${item.mes}: vendas fechadas ${moeda(item.vendido, moedaAtiva)}`}</title>
                  </motion.rect>
                  {item.recebido > 0 && (
                    <motion.rect
                      x={x + 8}
                      y={192 - alturaRecebido}
                      width="12"
                      height={Math.max(3, alturaRecebido)}
                      rx="4"
                      fill="var(--destaque)"
                      style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.6, delay: 0.2 + indice * 0.025, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <title>{`${item.mes}: recebido em caixa ${moeda(item.recebido, moedaAtiva)}`}</title>
                    </motion.rect>
                  )}
                  <text x={x + 14} y="211" textAnchor="middle" fill={ehMesAtual ? 'var(--texto)' : 'var(--texto-suave)'} fontSize="9" fontWeight={ehMesAtual ? '700' : '500'}>
                    {item.mes}
                  </text>
                  {item.vendido > 0 && alturaVendido > 18 && (
                    <text x={x + 14} y={Math.max(37, 192 - Math.max(alturaVendido, alturaRecebido) - 6)} textAnchor="middle" fill="var(--texto-suave)" fontSize="7" fontWeight="600">
                      {formatarCompacto(item.vendido)}
                    </text>
                  )}
                  <rect
                    x={x - 13}
                    y="28"
                    width="54"
                    height="184"
                    fill="transparent"
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.mes}: vendas fechadas ${moeda(item.vendido, moedaAtiva)}; recebido ${moeda(item.recebido, moedaAtiva)}`}
                    onMouseEnter={() => setMesAtivo(indice)}
                    onFocus={() => setMesAtivo(indice)}
                    onClick={() => setMesAtivo(indice)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setMesAtivo(indice);
                      }
                    }}
                  />
                </g>
              );
            })}
          </svg>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-superficie px-3 py-2 text-xs">
          <p className="font-bold text-texto">{mesAtivo === null ? 'No ano' : `${MESES[mesAtivo]} ${ano}`}: {moeda(mesAtivo === null ? receitaAnual : barrasReceita[mesAtivo]?.vendido || 0, moedaAtiva)}</p>
          <p className="text-texto-suave">
            {mesAtivo === null ? 'Toque ou passe sobre um mês para detalhar.' : `Recebido em caixa: ${moeda(barrasReceita[mesAtivo]?.recebido || 0, moedaAtiva)}`}
          </p>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="@container rounded-2xl border border-linha obs-card p-4 sm:p-5">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-texto">Origem dos Clientes</h2>
            <p className="mt-1 text-xs text-texto-suave">Distribuição de leads e contratos no período selecionado.</p>
          </div>
          <div className="grid gap-4 @2xl:grid-cols-[minmax(190px,0.8fr)_minmax(0,1.2fr)] @2xl:items-center">
            <OrigemDonut
              dados={origemPerformance}
              selecionada={origemSelecionada}
              ativa={origemAtiva}
              codigoMoeda={moedaAtiva}
              onAtivar={setOrigemAtiva}
            />
            <div>
              <h3 className="mb-2 text-sm font-bold text-texto">Performance por origem</h3>
              {/* Sem rolagem lateral: no trackpad ela "prendia" a rolagem da página */}
              <div className="overflow-hidden rounded-xl border border-linha">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-superficie text-xs uppercase tracking-[0.02em] text-texto-suave">
                      <th className="w-[38%] px-2.5 py-2.5 font-bold sm:px-3">Origem</th>
                      <th className="px-2.5 py-2.5 font-bold sm:px-3">Leads / Contratos</th>
                      <th className="w-[32%] px-2.5 py-2.5 text-right font-bold sm:px-3">Receita</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linha">
                    {origemPerformance.map((item) => (
                      <tr key={item.origem} className={origemAtiva === item.origem ? 'border-primaria bg-superficie-suave text-texto' : ''}>
                        <td className="px-2.5 py-2.5 sm:px-3">
                          <span className="flex min-w-0 items-center gap-2 font-semibold text-texto">
                            <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.cor }} /> <span className="truncate">{item.origem}</span>
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 text-texto-suave sm:px-3">
                          <span className="block">{item.leads} / {item.contratos}</span>
                          <span className="block text-xs text-texto-suave">{item.total ? `${(item.fechados / item.total * 100).toFixed(1).replace('.', ',')}%` : '0%'} conversão</span>
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold text-texto sm:px-3">{moeda(item.receita, moedaAtiva)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </article>

        <article className="rounded-2xl border border-linha obs-card p-4 sm:p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-texto">Por que perdemos</h2>
              <p className="mt-1 text-xs text-texto-suave">{totalPerdas} orçamento(s) perdido(s) no período.</p>
            </div>
            <span className="rounded-xl bg-superficie p-2.5 text-alerta border-alerta/40 border"><TrendingDown className="h-5 w-5" /></span>
          </div>
          <div className="space-y-3">
            {motivosPerda.map((item) => (
              <div key={item.motivo}>
                <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-texto-suave">{item.motivo}</span>
                  <span className="shrink-0 font-semibold text-texto">{item.total} · {item.percentual.toFixed(0)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-superficie-suave">
                  <div className="h-full rounded-full bg-alerta transition-[width] duration-700" style={{ width: `${item.largura}%` }} />
                </div>
              </div>
            ))}
            {!totalPerdas && <p className="rounded-xl border border-dashed border-linha p-4 text-center text-xs text-texto-suave">As perdas registradas aparecerão aqui.</p>}
          </div>
        </article>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RankingCard titulo="Pacotes mais vendidos" itens={rankingPacotes} maior={maxRankingPacotes} codigoMoeda={moedaAtiva} />
        <RankingCard titulo="Trabalhos por tipo" itens={rankingTipos} maior={maxRankingTipos} codigoMoeda={moedaAtiva} />
      </section>

      <section className="rounded-2xl border border-linha obs-card p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-texto">Em negociação / Follow-up</h2>
            <p className="mt-1 text-xs text-texto-suave">Atualize o resultado de cada oportunidade para manter o funil em dia.</p>
          </div>
          <span className="w-fit rounded-full bg-superficie px-3 py-1.5 text-xs font-bold text-aviso border border-aviso/40">{leadsAbertos.length} em aberto</span>
        </div>
        {leadsAbertos.length ? (
          <div className="grid gap-3 xl:grid-cols-2">
            {leadsAbertos.slice(0, 8).map((lead) => (
              <article key={lead.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-linha bg-superficie p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full obs-card text-sucesso "><UserRound className="h-4 w-4" /></span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-texto">{lead.cliente_nome}</p>
                    <p className="mt-0.5 truncate text-xs text-texto-suave">{lead.tipo_trabalho}{lead.pacote_interesse ? ` · ${lead.pacote_interesse}` : ''}</p>
                    <p className="mt-1 text-xs text-texto-suave">{lead.origem} · {moeda(Number(lead.valor_estimado) || 0, moedaAtiva)}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 sm:justify-end">
                  <button
                    type="button"
                    disabled={leadEmAcao === lead.id}
                    onClick={() => void marcarFechado(lead)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-superficie-suave px-2.5 text-xs font-bold text-sucesso hover:bg-superficie-suave disabled:opacity-50"
                  >
                    {leadEmAcao === lead.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Fechado
                  </button>
                  <button
                    type="button"
                    disabled={leadEmAcao === lead.id}
                    onClick={() => abrirRegistroPerda(lead)}
                    className="min-h-9 rounded-lg bg-superficie px-2.5 text-xs font-bold text-alerta hover:bg-superficie-suave disabled:opacity-50 border-alerta/40 border"
                  >
                    Perdido
                  </button>
                  <button
                    type="button"
                    disabled={leadEmAcao === lead.id}
                    onClick={() => void removerLead(lead)}
                    aria-label={`Excluir orçamento de ${lead.cliente_nome}`}
                    title="Excluir orçamento"
                    className="flex h-9 w-8 items-center justify-center rounded-lg text-texto-suave hover:bg-superficie-suave hover:text-alerta disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-linha p-6 text-center">
            <MessageCircle className="mx-auto mb-2 h-6 w-6 text-texto" />
            <p className="text-sm font-semibold text-texto-suave">Nenhum orçamento aguardando follow-up</p>
            <button type="button" onClick={abrirNovaLead} className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90">
              <Plus className="h-3.5 w-3.5" /> Novo Orçamento
            </button>
          </div>
        )}
      </section>

      {modal === 'novo_orcamento' && (
        <ModalShell title="Novo Orçamento / Lead" onClose={fecharModal}>
          <form onSubmit={(event) => void enviarLead(event)} className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <CampoModal label="Nome do cliente">
                  <input required value={leadDraft.cliente_nome} onChange={(event) => setLeadDraft((atual) => ({ ...atual, cliente_nome: event.target.value }))} placeholder="Nome completo" className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="WhatsApp">
                  <input required type="tel" inputMode="tel" value={leadDraft.cliente_telefone} onChange={(event) => setLeadDraft((atual) => ({ ...atual, cliente_telefone: event.target.value }))} placeholder="(11) 99999-9999" className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="Tipo de trabalho">
                  <select required value={leadDraft.tipo_trabalho} onChange={(event) => setLeadDraft((atual) => ({ ...atual, tipo_trabalho: event.target.value }))} className={CLASS_INPUT_MODAL}>
                    <option value="">Selecione um tipo</option>
                    {[...new Set([...tiposTrabalhoDisponiveis, ...(leadDraft.tipo_trabalho && !tiposTrabalhoDisponiveis.includes(leadDraft.tipo_trabalho) ? [leadDraft.tipo_trabalho] : [])])].map((tipo) => <option key={tipo}>{tipo}</option>)}
                  </select>
                </CampoModal>
                <CampoModal label="Pacote de interesse">
                  <input value={leadDraft.pacote_interesse} onChange={(event) => setLeadDraft((atual) => ({ ...atual, pacote_interesse: event.target.value }))} placeholder="Ex.: Essencial" className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="Origem do cliente">
                  <select value={leadDraft.origem} onChange={(event) => setLeadDraft((atual) => ({ ...atual, origem: event.target.value as OrigemLead }))} className={CLASS_INPUT_MODAL}>
                    {[...new Set([...origensDisponiveis, ...(leadDraft.origem && !origensDisponiveis.includes(leadDraft.origem) ? [leadDraft.origem] : [])])].map((origem) => <option key={origem} value={origem}>{origem}</option>)}
                  </select>
                </CampoModal>
                <CampoModal label={`Valor estimado (${simboloMoeda})`}>
                  <input type="number" min="0" step="0.01" inputMode="decimal" value={leadDraft.valor_estimado} onChange={(event) => setLeadDraft((atual) => ({ ...atual, valor_estimado: event.target.value }))} placeholder="0,00" className={CLASS_INPUT_MODAL} />
                </CampoModal>
              </div>
            </div>
            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-linha pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={fecharModal} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
              <button type="submit" disabled={salvandoFormulario} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
                {salvandoFormulario && <Loader2 className="h-4 w-4 animate-spin" />} Salvar orçamento
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {modal === 'registrar_perda' && leadEdicao && (
        <ModalShell title="Registrar perda" onClose={fecharModal}>
          <form onSubmit={(event) => void registrarPerda(event)} className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
              <p className="text-sm text-texto">Registre o motivo de perda de <span className="font-bold text-texto">{leadEdicao.cliente_nome}</span>.</p>
              <CampoModal label="Motivo da perda">
                <select value={motivoDraft} onChange={(event) => setMotivoDraft(event.target.value)} className={CLASS_INPUT_MODAL}>
                  {MOTIVOS_PERDA.map((motivo) => <option key={motivo} value={motivo}>{motivo}</option>)}
                </select>
              </CampoModal>
              <CampoModal label="Etapa em que a oportunidade foi perdida">
                <select value={etapaPerdaDraft} onChange={(event) => setEtapaPerdaDraft(event.target.value)} className={CLASS_INPUT_MODAL}>
                  {ETAPAS_PERDA.map(([valor, label]) => <option key={valor} value={valor}>{label}</option>)}
                </select>
              </CampoModal>
            </div>
            <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-linha pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={fecharModal} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
              <button type="submit" disabled={salvandoFormulario} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-alerta px-4 text-sm font-bold text-sobre-status hover:bg-alerta/90 disabled:opacity-50">
                {salvandoFormulario && <Loader2 className="h-4 w-4 animate-spin" />} Registrar perda
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {modal === 'metas' && (
        <ModalShell title="Metas comerciais mensais" onClose={fecharModal}>
          <form onSubmit={salvarMetas} className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              <p className="text-xs leading-relaxed text-texto-suave">As metas ficam salvas nas Configurações da sua conta e são compartilhadas entre os dispositivos.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <CampoModal label="Orçamentos por mês">
                  <input type="number" min="1" step="1" value={metasDraft.orcamentos} onChange={(event) => setMetasDraft((atual) => ({ ...atual, orcamentos: Number(event.target.value) }))} className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="Contratos fechados por mês">
                  <input type="number" min="1" step="1" value={metasDraft.contratos} onChange={(event) => setMetasDraft((atual) => ({ ...atual, contratos: Number(event.target.value) }))} className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="Taxa de conversão desejada (%)">
                  <input type="number" min="1" max="100" step="1" value={metasDraft.conversao} onChange={(event) => setMetasDraft((atual) => ({ ...atual, conversao: Number(event.target.value) }))} className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label={`Ticket médio desejado (${simboloMoeda})`}>
                  <input type="number" min="1" step="0.01" value={metasDraft.ticket} onChange={(event) => setMetasDraft((atual) => ({ ...atual, ticket: Number(event.target.value) }))} className={CLASS_INPUT_MODAL} />
                </CampoModal>
              </div>
              {erroMetas && <p role="alert" className="rounded-lg bg-superficie px-3 py-2 text-xs text-alerta border-alerta/40 border">{erroMetas}</p>}
            </div>
            <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-linha pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={fecharModal} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
              <button type="submit" disabled={salvandoMetas} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
                {salvandoMetas ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {salvandoMetas ? 'Salvando...' : 'Salvar metas'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}

const CLASS_INPUT_MODAL = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';

function RaioXAtendimento({
  leads,
  contratos,
  conversasWhatsapp,
  origensDisponiveis,
  hoje,
  codigoMoeda,
  webhookToken,
  whatsappConectado,
  onAtualizarConversasWhatsapp,
  onNaoCliente,
  onRecarregar,
}: {
  leads: OrcamentoLeadCRM[];
  contratos: ContratoCRM[];
  conversasWhatsapp: ConversaWhatsappCRM[];
  origensDisponiveis: string[];
  hoje: string;
  codigoMoeda: CodigoMoeda;
  webhookToken: string;
  whatsappConectado: boolean;
  onAtualizarConversasWhatsapp: (
    ids: string[],
    atualizacao: AtualizacaoConversaWhatsappInput,
  ) => Promise<void>;
  onNaoCliente?: (telefone: string, nome: string) => Promise<void>;
  onRecarregar: () => Promise<void>;
}) {
  const simboloMoeda = codigoMoeda === 'USD' ? 'US$' : codigoMoeda === 'EUR' ? '€' : 'R$';
  const [conversasLocais, setConversasLocais] = useState<ConversaLocal[]>([]);
  const [localStorageCarregado, setLocalStorageCarregado] = useState(false);
  const [erroLocal, setErroLocal] = useState('');
  const [atualizadoEm, setAtualizadoEm] = useState('');
  const [atualizando, setAtualizando] = useState(false);
  const [simulando, setSimulando] = useState(false);
  const [erroSincronizacao, setErroSincronizacao] = useState('');
  const [mensagemTeste, setMensagemTeste] = useState('');
  const [valoresConversa, setValoresConversa] = useState<Record<string, string>>({});
  const [motivosConversa, setMotivosConversa] = useState<Record<string, string>>({});
  const [etapasConversa, setEtapasConversa] = useState<Record<string, string>>({});
  const [acaoConversa, setAcaoConversa] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(true);
  const [modalAberto, setModalAberto] = useState(false);
  const [erroFormulario, setErroFormulario] = useState('');
  const [agora, setAgora] = useState(0);
  const [formulario, setFormulario] = useState({
    trecho: '',
    status: 'aberto' as StatusConversaLocal,
    origem: 'WhatsApp' as OrigemLead,
    motivoPerda: '',
    valor: '',
    minutosPrimeiraResposta: '',
    diasParaFechar: '',
    mensagens: '',
  });
  const fecharModal = useCallback(() => {
    setModalAberto(false);
    setErroFormulario('');
  }, []);
  useModalBehavior(modalAberto, fecharModal);

  useEffect(() => {
    const atualizarAgora = () => setAgora(Date.now());
    atualizarAgora();
    const interval = window.setInterval(atualizarAgora, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const salvo = window.localStorage.getItem(CONVERSAS_RAIO_X_STORAGE_KEY);
        const parsed: unknown = salvo ? JSON.parse(salvo) : [];
        const conversas = Array.isArray(parsed) ? parsed.filter(validarConversaLocal) : [];
        setConversasLocais(conversas);
        setErroLocal('');
      } catch {
        setErroLocal('Não foi possível ler os registros locais. Você pode tentar salvar uma nova conversa novamente.');
      } finally {
        setLocalStorageCarregado(true);
        setAtualizadoEm(new Date().toISOString());
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!localStorageCarregado) return;
    const timer = window.setTimeout(() => setAtualizadoEm(new Date().toISOString()), 0);
    return () => window.clearTimeout(timer);
  }, [contratos, conversasLocais, conversasWhatsapp, leads, localStorageCarregado]);

  const faixa90 = useMemo(() => faixaUltimos90Dias(hoje), [hoje]);
  const registrosCRM = useMemo(
    () => criarFunil(leads, contratos, faixa90),
    [contratos, faixa90, leads],
  );
  const conversasAutomaticas = useMemo<ConversaWhatsappRaioX[]>(() => {
    const grupos = new Map<string, {
      ids: string[];
      rows: ConversaWhatsappCRM[];
      mensagens: MensagemRaioX[];
    }>();
    for (const row of conversasWhatsapp) {
      const telefone = normalizarTelefone(row.cliente_telefone || '');
      if (!telefone) continue;
      const grupo = grupos.get(telefone) || { ids: [], rows: [], mensagens: [] };
      grupo.ids.push(row.id);
      grupo.rows.push(row);
      const envioFalhou = row.direcao === 'saida' && row.status_envio === 'falhou';
      const legado = Array.isArray(row.mensagens) ? row.mensagens : [];
      if (legado.length) {
        for (const item of legado) {
          if (!item || typeof item !== 'object') continue;
          const value = item as Record<string, unknown>;
          const texto = typeof value.texto === 'string' ? value.texto : '';
          const timestamp = typeof value.timestamp === 'string' ? value.timestamp : row.timestamp_mensagem || row.created_at;
          const autor = value.autor === 'voce' ? 'voce' : 'cliente';
          if (texto.trim()) grupo.mensagens.push({ autor, texto: texto.trim(), timestamp });
        }
      } else if (!envioFalhou && row.mensagem?.trim()) {
        grupo.mensagens.push({
          autor: row.direcao === 'saida' ? 'voce' : 'cliente',
          texto: row.mensagem.trim(),
          timestamp: row.timestamp_mensagem || row.created_at,
        });
      }
      grupos.set(telefone, grupo);
    }

    return [...grupos.entries()].map(([telefone, grupo]) => {
      const ordenadas = [...grupo.mensagens].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      const mensagensUnicas = [...new Map(
        ordenadas.map((item) => {
          const instante = Date.parse(item.timestamp);
          const timestamp = Number.isFinite(instante) ? String(instante) : item.timestamp;
          return [`${timestamp}|${item.autor}|${item.texto}`, item];
        }),
      ).values()];
      const ultimaLinha = [...grupo.rows].sort((a, b) =>
        (b.timestamp_mensagem || b.created_at).localeCompare(a.timestamp_mensagem || a.created_at)
      )[0];
      const lead = leads.find((item) => item.id === ultimaLinha.lead_id) ||
        leads.find((item) => normalizarTelefone(item.cliente_telefone || '') === telefone);
      const contratosCorrespondentes = contratos.filter((item) =>
        (lead && item.orcamento_id === lead.id) ||
        normalizarTelefone(item.clientes?.whatsapp || '') === telefone
      );
      const contrato = contratosCorrespondentes.find((item) => normalizar(item.status) === 'assinado') ||
        contratosCorrespondentes[0] ||
        null;
      const inicio = mensagensUnicas[0]?.timestamp ||
        grupo.rows.map((item) => item.created_at).sort()[0] ||
        ultimaLinha.created_at;
      const ultimaAtividade = mensagensUnicas.at(-1)?.timestamp ||
        ultimaLinha.timestamp_mensagem ||
        ultimaLinha.created_at;
      const primeiraCliente = mensagensUnicas.find((item) => item.autor === 'cliente');
      const primeiraResposta = primeiraCliente
        ? mensagensUnicas.find((item) => item.autor === 'voce' &&
          new Date(item.timestamp).getTime() >= new Date(primeiraCliente.timestamp).getTime())
        : undefined;
      const tempoPersistido = grupo.rows
        .map((item) => item.tempo_primeira_resposta_min == null
          ? Number.NaN
          : Number(item.tempo_primeira_resposta_min))
        .find((item) => Number.isFinite(item) && item >= 0);
      const tempoCalculado = primeiraCliente && primeiraResposta
        ? (new Date(primeiraResposta.timestamp).getTime() - new Date(primeiraCliente.timestamp).getTime()) / 60_000
        : null;
      const leadStatus = lead ? statusLead(lead.status) : 'aberto';
      const statusSalvo = grupo.rows.find((item) => item.status_venda)?.status_venda;
      const contratoFechado = Boolean(contrato && normalizar(contrato.status) === 'assinado');
      const status: ConversaWhatsappRaioX['status'] = contratoFechado || statusSalvo === 'fechado' || leadStatus === 'fechado'
        ? 'fechado'
        : statusSalvo === 'perdido' || leadStatus === 'perdido'
          ? 'perdido'
          : statusSalvo === 'follow_up' || normalizar(lead?.status) === 'follow_up'
            ? 'follow_up'
            : 'aberto';
      const valorContrato = Number(contrato?.valor_total);
      const valorSalvo = grupo.rows.map((item) => item.valor_fechado == null
        ? Number.NaN
        : Number(item.valor_fechado))
        .find((item) => Number.isFinite(item) && item >= 0);
      const valorLead = Number(lead?.valor_estimado);
      const totalMensagensSalvo = grupo.rows
        .map((item) => item.total_mensagens == null ? Number.NaN : Number(item.total_mensagens))
        .find((item) => Number.isSafeInteger(item) && item >= 0);
      const dataStatusFechado = grupo.rows
        .filter((item) => item.status_venda === 'fechado' && item.status_venda_em)
        .map((item) => item.status_venda_em as string)
        .sort()
        .at(-1) || '';
      const statusAtualizadoEm = grupo.rows
        .map((item) => item.status_venda_em || '')
        .sort()
        .at(-1) || '';
      const trechoRaw = mensagensUnicas.find((item) => item.autor === 'cliente')?.texto || mensagensUnicas[0]?.texto || '';
      const trecho = limparTrecho(trechoRaw);
      const etapaPerda = grupo.rows.find((item) => item.etapa_venda)?.etapa_venda || lead?.etapa_perda || null;
      return {
        ids: grupo.ids,
        telefone,
        nome: ultimaLinha.cliente_nome || lead?.cliente_nome || contrato?.clientes?.nome || 'Contato WhatsApp',
        leadId: lead?.id || ultimaLinha.lead_id,
        origem: origemCanonica(lead?.origem || contrato?.clientes?.origem || 'WhatsApp'),
        status,
        valor: status === 'fechado'
          ? (contratoFechado && Number.isFinite(valorContrato) && valorContrato > 0
            ? valorContrato
            : typeof valorSalvo === 'number' && Number.isFinite(valorSalvo)
              ? valorSalvo
              : Number.isFinite(valorLead) ? valorLead : 0)
          : Number.isFinite(valorLead) ? valorLead : 0,
        inicio,
        dataFechamento: (contratoFechado ? contrato?.assinado_em : null) || dataStatusFechado || (
          status === 'fechado' ? lead?.updated_at || ultimaAtividade : ''
        ),
        ultimaAtividade,
        statusAtualizadoEm,
        tempoPrimeiraResposta: tempoPersistido ?? (
          tempoCalculado !== null && Number.isFinite(tempoCalculado) && tempoCalculado >= 0
            ? tempoCalculado
            : null
        ),
        totalMensagens: typeof totalMensagensSalvo === 'number' ? totalMensagensSalvo : mensagensUnicas.length,
        mensagens: mensagensUnicas,
        trecho,
        tipo: lead?.pacote_interesse || lead?.tipo_trabalho || contrato?.tipo_trabalho || 'Tipo não informado',
        contrato,
        motivoPerda: grupo.rows.find((item) => item.motivo_perda)?.motivo_perda || lead?.motivo_perda || null,
        etapaPerda,
      };
    });
  }, [conversasWhatsapp, contratos, leads]);
  const conversaNaFaixa90 = useCallback((conversa: ConversaWhatsappRaioX) =>
    naFaixa(conversa.inicio, faixa90) ||
    naFaixa(conversa.ultimaAtividade, faixa90) ||
    naFaixa(conversa.statusAtualizadoEm, faixa90),
  [faixa90]);

  const atendimentos = useMemo<AtendimentoRaioX[]>(() => {
    const telefonesWhatsapp = new Set(conversasAutomaticas.map((item) => item.telefone));
    const doCRM = registrosCRM.filter((registro) => {
      const telefone = normalizarTelefone(
        registro.lead?.cliente_telefone || registro.contrato?.clientes?.whatsapp || '',
      );
      return !telefone || !telefonesWhatsapp.has(telefone);
    }).map((registro): AtendimentoRaioX => {
      const inicio = registro.lead?.created_at ||
        registro.contrato?.created_at ||
        registro.dataFechamento ||
        '';
      const fechamento = registro.dataFechamento ||
        registro.contrato?.assinado_em ||
        '';
      return {
        status: registro.status,
        origem: registro.origem,
        valor: Number.isFinite(registro.valor) ? registro.valor : 0,
        dataInicio: inicio,
        dataFechamento: fechamento,
        primeiroRetornoMinutos: null,
        diasParaFechar: registro.status === 'fechado'
          ? diasEntre(inicio, fechamento)
          : null,
        mensagens: null,
        contratoCRM: registro.temContrato && registro.status === 'fechado',
        pacote: registro.pacote || registro.tipo || 'Tipo não informado',
      };
    });
    const doWhatsApp = conversasAutomaticas
      .filter(conversaNaFaixa90)
      .map((conversa): AtendimentoRaioX => ({
        status: conversa.status === 'follow_up' ? 'aberto' : conversa.status,
        origem: conversa.origem,
        valor: Number.isFinite(conversa.valor) ? conversa.valor : 0,
        dataInicio: conversa.inicio,
        dataFechamento: conversa.status === 'fechado'
          ? conversa.dataFechamento || conversa.inicio
          : '',
        primeiroRetornoMinutos: conversa.tempoPrimeiraResposta,
        diasParaFechar: conversa.status === 'fechado'
          ? diasEntre(conversa.inicio, conversa.dataFechamento || conversa.ultimaAtividade)
          : null,
        mensagens: conversa.totalMensagens,
        contratoCRM: Boolean(conversa.contrato && normalizar(conversa.contrato.status) === 'assinado' && conversa.status === 'fechado'),
        pacote: conversa.tipo,
        trecho: conversa.trecho,
      }));
    const locais = conversasLocais
      .filter((conversa) => naFaixa(conversa.createdAt, faixa90))
      .map((conversa): AtendimentoRaioX => ({
        status: conversa.status,
        origem: conversa.origem,
        valor: Number.isFinite(conversa.valor) ? conversa.valor : 0,
        dataInicio: conversa.createdAt,
        dataFechamento: conversa.status === 'fechado' ? conversa.createdAt : '',
        primeiroRetornoMinutos: conversa.minutosPrimeiraResposta,
        diasParaFechar: conversa.diasParaFechar,
        mensagens: conversa.mensagens,
        contratoCRM: false,
        pacote: 'Registro local',
        trecho: conversa.trecho,
      }));
    return [...doCRM, ...doWhatsApp, ...locais];
  }, [conversasAutomaticas, conversaNaFaixa90, conversasLocais, faixa90, registrosCRM]);

  const fechados = atendimentos.filter((item) => item.status === 'fechado');
  const abertos = atendimentos.filter((item) => item.status === 'aberto');
  const perdidos = atendimentos.filter((item) => item.status === 'perdido');
  const receitaFechada = fechados.reduce((total, item) => total + item.valor, 0);
  const taxaFechamento = atendimentos.length ? fechados.length / atendimentos.length * 100 : 0;
  const mediaRespostaFechados = mediaValores(
    fechados.map((item) => item.primeiroRetornoMinutos),
  );
  const mediaRespostaOutros = mediaValores(
    [...abertos, ...perdidos].map((item) => item.primeiroRetornoMinutos),
  );
  const mediaDiasFechamento = mediaValores(fechados.map((item) => item.diasParaFechar));
  const mediaMensagens = mediaValores(fechados.map((item) => item.mensagens));
  const conversasRecentes = useMemo(
    () => conversasAutomaticas.filter(conversaNaFaixa90),
    [conversaNaFaixa90, conversasAutomaticas],
  );
  const totalMensagensWhatsApp = conversasAutomaticas.reduce((total, conversa) =>
    total + conversa.totalMensagens, 0,
  );
  const conversasSemOrcamentoResposta = useMemo(() => conversasRecentes.filter((conversa) => {
    if (conversa.status !== 'aberto') return false;
    const ultima = conversa.mensagens.at(-1);
    const clienteMaisRecente = [...conversa.mensagens].reverse().find((item) => item.autor === 'cliente');
    const data = Date.parse(ultima?.timestamp || '');
    return ultima?.autor === 'voce' &&
      /\b(orçamento|orcamento|pdf|valores?)\b/i.test(ultima.texto) &&
      (!clienteMaisRecente || Date.parse(clienteMaisRecente.timestamp) < data) &&
      Number.isFinite(data) &&
      agora - data >= 48 * 60 * 60 * 1000;
  }), [agora, conversasRecentes]);

  const perdasCRM = useMemo(
    () => leads.filter((lead) =>
      statusLead(lead.status) === 'perdido' &&
      naFaixa(dataFechamentoLead(lead), faixa90) &&
      !conversasAutomaticas.some((conversa) =>
        conversa.telefone === normalizarTelefone(lead.cliente_telefone || '')
      )
    ),
    [conversasAutomaticas, faixa90, leads],
  );
  const perdasWhatsApp = useMemo(
    () => conversasAutomaticas.filter((conversa) =>
      conversa.status === 'perdido' && conversaNaFaixa90(conversa)
    ),
    [conversaNaFaixa90, conversasAutomaticas],
  );
  const perdasLocais = useMemo(() => conversasLocais.filter((conversa) =>
    conversa.status === 'perdido' && naFaixa(conversa.createdAt, faixa90)
  ), [conversasLocais, faixa90]);
  const totalPerdasRegistradas = perdasCRM.length + perdasWhatsApp.length + perdasLocais.length + conversasSemOrcamentoResposta.length;
  const motivos = (() => {
    const counts = new Map<string, number>();
    for (const motivo of MOTIVOS_PERDA) counts.set(motivo, 0);
    for (const lead of perdasCRM) {
      const motivo = motivoCanonico(lead.motivo_perda);
      counts.set(motivo, (counts.get(motivo) || 0) + 1);
    }
    for (const conversa of perdasWhatsApp) {
      const motivo = motivoCanonico(conversa.motivoPerda || 'Parou de responder');
      counts.set(motivo, (counts.get(motivo) || 0) + 1);
    }
    for (const conversa of perdasLocais) {
      if (conversa.motivoPerda) {
        counts.set(conversa.motivoPerda, (counts.get(conversa.motivoPerda) || 0) + 1);
      }
    }
    for (const conversa of conversasSemOrcamentoResposta) {
      if (conversa.status !== 'perdido') {
        counts.set('Parou de responder', (counts.get('Parou de responder') || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([motivo, total]) => ({ motivo, total }))
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total);
  })();
  const etapas = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of perdasCRM) {
      const etapa = etapaPerdaTexto(lead.etapa_perda);
      counts.set(etapa, (counts.get(etapa) || 0) + 1);
    }
    for (const conversa of perdasWhatsApp) {
      const etapa = etapaPerdaTexto(conversa.etapaPerda);
      counts.set(etapa, (counts.get(etapa) || 0) + 1);
    }
    if (perdasLocais.length) {
      const etapa = etapaPerdaTexto(null);
      counts.set(etapa, (counts.get(etapa) || 0) + perdasLocais.length);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [perdasCRM, perdasWhatsApp, perdasLocais]);
  const origemComMaisFechamentos = useMemo(() => {
    const counts = new Map<OrigemLead, { total: number; fechados: number; receita: number }>(
      [...new Set([...origensDisponiveis, ...atendimentos.map((item) => item.origem)])]
        .map((origem) => [origem, { total: 0, fechados: 0, receita: 0 }]),
    );
    for (const item of atendimentos) {
      const atual = counts.get(item.origem);
      if (!atual) continue;
      atual.total += 1;
      if (item.status === 'fechado') {
        atual.fechados += 1;
        atual.receita += item.valor;
      }
    }
    return [...counts.keys()]
      .map((origem) => ({ origem, ...counts.get(origem)! }))
      .sort((a, b) => b.fechados - a.fechados || b.total - a.total)[0];
  }, [atendimentos, origensDisponiveis]);
  const pacoteMaisFechado = (() => {
    const counts = new Map<string, number>();
    for (const item of fechados) {
      counts.set(item.pacote, (counts.get(item.pacote) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  })();
  const conversasFechadasComData = conversasAutomaticas.filter((conversa) =>
    conversa.status === 'fechado' && conversa.mensagens.some((mensagem) =>
      mensagem.autor === 'voce' &&
      /\b(?:\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo)\b/i.test(mensagem.texto)
    )
  );
  const ultimaConversa = [...conversasAutomaticas]
    .filter(conversaNaFaixa90)
    .sort((a, b) => b.ultimaAtividade.localeCompare(a.ultimaAtividade))[0];
  const conversasSemResposta24h = conversasRecentes.filter((conversa) => {
    if (conversa.status !== 'aberto') return false;
    const ultimaMensagem = conversa.mensagens.at(-1);
    const instante = Date.parse(conversa.ultimaAtividade);
    return ultimaMensagem?.autor === 'cliente' &&
      Number.isFinite(instante) &&
      agora - instante >= 24 * 60 * 60 * 1000;
  });
  const conversasPrimeiraRespostaDemorada = conversasRecentes.filter((conversa) =>
    conversa.tempoPrimeiraResposta !== null && conversa.tempoPrimeiraResposta >= 60
  );
  const objecoesAutomaticas = [
    {
      nome: 'Preço / Orçamento',
      padrao: /\b(caro|valor|desconto|parcela|orçamento|orcamento|preço|preco)\b/i,
      sugestao: 'Apresente opções de escopo e parcelamento antes de oferecer desconto.',
    },
    {
      nome: 'Decisão / Adiamento',
      padrao: /\b(vou pensar|ver com meu|minha (?:esposa|marido)|depois te aviso|mais tarde)\b/i,
      sugestao: 'Combine um dia específico para retomar e envie um resumo curto para facilitar a decisão.',
    },
    {
      nome: 'Agenda / Data',
      padrao: /\b(disponível|disponivel|data|horário|horario|agenda)\b/i,
      sugestao: 'Confirme a disponibilidade cedo e ofereça datas ou horários alternativos.',
    },
    {
      nome: 'Sumiço pós-orçamento',
      padrao: null,
      sugestao: 'Faça um follow-up breve, citando o orçamento enviado e oferecendo ajuda para decidir.',
    },
  ].map((categoria) => {
    const conversas = conversasRecentes.filter((conversa) => {
      if (!categoria.padrao) {
        return conversasSemOrcamentoResposta.includes(conversa);
      }
      return conversa.mensagens.some((mensagem) =>
        mensagem.autor === 'cliente' && categoria.padrao?.test(mensagem.texto)
      );
    });
    const exemploRaw = conversas[0]?.mensagens.find((mensagem) =>
      mensagem.autor === 'cliente' && (!categoria.padrao || categoria.padrao.test(mensagem.texto))
    )?.texto || conversas[0]?.trecho;
    const exemplo = exemploRaw ? limparTrecho(exemploRaw) : undefined;
    return { nome: categoria.nome, total: conversas.length, exemplo, sugestao: categoria.sugestao };
  }).filter((categoria) => categoria.total > 0);
  const horarioAtualizacao = atualizadoEm
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(atualizadoEm))
    : 'calculando';

  const recarregarAgora = async () => {
    setAtualizando(true);
    setErroSincronizacao('');
    try {
      await onRecarregar();
      setAtualizadoEm(new Date().toISOString());
    } catch (error) {
      setErroSincronizacao(error instanceof Error ? error.message : 'Falha ao buscar dados atualizados no Supabase.');
    } finally {
      setAtualizando(false);
    }
  };

  const simularMensagem = async () => {
    if (!webhookToken || !whatsappConectado) {
      setErroSincronizacao('Conecte o WhatsApp e confirme o token do webhook antes de executar o teste.');
      return;
    }
    setSimulando(true);
    setErroSincronizacao('');
    setMensagemTeste('');
    try {
      const telefone = `5511${Date.now().toString().slice(-9)}`;
      const resposta = await fetch('/api/webhooks/whatsapp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-webhook-token': webhookToken,
        },
        body: JSON.stringify({
          telefone,
          nome: 'Teste integrado do Raio-X',
          mensagem: `Mensagem de teste do Raio-X (${new Date().toLocaleString('pt-BR')}).`,
          message_id: `raio-x-${crypto.randomUUID()}`,
          fromMe: false,
          raio_x_test: true,
        }),
      });
      const resultado = await resposta.json() as { ok?: boolean; error?: string; recebidas?: number };
      if (!resposta.ok || !resultado.ok) {
        throw new Error(resultado.error || 'O webhook recusou a mensagem de teste.');
      }
      await onRecarregar();
      setAtualizadoEm(new Date().toISOString());
      setMensagemTeste(`Webhook validado: ${resultado.recebidas || 1} mensagem(ns) enviada(s) ao fluxo. O teste pode criar um lead de teste se a criação automática estiver ativa.`);
    } catch (error) {
      setErroSincronizacao(error instanceof Error ? error.message : 'Não foi possível concluir o teste integrado.');
    } finally {
      setSimulando(false);
    }
  };

  const classificarConversa = async (
    conversa: ConversaWhatsappRaioX,
    status: AtualizacaoConversaWhatsappInput['status_venda'],
  ) => {
    if (acaoConversa) return;
    const textoValor = valoresConversa[conversa.telefone] ?? '';
    const valorInformado = Number(textoValor);
    if (status === 'fechado' && (!textoValor.trim() || !Number.isFinite(valorInformado) || valorInformado < 0)) {
      setErroSincronizacao('Informe um valor fechado válido antes de concluir.');
      return;
    }
    const motivo = motivosConversa[conversa.telefone] || '';
    if (status === 'perdido' && !motivo) {
      setErroSincronizacao('Selecione o motivo antes de marcar a conversa como perdida.');
      return;
    }
    setAcaoConversa(conversa.telefone);
    setErroSincronizacao('');
    try {
      await onAtualizarConversasWhatsapp(conversa.ids, {
        status_venda: status,
        valor_fechado: status === 'fechado' ? valorInformado : null,
        motivo_perda: status === 'perdido' ? motivo : null,
        etapa_venda: status === 'perdido' ? etapasConversa[conversa.telefone] || 'negociacao' : null,
      });
      setAtualizadoEm(new Date().toISOString());
    } catch (error) {
      setErroSincronizacao(error instanceof Error ? error.message : 'Não foi possível atualizar o resultado da conversa.');
    } finally {
      setAcaoConversa(null);
    }
  };

  const salvarConversa = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trecho = formulario.trecho.trim();
    if (!trecho) {
      setErroFormulario('Cole um trecho de conversa antes de salvar.');
      return;
    }
    const valor = Number(formulario.valor || 0);
    const opcional = (value: string) => value.trim() ? Number(value) : null;
    const minutos = opcional(formulario.minutosPrimeiraResposta);
    const dias = opcional(formulario.diasParaFechar);
    const mensagens = opcional(formulario.mensagens);
    const numericos = [valor, minutos, dias, mensagens].filter((item): item is number => item !== null);
    if (numericos.some((item) => !Number.isFinite(item) || item < 0)) {
      setErroFormulario('Use valores numéricos iguais ou maiores que zero.');
      return;
    }
    const registro: ConversaLocal = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      trecho,
      status: formulario.status,
      origem: formulario.origem,
      motivoPerda: formulario.status === 'perdido' && formulario.motivoPerda
        ? formulario.motivoPerda
        : null,
      valor,
      minutosPrimeiraResposta: minutos,
      diasParaFechar: dias,
      mensagens,
      createdAt: new Date().toISOString(),
    };
    const atualizadas = [registro, ...conversasLocais];
    try {
      window.localStorage.setItem(CONVERSAS_RAIO_X_STORAGE_KEY, JSON.stringify(atualizadas));
      setConversasLocais(atualizadas);
      setLocalStorageCarregado(true);
      setErroLocal('');
      setAtualizadoEm(new Date().toISOString());
      setFormulario({
        trecho: '',
        status: 'aberto',
        origem: 'WhatsApp',
        motivoPerda: '',
        valor: '',
        minutosPrimeiraResposta: '',
        diasParaFechar: '',
        mensagens: '',
      });
      fecharModal();
    } catch {
      setErroFormulario('Não foi possível salvar neste navegador. Verifique o espaço disponível e tente novamente.');
    }
  };

  const resumo = atendimentos.length
    ? `Nos últimos 90 dias, ${fechados.length} de ${atendimentos.length} atendimentos registrados foram marcados como fechados (${taxaFechamento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%), somando ${moeda(receitaFechada, codigoMoeda)} em contratos, WhatsApp e registros locais. Há ${abertos.length} oportunidade(s) em aberto e ${perdidos.length} marcada(s) como perdida(s).${motivos[0] ? ` O motivo mais recorrente de perda é “${motivos[0].motivo}”.` : ''}`
    : 'Ainda não há atendimentos, conversas do WhatsApp ou contratos nos últimos 90 dias. As conversas recebidas serão analisadas automaticamente quando o webhook começar a gravar eventos.';

  const trechoExemplo = conversasAutomaticas
    .filter((conversa) => conversa.status === 'fechado' && conversa.origem === origemComMaisFechamentos?.origem)
    .sort((a, b) => b.ultimaAtividade.localeCompare(a.ultimaAtividade))[0]?.trecho ||
    ultimaConversa?.trecho ||
    conversasLocais.find((conversa) => conversa.status === 'fechado')?.trecho;

  return (
    <section className="overflow-hidden rounded-3xl border border-linha obs-card ">
      <header className="flex flex-col gap-3 border-b border-linha p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-superficie-suave text-texto-suave">
            <Lightbulb className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-texto">Raio-X do atendimento</h2>
            <p className="mt-1 text-xs leading-relaxed text-texto-suave">
              Atualizado em {horarioAtualizacao} · últimos 90 dias · {FORMATADOR_NUMERO.format(atendimentos.length)} atendimentos analisados
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={atualizando}
            onClick={() => void recarregarAgora()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto transition-colors hover:bg-superficie-suave disabled:cursor-wait disabled:opacity-60"
          >
            {atualizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <TrendingUp className="h-4 w-4" />}
            {atualizando ? 'Atualizando...' : 'Atualizar agora'}
          </button>
          <button
            type="button"
            aria-pressed={ativo}
            onClick={() => setAtivo((atual) => !atual)}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition-colors ${ativo ? 'bg-superficie-suave text-texto hover:bg-linha/50' : 'bg-primaria text-texto-sobre-primaria hover:bg-primaria/90'}`}
          >
            <span className={`h-2 w-2 rounded-full ${ativo ? 'bg-primaria' : 'obs-card'}`} />
            {ativo ? 'Desligar' : 'Ativo'}
          </button>
        </div>
      </header>

      {ativo ? (
        <div className="space-y-4 p-4 sm:p-5">
          <div className="rounded-2xl border border-linha bg-superficie p-3 sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.02em] text-sucesso">
                  WhatsApp automático + CRM · {FORMATADOR_NUMERO.format(conversasRecentes.length)} conversas sincronizadas nos últimos 90 dias{conversasLocais.length ? ` · ${conversasLocais.length} registro(s) local(is)` : ''}
                </p>
                <p className="mt-1 text-xs text-texto-suave">
                  {whatsappConectado
                    ? conversasWhatsapp.length
                      ? `Webhook conectado · ${totalMensagensWhatsApp} mensagens armazenadas · última atividade ${tempoRelativo(ultimaConversa?.ultimaAtividade || '', agora)}`
                      : 'Webhook conectado · aguardando a primeira mensagem'
                    : 'Webhook não conectado · as conversas ainda não podem ser recebidas'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  disabled={simulando || !whatsappConectado}
                  onClick={() => void simularMensagem()}
                  className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-sucesso/25 px-3 text-xs font-semibold text-sucesso hover:bg-superficie-suave disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {simulando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                  {simulando ? 'Testando...' : 'Simular mensagem (Teste)'}
                </button>
              </div>
            </div>
          </div>
          {erroSincronizacao && <p role="alert" className="rounded-xl border border-alerta/40 bg-superficie px-3 py-2 text-xs text-alerta">{erroSincronizacao}</p>}
          {mensagemTeste && <p role="status" className="rounded-xl border border-linha bg-superficie px-3 py-2 text-xs text-sucesso">{mensagemTeste}</p>}
          {erroLocal && <p role="status" className="rounded-xl border border-aviso/25 bg-superficie px-3 py-2 text-xs text-aviso">{erroLocal}</p>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
            <KpiRaioX
              label="VIRARAM CONTRATO"
              valor={`${fechados.length} de ${atendimentos.length}`}
              detalhe={`${taxaFechamento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% dos atendimentos`}
              icon={FileSignature}
              tone="emerald"
            />
            <KpiRaioX
              label="VALOR FECHADO"
              valor={moeda(receitaFechada, codigoMoeda)}
              detalhe={`${fechados.filter((item) => item.contratoCRM).length} contrato(s) no CRM${fechados.length > fechados.filter((item) => item.contratoCRM).length ? ' · inclui registros locais' : ''}`}
              icon={CircleDollarSign}
              tone="blue"
            />
            <KpiRaioX
              label="1ª RESPOSTA NAS QUE FECHARAM"
              valor={formatarMinutos(mediaRespostaFechados)}
              detalhe={mediaRespostaFechados === null
                ? 'Sem tempos de resposta registrados'
                : `Outras oportunidades: ${formatarMinutos(mediaRespostaOutros)}`}
              icon={Clock3}
              tone="amber"
            />
            <KpiRaioX
              label="ATÉ FECHAR"
              valor={formatarDias(mediaDiasFechamento)}
              detalhe={mediaMensagens === null ? 'Quantidade de mensagens não registrada' : `Cerca de ${Math.round(mediaMensagens)} mensagens`}
              icon={Target}
              tone="violet"
            />
          </div>

          <div className="obs-hero rounded-2xl p-4 text-texto sm:p-5">
            <p className="text-xs font-bold uppercase tracking-[0.02em] text-sucesso">Resumo executivo · WhatsApp automático + CRM</p>
            <p className="mt-2 text-sm leading-6 text-texto sm:text-base">{resumo}</p>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <article className="rounded-2xl border border-linha p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-superficie p-2 text-aviso border border-aviso/40"><Trophy className="h-5 w-5" /></span>
                <div>
                  <h3 className="font-bold text-texto">O que faz você fechar contrato</h3>
                  <p className="mt-1 text-xs text-texto-suave">Padrões observáveis nos registros disponíveis.</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                <InsightFechamento
                  titulo={origemComMaisFechamentos?.fechados
                    ? `${origemComMaisFechamentos.origem} lidera em fechamentos`
                    : 'Registre a origem para encontrar padrões'}
                  descricao={origemComMaisFechamentos?.fechados
                    ? `${origemComMaisFechamentos.fechados} fechamento(s) em ${origemComMaisFechamentos.total} oportunidade(s) dessa origem, com ${moeda(origemComMaisFechamentos.receita, codigoMoeda)} registrados.`
                    : 'A origem não está associada a um volume suficiente de fechamentos no período para indicar um canal vencedor.'}
                  exemplo={trechoExemplo}
                />
                <InsightFechamento
                  titulo={mediaDiasFechamento === null ? 'Tempo de fechamento ainda não mensurado' : `Fechamento em média em ${formatarDias(mediaDiasFechamento)}`}
                  descricao={mediaDiasFechamento === null
                    ? 'O CRM permite estimar o intervalo entre cadastro e fechamento; para medir a primeira resposta e mensagens, registre esses dados junto a uma conversa.'
                    : `Com ${fechados.length} atendimento(s) marcado(s) como fechado. ${mediaRespostaFechados === null ? 'A primeira resposta ainda não foi informada.' : `A primeira resposta média nesses fechamentos foi ${formatarMinutos(mediaRespostaFechados)}.`}`}
                  exemplo={trechoExemplo}
                />
                <InsightFechamento
                  titulo={conversasFechadasComData.length
                    ? `${conversasFechadasComData.length} conversa(s) fechada(s) mencionam data concreta`
                    : 'Datas concretas ainda sem padrão detectável'}
                  descricao="Detecção heurística de datas e dias da semana nas mensagens enviadas antes do fechamento."
                  exemplo={conversasFechadasComData[0]?.trecho || trechoExemplo}
                />
                <InsightFechamento
                  titulo={pacoteMaisFechado ? `${pacoteMaisFechado[0]} aparece mais entre os fechamentos` : 'Pacotes ainda sem padrão de fechamento'}
                  descricao={pacoteMaisFechado
                    ? `${pacoteMaisFechado[1]} fechamento(s) associado(s) a esse tipo/pacote nos dados analisados.`
                    : 'Associe o pacote ou tipo de trabalho às oportunidades e contratos para comparar quais serviços avançam.'}
                  exemplo={trechoExemplo}
                />
              </div>
            </article>

            <article className="rounded-2xl border border-linha p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-texto">Onde a venda se perde</h3>
                  <p className="mt-1 text-xs text-texto-suave">Motivos e etapa informados nos orçamentos e conversas perdidas.</p>
                </div>
                <span className="rounded-xl bg-superficie p-2 text-alerta border-alerta/40 border"><TrendingDown className="h-5 w-5" /></span>
              </div>
              {motivos.length ? (
                <div className="mt-4 space-y-3">
                  {motivos.slice(0, 4).map(({ motivo, total }) => (
                    <div key={motivo}>
                      <div className="mb-1.5 flex justify-between gap-3 text-xs">
                        <span className="font-semibold text-texto">{motivo}</span>
                        <span className="tabular-nums text-texto-suave">{total} · {totalPerdasRegistradas ? Math.round(total / totalPerdasRegistradas * 100) : 0}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-superficie-suave">
                        <div className="h-full rounded-full bg-alerta" style={{ width: `${Math.min(100, total / Math.max(1, totalPerdasRegistradas) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                  {etapas[0] && <p className="rounded-xl bg-superficie px-3 py-2 text-xs text-texto-suave">Etapa mais frequente: <strong>{etapas[0][0]}</strong> ({etapas[0][1]} perda(s)).</p>}
                  {conversasSemOrcamentoResposta[0] && (
                    <p className="rounded-xl bg-superficie px-3 py-2 text-xs text-texto-suave">
                      {conversasSemOrcamentoResposta.length} conversa(s) sem retorno há mais de 48h após orçamento/PDF. Exemplo: “{conversasSemOrcamentoResposta[0].trecho}”
                    </p>
                  )}
                  {conversasPrimeiraRespostaDemorada.length > 0 && (
                    <p className="rounded-xl bg-superficie px-3 py-2 text-xs text-texto-suave">
                      {conversasPrimeiraRespostaDemorada.length} conversa(s) tiveram primeira resposta acima de 1h.
                    </p>
                  )}
                </div>
              ) : (
                <EmptyRaioX texto={localStorageCarregado ? 'Nenhuma perda registrada no período. Quando houver, os motivos e a etapa aparecerão aqui.' : 'Carregando análise...'} />
              )}
            </article>

            <article className="rounded-2xl border border-linha p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-superficie p-2 text-aviso border border-aviso/40"><MessageCircle className="h-5 w-5" /></span>
                <div>
                  <h3 className="font-bold text-texto">Objeções frequentes</h3>
                  <p className="mt-1 text-xs text-texto-suave">Categorias detectadas automaticamente nas mensagens dos clientes.</p>
                </div>
              </div>
              {objecoesAutomaticas.length ? (
                <div className="mt-4 space-y-3">
                  {objecoesAutomaticas.map(({ nome, total, exemplo, sugestao }) => {
                    return (
                      <div key={nome} className="rounded-xl bg-superficie p-3">
                        <p className="text-sm font-bold text-texto">{nome} <span className="text-xs font-medium text-texto-suave">· {total} conversa(s)</span></p>
                        <p className="mt-1 text-xs leading-relaxed text-texto-suave">
                          {exemplo
                            ? `Exemplo real: “${exemplo.slice(0, 140)}${exemplo.length > 140 ? '…' : ''}”`
                            : 'Não há trecho de mensagem disponível para esta conversa.'}
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-sucesso"><strong>Abordagem recomendada:</strong> {sugestao}</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyRaioX texto="Ainda não há mensagens suficientes para detectar objeções automaticamente." />
              )}
            </article>

            <article className="rounded-2xl border border-linha p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-destaque/30 p-2 text-texto-destaque"><Target className="h-5 w-5" /></span>
                <div>
                  <h3 className="font-bold text-texto">Próximos passos</h3>
                  <p className="mt-1 text-xs text-texto-suave">Ações práticas baseadas nos dados atuais.</p>
                </div>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-texto-suave">
                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sucesso" />{conversasSemResposta24h.length ? `${conversasSemResposta24h.length} conversa(s) do WhatsApp estão sem resposta há mais de 24h — fazer follow-up.` : abertos.length ? `Defina o próximo contato para as ${abertos.length} oportunidade(s) em aberto.` : 'Nenhuma conversa do WhatsApp aguardando resposta há mais de 24h.'}</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sucesso" />{conversasSemOrcamentoResposta.length ? `${conversasSemOrcamentoResposta.length} conversa(s) estão sem retorno há mais de 48h após envio de orçamento/PDF.` : conversasPrimeiraRespostaDemorada.length ? `Revise ${conversasPrimeiraRespostaDemorada.length} primeira(s) resposta(s) acima de uma hora.` : 'Nenhuma conversa com silêncio pós-orçamento ou primeira resposta acima de uma hora foi detectada.'}</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sucesso" />{mediaRespostaFechados === null ? 'Comece a registrar o tempo até a primeira resposta para comparar conversas que fecharam e não fecharam.' : `Compare a primeira resposta média (${formatarMinutos(mediaRespostaFechados)}) com a das oportunidades que não fecharam.`}</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sucesso" />{etapas[0] ? `Revise o processo em “${etapas[0][0]}”, etapa com mais perdas registradas.` : 'Informe motivo e etapa sempre que marcar uma oportunidade como perdida.'}</li>
              </ul>
            </article>
          </div>

          <article className="rounded-2xl border border-linha p-4 sm:p-5">
            <div className="mb-4">
              <h3 className="font-bold text-texto">Conversas do WhatsApp · classificação rápida</h3>
              <p className="mt-1 text-xs text-texto-suave">Status e valor são salvos no Supabase e atualizam os indicadores.</p>
            </div>
            {conversasAutomaticas.length ? (
              <div className="space-y-3">
                {[...conversasAutomaticas]
                  .sort((a, b) => b.ultimaAtividade.localeCompare(a.ultimaAtividade))
                  .slice(0, 20)
                  .map((conversa) => (
                    <div key={conversa.telefone} className="rounded-xl bg-superficie p-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-texto">{conversa.nome}</p>
                          <p className="mt-0.5 text-xs text-texto-suave">{tempoRelativo(conversa.ultimaAtividade, agora)} · {conversa.totalMensagens} mensagem(ns) · {conversa.status.replace('_', ' ')}</p>
                          {conversa.trecho && <p className="mt-2 text-xs italic text-texto-suave">“{conversa.trecho}”</p>}
                        </div>
                        <div className="grid grid-cols-2 gap-2 *:min-h-11 *:min-w-0 sm:flex sm:shrink-0 sm:flex-wrap sm:*:min-h-0">
                          {conversa.status !== 'fechado' && (
                            <>
                              <input
                                aria-label={`Valor fechado para ${conversa.nome}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={valoresConversa[conversa.telefone] ?? ''}
                                onChange={(event) => setValoresConversa((atual) => ({
                                  ...atual,
                                  [conversa.telefone]: event.target.value,
                                }))}
                                placeholder={`Valor ${simboloMoeda}`}
                                className="h-9 w-full rounded-lg border border-linha bg-fundo px-2 text-xs text-texto sm:w-24"
                              />
                              <button
                                type="button"
                                disabled={Boolean(acaoConversa)}
                                onClick={() => void classificarConversa(conversa, 'fechado')}
                                className="h-9 rounded-lg bg-primaria px-3 text-xs font-semibold text-texto-sobre-primaria disabled:opacity-50"
                              >
                                Fechado
                              </button>
                              <select
                                aria-label={`Motivo da perda para ${conversa.nome}`}
                                value={motivosConversa[conversa.telefone] ?? ''}
                                onChange={(event) => setMotivosConversa((atual) => ({
                                  ...atual,
                                  [conversa.telefone]: event.target.value,
                                }))}
                                className="h-9 w-full rounded-lg border border-linha bg-fundo px-2 text-xs text-texto sm:w-auto sm:max-w-36"
                              >
                                <option value="">Motivo da perda</option>
                                {MOTIVOS_PERDA.map((motivo) => <option key={motivo} value={motivo}>{motivo}</option>)}
                              </select>
                              <select
                                aria-label={`Etapa da perda para ${conversa.nome}`}
                                value={etapasConversa[conversa.telefone] ?? 'negociacao'}
                                onChange={(event) => setEtapasConversa((atual) => ({
                                  ...atual,
                                  [conversa.telefone]: event.target.value,
                                }))}
                                className="h-9 w-full rounded-lg border border-linha bg-fundo px-2 text-xs text-texto sm:w-auto sm:max-w-36"
                              >
                                {ETAPAS_PERDA.map(([etapa, label]) => <option key={etapa} value={etapa}>{label}</option>)}
                              </select>
                              <button
                                type="button"
                                disabled={Boolean(acaoConversa)}
                                onClick={() => void classificarConversa(conversa, 'perdido')}
                                className="h-9 rounded-lg border border-alerta/25 px-3 text-xs font-semibold text-alerta disabled:opacity-50"
                              >
                                Perdido
                              </button>
                            </>
                          )}
                          {conversa.status !== 'follow_up' && (
                            <button
                              type="button"
                              disabled={Boolean(acaoConversa)}
                              onClick={() => void classificarConversa(conversa, 'follow_up')}
                              className="h-9 rounded-lg border border-linha px-3 text-xs font-semibold text-texto disabled:opacity-50"
                            >
                              Follow-up
                            </button>
                          )}
                          {onNaoCliente && (
                            <button
                              type="button"
                              disabled={Boolean(acaoConversa)}
                              title="Teste, amigo ou curioso: sai de todos os números e vai para Orçamentos > Bloqueados"
                              onClick={async () => {
                                setAcaoConversa(conversa.telefone);
                                setErroSincronizacao('');
                                try { await onNaoCliente(conversa.telefone, conversa.nome); }
                                catch (error) { setErroSincronizacao(error instanceof Error ? error.message : 'Não foi possível marcar.'); }
                                finally { setAcaoConversa(null); }
                              }}
                              className="h-9 rounded-lg border border-linha px-3 text-xs font-semibold text-texto-suave hover:text-alerta disabled:opacity-50"
                            >
                              Não é cliente
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <EmptyRaioX texto="As conversas recebidas pelo webhook aparecerão aqui automaticamente." />
            )}
          </article>

          <article className="rounded-2xl border border-linha bg-superficie p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="font-bold text-texto">Seu jeito de atender</h3>
                <p className="mt-1 text-xs text-texto-suave">Leitura descritiva — sem inferir características que os dados não registram.</p>
              </div>
              <button
                type="button"
                onClick={() => { setErroFormulario(''); setModalAberto(true); }}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-sucesso/25 obs-card px-3 text-xs font-bold text-sucesso transition-colors hover:bg-superficie-suave"
              >
                <Plus className="h-4 w-4" /> Registrar / Colar conversa
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl obs-card p-3">
                <p className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Canal mais recorrente</p>
                <p className="mt-1 text-sm font-bold text-texto">{origemComMaisFechamentos?.total ? origemComMaisFechamentos.origem : 'Sem dados suficientes'}</p>
              </div>
              <div className="rounded-xl obs-card p-3">
                <p className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Registros locais</p>
                <p className="mt-1 text-sm font-bold text-texto">{FORMATADOR_NUMERO.format(conversasRecentes.length)} conversa(s)</p>
              </div>
              <div className="rounded-xl obs-card p-3">
                <p className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Mensagens nos fechamentos</p>
                <p className="mt-1 text-sm font-bold text-texto">{mediaMensagens === null ? 'Ainda sem registro' : `Média de ${Math.round(mediaMensagens)}`}</p>
              </div>
            </div>
            {ultimaConversa && (
              <div className="mt-3 rounded-xl border border-linha obs-card p-3">
                <p className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Trecho mais recente registrado</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs italic leading-relaxed text-texto-suave">
                  “{ultimaConversa.trecho.length > 240 ? `${ultimaConversa.trecho.slice(0, 240)}…` : ultimaConversa.trecho}”
                </p>
              </div>
            )}
            <p className="mt-3 text-xs leading-relaxed text-texto-suave">
              A análise e a classificação rápida usam os dados sincronizados com o Supabase. Registros locais legados não são enviados ao servidor.
            </p>
          </article>
        </div>
      ) : (
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-texto-suave">O Raio-X está desligado. Os indicadores estão ocultos nesta tela.</p>
          <button type="button" onClick={() => setAtivo(true)} className="min-h-11 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90">Ativo</button>
        </div>
      )}

      {modalAberto && (
        <ModalShell title="Registrar / Colar conversa" onClose={fecharModal}>
          <form onSubmit={salvarConversa} className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              <p className="rounded-xl border border-aviso/25 bg-superficie p-3 text-xs leading-relaxed text-aviso">
                O texto será salvo somente neste navegador. Remova nomes, telefones e qualquer dado sensível antes de colar.
              </p>
              <CampoModal label="Trecho da conversa">
                <textarea
                  required
                  rows={5}
                  maxLength={5000}
                  value={formulario.trecho}
                  onChange={(event) => setFormulario((atual) => ({ ...atual, trecho: event.target.value }))}
                  placeholder="Cole uma conversa ou um trecho sem dados pessoais..."
                  className={`${CLASS_INPUT_MODAL} min-h-32 resize-y py-2`}
                />
              </CampoModal>
              <div className="grid gap-3 sm:grid-cols-2">
                <CampoModal label="Resultado do atendimento">
                  <select value={formulario.status} onChange={(event) => setFormulario((atual) => ({ ...atual, status: event.target.value as StatusConversaLocal }))} className={CLASS_INPUT_MODAL}>
                    <option value="aberto">Em negociação</option>
                    <option value="fechado">Virou contrato</option>
                    <option value="perdido">Perdido</option>
                  </select>
                </CampoModal>
                <CampoModal label="Origem">
                  <select value={formulario.origem} onChange={(event) => setFormulario((atual) => ({ ...atual, origem: event.target.value as OrigemLead }))} className={CLASS_INPUT_MODAL}>
                    {[...new Set([...origensDisponiveis, ...(formulario.origem && !origensDisponiveis.includes(formulario.origem) ? [formulario.origem] : [])])].map((origem) => <option key={origem} value={origem}>{origem}</option>)}
                  </select>
                </CampoModal>
                {formulario.status === 'perdido' && (
                  <CampoModal label="Motivo / objeção">
                    <select value={formulario.motivoPerda} onChange={(event) => setFormulario((atual) => ({ ...atual, motivoPerda: event.target.value }))} className={CLASS_INPUT_MODAL}>
                      <option value="">Não informado</option>
                      {MOTIVOS_PERDA.map((motivo) => <option key={motivo} value={motivo}>{motivo}</option>)}
                    </select>
                  </CampoModal>
                )}
                <CampoModal label={`Valor fechado / estimado (${simboloMoeda})`}>
                  <input type="number" min="0" step="0.01" inputMode="decimal" value={formulario.valor} onChange={(event) => setFormulario((atual) => ({ ...atual, valor: event.target.value }))} placeholder="0,00" className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="1ª resposta (minutos)">
                  <input type="number" min="0" step="1" inputMode="numeric" value={formulario.minutosPrimeiraResposta} onChange={(event) => setFormulario((atual) => ({ ...atual, minutosPrimeiraResposta: event.target.value }))} placeholder="Opcional" className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="Dias até fechar">
                  <input type="number" min="0" step="0.1" inputMode="decimal" value={formulario.diasParaFechar} onChange={(event) => setFormulario((atual) => ({ ...atual, diasParaFechar: event.target.value }))} placeholder="Opcional" className={CLASS_INPUT_MODAL} />
                </CampoModal>
                <CampoModal label="Quantidade de mensagens">
                  <input type="number" min="0" step="1" inputMode="numeric" value={formulario.mensagens} onChange={(event) => setFormulario((atual) => ({ ...atual, mensagens: event.target.value }))} placeholder="Opcional" className={CLASS_INPUT_MODAL} />
                </CampoModal>
              </div>
              {erroFormulario && <p role="alert" className="rounded-lg bg-superficie px-3 py-2 text-xs text-alerta border-alerta/40 border">{erroFormulario}</p>}
            </div>
            <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-linha pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={fecharModal} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
              <button type="submit" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90">
                <Check className="h-4 w-4" /> Salvar conversa neste navegador
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </section>
  );
}

function KpiRaioX({
  label,
  valor,
  detalhe,
  icon: Icon,
  tone,
}: {
  label: string;
  valor: string;
  detalhe: string;
  icon: LucideIcon;
  tone: 'emerald' | 'blue' | 'amber' | 'violet';
}) {
  const tones = {
    emerald: 'bg-superficie-suave text-sucesso',
    blue: 'bg-destaque/30 text-texto-destaque',
    amber: 'bg-superficie text-aviso border border-aviso/40',
    violet: 'bg-superficie-suave text-sucesso',
  };
  return (
    <article className="min-w-0 rounded-2xl border border-linha obs-card p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-bold leading-relaxed tracking-[0.02em] text-texto-suave">{label}</p>
        <span className={`rounded-lg p-2 ${tones[tone]}`}><Icon className="h-4 w-4" /></span>
      </div>
      <p className="mt-3 break-words text-xl font-extrabold tracking-tight text-texto tabular-nums sm:text-2xl">{valor}</p>
      <p className="mt-1 min-h-8 text-xs leading-relaxed text-texto-suave">{detalhe}</p>
    </article>
  );
}

function InsightFechamento({
  titulo,
  descricao,
  exemplo,
}: {
  titulo: string;
  descricao: string;
  exemplo?: string;
}) {
  return (
    <div className="rounded-xl border border-linha bg-superficie p-3">
      <h4 className="text-sm font-bold text-texto">{titulo}</h4>
      <p className="mt-1 text-xs leading-relaxed text-texto-suave">{descricao}</p>
      {exemplo && (
        <p className="mt-2 border-l-2 border-sucesso/30 pl-2 text-xs italic leading-relaxed text-texto-suave">
          {`“${exemplo.slice(0, 160)}${exemplo.length > 160 ? '…' : ''}”`}
        </p>
      )}
    </div>
  );
}

function EmptyRaioX({ texto }: { texto: string }) {
  return <p className="mt-4 rounded-xl border border-dashed border-linha p-4 text-center text-xs leading-relaxed text-texto-suave">{texto}</p>;
}

function ProgressoCard({
  titulo,
  valor,
  meta,
  tendencia,
  cor,
  icone: Icone,
  detalhe,
  percentual: valorPercentual = false,
  extraClass = '',
}: {
  titulo: string;
  valor: number;
  meta: number;
  tendencia: number[];
  cor: string;
  icone: LucideIcon;
  detalhe: string;
  percentual?: boolean;
  extraClass?: string;
}) {
  const maximo = Math.max(...tendencia, 1);
  const pontos = tendencia.map((item, indice) => ({
    x: tendencia.length > 1 ? indice / (tendencia.length - 1) * 240 : 120,
    y: 38 - item / maximo * 29,
  }));
  const linha = pontos.reduce((path, ponto, indice) => {
    if (!indice) return `M ${ponto.x} ${ponto.y}`;
    const anterior = pontos[indice - 1];
    const meio = (anterior.x + ponto.x) / 2;
    return `${path} C ${meio} ${anterior.y}, ${meio} ${ponto.y}, ${ponto.x} ${ponto.y}`;
  }, '');
  const area = `${linha} L 240 42 L 0 42 Z`;
  const proporcao = meta > 0 ? Math.min(100, valor / meta * 100) : 0;

  return (
    <article className="min-w-0 rounded-2xl border border-linha bg-superficie p-4 text-texto">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.02em] text-texto/85">{titulo}</p>
          <p className={`mt-2 text-2xl font-extrabold ${extraClass}`}>
            {valorPercentual ? `${valor.toFixed(1).replace('.', ',')}%` : FORMATADOR_NUMERO.format(valor)}
            {meta > 0 && <span className="ml-1 text-xs font-medium text-texto/85">/ {valorPercentual ? `${meta}%` : meta}</span>}
          </p>
        </div>
        <span className="rounded-xl border border-linha bg-superficie-suave p-2.5 text-texto"><Icone className="h-4 w-4" /></span>
      </div>
      <div className="mt-3 h-11">
        <svg viewBox="0 0 240 44" className="h-full w-full" aria-hidden="true">
          <motion.path d={area} fill={cor} fillOpacity=".15" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.3 }} />
          <motion.path d={linha} fill="none" stroke={cor} strokeWidth="2.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
        </svg>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-linha">
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${proporcao}%`, backgroundColor: cor }} />
      </div>
      <p className="mt-2 text-xs text-texto/85">{detalhe}</p>
    </article>
  );
}

function ResumoComercial({
  titulo,
  valor,
  detalhe,
  icon: Icone,
  positivo,
  children,
}: {
  titulo: string;
  valor: string;
  detalhe: string;
  icon: LucideIcon;
  positivo?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-linha obs-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">{titulo}</p>
          <p className="mt-2 truncate text-xl font-extrabold text-texto sm:text-2xl">{valor}</p>
          <p className={`mt-1 text-xs ${positivo === undefined ? 'text-texto-suave' : positivo ? 'text-sucesso' : 'text-alerta'}`}>{detalhe}</p>
          {children}
        </div>
        <span className="rounded-xl bg-superficie-suave p-2.5 text-sucesso"><Icone className="h-5 w-5" /></span>
      </div>
    </article>
  );
}

function OrigemDonut({
  dados,
  selecionada,
  ativa,
  codigoMoeda,
  onAtivar,
}: {
  dados: FatiaOrigem[];
  selecionada?: FatiaOrigem;
  ativa: OrigemLead | null;
  codigoMoeda: CodigoMoeda;
  onAtivar: (origem: OrigemLead | null) => void;
}) {
  const total = dados.reduce((soma, item) => soma + item.total, 0);
  const circunferencia = 2 * Math.PI * 58;
  const segmentos = dados.reduce<Array<{ item: FatiaOrigem; offset: number; tamanho: number }>>((anteriores, item) => {
    const anterior = anteriores[anteriores.length - 1];
    const offset = anterior ? anterior.offset + anterior.tamanho : 0;
    const tamanho = total ? item.total / total * circunferencia : 0;
    return [...anteriores, { item, offset, tamanho }];
  }, []);

  return (
    <div>
      <svg viewBox="0 0 180 180" className="mx-auto w-full max-w-[210px]" role="img" aria-label={`Distribuição por origem: ${total} leads e contratos`}>
        <circle cx="90" cy="90" r="58" fill="none" stroke="var(--linha)" strokeWidth="24" />
        {segmentos.map(({ item, offset, tamanho }) => (
          <circle
            key={item.origem}
            cx="90"
            cy="90"
            r="58"
            fill="none"
            stroke={item.cor}
            strokeWidth={ativa === item.origem ? 30 : 24}
            strokeDasharray={`${tamanho} ${Math.max(0, circunferencia - tamanho)}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 90 90)"
            className="cursor-pointer transition-all"
            role="button"
            tabIndex={item.total ? 0 : -1}
            aria-label={`${item.origem}: ${item.total} oportunidades, ${moeda(item.receita, codigoMoeda)} em vendas`}
            onMouseEnter={() => item.total && onAtivar(item.origem)}
            onFocus={() => item.total && onAtivar(item.origem)}
            onClick={() => item.total && onAtivar(item.origem)}
            onKeyDown={(event) => {
              if ((event.key === 'Enter' || event.key === ' ') && item.total) {
                event.preventDefault();
                onAtivar(item.origem);
              }
            }}
          >
            <title>{`${item.origem}: ${item.total} leads/contratos · conversão ${item.total ? (item.fechados / item.total * 100).toFixed(1) : '0'}% · ${moeda(item.receita, codigoMoeda)}`}</title>
          </circle>
        ))}
        <circle cx="90" cy="90" r="42" style={{ fill: 'var(--obs-card)' }} pointerEvents="none" />
        <text x="90" y="82" textAnchor="middle" fill="var(--texto-suave)" fontSize="9" fontWeight="700">{selecionada?.origem || 'TOTAL'}</text>
        <text x="90" y="104" textAnchor="middle" fill="var(--texto)" fontSize="20" fontWeight="800">{selecionada?.total ?? total}</text>
        {selecionada && <text x="90" y="118" textAnchor="middle" fill="var(--texto-suave)" fontSize="8">{moeda(selecionada.receita, codigoMoeda)}</text>}
      </svg>
      <div className="mt-1 space-y-1">
        {dados.map((item) => (
          <button
            type="button"
            key={item.origem}
            onMouseEnter={() => item.total && onAtivar(item.origem)}
            onFocus={() => item.total && onAtivar(item.origem)}
            onClick={() => item.total && onAtivar(item.origem)}
            className={`flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left ${ativa === item.origem ? 'bg-superficie' : 'hover:bg-superficie-suave'}`}
          >
            <i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.cor }} />
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-texto-suave">{item.origem}</span>
            <span className="text-xs font-bold text-texto">{item.total}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function RankingCard({ titulo, itens, maior, codigoMoeda }: { titulo: string; itens: ItemRanking[]; maior: number; codigoMoeda: CodigoMoeda }) {
  return (
    <article className="rounded-2xl border border-linha obs-card p-4 sm:p-5">
      <h2 className="text-lg font-bold text-texto">{titulo}</h2>
      <p className="mt-1 text-xs text-texto-suave">Ranking no período · volume e receita fechada.</p>
      {itens.length ? (
        <div className="mt-4 space-y-3">
          {itens.map((item, indice) => (
            <div key={item.nome}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 truncate font-semibold text-texto">{indice + 1}. {item.nome}</span>
                <span className="shrink-0 text-right text-texto-suave">{item.quantidade} · {moeda(item.receita, codigoMoeda)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-superficie-suave">
                <div className="h-full rounded-full bg-primaria transition-[width] duration-700" style={{ width: `${maior ? item.quantidade / maior * 100 : 0}%` }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-linha p-5 text-center text-xs text-texto-suave">Sem vendas neste período.</div>
      )}
    </article>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <JanelaNoTopo><div
      role="presentation"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="vendas-modal-titulo" className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-xl sm:rounded-3xl">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-linha px-4 py-4 sm:px-6">
          <h2 id="vendas-modal-titulo" className="text-lg font-bold text-texto">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-suave hover:text-texto"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 p-4 sm:p-6">{children}</div>
      </section>
    </div></JanelaNoTopo>
  );
}

function CampoModal({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-xs font-semibold text-texto">{label}</span>{children}</label>;
}
