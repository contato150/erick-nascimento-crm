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
  primario: 'bg-primaria text-texto-sobre-primaria hover:bg-primaria/90',
  secundario: 'border border-linha bg-superficie text-texto hover:border-linha-forte hover:bg-superficie-suave',
  fantasma: 'text-texto hover:bg-superficie-suave hover:text-texto',
  dourado: 'border border-[var(--obs-gold-border)] bg-[var(--obs-gold-bg)] text-texto-destaque hover:bg-destaque/40',
  perigo: 'bg-alerta text-sobre-status hover:bg-alerta/90',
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
      <span className="text-xs text-aviso">{desabilitadoPorque}</span>
    </span>
  );
});
