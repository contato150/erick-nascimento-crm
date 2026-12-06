'use client';

import { useEffect, useState } from 'react';

// Tema do painel: claro (padrão) ou noturno. Fica salvo no aparelho.
export type Tema = 'claro' | 'noturno';
const CHAVE = 'crm:tema';

export function useTema() {
  const [tema, setTemaEstado] = useState<Tema>('claro');
  useEffect(() => {
    const t = setTimeout(() => {
      setTemaEstado(document.documentElement.getAttribute('data-theme') === 'noturno' ? 'noturno' : 'claro');
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const setTema = (novo: Tema) => {
    setTemaEstado(novo);
    document.documentElement.setAttribute('data-theme', novo);
    try { localStorage.setItem(CHAVE, novo); } catch { /* sem armazenamento: vale só nesta visita */ }
  };
  return { tema, setTema };
}
