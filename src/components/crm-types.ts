export interface ContratoCRM {
  id: string;
  titulo_projeto: string;
  tipo_trabalho: string;
  valor_total: number;
  status: string;
  token_assinatura: string;
  conteudo_final?: string | null;
  texto_contrato_gerado?: string | null;
  numero_contrato?: string | null;
  valor_sinal?: number | null;
  vencimento_sinal?: string | null;
  quantidade_parcelas?: number | null;
  data_evento?: string | null;
  horario_evento?: string | null;
  local_evento?: string | null;
  forma_pagamento?: string | null;
  template_id?: string | null;
  incluir_termo_imagem?: boolean;
  termo_imagem_aceito?: boolean | null;
  texto_termo_imagem?: string | null;
  assinatura_base64?: string | null;
  created_at?: string | null;
  criado_por?: string | null;
  assinado_em?: string | null;
  assinado_ip?: string | null;
  assinado_user_agent?: string | null;
  /** Quando o link foi mandado ao cliente pelo CRM (WhatsApp ou copiado). */
  link_enviado_em?: string | null;
  lembrete_assinatura_qtd?: number | null;
  lembrete_assinatura_em?: string | null;
  lembrete_ativo?: boolean | null;
  lembrete_ativado_em?: string | null;
  /** Orçamento do funil que originou o contrato. */
  orcamento_id?: string | null;
  cliente_id?: string | null;
  clientes?: {
    nome?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    origem?: string | null;
    cpf?: string | null;
    rg?: string | null;
    endereco?: string | null;
    instagram?: string | null;
    cep?: string | null;
    numero_endereco?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    cidade?: string | null;
    estado?: string | null;
    data_nascimento?: string | null;
    estado_civil?: string | null;
    profissao?: string | null;
    nacionalidade?: string | null;
    orgao_emissor_rg?: string | null;
    razao_social?: string | null;
    nome_fantasia?: string | null;
    responsavel_nome?: string | null;
    responsavel_cpf?: string | null;
    responsavel_cargo?: string | null;
    inscricao_estadual_municipal?: string | null;
    email_financeiro?: string | null;
  } | null;
}

export interface LancamentoFinanceiroCRM {
  id: string;
  tipo: 'receita' | 'despesa';
  categoria: string;
  descricao: string;
  valor: number;
  data_vencimento: string;
  data_pagamento?: string | null;
  eh_sinal: boolean;
  status: string;
  contrato_id?: string | null;
  contratos?: { titulo_projeto?: string | null } | null;
  asaas_cobranca_id?: string | null;
  asaas_link?: string | null;
  asaas_status?: string | null;
}
