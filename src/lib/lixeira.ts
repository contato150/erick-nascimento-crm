import { createClient } from '@/lib/supabase/client';

// Lixeira: antes de excluir algo, o CRM guarda uma cópia aqui por 30 dias.
// Recuperar devolve as linhas para as tabelas de origem (mesmo id).
// Se o SQL da Lixeira ainda não foi rodado, tudo segue funcionando como antes (só não guarda).

export type TipoLixeira = 'orcamento' | 'contrato' | 'lancamento' | 'cliente' | 'trabalho' | 'nota_fiscal';

export interface ParteLixeira {
  tabela: string;
  linhas: Record<string, unknown>[];
}

export interface ItemLixeira {
  id: string;
  tipo: TipoLixeira;
  titulo: string;
  dados: ParteLixeira[];
  apagado_em: string;
}

export const DIAS_NA_LIXEIRA = 30;
export const EVENTO_LIXEIRA = 'crm:lixeira';
/** Disparado quando algo volta da Lixeira: a tela principal recarrega os dados. */
export const EVENTO_RECUPERADO = 'crm:recuperado';

export const ROTULO_TIPO_LIXEIRA: Record<TipoLixeira, string> = {
  orcamento: 'Orçamento',
  contrato: 'Contrato',
  lancamento: 'Lançamento',
  cliente: 'Cliente',
  trabalho: 'Trabalho da Produção',
  nota_fiscal: 'Nota fiscal',
};

/** Tabelas que podem voltar da Lixeira (nada fora desta lista é reinserido). */
const TABELAS_PERMITIDAS = new Set([
  'orcamentos_leads', 'contratos', 'lancamentos_financeiros', 'agendamentos',
  'clientes', 'trabalhos_edicao', 'notas_fiscais',
]);

/** Campos que não devem voltar: a cobrança do Asaas já foi cancelada ao excluir. */
function limparLinha(tabela: string, linha: Record<string, unknown>) {
  const copia = { ...linha };
  // Coluna calculada pelo banco (não aceita valor ao inserir de volta).
  delete copia.telefone_normalizado;
  if (tabela !== 'lancamentos_financeiros') return copia;
  delete copia.asaas_cobranca_id;
  delete copia.asaas_link;
  delete copia.asaas_status;
  return copia;
}

/** Guarda uma cópia antes de excluir. Devolve o id na Lixeira, ou null se não deu para guardar. */
export async function guardarNaLixeira(tipo: TipoLixeira, titulo: string, partes: ParteLixeira[]): Promise<string | null> {
  const dados = partes
    .filter((parte) => TABELAS_PERMITIDAS.has(parte.tabela) && parte.linhas.length > 0)
    .map((parte) => ({ tabela: parte.tabela, linhas: parte.linhas.map((linha) => limparLinha(parte.tabela, linha)) }));
  if (!dados.length) return null;
  try {
    const { data, error } = await createClient()
      .from('lixeira')
      .insert({ tipo, titulo: titulo.slice(0, 200), dados })
      .select('id')
      .single();
    if (error) return null;
    const lixeiraId = String(data.id);
    // A tela principal mostra o aviso com o botão "Desfazer".
    window.dispatchEvent(new CustomEvent(EVENTO_LIXEIRA, { detail: { id: lixeiraId, tipo, titulo } }));
    return lixeiraId;
  } catch {
    return null;
  }
}

/** Lê uma linha inteira (para guardar na Lixeira) sem travar a exclusão se falhar. */
export async function lerParaLixeira(tabela: string, coluna: string, valores: string[]): Promise<Record<string, unknown>[]> {
  if (!valores.length) return [];
  try {
    const { data } = await createClient().from(tabela).select('*').in(coluna, valores);
    return (data || []) as Record<string, unknown>[];
  } catch {
    return [];
  }
}

export async function listarLixeira(): Promise<{ itens: ItemLixeira[]; disponivel: boolean }> {
  const supabase = createClient();
  const limite = new Date(Date.now() - DIAS_NA_LIXEIRA * 24 * 60 * 60 * 1000).toISOString();
  // Limpa o que já passou dos 30 dias.
  await supabase.from('lixeira').delete().lt('apagado_em', limite);
  const { data, error } = await supabase
    .from('lixeira')
    .select('id, tipo, titulo, dados, apagado_em')
    .order('apagado_em', { ascending: false })
    .limit(200);
  if (error) return { itens: [], disponivel: false };
  return { itens: (data || []) as ItemLixeira[], disponivel: true };
}

/** Devolve tudo para o lugar. Lança erro com texto simples se algo falhar. */
export async function recuperarDaLixeira(id: string): Promise<ItemLixeira> {
  const supabase = createClient();
  const { data, error } = await supabase.from('lixeira').select('id, tipo, titulo, dados, apagado_em').eq('id', id).maybeSingle();
  if (error || !data) throw new Error('Esse item não está mais na Lixeira.');
  const item = data as ItemLixeira;
  for (const parte of item.dados || []) {
    if (!TABELAS_PERMITIDAS.has(parte.tabela) || !parte.linhas?.length) continue;
    const { error: erroVolta } = await supabase.from(parte.tabela).upsert(parte.linhas, { onConflict: 'id' });
    if (erroVolta) {
      throw new Error(/foreign|violates/i.test(erroVolta.message)
        ? 'Não deu para recuperar: algo ligado a este item (por exemplo, o cliente) também foi excluído. Recupere esse outro item primeiro.'
        : `Não deu para recuperar agora: ${erroVolta.message}`);
    }
  }
  await supabase.from('lixeira').delete().eq('id', id);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENTO_RECUPERADO));
  return item;
}

export async function apagarDeVez(id: string) {
  const { error } = await createClient().from('lixeira').delete().eq('id', id);
  if (error) throw new Error('Não foi possível apagar da Lixeira agora.');
}
