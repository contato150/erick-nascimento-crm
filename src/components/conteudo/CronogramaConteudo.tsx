'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, List, Megaphone, Plus } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { useConteudo } from '@/components/conteudo/contexto';
import { IconeFormato, Miniatura, PontoPerfil, SeloEtapa } from '@/components/conteudo/comum';
import {
  DIAS_SEMANA_CURTOS, ETAPAS_CONTEUDO, MESES, chaveDia, dataCurta, diaDaSemana, estaAtrasado, horaCurta, infoEtapa, type ItemConteudo,
} from '@/lib/conteudo';
import {
  COR_TIPO_DATA, ROTULO_TIPO_DATA, campanhasDoMes, datasDoMes, type DataComemorativa,
} from '@/lib/datas-comemorativas';

type Visao = 'mes' | 'lista';

export default function CronogramaConteudo() {
  const { itens, hoje, abrirEditor, mudarData, perfilAtual } = useConteudo();
  const [mes, setMes] = useState<{ ano: number; mes0: number } | null>(null);
  const [visao, setVisao] = useState<Visao>('mes');
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState<ItemConteudo | null>(null);
  const [semDataAberto, setSemDataAberto] = useState(false);
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // Mês atual e visão inicial (lista no celular) só depois de montar no navegador.
  useEffect(() => {
    if (!hoje || mes) return;
    const t = setTimeout(() => {
      setMes({ ano: Number(hoje.slice(0, 4)), mes0: Number(hoje.slice(5, 7)) - 1 });
      if (window.matchMedia('(max-width: 639px)').matches) setVisao('lista');
    }, 0);
    return () => clearTimeout(t);
  }, [hoje, mes]);

  const prefixo = mes ? `${mes.ano}-${String(mes.mes0 + 1).padStart(2, '0')}` : '';
  const doMes = useMemo(() => itens.filter((i) => i.etapa !== 'arquivado' && i.data_publicacao?.startsWith(prefixo)), [itens, prefixo]);
  const semData = useMemo(() => itens.filter((i) => i.etapa !== 'arquivado' && i.etapa !== 'pauta' && !i.data_publicacao), [itens]);
  const porDia = useMemo(() => {
    const mapa = new Map<string, ItemConteudo[]>();
    for (const i of doMes) {
      const d = i.data_publicacao!.slice(0, 10);
      mapa.set(d, [...(mapa.get(d) || []), i]);
    }
    for (const lista of mapa.values()) lista.sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.ordem - b.ordem);
    return mapa;
  }, [doMes]);
  const datas = useMemo(() => (mes ? datasDoMes(mes.ano, mes.mes0) : []), [mes]);
  const campanhas = useMemo(() => (mes ? campanhasDoMes(mes.ano, mes.mes0) : []), [mes]);
  const datasPorDia = useMemo(() => {
    const mapa = new Map<string, DataComemorativa[]>();
    for (const d of datas) mapa.set(d.data, [...(mapa.get(d.data) || []), d]);
    return mapa;
  }, [datas]);

  if (!mes) return <div className="obs-card h-96 rounded-2xl border border-white/[0.08]" aria-busy="true" />;

  const trocarMes = (delta: number) => {
    setDiaAberto(null);
    setMes((m) => {
      if (!m) return m;
      const d = new Date(m.ano, m.mes0 + delta, 1, 12);
      return { ano: d.getFullYear(), mes0: d.getMonth() };
    });
  };
  const irHoje = () => { setDiaAberto(null); setMes({ ano: Number(hoje.slice(0, 4)), mes0: Number(hoje.slice(5, 7)) - 1 }); };

  const novoNoDia = (dia: string) => abrirEditor(null, { data_publicacao: dia, perfil_id: perfilAtual?.id });
  const pautaDaData = (d: DataComemorativa) => abrirEditor(null, {
    titulo: d.nome,
    data_comemorativa: d.nome,
    data_publicacao: d.tipo === 'campanha' ? null : d.data,
    tema: 'Datas comemorativas',
    roteiro: `Ideia: ${d.ideia}`,
    etapa: 'pauta',
    perfil_id: perfilAtual?.id,
  });

  const primeiroDiaSemana = new Date(mes.ano, mes.mes0, 1, 12).getDay();
  const diasNoMes = new Date(mes.ano, mes.mes0 + 1, 0, 12).getDate();
  const celulas: Array<string | null> = [
    ...Array.from({ length: primeiroDiaSemana }, () => null),
    ...Array.from({ length: diasNoMes }, (_, i) => chaveDia(mes.ano, mes.mes0, i + 1)),
  ];
  while (celulas.length % 7) celulas.push(null);

  function aoSoltar(evento: DragEndEvent) {
    setArrastando(null);
    const dia = evento.over?.id ? String(evento.over.id) : '';
    const item = itens.find((i) => i.id === String(evento.active.id));
    if (item && /^\d{4}-\d{2}-\d{2}$/.test(dia)) void mudarData(item, dia);
  }

  const diasLista = Array.from(new Set([...porDia.keys(), ...datasPorDia.keys()])).sort();
  const atrasadosMes = doMes.filter((i) => estaAtrasado(i, hoje)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => trocarMes(-1)} aria-label="Mês anterior" className="obs-press obs-focus flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]"><ChevronLeft className="h-4 w-4" /></button>
          <h2 className="min-w-[10.5rem] text-center text-lg font-bold capitalize text-zinc-50" aria-live="polite">{MESES[mes.mes0]} {mes.ano}</h2>
          <button type="button" onClick={() => trocarMes(1)} aria-label="Próximo mês" className="obs-press obs-focus flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <Botao variante="fantasma" tamanho="pequeno" onClick={irHoje}>Hoje</Botao>
        <div className="ml-auto flex rounded-xl border border-white/[0.1] p-0.5" role="group" aria-label="Modo de ver">
          <BotaoVisao ativo={visao === 'mes'} onClick={() => setVisao('mes')} icone={<CalendarDays className="h-4 w-4" />}>Mês</BotaoVisao>
          <BotaoVisao ativo={visao === 'lista'} onClick={() => setVisao('lista')} icone={<List className="h-4 w-4" />}>Lista</BotaoVisao>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
        <span className="font-semibold text-zinc-200">{doMes.length} {doMes.length === 1 ? 'post' : 'posts'} no mês</span>
        {atrasadosMes > 0 && <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-bold text-rose-200"><AlertTriangle className="h-3 w-3" /> {atrasadosMes} atrasado{atrasadosMes > 1 ? 's' : ''}</span>}
      </div>

      {campanhas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {campanhas.map((c) => (
            <div key={c.nome} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border p-3 sm:flex-none" style={{ borderColor: `${COR_TIPO_DATA.campanha}55`, background: `${COR_TIPO_DATA.campanha}14` }}>
              <Megaphone className="h-4 w-4 shrink-0" style={{ color: COR_TIPO_DATA.campanha }} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-zinc-50">{c.nome}</p>
                <p className="line-clamp-1 text-[11px] text-zinc-400">{c.ideia}</p>
              </div>
              <BotaoMaisPauta onClick={() => pautaDaData(c)} nome={c.nome} />
            </div>
          ))}
        </div>
      )}

      {visao === 'mes' ? (
        <DndContext sensors={sensores} onDragStart={(e) => setArrastando(itens.find((i) => i.id === String(e.active.id)) || null)} onDragEnd={aoSoltar} onDragCancel={() => setArrastando(null)}>
          <div className="obs-card overflow-hidden rounded-2xl border border-white/[0.08]">
            <div className="grid grid-cols-7 border-b border-white/[0.06] text-center text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {DIAS_SEMANA_CURTOS.map((d) => <div key={d} className="py-2">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {celulas.map((dia, indice) => dia ? (
                <CelulaDia
                  key={dia}
                  dia={dia}
                  hoje={hoje}
                  posts={porDia.get(dia) || []}
                  datas={datasPorDia.get(dia) || []}
                  selecionado={diaAberto === dia}
                  onSelecionar={() => setDiaAberto(diaAberto === dia ? null : dia)}
                  onNovo={() => novoNoDia(dia)}
                  onPauta={pautaDaData}
                />
              ) : <div key={`vazio-${indice}`} className="min-h-14 border-b border-r border-white/[0.04] bg-black/10 sm:min-h-28" />)}
            </div>
          </div>
          <DragOverlay>{arrastando && <div className="w-40 rotate-2 opacity-90"><ChipPost item={arrastando} /></div>}</DragOverlay>
        </DndContext>
      ) : null}

      {visao === 'mes' && diaAberto && (
        <section className="obs-card rounded-2xl border border-white/[0.08] p-4 sm:hidden">
          <DiaDetalhado dia={diaAberto} posts={porDia.get(diaAberto) || []} datas={datasPorDia.get(diaAberto) || []} hoje={hoje} onNovo={() => novoNoDia(diaAberto)} onPauta={pautaDaData} />
        </section>
      )}

      {visao === 'lista' && (
        <div className="space-y-3">
          {diasLista.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/[0.12] p-6 text-center">
              <p className="text-sm font-semibold text-zinc-200">Nada marcado neste mês</p>
              <p className="mt-1 text-xs text-zinc-500">Crie um conteúdo com data para ele aparecer aqui.</p>
              <div className="mt-3"><Botao tamanho="pequeno" icone={<Plus className="h-4 w-4" />} onClick={() => abrirEditor(null, { perfil_id: perfilAtual?.id })}>Novo conteúdo</Botao></div>
            </div>
          )}
          {diasLista.map((dia) => (
            <section key={dia} className={`obs-card rounded-2xl border p-3 sm:p-4 ${dia === hoje ? 'border-emerald-500/40' : 'border-white/[0.08]'}`}>
              <DiaDetalhado dia={dia} posts={porDia.get(dia) || []} datas={datasPorDia.get(dia) || []} hoje={hoje} onNovo={() => novoNoDia(dia)} onPauta={pautaDaData} />
            </section>
          ))}
        </div>
      )}

      {semData.length > 0 && (
        <section className="obs-card rounded-2xl border border-white/[0.08]">
          <button type="button" onClick={() => setSemDataAberto((v) => !v)} aria-expanded={semDataAberto} className="obs-focus flex min-h-12 w-full items-center justify-between px-4 text-sm font-semibold text-zinc-200">
            Em andamento sem data marcada ({semData.length})
            <ChevronDown className={`h-4 w-4 transition-transform ${semDataAberto ? 'rotate-180' : ''}`} />
          </button>
          {semDataAberto && <ul className="space-y-2 p-3 pt-0">{semData.map((i) => <li key={i.id}><LinhaPost item={i} hoje={hoje} /></li>)}</ul>}
        </section>
      )}

      <Legenda />
    </div>
  );
}

function BotaoVisao({ ativo, onClick, icone, children }: { ativo: boolean; onClick: () => void; icone: ReactNode; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={ativo} className={`obs-focus inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${ativo ? 'bg-emerald-500/15 text-emerald-100' : 'text-zinc-400 hover:text-zinc-100'}`}>
      {icone}{children}
    </button>
  );
}

function BotaoMaisPauta({ onClick, nome, mini }: { onClick: () => void; nome: string; mini?: boolean }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={`Criar pauta para ${nome}`}
      className={`obs-press obs-focus inline-flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.14] bg-white/[0.04] font-bold text-zinc-100 hover:bg-white/[0.1] ${mini ? 'h-6 px-1.5 text-[10px]' : 'min-h-9 px-2.5 text-[11px]'}`}>
      <Plus className={mini ? 'h-3 w-3' : 'h-3.5 w-3.5'} /> Pauta
    </button>
  );
}

function CelulaDia({ dia, hoje, posts, datas, selecionado, onSelecionar, onNovo, onPauta }: {
  dia: string; hoje: string; posts: ItemConteudo[]; datas: DataComemorativa[]; selecionado: boolean;
  onSelecionar: () => void; onNovo: () => void; onPauta: (d: DataComemorativa) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: dia });
  const ehHoje = dia === hoje;
  const passado = Boolean(hoje) && dia < hoje;
  const numero = Number(dia.slice(8, 10));
  return (
    <div
      ref={setNodeRef}
      className={`group relative min-h-14 border-b border-r border-white/[0.05] p-1 transition-colors sm:min-h-28 sm:p-1.5 ${isOver ? 'bg-emerald-500/15' : selecionado ? 'bg-white/[0.06]' : passado ? 'bg-black/10' : ''}`}
    >
      {/* Celular: o dia inteiro é um botão que abre a lista do dia */}
      <button type="button" onClick={onSelecionar} className="obs-focus absolute inset-0 sm:hidden" aria-label={`${numero}: ${posts.length} posts${datas.length ? `, ${datas.map((d) => d.nome).join(', ')}` : ''}`} />
      {/* Computador: clicar no espaço livre cria conteúdo neste dia */}
      <button type="button" onClick={onNovo} className="obs-focus absolute inset-0 hidden sm:block" aria-label={`Criar conteúdo no dia ${numero}`} title="Clique para criar um conteúdo neste dia" />
      <div className="pointer-events-none relative flex items-center justify-between">
        <span className={`flex h-6 min-w-6 items-center justify-center rounded-full text-xs font-bold ${ehHoje ? 'bg-emerald-500 text-zinc-950' : passado ? 'text-zinc-600' : 'text-zinc-300'}`}>{numero}</span>
        <Plus className="hidden h-3.5 w-3.5 text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100 sm:block" aria-hidden="true" />
      </div>
      {/* Celular: bolinhas coloridas */}
      <div className="pointer-events-none relative mt-1 flex flex-wrap gap-0.5 sm:hidden">
        {datas.length > 0 && <span className="h-1.5 w-1.5 rounded-sm" style={{ background: COR_TIPO_DATA[datas[0].tipo] }} aria-hidden="true" />}
        {posts.slice(0, 6).map((p) => <span key={p.id} className="h-1.5 w-1.5 rounded-full" style={{ background: estaAtrasado(p, hoje) ? '#FB7185' : infoEtapa(p.etapa).cor }} aria-hidden="true" />)}
      </div>
      {/* Computador: datas e posts */}
      <div className="relative mt-1 hidden space-y-1 sm:block">
        {datas.map((d) => (
          <div key={d.nome} className="flex items-center gap-1 rounded-md px-1 py-0.5 text-[10px] font-semibold" style={{ color: COR_TIPO_DATA[d.tipo], background: `${COR_TIPO_DATA[d.tipo]}17` }} title={`${d.nome} · ${ROTULO_TIPO_DATA[d.tipo]}. ${d.ideia}`}>
            <span className="min-w-0 flex-1 truncate">{d.nome}</span>
            <BotaoMaisPauta mini onClick={() => onPauta(d)} nome={d.nome} />
          </div>
        ))}
        {posts.slice(0, 4).map((p) => <PostArrastavel key={p.id} item={p} />)}
        {posts.length > 4 && <p className="pointer-events-none px-1 text-[10px] font-semibold text-zinc-400">+{posts.length - 4} mais</p>}
      </div>
    </div>
  );
}

function PostArrastavel({ item }: { item: ItemConteudo }) {
  const { abrirEditor } = useConteudo();
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });
  return (
    <div ref={setNodeRef} {...listeners} className={`relative touch-none ${isDragging ? 'opacity-30' : ''}`}>
      <button type="button" onClick={() => abrirEditor(item)} className="obs-focus block w-full rounded-md text-left" title={`${item.titulo} · arraste para mudar a data`}>
        <ChipPost item={item} />
      </button>
    </div>
  );
}

function ChipPost({ item }: { item: ItemConteudo }) {
  const { hoje, perfilDoItem, perfilAtual } = useConteudo();
  const info = infoEtapa(item.etapa);
  const atrasado = estaAtrasado(item, hoje);
  const cor = atrasado ? '#FB7185' : info.cor;
  return (
    <span className="flex items-center gap-1 rounded-md border px-1 py-0.5 text-[10px] font-semibold text-zinc-100" style={{ borderColor: `${cor}66`, background: `${cor}26` }}>
      {!perfilAtual && <PontoPerfil perfil={perfilDoItem(item)} className="h-1.5 w-1.5" />}
      <IconeFormato formato={item.formato} className="h-3 w-3 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.titulo}</span>
    </span>
  );
}

function DiaDetalhado({ dia, posts, datas, hoje, onNovo, onPauta }: { dia: string; posts: ItemConteudo[]; datas: DataComemorativa[]; hoje: string; onNovo: () => void; onPauta: (d: DataComemorativa) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-zinc-100">
          <span className="text-zinc-400">{diaDaSemana(dia)}</span> {dataCurta(dia)}
          {dia === hoje && <span className="ml-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950">Hoje</span>}
        </p>
        <button type="button" onClick={onNovo} className="obs-press obs-focus inline-flex min-h-9 items-center gap-1 rounded-full border border-white/[0.14] px-2.5 text-[11px] font-bold text-zinc-200 hover:bg-white/[0.06]" aria-label={`Criar conteúdo em ${dataCurta(dia)}`}>
          <Plus className="h-3.5 w-3.5" /> Conteúdo
        </button>
      </div>
      {datas.map((d) => (
        <div key={d.nome} className="mb-2 flex items-center gap-2 rounded-xl border px-3 py-2" style={{ borderColor: `${COR_TIPO_DATA[d.tipo]}50`, background: `${COR_TIPO_DATA[d.tipo]}12` }}>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold" style={{ color: COR_TIPO_DATA[d.tipo] }}>{d.nome} <span className="text-[10px] font-normal text-zinc-400">· {ROTULO_TIPO_DATA[d.tipo]}</span></p>
            <p className="line-clamp-2 text-[11px] text-zinc-400">{d.ideia}</p>
          </div>
          <BotaoMaisPauta onClick={() => onPauta(d)} nome={d.nome} />
        </div>
      ))}
      {posts.length === 0 && datas.length === 0 && <p className="text-xs text-zinc-500">Nada marcado neste dia.</p>}
      <ul className="space-y-2">{posts.map((p) => <li key={p.id}><LinhaPost item={p} hoje={hoje} /></li>)}</ul>
    </div>
  );
}

export function LinhaPost({ item, hoje }: { item: ItemConteudo; hoje: string }) {
  const { abrirEditor, perfilDoItem, perfilAtual, nomeResponsavel } = useConteudo();
  const atrasado = estaAtrasado(item, hoje);
  const perfil = perfilDoItem(item);
  return (
    <button type="button" onClick={() => abrirEditor(item)} className={`obs-press obs-focus flex w-full items-center gap-3 rounded-xl border bg-white/[0.02] p-2 text-left hover:bg-white/[0.05] ${atrasado ? 'border-rose-500/40' : 'border-white/[0.06]'}`}>
      <Miniatura item={item} className="h-12 w-12 rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-zinc-50">{item.titulo}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
          <SeloEtapa etapa={item.etapa} pequeno />
          {atrasado && <span className="font-bold text-rose-300">Atrasado</span>}
          {item.hora && <span>{horaCurta(item.hora)}</span>}
          {!perfilAtual && perfil && <span className="inline-flex items-center gap-1"><PontoPerfil perfil={perfil} className="h-2 w-2" />{perfil.nome}</span>}
          {nomeResponsavel(item.responsavel_id) && <span>· {nomeResponsavel(item.responsavel_id)}</span>}
        </span>
      </span>
    </button>
  );
}

function Legenda() {
  return (
    <section className="rounded-2xl border border-white/[0.06] p-3">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Legenda das cores</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-zinc-300">
        {ETAPAS_CONTEUDO.map((e) => <li key={e.chave} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: e.cor }} aria-hidden="true" />{e.rotulo}</li>)}
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose-400" aria-hidden="true" />Atrasado</li>
      </ul>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-white/[0.05] pt-2 text-[11px] text-zinc-300">
        {(Object.keys(ROTULO_TIPO_DATA) as Array<keyof typeof ROTULO_TIPO_DATA>).map((t) => <li key={t} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR_TIPO_DATA[t] }} aria-hidden="true" />{ROTULO_TIPO_DATA[t]}</li>)}
      </ul>
      <p className="mt-2 text-[11px] text-zinc-500">No computador, arraste um post para outro dia para mudar a data. Clique num espaço vazio do dia para criar um conteúdo.</p>
    </section>
  );
}
