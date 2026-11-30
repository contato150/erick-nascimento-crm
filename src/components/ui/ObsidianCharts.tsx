'use client';

/**
 * Gráficos do tema Obsidian Studio (SVG puro + framer-motion).
 * Animações de entrada usam pathLength / opacity / transform.
 */

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { EASE_OUT_EXPO } from '@/components/ui/MotionPrimitives';

/* -------------------------------------------------------------------------- */
/* Utilitários                                                                 */
/* -------------------------------------------------------------------------- */

type Ponto = { x: number; y: number };

/** Curva suave (Catmull-Rom → Bézier) passando por todos os pontos. */
function caminhoSuave(pontos: Ponto[], tensao = 0.18) {
  if (!pontos.length) return '';
  if (pontos.length === 1) return `M ${pontos[0].x} ${pontos[0].y}`;
  let d = `M ${pontos[0].x} ${pontos[0].y}`;
  for (let i = 0; i < pontos.length - 1; i += 1) {
    const p0 = pontos[i - 1] || pontos[i];
    const p1 = pontos[i];
    const p2 = pontos[i + 1];
    const p3 = pontos[i + 2] || p2;
    // Controles limitados ao intervalo do segmento: curva suave sem "passar" do valor real (nunca abaixo de zero).
    const menorY = Math.min(p1.y, p2.y);
    const maiorY = Math.max(p1.y, p2.y);
    const limitar = (valor: number) => Math.min(maiorY, Math.max(menorY, valor));
    const c1x = p1.x + (p2.x - p0.x) * tensao;
    const c1y = limitar(p1.y + (p2.y - p0.y) * tensao);
    const c2x = p2.x - (p3.x - p1.x) * tensao;
    const c2y = limitar(p2.y - (p3.y - p1.y) * tensao);
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

const moedaCompacta = (valor: number) => {
  if (Math.abs(valor) >= 1000) return `R$ ${(valor / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k`;
  return `R$ ${Math.round(valor).toLocaleString('pt-BR')}`;
};

const moedaCompleta = (valor: number) =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/* -------------------------------------------------------------------------- */
/* Sparkline                                                                   */
/* -------------------------------------------------------------------------- */

export function Sparkline({
  data,
  color = '#10B981',
  className,
  height = 36,
}: {
  data: number[];
  color?: string;
  className?: string;
  height?: number;
}) {
  const id = useId().replace(/:/g, '');
  const largura = 120;
  const valores = data.length > 1 ? data : [0, ...(data.length ? data : [0])];
  const max = Math.max(...valores, 0);
  const min = Math.min(...valores, 0);
  const faixa = max - min || 1;
  const pontos = valores.map((valor, indice) => ({
    x: (indice / (valores.length - 1)) * largura,
    y: height - 3 - ((valor - min) / faixa) * (height - 8),
  }));
  const linha = caminhoSuave(pontos, 0.2);
  const area = `${linha} L ${largura} ${height} L 0 ${height} Z`;
  const ultimo = pontos[pontos.length - 1];

  return (
    <svg viewBox={`0 0 ${largura} ${height}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path
        d={area}
        fill={`url(#spark-${id})`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.35 }}
      />
      <motion.path
        d={linha}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: EASE_OUT_EXPO }}
        style={{ filter: `drop-shadow(0 0 4px ${color}88)` }}
      />
      <motion.circle
        cx={ultimo.x}
        cy={ultimo.y}
        r="2.6"
        fill={color}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 1, type: 'spring', stiffness: 400, damping: 18 }}
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Gráfico de área comparativo (Faturamento x Despesas)                         */
/* -------------------------------------------------------------------------- */

export type SerieArea = {
  nome: string;
  cor: string;
  valores: number[];
};

export function AreaComparisonChart({
  rotulos,
  series,
  destaqueIndice,
  altura = 260,
  largura = 720,
  rodape,
}: {
  rotulos: string[];
  series: SerieArea[];
  destaqueIndice?: number;
  altura?: number;
  /** Largura lógica do viewBox: maior = textos menores em telas largas. */
  largura?: number;
  rodape?: ReactNode;
}) {
  const id = useId().replace(/:/g, '');
  const reduzir = useReducedMotion();
  const [ativo, setAtivo] = useState<number | null>(null);
  const margem = { top: 18, right: 14, bottom: 30, left: 58 };
  const areaW = largura - margem.left - margem.right;
  const areaH = altura - margem.top - margem.bottom;

  const { maximo, ticks } = useMemo(() => {
    const maior = Math.max(1, ...series.flatMap((serie) => serie.valores));
    const passo = Math.pow(10, Math.floor(Math.log10(maior)));
    const teto = Math.ceil(maior / passo) * passo;
    return { maximo: teto, ticks: [0, 0.25, 0.5, 0.75, 1].map((fator) => teto * fator) };
  }, [series]);

  const n = Math.max(rotulos.length, 2);
  const xDe = (indice: number) => margem.left + (indice / (n - 1)) * areaW;
  const yDe = (valor: number) => margem.top + areaH - (valor / maximo) * areaH;

  const desenhos = series.map((serie) => {
    const pontos = serie.valores.map((valor, indice) => ({ x: xDe(indice), y: yDe(valor) }));
    const linha = caminhoSuave(pontos);
    const area = `${linha} L ${xDe(serie.valores.length - 1)} ${margem.top + areaH} L ${margem.left} ${margem.top + areaH} Z`;
    return { serie, pontos, linha, area };
  });

  const indiceTooltip = ativo ?? null;
  const xTooltip = indiceTooltip !== null ? xDe(indiceTooltip) : 0;

  return (
    <div className="scrollbar-subtle -mx-1 overflow-x-auto px-1 pb-1">
    <div className="relative w-full min-w-[560px]">
      <svg
        viewBox={`0 0 ${largura} ${altura}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`Gráfico de ${series.map((serie) => serie.nome).join(' e ')} por mês`}
        onMouseLeave={() => setAtivo(null)}
      >
        <defs>
          {series.map((serie, indice) => (
            <linearGradient key={serie.nome} id={`area-${id}-${indice}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={serie.cor} stopOpacity={indice === 0 ? 0.55 : 0.42} />
              <stop offset="100%" stopColor={serie.cor} stopOpacity="0" />
            </linearGradient>
          ))}
          <clipPath id={`revelar-${id}`}>
            <motion.rect
              x={margem.left}
              y="0"
              height={altura}
              initial={{ width: reduzir ? areaW + 10 : 0 }}
              animate={{ width: areaW + 10 }}
              transition={{ duration: 1.2, ease: EASE_OUT_EXPO }}
            />
          </clipPath>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={margem.left}
              x2={largura - margem.right}
              y1={yDe(tick)}
              y2={yDe(tick)}
              stroke="rgba(255,255,255,0.05)"
              strokeDasharray={tick === 0 ? undefined : '3 5'}
            />
            <text x={margem.left - 10} y={yDe(tick) + 3.5} textAnchor="end" fill="#71717A" fontSize="10" className="tabular-nums">
              {moedaCompacta(tick)}
            </text>
          </g>
        ))}

        {rotulos.map((rotulo, indice) => (
          <text
            key={rotulo}
            x={xDe(indice)}
            y={altura - 8}
            textAnchor="middle"
            fill={indice === destaqueIndice ? '#FAFAFA' : '#71717A'}
            fontSize="10"
            fontWeight={indice === destaqueIndice ? 700 : 400}
          >
            {rotulo}
          </text>
        ))}

        <g clipPath={`url(#revelar-${id})`}>
          {[...desenhos].reverse().map(({ serie, area }) => {
            const indice = series.indexOf(serie);
            return <path key={`a-${serie.nome}`} d={area} fill={`url(#area-${id}-${indice})`} />;
          })}
        </g>
        {desenhos.map(({ serie, linha }, indice) => (
          <motion.path
            key={`l-${serie.nome}`}
            d={linha}
            fill="none"
            stroke={serie.cor}
            strokeWidth={indice === 0 ? 2.6 : 2.2}
            strokeLinecap="round"
            initial={{ pathLength: reduzir ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.3, delay: indice * 0.12, ease: EASE_OUT_EXPO }}
            style={{ filter: `drop-shadow(0 0 6px ${serie.cor}66)` }}
          />
        ))}

        <AnimatePresence>
          {indiceTooltip !== null && (
            <motion.g
              key="guia"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              <rect
                x={xTooltip - areaW / (n - 1) / 2}
                y={margem.top}
                width={areaW / (n - 1)}
                height={areaH}
                fill="rgba(255,255,255,0.025)"
              />
              <line x1={xTooltip} x2={xTooltip} y1={margem.top} y2={margem.top + areaH} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 4" />
              {desenhos.map(({ serie, pontos }) => (
                <circle
                  key={`p-${serie.nome}`}
                  cx={pontos[indiceTooltip]?.x}
                  cy={pontos[indiceTooltip]?.y}
                  r="5"
                  fill="#09090B"
                  stroke={serie.cor}
                  strokeWidth="2.5"
                />
              ))}
            </motion.g>
          )}
        </AnimatePresence>

        {rotulos.map((rotulo, indice) => (
          <rect
            key={`hit-${rotulo}`}
            x={xDe(indice) - areaW / (n - 1) / 2}
            y={margem.top}
            width={areaW / (n - 1)}
            height={areaH}
            fill="transparent"
            onMouseEnter={() => setAtivo(indice)}
            onClick={() => setAtivo(indice)}
          />
        ))}
      </svg>

      <AnimatePresence>
        {indiceTooltip !== null && (
          <motion.div
            key={indiceTooltip}
            initial={{ opacity: 0, y: 4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="pointer-events-none absolute top-0 z-10 min-w-40 -translate-x-1/2 rounded-xl border border-white/10 bg-elevated/95 px-3 py-2 text-xs shadow-2xl shadow-black/60 backdrop-blur-md"
            style={{ left: `${Math.min(88, Math.max(12, (xTooltip / largura) * 100))}%` }}
          >
            <p className="mb-1 font-semibold text-zinc-100">{rotulos[indiceTooltip]}</p>
            {series.map((serie) => (
              <p key={serie.nome} className="flex items-center justify-between gap-4 tabular-nums text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <i className="h-2 w-2 rounded-full" style={{ backgroundColor: serie.cor, boxShadow: `0 0 8px ${serie.cor}` }} />
                  {serie.nome}
                </span>
                <span className="font-semibold text-zinc-50">{moedaCompleta(serie.valores[indiceTooltip] || 0)}</span>
              </p>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {rodape}
    </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Anel de progresso (meta)                                                    */
/* -------------------------------------------------------------------------- */

export function RadialProgress({
  percent,
  size = 112,
  stroke = 10,
  children,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const id = useId().replace(/:/g, '');
  const raio = (size - stroke) / 2;
  const limitado = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={`meta-${id}`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="60%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#D4AF37" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={raio} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={raio}
          fill="none"
          stroke={`url(#meta-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: limitado / 100 }}
          transition={{ duration: 1.1, ease: EASE_OUT_EXPO }}
          style={{ filter: 'drop-shadow(0 0 6px rgba(16,185,129,0.45))' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Barras horizontais animadas (rankings)                                      */
/* -------------------------------------------------------------------------- */

export function AnimatedBar({ percent, color, delay = 0 }: { percent: number; color: string; delay?: number }) {
  const limitado = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      <motion.div
        className="h-full origin-left rounded-full"
        style={{ width: `${limitado}%`, backgroundColor: color, boxShadow: `0 0 10px ${color}66` }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.8, delay, ease: EASE_OUT_EXPO }}
      />
    </div>
  );
}
