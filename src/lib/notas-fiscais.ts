import { createClient } from '@/lib/supabase/client';
import { guardarNaLixeira, lerParaLixeira } from '@/lib/lixeira';

export interface NotaFiscalCRM {
  id: string;
  contrato_id: string | null;
  numero: string | null;
  data_emissao: string | null;
  valor: number | null;
  status: 'emitida' | 'cancelada';
  link_pdf: string | null;
  observacoes: string | null;
  /** Quando a nota foi enviada ao cliente (vazio = ainda não enviada). */
  enviada_ao_cliente_em?: string | null;
  created_at: string;
}

export interface NovaNotaFiscalInput {
  contrato_id: string;
  numero: string;
  data_emissao: string;
  valor: number;
  link_pdf?: string;
  observacoes?: string;
  jaEnviada?: boolean;
}

export async function listarNotasFiscais(): Promise<NotaFiscalCRM[]> {
  const { data, error } = await createClient().from('notas_fiscais').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(`Não foi possível carregar as notas fiscais: ${error.message}`);
  return (data || []) as NotaFiscalCRM[];
}

export async function registrarNotaFiscal(input: NovaNotaFiscalInput): Promise<NotaFiscalCRM> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessão expirada. Entre de novo.');
  const { data, error } = await supabase.from('notas_fiscais').insert({
    user_id: user.id,
    contrato_id: input.contrato_id,
    numero: input.numero.trim(),
    data_emissao: input.data_emissao || null,
    valor: input.valor,
    link_pdf: input.link_pdf?.trim() || null,
    observacoes: input.observacoes?.trim() || null,
    status: 'emitida',
    ...(input.jaEnviada ? { enviada_ao_cliente_em: new Date().toISOString() } : {}),
  }).select('*').single();
  if (error) throw new Error(`Não foi possível registrar a nota. Rode o SQL das notas fiscais no Supabase. (${error.message})`);
  return data as NotaFiscalCRM;
}

export async function cancelarNotaFiscal(id: string): Promise<NotaFiscalCRM> {
  const { data, error } = await createClient().from('notas_fiscais').update({ status: 'cancelada' }).eq('id', id).select('*').single();
  if (error) throw new Error(`Não foi possível cancelar a nota: ${error.message}`);
  return data as NotaFiscalCRM;
}

export async function excluirNotaFiscal(id: string): Promise<void> {
  const copia = await lerParaLixeira('notas_fiscais', 'id', [id]);
  const { error } = await createClient().from('notas_fiscais').delete().eq('id', id);
  if (!error) await guardarNaLixeira('nota_fiscal', String(copia[0]?.numero ? `Nota ${copia[0].numero}` : 'Registro de nota fiscal'), [{ tabela: 'notas_fiscais', linhas: copia }]);
  if (error) throw new Error(`Não foi possível remover a nota: ${error.message}`);
}

/** Marca (ou desmarca) que a nota já foi enviada ao cliente. */
export async function marcarNotaEnviada(id: string, enviada: boolean): Promise<NotaFiscalCRM> {
  const { data, error } = await createClient().from('notas_fiscais').update({ enviada_ao_cliente_em: enviada ? new Date().toISOString() : null }).eq('id', id).select('*').single();
  if (error) throw new Error(`Não foi possível atualizar o envio da nota. Rode o SQL do envio de notas no Supabase. (${error.message})`);
  return data as NotaFiscalCRM;
}

/** Avisa o resto do app (menu) que as notas mudaram. */
export function avisarNotasAtualizadas() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('crm:notas-atualizadas'));
}

export async function contarNotasNaoEnviadas(): Promise<number> {
  const { count, error } = await createClient().from('notas_fiscais').select('id', { count: 'exact', head: true }).eq('status', 'emitida').is('enviada_ao_cliente_em', null);
  return error ? 0 : count || 0;
}

const CHAVE_AVISO_ENVIO = 'crm:avisar-nota-nao-enviada';

/** Aviso de "nota ainda não enviada ao cliente" é opcional (padrão: ligado). */
export function avisoEnvioNotaAtivo() {
  try { return localStorage.getItem(CHAVE_AVISO_ENVIO) !== 'nao'; } catch { return true; }
}

export function definirAvisoEnvioNota(ativo: boolean) {
  try { localStorage.setItem(CHAVE_AVISO_ENVIO, ativo ? 'sim' : 'nao'); } catch { /* sem armazenamento */ }
  avisarNotasAtualizadas();
}
