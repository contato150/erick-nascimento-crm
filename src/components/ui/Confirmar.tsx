'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';

// Janela de confirmação no estilo do CRM (no lugar da janelinha cinza do navegador).
// Uso:
//   const confirmar = useConfirmar();
//   if (!(await confirmar({ titulo: 'Excluir orçamento?', texto: 'Ele vai para a Lixeira.', botao: 'Excluir' }))) return;

export interface PedidoConfirmacao {
  titulo: string;
  texto?: string;
  /** Texto do botão de confirmar. Padrão: "Confirmar". */
  botao?: string;
  /** Botão vermelho (padrão true: quase sempre é para apagar algo). */
  perigo?: boolean;
}

type Confirmar = (pedido: PedidoConfirmacao) => Promise<boolean>;

const ContextoConfirmar = createContext<Confirmar | null>(null);

export function ProvedorConfirmar({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null);
  const resolver = useRef<((resposta: boolean) => void) | null>(null);
  const botaoConfirmar = useRef<HTMLButtonElement>(null);

  const confirmar = useCallback<Confirmar>((novo) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setPedido(novo);
  }), []);

  const responder = useCallback((resposta: boolean) => {
    resolver.current?.(resposta);
    resolver.current = null;
    setPedido(null);
  }, []);

  useEffect(() => {
    if (!pedido) return;
    botaoConfirmar.current?.focus();
    const tecla = (evento: KeyboardEvent) => { if (evento.key === 'Escape') responder(false); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [pedido, responder]);

  const perigo = pedido?.perigo !== false;
  return (
    <ContextoConfirmar.Provider value={confirmar}>
      {children}
      {pedido && typeof document !== 'undefined' && createPortal(
        <div className="obsidian fixed inset-0 z-[95] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" role="presentation" onClick={() => responder(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirmar-titulo" aria-describedby={pedido.texto ? 'confirmar-texto' : undefined}
            onClick={(evento) => evento.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border border-linha bg-superficie p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-cartao sm:rounded-3xl">
            <div className="flex items-start gap-3">
              {perigo && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-alerta/40 text-alerta"><AlertTriangle className="h-5 w-5" /></span>}
              <div className="min-w-0">
                <h2 id="confirmar-titulo" className="text-base font-bold text-texto">{pedido.titulo}</h2>
                {pedido.texto && <p id="confirmar-texto" className="mt-1 text-sm leading-relaxed text-texto-suave">{pedido.texto}</p>}
              </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" onClick={() => responder(false)} className="min-h-12 flex-1 rounded-xl border border-linha text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
              <button ref={botaoConfirmar} type="button" onClick={() => responder(true)}
                className={`min-h-12 flex-1 rounded-xl text-sm font-bold ${perigo ? 'bg-alerta text-sobre-status hover:bg-alerta/90' : 'bg-primaria text-texto-sobre-primaria hover:bg-primaria/90'}`}>
                {pedido.botao || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </ContextoConfirmar.Provider>
  );
}

/** Pergunta antes de fazer algo. Sem o provedor (ex.: páginas públicas), usa a janela do navegador. */
export function useConfirmar(): Confirmar {
  const contexto = useContext(ContextoConfirmar);
  return contexto ?? (async (pedido) => window.confirm([pedido.titulo, pedido.texto].filter(Boolean).join('\n\n')));
}
