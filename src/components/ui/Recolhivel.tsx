'use client';

import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/** Bloco que começa fechado, com um botão claro para ver mais. */
export default function Recolhivel({ id, titulo, dica, aberto, onAlternar, children }: {
  id?: string;
  titulo: string;
  dica: string;
  aberto: boolean;
  onAlternar: () => void;
  children: ReactNode;
}) {
  return (
    <div id={id} className="scroll-mt-24">
      {aberto ? (
        <div className="space-y-2">
          {children}
          <button type="button" onClick={onAlternar} className="mx-auto flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-zinc-400 transition hover:bg-white/[0.05] hover:text-zinc-100">
            <ChevronUp className="h-4 w-4" /> Recolher {titulo.toLowerCase()}
          </button>
        </div>
      ) : (
        <button type="button" onClick={onAlternar} aria-expanded={false} className="obs-card flex w-full items-center justify-between gap-3 rounded-2xl border border-white/[0.08] p-4 text-left transition hover:border-white/20 sm:p-5">
          <span>
            <span className="block text-base font-bold text-zinc-50">{titulo}</span>
            <span className="mt-0.5 block text-xs text-zinc-400">{dica}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/40 px-3 py-1.5 text-xs font-semibold text-emerald-200">Ver mais <ChevronDown className="h-4 w-4" /></span>
        </button>
      )}
    </div>
  );
}
