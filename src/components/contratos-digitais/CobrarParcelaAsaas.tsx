'use client';

import { useState } from 'react';
import { Copy, ExternalLink, MessageCircle, QrCode } from 'lucide-react';
import type { LancamentoFinanceiroCRM } from '@/components/crm-types';
import { formatarDataLocal, formatarMoeda } from '@/lib/crm-format';

// Botão "Cobrar" de uma parcela: cria a cobrança no Asaas (Pix, boleto ou cartão)
// e mostra o link para copiar ou mandar no WhatsApp. A baixa é automática quando o cliente paga.

interface Resultado { link: string | null; pix: string | null; whatsapp: string; cliente: string }

const STATUS: Record<string, { texto: string; cor: string }> = {
  PENDING: { texto: 'Cobrança enviada', cor: 'text-aviso border-aviso/50' },
  OVERDUE: { texto: 'Cobrança vencida', cor: 'text-alerta border-alerta/50' },
  AWAITING_RISK_ANALYSIS: { texto: 'Em análise no Asaas', cor: 'text-aviso border-aviso/50' },
};

function linkWhatsApp(numero: string, texto: string) {
  const digitos = numero.length === 10 || numero.length === 11 ? `55${numero}` : numero;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}

export default function CobrarParcelaAsaas({ parcela, onNotificar, onCriada }: {
  parcela: LancamentoFinanceiroCRM;
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onCriada?: () => Promise<void> | void;
}) {
  const [carregando, setCarregando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const temCobranca = Boolean(parcela.asaas_cobranca_id && parcela.asaas_link && parcela.asaas_status !== 'DELETED');
  const status = parcela.asaas_status ? STATUS[parcela.asaas_status] : undefined;

  async function cobrar() {
    if (resultado) { setResultado(null); return; }
    setCarregando(true);
    const resposta = await fetch('/api/asaas/cobrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lancamento_id: parcela.id }),
    }).catch(() => null);
    const dados = resposta ? await resposta.json().catch(() => null) : null;
    setCarregando(false);
    if (!dados?.ok) {
      onNotificar(dados?.error || 'Não foi possível criar a cobrança.', true);
      return;
    }
    setResultado({ link: dados.link, pix: dados.pix, whatsapp: dados.whatsapp || '', cliente: dados.cliente || '' });
    if (!temCobranca) await onCriada?.();
  }

  async function copiar(texto: string, nome: string) {
    try {
      await navigator.clipboard.writeText(texto);
      onNotificar(`${nome} copiado.`);
    } catch {
      onNotificar('Não foi possível copiar. Selecione e copie manualmente.', true);
    }
  }

  const mensagem = resultado?.link
    ? `Olá${resultado.cliente ? `, ${resultado.cliente.split(' ')[0]}` : ''}! Segue o link para pagamento de ${parcela.descricao} (${formatarMoeda(parcela.valor)}), com vencimento em ${formatarDataLocal(parcela.data_vencimento)}. Dá para pagar por Pix, boleto ou cartão: ${resultado.link}`
    : '';

  return (
    <>
      {status && <span className={`rounded-full border bg-superficie px-2 py-1 text-xs font-semibold ${status.cor}`}>{status.texto}</span>}
      <button type="button" disabled={carregando} onClick={() => void cobrar()} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-primaria/50 px-3 text-xs font-bold text-texto hover:bg-superficie-suave disabled:opacity-50">
        <QrCode className="h-3.5 w-3.5" /> {carregando ? 'Gerando...' : resultado ? 'Fechar' : temCobranca ? 'Ver cobrança' : 'Cobrar'}
      </button>
      {resultado && (
        <span className="basis-full space-y-2 rounded-xl border border-linha bg-superficie p-3 text-xs text-texto">
          <span className="block text-texto-suave">O cliente escolhe Pix, boleto ou cartão. Quando ele pagar, esta parcela vira &quot;Recebido&quot; sozinha.</span>
          <span className="flex flex-wrap gap-2">
            {resultado.whatsapp && resultado.link && (
              <a href={linkWhatsApp(resultado.whatsapp, mensagem)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primaria px-3 font-bold text-texto-sobre-primaria hover:bg-primaria/90">
                <MessageCircle className="h-3.5 w-3.5" /> Enviar no WhatsApp
              </a>
            )}
            {resultado.link && (
              <button type="button" onClick={() => void copiar(resultado.link || '', 'Link de pagamento')} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-linha px-3 font-semibold hover:bg-superficie-suave">
                <Copy className="h-3.5 w-3.5" /> Copiar link
              </button>
            )}
            {resultado.pix && (
              <button type="button" onClick={() => void copiar(resultado.pix || '', 'Pix copia e cola')} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-linha px-3 font-semibold hover:bg-superficie-suave">
                <Copy className="h-3.5 w-3.5" /> Copiar Pix
              </button>
            )}
            {resultado.link && (
              <a href={resultado.link} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-linha px-3 font-semibold hover:bg-superficie-suave">
                <ExternalLink className="h-3.5 w-3.5" /> Abrir
              </a>
            )}
          </span>
        </span>
      )}
    </>
  );
}
