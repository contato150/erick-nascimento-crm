import { createClient } from '@/lib/supabase/client';
import type { CamposExtraCliente } from '@/lib/dados-cliente-extra';
import type { TipoDocumento } from '@/lib/documento-cliente';

/** Respostas do cliente no link de cadastro (guardadas em cadastros_cliente.dados). */
export interface DadosCadastroCliente {
  tipo_documento: TipoDocumento;
  nome: string;
  email: string;
  whatsapp: string;
  cpf: string;
  cnpj: string;
  rg: string;
  instagram: string;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  local_evento: string;
  extra: CamposExtraCliente;
  testemunha_nome: string;
  testemunha_cpf: string;
}

export interface CadastroClienteCRM {
  id: string;
  lead_id: string;
  token: string;
  dados: Partial<DadosCadastroCliente>;
  preenchido_em: string | null;
}

export function urlCadastroCliente(token: string) {
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  return `${base}/cadastro/${token}`;
}

export async function listarCadastrosCliente(): Promise<CadastroClienteCRM[]> {
  const { data, error } = await createClient().from('cadastros_cliente').select('id, lead_id, token, dados, preenchido_em');
  if (error) return [];
  return (data || []) as CadastroClienteCRM[];
}

/** Devolve o link já criado para o orçamento ou cria um novo. */
export async function obterOuCriarCadastroCliente(leadId: string): Promise<CadastroClienteCRM> {
  const supabase = createClient();
  const { data: existente } = await supabase.from('cadastros_cliente').select('id, lead_id, token, dados, preenchido_em').eq('lead_id', leadId).maybeSingle();
  if (existente) return existente as CadastroClienteCRM;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessão expirada. Entre de novo.');
  const { data, error } = await supabase.from('cadastros_cliente').insert({ user_id: user.id, lead_id: leadId }).select('id, lead_id, token, dados, preenchido_em').single();
  if (error) throw new Error(`Não foi possível gerar o link. Rode o SQL do cadastro do cliente no Supabase. (${error.message})`);
  return data as CadastroClienteCRM;
}
