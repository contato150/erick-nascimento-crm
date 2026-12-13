'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState, type ComponentType } from 'react';
import { ChevronDown, ChevronRight, LogOut, Moon, MoreHorizontal, Plus, Sun, X } from 'lucide-react';
import Image from 'next/image';
import { SlidingTabIndicator, JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { travarRolagem } from '@/components/ui/travarRolagem';
import { CURVA, DURACAO, MOLA } from '@/components/ui/movimento';

// Navegação do CRM: menu lateral (computador), cabeçalho e barra inferior (celular).

export interface ItemNavegacao<T extends string> {
  id: T;
  label: string;
  curto?: string;
  dica?: string;
  icon: ComponentType<{ className?: string }>;
  grupo: 'inicio' | 'vendas' | 'marketing' | 'financeiro' | 'sistema';
}

const NOMES_GRUPOS = { inicio: '', vendas: 'Vendas', marketing: 'Marketing', financeiro: 'Financeiro', sistema: 'Gestão' } as const;
const ORDEM_GRUPOS = ['inicio', 'vendas', 'marketing', 'financeiro', 'sistema'] as const;

/** Iniciais do nome do negócio, para quando ainda não há foto. */
export function iniciaisDoNome(nome: string) {
  const palavras = nome.replace(/[—–-]/g, ' ').split(/\s+/).filter((p) => p.length > 1 || /\p{L}/u.test(p));
  const letras = palavras.slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('');
  return letras || 'CRM';
}

function Contador({ valor, pequeno }: { valor: number; pequeno?: boolean }) {
  if (valor <= 0) return null;
  return (
    <motion.span
      key={valor}
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={MOLA}
      aria-label={`${valor} novo(s)`}
      className={`obs-pulse-dot inline-flex items-center justify-center rounded-full bg-destaque font-bold tabular-nums text-sobre-destaque ${pequeno ? 'absolute -top-1.5 left-3.5 h-4 min-w-4 px-1 text-xs' : 'h-5 min-w-5 px-1.5 text-xs'}`}
    >
      {valor > 99 ? '99+' : valor}
    </motion.span>
  );
}


function BotaoTema({ compacto = false }: { compacto?: boolean }) {
  const [noturno, setNoturno] = useState(false);

  useEffect(() => {
    const ler = () => setNoturno(document.documentElement.getAttribute('data-theme') === 'noturno');
    ler();
    window.addEventListener('crm:tema-alterado', ler);
    return () => window.removeEventListener('crm:tema-alterado', ler);
  }, []);

  const alternar = () => {
    const proximo = noturno ? 'claro' : 'noturno';
    document.documentElement.setAttribute('data-theme', proximo);
    try { localStorage.setItem('crm:tema', proximo); } catch { /* ignora */ }
    setNoturno(proximo === 'noturno');
    window.dispatchEvent(new Event('crm:tema-alterado'));
  };

  if (compacto) {
    return (
      <button
        type="button"
        onClick={alternar}
        title={noturno ? 'Mudar para modo claro' : 'Mudar para modo noturno'}
        aria-label={noturno ? 'Mudar para modo claro' : 'Mudar para modo noturno'}
        className="obs-press obs-focus flex h-11 w-11 items-center justify-center rounded-xl border border-linha bg-superficie text-texto hover:bg-superficie-suave"
      >
        {noturno ? <Sun className="h-4 w-4 text-destaque" /> : <Moon className="h-4 w-4 text-texto" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={alternar}
      className="obs-press obs-focus flex min-h-11 w-full items-center gap-2 rounded-[var(--obs-radius-sm)] px-3 text-xs font-medium text-texto-menu/80 hover:bg-texto-menu/10 hover:text-texto-menu"
    >
      {noturno ? <Sun className="h-4 w-4 text-destaque" /> : <Moon className="h-4 w-4 text-destaque" />}
      <span>{noturno ? 'Modo claro' : 'Modo noturno'}</span>
    </button>
  );
}

export function MenuLateral<T extends string>({ itens, aba, onSelecionar, nomeEstudio, avatarUrl, contadores, onNovoContrato, proximoPasso, onSair, marcaErick }: {
  itens: ItemNavegacao<T>[];
  aba: T;
  onSelecionar: (id: T) => void;
  nomeEstudio: string;
  avatarUrl?: string;
  contadores: Partial<Record<T, number>>;
  onNovoContrato: () => void;
  proximoPasso?: { texto: string; quantidade: number; aba: T } | null;
  onSair: () => void;
  /** Conta do próprio Erick: mostra a assinatura oficial da marca no topo do menu. */
  marcaErick?: boolean;
}) {
  const [fechados, setFechados] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const t = setTimeout(() => {
      try { const salvo = localStorage.getItem('crm:menu-grupos-fechados'); if (salvo) setFechados(JSON.parse(salvo) as Record<string, boolean>); } catch { /* sem armazenamento */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const alternarGrupo = (grupo: string) => setFechados((atual) => {
    const novo = { ...atual, [grupo]: !atual[grupo] };
    try { localStorage.setItem('crm:menu-grupos-fechados', JSON.stringify(novo)); } catch { /* ignora */ }
    return novo;
  });
  const grupos = ORDEM_GRUPOS.map((grupo) => ({ grupo, itens: itens.filter((item) => item.grupo === grupo) })).filter((g) => g.itens.length > 0);
  return (
    <aside className="hidden w-64 shrink-0 flex-col bg-menu p-4 text-texto-menu lg:sticky lg:top-0 lg:flex lg:h-dvh lg:overflow-y-auto lg:overscroll-contain scrollbar-subtle">
      {marcaErick ? (
        <button type="button" onClick={() => onSelecionar('configuracoes' as T)} title="Abrir meu perfil" className="obs-press obs-focus -mx-1 mb-6 flex min-h-14 items-center rounded-xl px-2 py-2 text-left hover:bg-texto-menu/10">
          <Image src="/marca/assinatura-clara.png" alt={nomeEstudio} width={1307} height={318} priority className="h-9 w-auto max-w-full object-contain" />
        </button>
      ) : (
      <button type="button" onClick={() => onSelecionar('configuracoes' as T)} title="Abrir meu perfil e trocar a foto" className="obs-press obs-focus -mx-1 mb-6 flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-texto-menu/10">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-destaque text-sm font-bold text-sobre-destaque">
          {avatarUrl ? <Image src={avatarUrl} alt={`Foto de ${nomeEstudio}`} fill sizes="40px" unoptimized className="object-cover" /> : iniciaisDoNome(nomeEstudio)}
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 block text-sm font-bold uppercase leading-tight text-texto-menu" title={nomeEstudio}>{nomeEstudio}</span>
          <span className="block text-xs text-texto-menu/70">Meu perfil</span>
        </span>
      </button>
      )}

      <button
        type="button"
        onClick={onNovoContrato}
        className="obs-press obs-focus mb-6 flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--obs-radius-md)] bg-destaque px-3 text-sm font-bold text-sobre-destaque hover:bg-destaque/85"
      >
        <Plus className="h-4 w-4" /> Novo contrato
      </button>

      <nav aria-label="Navegação principal" className="flex-1 space-y-5">
        {grupos.map(({ grupo, itens: lista }) => {
          const contemAtivo = lista.some((item) => item.id === aba);
          const recolhido = grupo !== 'inicio' && Boolean(fechados[grupo]) && !contemAtivo;
          const pendentes = lista.reduce((soma, item) => soma + (contadores[item.id] || 0), 0);
          return (
          <div key={grupo}>
            {grupo !== 'inicio' && (
              <button type="button" onClick={() => alternarGrupo(grupo)} aria-expanded={!recolhido} className="obs-focus mb-1.5 flex w-full items-center justify-between rounded-md px-3 py-1 text-left text-xs font-bold uppercase tracking-[0.02em] text-texto-menu/60 hover:text-texto-menu">
                <span>{NOMES_GRUPOS[grupo]}</span>
                <span className="flex items-center gap-1.5">
                  {recolhido && pendentes > 0 && <span className="h-2 w-2 rounded-full bg-destaque" aria-label={`${pendentes} pendente(s)`} />}
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${recolhido ? '-rotate-90' : ''}`} />
                </span>
              </button>
            )}
            {!recolhido && <div className="grid gap-0.5">
              {lista.map((item) => {
                const Icon = item.icon;
                const ativo = aba === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.dica}
                    onClick={() => onSelecionar(item.id)}
                    aria-current={ativo ? 'page' : undefined}
                    className={`obs-press obs-focus group relative flex min-h-11 items-center gap-3 rounded-[var(--obs-radius-sm)] px-3 text-left text-sm font-medium ${ativo ? 'text-sobre-destaque' : 'text-texto-menu/80 hover:bg-texto-menu/10 hover:text-texto-menu'}`}
                  >
                    {ativo && (
                      <SlidingTabIndicator layoutId="menu-lateral-ativo" className="rounded-[var(--obs-radius-sm)] bg-destaque" />
                    )}
                    <Icon className={`relative h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110 ${ativo ? 'text-sobre-destaque' : ''}`} />
                    <span className="relative flex-1 truncate">{item.label}</span>
                    <span className="relative"><Contador valor={contadores[item.id] || 0} /></span>
                  </button>
                );
              })}
            </div>}
          </div>
          );
        })}
      </nav>

      {proximoPasso && (
        <button type="button" onClick={() => onSelecionar(proximoPasso.aba)} className="obs-press obs-focus mt-4 rounded-2xl border border-texto-menu/20 bg-texto-menu/[0.06] p-3 text-left hover:bg-texto-menu/[0.12]">
          <span className="block text-xs font-bold uppercase tracking-[0.02em] text-destaque">Próximo passo</span>
          <span className="mt-1 block text-sm font-semibold leading-snug text-texto-menu">{proximoPasso.quantidade} · {proximoPasso.texto}</span>
          <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-destaque">Ver agora <ChevronRight className="h-3.5 w-3.5" /></span>
        </button>
      )}

      <div className="mt-6 space-y-1">
        <BotaoTema />
      </div>

      <button type="button" onClick={onSair} className="obs-press obs-focus mt-1 flex min-h-11 items-center gap-2 rounded-[var(--obs-radius-sm)] px-3 text-xs font-medium text-texto-menu/70 hover:bg-texto-menu/10 hover:text-texto-menu">
        <LogOut className="h-4 w-4" /> Sair da conta
      </button>
    </aside>
  );
}

export function CabecalhoCelular({ nomeEstudio, titulo, acoes, marcaErick }: { nomeEstudio: string; titulo: string; acoes?: React.ReactNode; marcaErick?: boolean }) {
  return (
    <header className="sticky top-0 z-20 -mx-4 -mt-4 flex items-center justify-between gap-3 border-b border-linha bg-fundo px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:-mx-6 sm:px-6 lg:hidden">
      <div className="flex min-w-0 items-center gap-3">
        {marcaErick ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-menu p-1.5">
            <Image src="/marca/simbolo-claro.png" alt="" width={517} height={416} className="h-auto w-full object-contain" />
          </span>
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-destaque text-sm font-bold text-sobre-destaque">{iniciaisDoNome(nomeEstudio)}</span>
        )}
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-texto-suave">{nomeEstudio}</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={titulo}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: DURACAO.entrada, ease: CURVA.saida } }}
              exit={{ opacity: 0, y: -4, transition: { duration: DURACAO.saida } }}
              className="truncate text-sm font-bold uppercase text-texto sm:text-base"
            >
              {titulo}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5"><span className="hidden sm:block"><BotaoTema compacto /></span>{acoes}</div>
    </header>
  );
}

export function BarraCelular<T extends string>({ principais, extras, aba, onSelecionar, contadores, onSair }: {
  principais: ItemNavegacao<T>[];
  extras: ItemNavegacao<T>[];
  aba: T;
  onSelecionar: (id: T) => void;
  contadores: Partial<Record<T, number>>;
  onSair: () => void;
}) {
  const [maisAberto, setMaisAberto] = useState(false);
  const extraAtivo = extras.some((item) => item.id === aba);
  const novosNosExtras = extras.reduce((soma, item) => soma + (contadores[item.id] || 0), 0);

  useEffect(() => {
    if (!maisAberto) return;
    const liberar = travarRolagem();
    const aoTeclar = (evento: KeyboardEvent) => { if (evento.key === 'Escape') setMaisAberto(false); };
    window.addEventListener('keydown', aoTeclar);
    return () => { liberar(); window.removeEventListener('keydown', aoTeclar); };
  }, [maisAberto]);

  const escolher = (id: T) => { setMaisAberto(false); onSelecionar(id); };

  return (
    <>
      <nav aria-label="Navegação principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-superficie px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {principais.map((item) => {
            const Icon = item.icon;
            const ativo = aba === item.id;
            return (
              <button key={item.id} type="button" onClick={() => escolher(item.id)} aria-current={ativo ? 'page' : undefined}
                className={`obs-focus relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs max-[359px]:text-[0.625rem] font-semibold transition-colors active:scale-95 ${ativo ? 'text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
                {ativo && <SlidingTabIndicator layoutId="barra-celular-ativa" className="rounded-xl bg-primaria" />}
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  <Contador valor={contadores[item.id] || 0} pequeno />
                </span>
                <span className="relative">{item.curto || item.label}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => setMaisAberto(true)} aria-haspopup="dialog" aria-expanded={maisAberto}
            className={`obs-focus relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs max-[359px]:text-[0.625rem] font-semibold transition-colors active:scale-95 ${extraAtivo ? 'text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
            {extraAtivo && <SlidingTabIndicator layoutId="barra-celular-ativa" className="rounded-xl bg-primaria" />}
            <span className="relative">
              <MoreHorizontal className="h-5 w-5" />
              <Contador valor={novosNosExtras} pequeno />
            </span>
            <span className="relative">Mais</span>
          </button>
        </div>
      </nav>

      <JanelaNoTopo bloquearRolagem={false}>
        <AnimatePresence>
          {maisAberto && (
            <motion.div
              key="fundo-mais"
              className="fixed inset-0 z-[60] flex items-end bg-preto/60 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2 } }}
              exit={{ opacity: 0, transition: { duration: DURACAO.saida } }}
              onClick={() => setMaisAberto(false)}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Mais seções"
                onClick={(evento) => evento.stopPropagation()}
                initial={{ y: '100%' }}
                animate={{ y: 0, transition: { duration: DURACAO.janela, ease: CURVA.saida } }}
                exit={{ y: '100%', transition: { duration: 0.22, ease: CURVA.rapida } }}
                className="w-full rounded-t-[var(--obs-radius-xl)] border-t border-linha bg-superficie px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-cartao"
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-linha" aria-hidden="true" />
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-bold text-texto">Mais seções</p>
                  <button type="button" onClick={() => setMaisAberto(false)} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-xl text-texto-suave hover:bg-superficie-suave"><X className="h-4 w-4" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {extras.map((item, indice) => {
                    const Icon = item.icon;
                    const ativo = aba === item.id;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        onClick={() => escolher(item.id)}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0, transition: { delay: 0.06 + indice * 0.04, duration: DURACAO.entrada, ease: CURVA.saida } }}
                        className={`obs-press obs-focus relative flex min-h-20 flex-col items-center justify-center gap-2 rounded-[var(--obs-radius-md)] border p-2 text-center text-xs font-semibold ${ativo ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha bg-superficie text-texto'}`}
                      >
                        <span className="relative"><Icon className={`h-5 w-5 ${ativo ? 'text-texto-sobre-primaria' : 'text-texto-suave'}`} /><Contador valor={contadores[item.id] || 0} pequeno /></span>
                        {item.label}
                      </motion.button>
                    );
                  })}
                </div>
                <button type="button" onClick={() => { setMaisAberto(false); onSair(); }} className="obs-press mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--obs-radius-md)] border border-linha text-sm font-semibold text-texto-suave hover:text-alerta">
                  <LogOut className="h-4 w-4" /> Sair da conta
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </JanelaNoTopo>
    </>
  );
}
