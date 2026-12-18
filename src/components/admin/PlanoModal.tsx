'use client';

import { useState, type FormEvent } from 'react';
import { CircleAlert, Loader2, X } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { NOMES_PLANOS, type Conta, type Plano } from '@/components/admin/tipos';
import { lerValorDigitado } from '@/lib/crm-format';

// Janela para definir o plano, o valor e o vencimento de uma conta.

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';
const PLANOS = Object.keys(NOMES_PLANOS) as Plano[];

function somarDias(dias: number) {
  const data = new Date();
  data.setDate(data.getDate() + dias);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

export default function PlanoModal({ conta, onFechar, onFeito, onPrecisaCodigo }: {
  conta: Conta;
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
  onPrecisaCodigo?: (mensagem?: string) => void;
}) {
  const [plano, setPlano] = useState<Plano>(conta.plano || 'sem_plano');
  const [valor, setValor] = useState(conta.planoValor !== null && conta.planoValor !== undefined ? String(conta.planoValor).replace('.', ',') : '');
  const [vencimento, setVencimento] = useState(conta.planoVencimento || '');
  const [testeAte, setTesteAte] = useState(conta.testeAte || '');
  const [observacao, setObservacao] = useState(conta.observacao || '');
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const pago = plano === 'basico' || plano === 'pro' || plano === 'personalizado';
  const valorNumero = valor.trim() ? lerValorDigitado(valor) : null;
  const valorOk = valorNumero === null || (Number.isFinite(valorNumero) && valorNumero >= 0);
  const pronto = motivo.trim().length >= 5 && valorOk;

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!pronto) return;
    setErro('');
    setOcupado(true);
    try {
      const resposta = await fetch('/api/admin/contas/acao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'definir_plano',
          user_id: conta.id,
          motivo,
          plano,
          plano_valor: pago ? valorNumero : null,
          plano_vencimento: pago ? vencimento || null : null,
          teste_ate: plano === 'teste' ? testeAte || null : null,
          observacao,
        }),
      });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; codigo?: string };
      if (dados.codigo === 'precisa_autenticador') onPrecisaCodigo?.(dados.error);
      if (!resposta.ok || !dados.ok) throw new Error(dados.error || 'Não foi possível salvar o plano.');
      onFeito(`Plano de ${conta.nomeEstudio || conta.email} salvo.`);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar o plano.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <JanelaNoTopo>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" role="presentation" onClick={onFechar}>
        <form role="dialog" aria-modal="true" aria-labelledby="plano-titulo" onClick={(evento) => evento.stopPropagation()} onSubmit={enviar}
          className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-linha bg-superficie p-5 sm:rounded-3xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="plano-titulo" className="text-lg font-bold text-texto">Plano da conta</h2>
              <p className="truncate text-xs text-texto-suave">{conta.nomeEstudio || conta.email} · {conta.email}</p>
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-texto-suave hover:bg-superficie-suave"><X className="h-4 w-4" /></button>
          </div>

          <p className="mt-3 text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
          <label className="mt-2 block">
            <span className="mb-1.5 block text-xs font-medium text-texto">Plano <span className="text-alerta" aria-hidden="true">*</span></span>
            <select value={plano} onChange={(evento) => setPlano(evento.target.value as Plano)} className={INPUT}>
              {PLANOS.map((item) => <option key={item} value={item}>{NOMES_PLANOS[item]}</option>)}
            </select>
          </label>

          {pago && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Valor por mês (R$)</span>
                <input value={valor} onChange={(evento) => setValor(evento.target.value)} inputMode="decimal" placeholder="Ex.: 97,00" className={INPUT} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Próximo vencimento</span>
                <input type="date" value={vencimento} onChange={(evento) => setVencimento(evento.target.value)} className={INPUT} />
              </label>
            </div>
          )}
          {pago && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => setVencimento(somarDias(30))} className="min-h-9 rounded-lg border border-linha px-3 text-xs text-texto hover:bg-superficie-suave">Pagou: vence daqui a 30 dias</button>
            </div>
          )}

          {plano === 'teste' && (
            <>
              <label className="mt-3 block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Teste vai até</span>
                <input type="date" value={testeAte} onChange={(evento) => setTesteAte(evento.target.value)} className={INPUT} />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {[7, 14, 30].map((dias) => (
                  <button key={dias} type="button" onClick={() => setTesteAte(somarDias(dias))} className="min-h-9 rounded-lg border border-linha px-3 text-xs text-texto hover:bg-superficie-suave">{dias} dias a partir de hoje</button>
                ))}
              </div>
            </>
          )}

          {!valorOk && <p className="mt-2 text-xs text-alerta">Confira o valor (use só números, ex.: 97,00).</p>}

          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs font-medium text-texto">Anotação (só você vê)</span>
            <textarea value={observacao} onChange={(evento) => setObservacao(evento.target.value)} rows={2} maxLength={500} placeholder="Ex.: paga por Pix todo dia 10" className={`${INPUT} py-2`} />
          </label>
          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs font-medium text-texto">Motivo da mudança (fica no registro) <span className="text-alerta" aria-hidden="true">*</span></span>
            <input value={motivo} onChange={(evento) => setMotivo(evento.target.value)} maxLength={500} placeholder="Ex.: pagou a mensalidade de dezembro" className={INPUT} />
          </label>

          {!pronto && !erro && (
            <p className="mt-3 text-xs text-aviso">Para liberar o botão, escreva o motivo da mudança (pelo menos 5 letras).</p>
          )}
          {erro && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
            <button type="submit" disabled={!pronto || ocupado} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
              {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Salvar plano
            </button>
          </div>
        </form>
      </div>
    </JanelaNoTopo>
  );
}
