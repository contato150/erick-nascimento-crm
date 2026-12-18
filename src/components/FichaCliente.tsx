'use client';

import { useMemo } from 'react';
import { CalendarCheck, CircleDollarSign, FileSignature, Inbox, Mail, MessageCircle, Pencil } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import TarefasCRM from '@/components/TarefasCRM';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type { OrcamentoLeadCRM } from '@/lib/crm-service';
import { chaveDataLocal, formatarDataLocal, formatarMoeda } from '@/lib/crm-format';
import { digitosTelefone } from '@/lib/caixa-whatsapp';
import { whatsappInternacional } from '@/lib/envio-contrato';
import { ETAPAS_FUNIL, etapaDoStatus } from '@/lib/funil-orcamentos';

// Ficha do cliente: tudo num lugar só, em ordem de data (o mais novo em cima).
// Orçamentos, contratos, pagamentos e tarefas.

interface EventoLinha {
  chave: string;
  data: string;
  titulo: string;
  detalhe: string;
  tipo: 'orcamento' | 'contrato' | 'pago' | 'pendente' | 'assinado';
}

const ICONE = {
  orcamento: { Icone: Inbox, cor: 'text-aviso border-aviso/40' },
  contrato: { Icone: FileSignature, cor: 'text-texto border-linha-forte' },
  assinado: { Icone: CalendarCheck, cor: 'text-sucesso border-sucesso/40' },
  pago: { Icone: CircleDollarSign, cor: 'text-sucesso border-sucesso/40' },
  pendente: { Icone: CircleDollarSign, cor: 'text-texto-suave border-linha' },
} as const;

function rotuloEtapa(status: string) {
  const etapa = ETAPAS_FUNIL.find((e) => e.id === etapaDoStatus(status));
  return etapa?.label || status;
}

export default function FichaCliente({ cliente, contratos, lancamentos, orcamentos, onFechar, onEditar, onNotificar }: {
  cliente: { id: string; nome: string; whatsapp?: string | null; email?: string | null; origem?: string | null; created_at?: string | null };
  contratos: ContratoCRM[];
  lancamentos: LancamentoFinanceiroCRM[];
  orcamentos: OrcamentoLeadCRM[];
  onFechar: () => void;
  onEditar: () => void;
  onNotificar: (mensagem: string, erro?: boolean) => void;
}) {
  const { linhas, totalContratado, totalRecebido, aReceber } = useMemo(() => {
    const doCliente = contratos.filter((c) => c.cliente_id === cliente.id && c.status !== 'cancelado');
    const idsContratos = new Set(doCliente.map((c) => c.id));
    const telefone = digitosTelefone(cliente.whatsapp || '');
    const eventos: EventoLinha[] = [];

    for (const o of orcamentos) {
      const mesmo = (o as OrcamentoLeadCRM & { cliente_id?: string | null }).cliente_id === cliente.id
        || (telefone && digitosTelefone(o.cliente_telefone || '') === telefone);
      if (!mesmo || !o.created_at) continue;
      eventos.push({
        chave: `o-${o.id}`, data: o.created_at, tipo: 'orcamento',
        titulo: `Pediu orçamento${o.tipo_trabalho ? `: ${o.tipo_trabalho}` : ''}`,
        detalhe: `${rotuloEtapa(o.status)}${Number(o.valor_estimado) > 0 ? ` · ${formatarMoeda(o.valor_estimado)}` : ''}`,
      });
    }
    for (const c of doCliente) {
      if (c.created_at) eventos.push({ chave: `c-${c.id}`, data: c.created_at, tipo: 'contrato', titulo: `Contrato criado: ${c.titulo_projeto}`, detalhe: formatarMoeda(c.valor_total) });
      if (c.assinado_em) eventos.push({ chave: `a-${c.id}`, data: c.assinado_em, tipo: 'assinado', titulo: `Assinou o contrato: ${c.titulo_projeto}`, detalhe: c.data_evento ? `Trabalho em ${formatarDataLocal(c.data_evento)}` : '' });
    }
    let recebido = 0;
    let pendente = 0;
    for (const l of lancamentos) {
      if (l.tipo !== 'receita' || !l.contrato_id || !idsContratos.has(l.contrato_id) || l.status === 'cancelado') continue;
      if (l.status === 'pago') {
        recebido += Number(l.valor) || 0;
        eventos.push({ chave: `l-${l.id}`, data: l.data_pagamento || l.data_vencimento, tipo: 'pago', titulo: `Pagou ${formatarMoeda(l.valor)}`, detalhe: l.descricao });
      } else {
        pendente += Number(l.valor) || 0;
        eventos.push({ chave: `l-${l.id}`, data: l.data_vencimento, tipo: 'pendente', titulo: `A receber ${formatarMoeda(l.valor)}`, detalhe: `Vence em ${formatarDataLocal(l.data_vencimento)} · ${l.descricao}` });
      }
    }
    eventos.sort((a, b) => chaveDataLocal(b.data).localeCompare(chaveDataLocal(a.data)) || b.data.localeCompare(a.data));
    return {
      linhas: eventos,
      totalContratado: doCliente.reduce((soma, c) => soma + (Number(c.valor_total) || 0), 0),
      totalRecebido: recebido,
      aReceber: pendente,
    };
  }, [cliente, contratos, lancamentos, orcamentos]);

  const zap = whatsappInternacional(cliente.whatsapp);

  return (
    <ObsidianModal open onClose={onFechar} title={cliente.nome} description={cliente.origem ? `Veio por: ${cliente.origem}` : 'Ficha do cliente'} widthClassName="sm:max-w-2xl">
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          {zap && <a href={`https://wa.me/${zap}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-sucesso/50 px-3 text-sm font-semibold text-sucesso"><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
          {cliente.email && <a href={`mailto:${cliente.email}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-sm font-semibold text-texto"><Mail className="h-4 w-4" /> E-mail</a>}
          <button type="button" onClick={onEditar} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-sm font-semibold text-texto hover:bg-superficie-suave"><Pencil className="h-4 w-4" /> Editar dados</button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { rotulo: 'Contratado', valor: totalContratado, cor: 'text-texto' },
            { rotulo: 'Já recebido', valor: totalRecebido, cor: 'text-sucesso' },
            { rotulo: 'A receber', valor: aReceber, cor: aReceber > 0 ? 'text-aviso' : 'text-texto-suave' },
          ].map((item) => (
            <div key={item.rotulo} className="rounded-xl border border-linha bg-superficie-suave p-3">
              <p className={`text-sm font-bold sm:text-base ${item.cor}`}>{formatarMoeda(item.valor)}</p>
              <p className="text-xs text-texto-suave">{item.rotulo}</p>
            </div>
          ))}
        </div>

        <TarefasCRM cliente={{ id: cliente.id, nome: cliente.nome }} compacto onNotificar={onNotificar} />

        <section>
          <h3 className="text-sm font-bold text-texto">Linha do tempo</h3>
          {linhas.length === 0 ? (
            <p className="mt-2 text-xs text-texto-suave">Ainda não tem orçamento, contrato ou pagamento ligado a este cliente.</p>
          ) : (
            <ol className="mt-3 space-y-0">
              {linhas.map((linha, indice) => {
                const { Icone, cor } = ICONE[linha.tipo];
                return (
                  <li key={linha.chave} className="relative flex gap-3 pb-4">
                    {indice < linhas.length - 1 && <span className="absolute left-[17px] top-9 bottom-0 w-px bg-linha" aria-hidden="true" />}
                    <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-superficie ${cor}`}><Icone className="h-4 w-4" /></span>
                    <span className="min-w-0 pt-1">
                      <span className="block text-sm font-semibold text-texto">{linha.titulo}</span>
                      <span className="block text-xs text-texto-suave">{formatarDataLocal(linha.data)}{linha.detalhe ? ` · ${linha.detalhe}` : ''}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </ObsidianModal>
  );
}
