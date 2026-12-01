// Quem da equipe da administração pode fazer o quê.
// Usado no servidor (que é quem manda) e na tela (só para esconder botões).

export type Papel = 'dono' | 'suporte' | 'financeiro' | 'leitura';

export type Permissao =
  | 'ver'
  | 'contas_criar'
  | 'novo_link'
  | 'suporte'
  | 'derrubar_sessoes'
  | 'plano'
  | 'somente_leitura'
  | 'reativar_leitura'
  | 'suspender'
  | 'reativar'
  | 'encerrar'
  | 'apagar'
  | 'exportar'
  | 'avisos'
  | 'equipe';

const TABELA: Record<Papel, Permissao[] | 'tudo'> = {
  dono: 'tudo',
  suporte: ['ver', 'contas_criar', 'novo_link', 'suporte', 'derrubar_sessoes'],
  financeiro: ['ver', 'plano', 'somente_leitura', 'reativar_leitura'],
  leitura: ['ver'],
};

export function pode(papel: Papel | null | undefined, permissao: Permissao) {
  if (!papel) return false;
  const lista = TABELA[papel];
  return lista === 'tudo' || lista.includes(permissao);
}

export function papelValido(valor: unknown): Papel | null {
  return valor === 'dono' || valor === 'suporte' || valor === 'financeiro' || valor === 'leitura' ? valor : null;
}

export const NOMES_PAPEIS: Record<Papel, { nome: string; explica: string }> = {
  dono: { nome: 'Dono', explica: 'Pode tudo, inclusive suspender, encerrar, apagar contas e mexer na equipe.' },
  suporte: { nome: 'Suporte', explica: 'Cria contas, gera links de acesso, abre o modo suporte e derruba sessões.' },
  financeiro: { nome: 'Financeiro', explica: 'Mexe nos planos e pode pôr ou tirar uma conta do somente leitura.' },
  leitura: { nome: 'Só leitura', explica: 'Só olha: visão geral, contas e registro. Não muda nada.' },
};
