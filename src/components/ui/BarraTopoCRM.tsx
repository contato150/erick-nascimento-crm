'use client';

import { useEffect, useRef, useState } from 'react';
import { iniciaisDoNome } from '@/components/ui/NavegacaoCRM';
import { Bell, Check, ChevronRight, Gem, Lock, LogOut, Medal, Moon, Settings, Sparkles, Sun, X } from 'lucide-react';
import { useTema } from '@/components/ui/tema';
import Image from 'next/image';
import { formatarMoeda } from '@/lib/crm-format';

/** Níveis do estúdio, pelo valor já recebido no ano. */
export const NIVEIS_ESTUDIO = [
  { icone: 'medalha' as const, nome: 'Bronze', desde: 0, frase: 'Início da jornada. Todo grande negócio começou aqui.', cor: 'text-aviso', barra: 'bg-aviso' },
  { icone: 'medalha' as const, nome: 'Prata', desde: 10000, frase: 'Primeiros passos consolidados.', cor: 'text-texto', barra: 'bg-linha-forte' },
  { icone: 'medalha' as const, nome: 'Ouro', desde: 50000, frase: 'Negócio funcionando e ganhando ritmo.', cor: 'text-aviso', barra: 'bg-aviso' },
  { icone: 'medalha' as const, nome: 'Platina', desde: 100000, frase: 'Negócio estabelecido, crescendo forte.', cor: 'text-texto-suave', barra: 'bg-destaque' },
  { icone: 'gema' as const, nome: 'Esmeralda', desde: 250000, frase: 'Profissional consolidado no mercado.', cor: 'text-sucesso', barra: 'bg-primaria' },
  { icone: 'gema' as const, nome: 'Safira', desde: 500000, frase: 'Faturamento de elite, você virou referência.', cor: 'text-texto-suave', barra: 'bg-destaque' },
  { icone: 'gema' as const, nome: 'Rubi', desde: 1000000, frase: 'Poucos chegam até aqui.', cor: 'text-alerta', barra: 'bg-alerta' },
  { icone: 'gema' as const, nome: 'Diamante', desde: 5000000, frase: 'O topo da fotografia.', cor: 'text-texto-suave', barra: 'bg-destaque' },
  { icone: 'lenda' as const, nome: 'Lenda', desde: 10000000, frase: 'Você entrou para a história.', cor: 'text-texto-suave', barra: 'bg-destaque' },
] as const;

export function IconeNivel({ nivel, className }: { nivel: { icone: 'medalha' | 'gema' | 'lenda'; cor: string }; className: string }) {
  if (nivel.icone === 'medalha') return <Medal className={`${className} ${nivel.cor}`} />;
  if (nivel.icone === 'lenda') return <span className="relative inline-flex"><Gem className={`${className} text-texto-suave`} /><Sparkles className="absolute -right-1 -top-1 h-2.5 w-2.5 text-texto" /></span>;
  return <Gem className={`${className} ${nivel.cor}`} />;
}

export function nivelDoEstudio(recebido: number) {
  let indice = 0;
  NIVEIS_ESTUDIO.forEach((n, i) => { if (recebido >= n.desde) indice = i; });
  const atual = NIVEIS_ESTUDIO[indice];
  const proximo = NIVEIS_ESTUDIO[indice + 1] || null;
  const pct = proximo ? Math.min(100, Math.round(((recebido - atual.desde) / (proximo.desde - atual.desde)) * 100)) : 100;
  return { atual, proximo, pct };
}

function compacto(valor: number) {
  if (valor >= 1000000) return `R$ ${(valor / 1000000).toFixed(1).replace('.', ',')} mi`;
  if (valor >= 1000) return `R$ ${Math.round(valor / 1000)} mil`;
  return formatarMoeda(valor);
}

export interface AvisoSino<T extends string> { id: string; texto: string; quantidade: number; aba: T }

function useFecharAoClicarFora(aberto: boolean, fechar: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fechar(); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto, fechar]);
  return ref;
}

/** Topo do CRM: nível do estúdio, sino de avisos e menu da conta. */
export default function BarraTopoCRM<T extends string>({ nomeEstudio, avatarUrl, recebidoAno, avisos, onIr, onSair, className = '' }: {
  nomeEstudio: string;
  avatarUrl?: string;
  recebidoAno: number;
  avisos: AvisoSino<T>[];
  onIr: (aba: T) => void;
  onSair: () => void;
  className?: string;
}) {
  const [sino, setSino] = useState(false);
  const { tema, setTema } = useTema();
  const [menu, setMenu] = useState(false);
  const [nivelAberto, setNivelAberto] = useState(false);
  const refSino = useFecharAoClicarFora(sino, () => setSino(false));
  const refMenu = useFecharAoClicarFora(menu, () => setMenu(false));
  const refNivel = useFecharAoClicarFora(nivelAberto, () => setNivelAberto(false));
  const { atual, proximo, pct } = nivelDoEstudio(recebidoAno);
  const indiceNivel = NIVEIS_ESTUDIO.findIndex((n) => n.nome === atual.nome);
  const [parabens, setParabens] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const guardado = localStorage.getItem('crm:nivel-estudio');
        const visto = guardado === null ? -1 : Number(guardado);
        if (guardado === null) localStorage.setItem('crm:nivel-estudio', String(indiceNivel));
        else if (indiceNivel > visto) setParabens(indiceNivel);
      } catch { /* sem armazenamento: sem comemoração */ }
    }, 0);
    return () => clearTimeout(t);
  }, [indiceNivel]);
  const fecharParabens = () => {
    try { if (parabens !== null) localStorage.setItem('crm:nivel-estudio', String(parabens)); } catch { /* ignora */ }
    setParabens(null);
  };
  const [marcouTudo, setMarcouTudo] = useState(false);
  const [vistos, setVistos] = useState<Record<string, number>>({});
  useEffect(() => {
    const t = setTimeout(() => {
      try { setVistos(JSON.parse(localStorage.getItem('crm:avisos-vistos') || '{}') as Record<string, number>); } catch { /* sem armazenamento */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const marcarVisto = (itens: AvisoSino<T>[]) => {
    const novo = { ...vistos };
    itens.forEach((a) => { novo[a.id] = a.quantidade; });
    setVistos(novo);
    try { localStorage.setItem('crm:avisos-vistos', JSON.stringify(novo)); } catch { /* ignora */ }
  };
  // Um aviso some depois que você abre; só volta se chegar algo novo (a quantidade subir).
  const itensAvisos = avisos.filter((a) => a.quantidade > (vistos[a.id] ?? 0));
  const total = itensAvisos.reduce((s, a) => s + a.quantidade, 0);
  const painel = 'absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-linha bg-superficie p-1.5 shadow-janela';

  return (
    <div className={`flex items-center justify-end gap-2 sm:gap-4 ${className}`}>
      {parabens !== null && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-preto/60 p-4" onClick={fecharParabens} role="dialog" aria-modal="true">
          <div className="obs-card max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-linha p-7 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-superficie-suave"><IconeNivel nivel={NIVEIS_ESTUDIO[parabens]} className="h-10 w-10" /></div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Novo nível!</p>
            <h2 className={`mt-1 text-2xl font-extrabold ${NIVEIS_ESTUDIO[parabens].cor}`}>{NIVEIS_ESTUDIO[parabens].nome}</h2>
            <p className="mt-2 text-sm text-texto">Parabéns! Você chegou a {compacto(NIVEIS_ESTUDIO[parabens].desde)} recebidos no ano.</p>
            <button type="button" onClick={fecharParabens} className="mt-5 min-h-11 w-full rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90">Continuar</button>
          </div>
        </div>
      )}
      <div ref={refNivel} className="relative">
        <button type="button" onClick={() => setNivelAberto((v) => !v)} aria-expanded={nivelAberto} aria-label={`Nível ${atual.nome}, ${compacto(recebidoAno)} recebidos no ano`} className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 transition hover:bg-superficie-suave">
          <IconeNivel nivel={atual} className="h-5 w-5 shrink-0" />
          <span className="hidden text-left sm:block">
            <span className="flex items-baseline gap-2">
              <span className={`text-xs font-extrabold uppercase tracking-[0.02em] ${atual.cor}`}>{atual.nome}</span>
              <span className="text-sm font-bold tabular-nums text-texto">{compacto(recebidoAno)}</span>
            </span>
            <span className="mt-1 block h-1.5 w-40 overflow-hidden rounded-full bg-superficie-suave"><span className={`block h-full rounded-full ${atual.barra} transition-all duration-500`} style={{ width: `${pct}%` }} /></span>
          </span>
        </button>
        {nivelAberto && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-preto/60 p-3" onClick={() => setNivelAberto(false)} role="dialog" aria-modal="true" aria-labelledby="niveis-titulo">
            <div className="obs-card flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-linha" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between gap-3 px-6 pb-3 pt-6">
                <div>
                  <h2 id="niveis-titulo" className="text-lg font-extrabold uppercase tracking-[0.02em] text-texto">Níveis de faturamento</h2>
                  <p className="mt-1 text-sm text-texto-suave">Pelo total que você já recebeu no ano. Hoje: <strong className="text-texto">{formatarMoeda(recebidoAno)}</strong></p>
                </div>
                <button type="button" onClick={() => setNivelAberto(false)} aria-label="Fechar" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-superficie-suave text-texto hover:bg-linha/50"><X className="h-4 w-4" /></button>
              </div>
              <div className="mx-6 mb-2 rounded-2xl border border-linha bg-superficie-suave p-3">
                <p className="text-xs font-semibold text-texto">{proximo ? `Próximo passo: faltam ${formatarMoeda(proximo.desde - recebidoAno)} para o nível ${proximo.nome}.` : 'Você chegou ao nível máximo. Parabéns!'}</p>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-superficie-suave"><span className={`block h-full rounded-full ${atual.barra}`} style={{ width: `${pct}%` }} /></span>
              </div>
              <ul className="min-h-0 flex-1 divide-y divide-linha overflow-y-auto px-6">
                {NIVEIS_ESTUDIO.map((n, i) => ({ n, i })).filter(({ n, i }) => n.desde <= 250000 || i <= indiceNivel + 1).map(({ n, i }) => {
                  const bloqueado = i > indiceNivel;
                  const prox = NIVEIS_ESTUDIO[i + 1];
                  return (
                    <li key={n.nome} className={`flex items-center gap-4 py-4 ${bloqueado ? 'opacity-60' : ''}`}>
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-superficie-suave ${bloqueado ? 'grayscale' : ''}`}><IconeNivel nivel={n} className="h-7 w-7" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={`text-sm font-extrabold uppercase tracking-[0.02em] ${i === indiceNivel ? n.cor : 'text-texto'}`}>{n.nome}</span>
                          {i === indiceNivel && <span className="rounded-full bg-primaria px-2 py-0.5 text-xs font-bold uppercase tracking-[0.02em] text-texto-sobre-primaria">Você está aqui</span>}
                          {bloqueado && <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave"><Lock className="h-3 w-3" />Bloqueado</span>}
                        </span>
                        <span className="mt-0.5 block text-sm font-semibold tabular-nums text-texto">{formatarMoeda(n.desde)}{prox ? ` até ${formatarMoeda(prox.desde)}` : ' ou mais'}</span>
                        <span className="mt-0.5 block text-xs text-texto-suave">{bloqueado ? `Desbloqueia ao receber ${formatarMoeda(n.desde)} no ano.` : n.frase}</span>
                      </span>
                    </li>
                  );
                })}
                {(() => {
                  const ocultos = NIVEIS_ESTUDIO.filter((n, k) => !(n.desde <= 250000 || k <= indiceNivel + 1)).length;
                  return ocultos > 0 ? <li className="py-4 text-xs text-texto-suave">+ {ocultos} {ocultos === 1 ? 'nível' : 'níveis'} surpresa mais adiante</li> : null;
                })()}
              </ul>
              <p className="border-t border-linha px-6 py-4 text-xs text-texto-suave">Conta só o dinheiro que você já marcou como recebido.</p>
            </div>
          </div>
        )}
      </div>

      <div ref={refSino} className="relative">
        <button type="button" onClick={() => { setSino((v) => !v); setMarcouTudo(false); }} aria-expanded={sino} aria-label={total ? `Avisos: ${total} pendentes` : 'Avisos'} className="relative flex h-11 w-11 items-center justify-center rounded-xl text-texto transition hover:bg-superficie-suave">
          <Bell className="h-5 w-5" />
          {total > 0 && <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-alerta px-1 text-xs font-bold text-sobre-status">{total > 9 ? '9+' : total}</span>}
        </button>
        {sino && (
          <div className={painel}>
            <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">O que precisa de você</p>
            {itensAvisos.length === 0 ? (
              marcouTudo ? (
              <p className="flex items-center gap-2 px-3 pb-3 text-sm font-semibold text-sucesso"><Check className="h-4 w-4" />Tudo marcado como visto</p>
            ) : (
              <p className="px-3 pb-3 text-sm text-texto-suave">Tudo em dia. Nenhum aviso agora.</p>
            )
            ) : itensAvisos.map((a) => (
              <button key={a.id} type="button" onClick={() => { setSino(false); marcarVisto([a]); onIr(a.aba); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-texto transition hover:bg-superficie-suave">
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-alerta px-1.5 text-xs font-bold text-sobre-status">{a.quantidade}</span>
                <span className="min-w-0 flex-1">{a.texto}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-texto-suave" />
              </button>
            ))}
            {itensAvisos.length > 1 && (
              <button type="button" onClick={() => { marcarVisto(itensAvisos); setMarcouTudo(true); }} className="mt-1 min-h-10 w-full rounded-xl px-3 text-center text-xs font-semibold text-texto-suave hover:bg-superficie-suave hover:text-texto">Marcar tudo como visto</button>
            )}
          </div>
        )}
      </div>

      <div ref={refMenu} className="relative">
        <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-label={`Menu da conta de ${nomeEstudio}`} className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-linha bg-superficie-suave text-texto">
          {avatarUrl ? <Image src={avatarUrl} alt="" fill sizes="40px" unoptimized className="object-cover" /> : <span className="text-xs font-extrabold">{iniciaisDoNome(nomeEstudio)}</span>}
        </button>
        {menu && (
          <div className={`${painel} w-60`}>
            <p className="truncate px-3 pb-1 pt-2 text-xs text-texto-suave">{nomeEstudio}</p>
            <button type="button" onClick={() => { setMenu(false); onIr('configuracoes' as T); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-texto hover:bg-superficie-suave"><Settings className="h-4 w-4 text-texto" />Configurações</button>
            <div className="my-1 h-px bg-linha" />
            <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Tema</p>
            <div role="radiogroup" aria-label="Tema do painel" className="grid grid-cols-2 gap-1 px-1.5 pb-1">
              {([['claro', 'Claro', Sun], ['noturno', 'Noturno', Moon]] as const).map(([valor, rotulo, Icone]) => (
                <button key={valor} type="button" role="radio" aria-checked={tema === valor} onClick={() => setTema(valor)} className={`flex min-h-10 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors ${tema === valor ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha text-texto hover:bg-superficie-suave'}`}>
                  <Icone className="h-4 w-4" />{rotulo}
                </button>
              ))}
            </div>
            <div className="my-1 h-px bg-linha" />
            <button type="button" onClick={() => { setMenu(false); onSair(); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-alerta hover:bg-superficie-suave"><LogOut className="h-4 w-4" />Sair</button>
          </div>
        )}
      </div>
    </div>
  );
}
