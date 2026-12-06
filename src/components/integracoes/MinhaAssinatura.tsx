'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Receipt } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatarMoeda } from '@/lib/crm-format';
import { STATUS_FATURA, dataBr } from '@/components/admin/CobrancaModal';

// O cliente vê as faturas da mensalidade do CRM e paga pelo link do Asaas.
interface Fatura { id: string; valor: number | null; vencimento: string | null; status: string; link: string | null; pago_em: string | null }

export default function MinhaAssinatura() {
  const [faturas, setFaturas] = useState<Fatura[] | null>(null);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const { data, error } = await createClient()
        .from('cobrancas_asaas')
        .select('id, valor, vencimento, status, link, pago_em')
        .neq('status', 'DELETED')
        .order('vencimento', { ascending: false })
        .limit(6);
      if (ativo) setFaturas(error ? [] : (data as Fatura[]));
    })();
    return () => { ativo = false; };
  }, []);

  // Sem cobrança pelo Asaas (ou banco não atualizado): não mostra nada.
  if (!faturas || faturas.length === 0) return null;
  const aberta = faturas.find((fatura) => fatura.status === 'PENDING' || fatura.status === 'OVERDUE');

  return (
    <section className="rounded-3xl border border-linha obs-card p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="rounded-xl border border-destaque bg-destaque/30 p-2.5 text-texto-destaque"><Receipt className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-texto">Minha assinatura do CRM</h2>
          <p className="mt-1 text-xs text-texto-suave">Suas faturas da mensalidade. Dá para pagar por Pix, boleto ou cartão.</p>
        </div>
      </div>
      {aberta && aberta.link && (
        <a href={aberta.link} target="_blank" rel="noreferrer" className={`mt-4 flex min-h-11 items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${aberta.status === 'OVERDUE' ? 'border-alerta/40 bg-superficie text-alerta' : 'border-aviso/30 bg-superficie text-aviso'}`}>
          <span><strong>{aberta.status === 'OVERDUE' ? 'Fatura vencida' : 'Próxima fatura'}:</strong> {aberta.valor !== null ? formatarMoeda(Number(aberta.valor)) : ''}, vence {dataBr(aberta.vencimento)}</span>
          <span className="inline-flex shrink-0 items-center gap-1 font-bold"><ExternalLink className="h-4 w-4" /> Pagar</span>
        </a>
      )}
      <ul className="mt-4 divide-y divide-linha rounded-2xl border border-linha">
        {faturas.map((fatura) => {
          const status = STATUS_FATURA[fatura.status] || { texto: fatura.status, cor: 'bg-superficie-suave text-texto-suave' };
          return (
            <li key={fatura.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span className="text-texto">{fatura.valor !== null ? formatarMoeda(Number(fatura.valor)) : ''} · vence {dataBr(fatura.vencimento)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status.cor}`}>{status.texto}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
