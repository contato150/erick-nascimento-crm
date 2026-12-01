'use client';

import { motion } from 'framer-motion';
import { useId, type ReactNode } from 'react';
import { MOLA } from '@/components/ui/movimento';

// Abas com a pílula da aba ativa deslizando de uma para outra.

export interface Aba<T extends string> {
  id: T;
  rotulo: string;
  icone?: ReactNode;
  contador?: number;
}

export function Abas<T extends string>({ abas, ativa, onTrocar, rotuloGrupo, className = '' }: {
  abas: Aba<T>[];
  ativa: T;
  onTrocar: (id: T) => void;
  rotuloGrupo: string;
  className?: string;
}) {
  const grupo = useId();
  return (
    <div role="tablist" aria-label={rotuloGrupo} className={`scrollbar-subtle flex gap-1 overflow-x-auto rounded-[var(--obs-radius-md)] border border-white/[0.08] bg-white/[0.02] p-1 ${className}`}>
      {abas.map((aba) => {
        const selecionada = aba.id === ativa;
        return (
          <button
            key={aba.id}
            type="button"
            role="tab"
            aria-selected={selecionada}
            onClick={() => onTrocar(aba.id)}
            className={`obs-focus relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--obs-radius-sm)] px-4 text-sm font-semibold transition-colors ${selecionada ? 'text-emerald-50' : 'text-zinc-400 hover:text-zinc-100'}`}
          >
            {selecionada && (
              <motion.span layoutId={`aba-${grupo}`} transition={MOLA} className="absolute inset-0 rounded-[var(--obs-radius-sm)] border border-emerald-500/30 bg-emerald-500/10" aria-hidden="true" />
            )}
            <span className="relative inline-flex items-center gap-2">
              {aba.icone}
              {aba.rotulo}
              {aba.contador !== undefined && aba.contador > 0 && (
                <span className="rounded-full bg-white/[0.08] px-1.5 text-[10px] font-bold tabular-nums text-zinc-200">{aba.contador}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
