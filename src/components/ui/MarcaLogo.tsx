'use client';

import React from 'react';

export type VarianteLogo =
  | 'assinatura-clara'
  | 'assinatura-escura'
  | 'simbolo-claro'
  | 'simbolo-escuro';

interface MarcaLogoProps {
  variante: VarianteLogo;
  altura?: number;
  className?: string;
  alt?: string;
}

const ARQUIVOS: Record<VarianteLogo, string> = {
  'assinatura-clara': '/marca/assinatura-clara.png',
  'assinatura-escura': '/marca/assinatura-escura.png',
  'simbolo-claro': '/marca/simbolo-claro.png',
  'simbolo-escuro': '/marca/simbolo-escuro.png',
};

export function MarcaLogo({
  variante,
  altura = 28,
  className = '',
  alt = 'Erick Nascimento',
}: MarcaLogoProps) {
  return (
    <img
      src={ARQUIVOS[variante]}
      alt={alt}
      style={{ height: altura, width: 'auto' }}
      className={`select-none object-contain ${className}`.trim()}
      draggable={false}
    />
  );
}
