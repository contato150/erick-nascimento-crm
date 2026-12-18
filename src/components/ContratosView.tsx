'use client';

import LogAuditoriaAssinatura from '@/components/contratos-digitais/LogAuditoriaAssinatura';
import CobrarParcelaAsaas from '@/components/contratos-digitais/CobrarParcelaAsaas';
import type { ClienteAcervo } from '@/components/ClientesView';
import CamposExtraClienteForm from '@/components/CamposExtraClienteForm';
import { extraDeCliente, extraParaRegistro, extraVazio, variaveisContratoExtra, type CamposExtraCliente } from '@/lib/dados-cliente-extra';
import { useFecharAoClicarFora } from '@/components/ui/useFecharAoClicarFora';
import { dataDoFim, descreverDuracao, terminaNoDiaSeguinte } from '@/lib/horario-evento';
import { linkAssinaturaContrato, linkWhatsAppContrato, whatsappInternacional } from '@/lib/envio-contrato';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  CalendarDays, Check, Clipboard, Copy, FileSignature, FileText, MapPin, MessageCircle,
  CheckCircle2, Clock3, PenLine, Pencil, Plus, Search, Settings2, Trash2, Wallet, X,
  Ban, KanbanSquare, UserCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { AnimatedCurrency, AnimatedNumber, JanelaNoTopo, StaggerCard, StaggerGrid } from '@/components/ui/MotionPrimitives';
import { AnimatedBar } from '@/components/ui/ObsidianCharts';
import Image from 'next/image';
import type { AgendamentoCRM } from '@/components/AgendaCalendar';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { useModalBehavior } from '@/components/useModalBehavior';
import {
  atualizarConfiguracoesProdutora,
  atualizarContratoPendente,
  atualizarClienteDoContrato,
  atualizarVencimentoLancamento,
  atualizarTermoImagemContrato,
  criarDespesa,
  excluirTemplateContrato,
  salvarTemplateContrato,
  type ConfiguracoesProdutora,
  type TipoTrabalhoConfigurado,
  type AtualizacaoContratoPendenteInput,
  type NovoContratoInput,
  marcarLinkContratoEnviado,
} from '@/lib/crm-service';
import {
  fixarTestemunhaNoTexto,
  renderizarTextoContrato,
  VARIAVEIS_CONTRATO,
  type ContratoTemplate,
} from '@/lib/contract-templates';
import {
  OPCOES_TIPO_DOCUMENTO,
  avisoCampoDocumento,
  erroDocumentos,
  juntarDocumentos,
  mascararCep,
  mascararCnpj,
  mascararCpf,
  mascararTelefone,
  rotuloDocumentos,
  separarDocumentos,
  somenteDigitos,
  type TipoDocumento,
} from '@/lib/documento-cliente';
import {
  dataLocalHoje,
  formatarDataHoraLocal,
  formatarDataLocal,
  formatarHoraLocal,
  formatarMoeda,
  type CodigoMoeda,
  chaveDataLocal,
  parseLocalDate,
} from '@/lib/crm-format';
import {
  clienteComMesmoWhatsapp,
  resultadoDoTrabalho,
  situacaoContrato,
  type RascunhoContrato,
} from '@/lib/comunicacao-abas';

type StatusFiltro = 'todos' | 'aguardando_assinatura' | 'assinado' | 'cancelado';
type PeriodoFiltro = 'todos' | 'mes' | 'mes_passado' | 'ano' | 'personalizado';
type AgendamentoComContrato = AgendamentoCRM & { contrato_id?: string | null };
type AbaModal = 'configurar' | 'preview';

interface ContratosViewProps {
  clientes?: ClienteAcervo[];
  contratos: ContratoCRM[];
  agendamentos: AgendamentoComContrato[];
  financeiro: LancamentoFinanceiroCRM[];
  salvando: boolean;
  modalAberto: boolean;
  configuracoesProdutora: ConfiguracoesProdutora;
  templatesContrato: ContratoTemplate[];
  onAtualizarTemplates: (templates: ContratoTemplate[]) => void;
  onDadosAtualizados?: () => Promise<void>;
  /** Dá baixa em um recebimento do contrato (mesma ação do Financeiro). */
  onDarBaixa?: (lancamento: LancamentoFinanceiroCRM) => Promise<void>;
  onNovoContrato: () => void;
  onFecharNovo: () => void;
  onCriarContrato: (input: NovoContratoInput) => Promise<boolean | { token: string; id: string }>;
  onExcluirContrato: (contrato: ContratoCRM) => Promise<boolean>;
  onNotificar: (mensagem: string, erro?: boolean) => void;
  /** Dados vindos de um orçamento do funil para pré-preencher o novo contrato. */
  rascunho?: RascunhoContrato | null;
  /** Abre os detalhes deste contrato (pedido de outra aba). */
  contratoEmFoco?: { id: string; n: number; editar?: boolean } | null;
  onFocoConsumido?: () => void;
  onVerOrcamento?: (orcamentoId: string) => void;
  onCancelarContrato?: (contrato: ContratoCRM) => Promise<boolean>;
  tiposTrabalho?: TipoTrabalhoConfigurado[];
  origensOrcamento?: string[];
  moeda?: CodigoMoeda;
}

const FORMAS_PAGAMENTO = ['Sinal e parcelas', 'À vista', 'Pix', 'Transferência', 'Cartão de crédito', 'Cartão de débito', 'Boleto', 'Dinheiro'];

const TIPOS_TRABALHO = ['Casamento', 'Ensaio', 'Evento', 'Aniversário', 'Corporativo', 'Formatura', 'Outro'];

interface FormContrato {
  clienteNome: string;
  clienteWhatsapp: string;
  clienteEmail: string;
  clienteTipoDocumento: TipoDocumento;
  clienteCpf: string;
  clienteCnpj: string;
  clienteRg: string;
  clienteExtra: CamposExtraCliente;
  testemunhaNome: string;
  testemunhaCpf: string;
  /** Endereço antigo (texto livre) de contratos criados antes dos campos separados. */
  clienteEndereco: string;
  clienteCep: string;
  clienteRua: string;
  clienteNumero: string;
  clienteComplemento: string;
  clienteBairro: string;
  clienteCidade: string;
  clienteUf: string;
  clienteOrigem: string;
  tituloProjeto: string;
  tipoTrabalho: string;
  dataEvento: string;
  horaInicio: string;
  horaFim: string;
  localizacao: string;
  valorTotal: string;
  valorSinal: string;
  pagamentoInicial: 'nenhum' | 'sinal' | 'tudo';
  dataPrimeiraParcela: string;
  dataVencimentoSinal: string;
  qtdParcelas: string;
  templateId: string;
  numeroContrato: string;
  formaPagamento: string;
  incluirTermoImagem: boolean;
  textoTermoImagem: string;
}

const formVazio: FormContrato = {
  clienteNome: '',
  clienteWhatsapp: '',
  clienteEmail: '',
  clienteTipoDocumento: 'cpf',
  clienteCpf: '',
  clienteCnpj: '',
  clienteRg: '',
  clienteEndereco: '',
  clienteCep: '',
  clienteRua: '',
  clienteNumero: '',
  clienteComplemento: '',
  clienteBairro: '',
  clienteCidade: '',
  clienteUf: '',
  clienteOrigem: 'Instagram',
  tituloProjeto: '',
  tipoTrabalho: 'Casamento',
  dataEvento: '',
  horaInicio: '14:00',
  horaFim: '22:00',
  localizacao: '',
  valorTotal: '',
  valorSinal: '0',
  pagamentoInicial: 'nenhum',
  dataPrimeiraParcela: '',
  clienteExtra: extraVazio(),
  testemunhaNome: '',
  testemunhaCpf: '',
  dataVencimentoSinal: '',
  qtdParcelas: '1',
  templateId: 'padrao-casamento',
  numeroContrato: '',
  formaPagamento: 'Sinal e parcelas',
  incluirTermoImagem: true,
  textoTermoImagem: '',
};

const classesInput = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none transition placeholder:text-texto-suave focus:border-primaria sm:text-sm';
/** Junta os campos de endereço em uma linha, como vai para o contrato. */
function montarEndereco(form: FormContrato) {
  const partes = [
    [form.clienteRua, form.clienteNumero].map((parte) => parte.trim()).filter(Boolean).join(', '),
    form.clienteComplemento.trim(),
    form.clienteBairro.trim(),
    [form.clienteCidade.trim(), form.clienteUf.trim()].filter(Boolean).join(' - '),
    somenteDigitos(form.clienteCep).length === 8 ? `CEP ${form.clienteCep}` : '',
  ].filter(Boolean);
  return partes.length ? partes.join(', ') : form.clienteEndereco.trim();
}

function nomeStatus(status: string) {
  if (status === 'assinado') return 'Assinado';
  if (status === 'aguardando_assinatura' || status === 'pendente') return 'Aguardando cliente';
  if (status === 'cancelado') return 'Cancelado';
  return status.replaceAll('_', ' ') || 'Em andamento';
}

function aguardandoAssinatura(status: string) {
  return status === 'aguardando_assinatura' || status === 'pendente';
}

function tipoCor(tipo: string) {
  const normalizado = tipo.toLowerCase();
  if (normalizado.includes('casamento')) return 'bg-destaque/30 text-texto-destaque border-destaque';
  if (normalizado.includes('ensaio')) return 'bg-superficie-suave text-texto border-linha';
  if (normalizado.includes('evento')) return 'bg-superficie text-aviso border-aviso/20';
  return 'bg-superficie-suave text-sucesso border-linha';
}

function novoNumeroContrato(total: number) {
  return `CTR-${new Date().getFullYear()}-${String(total + 1).padStart(4, '0')}`;
}

export default function ContratosView({
  clientes = [],
  contratos,
  agendamentos,
  financeiro,
  salvando,
  modalAberto,
  configuracoesProdutora,
  templatesContrato,
  onAtualizarTemplates,
  onDadosAtualizados,
  onDarBaixa,
  onNovoContrato,
  onFecharNovo,
  onCriarContrato,
  onExcluirContrato,
  onNotificar,
  rascunho = null,
  contratoEmFoco = null,
  onFocoConsumido,
  onVerOrcamento,
  onCancelarContrato,
  tiposTrabalho,
  origensOrcamento,
  moeda = 'BRL',
}: ContratosViewProps) {
  const acaoEnvioRef = useRef<'registrar' | 'enviar'>('registrar');
  const [tentouEnviar, setTentouEnviar] = useState(false);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<StatusFiltro>('todos');
  const [periodo, setPeriodo] = useState<PeriodoFiltro>('todos');
  const [periodoDe, setPeriodoDe] = useState('');
  const [periodoAte, setPeriodoAte] = useState('');
  const [baseData, setBaseData] = useState<'criacao' | 'evento'>('criacao');
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [filtroCriador, setFiltroCriador] = useState('todos');
  const [visao, setVisao] = useState<'cartoes' | 'tabela'>('tabela');
  const [colunasOcultas, setColunasOcultas] = useState<string[]>([]);
  const [menuColunas, setMenuColunas] = useState(false);
  const refMenuColunas = useFecharAoClicarFora(menuColunas, () => setMenuColunas(false));
  useEffect(() => {
    try {
      const v = window.localStorage.getItem('crm-contratos-visao-v2');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v === 'tabela' || v === 'cartoes') setVisao(v);
      const c = window.localStorage.getItem('crm-contratos-colunas-ocultas');
      if (c) { const lista = JSON.parse(c); if (Array.isArray(lista)) setColunasOcultas(lista.filter((x) => typeof x === 'string')); }
    } catch { /* sem armazenamento: usa o padrão */ }
  }, []);
  const mudarVisao = (v: 'cartoes' | 'tabela') => { setVisao(v); try { window.localStorage.setItem('crm-contratos-visao-v2', v); } catch { /* ok */ } };
  const alternarColuna = (id: string) => setColunasOcultas((atual) => {
    const nova = atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id];
    try { window.localStorage.setItem('crm-contratos-colunas-ocultas', JSON.stringify(nova)); } catch { /* ok */ }
    return nova;
  });
  const [detalhe, setDetalhe] = useState<ContratoCRM | null>(null);
  const [editandoContrato, setEditandoContrato] = useState<ContratoCRM | null>(null);
  const [excluindo, setExcluindo] = useState<ContratoCRM | null>(null);
  const [termoContrato, setTermoContrato] = useState<ContratoCRM | null>(null);
  const [imprimirContrato, setImprimirContrato] = useState<ContratoCRM | null>(null);
  const [copiado, setCopiado] = useState('');
  // Depois de criar com "Enviar": o envio sai de um toque do usuário (o iPhone bloqueia janelas abertas sozinhas).
  const [envioPronto, setEnvioPronto] = useState<{ id: string; nome: string; token: string; whatsapp: string; numero: string } | null>(null);
  const fecharEnvioPronto = useCallback(() => setEnvioPronto(null), []);
  const [form, setForm] = useState<FormContrato>(formVazio);
  const [textoManualAtivo, setTextoManualAtivo] = useState(false);
  const [textoManual, setTextoManual] = useState('');
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [preencherNoLink, setPreencherNoLink] = useState(false);
  const [etapa, setEtapa] = useState(1);
  const [etapaInicial, setEtapaInicial] = useState(1);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (modalAberto) setEtapa(etapaInicial); }, [modalAberto, etapaInicial]);
  const [abaModal, setAbaModal] = useState<AbaModal>('configurar');
  const [templateModal, setTemplateModal] = useState(false);
  const [templateEdicao, setTemplateEdicao] = useState<ContratoTemplate | null>(null);
  const [termoRapido, setTermoRapido] = useState('');
  const [salvarTermoPadrao, setSalvarTermoPadrao] = useState(false);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [configDraft, setConfigDraft] = useState(configuracoesProdutora);
  const [hoje] = useState(() => dataLocalHoje());
  const [rascunhoAplicado, setRascunhoAplicado] = useState<RascunhoContrato | null>(null);
  const [focoAplicado, setFocoAplicado] = useState(0);
  const [cancelando, setCancelando] = useState<ContratoCRM | null>(null);
  const [salvandoCancelamento, setSalvandoCancelamento] = useState(false);
  const [despesaContrato, setDespesaContrato] = useState<ContratoCRM | null>(null);
  const [salvandoDespesa, setSalvandoDespesa] = useState(false);
  const [formDespesa, setFormDespesa] = useState({
    descricao: "",
    categoria: "Produção / Freela",
    valor: "",
    dataVencimento: hoje,
  });

  function abrirDespesaContrato(contrato: ContratoCRM) {
    setDespesaContrato(contrato);
    setFormDespesa({
      descricao: `Custo - ${contrato.titulo_projeto}`,
      categoria: "Produção / Freela",
      valor: "",
      dataVencimento: hoje,
    });
  }

  async function salvarDespesaContrato(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!despesaContrato) return;
    const valor = Number(formDespesa.valor);
    if (!(valor > 0)) {
      onNotificar("Informe um valor maior que zero para a despesa.", true);
      return;
    }
    setSalvandoDespesa(true);
    try {
      await criarDespesa({
        descricao: formDespesa.descricao.trim() || `Custo - ${despesaContrato.titulo_projeto}`,
        categoria: formDespesa.categoria.trim() || "Produção / Freela",
        valor,
        dataVencimento: formDespesa.dataVencimento || hoje,
        contratoId: despesaContrato.id,
      });
      setDespesaContrato(null);
      onNotificar("Despesa vinculada ao contrato registrada!");
      await onDadosAtualizados?.();
    } catch (error) {
      onNotificar(error instanceof Error ? error.message : "Não foi possível registrar a despesa.", true);
    } finally {
      setSalvandoDespesa(false);
    }
  }
  const tiposTrabalhoDisponiveis = tiposTrabalho?.length
    ? tiposTrabalho.map((tipo) => tipo.nome)
    : TIPOS_TRABALHO;
  const origensDisponiveis = origensOrcamento?.length
    ? origensOrcamento
    : ['Instagram', 'Facebook', 'Google', 'Indicação', 'WhatsApp', 'Site', 'Outro'];

  // Orçamento → contrato: quando o funil manda um rascunho, o formulário já abre preenchido.
  if (modalAberto && rascunho && rascunhoAplicado?.orcamentoId !== rascunho.orcamentoId) {
    const existente = clienteComMesmoWhatsapp(contratos, rascunho.clienteWhatsapp);
    const cad = rascunho.cadastro || null;
    const documentos = cad
      ? { tipo: cad.tipo_documento === 'cnpj' ? 'cnpj' as const : 'cpf' as const, cpf: cad.cpf || '', cnpj: cad.cnpj || '' }
      : separarDocumentos(existente?.cpf);
    const tipo = tiposTrabalhoDisponiveis.find((item) => item.toLowerCase() === rascunho.tipoTrabalho.toLowerCase())
      || rascunho.tipoTrabalho
      || tiposTrabalhoDisponiveis[0]
      || 'Outro';
    setRascunhoAplicado(rascunho);
    setEditandoContrato(null);
    setTextoManualAtivo(false);
    setTextoManual('');
    setAbaModal('configurar');
    setPreencherNoLink(false);
    setForm({
      ...formVazio,
      dataVencimentoSinal: hoje,
      numeroContrato: novoNumeroContrato(contratos.length),
      clienteNome: cad?.nome || rascunho.clienteNome,
      clienteWhatsapp: mascararTelefone(cad?.whatsapp || rascunho.clienteWhatsapp),
      clienteEmail: cad?.email || rascunho.clienteEmail || existente?.email || '',
      clienteOrigem: rascunho.origem || formVazio.clienteOrigem,
      clienteTipoDocumento: documentos.tipo,
      clienteCpf: documentos.cpf,
      clienteCnpj: documentos.cnpj,
      clienteRg: cad?.rg || existente?.rg || '',
      clienteEndereco: existente?.endereco || '',
      ...(cad ? {
        clienteCep: cad.cep || '', clienteRua: cad.rua || '', clienteNumero: cad.numero || '',
        clienteComplemento: cad.complemento || '', clienteBairro: cad.bairro || '',
        clienteCidade: cad.cidade || '', clienteUf: cad.uf || '',
        clienteExtra: { ...extraVazio(), ...(cad.extra || {}) },
        testemunhaNome: String((cad as { testemunha_nome?: string }).testemunha_nome || ''),
        testemunhaCpf: String((cad as { testemunha_cpf?: string }).testemunha_cpf || ''),
      } : {}),
      tituloProjeto: [rascunho.tipoTrabalho && rascunho.tipoTrabalho !== 'Não informado' ? rascunho.tipoTrabalho : '', rascunho.clienteNome].filter(Boolean).join(' · '),
      tipoTrabalho: tipo,
      dataEvento: rascunho.dataEvento,
      localizacao: rascunho.localizacao,
      valorTotal: rascunho.valorTotal > 0 ? String(rascunho.valorTotal) : '',
    });
  }
  if (!modalAberto && rascunhoAplicado) setRascunhoAplicado(null);
  if (!modalAberto && etapaInicial !== 1) setEtapaInicial(1);

  // Outra aba pediu para abrir um contrato específico.
  if (contratoEmFoco && contratoEmFoco.n !== focoAplicado) {
    const alvo = contratos.find((item) => item.id === contratoEmFoco.id);
    if (alvo) {
      setFocoAplicado(contratoEmFoco.n);
      // Consome o pedido: sem isso, voltar para esta aba reabriria o contrato sozinho.
      queueMicrotask(() => onFocoConsumido?.());
      if (contratoEmFoco.editar && aguardandoAssinatura(alvo.status)) {
        // Abre a edição já no passo do documento (texto do contrato + preview).
        setEtapaInicial(4);
        queueMicrotask(() => iniciarEdicaoContrato(alvo));
      } else {
        setDetalhe(alvo);
      }
    }
  }

  const fecharDetalhe = useCallback(() => setDetalhe(null), []);
  const fecharExclusao = useCallback(() => setExcluindo(null), []);
  const fecharTemplateModal = useCallback(() => setTemplateModal(false), []);
  const fecharTermo = useCallback(() => setTermoContrato(null), []);
  const fecharImprimir = useCallback(() => setImprimirContrato(null), []);
  const fecharCancelamento = useCallback(() => setCancelando(null), []);
  const fecharNovo = useCallback(() => {
    setForm({ ...formVazio, dataVencimentoSinal: hoje, numeroContrato: novoNumeroContrato(contratos.length) });
    setTentouEnviar(false);
    setEditandoContrato(null);
    setTextoManualAtivo(false);
    setTextoManual('');
    setPreencherNoLink(false);
    setAbaModal('configurar');
    onFecharNovo();
  }, [contratos.length, hoje, onFecharNovo]);
  useModalBehavior(modalAberto, fecharNovo);
  useModalBehavior(templateModal, fecharTemplateModal);
  useModalBehavior(Boolean(detalhe), fecharDetalhe);
  useModalBehavior(Boolean(excluindo), fecharExclusao);
  useModalBehavior(Boolean(termoContrato), fecharTermo);
  useModalBehavior(Boolean(imprimirContrato), fecharImprimir);
  useModalBehavior(Boolean(cancelando), fecharCancelamento);
  useModalBehavior(Boolean(envioPronto), fecharEnvioPronto);

  const contagens = useMemo(() => ({
    todos: contratos.length,
    aguardando_assinatura: contratos.filter((item) => aguardandoAssinatura(item.status)).length,
    assinado: contratos.filter((item) => item.status === 'assinado').length,
    cancelado: contratos.filter((item) => item.status === 'cancelado').length,
  }), [contratos]);
  const criadoresExistentes = useMemo(() => [...new Set(contratos.map((item) => item.criado_por).filter((x): x is string => Boolean(x)))].sort(), [contratos]);
  const tiposExistentes = useMemo(() => [...new Set(contratos.map((item) => item.tipo_trabalho).filter(Boolean))].sort(), [contratos]);
  const volume = useMemo(() => contratos.reduce((total, item) => total + Number(item.valor_total || 0), 0), [contratos]);
  const contratosFiltrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return contratos.filter((contrato) => {
      if (filtro === 'assinado' && contrato.status !== 'assinado') return false;
      if (filtro === 'aguardando_assinatura' && !aguardandoAssinatura(contrato.status)) return false;
      if (filtro === 'cancelado' && contrato.status !== 'cancelado') return false;
      if (filtroTipo !== 'todos' && contrato.tipo_trabalho !== filtroTipo) return false;
      if (filtroCriador !== 'todos' && (contrato.criado_por || '') !== filtroCriador) return false;
      if (periodo !== 'todos') {
        const dia = String((baseData === 'evento' ? contrato.data_evento : contrato.created_at) || '').slice(0, 10);
        const agora = new Date();
        const ano = agora.getFullYear();
        const mes = agora.getMonth();
        const doisDigitos = (n: number) => String(n).padStart(2, '0');
        let de = '';
        let ate = '';
        if (periodo === 'mes') { de = `${ano}-${doisDigitos(mes + 1)}-01`; ate = `${ano}-${doisDigitos(mes + 1)}-31`; }
        else if (periodo === 'mes_passado') { const ref = new Date(ano, mes - 1, 1); de = `${ref.getFullYear()}-${doisDigitos(ref.getMonth() + 1)}-01`; ate = `${ref.getFullYear()}-${doisDigitos(ref.getMonth() + 1)}-31`; }
        else if (periodo === 'ano') { de = `${ano}-01-01`; ate = `${ano}-12-31`; }
        else { de = periodoDe; ate = periodoAte; }
        if (!dia) return false;
        if (de && dia < de) return false;
        if (ate && dia > ate) return false;
      }
      if (!termo) return true;
      const agendamento = agendamentos.find((item) => item.contrato_id === contrato.id);
      return [contrato.clientes?.nome, contrato.titulo_projeto, contrato.tipo_trabalho, agendamento?.localizacao]
        .some((campo) => campo?.toLocaleLowerCase('pt-BR').includes(termo));
    });
  }, [agendamentos, busca, contratos, filtro, filtroTipo, filtroCriador, periodo, periodoDe, periodoAte, baseData]);

  const templateSelecionado = templatesContrato.find((template) => template.id === form.templateId)
    || templatesContrato[0];
  const textoFonteBruto = textoManualAtivo ? textoManual : templateSelecionado?.texto || '';
  const textoFonte = fixarTestemunhaNoTexto(textoFonteBruto, form.testemunhaNome, form.testemunhaCpf);
  const valorSinal = Number(form.valorSinal) || 0;
  const valorTotal = Number(form.valorTotal) || 0;
  const quantidadeParcelas = Math.max(1, Number(form.qtdParcelas) || 1);
  const restante = Math.max(0, valorTotal - valorSinal);
  const valorParcela = restante ? Number((restante / quantidadeParcelas).toFixed(2)) : 0;
  const documentosCliente = juntarDocumentos(form.clienteTipoDocumento, form.clienteCpf, form.clienteCnpj);
  const enderecoCliente = montarEndereco(form);
  const textoPreview = renderizarTextoContrato(textoFonte, {
    numero_contrato: form.numeroContrato || novoNumeroContrato(contratos.length),
    nome_cliente: form.clienteNome,
    cpf_cliente: preencherNoLink ? '' : documentosCliente,
    rg_cliente: preencherNoLink ? '' : form.clienteRg,
    email_cliente: form.clienteEmail,
    telefone_cliente: form.clienteWhatsapp,
    endereco_cliente: preencherNoLink ? '' : enderecoCliente,
    ...variaveisContratoExtra(form.clienteExtra),
    instagram_cliente: '',
    cep_cliente: '',
    cidade_cliente: '',
    estado_cliente: '',
    tipo_trabalho: form.tipoTrabalho,
    data_evento: form.dataEvento ? formatarDataLocal(form.dataEvento) : '',
    horario_evento: form.horaInicio && form.horaFim ? `${form.horaInicio} às ${form.horaFim}${terminaNoDiaSeguinte(form.horaInicio, form.horaFim) ? ' do dia seguinte' : ''}` : form.horaInicio,
    local_evento: form.localizacao,
    valor_total: formatarMoeda(valorTotal, moeda),
    valor_sinal: formatarMoeda(valorSinal, moeda),
    saldo_restante: formatarMoeda(restante, moeda),
    quantidade_parcelas: quantidadeParcelas,
    valor_parcela: formatarMoeda(valorParcela, moeda),
    vencimento_sinal: valorSinal > 0 ? formatarDataLocal(form.dataVencimentoSinal || hoje) : '',
    forma_pagamento: form.formaPagamento,
    nome_produtora: configuracoesProdutora.nome_produtora,
    documento_produtora: configuracoesProdutora.documento_produtora,
    endereco_produtora: configuracoesProdutora.endereco_produtora,
    cidade_foro: configuracoesProdutora.cidade_foro,
    instagram_produtora: configuracoesProdutora.instagram_produtora || '',
    site_produtora: configuracoesProdutora.site_produtora || '',
    portfolio_produtora: configuracoesProdutora.portfolio_produtora || '',
    telefone_produtora: configuracoesProdutora.telefone_produtora || '',
    email_produtora: configuracoesProdutora.email_produtora || '',
    data_atual: parseLocalDate(hoje)?.toLocaleDateString('pt-BR') || '',
  }, true);
  const detalheExibido = detalhe
    ? contratos.find((contrato) => contrato.id === detalhe.id) || detalhe
    : null;
  const resultadoDetalhe = detalheExibido ? resultadoDoTrabalho(detalheExibido.id, financeiro) : null;
  const situacaoDetalhe = detalheExibido ? situacaoContrato(detalheExibido, financeiro) : null;
  const clienteExistente = !editandoContrato ? clienteComMesmoWhatsapp(contratos, form.clienteWhatsapp) : null;
  const clienteExistenteJaUsado = Boolean(clienteExistente && (
    (clienteExistente.cpf || '') === juntarDocumentos(form.clienteTipoDocumento, form.clienteCpf, form.clienteCnpj)
    && (!clienteExistente.cpf || !preencherNoLink)
  ));

  function usarDadosClienteExistente() {
    if (!clienteExistente) return;
    const documentos = separarDocumentos(clienteExistente.cpf);
    setForm((atual) => ({
      ...atual,
      clienteNome: atual.clienteNome || clienteExistente.nome || '',
      clienteEmail: clienteExistente.email || atual.clienteEmail,
      clienteTipoDocumento: clienteExistente.cpf ? documentos.tipo : atual.clienteTipoDocumento,
      clienteCpf: clienteExistente.cpf ? documentos.cpf : atual.clienteCpf,
      clienteCnpj: clienteExistente.cpf ? documentos.cnpj : atual.clienteCnpj,
      clienteRg: clienteExistente.rg || atual.clienteRg,
      clienteEndereco: clienteExistente.endereco || atual.clienteEndereco,
      clienteOrigem: clienteExistente.origem || atual.clienteOrigem,
    }));
    if (clienteExistente.cpf) setPreencherNoLink(false);
    onNotificar(`Dados de ${clienteExistente.nome || 'cliente'} preenchidos. Confira antes de salvar.`);
  }

  const [buscaCliente, setBuscaCliente] = useState('');
  const [seletorCliente, setSeletorCliente] = useState(false);
  function usarClienteDoAcervo(c: ClienteAcervo) {
    const documentos = separarDocumentos(c.cpf);
    const temPartes = Boolean(c.cep || c.numero_endereco || c.bairro || c.cidade);
    setForm((atual) => ({
      ...atual,
      clienteNome: c.nome || atual.clienteNome,
      clienteWhatsapp: c.whatsapp ? mascararTelefone(c.whatsapp) : atual.clienteWhatsapp,
      clienteEmail: c.email || '',
      clienteTipoDocumento: c.cpf ? documentos.tipo : atual.clienteTipoDocumento,
      clienteCpf: c.cpf ? documentos.cpf : '',
      clienteCnpj: c.cpf ? documentos.cnpj : '',
      clienteRg: c.rg || '',
      clienteExtra: extraDeCliente(c),
      clienteEndereco: c.endereco || '',
      clienteRua: temPartes ? (c.endereco || '').split(',')[0].trim() : (c.endereco || ''),
      clienteCep: c.cep || '',
      clienteNumero: c.numero_endereco || '',
      clienteComplemento: c.complemento || '',
      clienteBairro: c.bairro || '',
      clienteCidade: c.cidade || '',
      clienteUf: c.estado || '',
      clienteOrigem: c.origem || atual.clienteOrigem,
    }));
    setPreencherNoLink(false);
    setSeletorCliente(false);
    setBuscaCliente('');
    onNotificar(`Dados de ${c.nome} preenchidos. Confira antes de seguir.`);
  }

  async function confirmarCancelamento() {
    if (!cancelando || !onCancelarContrato) return;
    setSalvandoCancelamento(true);
    try {
      const ok = await onCancelarContrato(cancelando);
      if (ok) setCancelando(null);
    } finally {
      setSalvandoCancelamento(false);
    }
  }

  function atualizarCampo<K extends keyof FormContrato>(campo: K, valor: FormContrato[K]) {
    setForm((atual) => ({ ...atual, [campo]: valor }));
  }

  const [buscandoCep, setBuscandoCep] = useState(false);
  const [avisoCep, setAvisoCep] = useState('');
  const cepDigitos = somenteDigitos(form.clienteCep);
  useEffect(() => {
    if (cepDigitos.length !== 8) return;
    const controle = new AbortController();
    const timer = window.setTimeout(async () => {
      setBuscandoCep(true);
      setAvisoCep('');
      try {
        const resposta = await fetch(`https://viacep.com.br/ws/${cepDigitos}/json/`, { signal: controle.signal });
        if (!resposta.ok) throw new Error('cep');
        const endereco = await resposta.json() as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
        if (endereco.erro) {
          setAvisoCep('CEP não encontrado. Preencha o endereço à mão.');
          return;
        }
        setForm((atual) => ({
          ...atual,
          clienteRua: endereco.logradouro || atual.clienteRua,
          clienteBairro: endereco.bairro || atual.clienteBairro,
          clienteCidade: endereco.localidade || atual.clienteCidade,
          clienteUf: endereco.uf || atual.clienteUf,
        }));
      } catch (erro) {
        if (!(erro instanceof Error && erro.name === 'AbortError')) setAvisoCep('Não deu para consultar o CEP agora. Preencha o endereço à mão.');
      } finally {
        if (!controle.signal.aborted) setBuscandoCep(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controle.abort();
    };
  }, [cepDigitos]);

  function iniciarEdicaoContrato(contrato: ContratoCRM) {
    if (!aguardandoAssinatura(contrato.status)) {
      onNotificar('Somente contratos aguardando assinatura podem ser editados.', true);
      return;
    }
    const agenda = agendamentos.find((item) => item.contrato_id === contrato.id);
    const sinal = financeiro.find((item) => item.contrato_id === contrato.id && item.eh_sinal);
    const parcelas = financeiro.filter((item) =>
      item.contrato_id === contrato.id && !item.eh_sinal && item.categoria === 'Parcela'
    );
    const fonte = contrato.texto_contrato_gerado || contrato.conteudo_final || '';
    setEditandoContrato(contrato);
    setPreencherNoLink(false);
    setTextoManualAtivo(true);
    setTextoManual(fonte);
    setAbaModal('configurar');
    setForm({
      ...formVazio,
      clienteNome: contrato.clientes?.nome || '',
      clienteWhatsapp: contrato.clientes?.whatsapp || '',
      clienteEmail: contrato.clientes?.email || '',
      ...(() => {
        const documentos = separarDocumentos(contrato.clientes?.cpf);
        return { clienteTipoDocumento: documentos.tipo, clienteCpf: documentos.cpf, clienteCnpj: documentos.cnpj };
      })(),
      clienteRg: contrato.clientes?.rg || '',
      clienteExtra: extraDeCliente(contrato.clientes as Parameters<typeof extraDeCliente>[0]),
      clienteEndereco: contrato.clientes?.endereco || '',
      tituloProjeto: contrato.titulo_projeto,
      tipoTrabalho: contrato.tipo_trabalho,
      dataEvento: chaveDataLocal(contrato.data_evento || agenda?.data_inicio),
      horaInicio: formatarHoraLocal(agenda?.data_inicio) || '14:00',
      horaFim: formatarHoraLocal(agenda?.data_fim) || '22:00',
      localizacao: contrato.local_evento || agenda?.localizacao || '',
      valorTotal: String(contrato.valor_total || ''),
      valorSinal: String(contrato.valor_sinal ?? sinal?.valor ?? 0),
      dataVencimentoSinal: chaveDataLocal(contrato.vencimento_sinal || sinal?.data_vencimento || hoje),
      qtdParcelas: String(contrato.quantidade_parcelas || parcelas.length || 1),
      templateId: contrato.template_id || formVazio.templateId,
      numeroContrato: contrato.numero_contrato || '',
      formaPagamento: contrato.forma_pagamento || 'Sinal e parcelas',
      incluirTermoImagem: contrato.incluir_termo_imagem ?? true,
      textoTermoImagem: contrato.texto_termo_imagem || configuracoesProdutora.termo_imagem_padrao,
    });
    onNovoContrato();
  }

  function linkFechamento(token: string) {
    return linkAssinaturaContrato(token);
  }

  function dataValida(valor: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
    const ano = Number(valor.slice(0, 4));
    if (ano < 2000 || ano > 2100) return false;
    const data = new Date(`${valor}T12:00:00`);
    return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
  }

  function validarFormularioContrato(): string | null {
    if (!editandoContrato && !form.clienteNome.trim()) return 'Preencha o nome do cliente.';
    if (!editandoContrato && !form.tituloProjeto.trim()) return 'Preencha o título do projeto.';
    if (!editandoContrato && !preencherNoLink && acaoEnvioRef.current === 'enviar') {
      const erroDocumento = erroDocumentos(form.clienteTipoDocumento, form.clienteCpf, form.clienteCnpj, true);
      if (erroDocumento) return erroDocumento;
      if (somenteDigitos(form.clienteCep).length !== 8) return 'Preencha o CEP do cliente para enviar o contrato.';
      if (!form.clienteNumero.trim()) return 'Preencha o número do endereço do cliente para enviar o contrato.';
    }
    if (!form.dataEvento) return 'Preencha a data do evento.';
    if (!dataValida(form.dataEvento)) return 'A data do evento é inválida. Confira o dia, o mês e o ano (entre 2000 e 2100).';
    if (!form.horaInicio || !form.horaFim) return 'Preencha o horário de início e de fim.';
    if (form.horaFim === form.horaInicio) return 'O horário de fim não pode ser igual ao de início.';
    if (!(Number(form.valorTotal) > 0)) return 'Informe o valor total do contrato (maior que zero).';
    if (Number(form.valorSinal) < 0) return 'O valor do sinal não pode ser negativo.';
    if (valorSinal > valorTotal) return 'O sinal não pode ser maior que o valor total do contrato.';
    if (valorSinal > 0 && form.dataVencimentoSinal && !dataValida(form.dataVencimentoSinal)) {
      return 'A data de vencimento do sinal é inválida.';
    }
    const parcelas = Number(form.qtdParcelas);
    if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 48) return 'A quantidade de parcelas deve ser um número inteiro entre 1 e 48.';
    return null;
  }

  function erroDaEtapa(n: number): string | null {
    if (n === 1) {
      if (!editandoContrato && !form.clienteNome.trim()) return 'Preencha o nome do cliente.';
      if (!editandoContrato && somenteDigitos(form.clienteWhatsapp).length < 10) return 'Preencha o WhatsApp do cliente com DDD.';
      return null;
    }
    if (n === 2) {
      if (!editandoContrato && !form.tituloProjeto.trim()) return 'Preencha o título do projeto.';
      if (!form.dataEvento) return 'Preencha a data do evento.';
      if (!dataValida(form.dataEvento)) return 'A data do evento é inválida.';
      if (!form.horaInicio || !form.horaFim) return 'Preencha o horário de início e de fim.';
      if (form.horaFim === form.horaInicio) return 'O horário de fim não pode ser igual ao de início.';
      return null;
    }
    if (n === 3) {
      if (!(Number(form.valorTotal) > 0)) return 'Informe o valor total do contrato (maior que zero).';
      if (valorSinal > valorTotal) return 'O sinal não pode ser maior que o valor total.';
      return null;
    }
    return null;
  }
  function irParaEtapa(destino: number) {
    if (destino > etapa) {
      for (let n = etapa; n < destino; n += 1) {
        const erro = erroDaEtapa(n);
        if (erro) { setEtapa(n); onNotificar(erro, true); return; }
      }
    }
    setEtapa(destino);
  }

  async function enviarContrato(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const erroValidacao = validarFormularioContrato();
    console.info('[diagnostico-contrato] envio do formulário', { erroValidacao, editando: Boolean(editandoContrato) });
    if (erroValidacao) {
      setAbaModal('configurar');
      setTentouEnviar(true);
      setTimeout(() => {
        const alvo = document.querySelector<HTMLElement>('form[aria-labelledby="novo-contrato-titulo"] :is(input,select,textarea)[required]:invalid');
        alvo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
      onNotificar(erroValidacao, true);
      return;
    }
    const dadosContrato: NovoContratoInput = {
      clienteNome: form.clienteNome.trim(),
      clienteWhatsapp: form.clienteWhatsapp.trim(),
      clienteEmail: form.clienteEmail.trim(),
      clienteCpf: preencherNoLink ? '' : documentosCliente,
      clienteRg: preencherNoLink || form.clienteTipoDocumento === 'cnpj' ? '' : form.clienteRg.trim(),
      clienteEndereco: preencherNoLink ? '' : enderecoCliente,
      clienteOrigem: form.clienteOrigem,
      tituloProjeto: form.tituloProjeto.trim(),
      tipoTrabalho: form.tipoTrabalho,
      dataEvento: form.dataEvento,
      horaInicio: form.horaInicio,
      horaFim: form.horaFim,
      localizacao: form.localizacao.trim(),
      valorTotal,
      valorSinal,
      clienteExtra: extraParaRegistro(form.clienteTipoDocumento, form.clienteExtra),
      pagamentoInicial: form.pagamentoInicial === 'sinal' && valorSinal <= 0 ? 'nenhum' : form.pagamentoInicial,
      dataPrimeiraParcela: dataValida(form.dataPrimeiraParcela) ? form.dataPrimeiraParcela : undefined,
      dataVencimentoSinal: form.dataVencimentoSinal || hoje,
      qtdParcelas: quantidadeParcelas,
      conteudoFinal: textoPreview,
      numeroContrato: form.numeroContrato || novoNumeroContrato(contratos.length),
      templateId: form.templateId,
      textoContratoGerado: textoFonte,
      incluirTermoImagem: form.incluirTermoImagem,
      textoTermoImagem: form.incluirTermoImagem ? form.textoTermoImagem || configuracoesProdutora.termo_imagem_padrao : '',
      formaPagamento: form.formaPagamento,
      orcamentoId: editandoContrato ? null : rascunhoAplicado?.orcamentoId || null,
    };
    if (editandoContrato) {
      const atualizacao: AtualizacaoContratoPendenteInput = {
        tituloProjeto: dadosContrato.tituloProjeto,
        tipoTrabalho: dadosContrato.tipoTrabalho,
        dataEvento: dadosContrato.dataEvento,
        horaInicio: dadosContrato.horaInicio,
        horaFim: dadosContrato.horaFim,
        localizacao: dadosContrato.localizacao,
        valorTotal: dadosContrato.valorTotal,
        valorSinal: dadosContrato.valorSinal,
        dataVencimentoSinal: dadosContrato.dataVencimentoSinal,
        qtdParcelas: dadosContrato.qtdParcelas,
        conteudoFinal: dadosContrato.conteudoFinal,
        textoContratoGerado: dadosContrato.textoContratoGerado || textoFonte,
        formaPagamento: dadosContrato.formaPagamento,
      };
      setSalvandoEdicao(true);
      try {
        if (editandoContrato.cliente_id) {
          await atualizarClienteDoContrato(editandoContrato.cliente_id, {
            nome: form.clienteNome,
            whatsapp: form.clienteWhatsapp,
            email: form.clienteEmail,
            cpf: juntarDocumentos(form.clienteTipoDocumento, form.clienteCpf, form.clienteCnpj),
            rg: form.clienteRg,
            endereco: form.clienteEndereco,
            extra: extraParaRegistro(form.clienteTipoDocumento, form.clienteExtra),
          });
        }
        await atualizarContratoPendente(editandoContrato.id, atualizacao);
        fecharNovo();
        onNotificar('Contrato pendente atualizado.');
        try {
          await onDadosAtualizados?.();
        } catch (error) {
          onNotificar(error instanceof Error ? `Contrato salvo, mas a lista não foi atualizada: ${error.message}` : 'Contrato salvo, mas a lista não foi atualizada.', true);
        }
      } catch (error) {
        onNotificar(error instanceof Error ? error.message : 'Não foi possível atualizar o contrato.', true);
      } finally {
        setSalvandoEdicao(false);
      }
      return;
    }
    const enviarAgora = acaoEnvioRef.current === 'enviar';
    acaoEnvioRef.current = 'registrar';
    const sucesso = await onCriarContrato(dadosContrato);
    if (sucesso) {
      fecharNovo();
      if (enviarAgora && typeof sucesso === 'object') {
        setEnvioPronto({
          id: sucesso.id,
          nome: dadosContrato.clienteNome,
          token: sucesso.token,
          whatsapp: dadosContrato.clienteWhatsapp,
          numero: dadosContrato.numeroContrato || '',
        });
      }
    }
  }

  async function copiarLink(token: string, id: string) {
    if (!token) {
      onNotificar('Este contrato ainda não tem link de fechamento.', true);
      return;
    }
    try {
      await navigator.clipboard.writeText(linkFechamento(token));
      if (aguardandoAssinatura(contratos.find((item) => item.id === id)?.status || '')) void marcarLinkContratoEnviado(id);
      setCopiado(id);
      onNotificar('Link de cadastro + assinatura copiado!');
      window.setTimeout(() => setCopiado(''), 2200);
    } catch (error) {
      onNotificar(error instanceof Error ? `Não foi possível copiar o link: ${error.message}` : 'Não foi possível copiar o link.', true);
    }
  }

  function linkWhatsApp(contrato: ContratoCRM) {
    // Contrato cancelado não tem mais o que assinar: não oferece o envio.
    if (contrato.status === 'cancelado') return '';
    return linkWhatsAppContrato(contrato.clientes?.whatsapp, contrato.clientes?.nome, contrato.token_assinatura, contrato.numero_contrato);
  }

  async function salvarDadosProdutora(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSalvandoConfig(true);
    try {
      await atualizarConfiguracoesProdutora(configDraft);
      onNotificar('Dados da produtora salvos!');
      await onDadosAtualizados?.();
    } catch (error) {
      onNotificar(error instanceof Error ? error.message : 'Não foi possível salvar os dados da produtora.', true);
    } finally {
      setSalvandoConfig(false);
    }
  }

  async function salvarTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!templateEdicao) return;
    try {
      const salvo = await salvarTemplateContrato(templateEdicao);
      onAtualizarTemplates([
        ...templatesContrato.filter((item) => item.id !== salvo.id),
        salvo,
      ]);
      setTemplateEdicao(salvo);
      onNotificar('Template salvo!');
    } catch (error) {
      onNotificar(error instanceof Error ? error.message : 'Não foi possível salvar o template.', true);
    }
  }

  async function duplicarTemplate(template: ContratoTemplate) {
    try {
      const duplicado = await salvarTemplateContrato({
        nome: `${template.nome} (cópia)`,
        texto: template.texto,
      });
      onAtualizarTemplates([...templatesContrato, duplicado]);
      setTemplateEdicao(duplicado);
      onNotificar(`Template "${duplicado.nome}" duplicado. Você pode renomeá-lo agora.`);
    } catch (error) {
      onNotificar(error instanceof Error ? error.message : 'Não foi possível duplicar o template.', true);
    }
  }

  async function removerTemplate(template: ContratoTemplate) {
    if (template.id.startsWith('padrao-')) return;
    try {
      await excluirTemplateContrato(template.id);
      onAtualizarTemplates(templatesContrato.filter((item) => item.id !== template.id));
      setTemplateEdicao(null);
      onNotificar('Template excluído.');
    } catch (error) {
      onNotificar(error instanceof Error ? error.message : 'Não foi possível excluir o template.', true);
    }
  }

  async function salvarTermoContrato() {
    if (!termoContrato) return;
    setSalvandoConfig(true);
    try {
      await atualizarTermoImagemContrato(termoContrato.id, termoRapido, salvarTermoPadrao);
      onNotificar(salvarTermoPadrao ? 'Termo atualizado e salvo como padrão.' : 'Termo de imagem atualizado.');
      setTermoContrato(null);
      await onDadosAtualizados?.();
    } catch (error) {
      onNotificar(error instanceof Error ? error.message : 'Não foi possível atualizar o termo.', true);
    } finally {
      setSalvandoConfig(false);
    }
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    const sucesso = await onExcluirContrato(excluindo);
    if (sucesso) {
      setExcluindo(null);
      setDetalhe(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="obs-hero overflow-hidden rounded-3xl p-4 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.02em] text-sucesso"><FileSignature className="h-4 w-4" /> Seus trabalhos vendidos</p>
            <h1 className="text-2xl font-bold text-texto sm:text-3xl">Contratos Fechados</h1>
            <p className="mt-2 text-sm text-texto">Todos os seus trabalhos vendidos e confirmados</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => { setConfigDraft(configuracoesProdutora); setTemplateModal(true); }} className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-linha-forte bg-superficie px-2 text-sm font-semibold text-texto hover:bg-linha sm:px-4">
              <Settings2 className="h-4 w-4" /> Meus Templates
            </button>
            <button type="button" onClick={() => { setEditandoContrato(null); setTextoManualAtivo(false); setTextoManual(''); setForm({ ...formVazio, numeroContrato: novoNumeroContrato(contratos.length), dataVencimentoSinal: hoje, textoTermoImagem: configuracoesProdutora.termo_imagem_padrao }); setAbaModal('configurar'); onNovoContrato(); }} className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primaria px-2 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 sm:px-4">
              <Plus className="h-4 w-4" /> Novo Contrato
            </button>
          </div>
        </div>
        <StaggerGrid className="mt-5 grid grid-cols-2 gap-2 sm:mt-6 sm:gap-3 xl:grid-cols-4">
          <Kpi label="Total de contratos" valor={contagens.todos} cor="var(--texto-suave)" icon={FileSignature} />
          <Kpi label="Aguardando cliente" valor={contagens.aguardando_assinatura} cor="var(--texto-destaque)" icon={Clock3} progresso={contagens.todos ? contagens.aguardando_assinatura / contagens.todos * 100 : 0} />
          <Kpi label="Assinados" valor={contagens.assinado} cor="var(--sucesso)" icon={CheckCircle2} progresso={contagens.todos ? contagens.assinado / contagens.todos * 100 : 0} />
          <Kpi label="Volume contratado" valor={volume} moeda cor="var(--primaria)" icon={Wallet} />
        </StaggerGrid>
      </section>

      <section className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-linha bg-superficie px-3">
          <Search className="h-4 w-4 shrink-0 text-texto-suave" />
          <input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar por cliente, serviço ou local..." className="w-full bg-transparent text-base text-texto outline-none placeholder:text-texto-suave sm:text-sm" />
        </label>
        <div className="scrollbar-subtle flex gap-2 overflow-x-auto">
          {([['todos', 'Todos'], ['aguardando_assinatura', 'Aguardando cliente'], ['assinado', 'Assinados'], ['cancelado', 'Cancelados']] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFiltro(id)} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${filtro === id ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha bg-superficie text-texto-suave hover:text-texto'}`}>
              {label}<span className={`rounded-full px-2 py-0.5 text-xs ${filtro === id ? "bg-superficie text-texto" : "bg-fundo text-texto-suave"}`}>{contagens[id]}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 items-end gap-3 rounded-xl border border-linha bg-superficie p-3 [&_:is(select,input)]:w-full [&_:is(select,input)]:min-w-0 [&_label]:min-w-0 sm:flex sm:flex-wrap sm:[&_:is(select,input)]:w-auto">
        <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Data usada
          <select value={baseData} onChange={(e) => setBaseData(e.target.value as 'criacao' | 'evento')} className="min-h-11 rounded-xl border border-linha bg-fundo px-3 text-sm font-normal normal-case tracking-normal text-texto">
            <option value="criacao">Criação do contrato</option>
            <option value="evento">Data do evento</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Período
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value as PeriodoFiltro)} className="min-h-11 rounded-xl border border-linha bg-fundo px-3 text-sm font-normal normal-case tracking-normal text-texto">
            <option value="todos">Todo o período</option>
            <option value="mes">Este mês</option>
            <option value="mes_passado">Mês passado</option>
            <option value="ano">Este ano</option>
            <option value="personalizado">Personalizado</option>
          </select>
        </label>
        {periodo === 'personalizado' && (
          <>
            <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">De
              <input type="date" value={periodoDe} onChange={(e) => setPeriodoDe(e.target.value)} className="min-h-11 rounded-xl border border-linha bg-fundo px-3 text-sm font-normal normal-case tracking-normal text-texto" />
            </label>
            <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Até
              <input type="date" value={periodoAte} onChange={(e) => setPeriodoAte(e.target.value)} className="min-h-11 rounded-xl border border-linha bg-fundo px-3 text-sm font-normal normal-case tracking-normal text-texto" />
            </label>
          </>
        )}
        <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Tipo de serviço
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="min-h-11 rounded-xl border border-linha bg-fundo px-3 text-sm font-normal normal-case tracking-normal text-texto">
            <option value="todos">Todos os tipos</option>
            {tiposExistentes.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
          </select>
        </label>
        {criadoresExistentes.length > 0 && (
          <label className="grid gap-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Criado por
            <select value={filtroCriador} onChange={(e) => setFiltroCriador(e.target.value)} className="min-h-11 rounded-xl border border-linha bg-fundo px-3 text-sm font-normal normal-case tracking-normal text-texto">
              <option value="todos">Todos</option>
              {criadoresExistentes.map((nome) => <option key={nome} value={nome}>{nome}</option>)}
            </select>
          </label>
        )}
        {(periodo !== 'todos' || filtroTipo !== 'todos' || filtro !== 'todos' || filtroCriador !== 'todos') && (
          <button type="button" onClick={() => { setPeriodo('todos'); setPeriodoDe(''); setPeriodoAte(''); setFiltroTipo('todos'); setFiltroCriador('todos'); setFiltro('todos'); }} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Limpar filtros</button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <p className="text-xs text-texto-suave">{contratosFiltrados.length} de {contratos.length} contratos</p>
          <div role="group" aria-label="Forma de ver" className="hidden rounded-xl border border-linha bg-fundo p-1 md:flex">
            {(['cartoes', 'tabela'] as const).map((v) => (
              <button key={v} type="button" onClick={() => mudarVisao(v)} aria-pressed={visao === v} className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${visao === v ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>{v === 'cartoes' ? 'Cartões' : 'Tabela'}</button>
            ))}
          </div>
          {visao === 'tabela' && (
            <div className="relative hidden md:block" ref={refMenuColunas}>
              <button type="button" onClick={() => setMenuColunas((v) => !v)} aria-expanded={menuColunas} className="min-h-11 rounded-xl border border-linha px-3 text-sm font-semibold text-texto hover:bg-superficie-suave">Colunas{colunasOcultas.length > 0 && <span className="ml-2 rounded-full bg-fundo px-2 py-0.5 text-xs">{colunasOcultas.length} ocultas</span>}</button>
              {menuColunas && (
                <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-linha-forte bg-superficie p-3 shadow-cartao">
                  <p className="mb-2 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Mostrar colunas</p>
                  {COLUNAS_CONTRATOS.map((col) => (
                    <label key={col.id} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-texto">
                      <input type="checkbox" checked={!colunasOcultas.includes(col.id)} onChange={() => alternarColuna(col.id)} className="h-4 w-4 accent-primaria" /> {col.rotulo}
                    </label>
                  ))}
                  <button type="button" onClick={() => { setColunasOcultas([]); try { window.localStorage.removeItem('crm-contratos-colunas-ocultas'); } catch { /* ok */ } }} className="mt-2 text-xs font-semibold text-sucesso hover:underline">Restaurar</button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {visao === 'tabela' && (
        <div className="hidden md:block"><TabelaContratos
          contratos={contratosFiltrados}
          financeiro={financeiro}
          ocultas={colunasOcultas}
          salvando={salvando}
          moeda={moeda}
          onEditar={iniciarEdicaoContrato}
          onDetalhes={setDetalhe}
          onDespesa={abrirDespesaContrato}
          onExcluir={setExcluindo}
          linkWhatsApp={linkWhatsApp}
        /></div>
      )}

      <section className={`space-y-3 ${visao === 'tabela' ? 'md:hidden' : ''}`}>
        <AnimatePresence initial={false}>
        {contratosFiltrados.length ? contratosFiltrados.map((contrato, indice) => {
          const agendamento = agendamentos.find((item) => item.contrato_id === contrato.id);
          const sinal = financeiro.find((item) => item.contrato_id === contrato.id && item.eh_sinal);
          const whatsapp = linkWhatsApp(contrato);
          const assinado = contrato.status === 'assinado';
          const editavel = aguardandoAssinatura(contrato.status);
          return (
            <motion.article
              key={contrato.id}
              layout="position"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1], delay: Math.min(indice, 8) * 0.04 } }}
              exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.16 } }}
              className="obs-card group relative overflow-hidden rounded-2xl border p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-linha-forte sm:p-5">
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-[3px] ${assinado ? 'bg-primaria' : contrato.status === 'cancelado' ? 'bg-alerta' : 'bg-destaque'}`} />
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="max-w-full text-base font-semibold leading-snug text-texto sm:truncate">{contrato.clientes?.nome || 'Cliente sem nome'}</h2>
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${assinado ? 'border border-sucesso/50 bg-superficie text-sucesso' : 'border-aviso/20 bg-superficie text-aviso'}`}>{nomeStatus(contrato.status)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-texto sm:line-clamp-1">{contrato.titulo_projeto}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-texto-suave">
                    <span className={`rounded-full border px-2.5 py-1 font-medium ${tipoCor(contrato.tipo_trabalho)}`}>{contrato.tipo_trabalho}</span>
                    {agendamento && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-texto-suave" />{formatarDataLocal(agendamento.data_inicio)}{formatarHoraLocal(agendamento.data_inicio) && ` · ${formatarHoraLocal(agendamento.data_inicio)}`}{agendamento.data_fim && `–${formatarHoraLocal(agendamento.data_fim)}`}</span>}
                    {agendamento?.localizacao && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-texto-suave" />{agendamento.localizacao}</span>}
                    {contrato.numero_contrato && <span className="text-texto-suave">{contrato.numero_contrato}</span>}
                  </div>
                </div>
                {(() => {
                  const res = resultadoDoTrabalho(contrato.id, financeiro);
                  return (
                    <div className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-linha pt-3 sm:flex sm:flex-wrap sm:items-center sm:gap-y-2 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
                      <div><p className="text-xs uppercase tracking-[0.02em] text-texto-suave">Valor total</p><p className="mt-1 text-sm font-bold text-texto">{formatarMoeda(contrato.valor_total, moeda)}</p></div>
                      <div><p className="text-xs uppercase tracking-[0.02em] text-texto-destaque/80">Sinal</p><p className="mt-1 text-sm font-semibold tabular-nums text-texto-destaque">{formatarMoeda(sinal?.valor || contrato.valor_sinal || 0, moeda)}</p></div>
                      <div><p className="text-xs uppercase tracking-[0.02em] text-alerta/80">Despesas</p><p className="mt-1 text-sm font-semibold tabular-nums text-alerta">{formatarMoeda(res.despesas, moeda)}</p></div>
                      <div><p className="text-xs uppercase tracking-[0.02em] text-sucesso/80">Lucro real</p><p className={`mt-1 text-sm font-bold tabular-nums ${res.lucro >= 0 ? "text-sucesso" : "text-alerta"}`}>{formatarMoeda(res.lucro, moeda)}</p></div>
                    </div>
                  );
                })()}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-linha pt-3 *:justify-center [&>:last-child:nth-child(odd)]:col-span-2 sm:flex sm:flex-wrap">
                <button type="button" onClick={() => void copiarLink(contrato.token_assinatura, contrato.id)} disabled={!contrato.token_assinatura} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave disabled:opacity-50">
                  {copiado === contrato.id ? <Check className="h-3.5 w-3.5 text-sucesso" /> : <Clipboard className="h-3.5 w-3.5" />}{copiado === contrato.id ? 'Link copiado!' : <span>Copiar link<span className="hidden sm:inline"> de fechamento</span></span>}
                </button>
                <a href={whatsapp || undefined} target="_blank" rel="noreferrer" aria-disabled={!whatsapp} onClick={(event) => { if (!whatsapp) { event.preventDefault(); return; } if (aguardandoAssinatura(contrato.status)) void marcarLinkContratoEnviado(contrato.id); }} className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-xs font-semibold ${whatsapp ? 'border-sucesso/60 text-sucesso hover:bg-superficie-suave' : 'cursor-not-allowed border-linha text-texto-suave'}`}><MessageCircle className="h-3.5 w-3.5" /><span><span className="hidden sm:inline">Enviar no </span>WhatsApp</span></a>
                {/* Depois de assinado, o termo de imagem aceito pelo cliente não pode mais ser trocado. */}
                {!assinado && <button type="button" onClick={() => { setTermoRapido(contrato.texto_termo_imagem || configuracoesProdutora.termo_imagem_padrao); setSalvarTermoPadrao(false); setTermoContrato(contrato); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave"><PenLine className="h-3.5 w-3.5" />Termo de Imagem</button>}
                <button type="button" onClick={() => setImprimirContrato(contrato)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave"><FileText className="h-3.5 w-3.5" /><span className="sm:hidden">Ver PDF</span><span className="hidden sm:inline">Visualizar / Imprimir PDF</span></button>
                {editavel && <button type="button" disabled={salvando} onClick={() => iniciarEdicaoContrato(contrato)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha bg-superficie px-3 text-xs font-semibold text-texto hover:border-linha-forte hover:bg-superficie-suave disabled:opacity-50"><Pencil className="h-3.5 w-3.5" />Editar</button>}
                <button type="button" onClick={() => abrirDespesaContrato(contrato)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-alerta/30 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave"><Plus className="h-3.5 w-3.5" />Despesa</button>
                <button type="button" onClick={() => setDetalhe(contrato)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Detalhes</button>
                <button type="button" disabled={salvando} onClick={() => setExcluindo(contrato)} aria-label={`Excluir contrato ${contrato.titulo_projeto}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-alerta/20 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Excluir</button>
              </div>
            </motion.article>
          );
        }) : (
          <div className="rounded-2xl border border-dashed border-linha bg-superficie p-8 text-center">
            <FileSignature className="mx-auto mb-3 h-7 w-7 text-texto-suave" />
            <p className="font-medium text-texto">{contratos.length ? 'Nenhum contrato corresponde à busca.' : 'Nenhum contrato cadastrado ainda.'}</p>
            <p className="mt-1 text-sm text-texto-suave">Crie um contrato para gerar a pré-reserva e os lançamentos financeiros.</p>
            {!contratos.length && <button type="button" onClick={() => { setEditandoContrato(null); setTextoManualAtivo(false); setTextoManual(''); setForm({ ...formVazio, numeroContrato: novoNumeroContrato(contratos.length), dataVencimentoSinal: hoje, textoTermoImagem: configuracoesProdutora.termo_imagem_padrao }); onNovoContrato(); }} className="mt-4 rounded-xl bg-primaria px-4 py-2.5 text-sm font-semibold text-texto-sobre-primaria">Criar primeiro contrato</button>}
          </div>
        )}
        </AnimatePresence>
      </section>

      {modalAberto && (
        <JanelaNoTopo><div className="fixed inset-0 z-50 flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-3" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharNovo(); }}>
          <form role="dialog" aria-modal="true" aria-labelledby="novo-contrato-titulo" noValidate onSubmit={(event) => void enviarContrato(event)} className={`${tentouEnviar ? '[&_:is(input,select,textarea)[required]:invalid]:border-alerta [&_:is(input,select,textarea)[required]:invalid]:ring-2 [&_:is(input,select,textarea)[required]:invalid]:ring-alerta/25' : ''} relative flex h-[90dvh] max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-3xl sm:rounded-3xl`}>
            <header className="flex shrink-0 items-center justify-between border-b border-linha px-4 py-3 sm:px-6">
              <div><p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">{editandoContrato ? 'Editando contrato pendente' : `Contrato integrado · ${form.numeroContrato || novoNumeroContrato(contratos.length)}`}</p><h2 id="novo-contrato-titulo" className="mt-1 text-lg font-bold text-texto">{editandoContrato ? editandoContrato.titulo_projeto : 'Novo Contrato'}</h2></div>
              <button type="button" onClick={fecharNovo} aria-label="Fechar" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-suave hover:text-texto"><X className="h-5 w-5" /></button>
            </header>
            <div className="flex min-h-0 flex-1 overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6">
                {rascunhoAplicado && !editandoContrato && (
                  <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl border border-[var(--obs-gold-border)] bg-[var(--obs-gold-bg)] p-4">
                    <KanbanSquare className="mt-0.5 h-5 w-5 shrink-0 text-texto-destaque" />
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-texto">Dados trazidos do orçamento de {rascunhoAplicado.clienteNome || 'cliente'}</p>
                      <p className="mt-0.5 text-xs text-texto">Nome, WhatsApp, tipo, valor, data e local já vieram preenchidos. Confira e complete o que faltar. Ao salvar, o orçamento vai para Contrato fechado.</p>
                      {rascunhoAplicado.observacoes && <p className="mt-2 rounded-lg bg-superficie-suave px-2.5 py-1.5 text-xs text-texto">Anotação do orçamento: {rascunhoAplicado.observacoes}</p>}
                    </div>
                  </div>
                )}
                <ol className="mb-4 grid grid-cols-4 gap-1.5" aria-label="Etapas do contrato">
                  {['Cliente','Trabalho','Valores','Assinatura'].map((nome, i) => (
                    <li key={nome}><button type="button" onClick={() => irParaEtapa(i + 1)} aria-current={etapa === i + 1 ? 'step' : undefined} className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border px-1 text-xs font-bold transition sm:text-xs ${etapa === i + 1 ? 'border border-sucesso/50 bg-superficie text-sucesso' : etapa > i + 1 ? 'border-sucesso/30 text-sucesso' : 'border-linha text-texto-suave hover:text-texto'}`}><span className={`hidden h-5 w-5 items-center justify-center rounded-full text-xs sm:flex ${etapa >= i + 1 ? 'bg-primaria text-texto-sobre-primaria' : 'bg-superficie-suave'}`}>{etapa > i + 1 ? '✓' : i + 1}</span>{nome}</button></li>
                  ))}
                </ol>
                <div className="space-y-4">
                  
                  <div className={etapa === 1 ? 'space-y-4' : 'hidden'}>
                  {!editandoContrato && (
                    <div className="rounded-2xl border border-linha bg-superficie p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-sucesso">Cliente já cadastrado?</p>
                        <button type="button" onClick={() => setSeletorCliente((v) => !v)} aria-expanded={seletorCliente} className="min-h-9 rounded-lg border border-sucesso/40 px-3 text-xs font-bold text-sucesso hover:bg-superficie-suave">{seletorCliente ? 'Fechar lista' : `Selecionar cliente existente${clientes.length ? ` (${clientes.length})` : ''}`}</button>
                      </div>
                      {seletorCliente && (
                        <div className="mt-3">
                          <input autoFocus value={buscaCliente} onChange={(e) => setBuscaCliente(e.target.value)} placeholder="Buscar por nome, WhatsApp ou documento" className={classesInput} />
                          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                            {clientes.filter((c) => { const q = buscaCliente.trim().toLowerCase(); return !q || [c.nome, c.whatsapp, c.cpf, c.email].some((v) => (v || '').toLowerCase().includes(q)); }).slice(0, 50).map((c) => (
                              <li key={c.id}><button type="button" onClick={() => usarClienteDoAcervo(c)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm text-texto hover:bg-superficie-suave"><span className="min-w-0 truncate font-semibold">{c.nome}</span><span className="shrink-0 text-xs text-texto-suave">{c.whatsapp || c.cpf || ''}</span></button></li>
                            ))}
                            {clientes.length === 0 && <li className="px-3 py-2 text-xs text-texto-suave">Nenhum cliente cadastrado ainda. Ao salvar este contrato, o cliente fica guardado na aba Clientes.</li>}
                          </ul>
                        </div>
                      )}
                      {!seletorCliente && <p className="mt-1 text-xs text-texto-suave">Ao salvar o contrato, o cliente é guardado na aba Clientes. Na próxima vez é só selecionar.</p>}
                    </div>
                  )}<FormSection
                    number="1"
                    title="Dados do cliente"
                    description={preencherNoLink ? 'Agora só nome e WhatsApp. O cliente completa CPF ou CNPJ e endereço pelo link.' : 'CPF, CNPJ ou os dois. Digite o CEP que o endereço se preenche sozinho.'}
                  >
                    <div className="grid gap-3 sm:grid-cols-6">
                      {!preencherNoLink && (
                        <div className="sm:col-span-6">
                          <span className="text-xs font-medium text-texto-suave">O contrato será em nome de</span>
                          <div role="radiogroup" aria-label="O contrato será em nome de" className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-linha bg-superficie-suave p-1">
                            {OPCOES_TIPO_DOCUMENTO.map((opcao) => {
                              const ativo = form.clienteTipoDocumento === opcao.id;
                              return (
                                <button
                                  key={opcao.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={ativo}
                                  
                                  onClick={() => atualizarCampo('clienteTipoDocumento', opcao.id)}
                                  className={`min-h-11 rounded-lg px-2 text-center text-xs transition disabled:opacity-60 sm:text-sm ${ativo ? 'bg-primaria font-bold text-texto-sobre-primaria' : 'text-texto hover:bg-superficie-suave'}`}
                                >
                                  {opcao.rotulo} <span className={`hidden sm:inline ${ativo ? 'text-texto/70' : 'text-texto-suave'}`}>· {opcao.dica}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <FormField label={!preencherNoLink && form.clienteTipoDocumento === 'cnpj' ? 'Nome da empresa (razão social) *' : preencherNoLink ? 'Nome ou apelido *' : 'Nome completo *'} className="sm:col-span-6">
                        <input required  value={form.clienteNome} onChange={(event) => atualizarCampo('clienteNome', event.target.value)} placeholder={!preencherNoLink && form.clienteTipoDocumento === 'cnpj' ? 'Nome da empresa' : 'Nome do cliente'} className={`${classesInput} disabled:opacity-60`} />
                      </FormField>
                      <FormField label="WhatsApp *" className="sm:col-span-3">
                        <input type="tel" inputMode="tel"  value={form.clienteWhatsapp} onChange={(event) => atualizarCampo('clienteWhatsapp', mascararTelefone(event.target.value))} placeholder="(00) 00000-0000" className={`${classesInput} disabled:opacity-60`} />
                      </FormField>
                      <FormField label="Origem do cliente" className="sm:col-span-3">
                        <select value={form.clienteOrigem} onChange={(event) => atualizarCampo('clienteOrigem', event.target.value)} className={classesInput}>
                          {[...new Set([...origensDisponiveis, ...(form.clienteOrigem && !origensDisponiveis.includes(form.clienteOrigem) ? [form.clienteOrigem] : [])])].map((origem) => <option key={origem}>{origem}</option>)}
                        </select>
                      </FormField>
                      {clienteExistente && !clienteExistenteJaUsado && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-linha bg-superficie px-3 py-2 text-xs text-sucesso sm:col-span-6">
                          <UserCheck className="h-4 w-4 shrink-0 text-sucesso" />
                          <span className="min-w-0 flex-1">Esse WhatsApp já é de <strong>{clienteExistente.nome || 'um cliente'}</strong>. O CRM usa o mesmo cadastro, sem duplicar.</span>
                          <button type="button" onClick={usarDadosClienteExistente} className="min-h-9 rounded-lg bg-primaria px-3 font-bold text-texto-sobre-primaria hover:bg-primaria/90">Usar dados salvos</button>
                        </div>
                      )}
                      {!preencherNoLink && <>
                        <FormField label="E-mail" className="sm:col-span-3">
                          <input type="email"  value={form.clienteEmail} onChange={(event) => atualizarCampo('clienteEmail', event.target.value)} placeholder="cliente@email.com" className={`${classesInput} disabled:opacity-60`} />
                        </FormField>
                        {form.clienteTipoDocumento !== 'cnpj' && (
                          <FormField label="CPF *" className="sm:col-span-3">
                            <input inputMode="numeric"  value={form.clienteCpf} onChange={(event) => atualizarCampo('clienteCpf', mascararCpf(event.target.value))} placeholder="000.000.000-00" aria-invalid={Boolean(avisoCampoDocumento('cpf', form.clienteCpf))} className={`${classesInput} disabled:opacity-60`} />
                            {avisoCampoDocumento('cpf', form.clienteCpf) && <span className="block text-xs font-medium text-alerta">{avisoCampoDocumento('cpf', form.clienteCpf)}</span>}
                          </FormField>
                        )}
                        {form.clienteTipoDocumento !== 'cpf' && (
                          <FormField label={form.clienteTipoDocumento === 'ambos' ? 'CNPJ da empresa *' : 'CNPJ *'} className="sm:col-span-3">
                            <input inputMode="numeric"  value={form.clienteCnpj} onChange={(event) => atualizarCampo('clienteCnpj', mascararCnpj(event.target.value))} placeholder="00.000.000/0000-00" aria-invalid={Boolean(avisoCampoDocumento('cnpj', form.clienteCnpj))} className={`${classesInput} disabled:opacity-60`} />
                            {avisoCampoDocumento('cnpj', form.clienteCnpj) && <span className="block text-xs font-medium text-alerta">{avisoCampoDocumento('cnpj', form.clienteCnpj)}</span>}
                          </FormField>
                        )}
                        {form.clienteTipoDocumento !== 'cnpj' && (
                          <FormField label="RG" className="sm:col-span-3">
                            <input  value={form.clienteRg} onChange={(event) => atualizarCampo('clienteRg', event.target.value)} className={`${classesInput} disabled:opacity-60`} />
                          </FormField>
                        )}
                        {!preencherNoLink && (
                          <div className="sm:col-span-6">
                            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Dados completos para o contrato <span className="font-normal normal-case text-texto-suave">(opcional agora, o cliente também pode completar no link)</span></p>
                            <CamposExtraClienteForm
                              tipo={form.clienteTipoDocumento}
                              valores={form.clienteExtra}
                              onChange={(campo, valor) => atualizarCampo('clienteExtra', { ...form.clienteExtra, [campo]: valor })}
                              classeCampo={classesInput}
                              classeRotulo="text-xs font-medium text-texto-suave"
                              obrigatorios={[]}
                            />
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <FormField label="Testemunha (opcional)"><input value={form.testemunhaNome} onChange={(event) => atualizarCampo('testemunhaNome', event.target.value)} placeholder="Nome completo da testemunha" className={classesInput} /></FormField>
                              <FormField label="CPF da testemunha (opcional)"><input inputMode="numeric" value={form.testemunhaCpf} onChange={(event) => atualizarCampo('testemunhaCpf', mascararCpf(event.target.value))} placeholder="000.000.000-00" className={classesInput} /></FormField>
                            </div>
                            <p className="mt-2 text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório. Para só registrar a venda, bastam nome e WhatsApp. Para enviar o contrato, todos os campos com asterisco.</p>
                          </div>
                        )}
                        {editandoContrato ? (
                          <FormField label="Endereço" className="sm:col-span-6">
                            <input value={form.clienteEndereco} onChange={(event) => atualizarCampo('clienteEndereco', event.target.value)} className={classesInput} />
                          </FormField>
                        ) : <>
                          <FormField label="CEP *" className="sm:col-span-2">
                            <input inputMode="numeric" autoComplete="postal-code" value={form.clienteCep} onChange={(event) => atualizarCampo('clienteCep', mascararCep(event.target.value))} placeholder="00000-000" className={classesInput} />
                            {(buscandoCep || avisoCep) && <span className={`block text-xs ${avisoCep ? 'text-aviso' : 'text-texto-suave'}`}>{buscandoCep ? 'Buscando endereço...' : avisoCep}</span>}
                          </FormField>
                          <FormField label="Rua / Avenida" className="sm:col-span-4">
                            <input autoComplete="address-line1" value={form.clienteRua} onChange={(event) => atualizarCampo('clienteRua', event.target.value)} placeholder="Rua, avenida..." className={classesInput} />
                          </FormField>
                          <FormField label="Número *" className="sm:col-span-2">
                            <input value={form.clienteNumero} onChange={(event) => atualizarCampo('clienteNumero', event.target.value)} placeholder="Ex.: 123" className={classesInput} />
                          </FormField>
                          <FormField label="Complemento" className="sm:col-span-4">
                            <input value={form.clienteComplemento} onChange={(event) => atualizarCampo('clienteComplemento', event.target.value)} placeholder="Apto, bloco..." className={classesInput} />
                          </FormField>
                          <FormField label="Bairro" className="sm:col-span-2">
                            <input value={form.clienteBairro} onChange={(event) => atualizarCampo('clienteBairro', event.target.value)} className={classesInput} />
                          </FormField>
                          <FormField label="Cidade" className="sm:col-span-3">
                            <input autoComplete="address-level2" value={form.clienteCidade} onChange={(event) => atualizarCampo('clienteCidade', event.target.value)} className={classesInput} />
                          </FormField>
                          <FormField label="UF" className="sm:col-span-1">
                            <input autoComplete="address-level1" maxLength={2} value={form.clienteUf} onChange={(event) => atualizarCampo('clienteUf', event.target.value.toUpperCase())} placeholder="AL" className={classesInput} />
                          </FormField>
                        </>}
                      </>}
                    </div>
                  </FormSection></div>
                  <div className={etapa === 2 ? 'space-y-4' : 'hidden'}><FormSection number="2" title="Dados do trabalho" description="A data cria uma pré-reserva na Agenda.">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label="Título do projeto" className="sm:col-span-2"><input required  value={form.tituloProjeto} onChange={(event) => atualizarCampo('tituloProjeto', event.target.value)} placeholder="Ex.: Casamento Ana e João" className={`${classesInput} disabled:opacity-60`} /></FormField>
                      <FormField label="Tipo de trabalho"><select  value={form.tipoTrabalho} onChange={(event) => atualizarCampo('tipoTrabalho', event.target.value)} className={`${classesInput} disabled:opacity-60`}>{[...new Set([...tiposTrabalhoDisponiveis, ...(form.tipoTrabalho && !tiposTrabalhoDisponiveis.includes(form.tipoTrabalho) ? [form.tipoTrabalho] : [])])].map((tipo) => <option key={tipo}>{tipo}</option>)}</select></FormField>
                      <FormField label="Local"><input value={form.localizacao} onChange={(event) => atualizarCampo('localizacao', event.target.value)} placeholder="Local do evento" className={classesInput} /></FormField>
                      <FormField label="Data do evento"><input type="date" required min="2000-01-01" max="2100-12-31" value={form.dataEvento} onChange={(event) => atualizarCampo('dataEvento', event.target.value)} className={classesInput} /></FormField>
                      <div className="grid grid-cols-2 gap-3">
                        <FormField label="Início"><input type="time" required value={form.horaInicio} onChange={(event) => atualizarCampo('horaInicio', event.target.value)} className={classesInput} /></FormField>
                        <FormField label="Fim"><input type="time" required value={form.horaFim} onChange={(event) => atualizarCampo('horaFim', event.target.value)} className={classesInput} /></FormField>
                      </div>
                      {terminaNoDiaSeguinte(form.horaInicio, form.horaFim) && (
                        <p className="sm:col-span-2 flex items-start gap-2 rounded-xl border border-aviso/30 bg-superficie px-3 py-2 text-xs text-aviso">
                          <span aria-hidden>🌙</span>
                          <span>Termina no <strong>dia seguinte</strong>{form.dataEvento && dataValida(form.dataEvento) ? <> ({formatarDataLocal(dataDoFim(form.dataEvento, form.horaInicio, form.horaFim))})</> : null}, às {form.horaFim}. Duração: {descreverDuracao(form.horaInicio, form.horaFim)}. A Agenda e o Google vão mostrar assim.</span>
                        </p>
                      )}
                    </div>
                  </FormSection></div>
                  <div className={etapa === 3 ? 'space-y-4' : 'hidden'}><FormSection number="3" title="Valores e pagamentos" description="Mantém a integração com Agenda e Financeiro.">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label={`Valor total (${moeda === 'USD' ? 'US$' : moeda === 'EUR' ? '€' : 'R$'})`}><input type="number" min="0.01" step="0.01" required value={form.valorTotal} onChange={(event) => atualizarCampo('valorTotal', event.target.value)} className={classesInput} /></FormField>
                      <FormField label={`Valor do sinal (${moeda === 'USD' ? 'US$' : moeda === 'EUR' ? '€' : 'R$'})`}><input type="number" min="0" max={form.valorTotal} step="0.01" value={form.valorSinal} onChange={(event) => atualizarCampo('valorSinal', event.target.value)} className={classesInput} /></FormField>
                      {valorSinal > 0 && <FormField label="Vencimento do sinal"><input type="date" required value={form.dataVencimentoSinal || hoje} onChange={(event) => atualizarCampo('dataVencimentoSinal', event.target.value)} className={classesInput} /></FormField>}
                      {!editandoContrato && valorTotal - valorSinal > 0 && <FormField label="Quando você vai receber o restante?"><input type="date" value={form.dataPrimeiraParcela} onChange={(event) => atualizarCampo('dataPrimeiraParcela', event.target.value)} className={classesInput} /><span className="block text-xs text-texto-suave">Data da 1ª parcela. Em branco = na data do evento. Dá para mudar depois, em Editar ou Detalhes.</span></FormField>}
                      <FormField label="Parcelas restantes"><input type="number" min="1" step="1" value={form.qtdParcelas} onChange={(event) => atualizarCampo('qtdParcelas', event.target.value)} className={classesInput} /></FormField>
                      <FormField label="Forma de pagamento"><select value={form.formaPagamento} onChange={(event) => atualizarCampo('formaPagamento', event.target.value)} className={classesInput}>{[...new Set([...FORMAS_PAGAMENTO, ...(form.formaPagamento ? [form.formaPagamento] : [])])].map((forma) => <option key={forma} value={forma}>{forma}</option>)}</select></FormField>
                    </div>
                    {!editandoContrato && (
                      <FormField label="Cliente já pagou algo?" className="mt-3">
                        <select value={form.pagamentoInicial} onChange={(event) => atualizarCampo('pagamentoInicial', event.target.value as FormContrato['pagamentoInicial'])} className={classesInput}>
                          <option value="nenhum">Ainda não recebi nada</option>
                          {valorSinal > 0 && <option value="sinal">Já recebi o sinal</option>}
                          <option value="tudo">Já recebi o valor total</option>
                        </select>
                        <span className="block text-xs text-texto-suave">O que já foi pago entra na hora em Financeiro, Início e Precificação & Caixa.</span>
                      </FormField>
                    )}
                    {editandoContrato && (
                      <div className="mt-3 space-y-2">
                        <CronogramaRecebimentos contratoId={editandoContrato.id} financeiro={financeiro} moeda={moeda} salvando={salvando} onDarBaixa={onDarBaixa} onDadosAtualizados={onDadosAtualizados} onNotificar={onNotificar} />
                        <p className="text-xs text-texto-suave">Mudou o valor, o sinal ou as parcelas? Clique em &quot;Salvar alterações&quot; primeiro e depois acerte as datas aqui. Depois de marcar um recebimento, os valores ficam travados.</p>
                      </div>
                    )}
                    <div className="mt-3 rounded-xl border border-linha bg-superficie p-3 text-xs text-texto">1 pré-reserva na Agenda{valorSinal > 0 && ` + sinal de ${formatarMoeda(valorSinal, moeda)}`}{restante > 0 && ` + ${quantidadeParcelas} parcela(s) de ${formatarMoeda(valorParcela, moeda)}`}</div>
                  </FormSection></div>
                  <div className={etapa === 4 ? 'space-y-4' : 'hidden'}><div className="mb-4 rounded-2xl border border-linha bg-superficie p-4">
                  <p className="mb-3 text-sm font-semibold text-sucesso">Como prefere coletar os dados cadastrais?</p>
                  <label className="flex cursor-pointer items-start gap-3 text-sm text-texto">
                    <input type="checkbox" checked={preencherNoLink} onChange={(event) => setPreencherNoLink(event.target.checked)} className="mt-1 h-4 w-4 accent-primaria" />
                    <span><strong>{preencherNoLink ? 'Cliente preenche CPF/Endereço no link (Recomendado)' : 'Preencher tudo agora'}</strong><small className="mt-1 block text-xs text-texto-suave">{preencherNoLink ? 'Peça agora apenas nome ou apelido e WhatsApp.' : 'Informe também CPF, RG, e-mail e endereço do cliente.'}</small></span>
                  </label>
                </div>
                <FormField label="Template de Contrato">
                    <select value={form.templateId} onChange={(event) => atualizarCampo('templateId', event.target.value)} className={classesInput}>
                      {templatesContrato.map((template) => <option key={template.id} value={template.id}>{template.nome}</option>)}
                    </select>
                  </FormField>
                  <button type="button" onClick={() => setAbaModal('preview')} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-linha bg-fundo px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Ver ou editar o texto do contrato{textoManualAtivo && <span className="rounded-full bg-superficie px-2 py-0.5 text-xs font-semibold text-sucesso border-sucesso/50 border">editado</span>}</button><section className="rounded-2xl border border-linha bg-fundo p-4">
                    <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold text-texto"><input type="checkbox" checked={form.incluirTermoImagem} onChange={(event) => atualizarCampo('incluirTermoImagem', event.target.checked)} className="h-4 w-4 accent-primaria" />Incluir Termo de Direito de Imagem</label>
                    {form.incluirTermoImagem && <textarea rows={4} value={form.textoTermoImagem || configuracoesProdutora.termo_imagem_padrao} onChange={(event) => atualizarCampo('textoTermoImagem', event.target.value)} className={`${classesInput} mt-3 resize-y py-3`} />}
                  </section></div>
                </div>
              </div>
              {abaModal === 'preview' && <div className="absolute inset-0 z-20 flex min-h-0 flex-col bg-superficie p-4 sm:p-6">
                <button type="button" onClick={() => setAbaModal('configurar')} className="mb-3 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave"><X className="h-4 w-4" />Fechar e voltar ao formulário</button>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div><p className="text-sm font-bold text-texto">Texto do contrato</p><p className="text-xs text-texto-suave">{textoManualAtivo ? 'Texto específico deste contrato' : 'Atualizado em tempo real'}</p></div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" aria-pressed={textoManualAtivo} onClick={() => { if (!textoManualAtivo) setTextoManual(templateSelecionado?.texto || ''); setTextoManualAtivo((atual) => !atual); }} className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${textoManualAtivo ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha text-texto hover:bg-superficie-suave'}`}>{textoManualAtivo ? 'Edição manual ativa' : 'Editar texto manualmente'}</button>
                    {textoManualAtivo && <button type="button" onClick={() => setTextoManual(templateSelecionado?.texto || '')} className="min-h-9 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Restaurar do template</button>}
                  </div>
                </div>
                {!textoManualAtivo && <div className="mb-2 text-right"><span className="rounded-full bg-superficie px-2.5 py-1 text-xs font-semibold text-aviso border border-aviso/40">Campos destacados: cliente completa no link</span></div>}
                <div className="min-h-0 flex-1 overflow-y-auto rounded-xl bg-superficie-suave p-3 sm:p-5">
                  <article className="mx-auto min-h-full max-w-2xl bg-superficie p-5 text-texto shadow-cartao sm:p-8">
                    {textoManualAtivo
                      ? <textarea aria-label="Texto manual do contrato" value={textoManual} onChange={(event) => setTextoManual(event.target.value)} className="min-h-[65dvh] w-full resize-y border-0 bg-transparent font-serif text-[13px] leading-6 text-texto outline-none focus:ring-0" />
                      : <pre className="whitespace-pre-wrap font-serif text-[13px] leading-6">{textoPreview.split('[A preencher pelo cliente no link]').map((parte, index, lista) => <span key={index}>{parte}{index < lista.length - 1 && <span className="rounded bg-superficie px-1 text-aviso border border-aviso/40">[A preencher pelo cliente no link]</span>}</span>)}</pre>}
                  </article>
                </div>
              </div>}
            </div>
            <footer className="flex shrink-0 flex-wrap gap-3 border-t border-linha bg-superficie px-4 py-3 sm:px-6">
              {etapa < 4 ? (<>
                <button type="button" onClick={etapa === 1 ? fecharNovo : () => setEtapa(etapa - 1)} className="min-h-11 flex-1 rounded-xl border border-linha text-sm font-semibold text-texto hover:bg-superficie-suave">{etapa === 1 ? 'Cancelar' : 'Voltar'}</button>
                {etapa === 3 && !editandoContrato && (
                  <button type="submit" onClick={() => { acaoEnvioRef.current = 'registrar'; }} disabled={salvando || salvandoEdicao} className="order-first min-h-11 w-full rounded-xl border border-sucesso/40 px-3 text-sm font-bold text-sucesso hover:bg-superficie-suave disabled:cursor-wait disabled:opacity-60 sm:order-none sm:w-auto sm:flex-1">Registrar venda (contrato depois)</button>
                )}
                <button type="button" onClick={() => irParaEtapa(etapa + 1)} className="min-h-11 flex-[1.5] rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90">Próximo: {etapa === 3 ? <><span className="sm:hidden">Assinatura</span><span className="hidden sm:inline">Contrato e assinatura</span></> : ['Trabalho','Valores'][etapa - 1]}</button>
              </>) : (<>
                <button type="button" onClick={() => setEtapa(3)} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Voltar</button>
              
              {!editandoContrato && (
                <button type="submit" onClick={() => { acaoEnvioRef.current = 'registrar'; }} disabled={salvando || salvandoEdicao} className="min-h-11 flex-1 rounded-xl border border-sucesso/40 px-3 text-sm font-bold text-sucesso hover:bg-superficie-suave disabled:cursor-wait disabled:opacity-60">Só registrar</button>
              )}
              <button type="submit" onClick={() => { acaoEnvioRef.current = 'enviar'; }} disabled={salvando || salvandoEdicao} className="min-h-11 flex-[1.5] rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-60">{salvando || salvandoEdicao ? (editandoContrato ? 'Salvando alterações...' : 'Criando contrato e pré-reserva...') : editandoContrato ? 'Salvar alterações' : 'Registrar e enviar ao cliente'}</button>
            </>)}
            </footer>
          </form>
        </div></JanelaNoTopo>
      )}

      {templateModal && (
        <JanelaNoTopo><div className="fixed inset-0 z-[60] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharTemplateModal(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="templates-contrato-titulo" className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-5xl sm:rounded-3xl">
            <header className="flex shrink-0 items-center justify-between border-b border-linha px-5 py-4">
              <div><p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">Personalização</p><h2 id="templates-contrato-titulo" className="mt-1 text-lg font-bold text-texto">Meus Templates & Dados da Produtora</h2></div>
              <button type="button" onClick={fecharTemplateModal} aria-label="Fechar" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button>
            </header>
            <div className="grid min-h-0 flex-1 gap-0 overflow-y-auto lg:grid-cols-2">
              <form onSubmit={(event) => void salvarDadosProdutora(event)} className="space-y-4 border-b border-linha p-5 lg:border-b-0 lg:border-r">
                <h3 className="font-semibold text-texto">Dados da produtora</h3>
                <FormField label="Nome da produtora"><input value={configDraft.nome_produtora} onChange={(event) => setConfigDraft({ ...configDraft, nome_produtora: event.target.value })} className={classesInput} /></FormField>
                <FormField label="Documento (CPF/CNPJ)"><input value={configDraft.documento_produtora} onChange={(event) => setConfigDraft({ ...configDraft, documento_produtora: event.target.value })} className={classesInput} /></FormField>
                <FormField label="Endereço da produtora"><input value={configDraft.endereco_produtora} onChange={(event) => setConfigDraft({ ...configDraft, endereco_produtora: event.target.value })} className={classesInput} /></FormField>
                <FormField label="Cidade do foro"><input value={configDraft.cidade_foro} onChange={(event) => setConfigDraft({ ...configDraft, cidade_foro: event.target.value })} className={classesInput} placeholder="Cidade/UF" /></FormField>
                <FormField label="Termo de imagem padrão"><textarea rows={5} value={configDraft.termo_imagem_padrao} onChange={(event) => setConfigDraft({ ...configDraft, termo_imagem_padrao: event.target.value })} className={`${classesInput} resize-y py-3`} /></FormField>
                <button type="submit" disabled={salvandoConfig} className="min-h-11 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria disabled:opacity-50">{salvandoConfig ? 'Salvando...' : 'Salvar dados da produtora'}</button>
              </form>
              <div className="space-y-4 p-5">
                <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-texto">Modelos de contrato</h3><button type="button" onClick={() => setTemplateEdicao({ id: '', nome: '', texto: '' })} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-linha px-3 text-xs font-semibold text-sucesso"><Plus className="h-3.5 w-3.5" />Novo template</button></div>
                <div className="space-y-2">
                  {templatesContrato.map((template) => (
                    <div key={template.id} className="flex items-center gap-2">
                      <button type="button" onClick={() => setTemplateEdicao(template)} className={`min-h-10 flex-1 truncate rounded-lg border px-3 py-2 text-left text-xs ${templateEdicao?.id === template.id ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha text-texto'}`}>{template.nome}</button>
                      <button type="button" onClick={() => void duplicarTemplate(template)} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave"><Copy className="h-3.5 w-3.5" />Duplicar</button>
                    </div>
                  ))}
                </div>
                {templateEdicao && (
                  <form onSubmit={(event) => void salvarTemplate(event)} className="space-y-3">
                    <FormField label="Nome do template"><input required value={templateEdicao.nome} onChange={(event) => setTemplateEdicao({ ...templateEdicao, nome: event.target.value })} className={classesInput} /></FormField>
                    <div><p className="mb-2 text-xs font-medium text-texto-suave">Clique para inserir variável no fim do texto:</p><div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{VARIAVEIS_CONTRATO.map((item) => <button key={item.chave} type="button" title={item.titulo} onClick={() => setTemplateEdicao({ ...templateEdicao, texto: `${templateEdicao.texto}${templateEdicao.texto ? ' ' : ''}{{${item.chave}}}` })} className="rounded-md border border-linha px-2 py-1 text-xs text-sucesso hover:bg-superficie-suave">{`{{${item.chave}}}`}</button>)}</div></div>
                    <FormField label="Texto do contrato"><textarea required rows={10} value={templateEdicao.texto} onChange={(event) => setTemplateEdicao({ ...templateEdicao, texto: event.target.value })} className={`${classesInput} resize-y py-3`} /></FormField>
                    <div className="flex gap-2"><button type="submit" className="min-h-10 flex-1 rounded-lg bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria">Salvar template</button>{!templateEdicao.id.startsWith('padrao-') && templateEdicao.id && <button type="button" onClick={() => void removerTemplate(templateEdicao)} className="min-h-10 rounded-lg border border-alerta/30 px-3 text-xs text-alerta">Excluir</button>}</div>
                  </form>
                )}
              </div>
            </div>
            <footer className="shrink-0 border-t border-linha px-5 py-3 text-right"><button type="button" onClick={fecharTemplateModal} className="min-h-10 rounded-lg border border-linha px-4 text-sm font-semibold text-texto">Fechar</button></footer>
          </section>
        </div></JanelaNoTopo>
      )}

      {termoContrato && (
        <ModalShell title="Termo de Direito de Imagem" onClose={fecharTermo} zIndex="z-[70]">
          <textarea rows={8} value={termoRapido} onChange={(event) => setTermoRapido(event.target.value)} className={`${classesInput} resize-y py-3`} />
          <label className="mt-4 flex items-start gap-2 text-sm text-texto"><input type="checkbox" checked={salvarTermoPadrao} onChange={(event) => setSalvarTermoPadrao(event.target.checked)} className="mt-1 accent-primaria" />Salvar como padrão para próximos contratos</label>
          <footer className="mt-5 flex gap-3"><button type="button" onClick={fecharTermo} className="min-h-11 flex-1 rounded-xl border border-linha text-sm text-texto">Cancelar</button><button type="button" disabled={salvandoConfig} onClick={() => void salvarTermoContrato()} className="min-h-11 flex-1 rounded-xl bg-primaria text-sm font-bold text-texto-sobre-primaria disabled:opacity-50">Salvar termo</button></footer>
        </ModalShell>
      )}

      {imprimirContrato && (
        <JanelaNoTopo><div className="fixed inset-0 z-[70] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharImprimir(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="documento-contrato-titulo" className="contract-print-target flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-3xl sm:rounded-3xl print:fixed print:inset-0 print:block print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:obs-card print:p-8 print:shadow-none">
            <header className="flex shrink-0 items-center justify-between border-b border-linha px-5 py-4 print:hidden"><div><p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">Documento</p><h2 id="documento-contrato-titulo" className="mt-1 text-lg font-bold text-texto">{imprimirContrato.titulo_projeto}</h2></div><button type="button" onClick={fecharImprimir} aria-label="Fechar" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button></header>
            <article className="min-h-0 flex-1 overflow-y-auto bg-superficie p-6 text-texto sm:p-10 print:overflow-visible print:p-0">
              <h1 className="mb-6 text-center text-xl font-bold">{imprimirContrato.numero_contrato || imprimirContrato.titulo_projeto}</h1>
              <pre className="whitespace-pre-wrap font-serif text-sm leading-7">{imprimirContrato.conteudo_final || imprimirContrato.texto_contrato_gerado || 'Documento do contrato não disponível.'}</pre>
              {imprimirContrato.incluir_termo_imagem && imprimirContrato.texto_termo_imagem && <div className="mt-8 border-t border-linha pt-5"><p className="text-xs font-semibold uppercase tracking-[0.02em]">Termo de Autorização de Uso de Imagem</p><p className="mt-3 whitespace-pre-wrap font-serif text-sm leading-7">{imprimirContrato.texto_termo_imagem}</p>{imprimirContrato.status === 'assinado' && <p className="mt-2 text-xs text-texto-suave">{imprimirContrato.termo_imagem_aceito ? 'Aceito separadamente pelo contratante no momento da assinatura.' : 'Termo não aceito pelo contratante.'}</p>}</div>}
              {imprimirContrato.status === 'assinado' && <div className="mt-8 border-t border-linha pt-5"><p className="text-xs font-semibold uppercase tracking-[0.02em]">Assinatura digital</p>{imprimirContrato.assinatura_base64 && <Image src={imprimirContrato.assinatura_base64} alt="Assinatura digital" width={600} height={120} unoptimized className="mt-3 h-24 max-w-full object-contain object-left" />}<p className="mt-2 text-xs text-texto-suave">{imprimirContrato.assinado_em ? formatarDataHoraLocal(imprimirContrato.assinado_em) : ''}{imprimirContrato.assinado_ip ? ` · IP ${imprimirContrato.assinado_ip}` : ''}</p></div>}
              {imprimirContrato.status === 'assinado' && imprimirContrato.token_assinatura && <LogAuditoriaAssinatura token={imprimirContrato.token_assinatura} />}
            </article>
            <footer className="flex shrink-0 justify-end gap-3 border-t border-linha px-5 py-4 print:hidden"><button type="button" onClick={fecharImprimir} className="min-h-11 rounded-xl border border-linha px-4 text-sm text-texto">Fechar</button><button type="button" onClick={() => window.print()} className="min-h-11 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria">Imprimir / Salvar PDF</button></footer>
          </section>
        </div></JanelaNoTopo>
      )}

      {detalheExibido && (
        <JanelaNoTopo><div className="fixed inset-0 z-[55] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharDetalhe(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="detalhes-contrato-titulo" className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-xl sm:rounded-3xl">
            <header className="flex shrink-0 items-center justify-between border-b border-linha px-5 py-4"><div><p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Detalhes do contrato</p><h2 id="detalhes-contrato-titulo" className="mt-1 max-w-[70vw] truncate text-lg font-bold text-texto">{detalheExibido.titulo_projeto}</h2></div><button type="button" onClick={fecharDetalhe} aria-label="Fechar detalhes" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button></header>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              <DetailRow label="Cliente" value={detalheExibido.clientes?.nome || 'Não informado'} />
              <DetailRow label={rotuloDocumentos(detalheExibido.clientes?.cpf)} value={detalheExibido.clientes?.cpf || 'Não informado'} />
              <DetailRow label="RG" value={detalheExibido.clientes?.rg || 'Não informado'} />
              <DetailRow label="Tipo de trabalho" value={detalheExibido.tipo_trabalho} />
              <DetailRow label="Valor total" value={formatarMoeda(detalheExibido.valor_total, moeda)} />
              <DetailRow label="Status" value={nomeStatus(detalheExibido.status)} />
              {situacaoDetalhe && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${situacaoDetalhe.classe}`}>{situacaoDetalhe.rotulo}</span>
                  {detalheExibido.orcamento_id && onVerOrcamento && (
                    <button type="button" onClick={() => { const id = detalheExibido.orcamento_id as string; setDetalhe(null); onVerOrcamento(id); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">
                      <KanbanSquare className="h-3.5 w-3.5 text-texto-destaque" /> Veio do orçamento · ver no funil
                    </button>
                  )}
                </div>
              )}
              {detalheExibido && (
                <CronogramaRecebimentos contratoId={detalheExibido.id} financeiro={financeiro} moeda={moeda} salvando={salvando} onDarBaixa={onDarBaixa} onDadosAtualizados={onDadosAtualizados} onNotificar={onNotificar} />
              )}
              {resultadoDetalhe && (
                <div className="rounded-xl border border-linha bg-fundo p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Resultado deste trabalho</p>
                    <button type="button" onClick={() => abrirDespesaContrato(detalheExibido)} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-alerta/30 px-2.5 text-xs font-semibold text-alerta hover:bg-superficie-suave"><Plus className="h-3.5 w-3.5" />Despesa</button>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div><p className="text-xs text-texto-suave">Já recebido</p><p className="font-bold text-sucesso">{formatarMoeda(resultadoDetalhe.recebido, moeda)}</p></div>
                    <div><p className="text-xs text-texto-suave">A receber</p><p className="font-bold text-texto">{formatarMoeda(resultadoDetalhe.aReceber, moeda)}</p></div>
                    <div><p className="text-xs text-texto-suave">Despesas do trabalho</p><p className="font-bold text-alerta">{formatarMoeda(resultadoDetalhe.despesas, moeda)}</p></div>
                    <div><p className="text-xs text-texto-suave">Lucro até agora</p><p className={`font-bold ${resultadoDetalhe.lucro >= 0 ? 'text-sucesso' : 'text-alerta'}`}>{formatarMoeda(resultadoDetalhe.lucro, moeda)}{resultadoDetalhe.margem !== null && <span className="ml-1 text-xs font-semibold text-texto-suave">({resultadoDetalhe.margem}%)</span>}</p></div>
                  </div>
                  {resultadoDetalhe.despesas === 0 && <p className="mt-2 text-xs text-texto-suave">Para ver o lucro real, no Financeiro lance as despesas e escolha este trabalho em &quot;É de qual trabalho?&quot;.</p>}
                </div>
              )}
              <ContactLink
                label="WhatsApp"
                value={detalheExibido.clientes?.whatsapp}
                href={detalheExibido.clientes?.whatsapp ? `https://wa.me/${whatsappInternacional(detalheExibido.clientes.whatsapp) || detalheExibido.clientes.whatsapp.replace(/\D/g, '')}` : undefined}
              />
              <ContactLink
                label="E-mail"
                value={detalheExibido.clientes?.email}
                href={detalheExibido.clientes?.email ? `mailto:${detalheExibido.clientes.email}` : undefined}
              />
              <ContactLink
                label="Instagram"
                value={detalheExibido.clientes?.instagram}
                href={detalheExibido.clientes?.instagram ? `https://www.instagram.com/${detalheExibido.clientes.instagram.replace(/^@/, '')}/` : undefined}
              />
              <DetailRow label="Endereço" value={detalheExibido.clientes?.endereco || 'Não informado'} />
              <DetailRow label="CEP" value={detalheExibido.clientes?.cep || 'Não informado'} />
              <DetailRow label="Cidade / Estado" value={[detalheExibido.clientes?.cidade, detalheExibido.clientes?.estado].filter(Boolean).join(' / ') || 'Não informado'} />
              {detalheExibido.assinado_em && <div className="rounded-xl border border-linha bg-superficie p-4"><p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">Assinatura registrada</p><p className="mt-2 text-sm text-texto">{formatarDataHoraLocal(detalheExibido.assinado_em)}</p>{detalheExibido.assinado_ip && <p className="mt-1 text-xs text-texto-suave">IP registrado: {detalheExibido.assinado_ip}</p>}</div>}
              {detalheExibido.conteudo_final && <pre className="whitespace-pre-wrap rounded-xl border border-linha bg-fundo p-4 font-sans text-sm leading-relaxed text-texto">{detalheExibido.conteudo_final}</pre>}
            </div>
            <footer className="flex shrink-0 justify-end gap-2 whitespace-nowrap max-sm:[&_svg]:hidden border-t border-linha px-4 py-4 sm:px-5"><button type="button" disabled={salvando} onClick={() => { setExcluindo(detalheExibido); setDetalhe(null); }} className="mr-auto inline-flex min-h-11 items-center gap-2 rounded-xl border border-alerta/20 px-3 text-sm font-semibold text-alerta"><Trash2 className="h-4 w-4" />Excluir<span className="-ml-1 hidden sm:inline">contrato</span></button>{onCancelarContrato && detalheExibido.status !== 'cancelado' && <button type="button" disabled={salvando} onClick={() => { setCancelando(detalheExibido); setDetalhe(null); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-sm font-semibold text-texto hover:text-alerta"><Ban className="h-4 w-4" />Cancelar contrato</button>}<button type="button" onClick={fecharDetalhe} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto">Fechar</button></footer>
          </section>
        </div></JanelaNoTopo>
      )}

      {excluindo && (
        <JanelaNoTopo><div className="fixed inset-0 z-[80] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharExclusao(); }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="excluir-contrato-titulo" className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-linha bg-superficie p-5 shadow-cartao sm:max-w-md sm:rounded-3xl sm:p-6">
            <div className="flex items-start gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-superficie text-alerta border-alerta/40 border"><Trash2 className="h-5 w-5" /></span><div className="min-w-0 flex-1"><h2 id="excluir-contrato-titulo" className="font-bold text-texto">Excluir contrato?</h2><p className="mt-2 text-sm font-semibold text-texto">{excluindo.titulo_projeto}</p><p className="mt-1 text-xs text-texto-suave">{excluindo.clientes?.nome || 'Cliente não informado'}</p></div><button type="button" onClick={fecharExclusao} aria-label="Fechar" className="rounded-lg p-2 text-texto-suave hover:bg-superficie-suave"><X className="h-4 w-4" /></button></div>
            <p className="mt-4 rounded-xl border border-aviso/20 bg-superficie p-3 text-xs leading-relaxed text-aviso">A exclusão remove a pré-reserva da Agenda e as parcelas deste contrato. Despesas lançadas para o trabalho continuam no Financeiro. Se o cliente desistiu, prefira <strong>Cancelar contrato</strong>, que mantém o histórico. Esta ação não pode ser desfeita.</p>
            <footer className="mt-5 flex gap-3"><button type="button" onClick={fecharExclusao} className="min-h-11 flex-1 rounded-xl border border-linha text-sm font-semibold text-texto">Cancelar</button><button type="button" disabled={salvando} onClick={() => void confirmarExclusao()} className="min-h-11 flex-1 rounded-xl bg-alerta px-3 text-sm font-bold text-sobre-status disabled:opacity-60">{salvando ? 'Excluindo...' : 'Sim, excluir'}</button></footer>
          </section>
        </div></JanelaNoTopo>
      )}
      {despesaContrato && (
        <ModalShell title="Nova despesa do contrato" onClose={() => setDespesaContrato(null)} zIndex="z-[85]">
          <form onSubmit={(event) => void salvarDespesaContrato(event)} className="space-y-4">
            <div className="rounded-xl border border-linha bg-fundo p-3">
              <p className="text-xs text-texto-suave">Contrato vinculado</p>
              <p className="text-sm font-semibold text-texto">{despesaContrato.titulo_projeto}</p>
              <p className="text-xs text-texto-suave">{despesaContrato.clientes?.nome || "Cliente não informado"}</p>
            </div>
            <FormField label="Descrição *">
              <input required value={formDespesa.descricao} onChange={(e) => setFormDespesa((atual) => ({ ...atual, descricao: e.target.value }))} placeholder="Ex.: Freela 2º fotógrafo, aluguel de lente..." className={classesInput} />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Categoria">
                <input list="categorias-despesa-contrato" value={formDespesa.categoria} onChange={(e) => setFormDespesa((atual) => ({ ...atual, categoria: e.target.value }))} placeholder="Produção / Freela" className={classesInput} />
                <datalist id="categorias-despesa-contrato">
                  <option value="Produção / Freela" />
                  <option value="Equipamento" />
                  <option value="Transporte" />
                  <option value="Alimentação" />
                  <option value="Edição" />
                  <option value="Outros" />
                </datalist>
              </FormField>
              <FormField label="Valor *">
                <input type="number" required min="0.01" step="0.01" value={formDespesa.valor} onChange={(e) => setFormDespesa((atual) => ({ ...atual, valor: e.target.value }))} placeholder="2000.00" className={classesInput} />
              </FormField>
            </div>
            <FormField label="Data da despesa *">
              <input type="date" required value={formDespesa.dataVencimento} onChange={(e) => setFormDespesa((atual) => ({ ...atual, dataVencimento: e.target.value }))} className={classesInput} />
              <span className="block text-xs text-texto-suave">Pode usar a data retroativa do serviço ou a data em que o pagamento caiu.</span>
            </FormField>
            <footer className="flex gap-3 pt-2">
              <button type="button" onClick={() => setDespesaContrato(null)} className="min-h-11 flex-1 rounded-xl border border-linha text-sm font-semibold text-texto">Cancelar</button>
              <button type="submit" disabled={salvandoDespesa} className="min-h-11 flex-1 rounded-xl bg-alerta px-4 text-sm font-bold text-sobre-status disabled:opacity-60">{salvandoDespesa ? "Salvando..." : "Registrar despesa"}</button>
            </footer>
          </form>
        </ModalShell>
      )}

      {envioPronto && (() => {
        const zapPronto = linkWhatsAppContrato(envioPronto.whatsapp, envioPronto.nome, envioPronto.token, envioPronto.numero);
        return (
          <JanelaNoTopo><div className="fixed inset-0 z-[80] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharEnvioPronto(); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="envio-pronto-titulo" className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-linha bg-superficie p-5 shadow-cartao sm:max-w-md sm:rounded-3xl">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-superficie-suave text-sucesso"><CheckCircle2 className="h-5 w-5" /></span>
                <div>
                  <h2 id="envio-pronto-titulo" className="text-lg font-bold text-texto">Contrato criado!</h2>
                  <p className="mt-1 text-sm text-texto">Agora é só mandar o link para {envioPronto.nome.split(/\s+/)[0] || 'o cliente'} assinar.</p>
                </div>
              </div>
              <div className="mt-5 grid gap-2">
                {zapPronto
                  ? <a href={zapPronto} target="_blank" rel="noreferrer" onClick={() => { void marcarLinkContratoEnviado(envioPronto.id); window.setTimeout(fecharEnvioPronto, 300); }} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90"><MessageCircle className="h-4 w-4" /> Enviar no WhatsApp</a>
                  : <p className="rounded-xl border border-aviso/40 bg-fundo p-3 text-xs text-texto">O WhatsApp do cliente está vazio ou incompleto. Copie o link e mande por outro canal.</p>}
                <button type="button" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(linkFechamento(envioPronto.token));
                    void marcarLinkContratoEnviado(envioPronto.id);
                    onNotificar('Link copiado. É só colar na conversa com o cliente.');
                    fecharEnvioPronto();
                  } catch {
                    onNotificar('Não foi possível copiar. Use "Copiar link" na lista de contratos.', true);
                  }
                }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave"><Clipboard className="h-4 w-4" /> Copiar link</button>
                <button type="button" onClick={fecharEnvioPronto} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-texto-suave hover:text-texto">Enviar depois</button>
              </div>
              <p className="mt-3 text-xs text-texto-suave">O contrato fica em Contratos Digitais como &quot;Aguardando&quot;. Você pode reenviar de lá quando quiser.</p>
            </section>
          </div></JanelaNoTopo>
        );
      })()}

      {cancelando && (
        <JanelaNoTopo><div className="fixed inset-0 z-[80] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) fecharCancelamento(); }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="cancelar-contrato-titulo" className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-linha bg-superficie p-5 shadow-cartao sm:max-w-md sm:rounded-3xl sm:p-6">
            <div className="flex items-start gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-superficie text-alerta border-alerta/40 border"><Ban className="h-5 w-5" /></span><div className="min-w-0 flex-1"><h2 id="cancelar-contrato-titulo" className="font-bold text-texto">Cancelar contrato?</h2><p className="mt-2 text-sm font-semibold text-texto">{cancelando.titulo_projeto}</p><p className="mt-1 text-xs text-texto-suave">{cancelando.clientes?.nome || 'Cliente não informado'}</p></div><button type="button" onClick={fecharCancelamento} aria-label="Fechar" className="rounded-lg p-2 text-texto-suave hover:bg-superficie-suave"><X className="h-4 w-4" /></button></div>
            <ul className="mt-4 space-y-1.5 rounded-xl border border-linha bg-fundo p-3 text-xs leading-relaxed text-texto">
              <li>• O contrato continua no histórico, marcado como cancelado.</li>
              <li>• A data fica livre na Agenda (e sai do Google Agenda).</li>
              <li>• Parcelas que ainda não foram pagas são canceladas. As já pagas ficam no Financeiro.</li>
              <li>• O orçamento ligado vai para Não fechado, com o motivo &quot;Contrato cancelado&quot;.</li>
            </ul>
            <footer className="mt-5 flex gap-3"><button type="button" onClick={fecharCancelamento} className="min-h-11 flex-1 rounded-xl border border-linha text-sm font-semibold text-texto">Voltar</button><button type="button" disabled={salvandoCancelamento} onClick={() => void confirmarCancelamento()} className="min-h-11 flex-1 rounded-xl bg-alerta px-3 text-sm font-bold text-sobre-status disabled:opacity-60">{salvandoCancelamento ? 'Cancelando...' : 'Sim, cancelar'}</button></footer>
          </section>
        </div></JanelaNoTopo>
      )}
    </div>
  );
}

const COLUNAS_CONTRATOS: Array<{ id: string; rotulo: string }> = [
  { id: 'numero', rotulo: 'Nº do contrato' },
  { id: 'cliente', rotulo: 'Cliente' },
  { id: 'trabalho', rotulo: 'Trabalho' },
  { id: 'criacao', rotulo: 'Data de criação' },
  { id: 'evento', rotulo: 'Data do evento' },
  { id: 'total', rotulo: 'Valor total' },
  { id: 'recebido', rotulo: 'Recebido' },
  { id: 'deve', rotulo: 'Deve' },
  { id: 'despesas', rotulo: 'Despesas' },
  { id: 'lucro', rotulo: 'Lucro real' },
  { id: 'proximo', rotulo: 'Próx. recebimento' },
  { id: 'situacao', rotulo: 'Situação' },
  { id: 'criador', rotulo: 'Criado por' },
];

function TabelaContratos({ contratos, financeiro, ocultas, salvando, moeda = "BRL", onDetalhes, onEditar, onDespesa, onExcluir, linkWhatsApp }: {
  contratos: ContratoCRM[];
  financeiro: LancamentoFinanceiroCRM[];
  ocultas: string[];
  salvando: boolean;
  moeda?: CodigoMoeda;
  onDetalhes: (contrato: ContratoCRM) => void;
  onEditar: (contrato: ContratoCRM) => void;
  onDespesa: (contrato: ContratoCRM) => void;
  onExcluir: (contrato: ContratoCRM) => void;
  linkWhatsApp: (contrato: ContratoCRM) => string;
}) {
  const mostra = (id: string) => !ocultas.includes(id);
  const recebido = (contrato: ContratoCRM) => financeiro
    .filter((item) => item.contrato_id === contrato.id && item.tipo === 'receita' && item.status === 'pago')
    .reduce((soma, item) => soma + Number(item.valor || 0), 0);
  const despesasContrato = (contrato: ContratoCRM) => financeiro
    .filter((item) => item.contrato_id === contrato.id && item.tipo === 'despesa' && !String(item.status).includes('cancel'))
    .reduce((soma, item) => soma + Number(item.valor || 0), 0);
  const TH = 'px-3 py-3 text-left text-xs font-bold uppercase tracking-[0.02em] text-texto-suave';
  if (!contratos.length) return <p className="rounded-2xl border border-dashed border-linha p-8 text-center text-sm text-texto-suave">Nenhum contrato com esses filtros.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-linha bg-superficie">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead className="border-b border-linha bg-superficie-suave">
          <tr>
            {mostra('numero') && <th className={TH}>Nº</th>}
            {mostra('cliente') && <th className={TH}>Cliente</th>}
            {mostra('trabalho') && <th className={TH}>Trabalho</th>}
            {mostra('criacao') && <th className={TH}>Criação</th>}
            {mostra('evento') && <th className={TH}>Evento</th>}
            {mostra('total') && <th className={`${TH} text-right`}>Total</th>}
            {mostra('recebido') && <th className={`${TH} text-right`}>Recebido</th>}
            {mostra('deve') && <th className={`${TH} text-right`}>Deve</th>}
            {mostra('despesas') && <th className={`${TH} text-right`}>Despesas</th>}
            {mostra('lucro') && <th className={`${TH} text-right`}>Lucro real</th>}
            {mostra('proximo') && <th className={TH}>Próx. recebimento</th>}
            {mostra('situacao') && <th className={TH}>Situação</th>}
            {mostra('criador') && <th className={TH}>Criado por</th>}
            <th className={`${TH} text-right`}>Ações</th>
          </tr>
        </thead>
        <tbody>
          {contratos.map((contrato) => {
            const rec = recebido(contrato);
            const desp = despesasContrato(contrato);
            const lucroReal = rec - desp;
            const deve = Math.max(0, Number(contrato.valor_total || 0) - rec);
            const proximo = financeiro
              .filter((item) => item.contrato_id === contrato.id && item.tipo === 'receita' && item.status !== 'pago' && !String(item.status).includes('cancel'))
              .sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)))[0];
            const zap = linkWhatsApp(contrato);
            return (
              <tr key={contrato.id} onClick={() => (aguardandoAssinatura(contrato.status) ? onEditar(contrato) : onDetalhes(contrato))} className="cursor-pointer border-t border-linha hover:bg-superficie-suave">
                {mostra('numero') && <td className="whitespace-nowrap px-3 py-3 font-semibold text-texto">{contrato.numero_contrato || '—'}</td>}
                {mostra('cliente') && <td className="px-3 py-3 text-texto">{contrato.clientes?.nome || '—'}</td>}
                {mostra('trabalho') && <td className="px-3 py-3"><span className="font-semibold text-texto">{contrato.titulo_projeto}</span><span className="block text-xs text-texto-suave">{contrato.tipo_trabalho}</span></td>}
                {mostra('criacao') && <td className="whitespace-nowrap px-3 py-3 text-texto">{contrato.created_at ? formatarDataLocal(contrato.created_at) : '—'}</td>}
                {mostra('evento') && <td className="whitespace-nowrap px-3 py-3 text-texto">{contrato.data_evento ? formatarDataLocal(contrato.data_evento) : '—'}</td>}
                {mostra('total') && <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-texto">{formatarMoeda(contrato.valor_total)}</td>}
                {mostra('recebido') && <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${recebido(contrato) > 0 ? 'text-sucesso' : 'text-texto-suave'}`}>{formatarMoeda(recebido(contrato))}</td>}
                {mostra('deve') && <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${deve > 0 ? 'text-aviso' : 'text-texto-suave'}`}>{formatarMoeda(deve, moeda)}</td>}
                {mostra('despesas') && <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${desp > 0 ? 'text-alerta' : 'text-texto-suave'}`}>{formatarMoeda(desp, moeda)}</td>}
                {mostra('lucro') && <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${lucroReal > 0 ? 'text-sucesso' : lucroReal < 0 ? 'text-alerta' : 'text-texto-suave'}`}>{formatarMoeda(lucroReal, moeda)}</td>}
                {mostra('proximo') && <td className="whitespace-nowrap px-3 py-3 text-xs text-texto">{proximo ? <>{formatarDataLocal(proximo.data_vencimento)}<span className="block text-texto-suave">{formatarMoeda(proximo.valor)}</span></> : <span className="text-texto-suave">{deve > 0 ? 'Sem parcela' : 'Quitado'}</span>}</td>}
                {mostra('situacao') && <td className="whitespace-nowrap px-3 py-3 text-xs text-texto">{nomeStatus(contrato.status)}</td>}
                {mostra('criador') && <td className="whitespace-nowrap px-3 py-3 text-xs text-texto">{contrato.criado_por || '—'}</td>}
                <td className="whitespace-nowrap px-3 py-3">
                  <div className="flex justify-end gap-1.5" onClick={(event) => event.stopPropagation()}>
                    {aguardandoAssinatura(contrato.status) && <button type="button" onClick={() => onEditar(contrato)} className="min-h-9 rounded-lg border border-linha bg-superficie px-3 text-xs font-semibold text-texto hover:border-linha-forte hover:bg-superficie-suave">Editar</button>}
                    <button type="button" onClick={() => onDespesa(contrato)} className="min-h-9 rounded-lg border border-alerta/30 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave">+ Despesa</button>
                    <button type="button" onClick={() => onDetalhes(contrato)} className="min-h-9 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Detalhes</button>
                    {zap && <a href={zap} target="_blank" rel="noreferrer" onClick={() => { if (aguardandoAssinatura(contrato.status)) void marcarLinkContratoEnviado(contrato.id); }} aria-label={`Enviar contrato no WhatsApp para ${contrato.clientes?.nome || 'cliente'}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-sucesso/60 text-sucesso hover:bg-superficie-suave"><MessageCircle className="h-4 w-4" /></a>}
                    <button type="button" disabled={salvando} onClick={() => onExcluir(contrato)} aria-label={`Excluir contrato ${contrato.titulo_projeto}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-alerta/20 text-alerta hover:bg-superficie-suave disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CronogramaRecebimentos({ contratoId, financeiro, moeda, salvando, onDarBaixa, onDadosAtualizados, onNotificar }: {
  contratoId: string;
  financeiro: LancamentoFinanceiroCRM[];
  moeda?: CodigoMoeda;
  salvando: boolean;
  onDarBaixa?: (lancamento: LancamentoFinanceiroCRM) => Promise<void>;
  onDadosAtualizados?: () => Promise<void>;
  onNotificar: (mensagem: string, erro?: boolean) => void;
}) {
  const recebimentos = financeiro
    .filter((item) => item.contrato_id === contratoId && item.tipo === 'receita' && !String(item.status).includes('cancel'))
    .sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)));
  if (!recebimentos.length) return null;
  return (
    <div className="rounded-xl border border-linha bg-fundo p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Quando você recebe</p>
      <ul className="mt-3 space-y-2">
        {recebimentos.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-texto">{item.descricao}<span className="block text-xs text-texto-suave">{item.status === 'pago' ? 'recebido' : 'recebe em'} {formatarDataLocal(item.status === 'pago' && item.data_pagamento ? item.data_pagamento : item.data_vencimento)}</span></span>
            <span className="flex flex-wrap items-center justify-end gap-2">
              {item.status !== 'pago' && <input type="date" aria-label={`Nova data de recebimento de ${item.descricao}`} defaultValue={chaveDataLocal(item.data_vencimento)} onChange={(event) => { const v = event.target.value; if (!v) return; void atualizarVencimentoLancamento(item.id, v).then(() => onDadosAtualizados?.()).catch((erro) => onNotificar(erro instanceof Error ? erro.message : 'Não foi possível alterar a data.', true)); }} className="h-9 rounded-lg border border-linha bg-superficie px-2 text-xs text-texto" />}
              <span className={`font-semibold tabular-nums ${item.status === 'pago' ? 'text-sucesso' : 'text-aviso'}`}>{formatarMoeda(item.valor, moeda)}</span>
              {item.status !== 'pago' && <CobrarParcelaAsaas parcela={item} onNotificar={onNotificar} onCriada={onDadosAtualizados} />}
              {item.status === 'pago'
                ? <span className="rounded-full bg-superficie px-2 py-1 text-xs font-semibold text-sucesso border-sucesso/50 border">Recebido</span>
                : onDarBaixa && <button type="button" disabled={salvando} onClick={() => { void onDarBaixa(item); }} className="min-h-9 rounded-lg bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">Marcar recebido</button>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Kpi({ label, valor, moeda, cor, icon: Icon, progresso }: { label: string; valor: number; moeda?: boolean; cor: string; icon: typeof Wallet; progresso?: number }) {
  return (
    <StaggerCard className="group relative overflow-hidden rounded-2xl border border-linha bg-superficie p-3 sm:p-4">
      <div className="relative flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-texto-suave">{label}</p>
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-linha bg-superficie-suave" style={{ color: cor }}><Icon className="h-3.5 w-3.5" /></span>
      </div>
      <p className={`relative mt-2 flex min-h-8 items-center truncate font-semibold tracking-tight text-texto tabular-nums sm:text-2xl ${moeda ? 'text-base' : 'text-2xl'}`}>
        {moeda ? <AnimatedCurrency value={valor} /> : <AnimatedNumber value={valor} />}
      </p>
      {progresso !== undefined && <div className="relative mt-3"><AnimatedBar percent={progresso} color={cor} /></div>}
    </StaggerCard>
  );
}

function FormSection({ number, title, description, children }: { number: string; title: string; description: string; children: ReactNode }) {
  return <section className="space-y-3"><div className="flex items-start gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-superficie text-xs font-bold text-sucesso border-sucesso/50 border">{number}</span><div><h3 className="text-sm font-semibold text-texto">{title}</h3><p className="text-xs text-texto-suave">{description}</p></div></div><div className="rounded-2xl border border-linha bg-fundo p-4">{children}</div></section>;
}

function FormField({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const obrigatorio = label.endsWith(' *');
  return <label className={`block space-y-1.5 ${className}`}><span className="text-xs font-medium text-texto-suave">{obrigatorio ? label.slice(0, -2) : label}{obrigatorio && <span className="text-alerta"> *</span>}</span>{children}</label>;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-col gap-1 border-b border-linha pb-3 sm:flex-row sm:justify-between"><span className="text-xs text-texto-suave">{label}</span><span className="break-all text-sm text-texto sm:text-right">{value}</span></div>;
}

function ContactLink({ label, value, href }: { label: string; value?: string | null; href?: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-linha pb-3 sm:flex-row sm:justify-between">
      <span className="text-xs text-texto-suave">{label}</span>
      {value && href
        ? <a href={href} target="_blank" rel="noreferrer" className="break-all text-sm font-medium text-sucesso hover:text-sucesso sm:text-right">{value} · Abrir</a>
        : <span className="text-sm text-texto-suave">Não informado</span>}
    </div>
  );
}

function ModalShell({ title, onClose, zIndex, children }: { title: string; onClose: () => void; zIndex: string; children: ReactNode }) {
  return <JanelaNoTopo><div className={`fixed inset-0 ${zIndex} flex items-end justify-center bg-fundo p-0 sm:items-center sm:p-4`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-linha bg-superficie p-5 shadow-cartao sm:max-w-xl sm:rounded-3xl"><header className="sticky top-0 mb-4 flex items-center justify-between bg-superficie py-1"><h2 className="text-lg font-bold text-texto">{title}</h2><button type="button" onClick={onClose} aria-label="Fechar" className="rounded-xl p-2 text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button></header>{children}</section></div></JanelaNoTopo>;
}
