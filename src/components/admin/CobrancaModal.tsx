'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CircleAlert, ExternalLink, Loader2, Receipt, X } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { formatarMoeda } from '@/lib/crm-format';
import { NOMES_PLANOS, ehPlanoPago, type Conta } from '@/components/admin/tipos';

// Cobrança automática de uma conta pelo Asaas: ativar, ver faturas, cancelar.

interface Fatura { id: string; valor: number | null; vencimento: string | null; status: string; forma: string | null; link: string | null; pago_em: string | null }
interface Estado { asaasLigado: boolean; sandbox: boolean; ativa: boolean; ativaEm: string | null; faturas: Fatura[] }

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';

export const STATUS_FATURA: Record<string, { texto: string; cor: string }> = {
  PENDING: { texto: 'Aguardando pagamento', cor: 'bg-amber-400/15 text-amber-200' },
  OVERDUE: { texto: 'Vencida', cor: 'bg-rose-500/15 text-rose-300' },
  RECEIVED: { texto: 'Paga', cor: 'bg-emerald-500/15 text-emerald-200' },
  CONFIRMED: { texto: 'Paga', cor: 'bg-emerald-500/15 text-emerald-200' },
  RECEIVED_IN_CASH: { texto: 'Paga (em dinheiro)', cor: 'bg-emerald-500/15 text-emerald-200' },
  REFUNDED: { texto: 'Estornada', cor: 'bg-white/[0.06] text-zinc-400' },
  DELETED: { texto: 'Cancelada', cor: 'bg-white/[0.06] text-zinc-500' },
};

export function dataBr(valor: string | null) {
  if (!valor) return '';
  const [ano, mes, dia] = valor.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

export default function CobrancaModal({ conta, onFechar, onFeito, onPrecisaCodigo }: {
  conta: Conta;
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
  onPrecisaCodigo?: (mensagem?: string) => void;
}) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [documento, setDocumento] = useState('');
  const [nome, setNome] = useState(conta.nomeEstudio || '');
  const [motivo, setMotivo] = useState('');
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const resposta = await fetch(`/api/admin/cobranca?user_id=${encodeURIComponent(conta.id)}`, { cache: 'no-store' });
    const dados = (await resposta.json().catch(() => ({}))) as Partial<Estado> & { ok?: boolean; error?: string; codigo?: string };
    if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo?.(dados.error);
    if (!resposta.ok || !dados.ok) return setErro(dados.error || 'Não foi possível carregar.');
    setEstado({ asaasLigado: Boolean(dados.asaasLigado), sandbox: Boolean(dados.sandbox), ativa: Boolean(dados.ativa), ativaEm: dados.ativaEm || null, faturas: dados.faturas || [] });
  }, [conta.id, onPrecisaCodigo]);

  useEffect(() => {
    let ativo = true;
    void (async () => { if (ativo) await carregar(); })();
    return () => { ativo = false; };
  }, [carregar]);

  const planoPronto = ehPlanoPago(conta.plano) && Boolean(conta.planoValor) && Boolean(conta.planoVencimento);
  const docLimpo = documento.replace(/\D/g, '');
  const docOk = docLimpo.length === 11 || docLimpo.length === 14;
  const ativando = Boolean(estado && !estado.ativa);
  const pronto = motivo.trim().length >= 5 && (ativando ? docOk && planoPronto : confirmarCancelar);
  const falta = [
    ativando && !planoPronto && 'definir em "Plano" um plano pago, o valor e o vencimento',
    ativando && !docOk && 'o CPF ou CNPJ',
    motivo.trim().length < 5 && 'o motivo (pelo menos 5 letras)',
    !ativando && !confirmarCancelar && 'marcar a confirmação',
  ].filter(Boolean).join(', ');

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!pronto || !estado) return;
    setErro('');
    setOcupado(true);
    try {
      const resposta = await fetch('/api/admin/cobranca', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ativando
          ? { acao: 'ativar', user_id: conta.id, cpf_cnpj: docLimpo, nome, motivo }
          : { acao: 'cancelar', user_id: conta.id, motivo }),
      });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; codigo?: string };
      if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo?.(dados.error);
      if (!resposta.ok || !dados.ok) throw new Error(dados.error || 'Não foi possível salvar.');
      onFeito(ativando
        ? `Cobrança automática ativada para ${conta.nomeEstudio || conta.email}. O Asaas manda a fatura por e-mail antes de cada vencimento.`
        : `Cobrança automática de ${conta.nomeEstudio || conta.email} cancelada.`);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <JanelaNoTopo>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="presentation" onClick={onFechar}>
        <form role="dialog" aria-modal="true" aria-labelledby="cobranca-titulo" onClick={(e) => e.stopPropagation()} onSubmit={enviar}
          className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-card p-5 sm:rounded-3xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="cobranca-titulo" className="flex items-center gap-2 text-lg font-bold text-white"><Receipt className="h-5 w-5 text-gold-text" /> Cobrança automática</h2>
              <p className="truncate text-xs text-zinc-400">{conta.nomeEstudio || conta.email} · {NOMES_PLANOS[conta.plano || 'sem_plano']}{conta.planoValor ? ` · ${formatarMoeda(conta.planoValor)}/mês` : ''}</p>
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.05]"><X className="h-4 w-4" /></button>
          </div>

          {!estado && !erro && <p className="mt-4 flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>}

          {estado && !estado.asaasLigado && (
            <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">O Asaas ainda não está ligado. Falta colocar a chave do Asaas na Vercel. Enquanto isso, continue marcando os pagamentos em &quot;Plano&quot;.</p>
          )}
          {estado?.sandbox && <p className="mt-3 rounded-xl bg-sky-400/10 p-2 text-xs text-sky-200">Modo de teste do Asaas: nenhuma cobrança é de verdade.</p>}

          {estado?.asaasLigado && (
            <>
              {estado.ativa ? (
                <p className="mt-4 text-sm text-zinc-300">A cobrança está <strong className="text-emerald-200">ativa</strong>{estado.ativaEm ? ` desde ${dataBr(estado.ativaEm)}` : ''}. Todo mês o Asaas gera a fatura e manda para o cliente, que paga por Pix, boleto ou cartão. Quando ele paga, o CRM marca como &quot;Em dia&quot; sozinho.</p>
              ) : (
                <p className="mt-4 text-sm text-zinc-300">Todo mês o Asaas gera a fatura no valor do plano e manda para o e-mail do cliente, que paga por Pix, boleto ou cartão. Quando ele paga, o CRM marca como &quot;Em dia&quot; sozinho.</p>
              )}

              <p className="mt-3 text-[11px] text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
              {ativando && (
                <>
                  {!planoPronto && <p className="mt-2 rounded-xl bg-amber-400/10 p-3 text-xs text-amber-100">Antes, defina em &quot;Plano&quot;: um plano pago (Básico, Pro ou Personalizado), o valor e a data do próximo vencimento. A primeira fatura vence nessa data.</p>}
                  <label className="mt-2 block">
                    <span className="mb-1.5 block text-xs font-medium text-zinc-300">Nome de quem paga</span>
                    <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} placeholder="Nome do estúdio ou da pessoa" className={INPUT} />
                  </label>
                  <label className="mt-3 block">
                    <span className="mb-1.5 block text-xs font-medium text-zinc-300">CPF ou CNPJ de quem paga <span className="text-rose-400" aria-hidden="true">*</span></span>
                    <input value={documento} onChange={(e) => setDocumento(e.target.value.replace(/[^\d./-]/g, '').slice(0, 18))} inputMode="numeric" placeholder="000.000.000-00" className={INPUT} />
                    <span className="mt-1 block text-[11px] text-zinc-500">O Asaas exige para emitir a cobrança.</span>
                  </label>
                </>
              )}
              {!ativando && (
                <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-rose-500/25 p-3">
                  <input type="checkbox" checked={confirmarCancelar} onChange={(e) => setConfirmarCancelar(e.target.checked)} className="mt-0.5 h-5 w-5 accent-rose-500" />
                  <span className="text-sm text-zinc-200">Quero cancelar a cobrança automática <span className="text-rose-400" aria-hidden="true">*</span><span className="mt-0.5 block text-[11px] text-zinc-500">As próximas faturas deixam de ser geradas. As já pagas continuam no histórico.</span></span>
                </label>
              )}
              <label className="mt-3 block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">Motivo (fica no registro) <span className="text-rose-400" aria-hidden="true">*</span></span>
                <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder={ativando ? 'Ex.: cliente fechou o plano Pro' : 'Ex.: cliente pediu para sair'} className={`${INPUT} py-2`} />
              </label>
              {!pronto && !erro && <p className="mt-3 text-xs text-amber-200">Para liberar o botão, falta: {falta}.</p>}
            </>
          )}

          {erro && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}

          {estado && estado.faturas.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-500">Últimas faturas</p>
              <ul className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08]">
                {estado.faturas.map((fatura) => {
                  const status = STATUS_FATURA[fatura.status] || { texto: fatura.status, cor: 'bg-white/[0.06] text-zinc-400' };
                  return (
                    <li key={fatura.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                      <div className="min-w-0">
                        <p className="text-zinc-100">{fatura.valor !== null ? formatarMoeda(Number(fatura.valor)) : ''} · vence {dataBr(fatura.vencimento)}</p>
                        <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${status.cor}`}>{status.texto}{fatura.pago_em ? ` em ${dataBr(fatura.pago_em)}` : ''}</span>
                      </div>
                      {fatura.link && <a href={fatura.link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-semibold text-sky-200 hover:bg-white/[0.05]"><ExternalLink className="h-4 w-4" /> Fatura</a>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-white/[0.05]">Fechar</button>
            {estado?.asaasLigado && (
              <button type="submit" disabled={!pronto || ocupado} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${ativando ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400' : 'bg-rose-500 text-white hover:bg-rose-400'}`}>
                {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} {ativando ? 'Ativar cobrança automática' : 'Cancelar cobrança'}
              </button>
            )}
          </div>
        </form>
      </div>
    </JanelaNoTopo>
  );
}
