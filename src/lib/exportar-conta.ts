import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

// Exporta todos os dados de uma conta (direito de portabilidade da LGPD).
// Tokens, segredos e chaves ficam de fora.

const TABELAS = [
  'configuracoes_usuario',
  'clientes',
  'orcamentos_leads',
  'orcamentos_historico',
  'contratos',
  'agendamentos',
  'lancamentos_financeiros',
  'trabalhos_edicao',
  'conversas_whatsapp',
  'templates_contrato',
  'modelos_contrato',
  'webhooks_formularios',
  'trilha_auditoria',
  'whatsapp_conexoes',
] as const;

const CAMPO_SECRETO = /token|secret|senha|cifrad|_key$|channel_id|resource_id/i;

function limpar(linha: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(linha).filter(([chave]) => !CAMPO_SECRETO.test(chave)));
}

export async function exportarDadosConta(admin: SupabaseClient, userId: string, email: string) {
  const dados: Record<string, unknown[]> = {};
  const avisos: string[] = [];
  for (const tabela of TABELAS) {
    const { data, error } = await admin.from(tabela).select('*').eq('user_id', userId).limit(20000);
    if (error) {
      avisos.push(`${tabela}: não exportada (${error.code || 'erro'})`);
      continue;
    }
    dados[tabela] = (data || []).map((linha) => limpar(linha as Record<string, unknown>));
  }
  return {
    gerado_em: new Date().toISOString(),
    conta: { id: userId, email },
    observacao: 'Exportação completa dos dados desta conta no CRM. Tokens, senhas e chaves não são incluídos.',
    avisos,
    dados,
  };
}

export function respostaArquivoJson(conteudo: unknown, nomeArquivo: string) {
  return new Response(JSON.stringify(conteudo, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nomeArquivo}"`,
      'Cache-Control': 'no-store',
    },
  });
}
