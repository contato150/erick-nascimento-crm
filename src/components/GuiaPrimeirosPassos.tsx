'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight, Circle, Rocket, X } from 'lucide-react';

// Guia de primeiros passos no Início: o que falta para o CRM trabalhar por você.
// Some sozinho quando tudo estiver feito, ou quando a pessoa fechar.

export interface PassoGuia<A extends string> {
  id: string;
  titulo: string;
  explica: string;
  feito: boolean;
  aba: A;
}

const CHAVE_OCULTO = 'crm_guia_primeiros_passos_oculto';

export default function GuiaPrimeirosPassos<A extends string>({ passos, onIr }: { passos: PassoGuia<A>[]; onIr: (aba: A) => void }) {
  const [oculto, setOculto] = useState(true);

  useEffect(() => {
    const t = window.setTimeout(() => {
      try { setOculto(window.localStorage.getItem(CHAVE_OCULTO) === '1'); } catch { setOculto(false); }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const feitos = passos.filter((p) => p.feito).length;
  if (oculto || feitos === passos.length) return null;
  const proximo = passos.find((p) => !p.feito);

  function fechar() {
    setOculto(true);
    try { window.localStorage.setItem(CHAVE_OCULTO, '1'); } catch { /* sem armazenamento: só some nesta visita */ }
  }

  return (
    <section className="rounded-2xl border border-primaria/40 bg-superficie p-4 sm:p-5" aria-labelledby="guia-titulo">
      <header className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-superficie-suave text-sucesso"><Rocket className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="guia-titulo" className="text-sm font-bold text-texto">Primeiros passos: {feitos} de {passos.length} feitos</h2>
          <p className="text-xs text-texto-suave">Complete estes passos e o CRM passa a trabalhar por você.</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-suave" role="progressbar" aria-valuemin={0} aria-valuemax={passos.length} aria-valuenow={feitos}>
            <div className="h-full rounded-full bg-sucesso transition-all" style={{ width: `${Math.round((feitos / passos.length) * 100)}%` }} />
          </div>
        </div>
        <button type="button" onClick={fechar} aria-label="Esconder o guia" title="Esconder o guia" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-texto-suave hover:bg-superficie-suave"><X className="h-4 w-4" /></button>
      </header>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {passos.map((passo) => (
          <li key={passo.id}>
            <button type="button" disabled={passo.feito} onClick={() => onIr(passo.aba)}
              className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${passo.feito ? 'border-linha bg-superficie-suave opacity-70' : passo.id === proximo?.id ? 'border-primaria/60 bg-superficie hover:bg-superficie-suave' : 'border-linha bg-superficie hover:bg-superficie-suave'}`}>
              {passo.feito ? <CheckCircle2 className="h-5 w-5 shrink-0 text-sucesso" /> : <Circle className="h-5 w-5 shrink-0 text-texto-suave" />}
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${passo.feito ? 'text-texto-suave line-through' : 'text-texto'}`}>{passo.titulo}</span>
                {!passo.feito && <span className="block text-xs text-texto-suave">{passo.explica}</span>}
              </span>
              {!passo.feito && <ChevronRight className="h-4 w-4 shrink-0 text-texto-suave" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
