import { createClient } from '@/lib/supabase/client';

export type RegimeFiscal = 'mei' | 'simples' | 'contador';

export interface DadosFiscais {
  regime: RegimeFiscal;
  cidade: string;
  link_emissor: string;
  codigo_servico: string;
  aliquota: string;
  contador_nome: string;
  contador_whatsapp: string;
  contador_email: string;
}

export const PORTAL_NACIONAL = 'https://www.nfse.gov.br/EmissorNacional';
export const LIMITE_MEI_ANUAL = 81000;

export const REGIMES: Array<{ id: RegimeFiscal; titulo: string; descricao: string }> = [
  { id: 'mei', titulo: 'MEI', descricao: 'Emito pelo portal nacional do gov.br' },
  { id: 'simples', titulo: 'Simples Nacional (ME/EPP)', descricao: 'Emito no portal da prefeitura ou no nacional' },
  { id: 'contador', titulo: 'Meu contador emite', descricao: 'Envio os dados da nota para o contador' },
];

export const DADOS_FISCAIS_VAZIO: DadosFiscais = {
  regime: 'mei', cidade: '', link_emissor: '', codigo_servico: '', aliquota: '', contador_nome: '', contador_whatsapp: '', contador_email: '',
};

/** Devolve null quando o estúdio ainda não configurou os dados fiscais. */
export async function obterDadosFiscais(): Promise<DadosFiscais | null> {
  const { data, error } = await createClient().from('dados_fiscais').select('*').maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, string | null>;
  return {
    regime: r.regime === 'simples' || r.regime === 'contador' ? r.regime : 'mei',
    cidade: r.cidade || '', link_emissor: r.link_emissor || '', codigo_servico: r.codigo_servico || '', aliquota: r.aliquota || '',
    contador_nome: r.contador_nome || '', contador_whatsapp: r.contador_whatsapp || '', contador_email: r.contador_email || '',
  };
}

export async function salvarDadosFiscais(dados: DadosFiscais): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessão expirada. Entre de novo.');
  const { error } = await supabase.from('dados_fiscais').upsert({ user_id: user.id, ...dados, updated_at: new Date().toISOString() });
  if (error) throw new Error(`Não foi possível salvar. Rode o SQL dos dados fiscais no Supabase. (${error.message})`);
}

export function linkDoEmissor(d: DadosFiscais | null) {
  if (d?.regime === 'simples' && d.link_emissor.trim()) return d.link_emissor.trim();
  return PORTAL_NACIONAL;
}
