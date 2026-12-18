'use client';

import { cancelarCobrancasAsaas } from '@/lib/crm-service';
import { createClient } from '@/lib/supabase/client';
import { digitosTelefone } from '@/lib/caixa-whatsapp';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type { OrcamentoFunil } from '@/lib/funil-orcamentos';
import type { DadosCadastroCliente } from '@/lib/cadastro-cliente';

// Ligações entre as abas: orçamento → contrato → agenda / financeiro / edição.

/** Dados que um orçamento leva para o formulário de novo contrato. */
export interface RascunhoContrato {
  orcamentoId: string;
  clienteNome: string;
  clienteWhatsapp: string;
  clienteEmail: string;
  origem: string;
  tipoTrabalho: string;
  valorTotal: number;
  dataEvento: string;
  localizacao: string;
  observacoes: string;
  /** Dados que o próprio cliente preencheu no link de cadastro (se já respondeu). */
  cadastro?: Partial<DadosCadastroCliente> | null;
}

export function rascunhoDoOrcamento(item: OrcamentoFunil, cadastro?: Partial<DadosCadastroCliente> | null): RascunhoContrato {
  return {
    orcamentoId: item.id,
    clienteNome: item.cliente_nome || '',
    clienteWhatsapp: item.cliente_telefone || '',
    clienteEmail: item.cliente_email || '',
    origem: item.origem || '',
    tipoTrabalho: item.tipo_trabalho || '',
    valorTotal: Number(item.valor_estimado) || 0,
    dataEvento: (item.data_evento || '').slice(0, 10),
    localizacao: item.local_evento || cadastro?.local_evento || '',
    observacoes: item.observacoes || '',
    cadastro: cadastro || null,
  };
}

export type ChaveSituacaoContrato = 'aguardando' | 'assinado' | 'sinal_pago' | 'cancelado';

export interface SituacaoContrato {
  chave: ChaveSituacaoContrato;
  rotulo: string;
  /** Classes do selo (fundo + texto), no padrão Obsidian. */
  classe: string;
}

export function situacaoContrato(
  contrato: Pick<ContratoCRM, 'id' | 'status'>,
  financeiro: Pick<LancamentoFinanceiroCRM, 'contrato_id' | 'eh_sinal' | 'status'>[],
): SituacaoContrato {
  const status = String(contrato.status || '').toLowerCase();
  if (status.includes('cancel')) {
    return { chave: 'cancelado', rotulo: 'Contrato cancelado', classe: 'bg-superficie text-alerta border-alerta/40 border' };
  }
  const sinalPago = financeiro.some((item) => item.contrato_id === contrato.id && item.eh_sinal && item.status === 'pago');
  if (sinalPago) {
    return { chave: 'sinal_pago', rotulo: 'Sinal pago', classe: 'bg-superficie-suave text-sucesso' };
  }
  if (status === 'assinado') {
    return { chave: 'assinado', rotulo: 'Contrato assinado', classe: 'bg-superficie-suave text-sucesso' };
  }
  return { chave: 'aguardando', rotulo: 'Aguardando assinatura', classe: 'bg-destaque/40 text-texto' };
}

/** Cliente já cadastrado (vindo dos contratos) com o mesmo WhatsApp. */
export function clienteComMesmoWhatsapp(contratos: ContratoCRM[], whatsapp: string) {
  const chave = digitosTelefone(whatsapp);
  if (chave.length < 10) return null;
  for (const contrato of contratos) {
    const cliente = contrato.clientes;
    if (cliente?.whatsapp && digitosTelefone(cliente.whatsapp) === chave) return cliente;
  }
  return null;
}

/** Resultado de um trabalho: o que já entrou menos as despesas ligadas a ele. */
export function resultadoDoTrabalho(contratoId: string, financeiro: LancamentoFinanceiroCRM[]) {
  let recebido = 0;
  let aReceber = 0;
  let despesas = 0;
  for (const item of financeiro) {
    if (item.contrato_id !== contratoId || String(item.status).includes('cancel')) continue;
    const valor = Number(item.valor) || 0;
    if (item.tipo === 'despesa') despesas += valor;
    else if (item.status === 'pago') recebido += valor;
    else aReceber += valor;
  }
  const lucro = recebido - despesas;
  const margem = recebido > 0 ? Math.round((lucro / recebido) * 100) : null;
  return { recebido, aReceber, despesas, lucro, margem };
}

/** Cancela o contrato. O banco libera a agenda, cancela parcelas pendentes e avisa o funil. */
export async function cancelarContrato(contratoId: string, googleEventIds: string[]) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Faça login novamente.');
  const { error } = await supabase
    .from('contratos')
    .update({ status: 'cancelado' })
    .eq('id', contratoId)
    .eq('user_id', user.id);
  if (error) throw new Error(`Não foi possível cancelar o contrato: ${error.message}`);
  // Contrato cancelado não pode continuar com link de pagamento aberto no Asaas.
  await cancelarCobrancasAsaas({ contratoId });

  // Tira o evento do Google Agenda, se houver (não impede o cancelamento).
  let falhaGoogle = false;
  for (const id of googleEventIds) {
    try {
      const resposta = await fetch(`/api/google/events?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!resposta.ok && resposta.status !== 409) falhaGoogle = true;
    } catch {
      falhaGoogle = true;
    }
  }
  return { falhaGoogle };
}

/** Cria em Edição os trabalhos cujo evento já passou. Devolve quantos entraram. */
export async function criarTrabalhosEdicaoPendentes(): Promise<number> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc('criar_trabalhos_edicao_pendentes');
  // Antes da migração ser aplicada a função não existe: segue sem avisar.
  if (error) return 0;
  return Number(data) || 0;
}
