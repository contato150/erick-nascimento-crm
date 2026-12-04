'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { createClient } from '@/lib/supabase/client';

interface EntregaResumo {
  id: string;
  titulo: string;
  cliente_nome: string;
  status: string;
  prazo: string | null;
  data_publicacao: string | null;
  etapa_kanban: string;
  created_at: string | null;
}

interface Props {
  onAbrirProjetos: () => void;
}

const FECHADAS = ['publicado', 'aprovado'];

function dataLocal(agora: Date) {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
}

function formatarDia(dia: string) {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

function formatarReais(valor: number) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Resumo de Projetos na tela Início: some sozinho se o recurso ainda não foi criado no banco.
export default function ResumoProjetosInicio({ onAbrirProjetos }: Props) {
  const [supabase] = useState(() => createClient());
  const [hoje, setHoje] = useState('');
  const [entregas, setEntregas] = useState<EntregaResumo[]>([]);
  const [mensais, setMensais] = useState({ clientes: 0, valor: 0 });
  const [disponivel, setDisponivel] = useState(true);

  useEffect(() => {
    let ativo = true;
    const timer = setTimeout(() => {
      setHoje(dataLocal(new Date()));
      void (async () => {
        const [ent, srv] = await Promise.all([
          supabase.from('entregas').select('id,titulo,cliente_nome,status,prazo,data_publicacao,etapa_kanban,created_at').order('created_at', { ascending: false }).limit(300),
          supabase.from('servicos_recorrentes').select('valor_mensal').eq('ativo', true),
        ]);
        if (!ativo) return;
        if (ent.error) { setDisponivel(false); return; }
        setEntregas((ent.data as EntregaResumo[]) || []);
        const lista = (srv.data as { valor_mensal: number }[] | null) || [];
        setMensais({ clientes: lista.length, valor: lista.reduce((soma, item) => soma + Number(item.valor_mensal || 0), 0) });
      })();
    }, 0);
    return () => { ativo = false; clearTimeout(timer); };
  }, [supabase]);

  const resumo = useMemo(() => {
    if (!hoje) return null;
    const mes = hoje.slice(0, 7);
    const prazoDe = (e: EntregaResumo) => e.data_publicacao || e.prazo || '';
    const abertas = entregas.filter((e) => e.status !== 'publicado' && e.etapa_kanban !== 'Entregue' && e.etapa_kanban !== 'Publicado');
    const atrasadas = abertas.filter((e) => prazoDe(e) && prazoDe(e) < hoje);
    const aguardando = entregas.filter((e) => e.status === 'aguardando_cliente');
    const ajuste = entregas.filter((e) => e.status === 'ajuste_solicitado');
    const entreguesMes = entregas.filter((e) => (FECHADAS.includes(e.status) || e.etapa_kanban === 'Entregue') && (prazoDe(e) || e.created_at || '').startsWith(mes)).length;
    const proximas = abertas
      .filter((e) => prazoDe(e))
      .sort((a, b) => prazoDe(a).localeCompare(prazoDe(b)))
      .slice(0, 4);
    return { atrasadas: atrasadas.length, aguardando: aguardando.length, ajuste: ajuste.length, entreguesMes, proximas, prazoDe };
  }, [entregas, hoje]);

  if (!disponivel) return null;

  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="obs-card rounded-2xl border p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Projetos</p>
          <h2 className="mt-0.5 text-base font-semibold text-zinc-50">Entregas e clientes mensais</h2>
        </div>
        <button type="button" onClick={onAbrirProjetos} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/20">Abrir Projetos</button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className={`rounded-xl border p-3 ${resumo?.atrasadas ? 'border-rose-400/40 bg-rose-500/10' : 'border-white/[0.08] bg-white/[0.03]'}`}>
          <p className={`text-xl font-bold ${resumo?.atrasadas ? 'text-rose-300' : 'text-zinc-50'}`}>{resumo?.atrasadas ?? 0}</p>
          <p className="text-[11px] text-zinc-400">Atrasadas</p>
        </div>
        <div className={`rounded-xl border p-3 ${resumo?.aguardando ? 'border-amber-400/40 bg-amber-500/10' : 'border-white/[0.08] bg-white/[0.03]'}`}>
          <p className={`text-xl font-bold ${resumo?.aguardando ? 'text-amber-200' : 'text-zinc-50'}`}>{resumo?.aguardando ?? 0}</p>
          <p className="text-[11px] text-zinc-400">Aguardando cliente</p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
          <p className="text-xl font-bold text-emerald-300">{resumo?.entreguesMes ?? 0}</p>
          <p className="text-[11px] text-zinc-400">Entregues no mês</p>
        </div>
      </div>

      {Boolean(resumo?.ajuste) && (
        <button type="button" onClick={onAbrirProjetos} className="mt-3 flex min-h-11 w-full items-center justify-between rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 text-left text-sm text-rose-200 hover:bg-rose-500/15">
          <span>{resumo?.ajuste} {resumo?.ajuste === 1 ? 'cliente pediu ajuste' : 'clientes pediram ajuste'}</span>
          <span className="text-xs font-semibold">Ver</span>
        </button>
      )}

      {mensais.clientes > 0 && (
        <p className="mt-3 rounded-lg bg-white/[0.03] px-3 py-2.5 text-sm text-zinc-300">
          <span className="font-semibold text-zinc-50">{mensais.clientes}</span> {mensais.clientes === 1 ? 'cliente mensal' : 'clientes mensais'} · <span className="font-semibold text-emerald-300">{formatarReais(mensais.valor)}</span> por mês
        </p>
      )}

      <div className="mt-3 space-y-1.5">
        {resumo?.proximas.map((e) => (
          <button key={e.id} type="button" onClick={onAbrirProjetos} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 text-left text-sm hover:bg-white/[0.06]">
            <span className="min-w-0 truncate text-zinc-100">{e.titulo} <span className="text-zinc-500">· {e.cliente_nome}</span></span>
            <span className={`shrink-0 text-xs font-semibold ${resumo.prazoDe(e) < hoje ? 'text-rose-300' : 'text-amber-200'}`}>{formatarDia(resumo.prazoDe(e))}</span>
          </button>
        ))}
        {resumo && !resumo.proximas.length && (
          <p className="py-3 text-center text-sm text-zinc-400">Nenhuma entrega com data. Crie uma em Projetos para acompanhar aqui.</p>
        )}
      </div>
    </motion.section>
  );
}
