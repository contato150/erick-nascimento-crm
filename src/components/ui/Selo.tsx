import type { ReactNode } from 'react';

// Selo de status/prioridade: sempre cor forte + texto (e ícone quando ajudar).
// Significado: positivo = esmeralda, atencao = âmbar, perigo = coral,
// destaque = dourado, info = azul, neutro = zinco.

export type TomSelo = 'positivo' | 'atencao' | 'perigo' | 'destaque' | 'info' | 'neutro';

const TONS: Record<TomSelo, string> = {
  positivo: 'border-[var(--obs-emerald-border)] bg-[var(--obs-emerald-bg)] text-[var(--obs-emerald-text)]',
  atencao: 'border-[var(--obs-amber-border)] bg-[var(--obs-amber-bg)] text-[var(--obs-amber-text)]',
  perigo: 'border-[var(--obs-coral-border)] bg-[var(--obs-coral-bg)] text-[var(--obs-coral-text)]',
  destaque: 'border-[var(--obs-gold-border)] bg-[var(--obs-gold-bg)] text-gold-text',
  info: 'border-[var(--obs-sky-border)] bg-[var(--obs-sky-bg)] text-[var(--obs-sky-text)]',
  neutro: 'border-white/[0.1] bg-white/[0.05] text-zinc-300',
};

export function Selo({ tom = 'neutro', icone, pulsando, grande, children, className = '' }: {
  tom?: TomSelo;
  icone?: ReactNode;
  /** Bolinha que pulsa (ex.: algo novo chegou). */
  pulsando?: boolean;
  grande?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border font-bold ${grande ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-[10px]'} ${TONS[tom]} ${className}`}>
      {pulsando && <span className="obs-pulse-dot h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {icone}
      {children}
    </span>
  );
}
