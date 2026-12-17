'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Ban, CheckCheck, Clock, ExternalLink, MessageCircle, Search, Send, UserX, Zap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatarDataLocal, formatarHoraLocal } from '@/lib/crm-format';
import {
  RESPOSTAS_PRONTAS,
  agruparConversas,
  digitosTelefone,
  direcaoDe,
  enviarMensagemWhatsApp,
  envioPeloCrmConfigurado,
  listarMensagensWhatsApp,
  marcarMensagensLidas,
  preencherResposta,
  type ConversaWhatsApp,
  type MensagemWhatsApp,
  type PedidoConversa,
} from '@/lib/caixa-whatsapp';
import {
  ETAPAS_FUNIL,
  etapaDoStatus,
  linkWhatsApp,
  type EtapaFunilId,
  type OrcamentoFunil,
} from '@/lib/funil-orcamentos';
import { formatarMoeda } from '@/lib/crm-format';
import { useConta } from '@/components/ContaContext';

type Props = {
  orcamentos: OrcamentoFunil[];
  onMover: (item: OrcamentoFunil, etapa: EtapaFunilId) => void;
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onRecarregarOrcamentos: () => void;
  onNaoLidas?: (total: number) => void;
  onAguardando?: (mapa: Map<string, string>) => void;
  /** Abre (ou começa) a conversa com este cliente, vindo do card do funil. */
  pedidoConversa?: PedidoConversa | null;
  /** true quando a aba WhatsApp está à mostra: a caixa se ajusta à tela e rola até ela. */
  ativa?: boolean;
};

type Filtro = 'todas' | 'nao_lidas' | 'aguardando';

const LIMITE_ALERTA_MIN = 60;

/** Etapas em que "esperando resposta" ainda importa (fechados e perdidos não). */
const ETAPAS_EM_ABERTO = new Set(['novo', 'em_atendimento', 'proposta_enviada', 'follow_up']);

/** Primeira letra do nome, ignorando emojis e símbolos (ex.: "🌸Aninha" vira "A"). */
function inicialDoNome(nome: string): string {
  const letra = nome.match(/[\p{L}\p{N}]/u)?.[0];
  return letra ? letra.toUpperCase() : '#';
}

function tempoRelativo(iso: string, agora: number) {
  const min = Math.max(0, Math.floor((agora - Date.parse(iso)) / 60_000));
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'dia' : 'dias'}`;
}

function rotuloEtapa(id: EtapaFunilId) {
  return ETAPAS_FUNIL.find((e) => e.id === id)?.label || id;
}

export default function CaixaWhatsApp({ orcamentos, onMover, onNotificar, onRecarregarOrcamentos, onNaoLidas, onAguardando, pedidoConversa, ativa = true }: Props) {
  const conta = useConta();
  const [mensagens, setMensagens] = useState<MensagemWhatsApp[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [busca, setBusca] = useState('');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [envioConfigurado, setEnvioConfigurado] = useState<boolean | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const fimRef = useRef<HTMLDivElement | null>(null);
  const [pedidoVisto, setPedidoVisto] = useState<number | null>(null);

  // Pedido vindo do funil ("Conversar pelo CRM"): seleciona aquele telefone.
  if (pedidoConversa && pedidoConversa.id !== pedidoVisto) {
    setPedidoVisto(pedidoConversa.id);
    setSelecionada(digitosTelefone(pedidoConversa.telefone) || null);
  }

  // Carga inicial, tempo real e atualização de segurança a cada 30 s
  useEffect(() => {
    let ativo = true;
    const buscar = () => listarMensagensWhatsApp()
      .then((lista) => { if (ativo) { setMensagens(lista); setErro(null); } })
      .catch((e) => { if (ativo) setErro(e instanceof Error ? e.message : 'Erro ao carregar as mensagens.'); })
      .finally(() => { if (ativo) { setCarregando(false); setAgora(Date.now()); } });
    void buscar();
    void envioPeloCrmConfigurado().then((ok) => { if (ativo) setEnvioConfigurado(ok); });

    const supabase = createClient();
    const canal = supabase
      .channel('caixa-whatsapp')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversas_whatsapp' }, (payload) => {
        const nova = payload.new as MensagemWhatsApp;
        setMensagens((lista) => (lista.some((m) => m.id === nova.id) ? lista : [nova, ...lista]));
        if (direcaoDe(nova) === 'entrada') onRecarregarOrcamentos();
      })
      .subscribe();
    const intervalo = window.setInterval(() => { void buscar(); }, 30_000);
    const relogio = window.setInterval(() => setAgora(Date.now()), 60_000);
    return () => {
      ativo = false;
      window.clearInterval(intervalo);
      window.clearInterval(relogio);
      void supabase.removeChannel(canal);
    };
  }, [onRecarregarOrcamentos]);

  // Conversas de contatos bloqueados (pessoais) não aparecem na caixa nem contam como não lidas.
  const telefonesBloqueados = useMemo(
    () => new Set(orcamentos.filter((o) => o.bloqueado).map((o) => digitosTelefone(o.cliente_telefone)).filter(Boolean)),
    [orcamentos],
  );
  const conversas = useMemo(
    () => agruparConversas(mensagens).filter((c) => !telefonesBloqueados.has(c.chave)),
    [mensagens, telefonesBloqueados],
  );

  const orcamentoDa = useCallback((c: ConversaWhatsApp | null | undefined) => {
    if (!c) return null;
    return (
      (c.leadId && orcamentos.find((o) => o.id === c.leadId)) ||
      orcamentos.find((o) => digitosTelefone(o.cliente_telefone) === c.chave) ||
      null
    );
  }, [orcamentos]);

  // "Esperando" só conta para quem ainda está em negociação.
  const esperandoEmAberto = useCallback((c: ConversaWhatsApp) => {
    if (!c.aguardandoDesde) return false;
    const o = orcamentoDa(c);
    return !o || ETAPAS_EM_ABERTO.has(etapaDoStatus(o.status));
  }, [orcamentoDa]);

  const totalNaoLidas = useMemo(() => conversas.reduce((t, c) => t + c.naoLidas, 0), [conversas]);
  useEffect(() => { onNaoLidas?.(totalNaoLidas); }, [totalNaoLidas, onNaoLidas]);
  // Para o funil: desde quando cada cliente espera resposta (por telefone).
  useEffect(() => {
    if (!onAguardando) return;
    const mapa = new Map<string, string>();
    for (const c of conversas) if (c.aguardandoDesde && esperandoEmAberto(c)) mapa.set(c.chave, c.aguardandoDesde);
    onAguardando(mapa);
  }, [conversas, onAguardando, esperandoEmAberto]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return conversas.filter((c) => {
      if (filtro === 'nao_lidas' && c.naoLidas === 0) return false;
      if (filtro === 'aguardando' && !esperandoEmAberto(c)) return false;
      if (!termo) return true;
      const nome = (orcamentoDa(c)?.cliente_nome || c.nome).toLowerCase();
      return nome.includes(termo) || (digitos.length >= 3 && c.chave.includes(digitos));
    });
  }, [conversas, filtro, busca, orcamentoDa, esperandoEmAberto]);

  // Conversa nova (ainda sem mensagens) aberta a partir de um orçamento.
  const conversaNova = useMemo<ConversaWhatsApp | null>(() => {
    if (!pedidoConversa) return null;
    const chave = digitosTelefone(pedidoConversa.telefone);
    if (!chave) return null;
    return {
      chave,
      telefone: pedidoConversa.telefone,
      nome: pedidoConversa.nome,
      leadId: pedidoConversa.leadId,
      mensagens: [],
      ultima: { id: 'nova', lead_id: pedidoConversa.leadId, cliente_telefone: pedidoConversa.telefone, mensagem: '', created_at: new Date(0).toISOString() },
      naoLidas: 0,
      aguardandoDesde: null,
    };
  }, [pedidoConversa]);

  const conversa = conversas.find((c) => c.chave === selecionada) || (conversaNova && conversaNova.chave === selecionada ? conversaNova : null);
  const orcamento = orcamentoDa(conversa);
  const nomeExibido = orcamento?.cliente_nome || conversa?.nome || conversa?.telefone || '';

  // Ao abrir uma conversa: marca como lida e rola para o fim
  useEffect(() => {
    if (!conversa) return;
    const ids = conversa.mensagens.filter((m) => direcaoDe(m) === 'entrada' && !m.lida_em).map((m) => m.id);
    if (ids.length) {
      const quando = new Date().toISOString();
      void marcarMensagensLidas(ids).then(() => {
        setMensagens((lista) => lista.map((m) => (ids.includes(m.id) ? { ...m, lida_em: quando } : m)));
      });
    }
    // Rola só a área das mensagens até o fim (scrollIntoView também arrastava a página inteira).
    const fim = fimRef.current;
    const area = fim?.parentElement;
    if (area) area.scrollTop = area.scrollHeight;
  }, [conversa]);

  const enviar = async () => {
    if (!conversa || !texto.trim()) return;
    if (!envioConfigurado) {
      const link = linkWhatsApp(conversa.telefone, texto.trim());
      if (link) window.open(link, '_blank', 'noopener');
      setTexto('');
      return;
    }
    setEnviando(true);
    const resultado = await enviarMensagemWhatsApp({ telefone: conversa.telefone, mensagem: texto.trim(), leadId: orcamento?.id || conversa.leadId });
    setEnviando(false);
    if (resultado.mensagem) {
      const registrada = resultado.mensagem;
      setMensagens((lista) => (lista.some((m) => m.id === registrada.id) ? lista : [registrada, ...lista]));
    }
    if (!resultado.ok) {
      onNotificar(resultado.error || 'Não foi possível enviar a mensagem.', true);
      if (resultado.configurado === false) setEnvioConfigurado(false);
      return;
    }
    setTexto('');
    if (orcamento && etapaDoStatus(orcamento.status) === 'novo') onMover(orcamento, 'em_atendimento');
  };

  const listaVisivelNoCelular = !conversa;

  // A caixa ocupa exatamente a altura livre da tela (sem o topo fixo e o menu de baixo do celular),
  // para o campo de escrever e a conversa ficarem sempre à vista, sem rolar a página.
  const caixaRef = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState<number | null>(null);
  const [topoFixo, setTopoFixo] = useState(0);
  useLayoutEffect(() => {
    if (!ativa) return;
    const medir = () => {
      const topo = document.querySelector<HTMLElement>('header.sticky')?.getBoundingClientRect().height || 0;
      const nav = document.querySelector<HTMLElement>('nav[aria-label="Navegação principal"]')?.getBoundingClientRect().height || 0;
      const margem = 12;
      setTopoFixo(topo);
      setAltura(Math.max(440, Math.round(window.innerHeight - topo - nav - margem * 2)));
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [ativa]);

  // Ao abrir a aba (e ao entrar/sair de uma conversa no celular), a página rola até a caixa.
  useEffect(() => {
    if (!ativa || altura == null) return;
    const el = caixaRef.current;
    if (!el) return;
    const id = requestAnimationFrame(() => {
      const alvo = el.getBoundingClientRect().top + window.scrollY - topoFixo - 12;
      if (Math.abs(window.scrollY - alvo) > 4) window.scrollTo({ top: Math.max(0, alvo), behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [ativa, altura, topoFixo, selecionada]);

  return (
    <div ref={caixaRef} style={altura ? { height: altura } : undefined} className="obs-card flex flex-col overflow-hidden rounded-3xl border lg:grid lg:grid-cols-[300px_minmax(0,1fr)_280px]">
      {/* Lista de conversas */}
      <aside className={`${listaVisivelNoCelular ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col border-linha lg:flex lg:border-r`}>
        <div className="shrink-0 space-y-2 border-b border-linha p-3">
          <label className="relative block">
            <span className="sr-only">Buscar conversa</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar conversa" className="min-h-10 w-full rounded-xl border border-linha bg-fundo pl-9 pr-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm" />
          </label>
          <div role="group" aria-label="Filtrar conversas" className="flex gap-1">
            {([
              ['todas', 'Todas'],
              ['nao_lidas', 'Não lidas'],
              ['aguardando', 'Sem resposta'],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)}
                className={`min-h-8 flex-1 whitespace-nowrap rounded-lg px-1.5 text-xs font-semibold transition ${filtro === id ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:bg-superficie-suave hover:text-texto'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {carregando && [0, 1, 2].map((n) => <div key={n} className="crm-skeleton-block m-3 h-14 rounded-xl" />)}
          {erro && <p className="p-4 text-sm text-alerta">{erro}</p>}
          {!carregando && !erro && visiveis.length === 0 && (
            <div className="p-6 text-center text-sm text-texto-suave">
              <MessageCircle className="mx-auto mb-2 h-6 w-6 text-texto-suave" />
              {conversas.length === 0
                ? 'Nenhuma mensagem ainda. Quando um cliente escrever no seu WhatsApp, a conversa aparece aqui e vira orçamento.'
                : 'Nenhuma conversa neste filtro.'}
            </div>
          )}
          {visiveis.map((c) => {
            const o = orcamentoDa(c);
            const etapa = o ? etapaDoStatus(o.status) : null;
            const esperando = esperandoEmAberto(c);
            const esperandoMin = c.aguardandoDesde ? (agora - Date.parse(c.aguardandoDesde)) / 60_000 : 0;
            const ativa = c.chave === selecionada;
            return (
              <button key={c.chave} type="button" onClick={() => setSelecionada(c.chave)}
                className={`flex w-full items-start gap-3 border-b border-linha px-3 py-2.5 text-left transition ${ativa ? 'border-primaria bg-superficie-suave text-texto' : 'hover:bg-superficie-suave'}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-superficie-suave text-sm font-bold text-sucesso">
                  {inicialDoNome(o?.cliente_nome || c.nome || '')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${c.naoLidas ? 'font-bold text-texto' : 'font-semibold text-texto'}`}>{o?.cliente_nome || c.nome || c.telefone}</span>
                    <span className="shrink-0 text-xs text-texto-suave">{tempoRelativo(c.ultima.created_at, agora)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={`min-w-0 flex-1 truncate text-xs ${c.naoLidas ? 'text-texto' : 'text-texto-suave'}`}>
                      {direcaoDe(c.ultima) === 'saida' && <CheckCheck className="mr-1 inline h-3 w-3 text-texto-suave" />}
                      {c.ultima.mensagem}
                    </span>
                    <AnimatePresence>{c.naoLidas > 0 && <motion.span key="nl" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 26 }} className="shrink-0 rounded-full bg-primaria px-1.5 text-xs font-bold text-texto-sobre-primaria">{c.naoLidas}</motion.span>}</AnimatePresence>
                  </span>
                  <span className="mt-1 flex min-w-0 items-center gap-1 text-xs">
                    {etapa && <span className="min-w-0 truncate rounded bg-superficie-suave px-1.5 py-0.5 text-texto">{rotuloEtapa(etapa)}</span>}
                    {esperando && (
                      <span title="Tempo que o cliente espera sua resposta" className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded border px-1.5 py-0.5 ${esperandoMin >= LIMITE_ALERTA_MIN ? 'border-alerta/40 font-semibold text-alerta' : 'border-aviso/40 text-aviso'}`}>
                        <Clock className="h-2.5 w-2.5" /> esperando {tempoRelativo(c.aguardandoDesde!, agora)}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Conversa */}
      <section className={`${conversa ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col lg:flex`}>
        {!conversa ? (
          <div className="m-auto max-w-xs p-8 text-center text-sm text-texto-suave">
            <MessageCircle className="mx-auto mb-3 h-8 w-8 text-texto" />
            Escolha uma conversa para ver as mensagens e o orçamento.
          </div>
        ) : (
          <>
            <header className="flex shrink-0 items-center gap-3 border-b border-linha px-3 py-2.5">
              <button type="button" onClick={() => setSelecionada(null)} className="flex h-9 w-9 items-center justify-center rounded-xl text-texto-suave hover:bg-superficie-suave lg:hidden" aria-label="Voltar para as conversas">
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-texto">{nomeExibido}</p>
                <p className="truncate text-xs text-texto-suave">{conversa.telefone}{orcamento ? ` · ${rotuloEtapa(etapaDoStatus(orcamento.status))}` : ''}</p>
              </div>
              {linkWhatsApp(conversa.telefone) && (
                <a href={linkWhatsApp(conversa.telefone) || undefined} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:border-linha-forte">
                  <ExternalLink className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Abrir no WhatsApp</span>
                </a>
              )}
            </header>

            {orcamento && <PainelOrcamento orcamento={orcamento} onMover={onMover} compacto />}

            <motion.div key={conversa.chave} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-superficie-suave px-3 py-4">
              {conversa.mensagens.length === 0 && (
                <p className="mx-auto max-w-sm rounded-xl border border-linha bg-fundo px-3 py-2 text-center text-xs text-texto-suave">
                  Ainda não há mensagens com este cliente. Pelo WhatsApp oficial, mensagem escrita só é entregue se o cliente tiver falado com você nas últimas 24 horas.
                </p>
              )}
              {conversa.mensagens.map((m, i) => {
                const saida = direcaoDe(m) === 'saida';
                const anterior = conversa.mensagens[i - 1];
                const novoDia = !anterior || formatarDataLocal(anterior.created_at) !== formatarDataLocal(m.created_at);
                return (
                  <div key={m.id}>
                    {novoDia && <p className="my-3 text-center text-xs text-texto-suave">{formatarDataLocal(m.created_at)}</p>}
                    <motion.div
                      // Mensagens novas sobem de baixo; as antigas já carregadas não animam.
                      initial={i >= conversa.mensagens.length - 1 ? { opacity: 0, y: 12, scale: 0.97 } : false}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      style={{ transformOrigin: saida ? 'bottom right' : 'bottom left' }}
                      className={`flex ${saida ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${saida ? 'rounded-br-md border-primaria bg-superficie-suave text-texto' : 'rounded-bl-md bg-superficie text-texto'}`}>
                        {m.mensagem}
                        <span className={`mt-1 flex items-center justify-end gap-1 text-xs ${saida ? 'text-sucesso/80' : 'text-texto-suave'}`}>
                          {formatarHoraLocal(m.created_at)}
                          {saida && m.status_envio === 'falhou' && <span className="font-semibold text-alerta">não enviada</span>}
                          {saida && m.payload?.origem === 'app-celular' && <span>pelo celular</span>}
                          {saida && m.status_envio !== 'falhou' && <CheckCheck className="h-3 w-3" />}
                        </span>
                      </div>
                    </motion.div>
                  </div>
                );
              })}
              <div ref={fimRef} />
            </motion.div>

            <footer className="shrink-0 space-y-2 border-t border-linha p-3">
              <div className="sem-barra -mx-3 flex gap-1.5 overflow-x-auto px-3 pr-8"
                // Roda do mouse (para cima/baixo) também anda a faixa para o lado.
                onWheel={(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY; }}>
                {RESPOSTAS_PRONTAS.map((r) => (
                  <button key={r.titulo} type="button" onClick={() => setTexto(preencherResposta(r.texto, nomeExibido, conta.nomeResponsavel))}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-linha px-2.5 py-1 text-xs font-semibold text-texto hover:border-sucesso/40 hover:text-sucesso">
                    <Zap className="h-3 w-3" /> {r.titulo}
                  </button>
                ))}
              </div>
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
                <label className="flex-1">
                  <span className="sr-only">Mensagem</span>
                  <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } }}
                    placeholder="Escreva uma resposta"
                    className="max-h-40 min-h-11 w-full resize-y rounded-xl border border-linha bg-fundo px-3 py-2 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm" />
                </label>
                <button type="submit" disabled={!texto.trim() || enviando}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria transition hover:bg-primaria/90 disabled:opacity-40">
                  <Send className="h-4 w-4" /> {envioConfigurado ? (enviando ? 'Enviando' : 'Enviar') : 'Abrir e enviar'}
                </button>
              </form>
              {envioConfigurado === false && (
                <p className="text-xs text-texto-suave">O envio direto pelo CRM ainda não está ligado. O botão abre o WhatsApp com a mensagem pronta.</p>
              )}
            </footer>
          </>
        )}
      </section>

      {/* Painel do orçamento (desktop) */}
      <aside className="hidden border-l border-linha lg:block lg:overflow-y-auto">
        {conversa && orcamento ? (
          <PainelOrcamento orcamento={orcamento} onMover={onMover} />
        ) : (
          <p className="p-5 text-sm text-texto-suave">{conversa ? 'Esta conversa ainda não tem orçamento. Ele é criado sozinho assim que o cliente mandar a próxima mensagem.' : 'O orçamento da conversa aparece aqui.'}</p>
        )}
      </aside>
    </div>
  );
}

function PainelOrcamento({ orcamento, onMover, compacto }: { orcamento: OrcamentoFunil; onMover: (item: OrcamentoFunil, etapa: EtapaFunilId) => void; compacto?: boolean }) {
  const etapa = etapaDoStatus(orcamento.status);
  const aberto = etapa !== 'fechado' && etapa !== 'perdido';

  if (compacto) {
    return (
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-linha px-3 py-2 lg:hidden">
        <select value={etapa} onChange={(e) => onMover(orcamento, e.target.value as EtapaFunilId)}
          className="min-h-9 rounded-lg border border-linha bg-fundo px-2 text-xs text-texto" aria-label="Etapa do orçamento">
          {ETAPAS_FUNIL.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
        {Number(orcamento.valor_estimado) > 0 && <span className="text-xs font-bold text-texto">{formatarMoeda(orcamento.valor_estimado)}</span>}
        {etapa === 'proposta_enviada' && (
          <button type="button" onClick={() => onMover(orcamento, 'follow_up')} className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-aviso/30 bg-superficie px-2.5 text-xs font-semibold text-aviso">
            <UserX className="h-3.5 w-3.5" /> Não respondeu
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Orçamento</p>
        <p className="mt-1 text-base font-bold text-texto">{orcamento.cliente_nome}</p>
        <p className="text-xs text-texto-suave">{orcamento.tipo_trabalho || 'Sem tipo'} · {orcamento.origem || 'Outro'}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-fundo px-3 py-2"><dt className="text-texto-suave">Valor</dt><dd className="mt-0.5 font-bold text-texto">{Number(orcamento.valor_estimado) > 0 ? formatarMoeda(orcamento.valor_estimado) : '—'}</dd></div>
        <div className="rounded-xl bg-fundo px-3 py-2"><dt className="text-texto-suave">Evento</dt><dd className="mt-0.5 font-semibold text-texto">{orcamento.data_evento ? formatarDataLocal(orcamento.data_evento) : '—'}</dd></div>
      </dl>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Etapa</p>
        <div className="grid gap-1.5">
          {ETAPAS_FUNIL.map((e) => (
            <button key={e.id} type="button" disabled={e.id === etapa} onClick={() => onMover(orcamento, e.id)}
              className={`min-h-9 rounded-lg border px-3 text-left text-xs transition ${e.id === etapa ? 'font-semibold border-primaria bg-superficie-suave text-texto' : 'border-linha text-texto-suave hover:border-linha-forte hover:text-texto'}`}>
              {e.label}
            </button>
          ))}
        </div>
      </div>
      {aberto && (
        <div className="grid gap-2">
          {etapa === 'proposta_enviada' && (
            <button type="button" onClick={() => onMover(orcamento, 'follow_up')} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-aviso/30 bg-superficie text-xs font-semibold text-aviso">
              <UserX className="h-4 w-4" /> Cliente não respondeu
            </button>
          )}
          <button type="button" onClick={() => onMover(orcamento, 'perdido')} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-alerta/25 text-xs font-semibold text-alerta hover:bg-superficie-suave">
            <Ban className="h-4 w-4" /> Marcar como não fechado
          </button>
        </div>
      )}
    </div>
  );
}
