'use client';

import { useEffect, type ReactNode } from 'react';
import { Clapperboard, ImageIcon, Images, Play, Smartphone, UserRound, Video, Zap } from 'lucide-react';
import { useConteudo } from '@/components/conteudo/contexto';
import { iniciais } from '@/lib/producao';
import {
  FORMATOS, ehVideo, infoEtapa, type ArquivoConteudo, type EtapaConteudo, type FormatoConteudo, type ItemConteudo, type PerfilConteudo,
} from '@/lib/conteudo';

const ICONES_FORMATO: Record<FormatoConteudo, typeof Clapperboard> = {
  reels: Clapperboard,
  carrossel: Images,
  foto: ImageIcon,
  story: Smartphone,
  video: Video,
  shorts: Zap,
};

export function IconeFormato({ formato, className = 'h-3.5 w-3.5' }: { formato: FormatoConteudo; className?: string }) {
  const Icone = ICONES_FORMATO[formato] || ImageIcon;
  return <Icone className={className} aria-hidden="true" />;
}

export function rotuloFormato(formato: FormatoConteudo) {
  return FORMATOS.find((f) => f.chave === formato)?.rotulo || formato;
}

/** Selo com a cor forte da etapa. */
export function SeloEtapa({ etapa, pequeno }: { etapa: EtapaConteudo; pequeno?: boolean }) {
  const info = infoEtapa(etapa);
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-bold ${pequeno ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}
      style={{ color: info.cor, borderColor: `${info.cor}66`, background: `${info.cor}1f` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: info.cor }} aria-hidden="true" />
      {info.rotulo}
    </span>
  );
}

export function SeloFormato({ formato }: { formato: FormatoConteudo }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
      <IconeFormato formato={formato} className="h-3 w-3" /> {rotuloFormato(formato)}
    </span>
  );
}

export function PontoPerfil({ perfil, className = '' }: { perfil?: PerfilConteudo; className?: string }) {
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${className}`} style={{ background: perfil?.cor || '#71717A' }} aria-hidden="true" />;
}

export function AvatarResponsavel({ nome }: { nome: string }) {
  return (
    <span title={nome || 'Sem responsável'} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[10px] font-bold text-zinc-200">
      {nome ? iniciais(nome) : <UserRound className="h-3 w-3" aria-hidden="true" />}
      <span className="sr-only">{nome ? `Responsável: ${nome}` : 'Sem responsável'}</span>
    </span>
  );
}

/** Pede a URL assinada de um arquivo e devolve quando chegar. */
export function useUrlArquivo(caminho?: string | null) {
  const { urls, pedirUrls } = useConteudo();
  useEffect(() => { if (caminho) pedirUrls([caminho]); }, [caminho, pedirUrls]);
  return caminho ? urls[caminho] : undefined;
}

/** Mostra uma imagem ou o primeiro quadro de um vídeo guardado no Storage. */
export function MidiaArquivo({ arquivo, className = '', controles }: { arquivo: ArquivoConteudo; className?: string; controles?: boolean }) {
  const url = useUrlArquivo(arquivo.storage_path);
  if (!url) return <span className={`obs-shimmer block ${className}`} aria-hidden="true" />;
  if (ehVideo(arquivo)) {
    return controles
      ? <video src={url} controls playsInline preload="metadata" className={`bg-black object-contain ${className}`} />
      : <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className={`pointer-events-none bg-black object-cover ${className}`} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={arquivo.nome || 'Arquivo do post'} loading="lazy" className={`object-cover ${className}`} />;
}

/** Miniatura do post: o primeiro arquivo ou um quadro colorido com o formato. */
export function Miniatura({ item, className = 'h-14 w-14 rounded-lg', mostrarQuantidade = true }: { item: ItemConteudo; className?: string; mostrarQuantidade?: boolean }) {
  const { arquivosDoItem, perfilDoItem } = useConteudo();
  const lista = arquivosDoItem(item.id);
  const primeiro = lista[0];
  const cor = perfilDoItem(item)?.cor || '#71717A';
  return (
    <span className={`relative block shrink-0 overflow-hidden border border-white/[0.08] ${className}`} style={primeiro ? undefined : { background: `linear-gradient(135deg, ${cor}33, ${cor}0d)` }}>
      {primeiro ? (
        <MidiaArquivo arquivo={primeiro} className="h-full w-full" />
      ) : (
        <span className="flex h-full w-full items-center justify-center" style={{ color: cor }}>
          <IconeFormato formato={item.formato} className="h-5 w-5 opacity-80" />
        </span>
      )}
      {primeiro && ehVideo(primeiro) && (
        <span className="absolute left-1 top-1 rounded-full bg-black/60 p-0.5 text-white"><Play className="h-2.5 w-2.5" aria-hidden="true" /></span>
      )}
      {mostrarQuantidade && lista.length > 1 && (
        <span className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-[9px] font-bold text-white">{lista.length}</span>
      )}
    </span>
  );
}

/** Botão-pílula para filtros (fica colorido quando ativo). */
export function Pilula({ ativa, onClick, children, cor }: { ativa: boolean; onClick: () => void; children: ReactNode; cor?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativa}
      className={`obs-press obs-focus inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors ${ativa ? 'text-zinc-950' : 'border-white/[0.12] text-zinc-300 hover:border-white/[0.24] hover:text-white'}`}
      style={ativa ? { background: cor || '#10B981', borderColor: cor || '#10B981' } : undefined}
    >
      {children}
    </button>
  );
}

export function BarraProgresso({ valor, total, cor = '#10B981', rotulo }: { valor: number; total: number; cor?: string; rotulo: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((valor / total) * 100)) : 0;
  return (
    <div role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <div className="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%`, background: cor }} />
    </div>
  );
}

/** Título de seção pequeno, em caixa alta. */
export function TituloSecao({ icone, children, acao }: { icone?: ReactNode; children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400">{icone}{children}</h3>
      {acao}
    </div>
  );
}
