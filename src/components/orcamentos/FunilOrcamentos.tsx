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
  criarOrcamentoFunil,
  diasDesde,
  etapaDoStatus,
  excluirOrcamentoFunil,
  linkWhatsApp,
  listarOrcamentosFunil,
  mensagemFollowUp,
  followUpVencido,
  moverOrcamentoFunil,
  type EtapaFunilId,
  type OrcamentoFunil,
} from '@/lib/funil-orcamentos';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { rascunhoDoOrcamento, situacaoContrato, type RascunhoContrato, type SituacaoContrato } from '@/lib/comunicacao-abas';
import type { TipoTrabalhoConfigurado } from '@/lib/crm-service';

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

const TONS: Record<string, { ponto: string; cabecalho: string; coluna: string }> = {
  zinc: { ponto: 'bg-zinc-400', cabecalho: 'text-zinc-200', coluna: 'border-white/[0.06]' },
  sky: { ponto: 'bg-sky-400', cabecalho: 'text-sky-200', coluna: 'border-sky-400/10' },
  gold: { ponto: 'bg-[var(--obs-gold)]', cabecalho: 'text-gold-text', coluna: 'border-[var(--obs-gold-border)]' },
  amber: { ponto: 'bg-amber-400', cabecalho: 'text-amber-200', coluna: 'border-amber-400/15' },
  emerald: { ponto: 'bg-emerald-400', cabecalho: 'text-emerald-200', coluna: 'border-emerald-400/20' },
  coral: { ponto: 'bg-rose-400', cabecalho: 'text-rose-200', coluna: 'border-rose-400/15' },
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
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [perdaPendente, setPerdaPendente] = useState<OrcamentoFunil | null>(null);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_PERDA_FUNIL[0]);
  const [detalhe, setDetalhe] = useState<OrcamentoFunil | null>(null);
  const [novoAberto, setNovoAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [visao, setVisao] = useState<'funil' | 'whatsapp'>('funil');
  const [naoLidas, setNaoLidas] = useState(0);
  const [pedidoConversa, setPedidoConversa] = useState<PedidoConversa | null>(null);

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

  const buscarDados = useCallback(async () => {
    try {
      const lista = await listarOrcamentosFunil();
      setOrcamentos(lista);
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
      if (!termo) return true;
      return (
        item.cliente_nome.toLowerCase().includes(termo) ||
        (item.tipo_trabalho || '').toLowerCase().includes(termo) ||
        (digitos.length >= 3 && item.cliente_telefone.replace(/\D/g, '').includes(digitos))
      );
    });
  }, [orcamentos, busca, filtroOrigem]);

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
          <button type="button" onClick={carregar} className={CLASS_BOTAO_SECUNDARIO} aria-label="Atualizar orçamentos">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => setNovoAberto(true)} className={CLASS_BOTAO_PRIMARIO}>
            <Plus className="h-4 w-4" /> Novo orçamento
          </button>
        </div>
      </section>

      <div role="tablist" aria-label="Modo de visualização" className="inline-flex rounded-2xl border border-white/[0.08] bg-card p-1">
        <button type="button" role="tab" aria-selected={visao === 'funil'} onClick={() => setVisao('funil')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${visao === 'funil' ? 'bg-emerald-500/15 text-emerald-100' : 'text-zinc-400 hover:text-zinc-100'}`}>
          <KanbanSquare className="h-4 w-4" /> Funil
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
      {visao === 'funil' && <DndContext sensors={sensores} onDragStart={aoComecarArrastar} onDragEnd={aoSoltar} onDragCancel={() => setArrastandoId(null)}>
        <LayoutGroup id="funil">
        <motion.div layoutScroll className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex min-w-max gap-3">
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
              />
            ))}
          </div>
        </motion.div>
        </LayoutGroup>
        <DragOverlay dropAnimation={null}>
          {arrastando ? <Cartao item={arrastando} agora={agora} sobreposto /> : null}
        </DragOverlay>
      </DndContext>}
      </SituacoesContext.Provider>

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
              onAbrirNovoContrato(rascunhoDoOrcamento(atual));
            } : undefined}
            situacao={situacoes.get(detalhe.id)}
            onVerContrato={onVerContrato ? (id) => { setDetalhe(null); onVerContrato(id); } : undefined}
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

function Indicador({ rotulo, valor, destaque, alerta }: { rotulo: string; valor: string; destaque?: boolean; alerta?: boolean }) {
  return (
    <div className="obs-card rounded-2xl border px-3 py-2.5 sm:px-4">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 sm:text-[11px]">{rotulo}</p>
      <p className={`mt-1 truncate text-sm font-bold tabular-nums sm:text-lg ${alerta ? 'text-amber-300' : destaque ? 'text-gold-text' : 'text-white'}`}>{valor}</p>
    </div>
  );
}

function Coluna({
  id, titulo, descricao, tom, itens, carregando, agora, onAbrir, onMover,
}: {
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

  return (
    <section
      ref={setNodeRef}
      aria-label={`${titulo}: ${itens.length} orçamentos`}
      className={`flex w-[78vw] max-w-[300px] shrink-0 flex-col rounded-2xl border bg-card/60 transition-[background-color,box-shadow,transform] duration-200 sm:w-[280px] ${estilo.coluna} ${isOver ? 'scale-[1.01] bg-emerald-500/[0.07] ring-2 ring-emerald-400/50 shadow-[0_0_32px_-8px_rgba(16,185,129,0.45)]' : ''}`}
    >
      <header className="border-b border-white/[0.06] px-3 pb-3 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className={`flex items-center gap-2 text-sm font-bold ${estilo.cabecalho}`}>
            <span className={`h-2 w-2 rounded-full ${estilo.ponto}`} />
            {titulo}
          </h2>
          <AnimatedNumber value={itens.length} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-xs font-bold text-zinc-300" aria-label={`${itens.length} orçamentos`} />
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
          <span className="truncate">{descricao}</span>
          {soma > 0 && <AnimatedNumber value={soma} format={formatarMoeda} className="shrink-0 font-semibold text-zinc-300" />}
        </div>
      </header>
      <motion.div layoutScroll className="flex min-h-[180px] flex-1 flex-col gap-2 p-2 lg:max-h-[calc(100dvh-340px)] lg:overflow-y-auto">
        {carregando && itens.length === 0 && [0, 1].map((n) => <div key={n} className="obs-shimmer h-24 rounded-xl" />)}
        {!carregando && itens.length === 0 && (
          <p className={`m-auto rounded-xl border border-dashed px-4 py-6 text-center text-xs transition-colors ${isOver ? 'border-emerald-400/50 text-emerald-200' : 'border-white/[0.08] text-zinc-500'}`}>Arraste um orçamento para cá</p>
        )}
        <AnimatePresence initial={false}>
          {itens.map((item, indice) => (
            <CartaoArrastavel key={item.id} item={item} etapa={id} agora={agora} indice={indice} onAbrir={onAbrir} onMover={onMover} />
          ))}
        </AnimatePresence>
      </motion.div>
    </section>
  );
}

function CartaoArrastavel({
  item, etapa, agora, indice, onAbrir, onMover,
}: {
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
      <Cartao item={item} etapa={etapa} agora={agora} onAbrir={onAbrir} onMover={onMover} />
    </motion.div>
  );
}

function Cartao({
  item, etapa, agora, onAbrir, onMover, sobreposto,
}: {
  item: OrcamentoFunil;
  etapa?: EtapaFunilId;
  agora: number;
  onAbrir?: (item: OrcamentoFunil) => void;
  onMover?: (item: OrcamentoFunil, etapa: EtapaFunilId) => void;
  sobreposto?: boolean;
}) {
  const etapaAtual = etapa || etapaDoStatus(item.status);
  const situacao = useContext(SituacoesContext).get(item.id);
  const parado = diasDesde(item.etapa_desde || item.updated_at || item.created_at, agora);
  const aberto = etapaAtual !== 'fechado' && etapaAtual !== 'perdido';
  const followUp = item.proximo_followup_em ? Date.parse(item.proximo_followup_em) : NaN;
  const followUpVencido = !Number.isNaN(followUp) && followUp <= agora;
  const whatsapp = linkWhatsApp(
    item.cliente_telefone,
    etapaAtual === 'follow_up' || etapaAtual === 'proposta_enviada' ? mensagemFollowUp(item) : undefined,
  );
  const parar = (e: { stopPropagation: () => void }) => e.stopPropagation();

  return (
    <article
      onClick={() => onAbrir?.(item)}
      className={`group relative cursor-grab overflow-hidden rounded-xl border bg-elevated p-3 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition duration-150 hover:-translate-y-0.5 hover:border-white/20 hover:shadow-[0_10px_24px_-12px_rgba(0,0,0,0.8)] active:cursor-grabbing ${
        sobreposto ? 'rotate-[1.5deg] scale-[1.03] border-emerald-400/50 shadow-2xl shadow-emerald-950/60' : 'border-white/[0.08]'
      }`}
    >
      {aberto && (followUpVencido || parado >= 3) && (
        // Faixa de prioridade: âmbar = precisa de atenção hoje.
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${followUpVencido ? 'bg-amber-400' : 'bg-amber-500/60'}`} />
      )}
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm font-semibold text-white">{item.cliente_nome || item.cliente_telefone}</h3>
        {Number(item.valor_estimado) > 0 && (
          <span className="shrink-0 text-xs font-bold tabular-nums text-gold-text">{formatarMoeda(item.valor_estimado)}</span>
        )}
      </div>
      <p className="mt-0.5 truncate text-xs text-zinc-400">{item.tipo_trabalho || 'Sem tipo'} · {item.origem || 'Outro'}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {item.data_evento && (
          <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.05] px-1.5 py-0.5 text-zinc-300">
            <CalendarDays className="h-3 w-3" /> {formatarDataLocal(item.data_evento)}
          </span>
        )}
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
      </div>

      {!sobreposto && (
        <div className="mt-2.5 flex items-center gap-1.5" onPointerDown={parar}>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              onClick={parar}
              aria-label={`Abrir WhatsApp de ${item.cliente_nome}`}
              title={etapaAtual === 'follow_up' ? 'Enviar follow-up no WhatsApp' : 'Abrir WhatsApp'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <MessageCircle className="h-4 w-4" />
            </a>
          )}
          {etapaAtual === 'proposta_enviada' && onMover && (
            <button
              type="button"
              onClick={(e) => { parar(e); onMover(item, 'follow_up'); }}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20"
            >
              <UserX className="h-3.5 w-3.5" /> Não respondeu
            </button>
          )}
          {aberto && onMover && (
            <button
              type="button"
              onClick={(e) => { parar(e); onMover(item, 'perdido'); }}
              aria-label={`Marcar ${item.cliente_nome} como não fechado`}
              title="Marcar como não fechado"
              className="ml-auto flex h-8 w-8 items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/[0.06] text-rose-300 transition hover:bg-rose-500/15"
            >
              <Ban className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function DetalheOrcamento({
  item, onMover, onExcluir, onCriarContrato, onConversar, situacao, onVerContrato, contratoId,
}: {
  item: OrcamentoFunil;
  onMover: (etapa: EtapaFunilId) => void;
  onExcluir: () => void;
  onConversar?: () => void;
  onCriarContrato?: () => void;
  situacao?: SituacaoContrato;
  onVerContrato?: (contratoId: string) => void;
  contratoId?: string | null;
}) {
  const etapaAtual = etapaDoStatus(item.status);
  const whatsapp = linkWhatsApp(item.cliente_telefone);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <Info rotulo="WhatsApp" valor={item.cliente_telefone || '—'} />
        <Info rotulo="Valor" valor={Number(item.valor_estimado) > 0 ? formatarMoeda(item.valor_estimado) : '—'} />
        <Info rotulo="Data do evento" valor={item.data_evento ? formatarDataLocal(item.data_evento) : '—'} />
        <Info rotulo="Etapa" valor={rotuloEtapa(etapaAtual)} />
        {item.motivo_perda && <Info rotulo="Motivo da perda" valor={item.motivo_perda} />}
        {item.proximo_followup_em && <Info rotulo="Próximo follow-up" valor={formatarDataLocal(item.proximo_followup_em)} />}
      </dl>
      {item.observacoes && <p className="rounded-xl border border-white/[0.08] bg-obsidian p-3 text-sm text-zinc-300">{item.observacoes}</p>}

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
  onSalvar: (dados: { cliente_nome: string; cliente_telefone: string; tipo_trabalho: string; origem: string; valor_estimado: number; data_evento?: string; observacoes?: string }) => Promise<void>;
}) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [tipo, setTipo] = useState('');
  const [origem, setOrigem] = useState<string>('WhatsApp');
  const [valor, setValor] = useState('');
  const [data, setData] = useState('');
  const [obs, setObs] = useState('');

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    const numero = Number(valor.replace(/\./g, '').replace(',', '.')) || 0;
    await onSalvar({ cliente_nome: nome, cliente_telefone: telefone, tipo_trabalho: tipo, origem, valor_estimado: numero, data_evento: data || undefined, observacoes: obs });
  };

  return (
    <ObsidianModal open={aberto} onClose={onFechar} title="Novo orçamento" description="Entra em Novos orçamentos">
      <form onSubmit={(e) => void enviar(e)} className="grid gap-3">
        <label className="grid gap-1 text-xs font-semibold text-zinc-400">Nome do cliente
          <input required value={nome} onChange={(e) => setNome(e.target.value)} className={CLASS_INPUT} autoComplete="off" />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-zinc-400">WhatsApp
          <input required value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="(82) 9 9999-9999" className={CLASS_INPUT} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-semibold text-zinc-400">Tipo de trabalho
            {tiposTrabalho.length ? (
              <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={CLASS_INPUT}>
                <option value="">Selecione um tipo</option>
                {[...new Set([...tiposTrabalho, ...(tipo && !tiposTrabalho.includes(tipo) ? [tipo] : [])])].map((item) => <option key={item}>{item}</option>)}
              </select>
            ) : <input value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Casamento, ensaio..." className={CLASS_INPUT} />}
          </label>
          <label className="grid gap-1 text-xs font-semibold text-zinc-400">Origem
            <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={CLASS_INPUT}>
              {[...new Set([...origens, ...(origem && !origens.includes(origem) ? [origem] : [])])].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-zinc-400">Valor estimado (R$)
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" className={CLASS_INPUT} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-zinc-400">Data do evento
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={CLASS_INPUT} />
          </label>
        </div>
        <label className="grid gap-1 text-xs font-semibold text-zinc-400">Observações
          <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} className={`${CLASS_INPUT} py-2`} />
        </label>
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onFechar} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
          <button type="submit" disabled={salvando} className={CLASS_BOTAO_PRIMARIO}>
            <Plus className="h-4 w-4" /> {salvando ? 'Salvando...' : 'Criar orçamento'}
          </button>
        </div>
      </form>
    </ObsidianModal>
  );
}
