'use client';

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Ban, CheckCircle2, ClipboardCopy, Clock3, ExternalLink, Eye, FilePen, FileSignature, FileText,
  MoreVertical, PenLine, Plus, Search, Send, TrendingUp,
} from 'lucide-react';
import type { ContratoCRM } from '@/components/crm-types';
import ModelosContratoEditor from '@/components/contratos-digitais/ModelosContratoEditor';
import { useFecharAoClicarFora } from '@/components/ui/useFecharAoClicarFora';
import { formatarMoeda } from '@/lib/crm-format';
import type { ContratoTemplate } from '@/lib/contract-templates';

type FiltroStatus = 'todos' | 'esperando' | 'assinados' | 'cancelados';

function statusDoContrato(contrato: ContratoCRM): Exclude<FiltroStatus, 'todos'> {
  const status = String(contrato.status || '').toLowerCase();
  if (status.includes('cancel')) return 'cancelados';
  if (status === 'assinado') return 'assinados';
  return 'esperando';
}

const SELOS: Record<Exclude<FiltroStatus, 'todos'>, { rotulo: string; classe: string }> = {
  esperando: { rotulo: 'AGUARDANDO', classe: 'bg-amber-400/15 text-amber-200' },
  assinados: { rotulo: 'ASSINADO', classe: 'bg-emerald-500/15 text-emerald-300' },
  cancelados: { rotulo: 'CANCELADO', classe: 'bg-rose-500/15 text-rose-300' },
};

function dataCurta(valor?: string | null) {
  if (!valor) return '';
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? '' : data.toLocaleDateString('pt-BR');
}

function numeroDigitos(valor?: string | null) {
  return String(valor || '').replace(/\D/g, '');
}

export default function ContratosDigitaisView({
  contratos,
  templates,
  nomeProdutora,
  onAtualizarTemplates,
  onNotificar,
  onVerContrato,
  onEditarContrato,
  onCancelarContrato,
  onNovoContrato,
}: {
  contratos: ContratoCRM[];
  templates: ContratoTemplate[];
  nomeProdutora: string;
  onAtualizarTemplates: (templates: ContratoTemplate[]) => void;
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onVerContrato: (id: string) => void;
  onEditarContrato: (id: string) => void;
  onCancelarContrato: (contrato: ContratoCRM) => Promise<boolean>;
  onNovoContrato: () => void;
}) {
  const [filtro, setFiltro] = useState<FiltroStatus>('todos');
  const [busca, setBusca] = useState('');
  const [editorAberto, setEditorAberto] = useState(false);
  const [assinaturaAberta, setAssinaturaAberta] = useState(false);
  const [cancelando, setCancelando] = useState<ContratoCRM | null>(null);
  const [processando, setProcessando] = useState(false);

  const resumo = useMemo(() => {
    const agora = new Date();
    const doMes = (valor?: string | null) => {
      if (!valor) return false;
      const data = new Date(valor);
      return data.getFullYear() === agora.getFullYear() && data.getMonth() === agora.getMonth();
    };
    const validos = contratos.filter((item) => statusDoContrato(item) !== 'cancelados');
    const assinados = validos.filter((item) => statusDoContrato(item) === 'assinados');
    return {
      emCirculacao: validos.length,
      esperando: validos.length - assinados.length,
      assinadosNoMes: assinados.filter((item) => doMes(item.assinado_em)).length,
      taxa: validos.length ? Math.round((assinados.length / validos.length) * 100) : 0,
      contagem: {
        todos: contratos.length,
        esperando: contratos.filter((item) => statusDoContrato(item) === 'esperando').length,
        assinados: assinados.length,
        cancelados: contratos.length - validos.length,
      } satisfies Record<FiltroStatus, number>,
    };
  }, [contratos]);

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return contratos
      .filter((item) => filtro === 'todos' || statusDoContrato(item) === filtro)
      .filter((item) => !termo || [item.clientes?.nome, item.clientes?.email, item.titulo_projeto, item.tipo_trabalho, item.numero_contrato]
        .some((campo) => String(campo || '').toLowerCase().includes(termo)))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }, [contratos, filtro, busca]);

  function linkDoContrato(contrato: ContratoCRM) {
    return contrato.token_assinatura ? `${window.location.origin}/fechar/${contrato.token_assinatura}` : '';
  }

  async function copiarLink(contrato: ContratoCRM) {
    const link = linkDoContrato(contrato);
    if (!link) { onNotificar('Este contrato ainda não tem link de assinatura.', true); return; }
    try {
      await navigator.clipboard.writeText(link);
      onNotificar('Link copiado. É só colar na conversa com o cliente.');
    } catch {
      onNotificar('Não foi possível copiar. Abra o link e copie pelo navegador.', true);
    }
  }

  function enviarPorWhatsapp(contrato: ContratoCRM) {
    const link = linkDoContrato(contrato);
    const telefone = numeroDigitos(contrato.clientes?.whatsapp);
    if (!link) { onNotificar('Este contrato ainda não tem link de assinatura.', true); return; }
    if (telefone.length < 10) { onNotificar('O cliente não tem WhatsApp cadastrado. Copie o link e envie por outro canal.', true); return; }
    const primeiroNome = String(contrato.clientes?.nome || '').trim().split(/\s+/)[0] || '';
    const texto = `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! Segue o link para você conferir e assinar o contrato ${contrato.numero_contrato || ''}: ${link}`.replace(/\s+/g, ' ');
    const numero = telefone.startsWith('55') ? telefone : `55${telefone}`;
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  }

  async function confirmarCancelamento() {
    if (!cancelando) return;
    setProcessando(true);
    try {
      if (await onCancelarContrato(cancelando)) setCancelando(null);
    } finally {
      setProcessando(false);
    }
  }

  const rubrica = nomeProdutora.trim() || 'Sua empresa';

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <section className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300"><FileSignature className="h-4 w-4" /> Assinatura digital</p>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Contratos Digitais</h1>
            <p className="mt-2 max-w-xl text-sm text-zinc-300">Seus modelos, o envio para assinatura e o acompanhamento de cada contrato num lugar só.</p>
          </div>
          <button type="button" onClick={onNovoContrato} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-300"><Plus className="h-4 w-4" /> Novo contrato</button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { rotulo: 'Em circulação', valor: String(resumo.emCirculacao), nota: 'aguardando ou já enviados', icone: Send, cor: 'text-sky-300' },
          { rotulo: 'Esperando assinatura', valor: String(resumo.esperando), nota: 'estão com o cliente', icone: Clock3, cor: 'text-amber-300' },
          { rotulo: 'Assinados no mês', valor: String(resumo.assinadosNoMes), nota: 'fechados e confirmados', icone: CheckCircle2, cor: 'text-emerald-300' },
          { rotulo: 'Taxa de assinatura', valor: `${resumo.taxa}%`, nota: 'voltaram assinados', icone: TrendingUp, cor: 'text-gold-text' },
        ].map((item, indice) => {
          const Icone = item.icone;
          return (
            <motion.div key={item.rotulo} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: indice * 0.05, duration: 0.35 }} className="obs-card rounded-2xl border p-4">
              <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400"><Icone className={`h-3.5 w-3.5 ${item.cor}`} /> {item.rotulo}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-white">{item.valor}</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">{item.nota}</p>
            </motion.div>
          );
        })}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <button type="button" onClick={() => setEditorAberto(true)} className="group flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-card p-4 text-left transition hover:border-emerald-400/40 hover:bg-elevated">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/10 text-emerald-300"><FileText className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold text-white">Modelos de contrato</span><span className="mt-0.5 block text-xs text-zinc-400">Textos que se preenchem sozinhos · {templates.length} modelos</span></span>
          <ExternalLink className="h-4 w-4 shrink-0 text-zinc-500 transition group-hover:text-white" />
        </button>
        <button type="button" onClick={() => setAssinaturaAberta((atual) => !atual)} aria-expanded={assinaturaAberta} className="group flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-card p-4 text-left transition hover:border-emerald-400/40 hover:bg-elevated">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gold-text/10 text-gold-text"><PenLine className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold text-white">Sua assinatura</span><span className="mt-0.5 block text-xs text-zinc-400">Rubrica automática no final de todo contrato</span></span>
        </button>
      </div>

      {assinaturaAberta && (
        <section className="obs-card rounded-2xl border p-5">
          <p className="text-sm font-semibold text-white">Como a CONTRATADA assina</p>
          <p className="mt-1 text-xs text-zinc-400">O nome da sua empresa aparece como rubrica no fim do contrato, na tela do cliente e no PDF. Para mudar o nome, ajuste &quot;Nome da produtora&quot; em Contratos Fechados, Meus Templates.</p>
          <div className="mt-4 flex justify-center rounded-xl bg-white p-6">
            <div className="text-center">
              <p className="font-[cursive] text-3xl italic text-slate-800">{rubrica}</p>
              <div className="mx-auto mt-1 h-px w-64 max-w-full bg-slate-400" />
              <p className="mt-1 text-[10px] uppercase tracking-wider text-slate-500">Contratada</p>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-white/[0.08] bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2"><FilePen className="h-4 w-4 text-emerald-300" /><h2 className="text-lg font-bold text-white">Seus contratos</h2></div>
        <p className="mt-1 text-xs text-zinc-400">Todo contrato que saiu daqui e em que pé está cada um.</p>
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="scrollbar-subtle flex gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-obsidian/60 p-1" role="tablist" aria-label="Filtrar contratos">
            {([['todos', 'Todos'], ['esperando', 'Esperando'], ['assinados', 'Assinados'], ['cancelados', 'Cancelados']] as const).map(([chave, rotulo]) => (
              <button key={chave} type="button" role="tab" aria-selected={filtro === chave} onClick={() => setFiltro(chave)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${filtro === chave ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-400 hover:text-white'}`}>
                {rotulo}<span className={`rounded-full px-1.5 text-[10px] ${filtro === chave ? 'bg-black/15' : 'bg-white/[0.06]'}`}>{resumo.contagem[chave]}</span>
              </button>
            ))}
          </div>
          <label className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-white/[0.1] bg-obsidian px-3 text-zinc-400"><Search className="h-4 w-4" /><input value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Buscar por cliente, e-mail, serviço ou número" className="w-full bg-transparent text-base text-white outline-none placeholder:text-zinc-500 sm:text-sm" aria-label="Buscar contratos" /></label>
        </div>

        <ul className="mt-4 divide-y divide-white/[0.06]">
          {lista.map((contrato) => {
            const status = statusDoContrato(contrato);
            return (
              <li key={contrato.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-[2_1_220px]">
                  <p className="truncate font-semibold text-white">{contrato.clientes?.nome || 'Cliente sem nome'}</p>
                  <p className="truncate text-xs text-zinc-400">{contrato.clientes?.email || contrato.clientes?.whatsapp || 'Sem contato'}</p>
                </div>
                <div className="min-w-0 flex-[1_1_160px]">
                  <p className="truncate text-sm text-zinc-200">{contrato.titulo_projeto || contrato.tipo_trabalho}</p>
                  <p className="text-xs text-zinc-500">{contrato.tipo_trabalho} · {formatarMoeda(contrato.valor_total)}</p>
                </div>
                <div className="flex flex-[1_1_150px] flex-col items-start gap-1">
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${SELOS[status].classe}`}>{SELOS[status].rotulo}</span>
                  <span className="text-[11px] text-zinc-500">{contrato.numero_contrato || 'Sem número'} · {status === 'assinados' ? `assinado em ${dataCurta(contrato.assinado_em)}` : dataCurta(contrato.created_at)}</span>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {status === 'esperando' && <button type="button" onClick={() => enviarPorWhatsapp(contrato)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 hover:bg-emerald-400"><Send className="h-3.5 w-3.5" /> Enviar</button>}
                  <button type="button" onClick={() => onVerContrato(contrato.id)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 hover:bg-elevated"><Eye className="h-3.5 w-3.5" /> Ver</button>
                  <MenuContrato
                    status={status}
                    aoCopiar={() => void copiarLink(contrato)}
                    aoEnviar={() => enviarPorWhatsapp(contrato)}
                    aoAbrirLink={() => { const link = linkDoContrato(contrato); if (link) window.open(link, '_blank', 'noopener,noreferrer'); }}
                    aoEditar={() => onEditarContrato(contrato.id)}
                    aoCancelar={() => setCancelando(contrato)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {!lista.length && (
          <div className="mt-4 rounded-xl border border-dashed border-white/[0.12] p-8 text-center text-sm text-zinc-400">
            {contratos.length ? 'Nenhum contrato neste filtro.' : 'Você ainda não enviou nenhum contrato. Clique em "Novo contrato" para começar.'}
          </div>
        )}
      </section>

      {cancelando && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="cancelar-titulo">
          <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-card p-5 shadow-2xl">
            <h2 id="cancelar-titulo" className="text-lg font-bold text-white">Cancelar este contrato?</h2>
            <p className="mt-2 text-sm text-zinc-300">{cancelando.clientes?.nome || 'Cliente'} · {cancelando.numero_contrato}. A agenda é liberada e as parcelas pendentes são canceladas. O que já foi recebido continua registrado.</p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => setCancelando(null)} className="min-h-11 flex-1 rounded-xl border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:bg-elevated">Voltar</button>
              <button type="button" disabled={processando} onClick={() => void confirmarCancelamento()} className="min-h-11 flex-1 rounded-xl bg-rose-500 text-sm font-bold text-white hover:bg-rose-400 disabled:opacity-60">{processando ? 'Cancelando...' : 'Sim, cancelar'}</button>
            </div>
          </div>
        </div>
      )}

      {editorAberto && (
        <ModelosContratoEditor templates={templates} onAtualizar={onAtualizarTemplates} onNotificar={onNotificar} onFechar={() => setEditorAberto(false)} />
      )}
    </div>
  );
}

function MenuContrato({
  status, aoCopiar, aoEnviar, aoAbrirLink, aoEditar, aoCancelar,
}: {
  status: Exclude<FiltroStatus, 'todos'>;
  aoCopiar: () => void;
  aoEnviar: () => void;
  aoAbrirLink: () => void;
  aoEditar: () => void;
  aoCancelar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const fechar = () => setAberto(false);
  const ref = useFecharAoClicarFora<HTMLDivElement>(aberto, fechar);
  const item = 'flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-zinc-200 hover:bg-white/[0.06]';
  const executar = (acao: () => void) => () => { fechar(); acao(); };
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Mais ações do contrato" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((atual) => !atual)} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.12] text-zinc-300 hover:bg-elevated"><MoreVertical className="h-4 w-4" /></button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-11 z-30 w-56 rounded-xl border border-white/[0.12] bg-card p-1.5 shadow-2xl">
          {status === 'esperando' && <button type="button" role="menuitem" onClick={executar(aoEditar)} className={item}><FilePen className="h-4 w-4 text-emerald-300" /> Editar documento</button>}
          <button type="button" role="menuitem" onClick={executar(aoCopiar)} className={item}><ClipboardCopy className="h-4 w-4 text-zinc-400" /> Copiar link</button>
          {status === 'esperando' && <button type="button" role="menuitem" onClick={executar(aoEnviar)} className={item}><Send className="h-4 w-4 text-zinc-400" /> Reenviar pelo WhatsApp</button>}
          <button type="button" role="menuitem" onClick={executar(aoAbrirLink)} className={item}><ExternalLink className="h-4 w-4 text-zinc-400" /> {status === 'assinados' ? 'Abrir e baixar PDF' : 'Abrir como o cliente vê'}</button>
          {status !== 'cancelados' && <button type="button" role="menuitem" onClick={executar(aoCancelar)} className={`${item} text-rose-300`}><Ban className="h-4 w-4" /> Cancelar contrato</button>}
        </div>
      )}
    </div>
  );
}
