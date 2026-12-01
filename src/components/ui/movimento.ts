import type { Transition, Variants } from 'framer-motion';

// Sistema de movimento do CRM. Use estas constantes em vez de números soltos.
//
// Regras:
// - micro (hover, toque) 120–160 ms; entrada 200–280 ms; janela/aba 280–360 ms; nada acima de 500 ms.
// - animar só transform e opacity; tamanho/posição com `layout` do framer-motion.
// - "reduzir movimento" do aparelho já é respeitado pelo ObsidianMotionProvider (vira fade).

export const DURACAO = {
  micro: 0.14,
  entrada: 0.24,
  saida: 0.16,
  janela: 0.32,
} as const;

export const CURVA = {
  saida: [0.22, 1, 0.36, 1] as const, // entradas: começa rápido, pousa suave
  rapida: [0.2, 0, 0, 1] as const,
  entradaSaida: [0.65, 0, 0.35, 1] as const,
};

export const MOLA: Transition = { type: 'spring', stiffness: 380, damping: 32 };
export const MOLA_SUAVE: Transition = { type: 'spring', stiffness: 260, damping: 30 };

/** Elemento que aparece: sobe 8px e surge. */
export const entrar: Variants = {
  oculto: { opacity: 0, y: 8 },
  visivel: { opacity: 1, y: 0, transition: { duration: DURACAO.entrada, ease: CURVA.saida } },
  saindo: { opacity: 0, y: 4, transition: { duration: DURACAO.saida, ease: CURVA.rapida } },
};

/** Lista em cascata: 50 ms entre itens. Anime no máximo 8 itens; o resto aparece junto. */
export const cascata: Variants = {
  oculto: {},
  visivel: { transition: { staggerChildren: 0.05, delayChildren: 0.02 } },
};

export const itemCascata = (indice: number): Variants => (indice < 8 ? entrar : {
  oculto: { opacity: 0 },
  visivel: { opacity: 1, transition: { duration: DURACAO.entrada } },
});

/** Fundo escuro das janelas. */
export const fundoJanela: Variants = {
  oculto: { opacity: 0 },
  visivel: { opacity: 1, transition: { duration: 0.2, ease: CURVA.saida } },
  saindo: { opacity: 0, transition: { duration: DURACAO.saida } },
};

/** Janela: no celular sobe de baixo; no computador cresce de 96%. */
export const janela = (celular: boolean): Variants => celular
  ? {
    oculto: { y: '100%' },
    visivel: { y: 0, transition: { duration: DURACAO.janela, ease: CURVA.saida } },
    saindo: { y: '100%', transition: { duration: 0.22, ease: CURVA.rapida } },
  }
  : {
    oculto: { opacity: 0, scale: 0.96, y: 8 },
    visivel: { opacity: 1, scale: 1, y: 0, transition: { duration: DURACAO.janela, ease: CURVA.saida } },
    saindo: { opacity: 0, scale: 0.98, transition: { duration: DURACAO.saida, ease: CURVA.rapida } },
  };

/** Toque em botão: encolhe um pouco. */
export const toque = { scale: 0.97 } as const;
