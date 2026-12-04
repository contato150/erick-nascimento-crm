'use client';

import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import {
  CheckCircle2, ChevronLeft, ChevronRight, CircleX, Clapperboard, ImageIcon, Images, LoaderCircle, Lock, MessageCircle, PencilLine, Send, Smartphone,
  ThumbsUp, UserRound, Video, Zap,
} from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Campo, LegendaObrigatorio } from '@/components/ui/Campo';

type Resposta = 'aprovado' | 'ajustes' | 'reprovado';
type Formato = 'reels' | 'carrossel' | 'foto' | 'story' | 'video' | 'shorts';

interface ArquivoPublico { id: string; nome: string; tipo: string; url: string }
interface ItemPublico {
  id: string;
  titulo: string;
  legenda: string;
  formato: Formato;
  etapa: string;
  data_publicacao: string | null;
  hora: string | null;
  aprovacao_status: 'pendente' | Resposta;
  aprovacao_nome: string;
  aprovacao_respondida_em: string | null;
  bloqueado: boolean;
  arquivos: ArquivoPublico[];
}
interface ComentarioPublico { id: string; item_id: string; arquivo_id: string | null; autor: 'equipe' | 'cliente'; nome_autor: string; texto: string; criado_em: string }
interface Dados {
  responsavel: string;
  perfil: { nome: string; arroba: string; rede: string; cor: string } | null;
  expira_em: string;
  itens: ItemPublico[];
  comentarios: ComentarioPublico[];
}

const CHAVE_NOME = 'aprovar-conteudo:nome';
const FORMATOS: Record<Formato, { rotulo: string; Icone: typeof ImageIcon; proporcao: string }> = {
  reels: { rotulo: 'Reels', Icone: Clapperboard, proporcao: 'aspect-[9/16] max-h-[70dvh]' },
  carrossel: { rotulo: 'Carrossel', Icone: Images, proporcao: 'aspect-[4/5]' },
  foto: { rotulo: 'Foto', Icone: ImageIcon, proporcao: 'aspect-[4/5]' },
  story: { rotulo: 'Story', Icone: Smartphone, proporcao: 'aspect-[9/16] max-h-[70dvh]' },
  video: { rotulo: 'Vídeo', Icone: Video, proporcao: 'aspect-video' },
  shorts: { rotulo: 'Shorts', Icone: Zap, proporcao: 'aspect-[9/16] max-h-[70dvh]' },
};
const STATUS: Record<Resposta, { rotulo: string; classe: string }> = {
  aprovado: { rotulo: 'Você aprovou', classe: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200' },
  ajustes: { rotulo: 'Você pediu ajustes', classe: 'border-amber-400/50 bg-amber-400/15 text-amber-100' },
  reprovado: { rotulo: 'Você reprovou', classe: 'border-rose-500/50 bg-rose-500/15 text-rose-200' },
};

function dataBonita(valor: string | null, hora?: string | null) {
  if (!valor) return '';
  const d = new Date(`${valor.slice(0, 10)}T12:00:00`);
  const texto = d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
  return hora ? `${texto} às ${hora.slice(0, 5)}` : texto;
}

export default function PaginaAprovarConteudo() {
  return (
    <Suspense fallback={<Centro><LoaderCircle className="h-6 w-6 animate-spin text-emerald-400" /> Abrindo os posts...</Centro>}>
      <AprovarConteudo />
    </Suspense>
  );
}

function Centro({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-obsidian px-6 text-center text-sm text-zinc-400">{children}</main>;
}

function AprovarConteudo() {
  const { token } = useParams<{ token: string }>();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [nome, setNome] = useState('');
  const [nomeConfirmado, setNomeConfirmado] = useState('');

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const resposta = await fetch(`/api/conteudo/aprovacao?token=${encodeURIComponent(token || '')}`, { cache: 'no-store' });
      const json = await resposta.json() as Dados & { ok?: boolean; error?: string };
      if (!resposta.ok || !json.ok) { setErro(json.error || 'Não foi possível abrir os posts.'); return; }
      setDados(json);
    } catch { setErro('Sem conexão. Confira a internet e tente de novo.'); }
  }, [token]);

  useEffect(() => {
    const t = setTimeout(() => {
      try { const salvo = window.localStorage.getItem(CHAVE_NOME) || ''; setNome(salvo); setNomeConfirmado(salvo); } catch { /* sem armazenamento */ }
      void carregar();
    }, 0);
    return () => clearTimeout(t);
  }, [carregar]);

  function confirmarNome(e: FormEvent) {
    e.preventDefault();
    const limpo = nome.trim().slice(0, 80);
    if (limpo.length < 2) return;
    setNomeConfirmado(limpo);
    try { window.localStorage.setItem(CHAVE_NOME, limpo); } catch { /* ignora */ }
  }

  const atualizarItem = (id: string, mudancas: Partial<ItemPublico>) => setDados((d) => d && ({ ...d, itens: d.itens.map((i) => (i.id === id ? { ...i, ...mudancas } : i)) }));
  const adicionarComentario = (c: ComentarioPublico) => setDados((d) => d && ({ ...d, comentarios: [...d.comentarios, c] }));

  if (erro) {
    return (
      <Centro>
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-300"><Lock className="h-6 w-6" /></span>
        <h1 className="text-lg font-bold text-zinc-50">Não deu para abrir</h1>
        <p className="max-w-sm">{erro}</p>
        <Botao variante="secundario" onClick={() => void carregar()}>Tentar de novo</Botao>
      </Centro>
    );
  }
  if (!dados) return <Centro><LoaderCircle className="h-6 w-6 animate-spin text-emerald-400" /> Abrindo os posts...</Centro>;

  const respondidos = dados.itens.filter((i) => i.aprovacao_status !== 'pendente').length;
  const total = dados.itens.length;
  const cor = dados.perfil?.cor || '#10B981';
  const arroba = dados.perfil?.arroba ? `@${dados.perfil.arroba.replace(/^@+/, '')}` : '';

  return (
    <main className="min-h-dvh bg-obsidian pb-16 text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-obsidian/90 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full p-[2px]" style={{ background: `linear-gradient(135deg, ${cor}, #D4AF37)` }}>
            <span className="flex h-full w-full items-center justify-center rounded-full bg-obsidian text-sm font-extrabold" style={{ color: cor }}>{(dados.perfil?.nome || 'P').trim()[0]?.toUpperCase()}</span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-zinc-50">{arroba || dados.perfil?.nome || 'Aprovação de conteúdo'}</p>
            <p className="truncate text-[11px] text-zinc-400">{dados.responsavel ? `Enviado por ${dados.responsavel}` : 'Aprovação de conteúdo'}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-bold tabular-nums text-zinc-50">{respondidos}/{total}</p>
            <p className="text-[10px] text-zinc-500">respondidos</p>
          </div>
        </div>
        <div className="mx-auto mt-2 h-1 max-w-xl overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-label="Posts respondidos" aria-valuemin={0} aria-valuemax={total} aria-valuenow={respondidos}>
          <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${total ? (respondidos / total) * 100 : 0}%` }} />
        </div>
      </header>

      <div className="mx-auto max-w-xl space-y-5 px-4 pt-5">
        {!nomeConfirmado ? (
          <form onSubmit={confirmarNome} className="obs-card obs-entrar space-y-4 rounded-3xl border border-white/[0.08] p-5">
            <div>
              <h1 className="text-xl font-bold text-zinc-50">Olá! Bora aprovar os posts?</h1>
              <p className="mt-1 text-sm text-zinc-400">São {total} {total === 1 ? 'post' : 'posts'}. Em cada um você vê os slides, lê a legenda e marca se aprova ou se quer ajustes.</p>
            </div>
            <LegendaObrigatorio />
            <Campo rotulo="Seu nome" obrigatorio value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Como você se chama?" maxLength={80} autoComplete="name" dica="Assim a equipe sabe quem respondeu." />
            <Botao type="submit" larguraTotal tamanho="grande" desabilitadoPorque={nome.trim().length < 2 ? 'Escreva seu nome para começar' : undefined}>Ver os posts</Botao>
          </form>
        ) : (
          <p className="flex items-center gap-2 text-xs text-zinc-400">
            <UserRound className="h-3.5 w-3.5" /> Respondendo como <strong className="text-zinc-200">{nomeConfirmado}</strong>
            <button type="button" onClick={() => setNomeConfirmado('')} className="obs-focus ml-1 rounded px-1 font-semibold text-emerald-300 underline-offset-2 hover:underline">trocar</button>
          </p>
        )}

        {total === 0 && <p className="rounded-2xl border border-dashed border-white/[0.12] p-6 text-center text-sm text-zinc-500">Nenhum post disponível neste link.</p>}

        {nomeConfirmado && dados.itens.map((item, indice) => (
          <CartaoPost
            key={item.id}
            item={item}
            numero={indice + 1}
            total={total}
            token={token || ''}
            nome={nomeConfirmado}
            comentarios={dados.comentarios.filter((c) => c.item_id === item.id)}
            onAtualizar={(m) => atualizarItem(item.id, m)}
            onComentario={adicionarComentario}
          />
        ))}

        {nomeConfirmado && total > 0 && respondidos === total && (
          <section className="obs-entrar flex flex-col items-center gap-2 rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-300" />
            <h2 className="text-lg font-bold text-zinc-50">Tudo respondido. Obrigado!</h2>
            <p className="text-sm text-zinc-300">A equipe já recebeu suas respostas. Se mudar de ideia, ainda dá para trocar enquanto o post não for agendado.</p>
          </section>
        )}
        <p className="pt-4 text-center text-[11px] text-zinc-600">Link válido até {new Date(dados.expira_em).toLocaleDateString('pt-BR')}.</p>
      </div>
    </main>
  );
}

function CartaoPost({ item, numero, total, token, nome, comentarios, onAtualizar, onComentario }: {
  item: ItemPublico; numero: number; total: number; token: string; nome: string; comentarios: ComentarioPublico[];
  onAtualizar: (m: Partial<ItemPublico>) => void; onComentario: (c: ComentarioPublico) => void;
}) {
  const formato = FORMATOS[item.formato] || FORMATOS.foto;
  const [slide, setSlide] = useState(0);
  const [legendaAberta, setLegendaAberta] = useState(false);
  const [pedido, setPedido] = useState<Resposta | null>(null);
  const [motivo, setMotivo] = useState('');
  const [comentario, setComentario] = useState('');
  const [sobreSlide, setSobreSlide] = useState(false);
  const [enviando, setEnviando] = useState<'' | 'comentar' | Resposta>('');
  const [erro, setErro] = useState('');
  const trilho = useRef<HTMLDivElement>(null);

  const status = item.aprovacao_status !== 'pendente' ? STATUS[item.aprovacao_status] : null;
  const legendaLonga = item.legenda.length > 180;

  function aoRolar() {
    const el = trilho.current;
    if (!el) return;
    const atual = Math.round(el.scrollLeft / el.clientWidth);
    if (atual !== slide) setSlide(atual);
  }
  function irPara(indice: number) {
    const el = trilho.current;
    if (!el) return;
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: indice * el.clientWidth, behavior: reduzir ? 'auto' : 'smooth' });
  }

  async function enviar(corpo: Record<string, unknown>) {
    setErro('');
    const resposta = await fetch('/api/conteudo/aprovacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, item_id: item.id, nome, ...corpo }) });
    const json = await resposta.json().catch(() => ({})) as { ok?: boolean; error?: string; comentario?: ComentarioPublico | null; aprovacao_status?: Resposta; aprovacao_nome?: string; aprovacao_respondida_em?: string };
    if (!resposta.ok || !json.ok) throw new Error(json.error || 'Não foi possível enviar. Tente de novo.');
    return json;
  }

  async function responder(resposta: Resposta) {
    if (resposta !== 'aprovado' && !motivo.trim()) { setPedido(resposta); return; }
    setEnviando(resposta);
    try {
      const json = await enviar({ acao: 'responder', resposta, texto: resposta === 'aprovado' ? '' : motivo.trim() });
      onAtualizar({ aprovacao_status: resposta, aprovacao_nome: json.aprovacao_nome || nome, aprovacao_respondida_em: json.aprovacao_respondida_em || null });
      if (json.comentario) onComentario(json.comentario);
      setPedido(null);
      setMotivo('');
    } catch (e) { setErro(e instanceof Error ? e.message : 'Falha ao enviar.'); }
    setEnviando('');
  }

  async function comentar(e: FormEvent) {
    e.preventDefault();
    if (!comentario.trim() || enviando) return;
    setEnviando('comentar');
    try {
      const json = await enviar({ acao: 'comentar', texto: comentario.trim(), arquivo_id: sobreSlide ? item.arquivos[slide]?.id : null });
      if (json.comentario) onComentario(json.comentario);
      setComentario('');
      setSobreSlide(false);
    } catch (erroEnvio) { setErro(erroEnvio instanceof Error ? erroEnvio.message : 'Falha ao enviar.'); }
    setEnviando('');
  }

  return (
    <article className="obs-card obs-entrar overflow-hidden rounded-3xl border border-white/[0.08]" aria-labelledby={`post-${item.id}`}>
      <div className="flex items-start gap-3 p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-zinc-300"><formato.Icone className="h-4 w-4" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-zinc-500">Post {numero} de {total} · {formato.rotulo}{item.data_publicacao ? ` · ${dataBonita(item.data_publicacao, item.hora)}` : ''}</p>
          <h2 id={`post-${item.id}`} className="mt-0.5 font-bold leading-snug text-zinc-50">{item.titulo}</h2>
        </div>
      </div>

      {item.arquivos.length > 0 ? (
        <div className="relative bg-black">
          <div ref={trilho} onScroll={aoRolar} className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={`Slides do post ${numero}`}>
            {item.arquivos.map((a, i) => (
              <div key={a.id} className="flex w-full shrink-0 snap-center items-center justify-center" aria-label={`Slide ${i + 1} de ${item.arquivos.length}`}>
                <div className={`relative mx-auto w-full ${formato.proporcao} flex items-center justify-center`}>
                  {!a.url ? <span className="text-xs text-zinc-500">Arquivo indisponível</span>
                    : a.tipo.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(a.nome)
                      ? <video src={a.url} controls playsInline preload="metadata" className="h-full w-full object-contain" />
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={a.url} alt={`Slide ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} className="h-full w-full object-contain" />}
                </div>
              </div>
            ))}
          </div>
          {item.arquivos.length > 1 && (
            <>
              <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white">{slide + 1}/{item.arquivos.length}</span>
              {slide > 0 && <button type="button" onClick={() => irPara(slide - 1)} aria-label="Slide anterior" className="obs-focus absolute left-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white sm:flex"><ChevronLeft className="h-5 w-5" /></button>}
              {slide < item.arquivos.length - 1 && <button type="button" onClick={() => irPara(slide + 1)} aria-label="Próximo slide" className="obs-focus absolute right-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white sm:flex"><ChevronRight className="h-5 w-5" /></button>}
              <div className="flex justify-center gap-1.5 py-2.5">
                {item.arquivos.map((a, i) => (
                  <button key={a.id} type="button" onClick={() => irPara(i)} aria-label={`Ir para o slide ${i + 1}`} aria-current={i === slide} className="flex h-6 w-6 items-center justify-center">
                    <span className={`block h-1.5 rounded-full transition-all ${i === slide ? 'w-4 bg-emerald-400' : 'w-1.5 bg-white/30'}`} />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="mx-4 flex aspect-[4/3] items-center justify-center rounded-2xl border border-dashed border-white/[0.1] text-sm text-zinc-500">Sem imagem ou vídeo ainda</div>
      )}

      <div className="space-y-4 p-4">
        {item.legenda && (
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Legenda</p>
            <p className={`whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-200 ${legendaLonga && !legendaAberta ? 'line-clamp-4' : ''}`}>{item.legenda}</p>
            {legendaLonga && <button type="button" onClick={() => setLegendaAberta((v) => !v)} className="obs-focus mt-1 min-h-9 rounded text-xs font-semibold text-emerald-300">{legendaAberta ? 'ver menos' : 'ver legenda inteira'}</button>}
          </div>
        )}

        {status && (
          <p className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${status.classe}`}>
            {item.aprovacao_status === 'aprovado' ? <CheckCircle2 className="h-4 w-4" /> : item.aprovacao_status === 'ajustes' ? <PencilLine className="h-4 w-4" /> : <CircleX className="h-4 w-4" />}
            {status.rotulo}{item.aprovacao_nome && item.aprovacao_nome !== nome ? ` (${item.aprovacao_nome})` : ''}
          </p>
        )}

        {item.bloqueado ? (
          <p className="flex items-center gap-2 text-xs text-zinc-500"><Lock className="h-3.5 w-3.5" /> Este post já foi agendado ou publicado.</p>
        ) : pedido ? (
          <div className="space-y-2 rounded-2xl border border-white/[0.1] bg-white/[0.03] p-3">
            <label htmlFor={`motivo-${item.id}`} className="block text-sm font-semibold text-zinc-100">
              {pedido === 'ajustes' ? 'O que precisa mudar?' : 'Por que não aprovou?'} <span className="text-rose-400">*</span>
            </label>
            <textarea id={`motivo-${item.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={2000} autoFocus placeholder={pedido === 'ajustes' ? 'Ex.: trocar a música, tirar a foto 3, mudar o texto...' : 'Conte o motivo para a equipe entender'} className="w-full rounded-xl border border-white/[0.12] bg-field px-3 py-2.5 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm" />
            <div className="flex gap-2">
              <Botao variante="secundario" onClick={() => { setPedido(null); setMotivo(''); }}>Voltar</Botao>
              <Botao variante={pedido === 'ajustes' ? 'dourado' : 'perigo'} larguraTotal carregando={enviando === pedido} desabilitadoPorque={!motivo.trim() ? 'Escreva o que precisa mudar' : undefined} onClick={() => void responder(pedido)}>
                {pedido === 'ajustes' ? 'Enviar pedido de ajustes' : 'Enviar reprovação'}
              </Botao>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => void responder('aprovado')} disabled={Boolean(enviando)} aria-pressed={item.aprovacao_status === 'aprovado'}
              className={`obs-press obs-focus flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-bold disabled:opacity-60 ${item.aprovacao_status === 'aprovado' ? 'bg-emerald-400 text-zinc-950 ring-2 ring-emerald-200' : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'}`}>
              {enviando === 'aprovado' ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <ThumbsUp className="h-5 w-5" />} Aprovar
            </button>
            <button type="button" onClick={() => setPedido('ajustes')} disabled={Boolean(enviando)} aria-pressed={item.aprovacao_status === 'ajustes'}
              className={`obs-press obs-focus flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border text-xs font-bold disabled:opacity-60 ${item.aprovacao_status === 'ajustes' ? 'border-amber-300 bg-amber-400/25 text-amber-50' : 'border-amber-400/50 bg-amber-400/10 text-amber-100 hover:bg-amber-400/20'}`}>
              <PencilLine className="h-5 w-5" /> Pedir ajustes
            </button>
            <button type="button" onClick={() => setPedido('reprovado')} disabled={Boolean(enviando)} aria-pressed={item.aprovacao_status === 'reprovado'}
              className={`obs-press obs-focus flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border text-xs font-bold disabled:opacity-60 ${item.aprovacao_status === 'reprovado' ? 'border-rose-300 bg-rose-500/25 text-rose-50' : 'border-rose-500/50 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'}`}>
              <CircleX className="h-5 w-5" /> Reprovar
            </button>
          </div>
        )}
        {erro && <p role="alert" className="text-sm text-rose-300">{erro}</p>}

        <section aria-label="Comentários" className="border-t border-white/[0.06] pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500"><MessageCircle className="h-3.5 w-3.5" /> Comentários</p>
          {comentarios.length > 0 && (
            <ul className="mb-3 space-y-2">
              {comentarios.map((c) => {
                const indiceSlide = c.arquivo_id ? item.arquivos.findIndex((a) => a.id === c.arquivo_id) : -1;
                const cliente = c.autor === 'cliente';
                return (
                  <li key={c.id} className={`rounded-2xl px-3 py-2 text-sm ${cliente ? 'ml-6 bg-emerald-500/10 text-zinc-100' : 'mr-6 bg-white/[0.05] text-zinc-200'}`}>
                    <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-400">
                      <span className="font-bold text-zinc-200">{c.nome_autor || (cliente ? 'Cliente' : 'Equipe')}</span>
                      {!cliente && <span className="rounded-full bg-white/[0.08] px-1.5 text-[10px]">Equipe</span>}
                      {indiceSlide >= 0 && <button type="button" onClick={() => irPara(indiceSlide)} className="rounded-full bg-white/[0.08] px-1.5 text-[10px] font-semibold text-zinc-200">Slide {indiceSlide + 1}</button>}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words">{c.texto}</p>
                  </li>
                );
              })}
            </ul>
          )}
          <form onSubmit={(e) => void comentar(e)} className="space-y-2">
            <div className="flex gap-2">
              <label htmlFor={`comentario-${item.id}`} className="sr-only">Escrever comentário</label>
              <input id={`comentario-${item.id}`} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={2000} placeholder="Escreva um comentário..." className="min-h-11 w-full min-w-0 rounded-xl border border-white/[0.12] bg-field px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm" />
              <Botao type="submit" disabled={!comentario.trim()} carregando={enviando === 'comentar'} icone={<Send className="h-4 w-4" />} aria-label="Enviar comentário" />
            </div>
            {item.arquivos.length > 1 && (
              <label className="flex min-h-9 items-center gap-2 text-xs text-zinc-400">
                <input type="checkbox" checked={sobreSlide} onChange={(e) => setSobreSlide(e.target.checked)} className="h-4 w-4 accent-emerald-500" />
                Comentário sobre o slide {slide + 1}
              </label>
            )}
          </form>
        </section>
      </div>
    </article>
  );
}
