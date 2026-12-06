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
          <button type="button" onClick={onAlternar} className="mx-auto flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-texto-suave transition hover:bg-superficie-suave hover:text-texto">
            <ChevronUp className="h-4 w-4" /> Recolher {titulo.toLowerCase()}
          </button>
        </div>
      ) : (
        <button type="button" onClick={onAlternar} aria-expanded={false} className="obs-card flex w-full items-center justify-between gap-3 rounded-2xl border border-linha p-4 text-left transition hover:border-linha-forte sm:p-5">
          <span>
            <span className="block text-base font-bold text-texto">{titulo}</span>
            <span className="mt-0.5 block text-xs text-texto-suave">{dica}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sucesso/40 px-3 py-1.5 text-xs font-semibold text-sucesso">Ver mais <ChevronDown className="h-4 w-4" /></span>
        </button>
      )}
    </div>
  );
}
