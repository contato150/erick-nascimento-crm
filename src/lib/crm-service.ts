import { createClient } from '@/lib/supabase/client';
import { dataLocalHoje, chaveDataLocal } from '@/lib/crm-format';
import { dataDoFim, terminaNoDiaSeguinte } from '@/lib/horario-evento';
import { checklistDaEtapa, prazoPadraoDias, somarDias } from '@/lib/producao';
import { TEMPLATES_CONTRATO_PADRAO, type ContratoTemplate } from '@/lib/contract-templates';
import { guardarNaLixeira, lerParaLixeira } from '@/lib/lixeira';

interface SupabaseError {
  message: string;
  code?: string;
}

export type RegimeTributario = 'mei' | 'simples' | 'personalizado';
export type CategoriaCustoFixo = 'Imposto' | 'Software' | 'Infraestrutura' | 'Outros';
export type DestinoTransbordoFixos = 'caixa_livre' | 'equipamentos';

export interface CustoFixoMensal {
  id: string;
  nome: string;
  valor: number;
  categoria: CategoriaCustoFixo;
}

export interface ConfiguracoesFinanceiras {
  regime_tributario: RegimeTributario;
  aliquota_imposto: number;
  pct_equipamentos: number;
  pct_caixa_livre: number;
  pct_operacional: number;
  pct_pro_labore: number;
  pct_fixos_manual: number | null;
  custo_km_moto: number;
  custo_km_carro: number;
  taxa_cliente_km_moto: number;
  taxa_cliente_km_carro: number;
  raio_isento_km: number;
  custos_fixos_mensais: CustoFixoMensal[];
  margem_seguranca_fixos: number;
  destino_transbordo_fixos: DestinoTransbordoFixos;
}

export interface ConfiguracoesProdutora {
  nome_produtora: string;
  documento_produtora: string;
  endereco_produtora: string;
  cidade_foro: string;
  termo_imagem_padrao: string;
  instagram_produtora: string;
  site_produtora: string;
  portfolio_produtora: string;
  telefone_produtora: string;
  email_produtora: string;
}

export type ModalidadeTrabalho = 'fotografia' | 'audiovisual' | 'foto_video';

export interface TipoTrabalhoConfigurado {
  id: string;
  nome: string;
  cor: string;
  modalidade: ModalidadeTrabalho;
}

export interface CampoPersonalizadoCliente {
  id: string;
  nome: string;
  tipo: 'texto' | 'numero' | 'data';
  obrigatorio: boolean;
}

export interface TagCliente {
  id: string;
  nome: string;
  cor: string;
}

export type PreferenciasAvisos = {
  produtora: {
    novo_lead: boolean;
    contrato_assinado: boolean;
    pagamento_confirmado: boolean;
    parcela_vencendo: boolean;
    lembrete_agenda: boolean;
  };
  cliente: {
    link_contrato_assinatura: boolean;
    lembrete_assinatura: boolean;
    confirmacao_data_sinal: boolean;
    lembrete_pre_evento: boolean;
    lembrete_vencimento: boolean;
  };
};

export interface ConfiguracoesUsuario {
  avatar_url: string;
  capa_url: string;
  nome_completo: string;
  email_contato: string;
  telefone_contato: string;
  fuso_horario: string;
  cep_produtora: string;
  logradouro_produtora: string;
  numero_produtora: string;
  cidade_produtora: string;
  estado_produtora: string;
  instagram_produtora: string;
  site_produtora: string;
  portfolio_produtora: string;
  moeda: 'BRL' | 'USD' | 'EUR';
  meta_contratos_mes: number;
  meta_orcamentos_mes: number;
  meta_taxa_conversao: number;
  meta_ticket_medio: number;
  categorias_despesa: string[];
  tipos_trabalho: TipoTrabalhoConfigurado[];
  origens_orcamento: string[];
  campos_personalizados_cliente: CampoPersonalizadoCliente[];
  tags_clientes: TagCliente[];
  modo_exibicao_contrato: 'titulo_agendamento' | 'nome_cliente';
  preferencias_avisos: PreferenciasAvisos;
}

export type PerfilUsuarioInput = Pick<
  ConfiguracoesUsuario,
  | 'avatar_url'
  | 'capa_url'
  | 'nome_completo'
  | 'email_contato'
  | 'telefone_contato'
  | 'fuso_horario'
  | 'cep_produtora'
  | 'logradouro_produtora'
  | 'numero_produtora'
  | 'cidade_produtora'
  | 'estado_produtora'
  | 'instagram_produtora'
  | 'site_produtora'
  | 'portfolio_produtora'
> & Pick<ConfiguracoesProdutora, 'nome_produtora' | 'documento_produtora'>;

export interface ConfiguracoesDinheiroInput {
  moeda: ConfiguracoesUsuario['moeda'];
  meta_contratos_mes: number;
  meta_orcamentos_mes: number;
  meta_taxa_conversao: number;
  meta_ticket_medio: number;
  categorias_despesa: string[];
  sincronizar_meta_mensal?: boolean;
}

export interface ComoVoceTrabalhaInput {
  tipos_trabalho: TipoTrabalhoConfigurado[];
  origens_orcamento: string[];
  campos_personalizados_cliente: CampoPersonalizadoCliente[];
  tags_clientes: TagCliente[];
  modo_exibicao_contrato: ConfiguracoesUsuario['modo_exibicao_contrato'];
}

export type FuncaoEquipe =
  | 'Fotógrafo'
  | 'Filmmaker'
  | 'Editor'
  | 'Assistente'
  | 'Comercial / Atendimento'
  | 'Administrador';

export type PermissaoEquipe =
  | 'inicio'
  | 'agenda'
  | 'contratos'
  | 'financeiro'
  | 'vendas'
  | 'producao'
  | 'configuracoes';

export interface EquipeMembroCRM {
  id: string;
  nome: string;
  email: string;
  funcao: FuncaoEquipe;
  permissoes: PermissaoEquipe[];
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export interface EquipeMembroInput {
  nome: string;
  email: string;
  funcao: FuncaoEquipe;
  permissoes: PermissaoEquipe[];
  ativo?: boolean;
}

export const PREFERENCIAS_AVISOS_PADRAO: PreferenciasAvisos = {
  produtora: {
    novo_lead: true,
    contrato_assinado: true,
    pagamento_confirmado: true,
    parcela_vencendo: true,
    lembrete_agenda: true,
  },
  cliente: {
    link_contrato_assinatura: true,
    lembrete_assinatura: true,
    confirmacao_data_sinal: true,
    lembrete_pre_evento: true,
    lembrete_vencimento: true,
  },
};

export const CONFIGURACOES_USUARIO_PADRAO: ConfiguracoesUsuario = {
  avatar_url: '',
  capa_url: '',
  nome_completo: '',
  email_contato: '',
  telefone_contato: '',
  fuso_horario: 'America/Sao_Paulo',
  cep_produtora: '',
  logradouro_produtora: '',
  numero_produtora: '',
  cidade_produtora: '',
  estado_produtora: '',
  instagram_produtora: '',
  site_produtora: '',
  portfolio_produtora: '',
  moeda: 'BRL',
  meta_contratos_mes: 5,
  meta_orcamentos_mes: 20,
  meta_taxa_conversao: 30,
  meta_ticket_medio: 2000,
  categorias_despesa: ['Equipamento', 'Freelancer / Equipe', 'Transporte', 'Software / Assinatura', 'Marketing', 'Outros'],
  tipos_trabalho: [],
  origens_orcamento: ['Instagram', 'Facebook', 'Google', 'Indicação', 'WhatsApp', 'Site', 'Outro'],
  campos_personalizados_cliente: [],
  tags_clientes: [],
  modo_exibicao_contrato: 'titulo_agendamento',
  preferencias_avisos: PREFERENCIAS_AVISOS_PADRAO,
};

export const CONFIGURACOES_PRODUTORA_PADRAO: ConfiguracoesProdutora = {
  nome_produtora: 'Erick Nascimento',
  documento_produtora: '',
  endereco_produtora: '',
  cidade_foro: '',
  instagram_produtora: '',
  site_produtora: '',
  portfolio_produtora: '',
  telefone_produtora: '',
  email_produtora: '',
  termo_imagem_padrao: 'A CONTRATANTE autoriza, de forma gratuita e não exclusiva, o uso de sua imagem e voz captadas durante o serviço para divulgação do portfólio da CONTRATADA, em redes sociais, site e materiais institucionais. Esta autorização pode ser revogada por solicitação escrita para usos futuros, respeitados os materiais já publicados e a legislação aplicável.',
};

export const CUSTOS_FIXOS_MENSAIS_PADRAO: CustoFixoMensal[] = [
  { id: 'das-mei', nome: 'DAS-MEI Serviços', valor: 86.05, categoria: 'Imposto' },
  { id: 'adobe', nome: 'Adobe', valor: 130, categoria: 'Software' },
  { id: 'nuvem-galeria', nome: 'Nuvem/Galeria', valor: 60, categoria: 'Infraestrutura' },
];

export const CONFIGURACOES_FINANCEIRAS_PADRAO: ConfiguracoesFinanceiras = {
  regime_tributario: 'mei',
  aliquota_imposto: 6,
  pct_equipamentos: 15,
  pct_caixa_livre: 15,
  pct_operacional: 13,
  pct_pro_labore: 50,
  pct_fixos_manual: null,
  custo_km_moto: 0.8,
  custo_km_carro: 1.6,
  taxa_cliente_km_moto: 1.8,
  taxa_cliente_km_carro: 3,
  raio_isento_km: 15,
  custos_fixos_mensais: CUSTOS_FIXOS_MENSAIS_PADRAO,
  margem_seguranca_fixos: 100,
  destino_transbordo_fixos: 'caixa_livre',
};

function numeroNaoNegativoOuPadrao(valor: unknown, padrao: number) {
  if (valor === null || valor === undefined || valor === '') return padrao;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= 0 ? numero : padrao;
}

function percentualManualOuNulo(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= 0 && numero <= 100 ? numero : null;
}

function assertNoSupabaseError(error: SupabaseError | null, context: string) {
  if (error) throw new Error(`${context}: ${error.message}`);
}

async function getAuthenticatedUser(supabase: ReturnType<typeof createClient>) {
  const { data: { user }, error } = await supabase.auth.getUser();
  assertNoSupabaseError(error, 'Não foi possível validar a sessão');
  if (!user) throw new Error('Utilizador não autenticado.');
  return user;
}

function assertFound<T>(data: T | null, message: string): asserts data is T {
  if (!data) throw new Error(message);
}

export interface NovoContratoInput {
  /** O que já foi pago na hora de registrar: nada, só o sinal ou tudo. */
  /** Dados complementares do cliente (colunas próprias), gravados logo após o contrato. */
  clienteExtra?: Record<string, string | null | undefined>;
  pagamentoInicial?: 'nenhum' | 'sinal' | 'tudo';
  /** Data do primeiro recebimento do restante (as demais parcelas seguem mês a mês). */
  dataPrimeiraParcela?: string;
  clienteNome: string;
  clienteWhatsapp: string;
  clienteEmail: string;
  clienteOrigem: string;
  tituloProjeto: string;
  tipoTrabalho: string;
  dataEvento: string;
  horaInicio: string;
  horaFim: string;
  localizacao: string;
  valorTotal: number;
  valorSinal: number;
  dataVencimentoSinal?: string;
  qtdParcelas: number;
  conteudoFinal: string;
  clienteCpf?: string;
  clienteRg?: string;
  clienteEndereco?: string;
  numeroContrato?: string;
  templateId?: string;
  textoContratoGerado?: string;
  incluirTermoImagem?: boolean;
  textoTermoImagem?: string;
  formaPagamento?: string;
  /** Orçamento do funil que originou este contrato (liga as duas abas). */
  orcamentoId?: string | null;
}

export interface AtualizacaoContratoPendenteInput {
  tituloProjeto: string;
  tipoTrabalho: string;
  dataEvento: string;
  horaInicio: string;
  horaFim: string;
  localizacao: string;
  valorTotal: number;
  valorSinal: number;
  dataVencimentoSinal?: string;
  qtdParcelas: number;
  conteudoFinal: string;
  textoContratoGerado: string;
  formaPagamento?: string;
  templateId?: string;
}

export interface NovaDespesaInput {
  descricao: string;
  categoria: string;
  valor: number;
  dataVencimento: string;
  contratoId?: string;
}

export type EtapaTrabalhoEdicao = 'backup' | 'selecao' | 'edicao' | 'revisao' | 'entregue';

export interface TrabalhoEdicaoCRM {
  id: string;
  nome: string;
  tipo: string;
  etapa: EtapaTrabalhoEdicao;
  contrato_id?: string | null;
  prazo_entrega?: string | null;
  responsavel_id?: string | null;
  prioridade?: string | null;
  tags?: string[] | null;
  link_material?: string | null;
  observacoes?: string | null;
  data_trabalho?: string | null;
  cliente_nome?: string | null;
  checklist?: unknown;
  arquivado?: boolean | null;
  entregue_em?: string | null;
  etapa_desde?: string | null;
  created_at?: string | null;
}

export interface NovoTrabalhoEdicaoInput {
  nome: string;
  tipo: string;
  etapa: EtapaTrabalhoEdicao;
  contrato_id?: string | null;
  prazo_entrega?: string | null;
  responsavel_id?: string | null;
  cliente_nome?: string | null;
  data_trabalho?: string | null;
}

export type DadosTrabalhoEdicao = Partial<Pick<TrabalhoEdicaoCRM,
  'nome' | 'tipo' | 'prazo_entrega' | 'responsavel_id' | 'prioridade' | 'tags' | 'link_material' | 'observacoes'
  | 'data_trabalho' | 'cliente_nome' | 'checklist' | 'arquivado'>>;

export interface HistoricoProducaoCRM {
  id: string;
  trabalho_id: string;
  de: string | null;
  para: string;
  quem: string | null;
  criado_em: string;
}

export interface ComentarioProducaoCRM {
  id: string;
  trabalho_id: string;
  autor: string | null;
  texto: string;
  criado_em: string;
}

export interface OrcamentoLeadCRM {
  id: string;
  cliente_nome: string;
  cliente_telefone: string;
  tipo_trabalho: string;
  pacote_interesse: string;
  origem: string;
  valor_estimado: number;
  status: string;
  motivo_perda?: string | null;
  etapa_perda?: string | null;
  bloqueado?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ConversaWhatsappCRM {
  id: string;
  lead_id: string | null;
  provider_message_id: string | null;
  cliente_nome: string | null;
  cliente_telefone: string;
  mensagem: string;
  direcao: 'entrada' | 'saida';
  status_envio?: string | null;
  created_at: string;
  timestamp_mensagem?: string | null;
  tempo_primeira_resposta_min?: number | null;
  status_venda?: 'aberto' | 'fechado' | 'perdido' | 'follow_up' | null;
  status_venda_em?: string | null;
  valor_fechado?: number | null;
  motivo_perda?: string | null;
  etapa_venda?: string | null;
  mensagens?: unknown;
  total_mensagens?: number | null;
  ultima_mensagem_em?: string | null;
  tipo_trabalho?: string | null;
  pacote_interesse?: string | null;
  payload?: Record<string, unknown> | null;
}

export interface AtualizacaoConversaWhatsappInput {
  status_venda: 'aberto' | 'fechado' | 'perdido' | 'follow_up';
  valor_fechado?: number | null;
  motivo_perda?: string | null;
  etapa_venda?: string | null;
}

export interface WebhookFormularioCRM {
  id: string;
  nome: string;
  token: string;
  origem: string;
  especialidade_padrao: string;
  ativo: boolean;
  total_envios: number;
  ultimo_envio_em: string | null;
  created_at: string;
}

export interface NovoWebhookFormularioInput {
  nome: string;
  origem: string;
  especialidade_padrao: string;
}

export interface ConfiguracoesIntegracoesInput {
  whatsapp_conectado?: boolean;
  whatsapp_criar_cards_auto?: boolean;
  whatsapp_instancia_nome?: string;
  whatsapp_webhook_token?: string;
}

export interface NovoOrcamentoLeadInput {
  cliente_nome: string;
  cliente_telefone: string;
  tipo_trabalho: string;
  pacote_interesse: string;
  origem: string;
  valor_estimado: number;
  status: string;
  motivo_perda?: string;
  etapa_perda?: string;
}

export interface AtualizacaoOrcamentoLeadInput {
  status: string;
  motivo_perda?: string;
  etapa_perda?: string;
  valor_estimado?: number;
}

const ETAPAS_TRABALHO_EDICAO: EtapaTrabalhoEdicao[] = [
  'backup',
  'selecao',
  'edicao',
  'revisao',
  'entregue',
];

function tabelaOrcamentosLeadsAusente(error: SupabaseError) {
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const mensagem = error.message.toLocaleLowerCase('pt-BR');
  return mensagem.includes('orcamentos_leads')
    && (mensagem.includes('does not exist') || mensagem.includes('could not find') || mensagem.includes('schema cache'));
}

function erroDeListagemOpcional(error: SupabaseError) {
  const mensagem = error.message.toLocaleLowerCase('pt-BR');
  return error.code === '42501'
    || error.code === '42P01'
    || error.code === 'PGRST205'
    || mensagem.includes('permission denied')
    || mensagem.includes('does not exist');
}

function avisarFalhaListagemOpcional(tabela: string, error: SupabaseError) {
  console.warn(`Não foi possível listar "${tabela}" por falta de permissão ou tabela inexistente.`, error.message);
}

function assertTabelaOrcamentosLeads(error: SupabaseError | null, contexto: string) {
  if (!error) return;
  if (tabelaOrcamentosLeadsAusente(error)) {
    throw new Error('A tabela "orcamentos_leads" ainda não existe no Supabase. Os orçamentos não puderam ser salvos.');
  }
  assertNoSupabaseError(error, contexto);
}

function gerarTokenIntegracao() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Este navegador não oferece geração segura de tokens.');
  }
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function carregarDadosCRM() {
  const supabase = createClient();
  const [config, clientes, contratos, agendamentos, financeiro, templates] = await Promise.all([
    supabase.from('configuracoes_usuario').select('*').maybeSingle(),
    supabase.from('clientes').select('*').order('created_at', { ascending: false }),
    supabase.from('contratos').select('*, clientes(nome, whatsapp, email, origem, cpf, rg, endereco, instagram, cep, numero_endereco, complemento, bairro, cidade, estado, data_nascimento, estado_civil, profissao, nacionalidade, orgao_emissor_rg, razao_social, nome_fantasia, responsavel_nome, responsavel_cpf, responsavel_cargo, inscricao_estadual_municipal, email_financeiro)').order('created_at', { ascending: false }),
    supabase.from('agendamentos').select('*, clientes(nome, whatsapp)').order('data_inicio', { ascending: true }),
    supabase.from('lancamentos_financeiros').select('*, contratos(titulo_projeto)').order('data_vencimento', { ascending: true }),
    supabase.from('templates_contrato').select('*').order('nome', { ascending: true }),
  ]);

  return {
    config: {
      ...CONFIGURACOES_FINANCEIRAS_PADRAO,
      ...CONFIGURACOES_PRODUTORA_PADRAO,
      ...CONFIGURACOES_USUARIO_PADRAO,
      ...(config.data || {}),
      nome_produtora: config.data?.nome_produtora || CONFIGURACOES_PRODUTORA_PADRAO.nome_produtora,
      documento_produtora: config.data?.documento_produtora || '',
      endereco_produtora: config.data?.endereco_produtora || '',
      cidade_foro: config.data?.cidade_foro || '',
      telefone_produtora: config.data?.telefone_produtora || config.data?.telefone_contato || '',
      email_produtora: config.data?.email_produtora || config.data?.email_contato || '',
      termo_imagem_padrao: config.data?.termo_imagem_padrao || CONFIGURACOES_PRODUTORA_PADRAO.termo_imagem_padrao,
      moeda: config.data?.moeda === 'USD' || config.data?.moeda === 'EUR' ? config.data.moeda : 'BRL',
      categorias_despesa: Array.isArray(config.data?.categorias_despesa)
        ? config.data.categorias_despesa.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        : CONFIGURACOES_USUARIO_PADRAO.categorias_despesa,
      tipos_trabalho: Array.isArray(config.data?.tipos_trabalho) ? config.data.tipos_trabalho : [],
      origens_orcamento: Array.isArray(config.data?.origens_orcamento)
        ? config.data.origens_orcamento.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        : CONFIGURACOES_USUARIO_PADRAO.origens_orcamento,
      campos_personalizados_cliente: Array.isArray(config.data?.campos_personalizados_cliente)
        ? config.data.campos_personalizados_cliente
        : [],
      tags_clientes: Array.isArray(config.data?.tags_clientes) ? config.data.tags_clientes : [],
      preferencias_avisos: {
        produtora: {
          ...PREFERENCIAS_AVISOS_PADRAO.produtora,
          ...(config.data?.preferencias_avisos?.produtora || {}),
        },
        cliente: {
          ...PREFERENCIAS_AVISOS_PADRAO.cliente,
          ...(config.data?.preferencias_avisos?.cliente || {}),
        },
      },
      modo_exibicao_contrato: config.data?.modo_exibicao_contrato === 'nome_cliente'
        ? 'nome_cliente'
        : 'titulo_agendamento',
      pct_fixos_manual: percentualManualOuNulo(config.data?.pct_fixos_manual),
      custo_km_moto: numeroNaoNegativoOuPadrao(config.data?.custo_km_moto, 0.8),
      custo_km_carro: numeroNaoNegativoOuPadrao(config.data?.custo_km_carro, 1.6),
      taxa_cliente_km_moto: numeroNaoNegativoOuPadrao(config.data?.taxa_cliente_km_moto, 1.8),
      taxa_cliente_km_carro: numeroNaoNegativoOuPadrao(config.data?.taxa_cliente_km_carro, 3),
      raio_isento_km: numeroNaoNegativoOuPadrao(config.data?.raio_isento_km, 15),
      custos_fixos_mensais: Array.isArray(config.data?.custos_fixos_mensais)
        ? config.data.custos_fixos_mensais
        : CUSTOS_FIXOS_MENSAIS_PADRAO,
      margem_seguranca_fixos: config.data?.margem_seguranca_fixos === 70 ? 70 : 100,
      destino_transbordo_fixos: config.data?.destino_transbordo_fixos === 'equipamentos'
        ? 'equipamentos'
        : 'caixa_livre',
    },
    // Conta nova (sem configurações ou sem o cadastro inicial feito) passa pelo primeiro acesso.
    primeiroAcessoPendente: config.data
      ? 'onboarding_concluido_em' in config.data && !config.data.onboarding_concluido_em
      : !config.error,
    clientes: clientes.data || [],
    contratos: contratos.data || [],
    agendamentos: agendamentos.data || [],
    financeiro: financeiro.data || [],
    templatesContrato: [
      ...TEMPLATES_CONTRATO_PADRAO,
      ...((templates.data || []) as ContratoTemplate[]),
    ],
  };
}

export async function listarTrabalhosEdicao(): Promise<TrabalhoEdicaoCRM[]> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('trabalhos_edicao')
    .select('*')
    .eq('user_id', user.id);
  if (error && erroDeListagemOpcional(error)) {
    avisarFalhaListagemOpcional('trabalhos_edicao', error);
    return [];
  }
  assertNoSupabaseError(error, 'Não foi possível carregar os trabalhos em edição');
  return (data || []) as TrabalhoEdicaoCRM[];
}

export async function listarOrcamentosLeads(): Promise<OrcamentoLeadCRM[]> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error && erroDeListagemOpcional(error)) {
    avisarFalhaListagemOpcional('orcamentos_leads', error);
    return [];
  }
  assertTabelaOrcamentosLeads(error, 'Não foi possível carregar os orçamentos e leads');
  return (data || []) as OrcamentoLeadCRM[];
}

export async function listarConversasWhatsapp(): Promise<ConversaWhatsappCRM[]> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const desde90Dias = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const tamanhoPagina = 1000;
  const conversas: ConversaWhatsappCRM[] = [];
  for (let inicio = 0; ; inicio += tamanhoPagina) {
    const { data, error } = await supabase
      .from('conversas_whatsapp')
      .select('*')
      .eq('user_id', user.id)
      .or(`timestamp_mensagem.gte.${desde90Dias},mensagens.not.is.null`)
      .order('timestamp_mensagem', { ascending: false })
      .order('id', { ascending: true })
      .range(inicio, inicio + tamanhoPagina - 1);
    if (error && erroDeListagemOpcional(error)) {
      avisarFalhaListagemOpcional('conversas_whatsapp', error);
      return [];
    }
    assertNoSupabaseError(error, 'Não foi possível carregar as conversas do WhatsApp');
    const pagina = (data || []) as ConversaWhatsappCRM[];
    conversas.push(...pagina);
    if (pagina.length < tamanhoPagina) break;
  }
  return conversas;
}

export async function atualizarConversasWhatsapp(
  ids: string[],
  atualizacao: AtualizacaoConversaWhatsappInput,
): Promise<void> {
  if (!ids.length) return;
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  for (let inicio = 0; inicio < ids.length; inicio += 100) {
    const lote = ids.slice(inicio, inicio + 100);
    const { data, error } = await supabase
      .from('conversas_whatsapp')
      .update(atualizacao)
      .in('id', lote)
      .eq('user_id', user.id)
      .select('id');
    assertNoSupabaseError(error, 'Não foi possível atualizar o resultado da conversa');
    if ((data || []).length !== lote.length) {
      throw new Error('Uma ou mais mensagens não foram atualizadas. Recarregue o Raio-X e tente novamente.');
    }
  }
}

export async function listarWebhooksFormularios(): Promise<WebhookFormularioCRM[]> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('webhooks_formularios')
    .select('id, nome, token, origem, especialidade_padrao, ativo, total_envios, ultimo_envio_em, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error && erroDeListagemOpcional(error)) {
    avisarFalhaListagemOpcional('webhooks_formularios', error);
    return [];
  }
  assertNoSupabaseError(error, 'Não foi possível carregar os webhooks dos formulários');
  return (data || []) as WebhookFormularioCRM[];
}

export async function criarWebhookFormulario(
  input: NovoWebhookFormularioInput,
): Promise<WebhookFormularioCRM> {
  const nome = input.nome.trim();
  const origem = input.origem.trim();
  const especialidade = input.especialidade_padrao.trim();
  if (!nome || !origem) throw new Error('Informe o nome e a origem do formulário.');
  if (nome.length > 100 || origem.length > 100 || especialidade.length > 120) {
    throw new Error('Um dos campos do webhook excede o limite permitido.');
  }
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('webhooks_formularios')
    .insert({
      user_id: user.id,
      nome,
      origem,
      especialidade_padrao: especialidade,
      token: gerarTokenIntegracao(),
      ativo: true,
    })
    .select('id, nome, token, origem, especialidade_padrao, ativo, total_envios, ultimo_envio_em, created_at')
    .single();
  assertNoSupabaseError(error, 'Não foi possível criar o webhook. Verifique se a migração de integrações foi aplicada.');
  assertFound(data, 'O webhook não foi criado.');
  return data as WebhookFormularioCRM;
}

export async function alternarAtivoWebhookFormulario(id: string, ativo: boolean) {
  if (!id || typeof ativo !== 'boolean') throw new Error('Webhook ou estado inválido.');
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('webhooks_formularios')
    .update({ ativo, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id, nome, token, origem, especialidade_padrao, ativo, total_envios, ultimo_envio_em, created_at')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível alterar o estado do webhook');
  assertFound(data, 'Webhook não encontrado para este usuário.');
  return data as WebhookFormularioCRM;
}

export async function excluirWebhookFormulario(id: string) {
  if (!id) throw new Error('Informe o webhook que deseja excluir.');
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('webhooks_formularios')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível excluir o webhook');
  assertFound(data, 'Webhook não encontrado para este usuário.');
}

export async function atualizarConfigIntegracoes(
  input: ConfiguracoesIntegracoesInput,
) {
  const atualizacao: ConfiguracoesIntegracoesInput = {};
  if (input.whatsapp_conectado !== undefined) atualizacao.whatsapp_conectado = input.whatsapp_conectado;
  if (input.whatsapp_criar_cards_auto !== undefined) atualizacao.whatsapp_criar_cards_auto = input.whatsapp_criar_cards_auto;
  if (input.whatsapp_instancia_nome !== undefined) {
    const nome = input.whatsapp_instancia_nome.trim();
    if (nome.length > 100) throw new Error('O nome da instância excede 100 caracteres.');
    atualizacao.whatsapp_instancia_nome = nome;
  }
  if (input.whatsapp_webhook_token !== undefined) {
    if (!/^[a-f0-9]{64}$/i.test(input.whatsapp_webhook_token)) {
      throw new Error('Token do webhook WhatsApp inválido.');
    }
    atualizacao.whatsapp_webhook_token = input.whatsapp_webhook_token;
  }
  if (Object.keys(atualizacao).length === 0) throw new Error('Informe uma configuração de integração para salvar.');

  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { error } = await supabase
    .from('configuracoes_usuario')
    .upsert(
      { user_id: user.id, ...atualizacao, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  assertNoSupabaseError(error, 'Não foi possível atualizar as configurações de integração');
}

export async function rotacionarTokenAssistente(): Promise<string> {
  const token = gerarTokenIntegracao();
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { error } = await supabase
    .from('configuracoes_usuario')
    .upsert(
      { user_id: user.id, assistente_api_token: token, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  assertNoSupabaseError(error, 'Não foi possível gerar um novo token do assistente');
  return token;
}

export async function criarOrcamentoLead(input: NovoOrcamentoLeadInput): Promise<OrcamentoLeadCRM> {
  const clienteNome = input.cliente_nome.trim();
  const clienteTelefone = input.cliente_telefone.trim();
  const tipoTrabalho = input.tipo_trabalho.trim();
  if (!clienteNome) throw new Error('Informe o nome do cliente.');
  if (!clienteTelefone) throw new Error('Informe o WhatsApp do cliente.');
  if (!tipoTrabalho) throw new Error('Informe o tipo de trabalho.');
  if (!input.status.trim()) throw new Error('Informe o status do orçamento.');
  if (!Number.isFinite(input.valor_estimado) || input.valor_estimado < 0) {
    throw new Error('O valor estimado deve ser um número igual ou maior que zero.');
  }

  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .insert({
      user_id: user.id,
      cliente_nome: clienteNome,
      cliente_telefone: clienteTelefone,
      tipo_trabalho: tipoTrabalho,
      pacote_interesse: input.pacote_interesse.trim(),
      origem: input.origem.trim(),
      valor_estimado: input.valor_estimado,
      status: input.status.trim(),
      motivo_perda: input.motivo_perda?.trim() || null,
      etapa_perda: input.etapa_perda?.trim() || null,
    })
    .select('*')
    .single();
  assertTabelaOrcamentosLeads(error, 'Não foi possível criar o orçamento');
  assertFound(data, 'O orçamento não foi criado.');
  return data as OrcamentoLeadCRM;
}

export async function atualizarStatusOrcamentoLead(
  id: string,
  input: AtualizacaoOrcamentoLeadInput,
): Promise<OrcamentoLeadCRM> {
  if (!input.status.trim()) throw new Error('Informe o status do orçamento.');
  if (
    input.valor_estimado !== undefined &&
    (!Number.isFinite(input.valor_estimado) || input.valor_estimado < 0)
  ) {
    throw new Error('O valor estimado deve ser um número igual ou maior que zero.');
  }
  const atualizacao: AtualizacaoOrcamentoLeadInput = { status: input.status.trim() };
  if (input.motivo_perda !== undefined) atualizacao.motivo_perda = input.motivo_perda.trim() || undefined;
  if (input.etapa_perda !== undefined) atualizacao.etapa_perda = input.etapa_perda.trim() || undefined;
  if (input.valor_estimado !== undefined) atualizacao.valor_estimado = input.valor_estimado;

  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .update(atualizacao)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertTabelaOrcamentosLeads(error, 'Não foi possível atualizar o orçamento');
  assertFound(data, 'Orçamento não encontrado para este usuário.');
  return data as OrcamentoLeadCRM;
}

export async function excluirOrcamentoLead(id: string): Promise<void> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const copia = await lerParaLixeira('orcamentos_leads', 'id', [id]);
  const { data, error } = await supabase
    .from('orcamentos_leads')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();
  assertTabelaOrcamentosLeads(error, 'Não foi possível excluir o orçamento');
  assertFound(data, 'Orçamento não encontrado para este usuário.');
  await guardarNaLixeira('orcamento', String(copia[0]?.cliente_nome || 'Orçamento'), [{ tabela: 'orcamentos_leads', linhas: copia }]);
}

export async function criarTrabalhoEdicao(input: NovoTrabalhoEdicaoInput): Promise<TrabalhoEdicaoCRM> {
  const nome = input.nome.trim();
  const tipo = input.tipo.trim();
  if (!nome) throw new Error('Informe o nome do trabalho.');
  if (!tipo) throw new Error('Informe o tipo de trabalho.');
  if (!ETAPAS_TRABALHO_EDICAO.includes(input.etapa)) {
    throw new Error('A etapa do trabalho em edição é inválida.');
  }

  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('trabalhos_edicao')
    .insert({
      user_id: user.id,
      nome,
      tipo,
      etapa: input.etapa,
      contrato_id: input.contrato_id || null,
      prazo_entrega: input.prazo_entrega || null,
      ...(input.responsavel_id ? { responsavel_id: input.responsavel_id } : {}),
      ...(input.cliente_nome ? { cliente_nome: input.cliente_nome } : {}),
      ...(input.data_trabalho ? { data_trabalho: input.data_trabalho } : {}),
    })
    .select('*')
    .single();
  assertNoSupabaseError(error, 'Não foi possível criar o trabalho em edição');
  assertFound(data, 'O trabalho em edição não foi criado.');
  return data as TrabalhoEdicaoCRM;
}

export async function atualizarEtapaTrabalhoEdicao(
  id: string,
  novaEtapa: EtapaTrabalhoEdicao,
): Promise<TrabalhoEdicaoCRM> {
  if (!ETAPAS_TRABALHO_EDICAO.includes(novaEtapa)) {
    throw new Error('A etapa do trabalho em edição é inválida.');
  }
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('trabalhos_edicao')
    .update({ etapa: novaEtapa })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível atualizar a etapa do trabalho');
  assertFound(data, 'Trabalho em edição não encontrado para este usuário.');
  return data as TrabalhoEdicaoCRM;
}

export async function excluirTrabalhoEdicao(id: string): Promise<void> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const copia = await lerParaLixeira('trabalhos_edicao', 'id', [id]);
  const { data, error } = await supabase
    .from('trabalhos_edicao')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível excluir o trabalho em edição');
  assertFound(data, 'Trabalho em edição não encontrado para este usuário.');
  await guardarNaLixeira('trabalho', String(copia[0]?.nome || 'Trabalho'), [{ tabela: 'trabalhos_edicao', linhas: copia }]);
}

export async function criarContratoIntegrado(input: NovoContratoInput) {
  const supabase = createClient();
  await getAuthenticatedUser(supabase);

  const lancamentos: Array<{
    categoria: 'Sinal' | 'Parcela';
    descricao: string;
    valor: number;
    data_vencimento: string;
    eh_sinal: boolean;
  }> = [];
  if (input.valorSinal > 0) {
    lancamentos.push({
      categoria: 'Sinal',
      descricao: `Sinal - ${input.tituloProjeto}`,
      valor: input.valorSinal,
      data_vencimento: input.dataVencimentoSinal || dataLocalHoje(),
      eh_sinal: true,
    });
  }
  const restante = Math.max(0, input.valorTotal - input.valorSinal);
  const parcelas = Math.max(1, input.qtdParcelas);
  const valorParcela = Number((restante / parcelas).toFixed(2));
  if (restante > 0) {
    // Sem data informada, a 1ª parcela vence na data do evento (ou hoje, se o evento já passou).
    const hojeChave = dataLocalHoje();
    const dataBase = input.dataPrimeiraParcela || (input.dataEvento && input.dataEvento >= hojeChave ? input.dataEvento : hojeChave);
    const base = new Date(`${dataBase}T12:00:00`);
    for (let i = 1; i <= parcelas; i++) {
      const venc = new Date(base);
      venc.setMonth(venc.getMonth() + (i - 1));
      lancamentos.push({
        categoria: 'Parcela',
        descricao: `Parcela ${i}/${parcelas} - ${input.tituloProjeto}`,
        valor: valorParcela,
        data_vencimento: chaveDataLocal(venc),
        eh_sinal: false,
      });
    }
  }

  // Cliente, contrato, pré-reserva e lançamentos são gravados numa única
  // transação no banco: se algo falhar, nada fica pela metade.
  const { data: resultado, error: erroCriacao } = await supabase.rpc('criar_contrato_integrado', {
    p_dados: {
      cliente: {
        nome: input.clienteNome,
        whatsapp: input.clienteWhatsapp,
        email: input.clienteEmail,
        origem: input.clienteOrigem,
        cpf: input.clienteCpf || null,
        rg: input.clienteRg || null,
        endereco: input.clienteEndereco || null,
      },
      contrato: {
        titulo_projeto: input.tituloProjeto,
        tipo_trabalho: input.tipoTrabalho,
        valor_total: input.valorTotal,
        valor_sinal: input.valorSinal,
        vencimento_sinal: input.dataVencimentoSinal || null,
        quantidade_parcelas: parcelas,
        data_evento: input.dataEvento,
        horario_evento: `${input.horaInicio}–${input.horaFim}`,
        local_evento: input.localizacao,
        forma_pagamento: input.formaPagamento || 'Sinal e parcelas',
        numero_contrato: input.numeroContrato || `CTR-${new Date().getFullYear()}-${String(Date.now() % 10000).padStart(4, '0')}`,
        template_id: input.templateId && !input.templateId.startsWith('padrao-') ? input.templateId : null,
        texto_contrato_gerado: input.textoContratoGerado || input.conteudoFinal,
        incluir_termo_imagem: input.incluirTermoImagem ?? true,
        texto_termo_imagem: input.incluirTermoImagem === false ? null : input.textoTermoImagem || null,
        conteudo_final: input.conteudoFinal,
      },
      agendamento: {
        data_inicio: new Date(`${input.dataEvento}T${input.horaInicio}:00`).toISOString(),
        data_fim: new Date(`${dataDoFim(input.dataEvento, input.horaInicio, input.horaFim)}T${input.horaFim}:00`).toISOString(),
      },
      lancamentos,
      orcamento_id: input.orcamentoId || null,
    },
  });
  assertNoSupabaseError(erroCriacao, 'Não foi possível criar o contrato');
  if (!resultado || typeof resultado !== 'object' || !('contrato' in resultado)) {
    throw new Error('O banco não confirmou a criação do contrato.');
  }
  const { contrato, agendamento_id: agendamentoId, cliente_reaproveitado: clienteReaproveitado } = resultado as {
    contrato: Record<string, unknown> & { id: string };
    agendamento_id: string;
    cliente_reaproveitado?: boolean;
  };
  const agendamento = { id: agendamentoId };

  const clienteIdCriado = (resultado as { cliente_id?: string }).cliente_id;
  if (clienteIdCriado && input.clienteExtra) {
    const { error: erroExtra } = await supabase.from('clientes').update(input.clienteExtra).eq('id', clienteIdCriado);
    // Não derruba o contrato: os dados extras podem ser completados depois na aba Clientes.
    if (erroExtra) console.warn('[contrato] dados complementares do cliente não gravados', erroExtra.message);
  }

  // Pagamento já recebido na hora do registro: dá baixa nos lançamentos para entrar
  // direto em Financeiro, Início, Precificação e Vendas.
  if (input.pagamentoInicial === 'sinal' || input.pagamentoInicial === 'tudo') {
    let consulta = supabase
      .from('lancamentos_financeiros')
      .update({ status: 'pago', data_pagamento: dataLocalHoje() })
      .eq('contrato_id', contrato.id)
      .eq('tipo', 'receita');
    if (input.pagamentoInicial === 'sinal') consulta = consulta.eq('eh_sinal', true);
    const { error: erroBaixa } = await consulta;
    assertNoSupabaseError(erroBaixa, 'O contrato foi criado, mas não foi possível registrar o pagamento recebido');
  }

  // Contrato fechado vira card em Backup na Produção (sem duplicar). Se o SQL novo da
  // Produção ainda não foi rodado, cai para o cadastro básico e o contrato segue normal.
  try {
    const { data: existente } = await supabase.from('trabalhos_edicao').select('id').eq('contrato_id', contrato.id).maybeSingle();
    if (!existente) {
      const usuarioProducao = await getAuthenticatedUser(supabase);
      const basico = {
        user_id: usuarioProducao.id,
        nome: input.tituloProjeto,
        tipo: input.tipoTrabalho,
        etapa: 'backup',
        contrato_id: contrato.id,
        prazo_entrega: somarDias(input.dataEvento, prazoPadraoDias(input.tipoTrabalho)),
      };
      const { error: erroCard } = await supabase.from('trabalhos_edicao').insert({
        ...basico,
        cliente_nome: input.clienteNome,
        data_trabalho: input.dataEvento || null,
        checklist: checklistDaEtapa(input.tipoTrabalho, 'backup'),
      });
      if (erroCard) await supabase.from('trabalhos_edicao').insert(basico);
    }
  } catch (erroProducao) {
    console.warn('[producao] card automático não criado', erroProducao);
  }

  let erroGoogle: string | null = null;
  let googleSincronizado = false;
  try {
    const response = await fetch('/api/google/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agendamentoId: agendamento.id,
        titulo: input.tituloProjeto,
        data: input.dataEvento,
        horaInicio: input.horaInicio,
        horaFim: input.horaFim,
        local: input.localizacao,
        categoria: input.tipoTrabalho,
        descricao: `Pré-reserva de contrato · ${input.clienteNome}`,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Maceio',
        sincronizarGoogle: true,
        salvarNoCRM: false,
        ignorarGoogleSeDesconectado: true,
        prioridade: 'media',
        status: 'pre_reserva',
        bufferMinutos: 0,
        checklistEquipamentos: [],
        equipe: [],
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      erroGoogle = typeof result.error === 'string'
        ? result.error
        : 'Não foi possível sincronizar a pré-reserva com o Google Calendar.';
    } else {
      googleSincronizado = Boolean(result.googleSincronizado);
    }
  } catch (error) {
    erroGoogle = error instanceof Error
      ? error.message
      : 'Falha ao sincronizar a pré-reserva com o Google Calendar.';
  }

  return { contrato, erroGoogle, googleSincronizado, clienteReaproveitado: clienteReaproveitado === true };
}

export async function atualizarContratoPendente(
  contratoId: string,
  dados: AtualizacaoContratoPendenteInput,
) {
  const supabase = createClient();
  await getAuthenticatedUser(supabase);
  if (dados.valorTotal <= 0 || dados.valorSinal < 0 || dados.valorSinal > dados.valorTotal) {
    throw new Error('Confira os valores: o sinal deve estar entre zero e o valor total.');
  }
  if (!dados.dataEvento || !dados.horaInicio || !dados.horaFim) {
    throw new Error('Informe a data e os horários do trabalho.');
  }

  // A edição apaga e recria parcelas. Guarda as cobranças abertas no Asaas para
  // cancelar as que sumirem (senão o cliente ficaria com um link de valor antigo).
  const { data: cobrancasAntes } = await supabase
    .from('lancamentos_financeiros')
    .select('id, asaas_cobranca_id')
    .eq('contrato_id', contratoId)
    .neq('status', 'pago')
    .not('asaas_cobranca_id', 'is', null);

  const { data, error } = await supabase.rpc('atualizar_contrato_pendente', {
    p_contrato_id: contratoId,
    p_dados: {
      tituloProjeto: dados.tituloProjeto,
      tipoTrabalho: dados.tipoTrabalho,
      dataEvento: dados.dataEvento,
      horaInicio: dados.horaInicio,
      horaFim: dados.horaFim,
      localizacao: dados.localizacao,
      valorTotal: dados.valorTotal,
      valorSinal: dados.valorSinal,
      dataVencimentoSinal: dados.dataVencimentoSinal || null,
      qtdParcelas: Math.max(1, dados.qtdParcelas),
      conteudoFinal: dados.conteudoFinal,
      textoContratoGerado: dados.textoContratoGerado,
      formaPagamento: dados.formaPagamento || 'Sinal e parcelas',
      templateId: dados.templateId && !dados.templateId.startsWith('padrao-') ? dados.templateId : null,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Maceio',
    },
  });
  assertNoSupabaseError(error, 'Não foi possível atualizar o contrato pendente');
  if (data !== true) throw new Error('O contrato não está mais aguardando assinatura e não pode ser editado.');
  if (cobrancasAntes?.length) {
    const { data: restantes } = await supabase
      .from('lancamentos_financeiros')
      .select('id')
      .in('id', cobrancasAntes.map((linha) => linha.id));
    const ficaram = new Set((restantes || []).map((linha) => String(linha.id)));
    const sumiram = cobrancasAntes.filter((linha) => !ficaram.has(String(linha.id))).map((linha) => String(linha.asaas_cobranca_id));
    if (sumiram.length) await cancelarCobrancasAsaas({ cobrancaIds: sumiram });
  }
  // O banco grava o fim no mesmo dia; se o trabalho passa da meia-noite, corrige para o dia seguinte.
  if (terminaNoDiaSeguinte(dados.horaInicio, dados.horaFim)) {
    const { error: erroFim } = await supabase
      .from('agendamentos')
      .update({ data_fim: new Date(`${dataDoFim(dados.dataEvento, dados.horaInicio, dados.horaFim)}T${dados.horaFim}:00`).toISOString() })
      .eq('contrato_id', contratoId);
    assertNoSupabaseError(erroFim, 'Não foi possível ajustar o horário de fim na Agenda');
  }
}

export async function listarTemplatesContrato() {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('templates_contrato')
    .select('*')
    .eq('user_id', user.id)
    .order('nome', { ascending: true });
  if (error && erroDeListagemOpcional(error)) {
    avisarFalhaListagemOpcional('templates_contrato', error);
    return [];
  }
  assertNoSupabaseError(error, 'Não foi possível carregar os templates de contrato');
  return [
    ...TEMPLATES_CONTRATO_PADRAO,
    ...((data || []) as ContratoTemplate[]),
  ];
}

export async function salvarTemplateContrato(template: Pick<ContratoTemplate, 'nome' | 'texto'> & { id?: string }) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const nome = template.nome.trim();
  const texto = template.texto.trim();
  if (!nome || !texto) throw new Error('Informe o nome e o texto do template.');

  const query = template.id && !template.id.startsWith('padrao-')
    ? supabase.from('templates_contrato').update({ nome, texto, updated_at: new Date().toISOString() }).eq('id', template.id).eq('user_id', user.id)
    : supabase.from('templates_contrato').insert({ user_id: user.id, nome, texto });
  const { data, error } = await query.select('*').single();
  assertNoSupabaseError(error, 'Não foi possível salvar o template de contrato');
  assertFound(data, 'Não foi possível salvar o template de contrato.');
  return data as ContratoTemplate;
}

export async function excluirTemplateContrato(templateId: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('templates_contrato')
    .delete()
    .eq('id', templateId)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível excluir o template de contrato');
  assertFound(data, 'Template não encontrado para este usuário.');
}

// Marca que o link de assinatura foi mandado agora. A contagem dos lembretes automáticos parte daqui.
// Silencioso: se o SQL do lembrete ainda não rodou, não atrapalha o envio.
export async function marcarLinkContratoEnviado(contratoId: string) {
  const supabase = createClient();
  const { error } = await supabase.from('contratos').update({ link_enviado_em: new Date().toISOString() }).eq('id', contratoId);
  if (error) console.warn('[contrato] não deu para marcar o envio do link', error.message);
}

// Liga ou desliga o lembrete automático de assinatura de um contrato.
export async function definirLembreteContrato(contratoId: string, ativo: boolean) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const agora = new Date().toISOString();
  const { error } = await supabase
    .from('contratos')
    .update({ lembrete_ativo: ativo, lembrete_ativado_em: ativo ? agora : null })
    .eq('id', contratoId)
    .eq('user_id', user.id);
  if (error && /lembrete_ativ/.test(error.message)) {
    throw new Error('Falta rodar o SQL do lembrete no Supabase (arquivo colar-no-supabase-lembrete-assinatura.sql).');
  }
  assertNoSupabaseError(error, 'Não foi possível salvar o lembrete');
  return agora;
}

export async function atualizarConfiguracoesProdutora(dados: Partial<ConfiguracoesProdutora>) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const atualizacao: Partial<ConfiguracoesProdutora> = {};
  for (const campo of ['nome_produtora', 'documento_produtora', 'endereco_produtora', 'cidade_foro', 'termo_imagem_padrao'] as const) {
    const valor = dados[campo];
    if (valor !== undefined) atualizacao[campo] = valor.trim();
  }
  if (Object.keys(atualizacao).length === 0) throw new Error('Informe ao menos um dado da produtora.');
  const { error } = await supabase.from('configuracoes_usuario').upsert(
    { user_id: user.id, ...atualizacao, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  );
  assertNoSupabaseError(error, 'Não foi possível salvar os dados da produtora');
}

function listaTextoUnica(valores: string[], contexto: string) {
  if (!Array.isArray(valores)) throw new Error(`${contexto} precisa ser uma lista.`);
  const normalizados = valores.map((valor) => valor.trim()).filter(Boolean);
  const unicos = new Set(normalizados.map((valor) => valor.toLocaleLowerCase('pt-BR')));
  if (unicos.size !== normalizados.length) throw new Error(`${contexto} não pode conter itens repetidos.`);
  return normalizados;
}

export async function salvarPerfilUsuario(dados: PerfilUsuarioInput) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const texto = (valor: string) => valor.trim();
  const logradouroNumero = [texto(dados.logradouro_produtora), texto(dados.numero_produtora)]
    .filter(Boolean)
    .join(', ');
  const cidadeUf = [texto(dados.cidade_produtora), texto(dados.estado_produtora)]
    .filter(Boolean)
    .join('/');
  const cidadeCep = [cidadeUf, texto(dados.cep_produtora)].filter(Boolean).join(', ');
  const endereco = [logradouroNumero, cidadeCep].filter(Boolean).join(' - ');
  const cidadeForo = [texto(dados.cidade_produtora), texto(dados.estado_produtora)]
    .filter(Boolean)
    .join(' - ');
  const atualizacao = {
    avatar_url: texto(dados.avatar_url),
    capa_url: texto(dados.capa_url),
    nome_completo: texto(dados.nome_completo),
    email_contato: texto(dados.email_contato),
    telefone_contato: texto(dados.telefone_contato),
    telefone_produtora: texto(dados.telefone_contato),
    email_produtora: texto(dados.email_contato),
    fuso_horario: texto(dados.fuso_horario),
    nome_produtora: texto(dados.nome_produtora),
    documento_produtora: texto(dados.documento_produtora),
    cep_produtora: texto(dados.cep_produtora),
    logradouro_produtora: texto(dados.logradouro_produtora),
    numero_produtora: texto(dados.numero_produtora),
    cidade_produtora: texto(dados.cidade_produtora),
    estado_produtora: texto(dados.estado_produtora).toUpperCase(),
    endereco_produtora: endereco,
    cidade_foro: cidadeForo,
    instagram_produtora: texto(dados.instagram_produtora),
    site_produtora: texto(dados.site_produtora),
    portfolio_produtora: texto(dados.portfolio_produtora),
    updated_at: new Date().toISOString(),
  };
  if (!atualizacao.nome_completo) throw new Error('Informe seu nome completo.');
  if (!atualizacao.nome_produtora) throw new Error('Informe o nome da empresa.');
  const { error } = await supabase.from('configuracoes_usuario').upsert(
    { user_id: user.id, ...atualizacao },
    { onConflict: 'user_id' },
  );
  assertNoSupabaseError(error, 'Não foi possível salvar o perfil');
}

export async function salvarConfiguracoesDinheiro(dados: ConfiguracoesDinheiroInput) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!['BRL', 'USD', 'EUR'].includes(dados.moeda)) throw new Error('Moeda inválida.');
  const campos = [
    ['Meta de contratos', dados.meta_contratos_mes],
    ['Meta de orçamentos', dados.meta_orcamentos_mes],
    ['Meta de taxa de conversão', dados.meta_taxa_conversao],
    ['Meta de ticket médio', dados.meta_ticket_medio],
  ] as const;
  for (const [nome, valor] of campos) {
    if (!Number.isFinite(valor) || valor < 0) throw new Error(`${nome} deve ser um valor maior ou igual a zero.`);
  }
  if (dados.meta_taxa_conversao > 100) throw new Error('A taxa de conversão deve estar entre 0 e 100%.');
  const categorias = listaTextoUnica(dados.categorias_despesa, 'Categorias de despesa');
  const atualizacao: Record<string, unknown> = {
    moeda: dados.moeda,
    meta_contratos_mes: Math.round(dados.meta_contratos_mes),
    meta_orcamentos_mes: Math.round(dados.meta_orcamentos_mes),
    meta_taxa_conversao: dados.meta_taxa_conversao,
    meta_ticket_medio: dados.meta_ticket_medio,
    categorias_despesa: categorias,
    updated_at: new Date().toISOString(),
  };
  if (dados.sincronizar_meta_mensal) {
    atualizacao.meta_mensal = Number((dados.meta_contratos_mes * dados.meta_ticket_medio).toFixed(2));
  }
  const { error } = await supabase.from('configuracoes_usuario').upsert(
    { user_id: user.id, ...atualizacao },
    { onConflict: 'user_id' },
  );
  assertNoSupabaseError(error, 'Não foi possível salvar as configurações de dinheiro');
}

export async function salvarComoVoceTrabalha(dados: ComoVoceTrabalhaInput) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const nomesTipos = new Set<string>();
  const tipos = dados.tipos_trabalho.map((tipo) => {
    const nome = tipo.nome.trim();
    const id = tipo.id.trim();
    if (!id || !nome) throw new Error('Cada tipo de trabalho precisa de nome e identificação.');
    if (nomesTipos.has(nome.toLocaleLowerCase('pt-BR'))) throw new Error('Os tipos de trabalho não podem ter nomes repetidos.');
    if (!['fotografia', 'audiovisual', 'foto_video'].includes(tipo.modalidade)) {
      throw new Error(`A modalidade de "${nome}" é inválida.`);
    }
    if (!/^#[0-9a-f]{6}$/i.test(tipo.cor)) throw new Error(`A cor de "${nome}" é inválida.`);
    nomesTipos.add(nome.toLocaleLowerCase('pt-BR'));
    return { ...tipo, id, nome };
  });
  const campos = dados.campos_personalizados_cliente.map((campo) => {
    const nome = campo.nome.trim();
    if (!campo.id.trim() || !nome) throw new Error('Cada campo personalizado precisa de nome e identificação.');
    if (!['texto', 'numero', 'data'].includes(campo.tipo)) throw new Error(`O tipo do campo "${nome}" é inválido.`);
    return { ...campo, id: campo.id.trim(), nome };
  });
  const tags = dados.tags_clientes.map((tag) => {
    const nome = tag.nome.trim();
    if (!tag.id.trim() || !nome) throw new Error('Cada tag precisa de nome e identificação.');
    if (!/^#[0-9a-f]{6}$/i.test(tag.cor)) throw new Error(`A cor da tag "${nome}" é inválida.`);
    return { ...tag, id: tag.id.trim(), nome };
  });
  if (!['titulo_agendamento', 'nome_cliente'].includes(dados.modo_exibicao_contrato)) {
    throw new Error('O modo de exibição do contrato é inválido.');
  }
  const atualizacao = {
    tipos_trabalho: tipos,
    origens_orcamento: listaTextoUnica(dados.origens_orcamento, 'Origens de orçamento'),
    campos_personalizados_cliente: campos,
    tags_clientes: tags,
    modo_exibicao_contrato: dados.modo_exibicao_contrato,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('configuracoes_usuario').upsert(
    { user_id: user.id, ...atualizacao },
    { onConflict: 'user_id' },
  );
  assertNoSupabaseError(error, 'Não foi possível salvar suas preferências de trabalho');
}

export async function salvarPreferenciasAvisos(preferencias_avisos: PreferenciasAvisos) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const grupos: (keyof PreferenciasAvisos)[] = ['produtora', 'cliente'];
  for (const grupo of grupos) {
    if (Object.values(preferencias_avisos[grupo]).some((valor) => typeof valor !== 'boolean')) {
      throw new Error('As preferências de avisos precisam conter somente opções ativadas ou desativadas.');
    }
  }
  const { error } = await supabase.from('configuracoes_usuario').upsert(
    { user_id: user.id, preferencias_avisos, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  );
  assertNoSupabaseError(error, 'Não foi possível salvar as preferências de avisos');
}

export async function listarEquipe(): Promise<EquipeMembroCRM[]> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('equipe_membros')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });
  assertNoSupabaseError(error, 'Não foi possível carregar a equipe');
  return (data || []) as EquipeMembroCRM[];
}

export async function adicionarMembroEquipe(dados: EquipeMembroInput): Promise<EquipeMembroCRM> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const nome = dados.nome.trim();
  const email = dados.email.trim().toLocaleLowerCase('pt-BR');
  if (!nome || !email) throw new Error('Informe o nome e o e-mail do membro.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
  const permissoes = [...new Set(dados.permissoes)];
  const { data, error } = await supabase
    .from('equipe_membros')
    .insert({
      user_id: user.id,
      nome,
      email,
      funcao: dados.funcao,
      permissoes,
      ativo: dados.ativo ?? true,
    })
    .select('*')
    .single();
  assertNoSupabaseError(error, 'Não foi possível adicionar o membro da equipe');
  assertFound(data, 'Não foi possível adicionar o membro da equipe.');
  return data as EquipeMembroCRM;
}

export async function atualizarMembroEquipe(
  id: string,
  dados: EquipeMembroInput,
): Promise<EquipeMembroCRM> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const nome = dados.nome.trim();
  const email = dados.email.trim().toLocaleLowerCase('pt-BR');
  if (!nome || !email) throw new Error('Informe o nome e o e-mail do membro.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
  const { data, error } = await supabase
    .from('equipe_membros')
    .update({
      nome,
      email,
      funcao: dados.funcao,
      permissoes: [...new Set(dados.permissoes)],
      ativo: dados.ativo ?? true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível atualizar o membro da equipe');
  assertFound(data, 'Membro da equipe não encontrado.');
  return data as EquipeMembroCRM;
}

export async function removerMembroEquipe(id: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('equipe_membros')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível remover o membro da equipe');
  assertFound(data, 'Membro da equipe não encontrado.');
}

export async function atualizarTermoImagemContrato(
  contratoId: string,
  textoTermo: string,
  salvarComoPadrao: boolean,
) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const texto = textoTermo.trim();
  if (!texto) throw new Error('O texto do termo de imagem não pode ficar vazio.');
  const { error } = await supabase
    .from('contratos')
    .update({ incluir_termo_imagem: true, texto_termo_imagem: texto })
    .eq('id', contratoId)
    .eq('user_id', user.id);
  assertNoSupabaseError(error, 'Não foi possível atualizar o termo de imagem do contrato');
  if (salvarComoPadrao) await atualizarConfiguracoesProdutora({ termo_imagem_padrao: texto });
}

export async function darBaixaLancamento(lancamentoId: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('lancamentos_financeiros')
    .update({ status: 'pago', data_pagamento: dataLocalHoje() })
    .eq('id', lancamentoId)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível dar baixa no lançamento');
  assertFound(data, 'Lançamento não encontrado para este usuário.');
  return data;
}

export async function estornarBaixaLancamento(lancamentoId: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data: original, error: leituraErro } = await supabase
    .from('lancamentos_financeiros')
    .select('id, contrato_id, eh_sinal, status, data_pagamento')
    .eq('id', lancamentoId)
    .eq('user_id', user.id)
    .maybeSingle();
  assertNoSupabaseError(leituraErro, 'Não foi possível localizar o lançamento');
  assertFound(original, 'Lançamento não encontrado para este usuário.');

  const { data: atualizado, error: atualizacaoErro } = await supabase
    .from('lancamentos_financeiros')
    .update({ status: 'pendente', data_pagamento: null })
    .eq('id', lancamentoId)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(atualizacaoErro, 'Não foi possível estornar a baixa');
  assertFound(atualizado, 'Lançamento não encontrado para este usuário.');

  if (original.eh_sinal && original.contrato_id) {
    const { error: agendaErro } = await supabase
      .from('agendamentos')
      .update({ status: 'pre_reserva' })
      .eq('contrato_id', original.contrato_id)
      .eq('user_id', user.id)
      .eq('status', 'confirmado');

    if (agendaErro) {
      const { error: compensacaoErro } = await supabase
        .from('lancamentos_financeiros')
        .update({ status: original.status, data_pagamento: original.data_pagamento })
        .eq('id', lancamentoId)
        .eq('user_id', user.id);
      const compensacao = compensacaoErro
        ? ` Também falhou a restauração do lançamento: ${compensacaoErro.message}`
        : ' O lançamento foi restaurado ao estado anterior.';
      throw new Error(`Não foi possível devolver a pré-reserva à Agenda: ${agendaErro.message}.${compensacao}`);
    }
  }

  return atualizado;
}

export interface LancamentoFinanceiroAtualizacao {
  descricao?: string;
  categoria?: string;
  valor?: number;
  data_vencimento?: string;
  tipo?: 'receita' | 'despesa';
}

export async function atualizarLancamentoFinanceiro(
  id: string,
  dados: LancamentoFinanceiroAtualizacao,
) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const atualizacao: LancamentoFinanceiroAtualizacao = {};
  if (dados.descricao !== undefined) atualizacao.descricao = dados.descricao;
  if (dados.categoria !== undefined) atualizacao.categoria = dados.categoria;
  if (dados.valor !== undefined) atualizacao.valor = dados.valor;
  if (dados.data_vencimento !== undefined) atualizacao.data_vencimento = dados.data_vencimento;
  if (dados.tipo !== undefined) atualizacao.tipo = dados.tipo;
  if (Object.keys(atualizacao).length === 0) {
    throw new Error('Informe pelo menos um campo para atualizar.');
  }

  const { data, error } = await supabase
    .from('lancamentos_financeiros')
    .update(atualizacao)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível atualizar o lançamento');
  assertFound(data, 'Lançamento não encontrado para este usuário.');
  return data;
}

/**
 * Cancela no Asaas as cobranças em aberto antes de apagar parcelas ou um contrato.
 * Não trava a exclusão: se o Asaas não responder, a pessoa ainda consegue apagar.
 */
export async function cancelarCobrancasAsaas(alvo: { lancamentoIds?: string[]; contratoId?: string; cobrancaIds?: string[] }) {
  if (typeof window === 'undefined') return;
  try {
    await fetch('/api/asaas/cancelar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lancamento_ids: alvo.lancamentoIds, contrato_id: alvo.contratoId, cobranca_ids: alvo.cobrancaIds }),
    });
  } catch {
    // Sem internet ou Asaas fora do ar: segue com a exclusão.
  }
}

export async function excluirLancamentoFinanceiro(id: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data: lancamento, error: leituraErro } = await supabase
    .from('lancamentos_financeiros')
    .select('id, contrato_id, eh_sinal, status')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();
  assertNoSupabaseError(leituraErro, 'Não foi possível localizar o lançamento');
  assertFound(lancamento, 'Lançamento não encontrado para este usuário.');
  const copiaLancamento = await lerParaLixeira('lancamentos_financeiros', 'id', [id]);
  if (lancamento.status !== 'pago') await cancelarCobrancasAsaas({ lancamentoIds: [id] });

  let agendamentosRestaurados: string[] = [];
  if (lancamento.eh_sinal && lancamento.status === 'pago' && lancamento.contrato_id) {
    const { data: outroSinalPago, error: sinaisErro } = await supabase
      .from('lancamentos_financeiros')
      .select('id')
      .eq('contrato_id', lancamento.contrato_id)
      .eq('user_id', user.id)
      .eq('eh_sinal', true)
      .eq('status', 'pago')
      .neq('id', id)
      .limit(1)
      .maybeSingle();
    assertNoSupabaseError(sinaisErro, 'Não foi possível verificar os sinais pagos');

    if (!outroSinalPago) {
      const { data: agendas, error: agendasErro } = await supabase
        .from('agendamentos')
        .select('id')
        .eq('contrato_id', lancamento.contrato_id)
        .eq('user_id', user.id)
        .eq('status', 'confirmado');
      assertNoSupabaseError(agendasErro, 'Não foi possível verificar a pré-reserva vinculada');

      const agendaIds = (agendas || []).map((agenda) => agenda.id);
      if (agendaIds.length > 0) {
        const { data: atualizados, error: atualizacaoAgendaErro } = await supabase
          .from('agendamentos')
          .update({ status: 'pre_reserva' })
          .in('id', agendaIds)
          .eq('user_id', user.id)
          .eq('status', 'confirmado')
          .select('id');
        assertNoSupabaseError(atualizacaoAgendaErro, 'Não foi possível devolver a pré-reserva à Agenda');
        agendamentosRestaurados = (atualizados || []).map((agenda) => agenda.id);
      }
    }
  }

  const { data: removido, error: exclusaoErro } = await supabase
    .from('lancamentos_financeiros')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();

  if (exclusaoErro || !removido) {
    const mensagemErro = exclusaoErro?.message || 'Lançamento não encontrado para este usuário.';
    if (agendamentosRestaurados.length > 0) {
      const { error: compensacaoErro } = await supabase
        .from('agendamentos')
        .update({ status: 'confirmado' })
        .in('id', agendamentosRestaurados)
        .eq('user_id', user.id)
        .eq('status', 'pre_reserva');
      if (compensacaoErro) {
        throw new Error(`Não foi possível excluir o lançamento: ${mensagemErro}. Também falhou a restauração do agendamento: ${compensacaoErro.message}`);
      }
    }
    throw new Error(`Não foi possível excluir o lançamento: ${mensagemErro}`);
  }
  await guardarNaLixeira('lancamento', String(copiaLancamento[0]?.descricao || 'Lançamento'), [{ tabela: 'lancamentos_financeiros', linhas: copiaLancamento }]);
}

export async function excluirContratoIntegrado(contratoId: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data: contrato, error: leituraErro } = await supabase
    .from('contratos')
    .select('id')
    .eq('id', contratoId)
    .eq('user_id', user.id)
    .maybeSingle();
  assertNoSupabaseError(leituraErro, 'Não foi possível localizar o contrato');
  assertFound(contrato, 'Contrato não encontrado para este usuário.');
  const copiaContrato = await lerParaLixeira('contratos', 'id', [contratoId]);
  await cancelarCobrancasAsaas({ contratoId });

  const [lancamentos, agendamentos] = await Promise.all([
    supabase
      .from('lancamentos_financeiros')
      .select('*')
      .eq('contrato_id', contratoId)
      .eq('tipo', 'receita')
      .eq('user_id', user.id),
    supabase
      .from('agendamentos')
      .select('*')
      .eq('contrato_id', contratoId)
      .eq('user_id', user.id),
  ]);
  assertNoSupabaseError(lancamentos.error, 'Não foi possível carregar os lançamentos vinculados ao contrato');
  assertNoSupabaseError(agendamentos.error, 'Não foi possível carregar os agendamentos vinculados ao contrato');
  const lancamentosOriginais = lancamentos.data || [];
  const agendamentosOriginais = agendamentos.data || [];

  // Despesas lançadas para este trabalho continuam no Financeiro, só perdem a ligação.
  const { error: despesasErro } = await supabase
    .from('lancamentos_financeiros')
    .update({ contrato_id: null })
    .eq('contrato_id', contratoId)
    .eq('tipo', 'despesa')
    .eq('user_id', user.id);
  assertNoSupabaseError(despesasErro, 'Não foi possível manter as despesas deste trabalho');

  const { error: lancamentosErro } = await supabase
    .from('lancamentos_financeiros')
    .delete()
    .eq('contrato_id', contratoId)
    .eq('tipo', 'receita')
    .eq('user_id', user.id);
  assertNoSupabaseError(lancamentosErro, 'Não foi possível remover os lançamentos vinculados ao contrato');

  const { error: agendamentosErro } = await supabase
    .from('agendamentos')
    .delete()
    .eq('contrato_id', contratoId)
    .eq('user_id', user.id);
  if (agendamentosErro) {
    const { error: restauracaoErro } = lancamentosOriginais.length
      ? await supabase.from('lancamentos_financeiros').insert(lancamentosOriginais)
      : { error: null };
    const restauracao = restauracaoErro
      ? ` Também falhou a restauração dos lançamentos: ${restauracaoErro.message}`
      : ' Os lançamentos foram restaurados.';
    throw new Error(`Não foi possível remover os agendamentos vinculados ao contrato: ${agendamentosErro.message}.${restauracao}`);
  }

  const { data: removido, error: exclusaoErro } = await supabase
    .from('contratos')
    .delete()
    .eq('id', contratoId)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();
  if (exclusaoErro || !removido) {
    const mensagemErro = exclusaoErro?.message || 'Contrato não encontrado para este usuário.';
    const [restauracaoFinanceira, restauracaoAgenda] = await Promise.all([
      lancamentosOriginais.length
        ? supabase.from('lancamentos_financeiros').insert(lancamentosOriginais)
        : Promise.resolve({ error: null }),
      agendamentosOriginais.length
        ? supabase.from('agendamentos').insert(agendamentosOriginais)
        : Promise.resolve({ error: null }),
    ]);
    const restauracaoErros = [
      restauracaoFinanceira.error?.message,
      restauracaoAgenda.error?.message,
    ].filter((message): message is string => Boolean(message));
    const detalheRestauracao = restauracaoErros.length
      ? ` Falha ao restaurar dependências: ${restauracaoErros.join('; ')}`
      : ' As dependências foram restauradas.';
    throw new Error(`Não foi possível excluir o contrato: ${mensagemErro}.${detalheRestauracao}`);
  }
  const contratoApagado = copiaContrato[0];
  await guardarNaLixeira('contrato', String(contratoApagado?.titulo_projeto || 'Contrato'), [
    { tabela: 'contratos', linhas: copiaContrato },
    { tabela: 'lancamentos_financeiros', linhas: lancamentosOriginais as Record<string, unknown>[] },
    { tabela: 'agendamentos', linhas: agendamentosOriginais as Record<string, unknown>[] },
  ]);
}

export async function criarDespesa(input: NovaDespesaInput) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Utilizador não autenticado');

  const { error } = await supabase.from('lancamentos_financeiros').insert({
    user_id: user.id,
    tipo: 'despesa',
    categoria: input.categoria,
    descricao: input.descricao,
    valor: input.valor,
    data_vencimento: input.dataVencimento,
    data_pagamento: input.dataVencimento,
    eh_sinal: false,
    status: 'pago',
    ...(input.contratoId ? { contrato_id: input.contratoId } : {}),
  });
  if (error) throw error;
}

export async function atualizarMetaMensal(novaMeta: number) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Utilizador não autenticado');

  const { error } = await supabase
    .from('configuracoes_usuario')
    .upsert({ user_id: user.id, meta_mensal: novaMeta, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function atualizarConfiguracoesFinanceiras(
  dados: Partial<ConfiguracoesFinanceiras>,
) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const atualizacao: Partial<ConfiguracoesFinanceiras> = {};

  if (dados.regime_tributario !== undefined) {
    if (!['mei', 'simples', 'personalizado'].includes(dados.regime_tributario)) {
      throw new Error('Regime tributário inválido.');
    }
    atualizacao.regime_tributario = dados.regime_tributario;
  }

  const camposPercentuais = [
    'aliquota_imposto',
    'pct_equipamentos',
    'pct_caixa_livre',
    'pct_operacional',
    'pct_pro_labore',
  ] as const;
  for (const campo of camposPercentuais) {
    const valor = dados[campo];
    if (valor === undefined) continue;
    if (!Number.isFinite(valor) || valor < 0 || valor > 100) {
      throw new Error(`${campo} deve estar entre 0 e 100.`);
    }
    atualizacao[campo] = valor;
  }

  if (dados.pct_fixos_manual !== undefined) {
    if (
      dados.pct_fixos_manual !== null &&
      (!Number.isFinite(dados.pct_fixos_manual) || dados.pct_fixos_manual < 0 || dados.pct_fixos_manual > 100)
    ) {
      throw new Error('A porcentagem manual de custos fixos deve estar entre 0 e 100.');
    }
    atualizacao.pct_fixos_manual = dados.pct_fixos_manual;
  }

  const camposLogistica = [
    'custo_km_moto',
    'custo_km_carro',
    'taxa_cliente_km_moto',
    'taxa_cliente_km_carro',
    'raio_isento_km',
  ] as const;
  for (const campo of camposLogistica) {
    const valor = dados[campo];
    if (valor === undefined) continue;
    if (!Number.isFinite(valor) || valor < 0) {
      throw new Error(`${campo} deve ser um valor maior ou igual a zero.`);
    }
    atualizacao[campo] = valor;
  }

  if (dados.custos_fixos_mensais !== undefined) {
    if (!Array.isArray(dados.custos_fixos_mensais)) {
      throw new Error('A lista de custos fixos precisa ser um array.');
    }
    const ids = new Set<string>();
    atualizacao.custos_fixos_mensais = dados.custos_fixos_mensais.map((custo) => {
      const id = custo.id.trim();
      const nome = custo.nome.trim();
      if (!id || !nome) throw new Error('Cada custo fixo precisa de identificação e nome.');
      if (ids.has(id)) throw new Error('Os custos fixos não podem ter identificações duplicadas.');
      if (!Number.isFinite(custo.valor) || custo.valor < 0) {
        throw new Error(`O valor do custo fixo "${nome}" deve ser maior ou igual a zero.`);
      }
      if (!['Imposto', 'Software', 'Infraestrutura', 'Outros'].includes(custo.categoria)) {
        throw new Error(`A categoria do custo fixo "${nome}" é inválida.`);
      }
      ids.add(id);
      return { id, nome, valor: custo.valor, categoria: custo.categoria };
    });
  }

  if (dados.margem_seguranca_fixos !== undefined) {
    if (dados.margem_seguranca_fixos !== 70 && dados.margem_seguranca_fixos !== 100) {
      throw new Error('A margem de segurança precisa ser 70% ou 100%.');
    }
    atualizacao.margem_seguranca_fixos = dados.margem_seguranca_fixos;
  }

  if (dados.destino_transbordo_fixos !== undefined) {
    if (!['caixa_livre', 'equipamentos'].includes(dados.destino_transbordo_fixos)) {
      throw new Error('O destino do transbordo precisa ser Caixa Livre ou Equipamentos.');
    }
    atualizacao.destino_transbordo_fixos = dados.destino_transbordo_fixos;
  }

  if (Object.keys(atualizacao).length === 0) {
    throw new Error('Informe pelo menos uma configuração financeira para salvar.');
  }

  const { error } = await supabase
    .from('configuracoes_usuario')
    .upsert(
      { user_id: user.id, ...atualizacao, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  assertNoSupabaseError(error, 'Não foi possível salvar as configurações financeiras');
}

export async function atualizarClienteDoContrato(clienteId: string, dados: {
  nome: string;
  whatsapp: string;
  email: string;
  cpf: string;
  rg: string;
  endereco: string;
  extra?: Record<string, string | null | undefined>;
}) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!dados.nome.trim()) throw new Error('O nome do cliente não pode ficar vazio.');
  const { error } = await supabase
    .from('clientes')
    .update({
      nome: dados.nome.trim(),
      whatsapp: dados.whatsapp.trim() || null,
      email: dados.email.trim() || null,
      cpf: dados.cpf.trim() || null,
      rg: dados.rg.trim() || null,
      endereco: dados.endereco.trim() || null,
      ...(dados.extra || {}),
    })
    .eq('id', clienteId)
    .eq('user_id', user.id);
  assertNoSupabaseError(error, 'Não foi possível atualizar os dados do cliente');
}

export async function atualizarVencimentoLancamento(lancamentoId: string, novaData: string) {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(novaData)) throw new Error('Data inválida.');
  const { error } = await supabase
    .from('lancamentos_financeiros')
    .update({ data_vencimento: novaData })
    .eq('id', lancamentoId)
    .eq('user_id', user.id)
    .neq('status', 'pago');
  assertNoSupabaseError(error, 'Não foi possível alterar a data de recebimento');
}


// ---------------------------------------------------------------------------
// Produção em equipe: edição completa, mudança de etapa com histórico e comentários.
// ---------------------------------------------------------------------------

export async function atualizarTrabalhoEdicao(id: string, dados: DadosTrabalhoEdicao): Promise<TrabalhoEdicaoCRM> {
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const limpo: Record<string, unknown> = { ...dados, updated_at: new Date().toISOString() };
  if (typeof limpo.nome === 'string') {
    limpo.nome = limpo.nome.trim();
    if (!limpo.nome) throw new Error('Informe o nome do trabalho.');
  }
  const { data, error } = await supabase
    .from('trabalhos_edicao')
    .update(limpo)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível salvar o trabalho');
  assertFound(data, 'Trabalho não encontrado para este usuário.');
  return data as TrabalhoEdicaoCRM;
}

export async function moverTrabalhoEdicao(
  id: string,
  de: EtapaTrabalhoEdicao,
  para: EtapaTrabalhoEdicao,
  quem: string,
  dadosExtras: DadosTrabalhoEdicao = {},
): Promise<TrabalhoEdicaoCRM> {
  if (!ETAPAS_TRABALHO_EDICAO.includes(para)) throw new Error('A etapa é inválida.');
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from('trabalhos_edicao')
    .update({ ...dadosExtras, etapa: para, etapa_desde: agora, entregue_em: para === 'entregue' ? agora : null, updated_at: agora })
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle();
  assertNoSupabaseError(error, 'Não foi possível mover o trabalho');
  assertFound(data, 'Trabalho não encontrado para este usuário.');
  // O histórico é um extra: se a tabela ainda não existir, o trabalho já foi movido.
  const { error: erroHistorico } = await supabase
    .from('producao_historico')
    .insert({ user_id: user.id, trabalho_id: id, de, para, quem });
  if (erroHistorico) console.warn('[producao] histórico não gravado', erroHistorico.message);
  return data as TrabalhoEdicaoCRM;
}

export async function listarHistoricoProducao(trabalhoId: string): Promise<HistoricoProducaoCRM[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('producao_historico')
    .select('*')
    .eq('trabalho_id', trabalhoId)
    .order('criado_em', { ascending: false })
    .limit(30);
  if (error) return [];
  return (data || []) as HistoricoProducaoCRM[];
}

export async function listarComentariosProducao(trabalhoId: string): Promise<ComentarioProducaoCRM[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('producao_comentarios')
    .select('*')
    .eq('trabalho_id', trabalhoId)
    .order('criado_em', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data || []) as ComentarioProducaoCRM[];
}

export async function adicionarComentarioProducao(trabalhoId: string, autor: string, texto: string): Promise<ComentarioProducaoCRM> {
  const conteudo = texto.trim();
  if (!conteudo) throw new Error('Escreva o comentário.');
  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  const { data, error } = await supabase
    .from('producao_comentarios')
    .insert({ user_id: user.id, trabalho_id: trabalhoId, autor, texto: conteudo })
    .select('*')
    .single();
  assertNoSupabaseError(error, 'Não foi possível salvar o comentário. Rode o SQL da Produção no Supabase.');
  return data as ComentarioProducaoCRM;
}
