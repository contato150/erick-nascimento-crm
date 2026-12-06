'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { COR_CAPTACAO, type AgendaWorkspaceEvent } from '@/components/AgendaWorkspace';
import { EASE_OUT_EXPO } from '@/components/ui/MotionPrimitives';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function chave(ano: number, mes: number, dia: number) {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function preReserva(status: string) {
  return status === 'pre_reserva';
}

export default function MiniAgenda({
  items,
  today,
  selectedDate,
  visibleMonth,
  loading,
  onSelectDate,
  onMoveMonth,
  onOpenAgenda,
  onEventClick,
  onCreate,
}: {
  items: AgendaWorkspaceEvent[];
  today: string;
  selectedDate: string;
  visibleMonth: string;
  loading?: boolean;
  onSelectDate: (dia: string) => void;
  onMoveMonth: (delta: number) => void;
  onOpenAgenda: () => void;
  onEventClick: (evento: AgendaWorkspaceEvent) => void;
  onCreate: (dia: string) => void;
}) {
  const [ano, mes] = visibleMonth.split('-').map(Number);
  const primeiroDiaSemana = new Date(ano, mes - 1, 1, 12).getDay();
  const diasNoMes = new Date(ano, mes, 0, 12).getDate();
  const nomeMes = new Date(ano, mes - 1, 1, 12).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const porDia = new Map<string, AgendaWorkspaceEvent[]>();
  for (const item of items) {
    for (const dia of item.dataChaves?.length ? item.dataChaves : [item.dataChave]) {
      const lista = porDia.get(dia) || [];
      lista.push(item);
      porDia.set(dia, lista);
    }
  }

  const diaEscolhido = selectedDate && selectedDate !== today ? selectedDate : '';
  const lista = diaEscolhido
    ? (porDia.get(diaEscolhido) || [])
    : [...items]
      .filter((item) => item.dataChave >= today)
      .sort((a, b) => `${a.dataChave} ${a.horarioInicio}`.localeCompare(`${b.dataChave} ${b.horarioInicio}`))
      .slice(0, 4);

  const celulas: Array<number | null> = [
    ...Array.from({ length: primeiroDiaSemana }, () => null),
    ...Array.from({ length: diasNoMes }, (_, indice) => indice + 1),
  ];

  return (
    <section className="obs-card flex flex-col rounded-2xl border p-4 sm:p-5">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
            <CalendarDays className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-zinc-50">Mini Agenda</h2>
            <p className="text-[11px] capitalize text-zinc-400">{nomeMes}</p>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={() => onMoveMonth(-1)} aria-label="Mês anterior" className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => onMoveMonth(1)} aria-label="Próximo mês" className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="mt-4 grid grid-cols-7 gap-y-1 text-center">
        {DIAS_SEMANA.map((dia) => (
          <span key={dia} className="pb-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">{dia}</span>
        ))}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={visibleMonth}
            className="col-span-7 grid grid-cols-7 gap-y-1"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          >
            {celulas.map((dia, indice) => {
              if (!dia) return <span key={`vazio-${indice}`} />;
              const dataChave = chave(ano, mes, dia);
              const eventos = porDia.get(dataChave) || [];
              const ehHoje = dataChave === today;
              const selecionado = dataChave === selectedDate;
              return (
                <button
                  key={dataChave}
                  type="button"
                  onClick={() => onSelectDate(dataChave)}
                  onDoubleClick={() => onCreate(dataChave)}
                  aria-label={`${dia}: ${eventos.length} evento(s)`}
                  aria-pressed={selecionado}
                  className={`relative mx-auto flex h-9 w-9 flex-col items-center justify-center rounded-xl text-xs tabular-nums transition-colors ${
                    selecionado
                      ? 'bg-emerald-500/20 font-bold text-white ring-1 ring-emerald-400/60'
                      : ehHoje
                        ? 'font-bold text-emerald-300 ring-1 ring-white/10'
                        : 'text-zinc-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <span>{dia}</span>
                  <span className="absolute bottom-1 flex gap-0.5">
                    {eventos.slice(0, 3).map((evento) => (
                      evento.origem === 'captacao' ? (
                        <i key={evento.id} className={`h-1 w-1 rounded-full ${evento.status === 'gravada' ? 'opacity-50' : ''}`} style={{ backgroundColor: COR_CAPTACAO, boxShadow: `0 0 5px ${COR_CAPTACAO}` }} />
                      ) : (
                        <i
                          key={evento.id}
                          className={`h-1 w-1 rounded-full ${preReserva(evento.status) ? 'bg-[#D4AF37] shadow-[0_0_5px_rgba(212,175,55,0.9)]' : 'bg-emerald-400 shadow-[0_0_5px_rgba(16,185,129,0.9)]'}`}
                        />
                      )
                    ))}
                  </span>
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-3 flex items-center gap-4 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.9)]" />Confirmado</span>
        <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#D4AF37] shadow-[0_0_6px_rgba(212,175,55,0.9)]" />Pré-reserva</span>
        {items.some((item) => item.origem === 'captacao') && (
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: COR_CAPTACAO, boxShadow: `0 0 6px ${COR_CAPTACAO}` }} />Captação</span>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          {diaEscolhido ? `Dia ${Number(diaEscolhido.slice(8, 10))} de ${MESES_CURTOS[Number(diaEscolhido.slice(5, 7)) - 1]}` : 'Próximos'}
        </p>
        <button type="button" onClick={() => onCreate(selectedDate || today)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/10">
          <Plus className="h-3.5 w-3.5" /> Novo
        </button>
      </div>

      <ul className="mt-2 space-y-2">
        {loading ? (
          [0, 1, 2].map((item) => <li key={item} className="crm-skeleton-block h-14 rounded-xl" />)
        ) : lista.length ? (
          lista.map((evento, indice) => {
            const pre = preReserva(evento.status);
            const captacao = evento.origem === 'captacao';
            const [, m, d] = evento.dataChave.split('-');
            return (
              <motion.li
                key={`${evento.id}-${evento.dataChave}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: indice * 0.05, duration: 0.25, ease: EASE_OUT_EXPO }}
              >
                <button
                  type="button"
                  onClick={() => onEventClick(evento)}
                  className={`group flex w-full items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] py-2.5 pl-3 pr-3 text-left transition-colors hover:border-white/15 hover:bg-white/[0.04] ${captacao && evento.status === 'gravada' ? 'opacity-60' : ''}`}
                >
                  {captacao ? (
                    <span className="h-9 w-1 shrink-0 rounded-full" style={{ backgroundColor: COR_CAPTACAO, boxShadow: `0 0 10px ${COR_CAPTACAO}99` }} />
                  ) : (
                    <span className={`h-9 w-1 shrink-0 rounded-full ${pre ? 'bg-[#D4AF37] shadow-[0_0_10px_rgba(212,175,55,0.6)]' : 'bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.6)]'}`} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-zinc-100">{evento.titulo}</span>
                    <span className={`block text-[11px] ${captacao ? 'text-lime-300' : pre ? 'text-gold-text' : 'text-emerald-300'}`}>
                      {captacao ? (evento.status === 'gravada' ? 'Captação gravada' : 'Captação') : pre ? 'Pré-reserva' : evento.origem === 'google' ? 'Google Agenda' : 'Confirmado'}
                      {evento.horarioInicio ? ` · ${evento.horarioInicio}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-[11px] tabular-nums text-zinc-400">
                    {Number(d)} {MESES_CURTOS[Number(m) - 1]}
                  </span>
                </button>
              </motion.li>
            );
          })
        ) : (
          <li className="rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs text-zinc-400">
            {diaEscolhido ? 'Nenhum compromisso neste dia.' : 'Nenhum compromisso agendado.'}
          </li>
        )}
      </ul>

      <button
        type="button"
        onClick={onOpenAgenda}
        className="mt-4 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] text-xs font-semibold text-zinc-200 transition-colors hover:border-emerald-500/30 hover:bg-emerald-500/10 hover:text-emerald-200"
      >
        Abrir Agenda completa <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    </section>
  );
}
