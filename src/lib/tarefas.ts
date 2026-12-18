import { createClient } from '@/lib/supabase/client';

// Tarefas com data ("ligar sexta para a Ana"), ligadas ou não a um cliente.
// Aparecem no Início no dia certo e na ficha do cliente.

export interface TarefaCRM {
  id: string;
  cliente_id: string | null;
  cliente_nome: string | null;
  titulo: string;
  data: string;
  feita_em: string | null;
  created_at: string;
}

export const EVENTO_TAREFAS = 'crm:tarefas';

function avisarMudanca() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENTO_TAREFAS));
}

function erroAmigavel(mensagem: string) {
  return /relation|does not exist|schema cache/i.test(mensagem)
    ? 'As tarefas ainda não foram ativadas no banco. Rode o SQL "lixeira e tarefas" no Supabase.'
    : mensagem;
}

/** Tarefas abertas até a data informada (inclui as atrasadas). */
export async function listarTarefasAte(data: string): Promise<{ tarefas: TarefaCRM[]; disponivel: boolean }> {
  const { data: linhas, error } = await createClient()
    .from('tarefas')
    .select('id, cliente_id, cliente_nome, titulo, data, feita_em, created_at')
    .is('feita_em', null)
    .lte('data', data)
    .order('data', { ascending: true })
    .limit(50);
  if (error) return { tarefas: [], disponivel: false };
  return { tarefas: (linhas || []) as TarefaCRM[], disponivel: true };
}

export async function listarTarefasDoCliente(clienteId: string): Promise<{ tarefas: TarefaCRM[]; disponivel: boolean }> {
  const { data: linhas, error } = await createClient()
    .from('tarefas')
    .select('id, cliente_id, cliente_nome, titulo, data, feita_em, created_at')
    .eq('cliente_id', clienteId)
    .order('data', { ascending: false })
    .limit(100);
  if (error) return { tarefas: [], disponivel: false };
  return { tarefas: (linhas || []) as TarefaCRM[], disponivel: true };
}

export async function criarTarefa(dados: { titulo: string; data: string; clienteId?: string | null; clienteNome?: string | null }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessão expirada. Entre novamente.');
  const { data, error } = await supabase
    .from('tarefas')
    .insert({ user_id: user.id, titulo: dados.titulo.trim().slice(0, 300), data: dados.data, cliente_id: dados.clienteId || null, cliente_nome: dados.clienteNome || null })
    .select('id, cliente_id, cliente_nome, titulo, data, feita_em, created_at')
    .single();
  if (error) throw new Error(erroAmigavel(`Não foi possível criar a tarefa: ${error.message}`));
  avisarMudanca();
  return data as TarefaCRM;
}

export async function marcarTarefa(id: string, feita: boolean) {
  const { error } = await createClient().from('tarefas').update({ feita_em: feita ? new Date().toISOString() : null }).eq('id', id);
  if (error) throw new Error(erroAmigavel('Não foi possível atualizar a tarefa.'));
  avisarMudanca();
}

export async function excluirTarefa(id: string) {
  const { error } = await createClient().from('tarefas').delete().eq('id', id);
  if (error) throw new Error(erroAmigavel('Não foi possível apagar a tarefa.'));
  avisarMudanca();
}
