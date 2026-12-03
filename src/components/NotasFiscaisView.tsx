'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, ExternalLink, FileText, Receipt, Trash2 } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { dataLocalHoje, formatarDataLocal, formatarMoeda } from '@/lib/crm-format';
import { cancelarNotaFiscal, excluirNotaFiscal, listarNotasFiscais, registrarNotaFiscal, type NotaFiscalCRM } from '@/lib/notas-fiscais';
import type { ContratoCRM } from '@/components/crm-types';

const PORTAL_NFSE = 'https://www.nfse.gov.br/EmissorNacional';
const campo = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-elevated px-3 text-sm text-zinc-100 outline-none focus:border-emerald-400/60';

type Filtro = 'sem' | 'emitidas' | 'todas';

function cancelado(status: string) {
  return /cancel|exclu/i.test(status);
}

export default function NotasFiscaisView({ contratos, onNotificar }: { contratos: ContratoCRM[]; onNotificar: (mensagem: string, erro?: boolean) => void }) {
  const [notas, setNotas] = useState<NotaFiscalCRM[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>('sem');
  const [busca, setBusca] = useState('');
  const [emitindo, setEmitindo] = useState<ContratoCRM | null>(null);

  useEffect(() => {
    let ativo = true;
    void listarNotasFiscais()
      .then((lista) => { if (ativo) { setNotas(lista); setCarregado(true); } })
      .catch(() => { if (ativo) setCarregado(true); });
    return () => { ativo = false; };
  }, []);

  const ativos = useMemo(() => contratos.filter((c) => !cancelado(c.status)), [contratos]);
  const notaDoContrato = (id: string) => notas.find((n) => n.contrato_id === id && n.status === 'emitida');
  const semNota = ativos.filter((c) => !notaDoContrato(c.id));
  const valorSemNota = semNota.reduce((s, c) => s + (Number(c.valor_total) || 0), 0);
  const emitidas = ativos.filter((c) => notaDoContrato(c.id));

  const lista = (() => {
    const base = filtro === 'sem' ? semNota : filtro === 'emitidas' ? emitidas : ativos;
    const termo = busca.trim().toLowerCase();
    return base.filter((c) => !termo || [c.clientes?.nome, c.titulo_projeto, c.numero_contrato].some((v) => String(v || '').toLowerCase().includes(termo)));
  })();

  return (
    <div className="space-y-5">
      <header className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-300">Fiscal</p>
        <h1 className="mt-1 text-2xl font-bold text-zinc-50">Notas Fiscais</h1>
        <p className="mt-1 text-sm text-zinc-400">Veja quais contratos ainda estão sem nota e guarde número e PDF de cada uma.</p>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className={`rounded-xl border p-3 ${semNota.length ? 'border-amber-400/40 bg-amber-400/10' : 'border-white/[0.08] bg-white/[0.03]'}`}><p className={`text-xl font-bold ${semNota.length ? 'text-amber-200' : 'text-zinc-50'}`}>{semNota.length}</p><p className="text-[11px] text-zinc-400">Sem nota</p></div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"><p className="text-xl font-bold text-zinc-50">{emitidas.length}</p><p className="text-[11px] text-zinc-400">Com nota</p></div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3"><p className="text-base font-bold text-zinc-50 sm:text-xl">{formatarMoeda(valorSemNota)}</p><p className="text-[11px] text-zinc-400">Falta emitir</p></div>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {([['sem', `Sem nota (${semNota.length})`], ['emitidas', `Com nota (${emitidas.length})`], ['todas', `Todos (${ativos.length})`]] as const).map(([id, rotulo]) => (
          <button key={id} type="button" onClick={() => setFiltro(id)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${filtro === id ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200' : 'border-white/[0.12] text-zinc-300'}`}>{rotulo}</button>
        ))}
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente ou contrato..." className={`${campo} min-w-[200px] flex-1`} />
      </div>

      {!carregado && <p className="text-sm text-zinc-500">Carregando...</p>}
      <div className="space-y-2.5">
        {carregado && lista.length === 0 && <p className="rounded-xl border border-dashed border-white/[0.12] p-8 text-center text-sm text-zinc-400">{filtro === 'sem' ? 'Todos os contratos já têm nota.' : 'Nenhum contrato aqui.'}</p>}
        {lista.map((c) => {
          const nota = notaDoContrato(c.id);
          return (
            <div key={c.id} className="obs-card flex flex-wrap items-center gap-3 rounded-xl p-3 sm:p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-zinc-50">{c.clientes?.nome || c.titulo_projeto}</p>
                <p className="text-xs text-zinc-400">{[c.numero_contrato, c.titulo_projeto, formatarMoeda(c.valor_total)].filter(Boolean).join(' · ')}</p>
              </div>
              {nota ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">Nota {nota.numero || ''} · {formatarDataLocal(nota.data_emissao)}</span>
                  {nota.link_pdf && <a href={nota.link_pdf} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200"><FileText className="h-3.5 w-3.5" /> PDF</a>}
                  <button type="button" onClick={async () => { try { const n = await cancelarNotaFiscal(nota.id); setNotas((a) => a.map((i) => (i.id === n.id ? n : i))); onNotificar('Nota marcada como cancelada.'); } catch (e) { onNotificar(e instanceof Error ? e.message : 'Erro ao cancelar.', true); } }} className="min-h-10 rounded-lg px-3 text-xs text-zinc-400 hover:text-rose-300">Cancelar nota</button>
                </div>
              ) : (
                <button type="button" onClick={() => setEmitindo(c)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-black hover:bg-emerald-400"><Receipt className="h-4 w-4" /> Emitir nota</button>
              )}
            </div>
          );
        })}
      </div>

      {emitindo && <EmitirNota contrato={emitindo} onFechar={() => setEmitindo(null)} onRegistrada={(n) => { setNotas((a) => [n, ...a]); setEmitindo(null); onNotificar('Nota registrada.'); }} onErro={(m) => onNotificar(m, true)} />}
      {notas.some((n) => n.status === 'cancelada') && (
        <section className="obs-card rounded-2xl p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">Notas canceladas</p>
          {notas.filter((n) => n.status === 'cancelada').map((n) => (
            <div key={n.id} className="flex items-center justify-between gap-2 py-1.5 text-sm text-zinc-300">
              <span>Nota {n.numero || '—'} · {formatarMoeda(n.valor)}</span>
              <button type="button" aria-label="Remover registro" onClick={async () => { try { await excluirNotaFiscal(n.id); setNotas((a) => a.filter((i) => i.id !== n.id)); } catch (e) { onNotificar(e instanceof Error ? e.message : 'Erro ao remover.', true); } }} className="text-zinc-500 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function Copiavel({ rotulo, valor }: { rotulo: string; valor: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] uppercase tracking-wider text-zinc-500">{rotulo}</p>
        <p className="break-words text-sm text-zinc-100">{valor || '—'}</p>
      </div>
      <button type="button" disabled={!valor} aria-label={`Copiar ${rotulo}`} onClick={() => { void navigator.clipboard?.writeText(valor).then(() => { setOk(true); window.setTimeout(() => setOk(false), 1500); }).catch(() => undefined); }} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.12] text-zinc-300 disabled:opacity-30">
        {ok ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

function EmitirNota({ contrato, onFechar, onRegistrada, onErro }: { contrato: ContratoCRM; onFechar: () => void; onRegistrada: (n: NotaFiscalCRM) => void; onErro: (m: string) => void }) {
  const cli = contrato.clientes;
  const descricao = `Prestação de serviços de ${contrato.tipo_trabalho || 'fotografia e filmagem'}${contrato.titulo_projeto ? ` — ${contrato.titulo_projeto}` : ''}${contrato.data_evento ? `, evento em ${formatarDataLocal(contrato.data_evento)}` : ''}${contrato.numero_contrato ? `, conforme contrato ${contrato.numero_contrato}` : ''}.`;
  const [numero, setNumero] = useState('');
  const [data, setData] = useState(dataLocalHoje());
  const [link, setLink] = useState('');
  const [salvando, setSalvando] = useState(false);
  const falta = !numero.trim() ? 'Falta o número da nota' : '';

  async function registrar(e: FormEvent) {
    e.preventDefault();
    if (falta) return;
    setSalvando(true);
    try {
      onRegistrada(await registrarNotaFiscal({ contrato_id: contrato.id, numero, data_emissao: data, valor: Number(contrato.valor_total) || 0, link_pdf: link }));
    } catch (erro) { onErro(erro instanceof Error ? erro.message : 'Não foi possível registrar.'); setSalvando(false); }
  }

  return (
    <ObsidianModal open onClose={onFechar} title="Emitir nota fiscal" description={`${cli?.nome || contrato.titulo_projeto} · ${formatarMoeda(contrato.valor_total)}`} widthClassName="sm:max-w-xl">
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">1. Copie os dados e emita no portal</p>
          <div className="space-y-1.5">
            <Copiavel rotulo="Nome do cliente" valor={cli?.nome || ''} />
            <Copiavel rotulo="CPF ou CNPJ" valor={cli?.cpf || ''} />
            <Copiavel rotulo="E-mail" valor={cli?.email || ''} />
            <Copiavel rotulo="Endereço" valor={[cli?.endereco, cli?.cep && `CEP ${cli.cep}`].filter(Boolean).join(' · ')} />
            <Copiavel rotulo="Valor" valor={String(Number(contrato.valor_total) || 0).replace('.', ',')} />
            <Copiavel rotulo="Descrição do serviço" valor={descricao} />
          </div>
          <a href={PORTAL_NFSE} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 text-sm font-semibold text-emerald-200"><ExternalLink className="h-4 w-4" /> Abrir o emissor nacional (gov.br)</a>
        </div>
        <form onSubmit={registrar} className="space-y-3 border-t border-white/[0.08] pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">2. Depois de emitir, registre aqui</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm text-zinc-300">Número da nota <span className="text-rose-400">*</span><input value={numero} onChange={(e) => setNumero(e.target.value)} className={`${campo} mt-1`} /></label>
            <label className="block text-sm text-zinc-300">Data de emissão<input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${campo} mt-1`} /></label>
          </div>
          <label className="block text-sm text-zinc-300">Link do PDF (opcional)<input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link no Drive ou na pasta do cliente" className={`${campo} mt-1`} /></label>
          <p className="text-xs text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
          <button type="submit" disabled={Boolean(falta) || salvando} className="min-h-12 w-full rounded-xl bg-emerald-500 text-sm font-bold text-black disabled:bg-white/10 disabled:text-zinc-400">{falta || (salvando ? 'Salvando...' : 'Registrar nota emitida')}</button>
        </form>
      </div>
    </ObsidianModal>
  );
}
