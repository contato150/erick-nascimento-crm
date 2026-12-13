'use client';

/**
 * Primitivas de motion do tema Obsidian Studio.
 * Tudo anima apenas transform/opacity (GPU) e respeita a preferência
 * do sistema por menos movimento (useReducedMotion / MotionConfig).
 */

import {
  AnimatePresence,
  MotionConfig,
  motion,
  useDragControls,
  useReducedMotion,
  useSpring,
  useTransform,
  type HTMLMotionProps,
  type PanInfo,
  type Transition,
  type Variants,
} from 'framer-motion';
import { travarRolagem } from '@/components/ui/travarRolagem';
import {
  useEffect,
  useId,
  useSyncExternalStore,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export const SPRING_INDICADOR: Transition = { type: 'spring', stiffness: 380, damping: 32 };
export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

/* -------------------------------------------------------------------------- */
/* 1. MotionConfig global                                                      */
/* -------------------------------------------------------------------------- */

export function ObsidianMotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/* -------------------------------------------------------------------------- */
/* 2. AnimatedNumber / AnimatedCurrency                                        */
/* -------------------------------------------------------------------------- */

const formatadorMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatadorMoedaCompacta = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
});

type AnimatedNumberProps = {
  value: number;
  /** Converte o número animado em texto. Padrão: inteiro pt-BR. */
  format?: (valor: number) => string;
  className?: string;
  'aria-label'?: string;
};

export function AnimatedNumber({ value, format, className, ...rest }: AnimatedNumberProps) {
  const reduzirMovimento = useReducedMotion();
  const alvo = Number.isFinite(value) ? value : 0;
  // Mola calibrada para assentar em ~300ms, sem "quicar".
  const mola = useSpring(alvo, { stiffness: 210, damping: 30, mass: 0.6, restDelta: 0.005 });
  const formatar = format ?? ((valor: number) => Math.round(valor).toLocaleString('pt-BR'));
  const texto = useTransform(mola, (atual) => formatar(atual));

  useEffect(() => {
    if (reduzirMovimento) mola.jump(alvo);
    else mola.set(alvo);
  }, [alvo, mola, reduzirMovimento]);

  return (
    <motion.span
      className={`tabular-nums ${className ?? ''}`}
      aria-label={rest['aria-label'] ?? formatar(alvo)}
    >
      {texto}
    </motion.span>
  );
}

type AnimatedCurrencyProps = Omit<AnimatedNumberProps, 'format'> & {
  /** Sem centavos (útil em cards compactos). */
  compact?: boolean;
};

export function AnimatedCurrency({ compact, ...props }: AnimatedCurrencyProps) {
  const formatador = compact ? formatadorMoedaCompacta : formatadorMoeda;
  return <AnimatedNumber {...props} format={(valor) => formatador.format(valor)} />;
}

export function AnimatedPercent({ value, decimals = 0, ...props }: Omit<AnimatedNumberProps, 'format'> & { decimals?: number }) {
  return (
    <AnimatedNumber
      {...props}
      value={value}
      format={(valor) => `${valor.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}%`}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* 3. SlidingTabIndicator                                                      */
/* -------------------------------------------------------------------------- */

type SlidingTabIndicatorProps = {
  layoutId: string;
  className?: string;
  children?: ReactNode;
};

/** Pílula ativa que desliza fisicamente entre itens (renderize só no item ativo). */
export function SlidingTabIndicator({ layoutId, className, children }: SlidingTabIndicatorProps) {
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={SPRING_INDICADOR}
      className={`pointer-events-none absolute inset-0 ${className ?? ''}`}
    >
      {children}
    </motion.span>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. StaggerGrid / StaggerCard                                                */
/* -------------------------------------------------------------------------- */

const variantesGrade: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

const variantesCard: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT_EXPO } },
};

type MotionDivProps = ComponentPropsWithoutRef<typeof motion.div>;

export function StaggerGrid({ children, ...props }: MotionDivProps) {
  return (
    <motion.div variants={variantesGrade} initial="hidden" animate="show" {...props}>
      {children}
    </motion.div>
  );
}

export function StaggerCard({ children, className, ...props }: MotionDivProps) {
  return (
    <motion.div
      variants={variantesCard}
      whileHover={{ y: -2 }}
      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
      className={`transition-colors duration-150 hover:border-linha-forte ${className ?? ''}`}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. ObsidianModal (modal no desktop, bottom sheet arrastável no mobile)      */
/* -------------------------------------------------------------------------- */

const assinarNada = () => () => {};

const CONSULTA_MOBILE = '(max-width: 639px)';

function assinarMobile(avisar: () => void) {
  const consulta = window.matchMedia(CONSULTA_MOBILE);
  consulta.addEventListener('change', avisar);
  return () => consulta.removeEventListener('change', avisar);
}

/**
 * Precisa acertar já na primeira renderização: se começasse como desktop e
 * trocasse depois, a animação de opacidade parava no meio e a janela ficava
 * transparente no celular.
 */
function useEhMobile() {
  return useSyncExternalStore(assinarMobile, () => window.matchMedia(CONSULTA_MOBILE).matches, () => false);
}

type ObsidianModalProps = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Classe de largura no desktop. Padrão: sm:max-w-lg */
  widthClassName?: string;
  className?: string;
};

export function ObsidianModal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  widthClassName = 'sm:max-w-lg',
  className,
}: ObsidianModalProps) {
  const mobile = useEhMobile();
  const tituloId = useId();
  const montado = useSyncExternalStore(assinarNada, () => true, () => false);

  // ESC + trava de scroll no body
  useEffect(() => {
    if (!open) return;
    const liberarRolagem = travarRolagem();
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') {
        evento.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => {
      liberarRolagem();
      window.removeEventListener('keydown', aoTeclar);
    };
  }, [open, onClose]);

  const arraste = useDragControls();
  const aoSoltar = (_evento: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 100 || info.velocity.y > 700) onClose();
  };

  if (!montado) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="obsidian-modal"
          className="obsidian fixed inset-0 z-[60] flex items-end justify-center bg-preto/60 sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) onClose();
          }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? tituloId : undefined}
            className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie text-texto shadow-cartao sm:rounded-3xl ${widthClassName} ${className ?? ''}`}
            initial={mobile ? { y: '100%' } : { opacity: 0, scale: 0.96 }}
            animate={mobile ? { y: 0 } : { opacity: 1, scale: 1 }}
            exit={mobile ? { y: '100%' } : { opacity: 0, scale: 0.96 }}
            transition={mobile ? { type: 'spring', stiffness: 380, damping: 36 } : { duration: 0.2, ease: EASE_OUT_EXPO }}
            drag={mobile ? 'y' : false}
            dragControls={arraste}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={aoSoltar}
          >
            {mobile && (
              <div className="flex shrink-0 touch-none justify-center pt-3 pb-1" aria-hidden="true" onPointerDown={(evento) => arraste.start(evento)}>
                <span className="h-1.5 w-10 rounded-full bg-linha" />
              </div>
            )}
            {(title || description) && (
              <header className="flex shrink-0 items-start justify-between gap-4 border-b border-linha px-5 py-4">
                <div className="min-w-0">
                  {title && <h2 id={tituloId} className="text-base font-semibold text-texto">{title}</h2>}
                  {description && <p className="mt-1 text-sm text-texto-suave">{description}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-texto-suave transition-colors hover:bg-superficie-suave hover:text-texto"
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
            )}
            {!title && !description && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-xl text-texto-suave transition-colors hover:bg-superficie-suave hover:text-texto"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
            {footer && (
              <footer className="flex shrink-0 gap-3 border-t border-linha px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {footer}
              </footer>
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/**
 * Casca animada para janelas que já têm o próprio conteúdo (formulários,
 * cabeçalhos). Mantém o último conteúdo durante a saída, entra como bottom
 * sheet no celular (fecha arrastando a alça) e com zoom suave no desktop.
 * Renderize o conteúdo condicionalmente dentro dele: quando `open` vira
 * false, o AnimatePresence segura a última versão até a animação acabar.
 */
type ObsidianSheetProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** z-index do fundo. Padrão: z-[60] */
  zClassName?: string;
  /** Alinhamento no desktop: centro (padrão) */
  as?: 'section' | 'form' | 'div';
  onSubmit?: HTMLMotionProps<'form'>['onSubmit'];
  labelledBy?: string;
};

const pilhaDeJanelas: string[] = [];

// Último ponto tocado/clicado: a janela "voa" a partir dele (efeito de proximidade).
let ultimoToque: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { ultimoToque = { x: e.clientX, y: e.clientY }; }, true);
}

export function ObsidianSheet({ open, onClose, children, className, zClassName = 'z-[60]', as = 'section', onSubmit, labelledBy }: ObsidianSheetProps) {
  const mobile = false; // sempre centralizada, também no celular
  const montado = useSyncExternalStore(assinarNada, () => true, () => false);
  const arraste = useDragControls();
  const idJanela = useId();

  useEffect(() => {
    if (!open) return;
    pilhaDeJanelas.push(idJanela);
    const liberarRolagem = travarRolagem();
    const aoTeclar = (evento: KeyboardEvent) => {
      // Só a janela do topo fecha com ESC (ex.: formulário aberto sobre o dia).
      if (evento.key === 'Escape' && pilhaDeJanelas[pilhaDeJanelas.length - 1] === idJanela) {
        evento.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => {
      const posicao = pilhaDeJanelas.lastIndexOf(idJanela);
      if (posicao >= 0) pilhaDeJanelas.splice(posicao, 1);
      liberarRolagem();
      window.removeEventListener('keydown', aoTeclar);
    };
  }, [open, onClose, idJanela]);

  if (!montado) return null;

  const deslocamento = (() => {
    if (mobile || !ultimoToque || typeof window === 'undefined') return { x: 0, y: 12 };
    return { x: (ultimoToque.x - window.innerWidth / 2) * 0.55, y: (ultimoToque.y - window.innerHeight / 2) * 0.55 };
  })();
  const propsCartao = {
    role: as === 'form' ? undefined : 'dialog',
    'aria-modal': as === 'form' ? undefined : true,
    'aria-labelledby': labelledBy,
    className: `relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl border border-linha obs-card text-texto shadow-cartao ${className ?? ''}`,
    initial: mobile ? { y: '100%' } : { opacity: 0, scale: 0.55, x: deslocamento.x, y: deslocamento.y },
    animate: mobile ? { y: 0 } : { opacity: 1, scale: 1, x: 0, y: 0 },
    exit: mobile ? { y: '100%' } : { opacity: 0, scale: 0.8, x: deslocamento.x * 0.5, y: deslocamento.y * 0.5, transition: { duration: 0.18, ease: EASE_OUT_EXPO } },
    transition: mobile ? { type: 'spring' as const, stiffness: 380, damping: 36 } : { type: 'spring' as const, stiffness: 340, damping: 30, mass: 0.9 },
    drag: mobile ? ('y' as const) : false,
    dragControls: arraste,
    dragListener: false,
    dragConstraints: { top: 0, bottom: 0 },
    dragElastic: { top: 0, bottom: 0.6 },
    onDragEnd: (_evento: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      if (info.offset.y > 100 || info.velocity.y > 700) onClose();
    },
    onClick: (evento: React.MouseEvent) => evento.stopPropagation(),
  };
  const alca = mobile ? (
    <div className="flex shrink-0 touch-none cursor-grab justify-center pb-1 pt-3" aria-hidden="true" onPointerDown={(evento) => arraste.start(evento)}>
      <span className="h-1.5 w-10 rounded-full bg-linha" />
    </div>
  ) : null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="obsidian-sheet"
          data-obsidian-sheet=""
          className={`obsidian fixed inset-0 ${zClassName} flex items-center justify-center bg-preto/60 p-3 sm:p-4`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          {as === 'form' ? (
            <motion.form {...propsCartao} onSubmit={onSubmit}>{alca}{children}</motion.form>
          ) : as === 'div' ? (
            <motion.div {...propsCartao}>{alca}{children}</motion.div>
          ) : (
            <motion.section {...propsCartao}>{alca}{children}</motion.section>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* 6. PageTransition                                                           */
/* -------------------------------------------------------------------------- */

export function PageTransition({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={id}
        className={className}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE_OUT_EXPO } }}
        exit={{ opacity: 0, y: -4, transition: { duration: 0.12, ease: [0.2, 0, 0, 1] } }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* Extras: barra de progresso fluida e pulso de etapa                          */
/* -------------------------------------------------------------------------- */

/** Barra que cresce de 0 até `percent` usando scaleX (GPU). */
export function AnimatedProgressBar({ percent, className }: { percent: number; className?: string }) {
  const largura = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <motion.div
      className={`h-full origin-left rounded-full ${className ?? ''}`}
      initial={{ scaleX: 0 }}
      animate={{ scaleX: largura / 100 }}
      transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
    />
  );
}

/** Pulso sutil quando `trigger` muda (ex.: etapa avançou). */
export function PulseOnChange({ trigger, children, className }: { trigger: unknown; children: ReactNode; className?: string }) {
  return (
    <motion.span
      key={String(trigger)}
      className={`inline-flex ${className ?? ''}`}
      initial={{ scale: 1 }}
      animate={{ scale: [1, 1.06, 1] }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
    >
      {children}
    </motion.span>
  );
}

/* -------------------------------------------------------------------------- */
/* Janela no topo: tira o modal de dentro da página e trava a rolagem          */
/* -------------------------------------------------------------------------- */

/**
 * Renderiza a janela direto no <body>. Assim ela sempre abre centralizada na
 * tela visível (celular ou computador), não importa onde a página esteja
 * rolada nem se algum bloco pai tem animação/transform.
 */
export function JanelaNoTopo({
  children,
  bloquearRolagem = true,
}: {
  children: ReactNode;
  bloquearRolagem?: boolean;
}) {
  const montado = useSyncExternalStore(assinarNada, () => true, () => false);
  useEffect(() => {
    if (!bloquearRolagem) return;
    return travarRolagem();
  }, [bloquearRolagem]);
  if (!montado) return null;
  return createPortal(children, document.body);
}
