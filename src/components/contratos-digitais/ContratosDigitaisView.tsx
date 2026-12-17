'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Ban, CheckCircle2, ClipboardCopy, Clock3, ExternalLink, Eye, FilePen, FileSignature, FileText,
  BellRing, MoreVertical, PenLine, Plus, Search, Send, TrendingUp,
} from 'lucide-react';
import type { ContratoCRM } from '@/components/crm-types';
import ModelosContratoEditor from '@/components/contratos-digitais/ModelosContratoEditor';
import { useFecharAoClicarFora } from '@/components/ui/useFecharAoClicarFora';
import { formatarMoeda } from '@/lib/crm-format';
import { linkAssinaturaContrato, linkWhatsAppContrato, whatsappInternacional } from '@/lib/envio-contrato';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import type { ContratoTemplate } from '@/lib/contract-templates';

type FiltroStatus = 'todos' | 'esperando' | 'assinados' | 'cancelados';

function statusDoContrato(contrato: ContratoCRM): Exclude<FiltroStatus, 'todos'> {
  const status = String(contrato.status || '').toLowerCase();
  if (status.includes('cancel')) return 'cancelados';
  if (status === 'assinado') return 'assinados';
  return 'esperando';
}

const SELOS: Record<Exclude<FiltroStatus, 'todos'>, { rotulo: string; classe: string }> = {
  esperando: { rotulo: 'AGUARDANDO', classe: 'bg-superficie text-aviso border border-aviso/40' },
  assinados: { rotulo: 'ASSINADO', classe: 'bg-superficie-suave text-sucesso' },
  cancelados: { rotulo: 'CANCELADO', classe: 'bg-superficie text-alerta border-alerta/40 border' },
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
  onAlterarLembrete,
  onLinkEnviado,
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
  onAlterarLembrete: (id: string, ativo: boolean) => Promise<void>;
  onLinkEnviado: (id: string) => void;
}) {
  const [salvandoLembrete, setSalvandoLembrete] = useState('');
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
      .filter((item) => {
        if (!termo) return true;
        const digitosBusca = numeroDigitos(termo);
        if (digitosBusca.length >= 4 && numeroDigitos(item.clientes?.whatsapp).includes(digitosBusca)) return true;
        return [item.clientes?.nome, item.clientes?.email, item.titulo_projeto, item.tipo_trabalho, item.numero_contrato]
          .some((campo) => String(campo || '').toLowerCase().includes(termo));
      })
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }, [contratos, filtro, busca]);

  function linkDoContrato(contrato: ContratoCRM) {
    return linkAssinaturaContrato(contrato.token_assinatura);
  }

  async function copiarLink(contrato: ContratoCRM) {
    const link = linkDoContrato(contrato);
    if (!link) { onNotificar('Este contrato ainda não tem link de assinatura.', true); return; }
    try {
      await navigator.clipboard.writeText(link);
      if (statusDoContrato(contrato) === 'esperando') onLinkEnviado(contrato.id);
      onNotificar('Link copiado. É só colar na conversa com o cliente.');
    } catch {
      onNotificar('Não foi possível copiar. Abra o link e copie pelo navegador.', true);
    }
  }

  function enviarPorWhatsapp(contrato: ContratoCRM) {
    if (!linkDoContrato(contrato)) { onNotificar('Este contrato ainda não tem link de assinatura.', true); return; }
    const url = linkWhatsAppContrato(contrato.clientes?.whatsapp, contrato.clientes?.nome, contrato.token_assinatura, contrato.numero_contrato);
    if (!url) { onNotificar('O WhatsApp do cliente está vazio ou incompleto. Use "Copiar link" e envie por outro canal, ou corrija o número em Clientes.', true); return; }
    window.open(url, '_blank', 'noopener,noreferrer');
    onLinkEnviado(contrato.id);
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

  async function alternarLembrete(contrato: ContratoCRM) {
    const ativar = !contrato.lembrete_ativo;
    if (ativar && !whatsappInternacional(contrato.clientes?.whatsapp)) {
      onNotificar('Este cliente está sem WhatsApp válido. Corrija o número em Clientes para ligar o lembrete.', true);
      return;
    }
    setSalvandoLembrete(contrato.id);
    try {
      await onAlterarLembrete(contrato.id, ativar);
      onNotificar(ativar
        ? `Lembrete ligado para ${String(contrato.clientes?.nome || 'o cliente').split(/\s+/)[0]}. Se não assinar, ele recebe até 2 lembretes de manhã pelo WhatsApp do QR Code.`
        : 'Lembrete desligado para este contrato.');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível salvar.', true);
    } finally {
      setSalvandoLembrete('');
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <section className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.02em] text-sucesso"><FileSignature className="h-4 w-4" /> Assinatura digital</p>
            <h1 className="text-2xl font-bold tracking-tight text-texto sm:text-3xl">Contratos Digitais</h1>
            <p className="mt-2 max-w-xl text-sm text-texto">Seus modelos, o envio para assinatura e o acompanhamento de cada contrato num lugar só.</p>
          </div>
          <button type="button" onClick={onNovoContrato} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90"><Plus className="h-4 w-4" /> Novo contrato</button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { rotulo: 'Contratos ativos', valor: String(resumo.emCirculacao), nota: 'todos, menos os cancelados', icone: Send, cor: 'text-texto-suave' },
          { rotulo: 'Esperando assinatura', valor: String(resumo.esperando), nota: 'estão com o cliente', icone: Clock3, cor: 'text-aviso' },
          { rotulo: 'Assinados no mês', valor: String(resumo.assinadosNoMes), nota: 'fechados e confirmados', icone: CheckCircle2, cor: 'text-sucesso' },
          { rotulo: 'Taxa de assinatura', valor: `${resumo.taxa}%`, nota: 'voltaram assinados', icone: TrendingUp, cor: 'text-texto-destaque' },
        ].map((item, indice) => {
          const Icone = item.icone;
          return (
            <motion.div key={item.rotulo} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: indice * 0.05, duration: 0.35 }} className="obs-card rounded-2xl border p-4">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave"><Icone className={`h-3.5 w-3.5 ${item.cor}`} /> {item.rotulo}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-texto">{item.valor}</p>
              <p className="mt-0.5 text-xs text-texto-suave">{item.nota}</p>
            </motion.div>
          );
        })}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <button type="button" onClick={() => setEditorAberto(true)} className="group flex items-center gap-4 rounded-2xl border border-linha bg-superficie p-4 text-left transition hover:border-sucesso/40 hover:bg-superficie-suave">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-superficie-suave text-texto-suave"><FileText className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold text-texto">Modelos de contrato</span><span className="mt-0.5 block text-xs text-texto-suave">Textos que se preenchem sozinhos · {templates.length} modelos</span></span>
          <ExternalLink className="h-4 w-4 shrink-0 text-texto-suave transition group-hover:text-texto" />
        </button>
        <button type="button" onClick={() => setAssinaturaAberta((atual) => !atual)} aria-expanded={assinaturaAberta} className="group flex items-center gap-4 rounded-2xl border border-linha bg-superficie p-4 text-left transition hover:border-sucesso/40 hover:bg-superficie-suave">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-destaque/30 text-texto-destaque"><PenLine className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold text-texto">Sua assinatura</span><span className="mt-0.5 block text-xs text-texto-suave">Rubrica automática no final de todo contrato</span></span>
        </button>
      </div>

      <section className="flex items-start gap-4 rounded-2xl border border-linha bg-superficie p-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-superficie-suave text-texto-suave"><BellRing className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-texto">Lembrete automático de assinatura</p>
          <p className="mt-0.5 text-xs text-texto-suave">Toque em <strong className="text-texto">Lembrete</strong> no contrato que merece. Se o cliente não assinar, o CRM manda até 2 lembretes pelo WhatsApp do QR Code: o 1º na manhã seguinte (ou 2 dias depois, se você acabou de enviar o link) e o 2º três dias depois. Sempre entre 9h e 10h.</p>
          <p className="mt-1 text-xs text-texto-suave">O computador que mantém o WhatsApp conectado precisa estar ligado nesse horário. Se não estiver, tenta no dia seguinte.</p>
        </div>
      </section>

      {assinaturaAberta && (
        <section className="obs-card rounded-2xl border p-5">
          <p className="text-sm font-semibold text-texto">Como a CONTRATADA assina</p>
          <p className="mt-1 text-xs text-texto-suave">O nome da sua empresa aparece como rubrica no fim do contrato, na tela do cliente e no PDF. Para mudar o nome, ajuste &quot;Nome da empresa&quot; em Configurações (ou em Contratos Fechados, Meus Templates).</p>
          <div className="mt-4 flex justify-center rounded-xl bg-superficie p-6">
            <div className="text-center">
              <p className="font-[cursive] text-3xl italic text-texto">{rubrica}</p>
              <div className="mx-auto mt-1 h-px w-64 max-w-full bg-linha-forte" />
              <p className="mt-1 text-xs uppercase tracking-[0.02em] text-texto-suave">Contratada</p>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-linha bg-superficie p-4 sm:p-5">
        <div className="flex items-center gap-2"><FilePen className="h-4 w-4 text-sucesso" /><h2 className="text-lg font-bold text-texto">Seus contratos</h2></div>
        <p className="mt-1 text-xs text-texto-suave">Todo contrato que saiu daqui e em que pé está cada um.</p>
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="scrollbar-subtle flex gap-1 overflow-x-auto rounded-xl border border-linha bg-fundo p-1" role="tablist" aria-label="Filtrar contratos">
            {([['todos', 'Todos'], ['esperando', 'Esperando'], ['assinados', 'Assinados'], ['cancelados', 'Cancelados']] as const).map(([chave, rotulo]) => (
              <button key={chave} type="button" role="tab" aria-selected={filtro === chave} onClick={() => setFiltro(chave)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${filtro === chave ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
                {rotulo}<span className={`rounded-full px-1.5 text-xs bg-superficie-suave text-texto`}>{resumo.contagem[chave]}</span>
              </button>
            ))}
          </div>
          <label className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-linha bg-fundo px-3 text-texto-suave"><Search className="h-4 w-4" /><input value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Buscar por cliente, e-mail, serviço ou número" className="w-full bg-transparent text-base text-texto outline-none placeholder:text-texto-suave sm:text-sm" aria-label="Buscar contratos" /></label>
        </div>

        <ul className="mt-4 divide-y divide-linha">
          {lista.map((contrato) => {
            const status = statusDoContrato(contrato);
            return (
              <li key={contrato.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-[2_1_220px]">
                  <p className="truncate font-semibold text-texto">{contrato.clientes?.nome || 'Cliente sem nome'}</p>
                  <p className="truncate text-xs text-texto-suave">{contrato.clientes?.email || contrato.clientes?.whatsapp || 'Sem contato'}</p>
                </div>
                <div className="min-w-0 flex-[1_1_160px]">
                  <p className="truncate text-sm text-texto">{contrato.titulo_projeto || contrato.tipo_trabalho}</p>
                  <p className="text-xs text-texto-suave">{contrato.tipo_trabalho} · {formatarMoeda(contrato.valor_total)}</p>
                </div>
                <div className="flex flex-[1_1_150px] flex-col items-start gap-1">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${SELOS[status].classe}`}>{SELOS[status].rotulo}</span>
                  <span className="text-xs text-texto-suave">{contrato.numero_contrato || 'Sem número'} · {status === 'assinados' ? `assinado em ${dataCurta(contrato.assinado_em)}` : dataCurta(contrato.created_at)}</span>
                  {status === 'esperando' && <SituacaoEnvio contrato={contrato} />}
                </div>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  {status === 'esperando' && (contrato.lembrete_assinatura_qtd || 0) < 2 && <button type="button" role="switch" aria-checked={Boolean(contrato.lembrete_ativo)} disabled={salvandoLembrete === contrato.id} onClick={() => void alternarLembrete(contrato)} title={contrato.lembrete_ativo ? 'Lembrete ligado: toque para desligar' : 'Ligar lembrete automático'} className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition disabled:opacity-60 ${contrato.lembrete_ativo ? 'border-primaria bg-destaque/30 text-texto' : 'border-linha text-texto-suave hover:bg-superficie-suave'}`}><BellRing className="h-3.5 w-3.5" /> {contrato.lembrete_ativo ? 'Lembrete ligado' : 'Lembrete'}</button>}
                  {status === 'esperando' && <button type="button" onClick={() => enviarPorWhatsapp(contrato)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90"><Send className="h-3.5 w-3.5" /> Enviar</button>}
                  <button type="button" onClick={() => onVerContrato(contrato.id)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave"><Eye className="h-3.5 w-3.5" /> Ver</button>
                  {status !== 'cancelados' && <MenuContrato
                    status={status}
                    aoCopiar={() => void copiarLink(contrato)}
                    aoEnviar={() => enviarPorWhatsapp(contrato)}
                    aoAbrirLink={() => { const link = linkDoContrato(contrato); if (link) window.open(link, '_blank', 'noopener,noreferrer'); }}
                    aoEditar={() => onEditarContrato(contrato.id)}
                    aoCancelar={() => setCancelando(contrato)}
                  />}
                </div>
              </li>
            );
          })}
        </ul>
        {!lista.length && (
          <div className="mt-4 rounded-xl border border-dashed border-linha p-8 text-center text-sm text-texto-suave">
            {contratos.length ? 'Nenhum contrato neste filtro.' : 'Você ainda não enviou nenhum contrato. Clique em "Novo contrato" para começar.'}
          </div>
        )}
      </section>

      {cancelando && (
        <JanelaNoTopo>
        <FecharComEsc aoFechar={() => { if (!processando) setCancelando(null); }} />
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-preto/60 p-4" role="dialog" aria-modal="true" aria-labelledby="cancelar-titulo" onClick={(evento) => { if (evento.target === evento.currentTarget && !processando) setCancelando(null); }}>
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-linha bg-superficie p-5 shadow-cartao">
            <h2 id="cancelar-titulo" className="text-lg font-bold text-texto">Cancelar este contrato?</h2>
            <p className="mt-2 text-sm text-texto">{cancelando.clientes?.nome || 'Cliente'} · {cancelando.numero_contrato}. A agenda é liberada e as parcelas pendentes são canceladas. O que já foi recebido continua registrado.</p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => setCancelando(null)} className="min-h-11 flex-1 rounded-xl border border-linha text-sm font-semibold text-texto hover:bg-superficie-suave">Voltar</button>
              <button type="button" disabled={processando} onClick={() => void confirmarCancelamento()} className="min-h-11 flex-1 rounded-xl bg-alerta text-sm font-bold text-sobre-status hover:bg-alerta/90 disabled:opacity-60">{processando ? 'Cancelando...' : 'Sim, cancelar'}</button>
            </div>
          </div>
        </div>
        </JanelaNoTopo>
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
  const item = 'flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-texto hover:bg-superficie-suave';
  const executar = (acao: () => void) => () => { fechar(); acao(); };
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Mais ações do contrato" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((atual) => !atual)} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-linha text-texto hover:bg-superficie-suave"><MoreVertical className="h-4 w-4" /></button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-11 z-30 w-56 rounded-xl border border-linha bg-superficie p-1.5 shadow-cartao">
          {status === 'esperando' && <button type="button" role="menuitem" onClick={executar(aoEditar)} className={item}><FilePen className="h-4 w-4 text-sucesso" /> Editar documento</button>}
          {status !== 'cancelados' && <button type="button" role="menuitem" onClick={executar(aoCopiar)} className={item}><ClipboardCopy className="h-4 w-4 text-texto-suave" /> Copiar link</button>}
          {status === 'esperando' && <button type="button" role="menuitem" onClick={executar(aoEnviar)} className={item}><Send className="h-4 w-4 text-texto-suave" /> Reenviar pelo WhatsApp</button>}
          {status !== 'cancelados' && <button type="button" role="menuitem" onClick={executar(aoAbrirLink)} className={item}><ExternalLink className="h-4 w-4 text-texto-suave" /> {status === 'assinados' ? 'Abrir e baixar PDF' : 'Abrir como o cliente vê'}</button>}
          {status !== 'cancelados' && <button type="button" role="menuitem" onClick={executar(aoCancelar)} className={`${item} text-alerta`}><Ban className="h-4 w-4" /> Cancelar contrato</button>}
        </div>
      )}
    </div>
  );
}

function FecharComEsc({ aoFechar }: { aoFechar: () => void }) {
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => { if (evento.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);
  return null;
}

function SituacaoEnvio({ contrato }: { contrato: ContratoCRM }) {
  const qtd = contrato.lembrete_assinatura_qtd || 0;
  if (qtd >= 2) return <span className="text-xs font-semibold text-alerta">2 lembretes enviados, sem assinatura. Vale ligar para o cliente.</span>;
  if (qtd === 1) return <span className="text-xs text-aviso">1 lembrete enviado em {dataCurta(contrato.lembrete_assinatura_em)}</span>;
  if (contrato.link_enviado_em) return <span className="text-xs text-texto-suave">Link enviado em {dataCurta(contrato.link_enviado_em)}</span>;
  return <span className="text-xs font-semibold text-aviso">Envio ainda não registrado no CRM</span>;
}
