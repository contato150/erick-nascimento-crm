import { createClient } from '@/lib/supabase/client';
import { guardarNaLixeira, lerParaLixeira } from '@/lib/lixeira';

export const ETAPAS_FUNIL = [
  { id: 'novo', label: 'Novos Orçamentos', descricao: 'Chegou e ainda não foi respondido', tom: 'zinc' },
  { id: 'em_atendimento', label: 'Em atendimento', descricao: 'Entendendo data, local e tipo', tom: 'sky' },
  { id: 'proposta_enviada', label: 'Proposta enviada', descricao: 'Valores enviados ao cliente', tom: 'gold' },
  { id: 'follow_up', label: 'Follow Up', descricao: 'Cliente não respondeu', tom: 'amber' },
  { id: 'fechado', label: 'Contratos Fechados', descricao: 'Virou contrato', tom: 'emerald' },
  { id: 'perdido', label: 'Não Fechados', descricao: 'Perdido, com motivo', tom: 'coral' },
] as const;

export type EtapaFunilId = (typeof ETAPAS_FUNIL)[number]['id'];

export const MOTIVOS_PERDA_FUNIL = [
  'Parou de responder',
  'Preço',
  'Data indisponível',
  'Adiou o evento',
  'Fechou com outro profissional',
  'Só pesquisando',
  'Outro',
] as const;

export const ORIGENS_FUNIL = ['WhatsApp', 'Instagram', 'Indicação', 'Site', 'Google', 'Outro'] as const;

export interface OrcamentoFunil {
  id: string;
  cliente_nome: string;
  cliente_telefone: string;
  cliente_email?: string | null;
  tipo_trabalho: string;
  pacote_interesse: string;
  origem: string;
  valor_estimado: number;
  status: string;
  motivo_perda?: string | null;
  etapa_perda?: string | null;
  data_evento?: string | null;
  observacoes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  // Colunas da migration 20261130150000 (podem faltar antes de aplicá-la)
  posicao?: number | null;
  etapa_desde?: string | null;
  proximo_followup_em?: string | null;
  followups_enviados?: number | null;
  ultima_msg_cliente_em?: string | null;
  local_evento?: string | null;
  contrato_id?: string | null;
  // Coluna da migration 20261130210000
  cliente_id?: string | null;
  // Colunas da migration 20261201190000 (ações em massa)
  responsavel?: string | null;
  bloqueado?: boolean | null;
}

export interface NovoOrcamentoFunilInput {
  cliente_nome: string;
  cliente_telefone: string;
  tipo_trabalho: string;
  origem: string;
  valor_estimado: number;
  data_evento?: string;
  observacoes?: string;
  cliente_id?: string | null;
  cliente_email?: string | null;
  produto?: string;
  /** Orçamento retroativo: data (AAAA-MM-DD) em que ele de fato foi feito. */
  criado_em?: string;
}

/** Converte qualquer status salvo (inclusive os antigos) em uma etapa do funil. */
export function etapaDoStatus(status?: string | null): EtapaFunilId {
  const valor = (status || '').trim().toLowerCase();
  if (ETAPAS_FUNIL.some((etapa) => etapa.id === valor)) return valor as EtapaFunilId;
  if (valor.includes('perdid') || valor.includes('cancel')) return 'perdido';
  if (valor.includes('fech') || valor.includes('ganh') || valor.includes('assinad') || valor.includes('convert')) return 'fechado';
  if (valor.includes('follow')) return 'follow_up';
  if (valor.includes('proposta') || valor.includes('orcamento_enviado') || valor.includes('negocia')) return 'proposta_enviada';
  if (valor.includes('atend') || valor.includes('contato')) return 'em_atendimento';
  return 'novo';
}

async function usuarioAtual(supabase: ReturnType<typeof createClient>) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) throw new Error(`Não foi possível validar a sessão: ${error.message}`);
  if (!user) throw new Error('Sessão expirada. Entre novamente.');
  return user;
}

function rpcInexistente(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === 'PGRST202' || error.code === '42883' || /mover_orcamento_etapa/.test(error.message || '');
}

export async function listarOrcamentosFunil(): Promise<OrcamentoFunil[]> {
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Não foi possível carregar os orçamentos: ${error.message}`);
  return ((data || []) as OrcamentoFunil[]).map((item) => ({
    ...item,
    valor_estimado: Number(item.valor_estimado) || 0,
  }));
}

export async function criarOrcamentoFunil(input: NovoOrcamentoFunilInput): Promise<OrcamentoFunil> {
  const nome = input.cliente_nome.trim();
  const telefone = input.cliente_telefone.trim();
  if (!nome) throw new Error('Informe o nome do cliente.');
  if (!telefone) throw new Error('Informe o WhatsApp do cliente.');
  if (!Number.isFinite(input.valor_estimado) || input.valor_estimado < 0) {
    throw new Error('O valor deve ser zero ou maior.');
  }
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .insert({
      user_id: user.id,
      cliente_nome: nome,
      cliente_telefone: telefone,
      tipo_trabalho: input.tipo_trabalho.trim() || 'Não informado',
      pacote_interesse: input.produto?.trim() || '',
      origem: input.origem.trim() || 'Outro',
      valor_estimado: input.valor_estimado,
      status: 'novo',
      data_evento: input.data_evento || null,
      observacoes: input.observacoes?.trim() || null,
      ...(input.criado_em ? { created_at: new Date(`${input.criado_em}T12:00:00`).toISOString() } : {}),
      ...(input.cliente_id ? { cliente_id: input.cliente_id } : {}),
      ...(input.cliente_email?.trim() ? { cliente_email: input.cliente_email.trim() } : {}),
    })
    .select('*')
    .single();
  if (error) throw new Error(`Não foi possível criar o orçamento: ${error.message}`);
  return data as OrcamentoFunil;
}

/**
 * Move o orçamento para outra etapa. Usa a função do banco (histórico + follow-up)
 * e, se a migration ainda não foi aplicada, faz só a troca de etapa.
 */
export async function moverOrcamentoFunil(
  id: string,
  etapa: EtapaFunilId,
  opcoes: { posicao?: number; motivoPerda?: string } = {},
): Promise<OrcamentoFunil> {
  if (etapa === 'perdido' && !opcoes.motivoPerda?.trim()) {
    throw new Error('Informe o motivo da perda.');
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc('mover_orcamento_etapa', {
    p_id: id,
    p_status: etapa,
    p_posicao: opcoes.posicao ?? null,
    p_motivo_perda: opcoes.motivoPerda?.trim() || null,
    p_origem: 'manual',
  });
  if (!error && data) return data as OrcamentoFunil;
  if (error && !rpcInexistente(error)) {
    throw new Error(error.message || 'Não foi possível mover o orçamento.');
  }

  const user = await usuarioAtual(supabase);
  const { data: fallback, error: erroFallback } = await supabase
    .from('orcamentos_leads')
    .update({
      status: etapa,
      motivo_perda: etapa === 'perdido' ? opcoes.motivoPerda?.trim() : null,
    })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  if (erroFallback) throw new Error(`Não foi possível mover o orçamento: ${erroFallback.message}`);
  if (!fallback) throw new Error('Orçamento não encontrado.');
  return fallback as OrcamentoFunil;
}

export async function excluirOrcamentoFunil(id: string): Promise<void> {
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const copia = await lerParaLixeira('orcamentos_leads', 'id', [id]);
  const { error } = await supabase.from('orcamentos_leads').delete().eq('id', id).eq('user_id', user.id);
  if (error) throw new Error(`Não foi possível excluir o orçamento: ${error.message}`);
  await guardarNaLixeira('orcamento', String(copia[0]?.cliente_nome || 'Orçamento'), [{ tabela: 'orcamentos_leads', linhas: copia }]);
}

export async function excluirOrcamentosFunil(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const copia = await lerParaLixeira('orcamentos_leads', 'id', ids);
  const { error } = await supabase.from('orcamentos_leads').delete().in('id', ids).eq('user_id', user.id);
  if (error) throw new Error(`Não foi possível excluir os orçamentos: ${error.message}`);
  await guardarNaLixeira('orcamento', ids.length === 1 ? String(copia[0]?.cliente_nome || 'Orçamento') : `${ids.length} orçamentos`, [{ tabela: 'orcamentos_leads', linhas: copia }]);
}

/** Troca origem, tipo de trabalho, responsável ou bloqueio de vários orçamentos de uma vez. */
export async function atualizarOrcamentosEmMassa(
  ids: string[],
  campos: { origem?: string; tipo_trabalho?: string; responsavel?: string; bloqueado?: boolean },
): Promise<void> {
  if (!ids.length) return;
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { error } = await supabase
    .from('orcamentos_leads')
    .update({ ...campos, updated_at: new Date().toISOString() })
    .in('id', ids)
    .eq('user_id', user.id);
  if (error) {
    const faltaColuna = /responsavel|bloqueado/.test(error.message);
    throw new Error(faltaColuna
      ? 'Falta aplicar a atualização do banco (SQL de responsável e bloqueio).'
      : `Não foi possível atualizar os orçamentos: ${error.message}`);
  }
}

/** Tira o bloqueio: o contato volta para Novos orçamentos e as mensagens voltam a entrar no CRM. */
export async function desbloquearOrcamentos(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { error } = await supabase
    .from('orcamentos_leads')
    .update({ bloqueado: false, status: 'novo', motivo_perda: null, etapa_perda: null, updated_at: new Date().toISOString() })
    .in('id', ids)
    .eq('user_id', user.id);
  if (error) throw new Error(`Não foi possível desbloquear: ${error.message}`);
}

/** Salva valor e tipo de trabalho de um orçamento. */
export async function atualizarValorETipo(
  id: string,
  campos: { valor_estimado?: number; tipo_trabalho?: string },
): Promise<OrcamentoFunil> {
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .update({ ...campos, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
  if (!data) throw new Error('Orçamento não encontrado.');
  return data as OrcamentoFunil;
}

/** Proposta com follow-up vencido vai para a coluna Follow up, mantendo a data do lembrete. */
export async function moverParaFollowUpVencido(item: OrcamentoFunil): Promise<OrcamentoFunil> {
  const movido = await moverOrcamentoFunil(item.id, 'follow_up');
  if (!item.proximo_followup_em) return movido;
  const supabase = createClient();
  const { data } = await supabase
    .from('orcamentos_leads')
    .update({ proximo_followup_em: item.proximo_followup_em })
    .eq('id', item.id)
    .select('*')
    .maybeSingle();
  return (data as OrcamentoFunil | null) || movido;
}

/**
 * Marca um contato como "não é cliente" (teste, amigo, curioso): ele vai para a aba Bloqueados
 * e sai de todos os números (funil, vendas, avisos). Dá para desbloquear quando quiser.
 */
export async function marcarComoNaoCliente(telefone: string, nome: string): Promise<void> {
  const digitos = (telefone || '').replace(/\D/g, '');
  if (!digitos) throw new Error('Contato sem telefone.');
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { data: normalizado } = await supabase.rpc('normalizar_telefone', { p: digitos });
  const chave = typeof normalizado === 'string' && normalizado ? normalizado : digitos.slice(-11);
  const { data: existentes, error: erroBusca } = await supabase
    .from('orcamentos_leads')
    .select('id')
    .eq('user_id', user.id)
    .eq('telefone_normalizado', chave);
  if (erroBusca) throw new Error(`Não foi possível marcar: ${erroBusca.message}`);
  if (existentes && existentes.length) {
    await atualizarOrcamentosEmMassa(existentes.map((l) => String(l.id)), { bloqueado: true });
    return;
  }
  const { error } = await supabase.from('orcamentos_leads').insert({
    user_id: user.id,
    cliente_nome: nome.trim() || 'Contato WhatsApp',
    cliente_telefone: digitos,
    tipo_trabalho: 'Não informado',
    pacote_interesse: '',
    origem: 'WhatsApp',
    valor_estimado: 0,
    status: 'perdido',
    motivo_perda: 'Não é cliente',
    bloqueado: true,
  });
  if (error) throw new Error(`Não foi possível marcar: ${error.message}`);
}

export interface ClienteBusca { id: string; nome: string; whatsapp: string; email: string }

/** Procura clientes já cadastrados por nome ou WhatsApp (para criar orçamento de cliente existente). */
export async function buscarClientesExistentes(termo: string): Promise<ClienteBusca[]> {
  const limpo = termo.trim().replace(/[%,()]/g, ' ');
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  let consulta = supabase.from('clientes').select('id, nome, whatsapp, email').eq('user_id', user.id).order('created_at', { ascending: false }).limit(8);
  if (limpo) consulta = consulta.or(`nome.ilike.%${limpo}%,whatsapp.ilike.%${limpo}%`);
  const { data, error } = await consulta;
  if (error) throw new Error('Não foi possível buscar os clientes.');
  return (data || []).map((c) => ({ id: String(c.id), nome: String(c.nome || ''), whatsapp: String(c.whatsapp || ''), email: String(c.email || '') }));
}

/** Dias inteiros desde uma data ISO. */
export function diasDesde(iso?: string | null, agora = Date.now()): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((agora - t) / 86_400_000));
}

/** Link wa.me com o número só em dígitos (assume Brasil quando faltar o 55). */
export function linkWhatsApp(telefone: string, mensagem?: string): string | null {
  let digitos = telefone.replace(/\D/g, '');
  if (!digitos) return null;
  if (digitos.length <= 11) digitos = `55${digitos}`;
  const texto = mensagem ? `?text=${encodeURIComponent(mensagem)}` : '';
  return `https://wa.me/${digitos}${texto}`;
}

export function mensagemFollowUp(orcamento: OrcamentoFunil): string {
  const primeiroNome = orcamento.cliente_nome.split(' ')[0] || '';
  const tipo = orcamento.tipo_trabalho && orcamento.tipo_trabalho !== 'Não informado'
    ? ` para ${orcamento.tipo_trabalho.toLowerCase()}`
    : '';
  return `Oi, ${primeiroNome}! Tudo bem? Conseguiu ver a proposta${tipo} que te enviei? Fico à disposição para tirar qualquer dúvida.`;
}

// ---------------------------------------------------------------------------
// Follow-up (fase 3): cadência 2, 5 e 10 dias depois da proposta e, sem
// resposta, sugestão de encerrar 5 dias depois do último lembrete.
// ---------------------------------------------------------------------------

/** Intervalo (em dias) até o próximo lembrete, depois de N follow-ups enviados. */
export const CADENCIA_FOLLOWUP_DIAS = [2, 3, 5, 5] as const;
export const MAX_FOLLOWUPS = 3;

export function followUpsEnviados(item: OrcamentoFunil) {
  return Math.max(0, Number(item.followups_enviados) || 0);
}

export function followUpVencido(item: OrcamentoFunil, agora = Date.now()) {
  const etapa = etapaDoStatus(item.status);
  if (etapa !== 'proposta_enviada' && etapa !== 'follow_up') return false;
  const quando = Date.parse(item.proximo_followup_em || '');
  return !Number.isNaN(quando) && quando <= agora;
}

/** Já mandou os 3 lembretes e o cliente seguiu sem responder. */
export function semRespostaAposFollowUps(item: OrcamentoFunil) {
  return followUpsEnviados(item) >= MAX_FOLLOWUPS;
}

export function mensagemFollowUpNumero(orcamento: OrcamentoFunil, numero: number): string {
  const primeiroNome = (orcamento.cliente_nome || '').trim().split(/\s+/)[0] || '';
  const oi = primeiroNome ? `Oi, ${primeiroNome}!` : 'Oi!';
  if (numero <= 1) return mensagemFollowUp(orcamento);
  if (numero === 2) {
    return `${oi} Passando para saber se ficou alguma dúvida sobre a proposta. A agenda dos próximos meses está fechando rápido e eu queria garantir a sua data. Posso reservar para você?`;
  }
  return `${oi} Como não tive retorno, vou encerrar esse orçamento por aqui para não te incomodar. Se mudar de ideia ou quiser ajustar algo na proposta, é só me chamar que eu vejo a disponibilidade na hora. 😊`;
}

function somarDias(dias: number) {
  return new Date(Date.now() + dias * 86_400_000).toISOString();
}

/**
 * Registra que um follow-up foi enviado: leva o orçamento para a etapa
 * Follow-up (se ainda estava em Proposta enviada), soma o contador e agenda o próximo lembrete.
 */
export async function registrarFollowUpEnviado(item: OrcamentoFunil): Promise<OrcamentoFunil> {
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  if (etapaDoStatus(item.status) !== 'follow_up') {
    await moverOrcamentoFunil(item.id, 'follow_up');
  }
  const enviados = followUpsEnviados(item) + 1;
  const proximoIntervalo = CADENCIA_FOLLOWUP_DIAS[Math.min(enviados, CADENCIA_FOLLOWUP_DIAS.length - 1)];
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .update({
      followups_enviados: enviados,
      proximo_followup_em: somarDias(proximoIntervalo),
      updated_at: new Date().toISOString(),
    })
    .eq('id', item.id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`Não foi possível registrar o follow-up: ${error.message}`);
  if (!data) throw new Error('Orçamento não encontrado.');
  return { ...(data as OrcamentoFunil), valor_estimado: Number((data as OrcamentoFunil).valor_estimado) || 0 };
}

/** Empurra o lembrete para daqui a alguns dias. */
export async function adiarFollowUp(item: OrcamentoFunil, dias = 1): Promise<OrcamentoFunil> {
  const supabase = createClient();
  const user = await usuarioAtual(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .update({ proximo_followup_em: somarDias(dias) })
    .eq('id', item.id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`Não foi possível adiar o lembrete: ${error.message}`);
  if (!data) throw new Error('Orçamento não encontrado.');
  return { ...(data as OrcamentoFunil), valor_estimado: Number((data as OrcamentoFunil).valor_estimado) || 0 };
}

/** Quantos follow-ups vencidos o usuário tem (para o lembrete ao abrir o CRM). */
export async function contarFollowUpsVencidos(): Promise<number> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const { count, error } = await supabase
    .from('orcamentos_leads')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .in('status', ['proposta_enviada', 'follow_up'])
    .lte('proximo_followup_em', new Date().toISOString());
  if (error) return 0;
  return count || 0;
}
