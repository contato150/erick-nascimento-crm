import type { ReactNode } from 'react';

// Tela/lista vazia que explica o que fazer, com uma ação clara.
export function EstadoVazio({ icone, titulo, descricao, acao, className = '' }: {
  icone?: ReactNode;
  titulo: string;
  descricao?: ReactNode;
  acao?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-[var(--obs-radius-lg)] border border-dashed border-white/[0.1] px-6 py-10 text-center ${className}`}>
      {icone && <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-zinc-400">{icone}</span>}
      <p className="text-sm font-semibold text-zinc-100">{titulo}</p>
      {descricao && <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">{descricao}</p>}
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
