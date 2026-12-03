import { createClient } from '@/lib/supabase/client';

export interface NotaFiscalCRM {
  id: string;
  contrato_id: string | null;
  numero: string | null;
  data_emissao: string | null;
  valor: number | null;
  status: 'emitida' | 'cancelada';
  link_pdf: string | null;
  observacoes: string | null;
  created_at: string;
}

export interface NovaNotaFiscalInput {
  contrato_id: string;
  numero: string;
  data_emissao: string;
  valor: number;
  link_pdf?: string;
  observacoes?: string;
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
  const { error } = await createClient().from('notas_fiscais').delete().eq('id', id);
  if (error) throw new Error(`Não foi possível remover a nota: ${error.message}`);
}
