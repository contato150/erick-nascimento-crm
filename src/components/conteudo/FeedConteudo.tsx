'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, Target } from 'lucide-react';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { useConteudo } from '@/components/conteudo/contexto';
import { BarraProgresso, IconeFormato, MidiaArquivo, PontoPerfil, SeloEtapa } from '@/components/conteudo/comum';
import { arrobaFormatada, rotuloRede } from '@/components/conteudo/PerfisConteudo';
import { MESES, contaParaMeta, ehVideo, type EtapaConteudo, type ItemConteudo } from '@/lib/conteudo';

const ETAPAS_FEED: EtapaConteudo[] = ['aprovado', 'agendado', 'postado'];

/** Como o perfil vai ficar: grade de 3 colunas (4:5) com os posts do mês. */
export default function FeedConteudo() {
  const { perfilAtual, perfisAtivos, escolherPerfil, todosItens, hoje } = useConteudo();
  const [mes, setMes] = useState('');
  const [incluirTodos, setIncluirTodos] = useState(false);

  useEffect(() => {
    if (!hoje || mes) return;
    const t = setTimeout(() => setMes(hoje.slice(0, 7)), 0);
    return () => clearTimeout(t);
  }, [hoje, mes]);

  const doPerfil = useMemo(() => (perfilAtual ? todosItens.filter((i) => i.perfil_id === perfilAtual.id && i.etapa !== 'arquivado') : []), [todosItens, perfilAtual]);
  const doMes = useMemo(() => doPerfil.filter((i) => i.data_publicacao?.startsWith(mes)), [doPerfil, mes]);
  const grade = useMemo(() => doMes
    .filter((i) => i.formato !== 'story' && (incluirTodos ? i.etapa !== 'pauta' : ETAPAS_FEED.includes(i.etapa)))
    .sort((a, b) => `${b.data_publicacao}${b.hora || ''}`.localeCompare(`${a.data_publicacao}${a.hora || ''}`)), [doMes, incluirTodos]);

  if (!perfilAtual) {
    return (
      <EstadoVazio
        icone={<LayoutGrid className="h-6 w-6" />}
        titulo="Escolha um perfil para ver o feed"
        descricao="A prévia mostra como o perfil vai ficar com os posts do mês."
        acao={(
          <div className="flex flex-wrap justify-center gap-2">
            {perfisAtivos.map((p) => (
              <button key={p.id} type="button" onClick={() => escolherPerfil(p.id)} className="obs-press obs-focus inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.14] px-4 text-sm font-semibold text-zinc-100 hover:bg-white/[0.06]">
                <PontoPerfil perfil={p} />{p.nome}
              </button>
            ))}
          </div>
        )}
      />
    );
  }
  if (!mes) return <div className="obs-card h-96 rounded-2xl" aria-busy="true" />;

  const [ano, mesNum] = mes.split('-').map(Number);
  const trocarMes = (delta: number) => {
    const d = new Date(ano, mesNum - 1 + delta, 1, 12);
    setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const contaMeta = doMes.filter(contaParaMeta).length;
  const resumo = [
    { rotulo: 'No mês', valor: doMes.filter((i) => i.etapa !== 'pauta').length, cor: 'text-zinc-50' },
    { rotulo: 'Em aprovação', valor: doMes.filter((i) => i.etapa === 'aprovacao').length, cor: 'text-amber-300' },
    { rotulo: 'Aprovados', valor: doMes.filter((i) => i.etapa === 'aprovado' || i.etapa === 'agendado').length, cor: 'text-emerald-300' },
    { rotulo: 'Postados', valor: doMes.filter((i) => i.etapa === 'postado').length, cor: 'text-pink-300' },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="mx-auto w-full max-w-xl space-y-3">
        <div className="obs-card rounded-2xl border border-white/[0.08] p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full p-[2px]" style={{ background: `linear-gradient(135deg, ${perfilAtual.cor}, #D4AF37)` }}>
              <span className="flex h-full w-full items-center justify-center rounded-full bg-obsidian text-lg font-extrabold" style={{ color: perfilAtual.cor }}>{perfilAtual.nome.trim()[0]?.toUpperCase()}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-zinc-50">{arrobaFormatada(perfilAtual.arroba) || perfilAtual.nome}</p>
              <p className="truncate text-xs text-zinc-400">{perfilAtual.nome} · {rotuloRede(perfilAtual.rede)}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" onClick={() => trocarMes(-1)} aria-label="Mês anterior" className="obs-press obs-focus flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.12] text-zinc-200"><ChevronLeft className="h-4 w-4" /></button>
            <p className="text-sm font-bold capitalize text-zinc-100" aria-live="polite">{MESES[mesNum - 1]} {ano}</p>
            <button type="button" onClick={() => trocarMes(1)} aria-label="Próximo mês" className="obs-press obs-focus flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.12] text-zinc-200"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>

        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-white/[0.08] px-3 text-xs text-zinc-300">
          <input type="checkbox" checked={incluirTodos} onChange={(e) => setIncluirTodos(e.target.checked)} className="h-5 w-5 accent-emerald-500" />
          Mostrar também o que ainda está em produção ou aprovação
        </label>

        {grade.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/[0.12] p-8 text-center text-sm text-zinc-500">
            {incluirTodos ? 'Nenhum post com data neste mês.' : 'Nenhum post aprovado, agendado ou postado neste mês ainda.'}
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-xl" aria-label="Prévia do feed">
            {grade.map((i) => <QuadroFeed key={i.id} item={i} />)}
          </ul>
        )}
        <p className="text-center text-[11px] text-zinc-500">Stories não aparecem no feed, por isso ficam de fora da prévia.</p>
      </div>

      <aside className="space-y-3">
        <section className="obs-card rounded-2xl border border-white/[0.08] p-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-400">Resumo do mês</p>
          <div className="grid grid-cols-2 gap-2">
            {resumo.map((r) => (
              <div key={r.rotulo} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5 text-center">
                <p className={`text-xl font-bold tabular-nums ${r.cor}`}>{r.valor}</p>
                <p className="text-[11px] text-zinc-400">{r.rotulo}</p>
              </div>
            ))}
          </div>
          {perfilAtual.meta_posts_mes > 0 && (
            <div className="mt-4 space-y-1.5">
              <p className="flex items-center justify-between text-xs text-zinc-300">
                <span className="flex items-center gap-1"><Target className="h-3.5 w-3.5" /> Meta de posts</span>
                <span className="font-bold tabular-nums">{contaMeta}/{perfilAtual.meta_posts_mes}</span>
              </p>
              <BarraProgresso valor={contaMeta} total={perfilAtual.meta_posts_mes} cor={contaMeta >= perfilAtual.meta_posts_mes ? '#10B981' : perfilAtual.cor} rotulo="Meta de posts do mês" />
              <p className="text-[11px] text-zinc-500">
                {contaMeta >= perfilAtual.meta_posts_mes ? 'Meta do mês batida!' : `Faltam ${perfilAtual.meta_posts_mes - contaMeta} post${perfilAtual.meta_posts_mes - contaMeta > 1 ? 's' : ''} para a meta.`}
              </p>
            </div>
          )}
        </section>
        <section className="obs-card rounded-2xl border border-white/[0.08] p-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-400">Linha editorial</p>
          {perfilAtual.linha_editorial
            ? <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">{perfilAtual.linha_editorial}</p>
            : <p className="text-xs text-zinc-500">Ainda não escrita. Edite o perfil para combinar tom de voz, assuntos e estilo.</p>}
        </section>
      </aside>
    </div>
  );
}

function QuadroFeed({ item }: { item: ItemConteudo }) {
  const { arquivosDoItem, abrirEditor } = useConteudo();
  const lista = arquivosDoItem(item.id);
  const capa = lista[0];
  return (
    <li className="relative aspect-[4/5] bg-white/[0.03]">
      <button type="button" onClick={() => abrirEditor(item)} className="obs-focus group absolute inset-0 block overflow-hidden text-left" aria-label={`Abrir ${item.titulo}`}>
        {capa ? <MidiaArquivo arquivo={capa} className="h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" /> : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-white/[0.06] to-transparent p-2 text-center">
            <IconeFormato formato={item.formato} className="h-5 w-5 text-zinc-500" />
            <span className="line-clamp-3 text-[10px] font-semibold leading-tight text-zinc-300">{item.titulo}</span>
          </span>
        )}
        <span className="absolute right-1 top-1 flex gap-1">
          {lista.length > 1 && <span className="rounded bg-black/70 px-1 text-[9px] font-bold text-white">1/{lista.length}</span>}
          {(item.formato === 'reels' || (capa && ehVideo(capa))) && <span className="rounded bg-black/70 p-0.5 text-white"><IconeFormato formato="reels" className="h-2.5 w-2.5" /></span>}
        </span>
        <span className="absolute bottom-1 left-1 rounded-full bg-black/80"><SeloEtapa etapa={item.etapa} pequeno /></span>
      </button>
    </li>
  );
}
