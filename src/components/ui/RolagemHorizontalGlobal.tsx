'use client';

import { useEffect } from 'react';

// Roda do mouse move tabelas e listas largas para os lados, sem precisar arrastar a barra.
// Vale para qualquer área com rolagem horizontal. Nas pontas, a página volta a rolar normalmente.
// Gestos de trackpad (pequenos ou já horizontais) continuam do jeito nativo.
function podeRolarNaHorizontal(el: HTMLElement, sentido: number) {
  const estilo = window.getComputedStyle(el);
  if (estilo.overflowX !== 'auto' && estilo.overflowX !== 'scroll') return false;
  if (el.scrollWidth <= el.clientWidth + 1) return false;
  const rolaNaVertical = (estilo.overflowY === 'auto' || estilo.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
  if (rolaNaVertical) return false;
  return sentido > 0 ? el.scrollLeft < el.scrollWidth - el.clientWidth - 1 : el.scrollLeft > 0;
}

export default function RolagemHorizontalGlobal() {
  useEffect(() => {
    const aoRolar = (evento: WheelEvent) => {
      if (evento.ctrlKey || evento.shiftKey || evento.defaultPrevented) return;
      if (Math.abs(evento.deltaX) > 0 || evento.deltaY === 0) return;
      const rodaDeMouse = evento.deltaMode !== 0 || (Number.isInteger(evento.deltaY) && Math.abs(evento.deltaY) >= 40);
      if (!rodaDeMouse) return;
      const passo = evento.deltaMode === 1 ? evento.deltaY * 32 : evento.deltaY;
      let atual = evento.target instanceof HTMLElement ? evento.target : null;
      while (atual && atual !== document.body) {
        if (podeRolarNaHorizontal(atual, passo)) {
          atual.scrollLeft += passo;
          evento.preventDefault();
          return;
        }
        atual = atual.parentElement;
      }
    };
    window.addEventListener('wheel', aoRolar, { passive: false });
    return () => window.removeEventListener('wheel', aoRolar);
  }, []);
  return null;
}
