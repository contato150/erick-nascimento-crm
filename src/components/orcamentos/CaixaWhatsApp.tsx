'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  /** Abre (ou começa) a conversa com este cliente, vindo do card do funil. */
  pedidoConversa?: PedidoConversa | null;
};

type Filtro = 'todas' | 'nao_lidas' | 'aguardando';

const LIMITE_ALERTA_MIN = 60;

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

export default function CaixaWhatsApp({ orcamentos, onMover, onNotificar, onRecarregarOrcamentos, onNaoLidas, pedidoConversa }: Props) {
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

  const conversas = useMemo(() => agruparConversas(mensagens), [mensagens]);

  const orcamentoDa = useCallback((c: ConversaWhatsApp | null | undefined) => {
    if (!c) return null;
    return (
      (c.leadId && orcamentos.find((o) => o.id === c.leadId)) ||
      orcamentos.find((o) => digitosTelefone(o.cliente_telefone) === c.chave) ||
      null
    );
  }, [orcamentos]);

  const totalNaoLidas = useMemo(() => conversas.reduce((t, c) => t + c.naoLidas, 0), [conversas]);
  useEffect(() => { onNaoLidas?.(totalNaoLidas); }, [totalNaoLidas, onNaoLidas]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return conversas.filter((c) => {
      if (filtro === 'nao_lidas' && c.naoLidas === 0) return false;
      if (filtro === 'aguardando' && !c.aguardandoDesde) return false;
      if (!termo) return true;
      const nome = (orcamentoDa(c)?.cliente_nome || c.nome).toLowerCase();
      return nome.includes(termo) || (digitos.length >= 3 && c.chave.includes(digitos));
    });
  }, [conversas, filtro, busca, orcamentoDa]);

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
    fimRef.current?.scrollIntoView({ block: 'end' });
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

  return (
    <div className="obs-card overflow-hidden rounded-3xl border lg:grid lg:h-[calc(100dvh-260px)] lg:min-h-[520px] lg:grid-cols-[300px_minmax(0,1fr)_280px]">
      {/* Lista de conversas */}
      <aside className={`${listaVisivelNoCelular ? 'flex' : 'hidden'} min-h-[60dvh] flex-col border-white/[0.06] lg:flex lg:min-h-0 lg:border-r`}>
        <div className="space-y-2 border-b border-white/[0.06] p-3">
          <label className="relative block">
            <span className="sr-only">Buscar conversa</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar conversa" className="min-h-10 w-full rounded-xl border border-white/[0.1] bg-obsidian pl-9 pr-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm" />
          </label>
          <div role="group" aria-label="Filtrar conversas" className="flex gap-1">
            {([
              ['todas', 'Todas'],
              ['nao_lidas', 'Não lidas'],
              ['aguardando', 'Sem resposta'],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)}
                className={`min-h-8 flex-1 rounded-lg px-2 text-xs font-semibold transition ${filtro === id ? 'bg-emerald-500/15 text-emerald-200' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {carregando && [0, 1, 2].map((n) => <div key={n} className="crm-skeleton-block m-3 h-14 rounded-xl" />)}
          {erro && <p className="p-4 text-sm text-rose-300">{erro}</p>}
          {!carregando && !erro && visiveis.length === 0 && (
            <div className="p-6 text-center text-sm text-zinc-500">
              <MessageCircle className="mx-auto mb-2 h-6 w-6 text-zinc-600" />
              {conversas.length === 0
                ? 'Nenhuma mensagem ainda. Quando um cliente escrever no seu WhatsApp, a conversa aparece aqui e vira orçamento.'
                : 'Nenhuma conversa neste filtro.'}
            </div>
          )}
          {visiveis.map((c) => {
            const o = orcamentoDa(c);
            const etapa = o ? etapaDoStatus(o.status) : null;
            const esperandoMin = c.aguardandoDesde ? (agora - Date.parse(c.aguardandoDesde)) / 60_000 : 0;
            const ativa = c.chave === selecionada;
            return (
              <button key={c.chave} type="button" onClick={() => setSelecionada(c.chave)}
                className={`flex w-full items-start gap-3 border-b border-white/[0.04] px-3 py-3 text-left transition ${ativa ? 'bg-emerald-500/[0.08]' : 'hover:bg-white/[0.03]'}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-sm font-bold text-emerald-300">
                  {(o?.cliente_nome || c.nome || '#').trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${c.naoLidas ? 'font-bold text-white' : 'font-semibold text-zinc-200'}`}>{o?.cliente_nome || c.nome || c.telefone}</span>
                    <span className="shrink-0 text-[11px] text-zinc-500">{tempoRelativo(c.ultima.created_at, agora)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={`min-w-0 flex-1 truncate text-xs ${c.naoLidas ? 'text-zinc-200' : 'text-zinc-500'}`}>
                      {direcaoDe(c.ultima) === 'saida' && <CheckCheck className="mr-1 inline h-3 w-3 text-zinc-500" />}
                      {c.ultima.mensagem}
                    </span>
                    <AnimatePresence>{c.naoLidas > 0 && <motion.span key="nl" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 26 }} className="shrink-0 rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-zinc-950 shadow-[0_0_10px_rgba(16,185,129,0.5)]">{c.naoLidas}</motion.span>}</AnimatePresence>
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1 text-[10px]">
                    {etapa && <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-zinc-300">{rotuloEtapa(etapa)}</span>}
                    {c.aguardandoDesde && (
                      <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 ${esperandoMin >= LIMITE_ALERTA_MIN ? 'bg-rose-500/15 font-semibold text-rose-300' : 'bg-amber-500/10 text-amber-200'}`}>
                        <Clock className="h-2.5 w-2.5" /> esperando {tempoRelativo(c.aguardandoDesde, agora)}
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
      <section className={`${conversa ? 'flex' : 'hidden'} min-h-[70dvh] flex-col lg:flex lg:min-h-0`}>
        {!conversa ? (
          <div className="m-auto max-w-xs p-8 text-center text-sm text-zinc-500">
            <MessageCircle className="mx-auto mb-3 h-8 w-8 text-zinc-700" />
            Escolha uma conversa para ver as mensagens e o orçamento.
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-white/[0.06] px-3 py-3">
              <button type="button" onClick={() => setSelecionada(null)} className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.05] lg:hidden" aria-label="Voltar para as conversas">
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">{nomeExibido}</p>
                <p className="truncate text-xs text-zinc-500">{conversa.telefone}{orcamento ? ` · ${rotuloEtapa(etapaDoStatus(orcamento.status))}` : ''}</p>
              </div>
              {linkWhatsApp(conversa.telefone) && (
                <a href={linkWhatsApp(conversa.telefone) || undefined} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/[0.1] px-3 text-xs font-semibold text-zinc-200 hover:border-white/20">
                  <ExternalLink className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Abrir no WhatsApp</span>
                </a>
              )}
            </header>

            {orcamento && <PainelOrcamento orcamento={orcamento} onMover={onMover} compacto />}

            <motion.div key={conversa.chave} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} className="flex-1 space-y-2 overflow-y-auto bg-black/20 px-3 py-4">
              {conversa.mensagens.length === 0 && (
                <p className="mx-auto max-w-sm rounded-xl border border-white/[0.06] bg-obsidian px-3 py-2 text-center text-xs text-zinc-400">
                  Ainda não há mensagens com este cliente. Pelo WhatsApp oficial, mensagem escrita só é entregue se o cliente tiver falado com você nas últimas 24 horas.
                </p>
              )}
              {conversa.mensagens.map((m, i) => {
                const saida = direcaoDe(m) === 'saida';
                const anterior = conversa.mensagens[i - 1];
                const novoDia = !anterior || formatarDataLocal(anterior.created_at) !== formatarDataLocal(m.created_at);
                return (
                  <div key={m.id}>
                    {novoDia && <p className="my-3 text-center text-[11px] text-zinc-500">{formatarDataLocal(m.created_at)}</p>}
                    <motion.div
                      // Mensagens novas sobem de baixo; as antigas já carregadas não animam.
                      initial={i >= conversa.mensagens.length - 1 ? { opacity: 0, y: 12, scale: 0.97 } : false}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      style={{ transformOrigin: saida ? 'bottom right' : 'bottom left' }}
                      className={`flex ${saida ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${saida ? 'rounded-br-md bg-emerald-600/80 text-white' : 'rounded-bl-md bg-elevated text-zinc-100'}`}>
                        {m.mensagem}
                        <span className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${saida ? 'text-emerald-100/80' : 'text-zinc-500'}`}>
                          {formatarHoraLocal(m.created_at)}
                          {saida && m.status_envio === 'falhou' && <span className="font-semibold text-rose-200">não enviada</span>}
                          {saida && m.status_envio !== 'falhou' && <CheckCheck className="h-3 w-3" />}
                        </span>
                      </div>
                    </motion.div>
                  </div>
                );
              })}
              <div ref={fimRef} />
            </motion.div>

            <footer className="space-y-2 border-t border-white/[0.06] p-3">
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {RESPOSTAS_PRONTAS.map((r) => (
                  <button key={r.titulo} type="button" onClick={() => setTexto(preencherResposta(r.texto, nomeExibido, conta.nomeResponsavel))}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-emerald-400/40 hover:text-emerald-200">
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
                    className="max-h-40 min-h-11 w-full resize-y rounded-xl border border-white/[0.1] bg-obsidian px-3 py-2 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm" />
                </label>
                <button type="submit" disabled={!texto.trim() || enviando}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-40">
                  <Send className="h-4 w-4" /> {envioConfigurado ? (enviando ? 'Enviando' : 'Enviar') : 'Abrir e enviar'}
                </button>
              </form>
              {envioConfigurado === false && (
                <p className="text-[11px] text-zinc-500">O envio direto pelo CRM ainda não está ligado. O botão abre o WhatsApp com a mensagem pronta.</p>
              )}
            </footer>
          </>
        )}
      </section>

      {/* Painel do orçamento (desktop) */}
      <aside className="hidden border-l border-white/[0.06] lg:block lg:overflow-y-auto">
        {conversa && orcamento ? (
          <PainelOrcamento orcamento={orcamento} onMover={onMover} />
        ) : (
          <p className="p-5 text-sm text-zinc-500">{conversa ? 'Esta conversa ainda não tem orçamento. Ele é criado sozinho quando a opção de criar cards automáticos está ligada em Integrações.' : 'O orçamento da conversa aparece aqui.'}</p>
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
      <div className="flex items-center gap-2 overflow-x-auto border-b border-white/[0.06] px-3 py-2 lg:hidden">
        <select value={etapa} onChange={(e) => onMover(orcamento, e.target.value as EtapaFunilId)}
          className="min-h-9 rounded-lg border border-white/[0.1] bg-obsidian px-2 text-xs text-white" aria-label="Etapa do orçamento">
          {ETAPAS_FUNIL.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
        {Number(orcamento.valor_estimado) > 0 && <span className="text-xs font-bold text-gold-text">{formatarMoeda(orcamento.valor_estimado)}</span>}
        {etapa === 'proposta_enviada' && (
          <button type="button" onClick={() => onMover(orcamento, 'follow_up')} className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-200">
            <UserX className="h-3.5 w-3.5" /> Não respondeu
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Orçamento</p>
        <p className="mt-1 text-base font-bold text-white">{orcamento.cliente_nome}</p>
        <p className="text-xs text-zinc-400">{orcamento.tipo_trabalho || 'Sem tipo'} · {orcamento.origem || 'Outro'}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-obsidian px-3 py-2"><dt className="text-zinc-500">Valor</dt><dd className="mt-0.5 font-bold text-gold-text">{Number(orcamento.valor_estimado) > 0 ? formatarMoeda(orcamento.valor_estimado) : '—'}</dd></div>
        <div className="rounded-xl bg-obsidian px-3 py-2"><dt className="text-zinc-500">Evento</dt><dd className="mt-0.5 font-semibold text-zinc-100">{orcamento.data_evento ? formatarDataLocal(orcamento.data_evento) : '—'}</dd></div>
      </dl>
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Etapa</p>
        <div className="grid gap-1.5">
          {ETAPAS_FUNIL.map((e) => (
            <button key={e.id} type="button" disabled={e.id === etapa} onClick={() => onMover(orcamento, e.id)}
              className={`min-h-9 rounded-lg border px-3 text-left text-xs transition ${e.id === etapa ? 'border-emerald-400/40 bg-emerald-500/10 font-semibold text-white' : 'border-white/[0.06] text-zinc-400 hover:border-white/20 hover:text-white'}`}>
              {e.label}
            </button>
          ))}
        </div>
      </div>
      {aberto && (
        <div className="grid gap-2">
          {etapa === 'proposta_enviada' && (
            <button type="button" onClick={() => onMover(orcamento, 'follow_up')} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 text-xs font-semibold text-amber-200">
              <UserX className="h-4 w-4" /> Cliente não respondeu
            </button>
          )}
          <button type="button" onClick={() => onMover(orcamento, 'perdido')} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 text-xs font-semibold text-rose-300 hover:bg-rose-500/10">
            <Ban className="h-4 w-4" /> Marcar como não fechado
          </button>
        </div>
      )}
    </div>
  );
}
