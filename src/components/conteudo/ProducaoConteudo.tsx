'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { AlertTriangle, Archive, CalendarDays, MessageSquareWarning } from 'lucide-react';
import { useConteudo } from '@/components/conteudo/contexto';
import { AvatarResponsavel, Miniatura, PontoPerfil, SeloFormato } from '@/components/conteudo/comum';
import { ESTILO_CAMPO } from '@/components/ui/Campo';
import {
  APROVACAO, ETAPAS_CONTEUDO, ETAPA_ARQUIVADO, FORMATOS, dataCurta, estaAtrasado, horaCurta,
  type EtapaConteudo, type FormatoConteudo, type InfoEtapa, type ItemConteudo,
} from '@/lib/conteudo';

/** Quadro de produção: um post anda da pauta até postado. */
export default function ProducaoConteudo() {
  const { itens, hoje, equipe, moverEtapa, perfilAtual } = useConteudo();
  const [formato, setFormato] = useState<FormatoConteudo | 'todos'>('todos');
  const [resp, setResp] = useState('todos');
  const [soAtrasados, setSoAtrasados] = useState(false);
  const [verArquivados, setVerArquivados] = useState(false);
  const [colunaCelular, setColunaCelular] = useState<EtapaConteudo>('producao');
  const [arrastando, setArrastando] = useState<ItemConteudo | null>(null);
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const colunas: InfoEtapa[] = verArquivados ? [...ETAPAS_CONTEUDO, ETAPA_ARQUIVADO] : ETAPAS_CONTEUDO;
  const filtrados = useMemo(() => itens.filter((i) => {
    if (formato !== 'todos' && i.formato !== formato) return false;
    if (resp === 'sem' && i.responsavel_id) return false;
    if (resp !== 'todos' && resp !== 'sem' && i.responsavel_id !== resp) return false;
    if (soAtrasados && !estaAtrasado(i, hoje)) return false;
    return true;
  }), [itens, formato, resp, soAtrasados, hoje]);
  const porEtapa = useMemo(() => {
    const mapa = new Map<EtapaConteudo, ItemConteudo[]>();
    for (const i of filtrados) mapa.set(i.etapa, [...(mapa.get(i.etapa) || []), i]);
    for (const [etapa, lista] of mapa) {
      // Postados: mais recentes primeiro. Demais: o que sai antes vem primeiro.
      lista.sort((a, b) => {
        const da = a.data_publicacao || '9999'; const db = b.data_publicacao || '9999';
        return etapa === 'postado' ? db.localeCompare(da) : da.localeCompare(db) || a.ordem - b.ordem;
      });
    }
    return mapa;
  }, [filtrados]);
  const atrasados = itens.filter((i) => estaAtrasado(i, hoje)).length;

  function aoSoltar(evento: DragEndEvent) {
    setArrastando(null);
    const alvo = evento.over?.id ? String(evento.over.id) as EtapaConteudo : null;
    const item = itens.find((i) => i.id === String(evento.active.id));
    if (item && alvo && colunas.some((c) => c.chave === alvo)) void moverEtapa(item, alvo);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="min-w-[9rem] flex-1 sm:flex-none">
          <span className="sr-only">Formato</span>
          <select value={formato} onChange={(e) => setFormato(e.target.value as FormatoConteudo | 'todos')} className={ESTILO_CAMPO}>
            <option value="todos">Formato: todos</option>
            {FORMATOS.map((f) => <option key={f.chave} value={f.chave}>{f.rotulo}</option>)}
          </select>
        </label>
        <label className="min-w-[9rem] flex-1 sm:flex-none">
          <span className="sr-only">Responsável</span>
          <select value={resp} onChange={(e) => setResp(e.target.value)} className={ESTILO_CAMPO}>
            <option value="todos">Equipe: todos</option>
            <option value="sem">Sem responsável</option>
            {equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </label>
        <Alternar ativo={soAtrasados} onClick={() => setSoAtrasados((v) => !v)} cor="rose"><AlertTriangle className="h-3.5 w-3.5" /> Só atrasados{atrasados ? ` (${atrasados})` : ''}</Alternar>
        <Alternar ativo={verArquivados} onClick={() => setVerArquivados((v) => !v)}><Archive className="h-3.5 w-3.5" /> Arquivados</Alternar>
        {!perfilAtual && <p className="w-full text-xs text-texto-suave">Para ver só um perfil, escolha no topo da tela.</p>}
      </div>

      {/* Celular: uma coluna por vez, com "Mover para..." em cada cartão */}
      <div className="lg:hidden">
        <div className="scrollbar-subtle -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Etapas">
          {colunas.map((c) => {
            const ativa = colunaCelular === c.chave;
            return (
              <button key={c.chave} type="button" role="tab" aria-selected={ativa} onClick={() => setColunaCelular(c.chave)}
                className={`obs-focus shrink-0 rounded-full border px-3 py-2 text-xs font-bold ${ativa ? 'text-texto' : 'border-linha text-texto'}`}
                style={ativa ? { background: c.cor, borderColor: c.cor } : undefined}>
                {c.rotulo} <span className="opacity-70">{porEtapa.get(c.chave)?.length || 0}</span>
              </button>
            );
          })}
        </div>
        <p className="mb-2 text-xs text-texto-suave">{colunas.find((c) => c.chave === colunaCelular)?.dica}</p>
        <div className="space-y-2.5">
          {!(porEtapa.get(colunaCelular)?.length) && <p className="rounded-xl border border-dashed border-linha p-6 text-center text-sm text-texto-suave">Nenhum conteúdo nesta etapa.</p>}
          {(porEtapa.get(colunaCelular) || []).map((i) => <CartaoProducao key={i.id} item={i} mostrarMover colunas={colunas} />)}
        </div>
      </div>

      {/* Computador: quadro com arrastar */}
      <DndContext sensors={sensores} onDragStart={(e) => setArrastando(itens.find((i) => i.id === String(e.active.id)) || null)} onDragEnd={aoSoltar} onDragCancel={() => setArrastando(null)}>
        <div className="scrollbar-subtle hidden gap-3 overflow-x-auto pb-2 lg:flex">
          {colunas.map((c) => (
            <Coluna key={c.chave} info={c} quantidade={porEtapa.get(c.chave)?.length || 0}>
              {(porEtapa.get(c.chave) || []).map((i) => <Arrastavel key={i.id} id={i.id}><CartaoProducao item={i} colunas={colunas} /></Arrastavel>)}
            </Coluna>
          ))}
        </div>
        <DragOverlay>{arrastando && <div className="w-60 rotate-1 opacity-95"><CartaoProducao item={arrastando} colunas={colunas} /></div>}</DragOverlay>
      </DndContext>
    </div>
  );
}

function Alternar({ ativo, onClick, children, cor }: { ativo: boolean; onClick: () => void; children: ReactNode; cor?: 'rose' }) {
  const ligado = cor === 'rose' ? 'border-alerta bg-superficie text-alerta' : 'border-sucesso bg-superficie-suave text-sucesso';
  return (
    <button type="button" onClick={onClick} aria-pressed={ativo} className={`obs-press obs-focus inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${ativo ? ligado : 'border-linha text-texto hover:text-texto'}`}>
      {children}
    </button>
  );
}

function Coluna({ info, quantidade, children }: { info: InfoEtapa; quantidade: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: info.chave });
  return (
    <section ref={setNodeRef} aria-label={info.rotulo} className={`flex min-h-[320px] w-64 shrink-0 flex-col rounded-2xl border p-2.5 transition-colors ${isOver ? 'border-linha-forte bg-superficie-suave' : 'border-linha bg-superficie-suave'}`}>
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="flex items-center gap-2 text-sm font-bold text-texto"><span className="h-2.5 w-2.5 rounded-full" style={{ background: info.cor }} aria-hidden="true" />{info.rotulo}</span>
        <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-xs font-semibold text-texto">{quantidade}</span>
      </div>
      <p className="mb-2 px-1 text-xs text-texto-suave">{info.dica}</p>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Arrastavel({ id, children }: { id: string; children: ReactNode }) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id });
  return <div ref={setNodeRef} {...listeners} className={isDragging ? 'opacity-30' : ''}>{children}</div>;
}

export function CartaoProducao({ item, mostrarMover, colunas }: { item: ItemConteudo; mostrarMover?: boolean; colunas: InfoEtapa[] }) {
  const { hoje, abrirEditor, nomeResponsavel, perfilDoItem, perfilAtual, moverEtapa } = useConteudo();
  const atrasado = estaAtrasado(item, hoje);
  const perfil = perfilDoItem(item);
  const resposta = item.aprovacao_status === 'ajustes' || item.aprovacao_status === 'reprovado' ? APROVACAO[item.aprovacao_status] : null;
  return (
    <div className={`obs-card rounded-xl border p-2.5 ${atrasado ? 'border-alerta/50' : 'border-linha'}`}>
      <button type="button" onClick={() => abrirEditor(item)} className="obs-focus flex w-full gap-2.5 rounded-lg text-left">
        <Miniatura item={item} className="h-14 w-14 rounded-lg" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-semibold leading-snug text-texto">{item.titulo}</span>
          {!perfilAtual && perfil && <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-texto-suave"><PontoPerfil perfil={perfil} className="h-2 w-2" />{perfil.nome}</span>}
        </span>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <SeloFormato formato={item.formato} />
        {item.data_publicacao ? (
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${atrasado ? 'bg-superficie text-alerta border-alerta/40 border' : 'bg-superficie-suave text-texto'}`}>
            {atrasado ? <AlertTriangle className="h-3 w-3" /> : <CalendarDays className="h-3 w-3" />}
            {atrasado ? 'Atrasado · ' : ''}{dataCurta(item.data_publicacao)}{item.hora ? ` ${horaCurta(item.hora)}` : ''}
          </span>
        ) : <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-xs text-texto-suave">Sem data</span>}
        <span className="ml-auto"><AvatarResponsavel nome={nomeResponsavel(item.responsavel_id)} /></span>
      </div>
      {resposta && (
        <p className={`mt-2 flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${item.aprovacao_status === 'reprovado' ? 'bg-superficie text-alerta border-alerta/40 border' : 'bg-superficie text-aviso border border-aviso/40'}`}>
          <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" /> {resposta.rotulo}
        </p>
      )}
      {mostrarMover && (
        <label className="mt-2 block">
          <span className="sr-only">Mover para</span>
          <select value="" onChange={(e) => e.target.value && void moverEtapa(item, e.target.value as EtapaConteudo)} className="min-h-10 w-full rounded-lg border border-linha bg-superficie px-2 text-xs text-texto">
            <option value="">Mover para...</option>
            {[...colunas, ...(colunas.some((c) => c.chave === 'arquivado') ? [] : [ETAPA_ARQUIVADO])].filter((c) => c.chave !== item.etapa).map((c) => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
