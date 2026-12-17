import { renderizarTextoContrato } from '@/lib/contract-templates';
import { formatarDataLocal, formatarMoeda } from '@/lib/crm-format';
import { variaveisContratoExtra, type CamposExtraCliente } from '@/lib/dados-cliente-extra';

/**
 * Monta o texto final do contrato da página pública /fechar.
 * É usado no navegador (para o cliente ler) e no servidor (para conferir e gravar
 * exatamente o mesmo texto), então as duas pontas precisam gerar o mesmo resultado.
 */

export interface DadosClienteFechamento {
  nome: string;
  cpf: string;
  rg: string;
  email: string;
  whatsapp: string;
  instagram: string;
  cep: string;
  rua: string;
  bairro: string;
  cidade: string;
  estado: string;
  numero_endereco: string;
  complemento: string;
}

export const CAMPOS_CLIENTE_FECHAMENTO: Array<keyof DadosClienteFechamento> = [
  'nome', 'cpf', 'rg', 'email', 'whatsapp', 'instagram', 'cep', 'rua', 'bairro',
  'cidade', 'estado', 'numero_endereco', 'complemento',
];

export interface ContratoParaTexto {
  numero_contrato?: string | null;
  tipo_trabalho?: string | null;
  valor_total: number;
  valor_sinal: number;
  quantidade_parcelas?: number | null;
  vencimento_sinal?: string | null;
  data_evento?: string | null;
  horario_evento?: string | null;
  local_evento?: string | null;
  forma_pagamento?: string | null;
  conteudo_final?: string | null;
  texto_contrato_gerado?: string | null;
}

export interface ProdutoraParaTexto {
  nome_produtora?: string | null;
  documento_produtora?: string | null;
  endereco_produtora?: string | null;
  cidade_foro?: string | null;
}

export function juntarEnderecoCliente(dados: DadosClienteFechamento) {
  return [
    [dados.rua, dados.numero_endereco].filter(Boolean).join(', '),
    dados.complemento,
    dados.bairro,
    [dados.cidade, dados.estado].filter(Boolean).join(' - '),
    dados.cep ? `CEP ${dados.cep}` : '',
  ].filter(Boolean).join(', ');
}

/** Data de hoje no fuso do Brasil, igual no celular do cliente e no servidor. */
export function dataAtualBrasil(agora = new Date()) {
  return agora.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function montarTextoContratoPublico({
  contrato,
  produtora,
  cliente,
  documentos,
  extra,
  dataAtual = dataAtualBrasil(),
}: {
  contrato: ContratoParaTexto;
  produtora: ProdutoraParaTexto | null | undefined;
  cliente: DadosClienteFechamento;
  documentos: string;
  extra: CamposExtraCliente;
  dataAtual?: string;
}) {
  const valorTotal = Number(contrato.valor_total) || 0;
  const valorSinal = Number(contrato.valor_sinal) || 0;
  const parcelas = Math.max(1, Number(contrato.quantidade_parcelas) || 1);
  const saldo = Math.max(0, valorTotal - valorSinal);
  return renderizarTextoContrato(contrato.texto_contrato_gerado || contrato.conteudo_final || '', {
    numero_contrato: contrato.numero_contrato || '',
    nome_cliente: cliente.nome,
    cpf_cliente: documentos,
    rg_cliente: cliente.rg,
    ...variaveisContratoExtra(extra),
    email_cliente: cliente.email,
    telefone_cliente: cliente.whatsapp,
    endereco_cliente: juntarEnderecoCliente(cliente),
    instagram_cliente: cliente.instagram,
    cep_cliente: cliente.cep,
    cidade_cliente: cliente.cidade,
    estado_cliente: cliente.estado,
    tipo_trabalho: contrato.tipo_trabalho || '',
    data_evento: contrato.data_evento ? formatarDataLocal(contrato.data_evento) : '',
    horario_evento: contrato.horario_evento || '',
    local_evento: contrato.local_evento || '',
    valor_total: formatarMoeda(valorTotal),
    valor_sinal: formatarMoeda(valorSinal),
    saldo_restante: formatarMoeda(saldo),
    quantidade_parcelas: parcelas,
    valor_parcela: formatarMoeda(saldo / parcelas),
    vencimento_sinal: contrato.vencimento_sinal ? formatarDataLocal(contrato.vencimento_sinal) : '',
    forma_pagamento: contrato.forma_pagamento || 'Conforme acordado entre as partes',
    nome_produtora: produtora?.nome_produtora || '',
    documento_produtora: produtora?.documento_produtora || '',
    endereco_produtora: produtora?.endereco_produtora || '',
    cidade_foro: produtora?.cidade_foro || '',
    data_atual: dataAtual,
  });
}

/** Compara dois textos de contrato ignorando só diferenças de quebra de linha e espaços nas pontas. */
export function textosContratoIguais(a: string, b: string) {
  const normalizar = (texto: string) => texto.replace(/\r\n?/g, '\n').trim();
  return normalizar(a) === normalizar(b);
}
