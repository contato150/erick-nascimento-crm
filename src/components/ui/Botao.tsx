'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

// Botão padrão do CRM. Variantes: primario (esmeralda), secundario (contorno),
// fantasma (sem borda), dourado (destaque premium), perigo (coral).
// Quando `desabilitadoPorque` vem preenchido, o botão fica desabilitado e o
// motivo aparece logo abaixo (regra do CRM: botão travado diz o que falta).

export type VarianteBotao = 'primario' | 'secundario' | 'fantasma' | 'dourado' | 'perigo';
export type TamanhoBotao = 'pequeno' | 'medio' | 'grande';

const VARIANTES: Record<VarianteBotao, string> = {
  primario: 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-[var(--obs-emerald-glow)]',
  secundario: 'border border-white/[0.12] bg-white/[0.02] text-zinc-100 hover:border-white/[0.2] hover:bg-white/[0.06]',
  fantasma: 'text-zinc-300 hover:bg-white/[0.06] hover:text-white',
  dourado: 'border border-[var(--obs-gold-border)] bg-[var(--obs-gold-bg)] text-gold-text hover:bg-[#D4AF37]/20',
  perigo: 'bg-rose-500 text-white hover:bg-rose-400',
};

const TAMANHOS: Record<TamanhoBotao, string> = {
  pequeno: 'min-h-11 px-3 text-xs gap-1.5 rounded-[var(--obs-radius-sm)]',
  medio: 'min-h-11 px-4 text-sm gap-2 rounded-[var(--obs-radius-md)]',
  grande: 'min-h-12 px-5 text-base gap-2 rounded-[var(--obs-radius-md)]',
};

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao;
  tamanho?: TamanhoBotao;
  carregando?: boolean;
  icone?: ReactNode;
  larguraTotal?: boolean;
  /** Motivo do bloqueio, mostrado abaixo do botão. */
  desabilitadoPorque?: string;
}

export const Botao = forwardRef<HTMLButtonElement, BotaoProps>(function Botao(
  { variante = 'primario', tamanho = 'medio', carregando, icone, larguraTotal, desabilitadoPorque, className = '', children, disabled, type = 'button', ...resto },
  ref,
) {
  const travado = Boolean(disabled || carregando || desabilitadoPorque);
  const botao = (
    <button
      ref={ref}
      type={type}
      disabled={travado}
      aria-busy={carregando || undefined}
      className={`obs-press obs-focus inline-flex select-none items-center justify-center font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTES[variante]} ${TAMANHOS[tamanho]} ${larguraTotal ? 'w-full' : ''} ${className}`}
      {...resto}
    >
      {carregando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icone}
      {children}
    </button>
  );
  if (!desabilitadoPorque) return botao;
  return (
    <span className={`inline-flex flex-col gap-1.5 ${larguraTotal ? 'w-full' : ''}`}>
      {botao}
      <span className="text-xs text-amber-200">{desabilitadoPorque}</span>
    </span>
  );
});
