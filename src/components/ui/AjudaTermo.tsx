'use client';

import { useRef, useState, useEffect } from 'react';
import { CircleHelp } from 'lucide-react';

/** Botão "?" que explica um termo em uma frase. Fecha ao clicar fora ou com Esc. */
export default function AjudaTermo({ termo, texto }: { termo: string; texto: string }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);
  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-label={`O que é ${termo}?`} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/[0.08] hover:text-zinc-100">
        <CircleHelp className="h-4 w-4" />
      </button>
      {aberto && (
        <span role="tooltip" className="absolute left-0 top-full z-30 mt-1 w-64 rounded-xl border border-white/[0.12] bg-elevated p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-zinc-200 shadow-2xl shadow-black/60">
          <b className="block text-zinc-50">{termo}</b>{texto}
        </span>
      )}
    </span>
  );
}
