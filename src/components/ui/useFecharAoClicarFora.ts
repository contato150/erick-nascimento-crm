'use client';

import { useEffect, useRef } from 'react';

/**
 * Fecha um menu/popover ao clicar (ou tocar) fora dele ou ao apertar Esc.
 * Coloque o `ref` no elemento que envolve o botão E o menu: clicar no botão
 * continua alternando normalmente e clicar em qualquer outro lugar fecha.
 */
export function useFecharAoClicarFora<T extends HTMLElement = HTMLDivElement>(aberto: boolean, fechar: () => void) {
  const ref = useRef<T | null>(null);
  const fecharRef = useRef(fechar);
  useEffect(() => { fecharRef.current = fechar; });

  useEffect(() => {
    if (!aberto) return;
    const aoPressionar = (evento: PointerEvent) => {
      const alvo = evento.target as Node | null;
      if (ref.current && alvo && !ref.current.contains(alvo)) fecharRef.current();
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') fecharRef.current();
    };
    document.addEventListener('pointerdown', aoPressionar, true);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('pointerdown', aoPressionar, true);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  return ref;
}
