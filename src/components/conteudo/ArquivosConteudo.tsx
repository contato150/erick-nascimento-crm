'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2, Play, Trash2, Upload, X } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { useConteudo } from '@/components/conteudo/contexto';
import { MidiaArquivo } from '@/components/conteudo/comum';
import {
  LIMITE_ARQUIVO_MB, ModuloConteudoInativo, ehVideo, enviarArquivo, excluirArquivo, reordenarArquivos, type ArquivoConteudo,
} from '@/lib/conteudo';

const ACEITOS = 'image/*,video/mp4,video/quicktime,video/webm';

function mover<T>(lista: T[], de: number, para: number) {
  if (para < 0 || para >= lista.length) return lista;
  const copia = [...lista];
  const [item] = copia.splice(de, 1);
  copia.splice(para, 0, item);
  return copia;
}

function arquivosValidos(lista: FileList | null, avisar: (m: string) => void) {
  const arquivos = Array.from(lista || []);
  const grandes = arquivos.filter((a) => a.size > LIMITE_ARQUIVO_MB * 1024 * 1024);
  if (grandes.length) avisar(`${grandes.length === 1 ? `"${grandes[0].name}" passa` : `${grandes.length} arquivos passam`} de ${LIMITE_ARQUIVO_MB} MB e ficaram de fora.`);
  return arquivos.filter((a) => a.size <= LIMITE_ARQUIVO_MB * 1024 * 1024 && (a.type.startsWith('image/') || a.type.startsWith('video/')));
}

/** Botão grande de escolher arquivos. */
function BotaoEnviar({ enviando, onEscolher, rotulo }: { enviando: string; onEscolher: (lista: FileList | null) => void; rotulo: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={entrada} type="file" accept={ACEITOS} multiple className="sr-only" tabIndex={-1} onChange={(e) => { onEscolher(e.target.files); e.target.value = ''; }} />
      <button
        type="button"
        onClick={() => entrada.current?.click()}
        disabled={Boolean(enviando)}
        className="obs-press obs-focus flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-emerald-400/40 bg-emerald-500/[0.06] px-3 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/[0.12] disabled:opacity-60"
      >
        {enviando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Upload className="h-5 w-5" aria-hidden="true" />}
        <span>{enviando || rotulo}</span>
        <span className="text-[11px] font-normal text-zinc-400">Fotos e vídeos até {LIMITE_ARQUIVO_MB} MB cada</span>
      </button>
    </>
  );
}

function ControlesOrdem({ indice, total, onMover, onRemover, nome }: { indice: number; total: number; onMover: (para: number) => void; onRemover: () => void; nome: string }) {
  return (
    <div className="mt-1 flex items-center justify-between gap-1">
      <button type="button" onClick={() => onMover(indice - 1)} disabled={indice === 0} aria-label={`Mover ${nome} para antes`} className="obs-focus flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30"><ArrowLeft className="h-4 w-4" /></button>
      <button type="button" onClick={onRemover} aria-label={`Remover ${nome}`} className="obs-focus flex h-9 w-9 items-center justify-center rounded-lg text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button>
      <button type="button" onClick={() => onMover(indice + 1)} disabled={indice === total - 1} aria-label={`Mover ${nome} para depois`} className="obs-focus flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30"><ArrowRight className="h-4 w-4" /></button>
    </div>
  );
}

/** Arquivos de um post que já existe: envia, reordena e remove na hora. */
export function ArquivosDoPost({ itemId }: { itemId: string }) {
  const { arquivosDoItem, trocarArquivosLocal, notificar } = useConteudo();
  const lista = arquivosDoItem(itemId);
  const [enviando, setEnviando] = useState('');
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);

  async function enviar(arquivos: FileList | null) {
    const validos = arquivosValidos(arquivos, (m) => notificar(m, true));
    if (!validos.length) return;
    let atual = [...lista];
    for (let i = 0; i < validos.length; i += 1) {
      setEnviando(`Enviando ${i + 1} de ${validos.length}...`);
      try {
        const novo = await enviarArquivo(itemId, validos[i], atual.length);
        atual = [...atual, novo];
        trocarArquivosLocal(itemId, atual);
      } catch (erro) {
        notificar(erro instanceof ModuloConteudoInativo ? 'Falta ativar o Storage do módulo: rode o SQL do Conteúdo no Supabase.' : erro instanceof Error ? erro.message : 'Falha ao enviar.', true);
        break;
      }
    }
    setEnviando('');
  }

  async function reordenar(de: number, para: number) {
    const nova = mover(lista, de, para);
    if (nova === lista) return;
    trocarArquivosLocal(itemId, nova.map((a, i) => ({ ...a, ordem: i })));
    try { await reordenarArquivos(nova); } catch { notificar('Não foi possível salvar a nova ordem.', true); }
  }

  async function remover(arquivo: ArquivoConteudo) {
    setConfirmar(null);
    trocarArquivosLocal(itemId, lista.filter((a) => a.id !== arquivo.id));
    try { await excluirArquivo(arquivo); } catch (erro) {
      trocarArquivosLocal(itemId, lista);
      notificar(erro instanceof Error ? erro.message : 'Não foi possível remover.', true);
    }
  }

  return (
    <div className="space-y-3">
      {lista.length > 0 && (
        <ol className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {lista.map((arquivo, indice) => (
            <li key={arquivo.id} className="min-w-0">
              <button type="button" onClick={() => setAberto(indice)} className="obs-focus relative block aspect-[4/5] w-full overflow-hidden rounded-lg border border-white/[0.08]" aria-label={`Ver ${arquivo.nome || `slide ${indice + 1}`}`}>
                <MidiaArquivo arquivo={arquivo} className="h-full w-full" />
                <span className="absolute left-1 top-1 rounded-full bg-black/70 px-1.5 text-[10px] font-bold text-white">{indice + 1}</span>
                {ehVideo(arquivo) && <span className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"><Play className="h-3 w-3" aria-hidden="true" /></span>}
              </button>
              {confirmar === arquivo.id ? (
                <div className="mt-1 flex gap-1">
                  <button type="button" onClick={() => void remover(arquivo)} className="min-h-9 flex-1 rounded-lg bg-rose-500 text-[11px] font-bold text-white">Remover</button>
                  <button type="button" onClick={() => setConfirmar(null)} aria-label="Cancelar" className="flex min-h-9 w-9 items-center justify-center rounded-lg border border-white/[0.12] text-zinc-300"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <ControlesOrdem indice={indice} total={lista.length} nome={`slide ${indice + 1}`} onMover={(para) => void reordenar(indice, para)} onRemover={() => setConfirmar(arquivo.id)} />
              )}
            </li>
          ))}
        </ol>
      )}
      <BotaoEnviar enviando={enviando} onEscolher={(l) => void enviar(l)} rotulo={lista.length ? 'Adicionar mais arquivos' : 'Enviar fotos ou vídeos'} />
      {lista.length > 1 && <p className="text-[11px] text-zinc-500">A ordem aqui é a ordem dos slides do carrossel. Use as setas para trocar.</p>}
      {aberto !== null && lista[aberto] && <Visualizador arquivos={lista} indice={aberto} onTrocar={setAberto} onFechar={() => setAberto(null)} />}
    </div>
  );
}

/** Arquivos escolhidos antes de o post existir: sobem depois de salvar. */
export function FilaArquivos({ fila, onFila }: { fila: File[]; onFila: (lista: File[]) => void }) {
  const { notificar } = useConteudo();
  const previas = useMemo(() => fila.map((arquivo) => ({ arquivo, url: URL.createObjectURL(arquivo) })), [fila]);
  useEffect(() => () => previas.forEach((p) => URL.revokeObjectURL(p.url)), [previas]);
  return (
    <div className="space-y-3">
      {previas.length > 0 && (
        <ol className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {previas.map(({ arquivo, url }, indice) => (
            <li key={`${arquivo.name}-${indice}`} className="min-w-0">
              <span className="relative block aspect-[4/5] overflow-hidden rounded-lg border border-white/[0.08]">
                {arquivo.type.startsWith('video/')
                  ? <video src={url} muted playsInline preload="metadata" className="h-full w-full bg-black object-cover" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={url} alt={arquivo.name} className="h-full w-full object-cover" />}
                <span className="absolute left-1 top-1 rounded-full bg-black/70 px-1.5 text-[10px] font-bold text-white">{indice + 1}</span>
              </span>
              <ControlesOrdem indice={indice} total={fila.length} nome={arquivo.name} onMover={(para) => onFila(mover(fila, indice, para))} onRemover={() => onFila(fila.filter((_, i) => i !== indice))} />
            </li>
          ))}
        </ol>
      )}
      <BotaoEnviar enviando="" onEscolher={(l) => onFila([...fila, ...arquivosValidos(l, (m) => notificar(m, true))])} rotulo={fila.length ? 'Adicionar mais arquivos' : 'Escolher fotos ou vídeos'} />
      {fila.length > 0 && <p className="text-[11px] text-zinc-500">Os arquivos sobem quando você salvar o conteúdo.</p>}
    </div>
  );
}

/** Tela cheia para ver os slides, com setas e Esc para fechar. */
export function Visualizador({ arquivos, indice, onTrocar, onFechar }: { arquivos: ArquivoConteudo[]; indice: number; onTrocar: (i: number) => void; onFechar: () => void }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onFechar(); }
      if (e.key === 'ArrowLeft' && indice > 0) onTrocar(indice - 1);
      if (e.key === 'ArrowRight' && indice < arquivos.length - 1) onTrocar(indice + 1);
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [indice, arquivos.length, onTrocar, onFechar]);
  const atual = arquivos[indice];
  return (
    <JanelaNoTopo>
      <div role="dialog" aria-modal="true" aria-label="Ver arquivo" className="obsidian fixed inset-0 z-[90] flex flex-col bg-black/95" onClick={onFechar}>
        <div className="flex items-center justify-between p-3 text-sm text-zinc-300" onClick={(e) => e.stopPropagation()}>
          <span className="font-semibold">{indice + 1} de {arquivos.length}</span>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="obs-focus flex h-11 w-11 items-center justify-center rounded-xl hover:bg-white/10"><X className="h-5 w-5" /></button>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6" onClick={(e) => e.stopPropagation()}>
          {atual && <MidiaArquivo key={atual.id} arquivo={atual} controles className="max-h-full max-w-full rounded-lg !object-contain" />}
          {indice > 0 && <button type="button" onClick={() => onTrocar(indice - 1)} aria-label="Anterior" className="obs-focus absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white"><ArrowLeft className="h-5 w-5" /></button>}
          {indice < arquivos.length - 1 && <button type="button" onClick={() => onTrocar(indice + 1)} aria-label="Próximo" className="obs-focus absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white"><ArrowRight className="h-5 w-5" /></button>}
        </div>
      </div>
    </JanelaNoTopo>
  );
}
