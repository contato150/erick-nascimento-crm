'use client';

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { CircleAlert } from 'lucide-react';

// Campos de formulário padronizados: rótulo, asterisco vermelho de obrigatório,
// dica e mensagem de erro ligados ao campo (acessível para leitor de tela).

export const ESTILO_CAMPO = 'min-h-11 w-full rounded-[var(--obs-radius-sm)] border border-white/[0.12] bg-field px-3 text-base text-white outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-zinc-500 focus:border-emerald-400 focus:shadow-[var(--obs-ring)] sm:text-sm';
const ESTILO_ERRO = 'border-rose-400/70 focus:border-rose-400 focus:shadow-[var(--obs-ring-danger)]';

/** Legenda "* obrigatório" para colocar no topo do formulário. */
export function LegendaObrigatorio({ className = '' }: { className?: string }) {
  return <p className={`text-[11px] text-zinc-500 ${className}`}><span className="text-rose-400">*</span> obrigatório</p>;
}

interface Base {
  rotulo: string;
  obrigatorio?: boolean;
  dica?: ReactNode;
  erro?: string;
  className?: string;
}

function Moldura({ id, rotulo, obrigatorio, dica, erro, className = '', children }: Base & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-zinc-300">
        {rotulo} {obrigatorio && <span className="text-rose-400" aria-hidden="true">*</span>}
      </label>
      {children}
      {erro
        ? <p id={`${id}-erro`} role="alert" className="obs-shake mt-1.5 flex items-center gap-1.5 text-xs text-rose-300"><CircleAlert className="h-3.5 w-3.5 shrink-0" /> {erro}</p>
        : dica && <p id={`${id}-dica`} className="mt-1.5 text-[11px] text-zinc-500">{dica}</p>}
    </div>
  );
}

function ligacoes(id: string, dica: unknown, erro?: string) {
  return {
    'aria-invalid': erro ? true : undefined,
    'aria-describedby': erro ? `${id}-erro` : dica ? `${id}-dica` : undefined,
  } as const;
}

export function Campo({ rotulo, obrigatorio, dica, erro, className, ...input }: Base & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>) {
  const gerado = useId();
  const id = input.id || gerado;
  return (
    <Moldura id={id} rotulo={rotulo} obrigatorio={obrigatorio} dica={dica} erro={erro} className={className}>
      <input id={id} required={obrigatorio} {...ligacoes(id, dica, erro)} {...input} className={`${ESTILO_CAMPO} ${erro ? ESTILO_ERRO : ''}`} />
    </Moldura>
  );
}

export function AreaTexto({ rotulo, obrigatorio, dica, erro, className, ...area }: Base & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>) {
  const gerado = useId();
  const id = area.id || gerado;
  return (
    <Moldura id={id} rotulo={rotulo} obrigatorio={obrigatorio} dica={dica} erro={erro} className={className}>
      <textarea id={id} required={obrigatorio} rows={3} {...ligacoes(id, dica, erro)} {...area} className={`${ESTILO_CAMPO} py-2.5 ${erro ? ESTILO_ERRO : ''}`} />
    </Moldura>
  );
}

export function Selecao({ rotulo, obrigatorio, dica, erro, className, children, ...select }: Base & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'>) {
  const gerado = useId();
  const id = select.id || gerado;
  return (
    <Moldura id={id} rotulo={rotulo} obrigatorio={obrigatorio} dica={dica} erro={erro} className={className}>
      <select id={id} required={obrigatorio} {...ligacoes(id, dica, erro)} {...select} className={`${ESTILO_CAMPO} ${erro ? ESTILO_ERRO : ''}`}>{children}</select>
    </Moldura>
  );
}
