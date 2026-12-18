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
  ShieldOff,
  Undo2,
  XCircle,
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
import { digitosTelefone, envioPeloCrmConfigurado, type PedidoConversa } from '@/lib/caixa-whatsapp';
import FollowUpsHoje from '@/components/orcamentos/FollowUpsHoje';
import { dataLocalHoje, formatarMoeda, formatarDataLocal, lerValorDigitado } from '@/lib/crm-format';
import {
  ETAPAS_FUNIL,
  MOTIVOS_PERDA_FUNIL,
  ORIGENS_FUNIL,
  atualizarOrcamentosEmMassa,
  desbloquearOrcamentos,
  atualizarValorETipo,
  moverParaFollowUpVencido,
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
import { useConfirmar } from '@/components/ui/Confirmar';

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
const AguardandoContext = createContext<Map<string, string>>(new Map());
const CadastrosContext = createContext<{ mapa: Map<string, CadastroClienteCRM>; copiar: (item: OrcamentoFunil) => void }>({ mapa: new Map(), copiar: () => {} });

function mensagemCadastro(item: OrcamentoFunil, link: string) {
  const nome = (item.cliente_nome || '').split(' ')[0];
  return `Olá${nome ? `, ${nome}` : ''}! Para agilizar o seu atendimento, preencha seus dados neste link (leva 2 minutos): ${link}`;
}

const TONS: Record<string, { ponto: string; cabecalho: string; coluna: string; faixa: string }> = {
  zinc: { ponto: 'bg-linha-forte', cabecalho: 'text-texto', coluna: 'border-linha', faixa: 'bg-superficie' },
  sky: { ponto: 'bg-primaria', cabecalho: 'text-texto', coluna: 'border-linha', faixa: 'bg-superficie' },
  gold: { ponto: 'bg-[#8C7A55]', cabecalho: 'text-texto', coluna: 'border-linha', faixa: 'bg-superficie' },
  amber: { ponto: 'bg-aviso', cabecalho: 'text-texto', coluna: 'border-linha', faixa: 'bg-superficie' },
  emerald: { ponto: 'bg-sucesso', cabecalho: 'text-texto', coluna: 'border-linha', faixa: 'bg-superficie' },
  coral: { ponto: 'bg-alerta', cabecalho: 'text-texto', coluna: 'border-linha', faixa: 'bg-superficie' },
};

const CLASS_INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';
const CLASS_BOTAO_PRIMARIO = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria transition hover:bg-primaria/90 active:scale-[0.98] disabled:opacity-50';
const CLASS_BOTAO_SECUNDARIO = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha bg-superficie px-4 text-sm font-semibold text-texto transition hover:border-linha-forte active:scale-[0.98] disabled:opacity-50';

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
  const confirmar = useConfirmar();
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
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [perdaPendente, setPerdaPendente] = useState<OrcamentoFunil | null>(null);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_PERDA_FUNIL[0]);
  const [detalhe, setDetalhe] = useState<OrcamentoFunil | null>(null);
  const [novoAberto, setNovoAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [visao, setVisao] = useState<'funil' | 'lista' | 'whatsapp' | 'bloqueados'>('funil');
  const [naoLidas, setNaoLidas] = useState(0);
  const [aguardando, setAguardando] = useState<Map<string, string>>(() => new Map());
  const [propostaPendente, setPropostaPendente] = useState<OrcamentoFunil | null>(null);
  const [valorProposta, setValorProposta] = useState('');
  const [tipoProposta, setTipoProposta] = useState('');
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

  // Contatos bloqueados (pessoais) ficam fora do funil, dos números e dos follow-ups.
  const ativos = useMemo(() => orcamentos.filter((item) => !item.bloqueado), [orcamentos]);
  const bloqueados = useMemo(
    () => orcamentos.filter((item) => item.bloqueado).sort((a, b) => (Date.parse(b.updated_at || '') || 0) - (Date.parse(a.updated_at || '') || 0)),
    [orcamentos],
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return ativos.filter((item) => {
      if (filtroOrigem !== 'todas' && (item.origem || 'Outro') !== filtroOrigem) return false;
      if (filtroTipo !== 'todos' && (item.tipo_trabalho || '') !== filtroTipo) return false;
      if (filtroResp !== 'todos' && (item.responsavel || '') !== filtroResp) return false;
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
  }, [ativos, busca, filtroOrigem, filtroTipo, filtroResp, dataDe, dataAte]);

  const colunas = useMemo(() => {
    const mapa = new Map<EtapaFunilId, OrcamentoFunil[]>(ETAPAS_FUNIL.map((etapa) => [etapa.id, []]));
    for (const item of filtrados) mapa.get(etapaDoStatus(item.status))?.push(item);
    for (const lista of mapa.values()) lista.sort(ordenar);
    return mapa;
  }, [filtrados]);

  const resumo = useMemo(() => {
    const abertos = ativos.filter((item) => !['fechado', 'perdido'].includes(etapaDoStatus(item.status)));
    const followUpHoje = abertos.filter((item) => followUpVencido(item, agora)).length;
    return {
      total: ativos.length,
      abertos: abertos.length,
      valorAberto: abertos.reduce((soma, item) => soma + (Number(item.valor_estimado) || 0), 0),
      followUpHoje,
    };
  }, [ativos, agora]);

  const followUpsVencidos = useMemo(() => ativos.filter((item) => followUpVencido(item, agora)), [ativos, agora]);

  // Proposta com follow-up vencido vai sozinha para a coluna Follow up.
  const autoMovidos = useRef(new Set<string>());
  useEffect(() => {
    if (carregando) return;
    const vencidos = ativos.filter((item) => etapaDoStatus(item.status) === 'proposta_enviada' && followUpVencido(item, agora) && !autoMovidos.current.has(item.id));
    if (!vencidos.length) return;
    vencidos.forEach((item) => autoMovidos.current.add(item.id));
    void Promise.allSettled(vencidos.map((item) => moverParaFollowUpVencido(item))).then((resultados) => {
      const salvos = new Map<string, OrcamentoFunil>();
      resultados.forEach((r, i) => { if (r.status === 'fulfilled') salvos.set(vencidos[i].id, r.value); });
      if (!salvos.size) return;
      setOrcamentos((lista) => lista.map((o) => {
        const novo = salvos.get(o.id);
        return novo ? { ...o, ...novo, valor_estimado: Number(novo.valor_estimado) || 0 } : o;
      }));
    });
  }, [ativos, agora, carregando]);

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
    // Proposta sem valor ou tipo: pergunta antes, para o funil mostrar quanto está em jogo.
    const semTipo = !item.tipo_trabalho || item.tipo_trabalho === 'Não informado';
    if (etapa === 'proposta_enviada' && etapaDoStatus(item.status) !== etapa && (!(Number(item.valor_estimado) > 0) || semTipo)) {
      setValorProposta(Number(item.valor_estimado) > 0 ? String(item.valor_estimado) : '');
      setTipoProposta(semTipo ? '' : item.tipo_trabalho || '');
      setPropostaPendente(item);
      return;
    }
    void mover(item, etapa);
  }, [mover]);

  const confirmarProposta = async (salvarDados: boolean) => {
    if (!propostaPendente) return;
    let item = propostaPendente;
    setPropostaPendente(null);
    if (salvarDados) {
      const valor = lerValorDigitado(valorProposta);
      const campos: { valor_estimado?: number; tipo_trabalho?: string } = {};
      if (valor > 0) campos.valor_estimado = valor;
      if (tipoProposta.trim()) campos.tipo_trabalho = tipoProposta.trim();
      if (Object.keys(campos).length) {
        try {
          const salvo = await atualizarValorETipo(item.id, campos);
          item = { ...item, ...salvo, valor_estimado: Number(salvo.valor_estimado) || 0 };
          setOrcamentos((lista) => lista.map((o) => (o.id === item.id ? item : o)));
        } catch (erro) {
          onNotificar(erro instanceof Error ? erro.message : 'Não foi possível salvar o valor.', true);
        }
      }
    }
    await mover(item, 'proposta_enviada');
  };

  const bloquearUm = async (item: OrcamentoFunil) => {
    try {
      await atualizarOrcamentosEmMassa([item.id], { bloqueado: true });
      setOrcamentos((lista) => lista.map((o) => (o.id === item.id ? { ...o, bloqueado: true, updated_at: new Date().toISOString() } : o)));
      setDetalhe(null);
      onDadosAlterados?.();
      onNotificar(`${item.cliente_nome || 'Contato'} bloqueado. Está na aba Bloqueados.`);
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível bloquear.', true);
    }
  };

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
    if (!(await confirmar({ titulo: `Excluir o orçamento de ${item.cliente_nome}?`, texto: 'Ele vai para a Lixeira. Dá para recuperar por 30 dias em Configurações › Lixeira.', botao: 'Excluir' }))) return;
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
      setOrcamentos((lista) => lista.map((o) => (ids.includes(o.id) ? { ...o, bloqueado: true, updated_at: new Date().toISOString() } : o)));
      onDadosAlterados?.();
      onNotificar(`${ids.length} ${ids.length === 1 ? 'contato bloqueado' : 'contatos bloqueados'}. ${ids.length === 1 ? 'Ele está' : 'Eles estão'} na aba Bloqueados.`);
      limparSelecao();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível bloquear.', true);
    }
  };

  const desbloquear = async (ids: string[]) => {
    if (!ids.length) return;
    setTrabalhandoEmMassa(true);
    try {
      await desbloquearOrcamentos(ids);
      const agoraIso = new Date().toISOString();
      setOrcamentos((lista) => lista.map((o) => (ids.includes(o.id)
        ? { ...o, bloqueado: false, status: 'novo', motivo_perda: null, etapa_perda: null, updated_at: agoraIso }
        : o)));
      setAgora(Date.now());
      onDadosAlterados?.();
      onNotificar(`${ids.length === 1 ? 'Contato desbloqueado e de volta' : `${ids.length} contatos desbloqueados e de volta`} em Novos orçamentos.`);
      limparSelecao();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível desbloquear.', true);
    } finally {
      setTrabalhandoEmMassa(false);
    }
  };

  const arrastando = arrastandoId ? orcamentos.find((o) => o.id === arrastandoId) || null : null;

  return (
    <div className="space-y-5 text-texto sm:space-y-6">
      <section className="obs-hero rounded-3xl p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.02em] text-sucesso">
              <Inbox className="h-4 w-4" /> Funil de vendas
            </p>
            <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-texto sm:text-3xl">
              Orçamentos
              <span className="obs-gold-badge rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums">{resumo.total}</span>
            </h1>
            <p className="mt-2 text-sm text-texto">Arraste cada orçamento pelas etapas, do primeiro contato até o contrato.</p>
          </div>
          <div className="grid grid-cols-[1fr_1.4fr_1fr] gap-2 sm:grid-cols-3 sm:gap-3">
            <Indicador rotulo="Em aberto" valor={String(resumo.abertos)} />
            <Indicador rotulo="Valor em aberto" valor={formatarMoeda(resumo.valorAberto)} destaque />
            <button type="button" onClick={() => setFollowUpsAberto(true)} className="text-left transition hover:brightness-125" aria-label="Ver follow-ups de hoje">
              <Indicador rotulo="Follow-up hoje" valor={String(resumo.followUpHoje)} alerta={resumo.followUpHoje > 0} />
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-[1fr_1fr_auto] gap-2 sm:flex sm:items-center">
          <label className="relative col-span-3 sm:flex-1">
            <span className="sr-only">Buscar orçamento</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, telefone ou tipo" className={`${CLASS_INPUT} pl-9`} />
          </label>
          <label className="col-span-3 sm:w-48">
            <span className="sr-only">Filtrar por origem</span>
            <select value={filtroOrigem} onChange={(e) => setFiltroOrigem(e.target.value)} className={CLASS_INPUT}>
              <option value="todas">Todas as origens</option>
              {origens.map((origem) => <option key={origem} value={origem}>{origem}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => setPainelFiltro((p) => (p === 'data' ? null : 'data'))} aria-expanded={painelFiltro === 'data'} className={`${CLASS_BOTAO_SECUNDARIO} ${dataDe || dataAte ? 'border-sucesso/50 text-sucesso' : ''}`}>
            <CalendarDays className="h-4 w-4" /> Data
          </button>
          <button type="button" onClick={() => setPainelFiltro((p) => (p === 'filtros' ? null : 'filtros'))} aria-expanded={painelFiltro === 'filtros'} className={`${CLASS_BOTAO_SECUNDARIO} ${filtroTipo !== 'todos' || filtroResp !== 'todos' ? 'border-sucesso/50 text-sucesso' : ''}`}>
            <List className="h-4 w-4" /> Filtros
          </button>
          <button type="button" onClick={carregar} className={CLASS_BOTAO_SECUNDARIO} aria-label="Atualizar orçamentos">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => setNovoAberto(true)} className={`${CLASS_BOTAO_PRIMARIO} col-span-3`}>
            <Plus className="h-4 w-4" /> Novo orçamento
          </button>
        </div>
        {painelFiltro && (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-linha bg-superficie p-3">
            {painelFiltro === 'data' ? (
              <>
                <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">De
                  <input type="date" value={dataDe} onChange={(e) => setDataDe(e.target.value)} className={CLASS_INPUT} />
                </label>
                <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Até
                  <input type="date" value={dataAte} onChange={(e) => setDataAte(e.target.value)} className={CLASS_INPUT} />
                </label>
                <button type="button" onClick={() => { setDataDe(''); setDataAte(''); }} className={CLASS_BOTAO_SECUNDARIO}>Limpar datas</button>
              </>
            ) : (
              <>
                <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Tipo de trabalho
                  <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={CLASS_INPUT}>
                    <option value="todos">Todos</option>
                    {tiposTrabalho.map((t) => <option key={t.nome} value={t.nome}>{t.nome}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Responsável
                  <select value={filtroResp} onChange={(e) => setFiltroResp(e.target.value)} className={CLASS_INPUT}>
                    <option value="todos">Todos</option>
                    {equipeNomes.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => { setFiltroTipo('todos'); setFiltroResp('todos'); }} className={CLASS_BOTAO_SECUNDARIO}>Limpar filtros</button>
              </>
            )}
          </div>
        )}
      </section>

      <div role="tablist" aria-label="Modo de visualização" className="flex max-[359px]:[&_svg]:hidden rounded-2xl border border-linha bg-superficie p-1 sm:inline-flex">
        <button type="button" role="tab" aria-selected={visao === 'funil'} onClick={() => setVisao('funil')}
          className={`inline-flex min-h-10 items-center grow justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 sm:grow-0 sm:gap-2 sm:px-4 text-sm font-semibold transition ${visao === 'funil' ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
          <KanbanSquare className="h-4 w-4" /> Kanban
        </button>
        <button type="button" role="tab" aria-selected={visao === 'lista'} onClick={() => setVisao('lista')}
          className={`inline-flex min-h-10 items-center grow justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 sm:grow-0 sm:gap-2 sm:px-4 text-sm font-semibold transition ${visao === 'lista' ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
          <List className="h-4 w-4" /> Ver todos
        </button>
        <button type="button" role="tab" aria-selected={visao === 'whatsapp'} onClick={() => setVisao('whatsapp')}
          className={`inline-flex min-h-10 items-center grow justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 sm:grow-0 sm:gap-2 sm:px-4 text-sm font-semibold transition ${visao === 'whatsapp' ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
          <MessageCircle className="h-4 w-4" /> WhatsApp
          {naoLidas > 0 && <span className="rounded-full bg-primaria px-1.5 text-xs font-bold text-texto-sobre-primaria">{naoLidas}</span>}
        </button>
        {(bloqueados.length > 0 || visao === 'bloqueados') && (
          <button type="button" role="tab" aria-selected={visao === 'bloqueados'} onClick={() => { limparSelecao(); setVisao('bloqueados'); }}
            className={`inline-flex min-h-10 items-center grow justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 sm:grow-0 sm:gap-2 sm:px-4 text-sm font-semibold transition ${visao === 'bloqueados' ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
            <ShieldOff className="h-4 w-4" /> Bloqueados
            <span className="rounded-full border border-linha px-1.5 text-xs font-bold tabular-nums">{bloqueados.length}</span>
          </button>
        )}
      </div>

      {followUpsVencidos.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-linha bg-superficie px-4 py-3">
          <Send className="h-4 w-4 shrink-0 text-aviso" />
          <p className="min-w-0 flex-1 text-sm text-texto-suave">
            <strong className="text-texto">{followUpsVencidos.length} {followUpsVencidos.length === 1 ? 'cliente precisa' : 'clientes precisam'} de follow-up hoje.</strong>{' '}
            A mensagem já está pronta.
          </p>
          <button type="button" onClick={() => setFollowUpsAberto(true)} className="inline-flex min-h-9 items-center rounded-xl bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90">
            Fazer agora
          </button>
        </div>
      )}

      {erroCarga && (
        <div role="alert" className="rounded-2xl border border-alerta/40 bg-superficie p-4 text-sm text-alerta">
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
          onAguardando={setAguardando}
          pedidoConversa={pedidoConversa}
          ativa={visao === 'whatsapp'}
        />
      </div>

      <SituacoesContext.Provider value={situacoes}>
      <AguardandoContext.Provider value={aguardando}>
      <CadastrosContext.Provider value={{ mapa: cadastros, copiar: copiarCadastro }}>
      {visao === 'bloqueados' && (
        <ListaBloqueados itens={bloqueados} ocupado={trabalhandoEmMassa} onDesbloquear={(ids) => void desbloquear(ids)} />
      )}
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
      </AguardandoContext.Provider>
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
            <button type="button" onClick={() => { setPerdaEmMassa(false); void moverEmMassa('perdido', motivo); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-alerta px-4 text-sm font-bold text-sobre-status transition hover:bg-alerta/90">
              <Ban className="h-4 w-4" /> Marcar como não fechado
            </button>
          </div>
        )}
      >
        <div className="grid gap-2">
          {MOTIVOS_PERDA_FUNIL.map((opcao) => (
            <label key={opcao} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm transition ${motivo === opcao ? 'border-alerta/40 bg-superficie text-texto' : 'border-linha text-texto hover:border-linha-forte'}`}>
              <input type="radio" name="motivo-perda-massa" value={opcao} checked={motivo === opcao} onChange={() => setMotivo(opcao)} className="accent-primaria" />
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
            <button type="button" onClick={() => void confirmarExclusaoEmMassa()} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-alerta px-5 text-sm font-bold text-sobre-status transition hover:bg-alerta/90">Confirmar</button>
          </div>
        )}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-superficie text-alerta border-alerta/40 border"><Trash2 className="h-5 w-5" /></span>
          <p className="pt-1 text-sm text-texto">Tem certeza que deseja excluir {selecionadosItens.length} orçamento(s)? Eles vão para a Lixeira e dá para recuperar por 30 dias. As conversas de WhatsApp continuam guardadas.</p>
        </div>
      </ObsidianModal>

      <ObsidianModal
        open={bloquearEmMassa}
        onClose={() => setBloquearEmMassa(false)}
        title="Confirmar ação"
        footer={(
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBloquearEmMassa(false)} className={CLASS_BOTAO_SECUNDARIO}>Cancelar</button>
            <button type="button" onClick={() => void confirmarBloqueioEmMassa()} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-alerta px-5 text-sm font-bold text-sobre-status transition hover:bg-alerta/90">Confirmar</button>
          </div>
        )}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-superficie text-alerta border-alerta/40 border"><Ban className="h-5 w-5" /></span>
          <p className="pt-1 text-sm text-texto">Bloquear {selecionadosItens.length} contato(s)? Eles saem do funil e vão para a aba Bloqueados. As mensagens continuam chegando no seu WhatsApp, mas não entram no CRM nem geram aviso. Você pode desbloquear quando quiser.</p>
        </div>
      </ObsidianModal>

      {/* Valor e tipo ao enviar a proposta */}
      <ObsidianModal
        open={Boolean(propostaPendente)}
        onClose={() => setPropostaPendente(null)}
        title="Qual o valor da proposta?"
        description={propostaPendente ? `Orçamento de ${propostaPendente.cliente_nome}. Assim o funil mostra quanto está em jogo.` : undefined}
        footer={(
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => void confirmarProposta(false)} className={CLASS_BOTAO_SECUNDARIO}>Pular</button>
            <button type="button" onClick={() => void confirmarProposta(true)} className={CLASS_BOTAO_PRIMARIO}>
              <Send className="h-4 w-4" /> Salvar e mover
            </button>
          </div>
        )}
      >
        <div className="grid gap-3">
          <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Valor (R$)
            <input inputMode="decimal" value={valorProposta} onChange={(e) => setValorProposta(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="Ex.: 2500" className={CLASS_INPUT} autoFocus />
          </label>
          <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Tipo de trabalho
            <input list="tipos-proposta" value={tipoProposta} onChange={(e) => setTipoProposta(e.target.value)} placeholder="Ex.: Casamento" className={CLASS_INPUT} />
            <datalist id="tipos-proposta">
              {tiposTrabalho.map((t) => <option key={t.nome} value={t.nome} />)}
            </datalist>
          </label>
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
            <button type="button" onClick={() => void confirmarPerda()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-alerta px-4 text-sm font-bold text-sobre-status transition hover:bg-alerta/90">
              <Ban className="h-4 w-4" /> Marcar como não fechado
            </button>
          </div>
        )}
      >
        <div className="grid gap-2">
          {MOTIVOS_PERDA_FUNIL.map((opcao) => (
            <label key={opcao} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm transition ${motivo === opcao ? 'border-alerta/40 bg-superficie text-texto' : 'border-linha text-texto hover:border-linha-forte'}`}>
              <input type="radio" name="motivo-perda" value={opcao} checked={motivo === opcao} onChange={() => setMotivo(opcao)} className="accent-primaria" />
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
            onBloquear={() => void bloquearUm(detalhe)}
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

function ListaBloqueados({
  itens, ocupado, onDesbloquear,
}: {
  itens: OrcamentoFunil[];
  ocupado: boolean;
  onDesbloquear: (ids: string[]) => void;
}) {
  if (!itens.length) {
    return (
      <p className="rounded-2xl border border-dashed border-linha bg-superficie p-8 text-center text-sm text-texto-suave">
        Nenhum contato bloqueado. Para bloquear, marque o cartão no funil e escolha Bloquear.
      </p>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-linha bg-superficie">
      <p className="border-b border-linha bg-superficie-suave px-4 py-3 text-sm text-texto">
        Contatos pessoais que não devem virar orçamento. As mensagens deles continuam no seu WhatsApp, mas não entram no CRM nem geram aviso.
      </p>
      <ul>
        {itens.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-3 border-b border-linha px-4 py-3 text-sm last:border-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-texto">{item.cliente_nome || item.cliente_telefone}</span>
              <span className="block truncate text-xs text-texto-suave">
                {item.cliente_telefone || 'Sem telefone'} · {item.origem || 'Outro'}
                {item.updated_at ? ` · bloqueado em ${formatarDataLocal(item.updated_at)}` : ''}
              </span>
            </span>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => onDesbloquear([item.id])}
              className="obs-press inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-linha-forte bg-superficie-suave px-3 text-xs font-semibold text-texto transition hover:border-sucesso/40 hover:text-sucesso disabled:opacity-50"
            >
              <Undo2 className="h-3.5 w-3.5" /> Desbloquear e voltar para orçamentos
            </button>
          </li>
        ))}
      </ul>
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
    return <p className="rounded-2xl border border-dashed border-linha bg-superficie p-8 text-center text-sm text-texto-suave">Nenhum orçamento encontrado.</p>;
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-linha bg-superficie">
      <div className="hidden grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_6rem] items-center gap-3 border-b border-linha bg-superficie-suave px-4 py-2.5 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave md:grid">
        <CaixaSelecao marcada={marcados === ids.length} parcial={marcados > 0 && marcados < ids.length} rotulo="Selecionar todos" onAlternar={() => onSelecionarTodos(ids)} />
        <span>Cliente</span><span>Tipo · Origem</span><span>Etapa</span><span>Responsável</span><span className="text-right">Valor</span>
      </div>
      <ul>
        {itens.map((item) => {
          const etapa = etapaDoStatus(item.status);
          const tom = TONS[ETAPAS_FUNIL.find((e) => e.id === etapa)?.tom || 'zinc'] || TONS.zinc;
          return (
            <li key={item.id} className={`grid cursor-pointer grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-linha px-4 py-3 text-sm transition last:border-0 hover:bg-superficie-suave md:grid-cols-[2rem_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_6rem] ${selecionados.has(item.id) ? 'border-primaria bg-superficie-suave text-texto' : ''}`} onClick={() => onAbrir(item)}>
              <CaixaSelecao marcada={selecionados.has(item.id)} rotulo={`Selecionar ${item.cliente_nome}`} onAlternar={() => onSelecionar(item.id)} />
              <span className="min-w-0">
                <span className="block truncate font-bold text-texto">{item.cliente_nome || item.cliente_telefone}</span>
                <span className="block truncate text-xs text-texto-suave md:hidden">{item.tipo_trabalho || 'Sem tipo'} · {item.origem || 'Outro'}</span>
              </span>
              <span className="hidden min-w-0 truncate text-xs text-texto-suave md:block">{item.tipo_trabalho || 'Sem tipo'} · <span className="font-semibold text-texto-suave">{item.origem || 'Outro'}</span></span>
              <span className="hidden md:block"><span className={`inline-flex items-center gap-1.5 rounded-full border border-linha px-2 py-0.5 text-xs font-semibold ${tom.faixa} ${tom.cabecalho}`}><span className={`h-1.5 w-1.5 rounded-full ${tom.ponto}`} />{rotuloEtapa(etapa)}</span></span>
              <span className="hidden truncate text-xs text-texto md:block">{item.responsavel || '—'}</span>
              <span className="text-right text-xs font-bold tabular-nums text-texto">{Number(item.valor_estimado) > 0 ? formatarMoeda(item.valor_estimado) : '—'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Indicador({ rotulo, valor, destaque, alerta }: { rotulo: string; valor: string; destaque?: boolean; alerta?: boolean }) {
  return (
    <div className="obs-card h-full rounded-2xl border px-2.5 py-2.5 sm:px-4">
      <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave sm:text-xs">{rotulo}</p>
      <p className={`mt-1 truncate text-sm font-bold tabular-nums sm:text-lg ${alerta ? 'text-aviso' : destaque ? 'text-texto-destaque' : 'text-texto'}`}>{valor}</p>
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
  // Não fechados cresce sem parar: mostra os mais recentes e o resto com um clique.
  const LIMITE_RECOLHIDO = 3;
  const [expandida, setExpandida] = useState(false);
  const recolhivel = id === 'perdido' && itens.length > LIMITE_RECOLHIDO;
  const visiveis = recolhivel && !expandida ? itens.slice(0, LIMITE_RECOLHIDO) : itens;
  const soma = itens.reduce((total, item) => total + (Number(item.valor_estimado) || 0), 0);
  const idsColuna = itens.map((item) => item.id);
  const qtdSelecionada = idsColuna.filter((itemId) => selecionados.has(itemId)).length;
  const colunaMarcada = idsColuna.length > 0 && qtdSelecionada === idsColuna.length;

  return (
    <section
      ref={setNodeRef}
      aria-label={`${titulo}: ${itens.length} orçamentos`}
      className={`flex w-[82vw] max-w-[340px] shrink-0 flex-col gap-1.5 transition-[background-color,box-shadow,transform] duration-200 sm:w-[310px] lg:w-auto lg:min-w-0 lg:max-w-none lg:h-[calc(100dvh-330px)] lg:min-h-[420px] ${estilo.coluna} ${isOver ? 'scale-[1.01] ring-2 ring-primaria/50 border-primaria bg-superficie-suave text-texto' : ''}`}
    >
      <header
        className={`rounded-t-xl border border-linha px-3 pb-2.5 pt-3 pr-7 ${estilo.faixa}`}
        style={{ clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)' }}
      >
        <h2 className={`flex items-center gap-2 text-sm font-bold uppercase tracking-[-0.02em] ${estilo.cabecalho}`}>
          <CaixaSelecao marcada={colunaMarcada} parcial={qtdSelecionada > 0 && !colunaMarcada} desabilitada={idsColuna.length === 0} rotulo={`Selecionar todos de ${titulo}`} onAlternar={() => onSelecionarColuna(idsColuna)} />
          <span className={`h-2 w-2 shrink-0 rounded-full ${estilo.ponto}`} />
          <span className="min-w-0 break-words leading-tight">{titulo}</span>
        </h2>
        <p className="mt-1 flex items-center gap-1.5 pl-7 text-xs text-texto-suave">
          <span><AnimatedNumber value={itens.length} className="font-bold text-texto-suave" /> {itens.length === 1 ? 'orçamento' : 'orçamentos'}</span>
          {soma > 0 && <><span aria-hidden="true">·</span><AnimatedNumber value={soma} format={formatarMoeda} className="font-semibold text-texto-suave" /></>}
        </p>
      </header>
      <motion.div layoutScroll className="flex min-h-[180px] flex-1 flex-col gap-2 rounded-xl border border-linha bg-superficie p-2 lg:min-h-0 lg:overflow-y-auto">
        {carregando && itens.length === 0 && [0, 1].map((n) => <div key={n} className="obs-shimmer h-24 rounded-xl" />)}
        {!carregando && itens.length === 0 && (
          <p className={`m-auto rounded-xl border border-dashed px-4 py-6 text-center text-xs transition-colors ${isOver ? 'border-sucesso/50 text-sucesso' : 'border-linha text-texto-suave'}`}>Arraste um orçamento para cá</p>
        )}
        <AnimatePresence initial={false}>
          {visiveis.map((item, indice) => (
            <CartaoArrastavel key={item.id} item={item} etapa={id} agora={agora} indice={indice} onAbrir={onAbrir} onMover={onMover} selecionado={selecionados.has(item.id)} onSelecionar={onSelecionar} />
          ))}
        </AnimatePresence>
        {recolhivel && (
          <button type="button" onClick={() => setExpandida((v) => !v)} className="obs-press min-h-11 rounded-xl border border-dashed border-linha px-3 text-xs font-semibold text-texto-suave transition hover:border-linha-forte hover:text-texto">
            {expandida ? 'Mostrar menos' : `Ver mais ${itens.length - LIMITE_RECOLHIDO}`}
          </button>
        )}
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
  const esperandoDesde = useContext(AguardandoContext).get(digitosTelefone(item.cliente_telefone));
  const esperandoMin = esperandoDesde ? Math.max(0, Math.floor((agora - Date.parse(esperandoDesde)) / 60000)) : null;
  const esperandoTexto = esperandoMin === null ? '' : esperandoMin < 60 ? `${esperandoMin} min` : esperandoMin < 1440 ? `${Math.floor(esperandoMin / 60)} h` : `${Math.floor(esperandoMin / 1440)} ${Math.floor(esperandoMin / 1440) === 1 ? 'dia' : 'dias'}`;

  return (
    <article
      onClick={() => onAbrir?.(item)}
      className={`group relative cursor-grab overflow-hidden rounded-xl border bg-superficie p-3 text-left transition duration-150 hover:-translate-y-0.5 hover:border-linha-forte active:cursor-grabbing ${
        sobreposto ? 'rotate-[1.5deg] scale-[1.03] border-sucesso/50 shadow-cartao' : selecionado ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha'
      }`}
    >
      {aberto && (followUpVencido || parado >= 3) && (
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${followUpVencido ? 'bg-aviso' : 'bg-aviso/60'}`} />
      )}
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm font-bold text-texto">{item.cliente_nome || item.cliente_telefone}</h3>
        {item.responsavel && (
          <span title={`Responsável: ${item.responsavel}`} className="shrink-0 rounded-md bg-superficie-suave px-1.5 py-0.5 text-xs font-bold text-sucesso">{iniciais(item.responsavel)}</span>
        )}
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
        <p className="min-w-0 truncate text-texto-suave">{item.tipo_trabalho || 'Sem tipo'} · <span className="font-semibold text-texto-suave">{item.origem || 'Outro'}</span></p>
        {Number(item.valor_estimado) > 0 && <span className="shrink-0 font-bold tabular-nums text-texto">{formatarMoeda(item.valor_estimado)}</span>}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        {aberto && esperandoMin !== null && (
          <span title="O cliente mandou mensagem e ainda não teve resposta" className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${esperandoMin >= 15 ? 'bg-superficie text-alerta border border-alerta/40' : 'bg-superficie text-aviso border border-aviso/40'}`}>
            <MessageCircle className="h-3 w-3" /> Esperando resposta há {esperandoTexto}
          </span>
        )}
        {aberto && parado > 0 && (
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${parado >= 3 ? 'bg-superficie text-aviso border border-aviso/40' : 'bg-superficie-suave text-texto-suave'}`}>
            <Clock className="h-3 w-3" /> {parado} {parado === 1 ? 'dia' : 'dias'} parado
          </span>
        )}
        {aberto && !Number.isNaN(followUp) && (
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${followUpVencido ? 'bg-superficie font-semibold text-aviso border border-aviso/40' : 'bg-superficie-suave text-texto-suave'}`}>
            {followUpVencido ? <span className="obs-pulse-dot h-1.5 w-1.5 rounded-full bg-aviso" /> : <Send className="h-3 w-3" />} {followUpVencido ? 'Follow-up hoje' : `Follow-up ${formatarDataLocal(item.proximo_followup_em)}`}
          </span>
        )}
        {item.bloqueado && (
          <span className="inline-flex items-center gap-1 rounded-md bg-superficie px-1.5 py-0.5 font-semibold text-alerta border-alerta/40 border"><Ban className="h-3 w-3" /> Bloqueado</span>
        )}
        {etapaAtual === 'perdido' && item.motivo_perda && (
          <span className="rounded-md bg-superficie px-1.5 py-0.5 font-semibold text-alerta border-alerta/40 border">{item.motivo_perda}</span>
        )}
        {situacao ? (
          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${situacao.classe}`}>
            <FileSignature className="h-3 w-3" /> {situacao.rotulo}
          </span>
        ) : etapaAtual === 'fechado' && (
          <span className="inline-flex items-center gap-1 rounded-md bg-superficie px-1.5 py-0.5 font-semibold text-aviso border border-aviso/40">
            <FileSignature className="h-3 w-3" /> Fechado · falta o contrato
          </span>
        )}
        {etapaAtual !== 'perdido' && !situacao && (
          cadastroCard?.preenchido_em ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-superficie-suave px-1.5 py-0.5 font-semibold text-sucesso"><Check className="h-3 w-3" /> Dados recebidos</span>
          ) : cadastroCard ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-destaque/30 px-1.5 py-0.5 font-semibold text-texto-suave"><Clock className="h-3 w-3" /> Aguardando dados</span>
          ) : null
        )}
        {!sobreposto && etapaAtual === 'proposta_enviada' && onMover && (
          <button
            type="button"
            onPointerDown={parar}
            onClick={(e) => { parar(e); onMover(item, 'follow_up'); }}
            className="inline-flex items-center gap-1 rounded-md border border-aviso/30 bg-superficie px-1.5 py-0.5 font-semibold text-aviso transition hover:bg-superficie-suave"
          >
            <UserX className="h-3 w-3" /> Não respondeu
          </button>
        )}
      </div>

      <div className="mt-2.5 grid gap-2" onPointerDown={sobreposto ? undefined : parar}>
        <span className="inline-flex min-w-0 items-center gap-1 text-xs font-semibold text-texto">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-texto-suave" />
          <span className="truncate">{dataCriacao ? formatarDataLocal(dataCriacao) : 'Sem data'}</span>
        </span>
        {!sobreposto && (
          <div className="flex w-full items-center gap-1.5">
            {onSelecionar && <CaixaSelecao marcada={Boolean(selecionado)} rotulo={`Selecionar ${item.cliente_nome}`} onAlternar={() => onSelecionar(item.id)} />}
            {aberto && (
              <button
                type="button"
                onClick={(e) => { parar(e); void copiarCadastroCard(item); }}
                aria-label={`Copiar link para ${item.cliente_nome} preencher os dados`}
                title="Copiar link para o cliente preencher os dados"
                className="obs-press inline-flex h-11 min-w-0 sm:h-7 flex-1 items-center justify-center gap-1 rounded-full bg-superficie-suave px-2 text-xs font-semibold text-texto transition hover:bg-linha-forte"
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
                className="obs-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-alerta/40 bg-superficie text-alerta transition hover:bg-superficie-suave"
              >
                <XCircle className="h-3.5 w-3.5" />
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
                className="obs-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primaria text-texto-sobre-primaria transition hover:bg-primaria/90"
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
      className={`obs-press relative flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors after:absolute after:-inset-3 after:content-[""] disabled:opacity-30 ${marcada || parcial ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha-forte bg-superficie text-transparent hover:border-texto-suave'}`}
    >
      {parcial ? <span className="h-0.5 w-2.5 rounded bg-texto-sobre-primaria" /> : <Check className="h-3.5 w-3.5" />}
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
        className="obs-press inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-linha-forte bg-superficie-suave px-3 text-xs font-semibold text-texto transition hover:bg-linha/50 disabled:opacity-50"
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
            className="absolute bottom-full left-1/2 z-50 mb-2 max-h-72 w-52 max-w-[80vw] -translate-x-1/2 overflow-y-auto rounded-xl border border-linha-forte bg-superficie-suave shadow-cartao"
          >
            <p className="sticky top-0 border-b border-linha bg-superficie-suave px-3 py-2 text-xs font-bold text-texto">{titulo}</p>
            {opcoes.length === 0 && !vazio && <p className="px-3 py-3 text-xs text-texto-suave">Nada cadastrado ainda.</p>}
            {opcoes.map((opcao) => (
              <button key={opcao} type="button" role="menuitem" onClick={() => escolher(opcao)} className="block w-full border-b border-linha px-3 py-2.5 text-left text-xs font-medium text-texto transition last:border-0 hover:bg-superficie-suave hover:text-texto">
                {opcao}
              </button>
            ))}
            {vazio && (
              <button type="button" role="menuitem" onClick={() => escolher('')} className="block w-full px-3 py-2.5 text-left text-xs font-medium text-alerta transition hover:bg-superficie-suave">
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
      className="fixed inset-x-3 bottom-[4.75rem] z-40 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-2 rounded-2xl border border-linha-forte bg-fundo p-2.5 shadow-cartao lg:bottom-6"
    >
      <span className="whitespace-nowrap px-1.5 text-xs font-bold text-texto">{total} {total === 1 ? 'selecionado' : 'selecionados'}</span>
      <button type="button" onClick={onLimpar} className="obs-press inline-flex min-h-10 items-center rounded-lg border border-linha-forte bg-superficie-suave px-3 text-xs font-semibold text-texto hover:bg-linha/50">Limpar</button>
      <button type="button" disabled={ocupado} onClick={onExcluir} className="obs-press inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-alerta px-3 text-xs font-bold text-sobre-status hover:bg-alerta/90 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Excluir</button>
      <button type="button" disabled={ocupado} onClick={onBloquear} className="obs-press inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-linha-forte bg-superficie-suave px-3 text-xs font-semibold text-texto hover:bg-linha/50 disabled:opacity-50"><Ban className="h-3.5 w-3.5" /> Bloquear</button>
      <MenuAcao titulo="Mover para" desabilitado={ocupado} opcoes={ETAPAS_FUNIL.map((e) => e.label)} onEscolher={(label) => { const etapa = ETAPAS_FUNIL.find((e) => e.label === label); if (etapa) onMover(etapa.id); }} />
      <MenuAcao titulo="Responsável" desabilitado={ocupado} opcoes={equipe} vazio="Remover responsável" onEscolher={onResponsavel} />
      <MenuAcao titulo="Origem" desabilitado={ocupado} opcoes={origens} onEscolher={onOrigem} />
      <MenuAcao titulo="Tipo de trabalho" desabilitado={ocupado} opcoes={tipos} onEscolher={onTipo} />
    </motion.div>
  );
}

function DetalheOrcamento({
  item, onMover, onExcluir, onBloquear, onCriarContrato, onConversar, situacao, onVerContrato, contratoId, cadastro, onGerarCadastro,
}: {
  item: OrcamentoFunil;
  onMover: (etapa: EtapaFunilId) => void;
  onExcluir: () => void;
  onBloquear?: () => void;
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
  const SECAO = 'mb-2 mt-1 text-xs font-extrabold uppercase tracking-[0.02em] text-texto';
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3 border-b border-linha">
        <div role="tablist" aria-label="Seções do orçamento" className="flex gap-1">
          {([['info', 'Informações'], ['followup', 'Follow Up']] as const).map(([id, rotulo]) => (
            <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
              className={`relative min-h-11 px-3 text-sm font-semibold transition-colors ${aba === id ? 'text-sucesso' : 'text-texto-suave hover:text-texto'}`}>
              {rotulo}
              {aba === id && <motion.span layoutId="detalhe-orcamento-aba" transition={MOLA} className="absolute inset-x-0 -bottom-px h-0.5 rounded bg-primaria" />}
            </button>
          ))}
        </div>
        {aberto && (
          <button type="button" onClick={() => onMover('perdido')} className="obs-press mb-1.5 inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-alerta/40 bg-superficie px-3 text-xs font-bold text-alerta transition hover:bg-superficie-suave">
            <Ban className="h-3.5 w-3.5" /> Marcar como perdido
          </button>
        )}
      </div>

      {aba === 'info' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-linha bg-fundo px-4 py-3">
            <p className="text-xs text-texto-suave">Número do Orçamento</p>
            <p className="mt-0.5 text-base font-extrabold tracking-[0.02em] text-texto">{numero}</p>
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
              <div className="space-y-2 rounded-xl border border-linha bg-fundo p-3 text-sm">
                {cadastro?.preenchido_em ? (
                  <p className="flex items-center gap-2 font-semibold text-sucesso"><Check className="h-4 w-4" /> O cliente já preencheu: {String(cadastro.dados.tipo_documento === 'cnpj' ? 'empresa' : 'pessoa física')}, {cadastro.dados.cidade || 'endereço informado'}. Ao criar o contrato, tudo já vem preenchido.</p>
                ) : cadastro ? (
                  <p className="flex items-center gap-2 text-texto-suave"><Clock className="h-4 w-4" /> Link enviado, aguardando o cliente preencher.</p>
                ) : (
                  <p className="text-texto">Envie um link para o cliente preencher CPF/CNPJ, endereço e demais dados. Assim o contrato já nasce completo.</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {cadastro ? (
                    <>
                      <button type="button" onClick={onGerarCadastro} className={CLASS_BOTAO_SECUNDARIO}><Link2 className="h-4 w-4" /> Copiar link</button>
                      {item.cliente_telefone && (
                        <a href={linkWhatsApp(item.cliente_telefone, mensagemCadastro(item, urlCadastroCliente(cadastro.token))) || '#'} target="_blank" rel="noreferrer" className={CLASS_BOTAO_SECUNDARIO}>
                          <MessageCircle className="h-4 w-4 text-sucesso" /> Enviar pelo WhatsApp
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
              <p className="rounded-xl border border-linha bg-fundo p-3 text-sm text-texto">{item.observacoes}</p>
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
            <p className="whitespace-pre-wrap rounded-xl border border-linha bg-fundo p-3 text-sm text-texto">{mensagemFollowUp(item)}</p>
          </div>
          {whatsapp && (
            <a href={linkWhatsApp(item.cliente_telefone, mensagemFollowUp(item)) || whatsapp} target="_blank" rel="noreferrer" className={CLASS_BOTAO_PRIMARIO}>
              <Send className="h-4 w-4" /> Enviar follow-up no WhatsApp
            </a>
          )}
        </div>
      )}

      {contratoId && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-linha bg-fundo p-3">
          <FileSignature className="h-4 w-4 text-sucesso" />
          <span className="text-sm text-texto">Contrato ligado</span>
          {situacao && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${situacao.classe}`}>{situacao.rotulo}</span>}
          {onVerContrato && (
            <button type="button" onClick={() => onVerContrato(contratoId)} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:border-linha-forte">
              Ver contrato
            </button>
          )}
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Mover para</p>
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
                className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-sm transition ${atual ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha text-texto hover:border-linha-forte hover:text-texto'}`}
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
            <MessageCircle className="h-4 w-4 text-sucesso" /> Abrir WhatsApp
          </a>
        )}
        {onCriarContrato && etapaAtual !== 'perdido' && !contratoId && (
          <button type="button" onClick={onCriarContrato} className={CLASS_BOTAO_PRIMARIO}>
            <FileSignature className="h-4 w-4" /> Criar contrato
          </button>
        )}
        {onBloquear && !item.bloqueado && (
          <button type="button" onClick={onBloquear} title="Contato pessoal: as mensagens não viram orçamento nem aviso" className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-texto-suave transition hover:text-alerta">
            <ShieldOff className="h-4 w-4" /> Bloquear contato
          </button>
        )}
        <button type="button" onClick={onExcluir} className={`${onBloquear && !item.bloqueado ? '' : 'ml-auto '}inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-texto-suave transition hover:text-alerta`}>
          <Trash2 className="h-4 w-4" /> Excluir
        </button>
      </div>
    </div>
  );
}

function Info({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-xl border border-linha bg-fundo px-3 py-2">
      <dt className="text-xs text-texto-suave">{rotulo}</dt>
      <dd className="mt-0.5 truncate font-semibold text-texto">{valor}</dd>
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
    const numero = lerValorDigitado(valor) || 0;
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

  const ROTULO = 'text-xs font-bold uppercase tracking-[0.02em] text-texto-suave';
  const tiposLista = [...new Set([...tiposTrabalho, ...(tipo && !tiposTrabalho.includes(tipo) ? [tipo] : [])])];
  const origensLista = [...new Set([...origens, ...(origem && !origens.includes(origem) ? [origem] : [])])];

  return (
    <ObsidianModal open={aberto} onClose={onFechar} title="Novo orçamento" description="Entra em Novos Orçamentos" widthClassName="sm:max-w-xl">
      <form onSubmit={(e) => void enviar(e)} className="grid gap-4">
        <div role="tablist" aria-label="Tipo de cliente" className="relative grid grid-cols-2 gap-1 rounded-xl border border-linha bg-superficie-suave p-1">
          {([['novo', 'Novo Lead'], ['existente', 'Cliente Existente']] as const).map(([valorModo, rotulo]) => (
            <button
              key={valorModo}
              type="button"
              role="tab"
              aria-selected={modo === valorModo}
              onClick={() => trocarModo(valorModo)}
              className={`relative min-h-11 rounded-lg text-sm font-semibold transition-colors ${modo === valorModo ? 'text-texto-sobre-primaria' : 'text-texto hover:text-texto'}`}
            >
              {modo === valorModo && <motion.span layoutId="novo-orcamento-modo" transition={MOLA} className="absolute inset-0 rounded-lg bg-primaria" />}
              <span className="relative">{rotulo}</span>
            </button>
          ))}
        </div>

        {modo === 'existente' ? (
          <div className="grid gap-2">
            <label className={`grid gap-1.5 ${ROTULO}`}><span>Selecionar cliente <span className="text-alerta">*</span></span>
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" />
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
            <label className={`grid gap-1.5 ${ROTULO}`}><span>Nome do cliente <span className="text-alerta">*</span></span>
              <input required value={nome} onChange={(e) => setNome(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} autoComplete="off" />
            </label>
            <label className={`grid gap-1.5 ${ROTULO}`}>Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} autoComplete="off" />
            </label>
            <label className={`grid gap-1.5 ${ROTULO}`}><span>Telefone <span className="text-alerta">*</span></span>
              <span className="flex min-h-11 items-center gap-2 rounded-xl border border-linha bg-fundo px-3 focus-within:border-primaria">
                <span className="shrink-0 text-xs font-semibold text-texto-suave">🇧🇷 +55</span>
                <input required value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="(00) 00000-0000" className="min-w-0 flex-1 bg-transparent py-2 text-base font-normal normal-case tracking-normal text-texto outline-none placeholder:text-texto-suave sm:text-sm" />
              </span>
            </label>
          </>
        )}

        <label className={`grid gap-1.5 ${ROTULO}`}><span>Origem do orçamento <span className="text-alerta">*</span></span>
          <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`}>
            <option value="">Selecione…</option>
            {origensLista.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        <label className={`grid gap-1.5 ${ROTULO}`}><span>Tipo de trabalho <span className="text-alerta">*</span></span>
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

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-linha bg-superficie p-3">
          <input type="checkbox" checked={retroativo} onChange={(e) => setRetroativo(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primaria" />
          <span className="grid gap-0.5 text-sm text-texto">
            <span className="font-semibold">Orçamento retroativo</span>
            <span className="text-xs text-texto-suave">Marque para registrar um orçamento que você fez em uma data passada.</span>
          </span>
        </label>
        {retroativo && (
          <label className={`grid gap-1.5 ${ROTULO}`}><span>Data do orçamento <span className="text-alerta">*</span></span>
            <input type="date" value={dataRetro} max={dataLocalHoje()} onChange={(e) => setDataRetro(e.target.value)} className={`${CLASS_INPUT} font-normal normal-case tracking-normal`} />
          </label>
        )}

        <h3 className="mt-2 border-t border-linha pt-4 text-sm font-extrabold uppercase tracking-[0.02em] text-texto">Detalhes do orçamento</h3>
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

        <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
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
