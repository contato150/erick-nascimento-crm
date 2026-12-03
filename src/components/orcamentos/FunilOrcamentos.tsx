'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  Ban,
  CalendarDays,
  Check,
  ChevronDown,
  Link2,
  List,
  Clock,
  FileSignature,
  Inbox,
  KanbanSquare,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserX,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { AnimatedNumber, ObsidianModal } from '@/components/ui/MotionPrimitives';
import { CURVA, DURACAO, MOLA } from '@/components/ui/movimento';
import CaixaWhatsApp from '@/components/orcamentos/CaixaWhatsApp';
import { envioPeloCrmConfigurado, type PedidoConversa } from '@/lib/caixa-whatsapp';
import FollowUpsHoje from '@/components/orcamentos/FollowUpsHoje';
import { formatarMoeda, formatarDataLocal } from '@/lib/crm-format';
import {
  ETAPAS_FUNIL,
  MOTIVOS_PERDA_FUNIL,
  ORIGENS_FUNIL,
  atualizarOrcamentosEmMassa,
  buscarClientesExistentes,
  criarOrcamentoFunil,
  excluirOrcamentosFunil,
  type ClienteBusca,
  diasDesde,
  etapaDoStatus,
  excluirOrcamentoFunil,
  linkWhatsApp,
  listarOrcamentosFunil,
  mensagemFollowUp,
  followUpVencido,
  followUpsEnviados,
  moverOrcamentoFunil,
  type EtapaFunilId,
  type OrcamentoFunil,
} from '@/lib/funil-orcamentos';
import { listarEquipe } from '@/lib/crm-service';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { rascunhoDoOrcamento, situacaoContrato, type RascunhoContrato, type SituacaoContrato } from '@/lib/comunicacao-abas';
import type { TipoTrabalhoConfigurado } from '@/lib/crm-service';
import { listarCadastrosCliente, obterOuCriarCadastroCliente, urlCadastroCliente, type CadastroClienteCRM } from '@/lib/cadastro-cliente';

type Props = {
  onNotificar: (mensagem: string, erro?: boolean) => void;
  /** Abre o novo contrato já preenchido com os dados do orçamento. */
  onAbrirNovoContrato?: (rascunho?: RascunhoContrato) => void;
  /** Chamado depois de qualquer mudança, para o resto do CRM recarregar os leads. */
  onDadosAlterados?: () => void;
  contratos?: ContratoCRM[];
  financeiro?: LancamentoFinanceiroCRM[];
  onVerContrato?: (contratoId: string) => void;
  /** Abre os detalhes deste orçamento (pedido de outra aba). */
  orcamentoEmFoco?: { id: string; n: number } | null;
  /** Muda quando algo muda em outra aba ou dispositivo: o funil recarrega. */
  versaoDados?: number;
  origensOrcamento?: string[];
  tiposTrabalho?: TipoTrabalhoConfigurado[];
};

/** Situação do contrato ligado a cada orçamento (por id do orçamento). */
const SituacoesContext = createContext<Map<string, SituacaoContrato>>(new Map());
const CadastrosContext = createContext<{ mapa: Map<string, CadastroClienteCRM>; copiar: (item: OrcamentoFunil) => void }>({ mapa: new Map(), copiar: () => {} });

function mensagemCadastro(item: OrcamentoFunil, link: string) {
  const nome = (item.cliente_nome || '').split(' ')[0];
  return `Olá${nome ? `, ${nome}` : ''}! Para agilizar o seu atendimento, preencha seus dados neste link (leva 2 minutos): ${link}`;
}

const TONS: Record<string, { ponto: string; cabecalho: string; coluna: string; faixa: string }> = {
  zinc: { ponto: 'bg-zinc-400', cabecalho: 'text-zinc-100', coluna: 'border-white/[0.06]', faixa: 'bg-zinc-500/20' },
  sky: { ponto: 'bg-sky-400', cabecalho: 'text-sky-100', coluna: 'border-sky-400/10', faixa: 'bg-sky-500/20' },
  gold: { ponto: 'bg-[var(--obs-gold)]', cabecalho: 'text-gold-text', coluna: 'border-[var(--obs-gold-border)]', faixa: 'bg-[#d4af37]/15' },
  amber: { ponto: 'bg-amber-400', cabecalho: 'text-amber-100', coluna: 'border-amber-400/15', faixa: 'bg-amber-500/20' },
  emerald: { ponto: 'bg-emerald-400', cabecalho: 'text-emerald-100', coluna: 'border-emerald-400/20', faixa: 'bg-emerald-500/20' },
  coral: { ponto: 'bg-rose-400', cabecalho: 'text-rose-100', coluna: 'border-rose-400/15', faixa: 'bg-rose-500/20' },
};

const CLASS_INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';
const CLASS_BOTAO_PRIMARIO = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50';
const CLASS_BOTAO_SECUNDARIO = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-elevated px-4 text-sm font-semibold text-zinc-100 transition hover:border-white/20 active:scale-[0.98] disabled:opacity-50';

function ordenar(a: OrcamentoFunil, b: OrcamentoFunil) {
  const pa = Number(a.posicao) || 0;
  const pb = Number(b.posicao) || 0;
  if (pa !== pb) return pa - pb;
  return (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0);
}

function rotuloEtapa(id: EtapaFunilId) {
  return ETAPAS_FUNIL.find((etapa) => etapa.id === id)?.label || id;
}

export default function FunilOrcamentos({
  onNotificar, onAbrirNovoContrato, onDadosAlterados, contratos = [], financeiro = [], onVerContrato,
  orcamentoEmFoco = null, versaoDados = 0, origensOrcamento = [], tiposTrabalho = [],
}: Props) {
  const [orcamentos, setOrcamentos] = useState<OrcamentoFunil[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroOrigem, setFiltroOrigem] = useState('todas');
  const [painelFiltro, setPainelFiltro] = useState<null | 'data' | 'filtros'>(null);
  const [dataDe, setDataDe] = useState('');
  const [dataAte, setDataAte] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [filtroResp, setFiltroResp] = useState('todos');
  const [soBloqueados, setSoBloqueados] = useState(false);
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [perdaPendente, setPerdaPendente] = useState<OrcamentoFunil | null>(null);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_PERDA_FUNIL[0]);
  const [detalhe, setDetalhe] = useState<OrcamentoFunil | null>(null);
  const [novoAberto, setNovoAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [visao, setVisao] = useState<'funil' | 'lista' | 'whatsapp'>('funil');
  const [naoLidas, setNaoLidas] = useState(0);
  const [pedidoConversa, setPedidoConversa] = useState<PedidoConversa | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(() => new Set());
  const [equipeNomes, setEquipeNomes] = useState<string[]>([]);
  const [perdaEmMassa, setPerdaEmMassa] = useState(false);
  const [excluirEmMassa, setExcluirEmMassa] = useState(false);
  const [bloquearEmMassa, setBloquearEmMassa] = useState(false);
  const [trabalhandoEmMassa, setTrabalhandoEmMassa] = useState(false);

  const [agora, setAgora] = useState(() => Date.now());
  const [focoAplicado, setFocoAplicado] = useState(0);
  if (orcamentoEmFoco && orcamentoEmFoco.n !== focoAplicado) {
    const alvo = orcamentos.find((o) => o.id === orcamentoEmFoco.id);
    if (alvo) {
      setFocoAplicado(orcamentoEmFoco.n);
      setDetalhe(alvo);
      setVisao('funil');
    }
  }
  const [followUpsAberto, setFollowUpsAberto] = useState(false);
  const [envioPeloCrm, setEnvioPeloCrm] = useState(false);
  const [cadastros, setCadastros] = useState<Map<string, CadastroClienteCRM>>(() => new Map());

  const buscarDados = useCallback(async () => {
    try {
      const [lista, cads] = await Promise.all([listarOrcamentosFunil(), listarCadastrosCliente()]);
      setOrcamentos(lista);
      setCadastros(new Map(cads.map((c) => [c.lead_id, c])));
      setErroCarga(null);
    } catch (erro) {
      setErroCarga(erro instanceof Error ? erro.message : 'Erro ao carregar os orçamentos.');
    } finally {
      setAgora(Date.now());
      setCarregando(false);
    }
  }, []);

  const carregar = useCallback(() => {
    setCarregando(true);
    void buscarDados();
  }, [buscarDados]);
  const recarregarSilencioso = useCallback(() => { void buscarDados(); }, [buscarDados]);

  const copiarCadastro = useCallback(async (item: OrcamentoFunil) => {
    try {
      const cad = await obterOuCriarCadastroCliente(item.id);
      const link = urlCadastroCliente(cad.token);
      let copiou = true;
      try { await navigator.clipboard.writeText(link); } catch { copiou = false; }
      onNotificar(copiou ? 'Link de cadastro copiado. Cole no WhatsApp do cliente.' : `Link gerado: ${link}`);
      void buscarDados();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível gerar o link.', true);
    }
  }, [onNotificar, buscarDados]);

  // Algo mudou em outra aba (contrato assinado, cancelado...): recarrega o funil.
  const versaoVista = useRef(versaoDados);
  useEffect(() => {
    if (versaoVista.current === versaoDados) return;
    versaoVista.current = versaoDados;
    void buscarDados();
  }, [versaoDados, buscarDados]);

  const situacoes = useMemo(() => {
    const mapa = new Map<string, SituacaoContrato>();
    const porId = new Map(contratos.map((c) => [c.id, c]));
    for (const contrato of contratos) {
      if (contrato.orcamento_id) mapa.set(contrato.orcamento_id, situacaoContrato(contrato, financeiro));
    }
    for (const item of orcamentos) {
      const contrato = item.contrato_id ? porId.get(item.contrato_id) : undefined;
      if (contrato && !mapa.has(item.id)) mapa.set(item.id, situacaoContrato(contrato, financeiro));
    }
    return mapa;
  }, [contratos, financeiro, orcamentos]);

  useEffect(() => {
    let ativo = true;
    listarOrcamentosFunil()
      .then((lista) => { if (ativo) setOrcamentos(lista); })
      .catch((erro) => { if (ativo) setErroCarga(erro instanceof Error ? erro.message : 'Erro ao carregar os orçamentos.'); })
      .finally(() => { if (ativo) { setAgora(Date.now()); setCarregando(false); } });
    void envioPeloCrmConfigurado().then((ok) => { if (ativo) setEnvioPeloCrm(ok); });
    return () => { ativo = false; };
  }, []);

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return orcamentos.filter((item) => {
      if (filtroOrigem !== 'todas' && (item.origem || 'Outro') !== filtroOrigem) return false;
      if (filtroTipo !== 'todos' && (item.tipo_trabalho || '') !== filtroTipo) return false;
      if (filtroResp !== 'todos' && (item.responsavel || '') !== filtroResp) return false;
      if (soBloqueados && !item.bloqueado) return false;
      const criado = (item.created_at || '').slice(0, 10);
      if (dataDe && criado < dataDe) return false;
      if (dataAte && criado > dataAte) return false;
      if (!termo) return true;
      return (
        item.cliente_nome.toLowerCase().includes(termo) ||
        (item.tipo_trabalho || '').toLowerCase().includes(termo) ||
        (digitos.length >= 3 && item.cliente_telefone.replace(/\D/g, '').includes(digitos))
      );
    });
  }, [orcamentos, busca, filtroOrigem, filtroTipo, filtroResp, soBloqueados, dataDe, dataAte]);

  const colunas = useMemo(() => {
    const mapa = new Map<EtapaFunilId, OrcamentoFunil[]>(ETAPAS_FUNIL.map((etapa) => [etapa.id, []]));
    for (const item of filtrados) mapa.get(etapaDoStatus(item.status))?.push(item);
    for (const lista of mapa.values()) lista.sort(ordenar);
    return mapa;
  }, [filtrados]);

  const resumo = useMemo(() => {
    const abertos = orcamentos.filter((item) => !['fechado', 'perdido'].includes(etapaDoStatus(item.status)));
    const followUpHoje = abertos.filter((item) => followUpVencido(item, agora)).length;
    return {
      total: orcamentos.length,
      abertos: abertos.length,
      valorAberto: abertos.reduce((soma, item) => soma + (Number(item.valor_estimado) || 0), 0),
      followUpHoje,
    };
  }, [orcamentos, agora]);

  const followUpsVencidos = useMemo(() => orcamentos.filter((item) => followUpVencido(item, agora)), [orcamentos, agora]);

  const atualizarItem = useCallback((salvo: OrcamentoFunil) => {
    setOrcamentos((lista) => lista.map((o) => (o.id === salvo.id ? { ...o, ...salvo } : o)));
    setAgora(Date.now());
    onDadosAlterados?.();
  }, [onDadosAlterados]);

  const origens = useMemo(() => {
    const conjunto = new Set<string>(origensOrcamento.length ? origensOrcamento : ORIGENS_FUNIL);
    for (const item of orcamentos) if (item.origem) conjunto.add(item.origem);
    return Array.from(conjunto);
  }, [orcamentos, origensOrcamento]);

  const mover = useCallback(async (item: OrcamentoFunil, etapa: EtapaFunilId, motivoPerda?: string) => {
    const atual = etapaDoStatus(item.status);
    if (atual === etapa) return;
    const destino = colunas.get(etapa) || [];
    const posicao = destino.length ? (Number(destino[0].posicao) || 0) - 1 : 0;
    const anterior = orcamentos;
    setOrcamentos((lista) => lista.map((o) => o.id === item.id
      ? { ...o, status: etapa, posicao, motivo_perda: etapa === 'perdido' ? motivoPerda : null, etapa_desde: new Date().toISOString() }
      : o));
    try {
      const salvo = await moverOrcamentoFunil(item.id, etapa, { posicao, motivoPerda });
      setOrcamentos((lista) => lista.map((o) => (o.id === item.id ? { ...o, ...salvo, valor_estimado: Number(salvo.valor_estimado) || 0 } : o)));
      onDadosAlterados?.();
      if (etapa === 'fechado') onNotificar(item.contrato_id ? `${item.cliente_nome} foi para Contrato fechado.` : `${item.cliente_nome} foi para Contrato fechado. Abra o card e toque em "Criar contrato": os dados já vão preenchidos.`);
      else if (etapa === 'follow_up') onNotificar(`${item.cliente_nome} está em Follow-up. Lembrete em 2 dias.`);
      else onNotificar(`${item.cliente_nome} movido para ${rotuloEtapa(etapa)}.`);
    } catch (erro) {
      setOrcamentos(anterior);
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível mover o orçamento.', true);
    }
  }, [colunas, orcamentos, onDadosAlterados, onNotificar]);

  const pedirMovimento = useCallback((item: OrcamentoFunil, etapa: EtapaFunilId) => {
    if (etapa === 'perdido') {
      setMotivo(MOTIVOS_PERDA_FUNIL[0]);
      setPerdaPendente(item);
      return;
    }
    void mover(item, etapa);
  }, [mover]);

  const aoComecarArrastar = (evento: DragStartEvent) => setArrastandoId(String(evento.active.id));

  const aoSoltar = (evento: DragEndEvent) => {
    setArrastandoId(null);
    const destino = evento.over?.id as EtapaFunilId | undefined;
    const item = orcamentos.find((o) => o.id === evento.active.id);
    if (!destino || !item) return;
    pedirMovimento(item, destino);
  };

  const confirmarPerda = async () => {
    if (!perdaPendente) return;
    const item = perdaPendente;
    setPerdaPendente(null);
    setDetalhe(null);
    await mover(item, 'perdido', motivo);
  };

  const excluir = async (item: OrcamentoFunil) => {
    if (!window.confirm(`Excluir o orçamento de ${item.cliente_nome}? Isso não pode ser desfeito.`)) return;
    try {
      await excluirOrcamentoFunil(item.id);
      setOrcamentos((lista) => lista.filter((o) => o.id !== item.id));
      setDetalhe(null);
      onDadosAlterados?.();
      onNotificar('Orçamento excluído.');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível excluir.', true);
    }
  };

  // ---- Ações em massa -------------------------------------------------------
  useEffect(() => {
    let ativo = true;
    listarEquipe()
      .then((lista) => { if (ativo) setEquipeNomes(lista.filter((m) => m.ativo).map((m) => m.nome)); })
      .catch(() => { /* sem equipe cadastrada: a lista de responsáveis fica vazia */ });
    return () => { ativo = false; };
  }, []);

  const selecionadosItens = useMemo(() => orcamentos.filter((o) => selecionados.has(o.id)), [orcamentos, selecionados]);

  const alternarSelecao = useCallback((id: string) => {
    setSelecionados((anterior) => {
      const novo = new Set(anterior);
      if (novo.has(id)) novo.delete(id); else novo.add(id);
      return novo;
    });
  }, []);

  const alternarColuna = useCallback((ids: string[]) => {
    setSelecionados((anterior) => {
      const novo = new Set(anterior);
      const todos = ids.length > 0 && ids.every((id) => novo.has(id));
      for (const id of ids) { if (todos) novo.delete(id); else novo.add(id); }
      return novo;
    });
  }, []);

  const limparSelecao = useCallback(() => setSelecionados(new Set()), []);

  const moverEmMassa = async (etapa: EtapaFunilId, motivoPerda?: string) => {
    const itens = selecionadosItens.filter((item) => etapaDoStatus(item.status) !== etapa);
    if (!itens.length) { onNotificar('Esses orçamentos já estão nessa etapa.'); return; }
    setTrabalhandoEmMassa(true);
    const resultados = await Promise.allSettled(itens.map((item) => moverOrcamentoFunil(item.id, etapa, { motivoPerda })));
    const salvos = new Map<string, OrcamentoFunil>();
    resultados.forEach((resultado, indice) => { if (resultado.status === 'fulfilled') salvos.set(itens[indice].id, resultado.value); });
    setOrcamentos((lista) => lista.map((o) => {
      const novo = salvos.get(o.id);
      return novo ? { ...o, ...novo, valor_estimado: Number(novo.valor_estimado) || 0 } : o;
    }));
    setAgora(Date.now());
    setTrabalhandoEmMassa(false);
    onDadosAlterados?.();
    const falhas = itens.length - salvos.size;
    if (falhas) onNotificar(`${salvos.size} movidos e ${falhas} com erro. Tente de novo nos que sobraram.`, true);
    else onNotificar(`${salvos.size} ${salvos.size === 1 ? 'orçamento movido' : 'orçamentos movidos'} para ${rotuloEtapa(etapa)}.`);
    limparSelecao();
  };

  const pedirMoverEmMassa = (etapa: EtapaFunilId) => {
    if (etapa === 'perdido') { setMotivo(MOTIVOS_PERDA_FUNIL[0]); setPerdaEmMassa(true); return; }
    void moverEmMassa(etapa);
  };

  const atualizarCampoEmMassa = async (campos: { origem?: string; tipo_trabalho?: string; responsavel?: string }, texto: string) => {
    const ids = selecionadosItens.map((o) => o.id);
    setTrabalhandoEmMassa(true);
    try {
      await atualizarOrcamentosEmMassa(ids, campos);
      setOrcamentos((lista) => lista.map((o) => (ids.includes(o.id) ? { ...o, ...campos } : o)));
      onDadosAlterados?.();
      onNotificar(`${ids.length} ${ids.length === 1 ? 'orçamento atualizado' : 'orçamentos atualizados'}: ${texto}.`);
      limparSelecao();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível atualizar.', true);
    } finally {
      setTrabalhandoEmMassa(false);
    }
  };

  const confirmarExclusaoEmMassa = async () => {
    const ids = selecionadosItens.map((o) => o.id);
    setExcluirEmMassa(false);
    setTrabalhandoEmMassa(true);
    try {
      await excluirOrcamentosFunil(ids);
      setOrcamentos((lista) => lista.filter((o) => !ids.includes(o.id)));
      onDadosAlterados?.();
      onNotificar(`${ids.length} ${ids.length === 1 ? 'orçamento excluído' : 'orçamentos excluídos'}.`);
      limparSelecao();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível excluir.', true);
    } finally {
      setTrabalhandoEmMassa(false);
    }
  };

  const confirmarBloqueioEmMassa = async () => {
    const ids = selecionadosItens.map((o) => o.id);
    setBloquearEmMassa(false);
    try {
      await atualizarOrcamentosEmMassa(ids, { bloqueado: true });
      setOrcamentos((lista) => lista.map((o) => (ids.includes(o.id) ? { ...o, bloqueado: true } : o)));
      await moverEmMassa('perdido', 'Contato bloqueado');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível bloquear.', true);
    }
  };

  const arrastando = arrastandoId ? orcamentos.find((o) => o.id === arrastandoId) || null : null;

  return (
    <div className="space-y-5 text-zinc-50 sm:space-y-6">
      <section className="obs-hero rounded-3xl p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-200">
              <Inbox className="h-4 w-4" /> Funil de vendas
            </p>
            <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Orçamentos
              <span className="obs-gold-badge rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums">{resumo.total}</span>
            </h1>
            <p className="mt-2 text-sm text-zinc-300">Arraste cada orçamento pelas etapas, do primeiro contato até o contrato.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Indicador rotulo="Em aberto" valor={String(resumo.abertos)} />
            <Indicador rotulo="Valor em aberto" valor={formatarMoeda(resumo.valorAberto)} destaque />
            <button type="button" onClick={() => setFollowUpsAberto(true)} className="text-left transition hover:brightness-125" aria-label="Ver follow-ups de hoje">
              <Indicador rotulo="Follow-up hoje" valor={String(resumo.followUpHoje)} alerta={resumo.followUpHoje > 0} />
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Buscar orçamento</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, telefone ou tipo" className={`${CLASS_INPUT} pl-9`} />
          </label>
          <label className="sm:w-48">
            <span className="sr-only">Filtrar por origem</span>
            <select value={filtroOrigem} onChange={(e) => setFiltroOrigem(e.target.value)} className={CLASS_INPUT}>
              <option value="todas">Todas as origens</option>
              {origens.map((origem) => <option key={origem} value={origem}>{origem}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => setPainelFiltro((p) => (p === 'data' ? null : 'data'))} aria-expanded={painelFiltro === 'data'} className={`${CLASS_BOTAO_SECUNDARIO} ${dataDe || dataAte ? 'border-emerald-400/50 text-emerald-200' : ''}`}>
            <CalendarDays className="h-4 w-4" /> Data
          </button>
          <button type="button" onClick={() => setPainelFiltro((p) => (p === 'filtros' ? null : 'filtros'))} aria-expanded={painelFiltro === 'filtros'} className={`${CLASS_BOTAO_SECUNDARIO} ${filtroTipo !== 'todos' || filtroResp !== 'todos' || soBloqueados ? 'border-emerald-400/50 text-emerald-200' : ''}`}>
            <List className="h-4 w-4" /> Filtros
          </button>
          <button type="button" onClick={carregar} className={CLASS_BOTAO_SECUNDARIO} aria-label="Atualizar orçamentos">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => setNovoAberto(true)} className={CLASS_BOTAO_PRIMARIO}>
            <Plus className="h-4 w-4" /> Novo orçamento
          </button>
        </div>
        {painelFiltro && (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-white/[0.1] bg-black/25 p-3">
            {painelFiltro === 'data' ? (
              <>
                <label className="grid gap-1 text-[11px] font-bold uppercase tracking-wide text-zinc-400">De
                  <input type="date" value={dataDe} onChange={(e) => setDataDe(e.target.value)} className={CLASS_INPUT} />
                </label>
                <label className="grid gap-1 text-[11px] font-bold uppercase tracking-wide text-zinc-400">Até
                  <input type="date" value={dataAte} onChange={(e) => setDataAte(e.target.value)} className={CLASS_INPUT} />
                </label>
                <button type="button" onClick={() => { setDataDe(''); setDataAte(''); }} className={CLASS_BOTAO_SECUNDARIO}>Limpar datas</button>
              </>
            ) : (
              <>
                <label className="grid gap-1 text-[11px] font-bold uppercase tracking-wide text-zinc-400">Tipo de trabalho
                  <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={CLASS_INPUT}>
                    <option value="todos">Todos</option>
                    {tiposTrabalho.map((t) => <option key={t.nome} value={t.nome}>{t.nome}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-[11px] font-bold uppercase tracking-wide text-zinc-400">Responsável
                  <select value={filtroResp} onChange={(e) => setFiltroResp(e.target.value)} className={CLASS_INPUT}>
                    <option value="todos">Todos</option>
                    {equipeNomes.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-200">
                  <input type="checkbox" checked={soBloqueados} onChange={(e) => setSoBloqueados(e.target.checked)} className="h-4 w-4 accent-rose-400" /> Só bloqueados
                </label>
                <button type="button" onClick={() => { setFiltroTipo('todos'); setFiltroResp('todos'); setSoBloqueados(false); }} className={CLASS_BOTAO_SECUNDARIO}>Limpar filtros</button>
              </>
            )}
          </div>
        )}
      </section>

      <div role="tablist" aria-label="Modo de visualização" className="inline-flex rounded-2xl border border-white/[0.08] bg-card p-1">
        <button type="button" role="tab" aria-selected={visao === 'funil'} onClick={() => setVisao('funil')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${visao === 'funil' ? 'bg-emerald-500/15 text-emerald-100' : 'text-zinc-400 hover:text-zinc-100'}`}>
          <KanbanSquare className="h-4 w-4" /> Kanban
        </button>
        <button type="button" role="tab" aria-selected={visao === 'lista'} onClick={() => setVisao('lista')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${visao === 'lista' ? 'bg-emerald-500/15 text-emerald-100' : 'text-zinc-400 hover:text-zinc-100'}`}>
          <List className="h-4 w-4" /> Ver todos
        </button>
        <button type="button" role="tab" aria-selected={visao === 'whatsapp'} onClick={() => setVisao('whatsapp')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${visao === 'whatsapp' ? 'bg-emerald-500/15 text-emerald-100' : 'text-zinc-400 hover:text-zinc-100'}`}>
          <MessageCircle className="h-4 w-4" /> WhatsApp
          {naoLidas > 0 && <span className="rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-zinc-950">{naoLidas}</span>}
        </button>
      </div>

      {followUpsVencidos.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/[0.08] px-4 py-3">
          <Send className="h-4 w-4 shrink-0 text-amber-300" />
          <p className="min-w-0 flex-1 text-sm text-amber-100">
            <strong>{followUpsVencidos.length} {followUpsVencidos.length === 1 ? 'cliente precisa' : 'clientes precisam'} de follow-up hoje.</strong>{' '}
            A mensagem já está pronta.
          </p>
          <button type="button" onClick={() => setFollowUpsAberto(true)} className="inline-flex min-h-9 items-center rounded-xl bg-amber-400 px-3 text-xs font-bold text-zinc-950 hover:bg-amber-300">
            Fazer agora
          </button>
        </div>
      )}

      {erroCarga && (
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
          {erroCarga}
        </div>
      )}

      <div className={visao === 'whatsapp' ? '' : 'hidden'}>
        <CaixaWhatsApp
          orcamentos={orcamentos}
          onMover={pedirMovimento}
          onNotificar={onNotificar}
          onRecarregarOrcamentos={recarregarSilencioso}
          onNaoLidas={setNaoLidas}
          pedidoConversa={pedidoConversa}
        />
      </div>

      <SituacoesContext.Provider value={situacoes}>
      <CadastrosContext.Provider value={{ mapa: cadastros, copiar: copiarCadastro }}>
      {visao === 'lista' && (
        <ListaOrcamentos
          itens={[...filtrados].sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0))}
          selecionados={selecionados}
          onSelecionar={alternarSelecao}
          onSelecionarTodos={alternarColuna}
          onAbrir={setDetalhe}
        />
      )}
      {visao === 'funil' && <DndContext sensors={sensores} onDragStart={aoComecarArrastar} onDragEnd={aoSoltar} onDragCancel={() => setArrastandoId(null)}>
        <LayoutGroup id="funil">
        <motion.div layoutScroll className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex min-w-full gap-3 lg:grid lg:min-w-0 lg:grid-cols-6 lg:gap-2">
            {ETAPAS_FUNIL.map((etapa) => (
              <Coluna
                key={etapa.id}
                id={etapa.id}
                titulo={etapa.label}
                descricao={etapa.descricao}
                tom={etapa.tom}
                itens={colunas.get(etapa.id) || []}
                carregando={carregando}
                agora={agora}
                onAbrir={setDetalhe}
                onMover={pedirMovimento}
                selecionados={selecionados}
                onSelecionar={alternarSelecao}
                onSelecionarColuna={alternarColuna}
              />
            ))}
          </div>
        </motion.div>
        </LayoutGroup>
        <DragOverlay dropAnimation={null}>
          {arrastando ? <Cartao item={arrastando} agora={agora} sobreposto /> : null}
        </DragOverlay>
      </DndContext>}
      </CadastrosContext.Provider>
      </SituacoesContext.Provider>

      {/* Barra de ações em massa */}
      <AnimatePresence>
        {(visao === 'funil' || visao === 'lista') && selecionadosItens.length > 0 && (
          <BarraAcoesEmMassa
            total={selecionadosItens.length}
            ocupado={trabalhandoEmMassa}
            origens={origens}
            tipos={tiposTrabalho.map((t) => t.nome).filter(Boolean)}
            equipe={equipeNomes}
            onLimpar={limparSelecao}
            onExcluir={() => setExcluirEmMassa(true)}
            onBloquear={() => setBloquearEmMassa(true)}
            onMover={pedirMoverEmMassa}
            onResponsavel={(nome) => void atualizarCampoEmMassa({ responsavel: nome }, nome ? `responsável ${nome}` : 'sem responsável')}
            onOrigem={(origem) => void atualizarCampoEmMassa({ origem }, `origem ${origem}`)}
            onTipo={(tipo) => void atualizarCampoEmMassa({ tipo_trabalho: tipo }, `tipo ${tipo}`)}
          />
        )}
      </AnimatePresence>

      <ObsidianModal
        open={perdaEmMassa}
        onClose={() => setPerdaEmMassa(false)}
        title="Por que não fechou?"
        description={`${selecionadosItens.length} ${selecionadosItens.length === 1 ? 'orçamento' : 'orçamentos'} vão para Não fechado`}
        footer={(
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPerdaEmMassa(false)} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
            <button type="button" onClick={() => { setPerdaEmMassa(false); void moverEmMassa('perdido', motivo); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white transition hover:bg-rose-400">
              <Ban className="h-4 w-4" /> Marcar como não fechado
            </button>
          </div>
        )}
      >
        <div className="grid gap-2">
          {MOTIVOS_PERDA_FUNIL.map((opcao) => (
            <label key={opcao} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm transition ${motivo === opcao ? 'border-rose-400/50 bg-rose-500/10 text-white' : 'border-white/[0.08] text-zinc-300 hover:border-white/20'}`}>
              <input type="radio" name="motivo-perda-massa" value={opcao} checked={motivo === opcao} onChange={() => setMotivo(opcao)} className="accent-rose-500" />
              {opcao}
            </label>
          ))}
        </div>
      </ObsidianModal>

      <ObsidianModal
        open={excluirEmMassa}
        onClose={() => setExcluirEmMassa(false)}
        title="Confirmar ação"
        footer={(
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExcluirEmMassa(false)} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
            <button type="button" onClick={() => void confirmarExclusaoEmMassa()} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-5 text-sm font-bold text-white transition hover:bg-rose-500">Confirmar</button>
          </div>
        )}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-300"><Trash2 className="h-5 w-5" /></span>
          <p className="pt-1 text-sm text-zinc-200">Tem certeza que deseja excluir {selecionadosItens.length} orçamento(s)? Isso não pode ser desfeito. As conversas de WhatsApp continuam guardadas.</p>
        </div>
      </ObsidianModal>

      <ObsidianModal
        open={bloquearEmMassa}
        onClose={() => setBloquearEmMassa(false)}
        title="Confirmar ação"
        footer={(
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBloquearEmMassa(false)} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
            <button type="button" onClick={() => void confirmarBloqueioEmMassa()} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-5 text-sm font-bold text-white transition hover:bg-rose-500">Confirmar</button>
          </div>
        )}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-300"><Ban className="h-5 w-5" /></span>
          <p className="pt-1 text-sm text-zinc-200">Tem certeza que deseja bloquear {selecionadosItens.length} contato(s)? Os cartões vão para Não fechados, com o motivo Contato bloqueado. Você pode mover de volta quando quiser.</p>
        </div>
      </ObsidianModal>

      {/* Motivo de perda */}
      <ObsidianModal
        open={Boolean(perdaPendente)}
        onClose={() => setPerdaPendente(null)}
        title="Por que não fechou?"
        description={perdaPendente ? `Orçamento de ${perdaPendente.cliente_nome}` : undefined}
        footer={(
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPerdaPendente(null)} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
            <button type="button" onClick={() => void confirmarPerda()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white transition hover:bg-rose-400">
              <Ban className="h-4 w-4" /> Marcar como não fechado
            </button>
          </div>
        )}
      >
        <div className="grid gap-2">
          {MOTIVOS_PERDA_FUNIL.map((opcao) => (
            <label key={opcao} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm transition ${motivo === opcao ? 'border-rose-400/50 bg-rose-500/10 text-white' : 'border-white/[0.08] text-zinc-300 hover:border-white/20'}`}>
              <input type="radio" name="motivo-perda" value={opcao} checked={motivo === opcao} onChange={() => setMotivo(opcao)} className="accent-rose-500" />
              {opcao}
            </label>
          ))}
        </div>
      </ObsidianModal>

      {/* Detalhe do orçamento */}
      <ObsidianModal
        open={Boolean(detalhe)}
        onClose={() => setDetalhe(null)}
        title={detalhe?.cliente_nome}
        description={detalhe ? `${detalhe.tipo_trabalho || 'Sem tipo'} · ${detalhe.origem || 'Outro'}` : undefined}
      >
        {detalhe && (
          <DetalheOrcamento
            item={orcamentos.find((o) => o.id === detalhe.id) || detalhe}
            onMover={(etapa) => {
              const atual = orcamentos.find((o) => o.id === detalhe.id) || detalhe;
              if (etapa !== 'perdido') setDetalhe(null);
              pedirMovimento(atual, etapa);
            }}
            onExcluir={() => void excluir(detalhe)}
            onConversar={detalhe.cliente_telefone ? () => {
              setPedidoConversa({ id: Date.now(), telefone: detalhe.cliente_telefone || '', nome: detalhe.cliente_nome || '', leadId: detalhe.id });
              setDetalhe(null);
              setVisao('whatsapp');
            } : undefined}
            onCriarContrato={onAbrirNovoContrato ? () => {
              const atual = orcamentos.find((o) => o.id === detalhe.id) || detalhe;
              setDetalhe(null);
              onAbrirNovoContrato(rascunhoDoOrcamento(atual, cadastros.get(atual.id)?.preenchido_em ? cadastros.get(atual.id)?.dados : null));
            } : undefined}
            situacao={situacoes.get(detalhe.id)}
            onVerContrato={onVerContrato ? (id) => { setDetalhe(null); onVerContrato(id); } : undefined}
            cadastro={cadastros.get(detalhe.id) || null}
            onGerarCadastro={() => void copiarCadastro(detalhe)}
            contratoId={(orcamentos.find((o) => o.id === detalhe.id) || detalhe).contrato_id || contratos.find((c) => c.orcamento_id === detalhe.id)?.id || null}
          />
        )}
      </ObsidianModal>

      {/* Follow-ups de hoje */}
      <FollowUpsHoje
        aberto={followUpsAberto}
        onFechar={() => setFollowUpsAberto(false)}
        itens={followUpsVencidos}
        agora={agora}
        envioPeloCrm={envioPeloCrm}
        onAtualizado={atualizarItem}
        onEncerrar={(item) => { setFollowUpsAberto(false); pedirMovimento(item, 'perdido'); }}
        onNotificar={onNotificar}
      />

      {/* Novo orçamento */}
      {novoAberto && <NovoOrcamentoModal
        aberto
        salvando={salvando}
        origens={origens}
        tiposTrabalho={tiposTrabalho.map((tipo) => tipo.nome)}
        onFechar={() => setNovoAberto(false)}
        onSalvar={async (dados) => {
          setSalvando(true);
          try {
            const novo = await criarOrcamentoFunil(dados);
            setOrcamentos((lista) => [{ ...novo, valor_estimado: Number(novo.valor_estimado) || 0 }, ...lista]);
            setNovoAberto(false);
            onDadosAlterados?.();
            onNotificar('Orçamento criado em Novos orçamentos.');
          } catch (erro) {
            onNotificar(erro instanceof Error ? erro.message : 'Não foi possível criar o orçamento.', true);
          } finally {
            setSalvando(false);
          }
        }}
      />}
    </div>
  );
}

function ListaOrcamentos({
  itens, selecionados, onSelecionar, onSelecionarTodos, onAbrir,
}: {
  itens: OrcamentoFunil[];
  selecionados: Set<string>;
  onSelecionar: (id: string) => void;
  onSelecionarTodos: (ids: string[]) => void;
  onAbrir: (item: OrcamentoFunil) => void;
}) {
  const ids = itens.map((i) => i.id);
  const marcados = ids.filter((id) => selecionados.has(id)).length;
  if (!itens.length) {
    return <p className="rounded-2xl border border-dashed border-white/[0.12] bg-card/60 p-8 text-center text-sm text-zinc-400">Nenhum orçamento encontrado.</p>;
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-card/60">
      <div className="hidden grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_6rem] items-center gap-3 border-b border-white/[0.08] bg-white/[0.03] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-zinc-400 md:grid">
        <CaixaSelecao marcada={marcados === ids.length} parcial={marcados > 0 && marcados < ids.length} rotulo="Selecionar todos" onAlternar={() => onSelecionarTodos(ids)} />
        <span>Cliente</span><span>Tipo · Origem</span><span>Etapa</span><span>Responsável</span><span className="text-right">Valor</span>
      </div>
      <ul>
        {itens.map((item) => {
          const etapa = etapaDoStatus(item.status);
          const tom = TONS[ETAPAS_FUNIL.find((e) => e.id === etapa)?.tom || 'zinc'] || TONS.zinc;
          return (
            <li key={item.id} className={`grid cursor-pointer grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.05] px-4 py-3 text-sm transition last:border-0 hover:bg-white/[0.04] md:grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_6rem] ${selecionados.has(item.id) ? 'bg-emerald-500/[0.07]' : ''}`} onClick={() => onAbrir(item)}>
              <CaixaSelecao marcada={selecionados.has(item.id)} rotulo={`Selecionar ${item.cliente_nome}`} onAlternar={() => onSelecionar(item.id)} />
              <span className="min-w-0">
                <span className="block truncate font-bold text-white">{item.cliente_nome || item.cliente_telefone}</span>
                <span className="block truncate text-xs text-zinc-400 md:hidden">{item.tipo_trabalho || 'Sem tipo'} · {item.origem || 'Outro'}</span>
              </span>
              <span className="hidden min-w-0 truncate text-xs text-zinc-400 md:block">{item.tipo_trabalho || 'Sem tipo'} · <span className="font-semibold text-sky-300">{item.origem || 'Outro'}</span></span>
              <span className="hidden md:block"><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${tom.faixa} ${tom.cabecalho}`}><span className={`h-1.5 w-1.5 rounded-full ${tom.ponto}`} />{rotuloEtapa(etapa)}</span></span>
              <span className="hidden truncate text-xs text-zinc-300 md:block">{item.responsavel || '—'}</span>
              <span className="text-right text-xs font-bold tabular-nums text-gold-text">{Number(item.valor_estimado) > 0 ? formatarMoeda(item.valor_estimado) : '—'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Indicador({ rotulo, valor, destaque, alerta }: { rotulo: string; valor: string; destaque?: boolean; alerta?: boolean }) {
  return (
    <div className="obs-card rounded-2xl border px-3 py-2.5 sm:px-4">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 sm:text-[11px]">{rotulo}</p>
      <p className={`mt-1 truncate text-sm font-bold tabular-nums sm:text-lg ${alerta ? 'text-amber-300' : destaque ? 'text-gold-text' : 'text-white'}`}>{valor}</p>
    </div>
  );
}

function Coluna({
  id, titulo, tom, itens, carregando, agora, onAbrir, onMover, selecionados, onSelecionar, onSelecionarColuna,
}: {
  selecionados: Set<string>;
  onSelecionar: (id: string) => void;
  onSelecionarColuna: (ids: string[]) => void;
  id: EtapaFunilId;
  titulo: string;
  descricao: string;
  tom: string;
  itens: OrcamentoFunil[];
  carregando: boolean;
  agora: number;
  onAbrir: (item: OrcamentoFunil) => void;
  onMover: (item: OrcamentoFunil, etapa: EtapaFunilId) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const estilo = TONS[tom] || TONS.zinc;
  const soma = itens.reduce((total, item) => total + (Number(item.valor_estimado) || 0), 0);
  const idsColuna = itens.map((item) => item.id);
  const qtdSelecionada = idsColuna.filter((itemId) => selecionados.has(itemId)).length;
  const colunaMarcada = idsColuna.length > 0 && qtdSelecionada === idsColuna.length;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${titulo}: ${itens.length} orçamentos`}
      className={`flex w-[82vw] max-w-[340px] shrink-0 flex-col gap-1.5 transition-[background-color,box-shadow,transform] duration-200 sm:w-[310px] lg:w-auto lg:min-w-0 lg:max-w-none lg:h-[calc(100dvh-330px)] lg:min-h-[420px] ${estilo.coluna} ${isOver ? 'scale-[1.01] bg-emerald-500/[0.07] ring-2 ring-emerald-400/50 shadow-[0_0_32px_-8px_rgba(16,185,129,0.45)]' : ''}`}
    >
      <header
        className={`rounded-t-xl border border-white/[0.08] px-3 pb-2.5 pt-3 pr-7 ${estilo.faixa}`}
        style={{ clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)' }}
      >
        <h2 className={`flex items-center gap-2 text-sm font-bold ${estilo.cabecalho}`}>
          <CaixaSelecao marcada={colunaMarcada} parcial={qtdSelecionada > 0 && !colunaMarcada} desabilitada={idsColuna.length === 0} rotulo={`Selecionar todos de ${titulo}`} onAlternar={() => onSelecionarColuna(idsColuna)} />
          <span className={`h-2 w-2 shrink-0 rounded-full ${estilo.ponto}`} />
          <span className="min-w-0 break-words leading-tight">{titulo}</span>
        </h2>
        <p className="mt-1 flex items-center gap-1.5 pl-7 text-[11px] text-zinc-300">
          <span><AnimatedNumber value={itens.length} className="font-bold text-white" /> {itens.length === 1 ? 'orçamento' : 'orçamentos'}</span>
          {soma > 0 && <><span aria-hidden="true">·</span><AnimatedNumber value={soma} format={formatarMoeda} className="font-semibold text-white" /></>}
        </p>
      </header>
      <motion.div layoutScroll className="flex min-h-[180px] flex-1 flex-col gap-2 rounded-xl border border-white/[0.06] bg-card/50 p-2 lg:min-h-0 lg:overflow-y-auto">
        {carregando && itens.length === 0 && [0, 1].map((n) => <div key={n} className="obs-shimmer h-24 rounded-xl" />)}
        {!carregando && itens.length === 0 && (
          <p className={`m-auto rounded-xl border border-dashed px-4 py-6 text-center text-xs transition-colors ${isOver ? 'border-emerald-400/50 text-emerald-200' : 'border-white/[0.08] text-zinc-500'}`}>Arraste um orçamento para cá</p>
        )}
        <AnimatePresence initial={false}>
          {itens.map((item, indice) => (
            <CartaoArrastavel key={item.id} item={item} etapa={id} agora={agora} indice={indice} onAbrir={onAbrir} onMover={onMover} selecionado={selecionados.has(item.id)} onSelecionar={onSelecionar} />
          ))}
        </AnimatePresence>
      </motion.div>
    </section>
  );
}

function CartaoArrastavel({
  item, etapa, agora, indice, onAbrir, onMover, selecionado, onSelecionar,
}: {
  selecionado: boolean;
  onSelecionar: (id: string) => void;
  item: OrcamentoFunil;
  etapa: EtapaFunilId;
  agora: number;
  indice: number;
  onAbrir: (item: OrcamentoFunil) => void;
  onMover: (item: OrcamentoFunil, etapa: EtapaFunilId) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });
  return (
    // layoutId: quando o orçamento muda de coluna, o cartão desliza até o novo lugar.
    <motion.div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      layoutId={`orcamento-${item.id}`}
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: isDragging ? 0.3 : 1, y: 0, transition: { duration: DURACAO.entrada, ease: CURVA.saida, delay: Math.min(indice, 8) * 0.04 } }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: DURACAO.saida } }}
      transition={MOLA}
      className="touch-manipulation"
    >
      <Cartao item={item} etapa={etapa} agora={agora} onAbrir={onAbrir} onMover={onMover} selecionado={selecionado} onSelecionar={onSelecionar} />
    </motion.div>
  );
}

function iniciais(nome?: string | null) {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

function Cartao({
  item, etapa, agora, onAbrir, onMover, sobreposto, selecionado, onSelecionar,
}: {
  selecionado?: boolean;
  onSelecionar?: (id: string) => void;
  item: OrcamentoFunil;
  etapa?: EtapaFunilId;
  agora: number;
  onAbrir?: (item: OrcamentoFunil) => void;
  onMover?: (item: OrcamentoFunil, etapa: EtapaFunilId) => void;
  sobreposto?: boolean;
}) {
  const etapaAtual = etapa || etapaDoStatus(item.status);
  const situacao = useContext(SituacoesContext).get(item.id);
  const { mapa: mapaCadastros, copiar: copiarCadastroCard } = useContext(CadastrosContext);
  const cadastroCard = mapaCadastros.get(item.id);
  const parado = diasDesde(item.etapa_desde || item.updated_at || item.created_at, agora);
  const aberto = etapaAtual !== 'fechado' && etapaAtual !== 'perdido';
  const followUp = item.proximo_followup_em ? Date.parse(item.proximo_followup_em) : NaN;
  const followUpVencido = !Number.isNaN(followUp) && followUp <= agora;
  const whatsapp = linkWhatsApp(
    item.cliente_telefone,
    etapaAtual === 'follow_up' || etapaAtual === 'proposta_enviada' ? mensagemFollowUp(item) : undefined,
  );
  const parar = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const dataCriacao = item.data_evento || item.created_at;

  return (
    <article
      onClick={() => onAbrir?.(item)}
      className={`group relative cursor-grab overflow-hidden rounded-xl border bg-elevated p-3 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition duration-150 hover:-translate-y-0.5 hover:border-white/20 hover:shadow-[0_10px_24px_-12px_rgba(0,0,0,0.8)] active:cursor-grabbing ${
        sobreposto ? 'rotate-[1.5deg] scale-[1.03] border-emerald-400/50 shadow-2xl shadow-emerald-950/60' : selecionado ? 'border-emerald-400/60 bg-emerald-500/[0.08]' : 'border-white/[0.08]'
      }`}
    >
      {aberto && (followUpVencido || parado >= 3) && (
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${followUpVencido ? 'bg-amber-400' : 'bg-amber-500/60'}`} />
      )}
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm font-bold text-white">{item.cliente_nome || item.cliente_telefone}</h3>
        {item.responsavel && (
          <span title={`Responsável: ${item.responsavel}`} className="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">{iniciais(item.responsavel)}</span>
        )}
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
        <p className="min-w-0 truncate text-zinc-400">{item.tipo_trabalho || 'Sem tipo'} · <span className="font-semibold text-sky-300">{item.origem || 'Outro'}</span></p>
        {Number(item.valor_estimado) > 0 && <span className="shrink-0 font-bold tabular-nums text-gold-text">{formatarMoeda(item.valor_estimado)}</span>}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {aberto && parado > 0 && (
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${parado >= 3 ? 'bg-amber-500/10 text-amber-200' : 'bg-white/[0.05] text-zinc-400'}`}>
            <Clock className="h-3 w-3" /> {parado} {parado === 1 ? 'dia' : 'dias'} parado
          </span>
        )}
        {aberto && !Number.isNaN(followUp) && (
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${followUpVencido ? 'bg-amber-500/15 font-semibold text-amber-200' : 'bg-white/[0.05] text-zinc-400'}`}>
            {followUpVencido ? <span className="obs-pulse-dot h-1.5 w-1.5 rounded-full bg-amber-300" /> : <Send className="h-3 w-3" />} {followUpVencido ? 'Follow-up hoje' : `Follow-up ${formatarDataLocal(item.proximo_followup_em)}`}
          </span>
        )}
        {item.bloqueado && (
          <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-1.5 py-0.5 font-semibold text-rose-300"><Ban className="h-3 w-3" /> Bloqueado</span>
        )}
        {etapaAtual === 'perdido' && item.motivo_perda && (
          <span className="rounded-md bg-rose-500/10 px-1.5 py-0.5 font-semibold text-rose-300">{item.motivo_perda}</span>
        )}
        {situacao ? (
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${situacao.classe}`}>
            <FileSignature className="h-3 w-3" /> {situacao.rotulo}
          </span>
        ) : etapaAtual === 'fechado' && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 font-semibold text-amber-200">
            <FileSignature className="h-3 w-3" /> Fechado · falta o contrato
          </span>
        )}
        {etapaAtual !== 'perdido' && !situacao && (
          cadastroCard?.preenchido_em ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300"><Check className="h-3 w-3" /> Dados recebidos</span>
          ) : cadastroCard ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-1.5 py-0.5 font-semibold text-sky-300"><Clock className="h-3 w-3" /> Aguardando dados</span>
          ) : null
        )}
        {!sobreposto && etapaAtual === 'proposta_enviada' && onMover && (
          <button
            type="button"
            onPointerDown={parar}
            onClick={(e) => { parar(e); onMover(item, 'follow_up'); }}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 font-semibold text-amber-200 transition hover:bg-amber-500/20"
          >
            <UserX className="h-3 w-3" /> Não respondeu
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5" onPointerDown={sobreposto ? undefined : parar}>
        <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-zinc-300">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="truncate">{dataCriacao ? formatarDataLocal(dataCriacao) : 'Sem data'}</span>
        </span>
        {!sobreposto && (
          <div className="flex shrink-0 items-center gap-1.5">
            {onSelecionar && <CaixaSelecao marcada={Boolean(selecionado)} rotulo={`Selecionar ${item.cliente_nome}`} onAlternar={() => onSelecionar(item.id)} />}
            {aberto && (
              <button
                type="button"
                onClick={(e) => { parar(e); void copiarCadastroCard(item); }}
                aria-label={`Copiar link para ${item.cliente_nome} preencher os dados`}
                title="Copiar link para o cliente preencher os dados"
                className="obs-press inline-flex h-7 items-center gap-1 rounded-full bg-zinc-700 px-2 text-[11px] font-semibold text-zinc-100 transition hover:bg-zinc-600"
              >
                <Link2 className="h-3.5 w-3.5" /> {cadastroCard ? 'Link' : 'Pedir dados'}
              </button>
            )}
            {aberto && onMover && (
              <button
                type="button"
                onClick={(e) => { parar(e); onMover(item, 'perdido'); }}
                aria-label={`Marcar ${item.cliente_nome} como não fechado`}
                title="Marcar como não fechado"
                className="obs-press flex h-7 w-7 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-300 transition hover:bg-rose-500/20"
              >
                <Ban className="h-3.5 w-3.5" />
              </button>
            )}
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                onClick={parar}
                aria-label={`Abrir WhatsApp de ${item.cliente_nome}`}
                title={etapaAtual === 'follow_up' ? 'Enviar follow-up no WhatsApp' : 'Abrir WhatsApp'}
                className="obs-press flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white transition hover:bg-emerald-500"
              >
                <MessageCircle className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function CaixaSelecao({
  marcada, parcial = false, desabilitada = false, rotulo, onAlternar,
}: { marcada: boolean; parcial?: boolean; desabilitada?: boolean; rotulo: string; onAlternar: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={parcial ? 'mixed' : marcada}
      aria-label={rotulo}
      disabled={desabilitada}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onAlternar(); }}
      className={`obs-press flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors disabled:opacity-30 ${marcada || parcial ? 'border-emerald-400 bg-emerald-500 text-zinc-950' : 'border-white/25 bg-black/30 text-transparent hover:border-white/50'}`}
    >
      {parcial ? <span className="h-0.5 w-2.5 rounded bg-zinc-950" /> : <Check className="h-3.5 w-3.5" />}
    </button>
  );
}

function MenuAcao({
  titulo, opcoes, desabilitado, vazio, onEscolher,
}: { titulo: string; opcoes: string[]; desabilitado?: boolean; vazio?: string; onEscolher: (valor: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);
  const escolher = (valor: string) => { setAberto(false); onEscolher(valor); };
  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        disabled={desabilitado}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        className="obs-press inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.08] disabled:opacity-50"
      >
        {titulo}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {aberto && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.16, ease: CURVA.saida } }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.1 } }}
            className="absolute bottom-full left-1/2 z-50 mb-2 max-h-72 w-52 max-w-[80vw] -translate-x-1/2 overflow-y-auto rounded-xl border border-white/[0.14] bg-zinc-900 shadow-2xl shadow-black/70"
          >
            <p className="sticky top-0 border-b border-white/[0.08] bg-zinc-800 px-3 py-2 text-xs font-bold text-white">{titulo}</p>
            {opcoes.length === 0 && !vazio && <p className="px-3 py-3 text-xs text-zinc-400">Nada cadastrado ainda.</p>}
            {opcoes.map((opcao) => (
              <button key={opcao} type="button" role="menuitem" onClick={() => escolher(opcao)} className="block w-full border-b border-white/[0.05] px-3 py-2.5 text-left text-xs font-medium text-zinc-200 transition last:border-0 hover:bg-white/[0.07] hover:text-white">
                {opcao}
              </button>
            ))}
            {vazio && (
              <button type="button" role="menuitem" onClick={() => escolher('')} className="block w-full px-3 py-2.5 text-left text-xs font-medium text-rose-300 transition hover:bg-rose-500/10">
                {vazio}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BarraAcoesEmMassa({
  total, ocupado, origens, tipos, equipe, onLimpar, onExcluir, onBloquear, onMover, onResponsavel, onOrigem, onTipo,
}: {
  total: number;
  ocupado: boolean;
  origens: string[];
  tipos: string[];
  equipe: string[];
  onLimpar: () => void;
  onExcluir: () => void;
  onBloquear: () => void;
  onMover: (etapa: EtapaFunilId) => void;
  onResponsavel: (nome: string) => void;
  onOrigem: (origem: string) => void;
  onTipo: (tipo: string) => void;
}) {
  return (
    <motion.div
      role="toolbar"
      aria-label="Ações para os orçamentos selecionados"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0, transition: { duration: DURACAO.entrada, ease: CURVA.saida } }}
      exit={{ opacity: 0, y: 16, transition: { duration: DURACAO.saida } }}
      className="fixed inset-x-3 bottom-[4.75rem] z-40 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/[0.14] bg-zinc-950/95 p-2.5 shadow-2xl shadow-black/70 lg:bottom-6"
    >
      <span className="whitespace-nowrap px-1.5 text-xs font-bold text-white">{total} {total === 1 ? 'selecionado' : 'selecionados'}</span>
      <button type="button" onClick={onLimpar} className="obs-press inline-flex min-h-10 items-center rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 text-xs font-semibold text-zinc-100 hover:bg-white/[0.08]">Limpar</button>
      <button type="button" disabled={ocupado} onClick={onExcluir} className="obs-press inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Excluir</button>
      <button type="button" disabled={ocupado} onClick={onBloquear} className="obs-press inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 text-xs font-semibold text-zinc-100 hover:bg-white/[0.08] disabled:opacity-50"><Ban className="h-3.5 w-3.5" /> Bloquear</button>
      <MenuAcao titulo="Mover para" desabilitado={ocupado} opcoes={ETAPAS_FUNIL.map((e) => e.label)} onEscolher={(label) => { const etapa = ETAPAS_FUNIL.find((e) => e.label === label); if (etapa) onMover(etapa.id); }} />
      <MenuAcao titulo="Responsável" desabilitado={ocupado} opcoes={equipe} vazio="Remover responsável" onEscolher={onResponsavel} />
      <MenuAcao titulo="Origem" desabilitado={ocupado} opcoes={origens} onEscolher={onOrigem} />
      <MenuAcao titulo="Tipo de trabalho" desabilitado={ocupado} opcoes={tipos} onEscolher={onTipo} />
    </motion.div>
  );
}

function DetalheOrcamento({
  item, onMover, onExcluir, onCriarContrato, onConversar, situacao, onVerContrato, contratoId, cadastro, onGerarCadastro,
}: {
  item: OrcamentoFunil;
  onMover: (etapa: EtapaFunilId) => void;
  onExcluir: () => void;
  onConversar?: () => void;
  onCriarContrato?: () => void;
  situacao?: SituacaoContrato;
  onVerContrato?: (contratoId: string) => void;
  contratoId?: string | null;
  cadastro?: CadastroClienteCRM | null;
  onGerarCadastro?: () => void;
}) {
  const etapaAtual = etapaDoStatus(item.status);
  const whatsapp = linkWhatsApp(item.cliente_telefone);
  const [aba, setAba] = useState<'info' | 'followup'>('info');
  const numero = `ORC-${(parseInt(item.id.replace(/-/g, '').slice(0, 8), 16) % 1_000_000).toString().padStart(6, '0')}`;
  const aberto = etapaAtual !== 'fechado' && etapaAtual !== 'perdido';
  const SECAO = 'mb-2 mt-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-zinc-300';
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3 border-b border-white/[0.08]">
        <div role="tablist" aria-label="Seções do orçamento" className="flex gap-1">
          {([['info', 'Informações'], ['followup', 'Follow Up']] as const).map(([id, rotulo]) => (
            <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
              className={`relative min-h-11 px-3 text-sm font-semibold transition-colors ${aba === id ? 'text-emerald-300' : 'text-zinc-400 hover:text-zinc-100'}`}>
              {rotulo}
              {aba === id && <motion.span layoutId="detalhe-orcamento-aba" transition={MOLA} className="absolute inset-x-0 -bottom-px h-0.5 rounded bg-emerald-400" />}
            </button>
          ))}
        </div>
        {aberto && (
          <button type="button" onClick={() => onMover('perdido')} className="obs-press mb-1.5 inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20">
            <Ban className="h-3.5 w-3.5" /> Marcar como perdido
          </button>
        )}
      </div>

      {aba === 'info' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-obsidian px-4 py-3">
            <p className="text-[11px] text-zinc-400">Número do Orçamento</p>
            <p className="mt-0.5 text-base font-extrabold tracking-wide text-white">{numero}</p>
          </div>
          <section>
            <h3 className={SECAO}>Informações do cliente</h3>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2"><Info rotulo="Nome" valor={item.cliente_nome || '—'} /></div>
              <Info rotulo="Email" valor={item.cliente_email || 'Não informado'} />
              <Info rotulo="Telefone" valor={item.cliente_telefone || '—'} />
            </dl>
          </section>
          {etapaAtual !== 'perdido' && (
            <section>
              <h3 className={SECAO}>Dados do cliente para o contrato</h3>
              <div className="space-y-2 rounded-xl border border-white/[0.08] bg-obsidian p-3 text-sm">
                {cadastro?.preenchido_em ? (
                  <p className="flex items-center gap-2 font-semibold text-emerald-300"><Check className="h-4 w-4" /> O cliente já preencheu: {String(cadastro.dados.tipo_documento === 'cnpj' ? 'empresa' : 'pessoa física')}, {cadastro.dados.cidade || 'endereço informado'}. Ao criar o contrato, tudo já vem preenchido.</p>
                ) : cadastro ? (
                  <p className="flex items-center gap-2 text-sky-300"><Clock className="h-4 w-4" /> Link enviado, aguardando o cliente preencher.</p>
                ) : (
                  <p className="text-zinc-300">Envie um link para o cliente preencher CPF/CNPJ, endereço e demais dados. Assim o contrato já nasce completo.</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {cadastro ? (
                    <>
                      <button type="button" onClick={onGerarCadastro} className={CLASS_BOTAO_SECUNDARIO}><Link2 className="h-4 w-4" /> Copiar link</button>
                      {item.cliente_telefone && (
                        <a href={linkWhatsApp(item.cliente_telefone, mensagemCadastro(item, urlCadastroCliente(cadastro.token))) || '#'} target="_blank" rel="noreferrer" className={CLASS_BOTAO_SECUNDARIO}>
                          <MessageCircle className="h-4 w-4 text-emerald-300" /> Enviar pelo WhatsApp
                        </a>
                      )}
                    </>
                  ) : (
                    <button type="button" onClick={onGerarCadastro} className={CLASS_BOTAO_SECUNDARIO}><Link2 className="h-4 w-4" /> Gerar e copiar link</button>
                  )}
                </div>
              </div>
            </section>
          )}
          <section>
            <h3 className={SECAO}>Responsável pelo orçamento</h3>
            <dl className="text-sm"><Info rotulo="Responsável" valor={item.responsavel || 'Não definido'} /></dl>
          </section>
          <section>
            <h3 className={SECAO}>Detalhes do serviço</h3>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Info rotulo="Tipo de trabalho" valor={item.tipo_trabalho || 'Não informado'} />
              <Info rotulo="Origem" valor={item.origem || 'Outro'} />
              <Info rotulo="Valor" valor={Number(item.valor_estimado) > 0 ? formatarMoeda(item.valor_estimado) : '—'} />
              <Info rotulo="Data do evento" valor={item.data_evento ? formatarDataLocal(item.data_evento) : '—'} />
              <Info rotulo="Etapa" valor={rotuloEtapa(etapaAtual)} />
              {item.motivo_perda && <Info rotulo="Motivo da perda" valor={item.motivo_perda} />}
            </dl>
          </section>
          {item.observacoes && (
            <section>
              <h3 className={SECAO}>Observações</h3>
              <p className="rounded-xl border border-white/[0.08] bg-obsidian p-3 text-sm text-zinc-300">{item.observacoes}</p>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Info rotulo="Follow-ups enviados" valor={String(followUpsEnviados(item))} />
            <Info rotulo="Próximo follow-up" valor={item.proximo_followup_em ? formatarDataLocal(item.proximo_followup_em) : 'Nenhum agendado'} />
          </dl>
          <div>
            <p className={SECAO}>Mensagem pronta</p>
            <p className="whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-obsidian p-3 text-sm text-zinc-300">{mensagemFollowUp(item)}</p>
          </div>
          {whatsapp && (
            <a href={linkWhatsApp(item.cliente_telefone, mensagemFollowUp(item)) || whatsapp} target="_blank" rel="noreferrer" className={CLASS_BOTAO_PRIMARIO}>
              <Send className="h-4 w-4" /> Enviar follow-up no WhatsApp
            </a>
          )}
        </div>
      )}

      {contratoId && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-obsidian p-3">
          <FileSignature className="h-4 w-4 text-emerald-300" />
          <span className="text-sm text-zinc-300">Contrato ligado</span>
          {situacao && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${situacao.classe}`}>{situacao.rotulo}</span>}
          {onVerContrato && (
            <button type="button" onClick={() => onVerContrato(contratoId)} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 text-xs font-semibold text-zinc-100 hover:border-white/25">
              Ver contrato
            </button>
          )}
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">Mover para</p>
        <div className="grid grid-cols-2 gap-2">
          {ETAPAS_FUNIL.map((etapa) => {
            const atual = etapa.id === etapaAtual;
            const estilo = TONS[etapa.tom] || TONS.zinc;
            return (
              <button
                key={etapa.id}
                type="button"
                disabled={atual}
                onClick={() => onMover(etapa.id)}
                className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-sm transition ${atual ? 'border-emerald-400/40 bg-emerald-500/10 text-white' : 'border-white/[0.08] text-zinc-300 hover:border-white/20 hover:text-white'}`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${estilo.ponto}`} />
                <span className="truncate">{etapa.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {onConversar && (
          <button type="button" onClick={onConversar} className={CLASS_BOTAO_PRIMARIO}>
            <Send className="h-4 w-4" /> Conversar pelo CRM
          </button>
        )}
        {whatsapp && (
          <a href={whatsapp} target="_blank" rel="noreferrer" className={CLASS_BOTAO_SECUNDARIO}>
            <MessageCircle className="h-4 w-4 text-emerald-300" /> Abrir WhatsApp
          </a>
        )}
        {onCriarContrato && etapaAtual !== 'perdido' && !contratoId && (
          <button type="button" onClick={onCriarContrato} className={CLASS_BOTAO_PRIMARIO}>
            <FileSignature className="h-4 w-4" /> Criar contrato
          </button>
        )}
        <button type="button" onClick={onExcluir} className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-zinc-400 transition hover:text-rose-300">
          <Trash2 className="h-4 w-4" /> Excluir
        </button>
      </div>
    </div>
  );
}

function Info({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-obsidian px-3 py-2">
      <dt className="text-[11px] text-zinc-500">{rotulo}</dt>
      <dd className="mt-0.5 truncate font-semibold text-zinc-100">{valor}</dd>
    </div>
  );
}

function NovoOrcamentoModal({
  aberto, salvando, origens, tiposTrabalho, onFechar, onSalvar,
}: {
  aberto: boolean;
  salvando: boolean;
  origens: string[];
  tiposTrabalho: string[];
  onFechar: () => void;
  onSalvar: (dados: { cliente_nome: string; cliente_telefone: string; tipo_trabalho: string; origem: string; valor_estimado: number; data_evento?: string; observacoes?: string; cliente_id?: string | null; cliente_email?: string | null; produto?: string; criado_em?: string }) => Promise<void>;
}) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [tipo, setTipo] = useState('');
  const [origem, setOrigem] = useState<string>('');
  const [email, setEmail] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState('');
  const [obs, setObs] = useState('');
  const [produto, setProduto] = useState('');
  const [retroativo, setRetroativo] = useState(false);
  const [dataRetro, setDataRetro] = useState('');
  const [modo, setModo] = useState<'novo' | 'existente'>('novo');
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<ClienteBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [clienteEscolhido, setClienteEscolhido] = useState<ClienteBusca | null>(null);

  // Cliente existente: procura por nome ou WhatsApp enquanto a pessoa digita.
  useEffect(() => {
    if (!aberto || modo !== 'existente' || clienteEscolhido) return;
    let ativo = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBuscando(true);
    const espera = window.setTimeout(() => {
      buscarClientesExistentes(busca)
        .then((lista) => { if (ativo) setResultados(lista); })
        .catch(() => { if (ativo) setResultados([]); })
        .finally(() => { if (ativo) setBuscando(false); });
    }, 250);
    return () => { ativo = false; window.clearTimeout(espera); };
  }, [aberto, modo, busca, clienteEscolhido]);

  const faltaAlgo = modo === 'existente' && !clienteEscolhido
    ? 'Escolha um cliente da lista'
    : !nome.trim() ? 'Escreva o nome do cliente'
    : !telefone.trim() ? 'Escreva o telefone do cliente'
    : !origem ? 'Escolha a origem do orçamento'
    : !tipo.trim() ? 'Escolha o tipo de trabalho'
    : retroativo && !dataRetro ? 'Escolha a data do orçamento retroativo'
    : '';

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (faltaAlgo) return;
    const numero = Number(valor.replace(/\./g, '').replace(',', '.')) || 0;
    await onSalvar({
      cliente_nome: nome, cliente_telefone: telefone, tipo_trabalho: tipo, origem, valor_estimado: numero,
      data_evento: data || undefined, observacoes: obs, produto: produto.trim() || undefined, criado_em: retroativo ? dataRetro : undefined,
      cliente_id: clienteEscolhido?.id ?? null, cliente_email: (clienteEscolhido?.email || email) || null,
    });
  };

  const escolherCliente = (cliente: ClienteBusca) => {
    setClienteEscolhido(cliente);
    setNome(cliente.nome);
    setTelefone(cliente.whatsapp);
    setEmail(cliente.email);
  };

  const trocarModo = (novoModo: 'novo' | 'existente') => {
    setModo(novoModo);
    setClienteEscolhido(null);
    setBusca('');
    setEmail('');
    setNome('');
    setTelefone('');
  };

  const ROTULO = 'text-[11px] font-bold uppercase tracking-wide text-zinc-400';
  const tiposLista = [...new Set([...tiposTrabalho, ...(tipo && !tiposTrabalho.includes(tipo) ? [tipo] : [])])];
  const origensLista = [...new Set([...origens, ...(origem && !origens.includes(origem) ? [origem] : [])])];

  return (
    <ObsidianModal open={aberto} onClose={onFechar} title="Novo orçamento" description="Entra em Novos Orçamentos" widthClassName="sm:max-w-xl">
      <form onSubmit={(e) => void enviar(e)} className="grid gap-4">
        <div role="tablist" aria-label="Tipo de cliente" className="relative grid grid-cols-2 gap-1 rounded-xl border border-white/[0.1] bg-black/30 p-1">
          {([['novo', 'Novo Lead'], ['existente', 'Cliente Existente']] as const).map(([valorModo, rotulo]) => (
            <button
              key={valorModo}
              type="button"
              role="tab"
              aria-selected={modo === valorModo}
              onClick={() => trocarModo(valorModo)}
              className={`relative min-h-11 rounded-lg text-sm font-semibold transition-colors ${modo === valorModo ? 'text-zinc-950' : 'text-zinc-300 hover:text-white'}`}
            >
              {modo === valorModo && <motion.span layoutId="novo-orcamento-modo" transition={MOLA} className="absolute inset-0 rounded-lg bg-emerald-400" />}
              <span className="relative">{rotulo}</span>
            </button>
          ))}
        </div>

        {modo === 'existente' ? (
          <div className="grid gap-2">
            <label className={`grid gap-1.5 ${ROTULO}`}><span>Selecionar cliente <span className="text-rose-400">*</span></span>
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input value={busca} onChange={(e) => { setBusca(e.target.value); setClienteEscolhido(null); }} placeholder="Buscar por nome, email ou telefone…" className={`${CLASS_INPUT} pl-9 font-normal normal-case tracking-normal`} autoComplete="off" autoFocus />
              </span>
            </label>
            <select
              aria-label="Selecione um cliente"
              value={clienteEscolhido?.id || ''}
              onChange={(e) => { const achado = resultados.find((c) => c.id === e.target.value); if (achado) escolherCliente(achado); else { setClienteEscolhido(null); setNome(''); setTelefone(''); setEmail(''); } }}
              className={CLASS_INPUT}
            >
              <option value="">{buscando ? 'Buscando…' : resultados.length ? 'Selecione um cliente…' : 'Nenhum cliente encontrado'}</option>
              {clienteEscolhido && !resultados.some((c) => c.id === clienteEscolhido.id) && <option value={clienteEscolhido.id}>{clienteEscolhido.nome}</option>}
              {resultados.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.nome}{cliente.whatsapp ? ` · ${cliente.whatsapp}` : ''}</option>)}
            </select>
          </div>
        ) : (
          <>
            <label className={`grid gap-1.5 ${ROTULO}`}><span>Nome do cliente <span className="text-rose-400">*</span></span>
              <input required value={nome} onChange={(e) => setNome(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} autoComplete="off" />
            </label>
            <label className={`grid gap-1.5 ${ROTULO}`}>Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} autoComplete="off" />
            </label>
            <label className={`grid gap-1.5 ${ROTULO}`}><span>Telefone <span className="text-rose-400">*</span></span>
              <span className="flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-obsidian px-3 focus-within:border-emerald-400">
                <span className="shrink-0 text-xs font-semibold text-zinc-400">🇧🇷 +55</span>
                <input required value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="(00) 00000-0000" className="min-w-0 flex-1 bg-transparent py-2 text-base font-normal normal-case tracking-normal text-white outline-none placeholder:text-zinc-500 sm:text-sm" />
              </span>
            </label>
          </>
        )}

        <label className={`grid gap-1.5 ${ROTULO}`}><span>Origem do orçamento <span className="text-rose-400">*</span></span>
          <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`}>
            <option value="">Selecione…</option>
            {origensLista.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        <label className={`grid gap-1.5 ${ROTULO}`}><span>Tipo de trabalho <span className="text-rose-400">*</span></span>
          {tiposLista.length ? (
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`}>
              <option value="">Selecione…</option>
              {tiposLista.map((item) => <option key={item}>{item}</option>)}
            </select>
          ) : <input value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Casamento, ensaio…" className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} />}
        </label>

        <label className={`grid gap-1.5 ${ROTULO}`}>Produto
          <input value={produto} onChange={(e) => setProduto(e.target.value)} placeholder="Ex.: Pacote 15 anos, Ensaio gestante…" className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} />
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.1] bg-black/20 p-3">
          <input type="checkbox" checked={retroativo} onChange={(e) => setRetroativo(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-400" />
          <span className="grid gap-0.5 text-sm text-zinc-200">
            <span className="font-semibold">Orçamento retroativo</span>
            <span className="text-xs text-zinc-500">Marque para registrar um orçamento que você fez em uma data passada.</span>
          </span>
        </label>
        {retroativo && (
          <label className={`grid gap-1.5 ${ROTULO}`}><span>Data do orçamento <span className="text-rose-400">*</span></span>
            <input type="date" value={dataRetro} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDataRetro(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} />
          </label>
        )}

        <h3 className="mt-2 border-t border-white/[0.08] pt-4 text-sm font-extrabold uppercase tracking-wide text-white">Detalhes do orçamento</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={`grid gap-1.5 ${ROTULO}`}>Valor estimado (R$)
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>Data prevista do trabalho
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} />
          </label>
        </div>
        <label className={`grid gap-1.5 ${ROTULO}`}>Detalhes
          <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} placeholder="Descreva os detalhes do orçamento, necessidades do cliente, etc." className={`${CLASS_INPUT} py-2 font-normal normal-case tracking-normal`} />
        </label>

        <p className="text-xs text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onFechar} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
          <button type="submit" disabled={salvando || Boolean(faltaAlgo)} className={CLASS_BOTAO_PRIMARIO}>
            <Plus className="h-4 w-4" /> {salvando ? 'Salvando...' : faltaAlgo || 'Criar Orçamento'}
          </button>
        </div>
      </form>
    </ObsidianModal>
  );
}
