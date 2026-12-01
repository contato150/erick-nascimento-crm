// Esqueleto de carregamento (no lugar de spinner em telas inteiras).

export function Esqueleto({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`obs-shimmer block rounded-[var(--obs-radius-sm)] ${className}`} />;
}

/** Cartão inteiro carregando, com título e linhas. */
export function EsqueletoCartao({ linhas = 3, className = '' }: { linhas?: number; className?: string }) {
  return (
    <div role="status" aria-label="Carregando" className={`rounded-[var(--obs-radius-lg)] border border-white/[0.08] obs-card p-4 sm:p-6 ${className}`}>
      <div className="flex items-center gap-3">
        <Esqueleto className="h-10 w-10 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Esqueleto className="h-4 w-1/3" />
          <Esqueleto className="h-3 w-1/2" />
        </div>
      </div>
      <div className="mt-5 space-y-2.5">
        {Array.from({ length: linhas }, (_, indice) => (
          <Esqueleto key={indice} className={`h-3 ${indice === linhas - 1 ? 'w-2/3' : 'w-full'}`} />
        ))}
      </div>
    </div>
  );
}
