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
          <p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">Projetos</p>
          <h2 className="mt-0.5 text-base font-semibold text-texto">Entregas e clientes mensais</h2>
        </div>
        <button type="button" onClick={onAbrirProjetos} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-linha bg-superficie px-3.5 text-sm font-semibold text-sucesso hover:bg-superficie-suave">Abrir Projetos</button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className={`rounded-xl border p-3 ${resumo?.atrasadas ? 'border-alerta/40 bg-superficie' : 'border-linha bg-superficie-suave'}`}>
          <p className={`text-xl font-bold ${resumo?.atrasadas ? 'text-alerta' : 'text-texto'}`}>{resumo?.atrasadas ?? 0}</p>
          <p className="text-xs text-texto-suave">Atrasadas</p>
        </div>
        <div className={`rounded-xl border p-3 ${resumo?.aguardando ? 'border-aviso/40 bg-superficie' : 'border-linha bg-superficie-suave'}`}>
          <p className={`text-xl font-bold ${resumo?.aguardando ? 'text-aviso' : 'text-texto'}`}>{resumo?.aguardando ?? 0}</p>
          <p className="text-xs text-texto-suave">Aguardando cliente</p>
        </div>
        <div className="rounded-xl border border-linha bg-superficie p-3">
          <p className="text-xl font-bold text-sucesso">{resumo?.entreguesMes ?? 0}</p>
          <p className="text-xs text-texto-suave">Entregues no mês</p>
        </div>
      </div>

      {Boolean(resumo?.ajuste) && (
        <button type="button" onClick={onAbrirProjetos} className="mt-3 flex min-h-11 w-full items-center justify-between rounded-lg border border-alerta/40 bg-superficie px-3 text-left text-sm text-alerta hover:bg-superficie-suave">
          <span>{resumo?.ajuste} {resumo?.ajuste === 1 ? 'cliente pediu ajuste' : 'clientes pediram ajuste'}</span>
          <span className="text-xs font-semibold">Ver</span>
        </button>
      )}

      {mensais.clientes > 0 && (
        <p className="mt-3 rounded-lg bg-superficie-suave px-3 py-2.5 text-sm text-texto">
          <span className="font-semibold text-texto">{mensais.clientes}</span> {mensais.clientes === 1 ? 'cliente mensal' : 'clientes mensais'} · <span className="font-semibold text-sucesso">{formatarReais(mensais.valor)}</span> por mês
        </p>
      )}

      <div className="mt-3 space-y-1.5">
        {resumo?.proximas.map((e) => (
          <button key={e.id} type="button" onClick={onAbrirProjetos} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-superficie-suave px-3 text-left text-sm hover:bg-linha/50">
            <span className="min-w-0 truncate text-texto">{e.titulo} <span className="text-texto-suave">· {e.cliente_nome}</span></span>
            <span className={`shrink-0 text-xs font-semibold ${resumo.prazoDe(e) < hoje ? 'text-alerta' : 'text-aviso'}`}>{formatarDia(resumo.prazoDe(e))}</span>
          </button>
        ))}
        {resumo && !resumo.proximas.length && (
          <p className="py-3 text-center text-sm text-texto-suave">Nenhuma entrega com data. Crie uma em Projetos para acompanhar aqui.</p>
        )}
      </div>
    </motion.section>
  );
}
