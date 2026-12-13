'use client';

import { motion } from 'framer-motion';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { MOLA } from '@/components/ui/movimento';

// Abas com a pílula da aba ativa deslizando de uma para outra.

/** Em tela estreita, rola a fileira de abas para mostrar a aba ativa (sem mexer na rolagem da página). */
export function useMostrarAbaAtiva(ativa: string) {
  const fileira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const caixa = fileira.current;
    const aba = caixa?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!caixa || !aba || caixa.scrollWidth <= caixa.clientWidth) return;
    const desvio = aba.getBoundingClientRect().left - caixa.getBoundingClientRect().left;
    caixa.scrollTo({ left: caixa.scrollLeft + desvio - (caixa.clientWidth - aba.offsetWidth) / 2, behavior: 'smooth' });
  }, [ativa]);
  return fileira;
}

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
  const fileira = useMostrarAbaAtiva(ativa);
  return (
    <div ref={fileira} role="tablist" aria-label={rotuloGrupo} className={`scrollbar-subtle flex gap-1 overflow-x-auto rounded-[var(--obs-radius-md)] border border-linha bg-superficie-suave p-1 ${className}`}>
      {abas.map((aba) => {
        const selecionada = aba.id === ativa;
        return (
          <button
            key={aba.id}
            type="button"
            role="tab"
            aria-selected={selecionada}
            onClick={() => onTrocar(aba.id)}
            className={`obs-focus relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--obs-radius-sm)] px-4 text-sm font-semibold transition-colors ${selecionada ? 'text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}
          >
            {selecionada && (
              <motion.span layoutId={`aba-${grupo}`} transition={MOLA} className="absolute inset-0 rounded-[var(--obs-radius-sm)] bg-primaria" aria-hidden="true" />
            )}
            <span className="relative inline-flex items-center gap-2">
              {aba.icone}
              {aba.rotulo}
              {aba.contador !== undefined && aba.contador > 0 && (
                <span className={`rounded-full px-1.5 text-xs font-bold tabular-nums ${selecionada ? 'bg-texto-sobre-primaria text-primaria' : 'bg-superficie text-texto'}`}>{aba.contador}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
