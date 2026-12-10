'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { CURVA, DURACAO } from '@/components/ui/movimento';

// Avisos rápidos (toasts) no topo da tela. Uso:
//   const avisar = useAviso();
//   avisar({ tipo: 'sucesso', texto: 'Contrato salvo.', acao: { rotulo: 'Desfazer', onClick } });

type TipoAviso = 'sucesso' | 'erro' | 'info';
interface Aviso { id: number; tipo: TipoAviso; texto: string; acao?: { rotulo: string; onClick: () => void } }
type Avisar = (aviso: Omit<Aviso, 'id'> & { duracaoMs?: number }) => void;

const ContextoAviso = createContext<Avisar | null>(null);

const ESTILO: Record<TipoAviso, { classe: string; Icone: typeof Info }> = {
  sucesso: { classe: 'border-sucesso/60 bg-superficie text-sucesso', Icone: CheckCircle2 },
  erro: { classe: 'border-alerta/60 bg-superficie text-alerta', Icone: CircleAlert },
  info: { classe: 'border-linha-forte bg-superficie text-texto', Icone: Info },
};

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const proximo = useRef(1);

  const fechar = useCallback((id: number) => setAvisos((atual) => atual.filter((item) => item.id !== id)), []);
  const avisar = useCallback<Avisar>(({ duracaoMs = 4000, ...aviso }) => {
    const id = proximo.current++;
    setAvisos((atual) => [...atual.slice(-2), { ...aviso, id }]);
    window.setTimeout(() => fechar(id), duracaoMs);
  }, [fechar]);

  const valor = useMemo(() => avisar, [avisar]);
  return (
    <ContextoAviso.Provider value={valor}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[80] flex flex-col items-center gap-2 px-4">
        <AnimatePresence initial={false}>
          {avisos.map((aviso) => {
            const { classe, Icone } = ESTILO[aviso.tipo];
            return (
              <motion.div
                key={aviso.id}
                layout
                role={aviso.tipo === 'erro' ? 'alert' : 'status'}
                initial={{ opacity: 0, y: -16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: DURACAO.entrada, ease: CURVA.saida } }}
                exit={{ opacity: 0, y: -8, transition: { duration: DURACAO.saida } }}
                className={`pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-[var(--obs-radius-md)] border px-4 py-3 text-sm shadow-cartao ${classe}`}
              >
                <Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{aviso.texto}</span>
                {aviso.acao && (
                  <button type="button" onClick={() => { aviso.acao?.onClick(); fechar(aviso.id); }} className="obs-focus -my-1 shrink-0 rounded-lg px-2 py-1 text-xs font-bold underline-offset-2 hover:underline">
                    {aviso.acao.rotulo}
                  </button>
                )}
                <button type="button" onClick={() => fechar(aviso.id)} aria-label="Fechar aviso" className="obs-focus -m-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-70 hover:opacity-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ContextoAviso.Provider>
  );
}

export function useAviso(): Avisar {
  const avisar = useContext(ContextoAviso);
  return avisar || (() => undefined);
}
