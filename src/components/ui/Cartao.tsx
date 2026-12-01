import type { HTMLAttributes, ReactNode } from 'react';

// Cartão de vidro escuro (3 níveis de superfície: fundo, cartão, elevado).

export function Cartao({ elevado, interativo, className = '', children, ...resto }: HTMLAttributes<HTMLElement> & {
  elevado?: boolean;
  interativo?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`rounded-[var(--obs-radius-lg)] border border-white/[0.08] ${elevado ? 'obs-elevated' : 'obs-card'} shadow-[var(--obs-shadow-card)] ${interativo ? 'obs-press cursor-pointer hover:border-white/[0.16] hover:-translate-y-0.5' : ''} p-4 sm:p-6 ${className}`}
      {...resto}
    >
      {children}
    </section>
  );
}

/** Cabeçalho padrão de cartão: ícone, título, descrição e ação à direita. */
export function CabecalhoCartao({ icone, titulo, descricao, acao, tom = 'dourado' }: {
  icone?: ReactNode;
  titulo: ReactNode;
  descricao?: ReactNode;
  acao?: ReactNode;
  tom?: 'dourado' | 'esmeralda' | 'neutro';
}) {
  const cor = tom === 'esmeralda'
    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
    : tom === 'neutro' ? 'border-white/[0.1] bg-white/[0.04] text-zinc-300' : 'border-[#D4AF37]/25 bg-[#D4AF37]/10 text-gold-text';
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {icone && <span className={`shrink-0 rounded-xl border p-2.5 ${cor}`}>{icone}</span>}
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-zinc-50">{titulo}</h2>
          {descricao && <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">{descricao}</p>}
        </div>
      </div>
      {acao && <div className="shrink-0">{acao}</div>}
    </div>
  );
}
