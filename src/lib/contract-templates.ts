import { descreverDocumentos } from '@/lib/documento-cliente';

export interface ContratoTemplate {
  id: string;
  nome: string;
  texto: string;
  user_id?: string;
  updated_at?: string;
}

export interface DadosContratoTemplate extends Record<string, string | number | null | undefined> {
  numero_contrato?: string;
  nome_cliente?: string;
  cpf_cliente?: string;
  /** "CPF 000...", "CNPJ 00..." ou os dois. Calculado a partir de cpf_cliente quando não for informado. */
  documento_cliente?: string;
  rg_cliente?: string;
  email_cliente?: string;
  telefone_cliente?: string;
  endereco_cliente?: string;
  instagram_cliente?: string;
  cep_cliente?: string;
  cidade_cliente?: string;
  estado_cliente?: string;
  razao_social_cliente?: string;
  nome_fantasia_cliente?: string;
  responsavel_nome_cliente?: string;
  responsavel_cpf_cliente?: string;
  responsavel_cargo_cliente?: string;
  inscricao_cliente?: string;
  email_financeiro_cliente?: string;
  estado_civil_cliente?: string;
  profissao_cliente?: string;
  nacionalidade_cliente?: string;
  data_nascimento_cliente?: string;
  orgao_emissor_rg_cliente?: string;
  tipo_trabalho?: string;
  data_evento?: string;
  horario_evento?: string;
  local_evento?: string;
  valor_total?: string | number;
  valor_sinal?: string | number;
  saldo_restante?: string | number;
  quantidade_parcelas?: string | number;
  valor_parcela?: string | number;
  vencimento_sinal?: string;
  forma_pagamento?: string;
  nome_produtora?: string;
  documento_produtora?: string;
  endereco_produtora?: string;
  cidade_foro?: string;
  instagram_produtora?: string;
  site_produtora?: string;
  portfolio_produtora?: string;
  telefone_produtora?: string;
  email_produtora?: string;
  data_atual?: string;
}

export const VARIAVEIS_CONTRATO = [
  { chave: 'numero_contrato', titulo: 'Número do contrato' },
  { chave: 'nome_cliente', titulo: 'Nome do cliente' },
  { chave: 'documento_cliente', titulo: 'CPF/CNPJ do cliente (com o nome do documento)' },
  { chave: 'cpf_cliente', titulo: 'CPF/CNPJ do cliente (só os números)' },
  { chave: 'rg_cliente', titulo: 'RG do cliente' },
  { chave: 'email_cliente', titulo: 'E-mail do cliente' },
  { chave: 'telefone_cliente', titulo: 'Telefone do cliente' },
  { chave: 'endereco_cliente', titulo: 'Endereço do cliente' },
  { chave: 'instagram_cliente', titulo: 'Instagram do cliente' },
  { chave: 'cep_cliente', titulo: 'CEP do cliente' },
  { chave: 'cidade_cliente', titulo: 'Cidade do cliente' },
  { chave: 'estado_cliente', titulo: 'Estado do cliente' },
  { chave: 'razao_social_cliente', titulo: 'Razão social (empresa)' },
  { chave: 'nome_fantasia_cliente', titulo: 'Nome fantasia (empresa)' },
  { chave: 'responsavel_nome_cliente', titulo: 'Responsável que assina (empresa)' },
  { chave: 'responsavel_cpf_cliente', titulo: 'CPF do responsável (empresa)' },
  { chave: 'responsavel_cargo_cliente', titulo: 'Cargo do responsável (empresa)' },
  { chave: 'inscricao_cliente', titulo: 'Inscrição estadual ou municipal (empresa)' },
  { chave: 'email_financeiro_cliente', titulo: 'E-mail financeiro (empresa)' },
  { chave: 'estado_civil_cliente', titulo: 'Estado civil (pessoa física)' },
  { chave: 'profissao_cliente', titulo: 'Profissão (pessoa física)' },
  { chave: 'nacionalidade_cliente', titulo: 'Nacionalidade (pessoa física)' },
  { chave: 'data_nascimento_cliente', titulo: 'Data de nascimento (pessoa física)' },
  { chave: 'orgao_emissor_rg_cliente', titulo: 'Órgão emissor do RG (pessoa física)' },
  { chave: 'tipo_trabalho', titulo: 'Tipo de trabalho' },
  { chave: 'data_evento', titulo: 'Data do evento' },
  { chave: 'horario_evento', titulo: 'Horário do evento' },
  { chave: 'local_evento', titulo: 'Local do evento' },
  { chave: 'valor_total', titulo: 'Valor total' },
  { chave: 'valor_sinal', titulo: 'Valor do sinal' },
  { chave: 'saldo_restante', titulo: 'Saldo restante' },
  { chave: 'quantidade_parcelas', titulo: 'Quantidade de parcelas' },
  { chave: 'valor_parcela', titulo: 'Valor da parcela' },
  { chave: 'vencimento_sinal', titulo: 'Vencimento do sinal' },
  { chave: 'forma_pagamento', titulo: 'Forma de pagamento' },
  { chave: 'nome_produtora', titulo: 'Nome da produtora' },
  { chave: 'documento_produtora', titulo: 'Documento da produtora' },
  { chave: 'endereco_produtora', titulo: 'Endereço da produtora' },
  { chave: 'cidade_foro', titulo: 'Cidade do foro' },
  { chave: 'instagram_produtora', titulo: 'Instagram da produtora' },
  { chave: 'site_produtora', titulo: 'Site da produtora' },
  { chave: 'portfolio_produtora', titulo: 'Portfólio da produtora' },
  { chave: 'telefone_produtora', titulo: 'Telefone da produtora' },
  { chave: 'email_produtora', titulo: 'E-mail da produtora' },
  { chave: 'data_atual', titulo: 'Data atual' },
] as const;

const clausulasCompartilhadas = `\n\n1. IDENTIFICAÇÃO DAS PARTES\nCONTRATADA: {{nome_produtora}}, inscrita no documento {{documento_produtora}}, com sede em {{endereco_produtora}}.\nCONTRATANTE: {{nome_cliente}}, {{documento_cliente}}, RG {{rg_cliente}}, e-mail {{email_cliente}}, telefone {{telefone_cliente}}, residente em {{endereco_cliente}}.\n\n2. OBJETO, DATA E LOCAL\nA CONTRATADA prestará os serviços de {{tipo_trabalho}} em {{data_evento}}, no horário de {{horario_evento}}, em {{local_evento}}. A cobertura e os entregáveis correspondem ao escopo acordado entre as partes.\n\n3. VALORES E PAGAMENTO\nPelos serviços, a CONTRATANTE pagará o total de {{valor_total}}, sendo {{valor_sinal}} a título de sinal, com vencimento em {{vencimento_sinal}}. O saldo restante de {{saldo_restante}} será pago em {{quantidade_parcelas}} parcela(s) de {{valor_parcela}}, conforme {{forma_pagamento}}. A data somente será reservada após a confirmação do pagamento do sinal. A ausência de pagamento até o vencimento acordado libera a data para nova contratação.\n\n4. PRAZO DE ENTREGA\nO material final será entregue em até 30 (trinta) dias úteis após a realização do trabalho, salvo prazo diferente formalmente acordado. A CONTRATADA comunicará eventual necessidade de extensão por força maior.\n\n5. CANCELAMENTO E REAGENDAMENTO\nPedidos de reagendamento devem ser comunicados por escrito e ficam sujeitos à disponibilidade da CONTRATADA. Em caso de cancelamento pela CONTRATANTE, valores já pagos poderão ser retidos na medida permitida pela legislação aplicável e conforme despesas e serviços já realizados. Se a CONTRATADA precisar cancelar, oferecerá nova data ou devolverá os valores relativos aos serviços não prestados.\n\n6. DISPOSIÇÕES GERAIS\nAs partes comprometem-se a cooperar para a execução do serviço. Alterações de escopo, data ou entregáveis devem ser registradas por escrito.\n\n7. FORO\nFica eleito o foro da comarca de {{cidade_foro}} para dirimir questões decorrentes deste instrumento, ressalvadas as normas legais de competência aplicáveis.\n\n{{cidade_foro}}, {{data_atual}}.\n\nCONTRATADA: {{nome_produtora}}\nCONTRATANTE: {{nome_cliente}}`;

export const TEMPLATES_CONTRATO_PADRAO: ContratoTemplate[] = [
  {
    id: 'padrao-ensaio',
    nome: 'Ensaio Fotográfico',
    texto: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS FOTOGRÁFICOS\n{{numero_contrato}}${clausulasCompartilhadas.replace('serviços de {{tipo_trabalho}}', 'ensaio fotográfico ({{tipo_trabalho}})')}`,
  },
  {
    id: 'padrao-casamento',
    nome: 'Casamento (Foto e/ou Filmagem)',
    texto: `CONTRATO DE COBERTURA AUDIOVISUAL DE CASAMENTO\n{{numero_contrato}}${clausulasCompartilhadas.replace('serviços de {{tipo_trabalho}}', 'cobertura fotográfica e/ou filmagem do casamento ({{tipo_trabalho}})')}`,
  },
  {
    id: 'padrao-corporativo',
    nome: 'Evento Corporativo / Comercial',
    texto: `CONTRATO DE SERVIÇOS AUDIOVISUAIS CORPORATIVOS\n{{numero_contrato}}${clausulasCompartilhadas.replace('serviços de {{tipo_trabalho}}', 'cobertura audiovisual corporativa/comercial ({{tipo_trabalho}})')}`,
  },
  {
    id: 'padrao-formatura',
    nome: 'Formatura / Evento Social',
    texto: `CONTRATO DE COBERTURA AUDIOVISUAL DE EVENTO SOCIAL\n{{numero_contrato}}${clausulasCompartilhadas.replace('serviços de {{tipo_trabalho}}', 'cobertura audiovisual de formatura/evento social ({{tipo_trabalho}})')}`,
  },
];

const CAMPOS_PREENCHIDOS_NO_LINK = new Set([
  'cpf_cliente',
  'documento_cliente',
  'rg_cliente',
  'email_cliente',
  'telefone_cliente',
  'endereco_cliente',
  'instagram_cliente',
  'cep_cliente',
  'cidade_cliente',
  'estado_cliente',
  'nome_cliente',
]);

export function renderizarTextoContrato(
  templateTexto: string,
  dados: DadosContratoTemplate,
  modoPreview = false,
) {
  // Modelos antigos escrevem "CPF {{cpf_cliente}}". Com CNPJ isso ficaria errado,
  // então o trecho vira o documento certo ("CPF ...", "CNPJ ..." ou os dois).
  let texto = templateTexto.replace(/\bCPF\s*(?:n[º°o]\.?\s*)?:?\s*\{\{\s*cpf_cliente\s*\}\}/gi, '{{documento_cliente}}');
  // Sem RG (empresa, por exemplo), o trecho ", RG ..." sai do texto final em vez de ficar vazio.
  if (!modoPreview && !String(dados.rg_cliente ?? '').trim()) {
    texto = texto.replace(/,?\s*\bRG\s*(?:n[º°o]\.?\s*)?:?\s*\{\{\s*rg_cliente\s*\}\}/gi, '');
  }
  const valores: DadosContratoTemplate = {
    ...dados,
    documento_cliente: dados.documento_cliente ?? descreverDocumentos(String(dados.cpf_cliente ?? '')),
  };
  return texto.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (variavel, chave: string) => {
    const valor = valores[chave];
    if (valor !== null && valor !== undefined && String(valor).trim()) return String(valor);
    if (modoPreview && CAMPOS_PREENCHIDOS_NO_LINK.has(chave)) {
      return '[A preencher pelo cliente no link]';
    }
    return '';
  });
}
