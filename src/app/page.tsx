'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import AvisoGeralFaixa from '@/components/ui/AvisoGeralFaixa';
import { createClient } from '@/lib/supabase/client';
import {
  carregarDadosCRM,
  CONFIGURACOES_FINANCEIRAS_PADRAO,
  CONFIGURACOES_PRODUTORA_PADRAO,
  CONFIGURACOES_USUARIO_PADRAO,
  listarWebhooksFormularios,
  criarWebhookFormulario,
  alternarAtivoWebhookFormulario,
  excluirWebhookFormulario,
  atualizarConfigIntegracoes,
  rotacionarTokenAssistente,
  listarOrcamentosLeads,
  listarConversasWhatsapp,
  atualizarConversasWhatsapp,
  criarOrcamentoLead,
  atualizarStatusOrcamentoLead,
  excluirOrcamentoLead,
  listarTrabalhosEdicao,
  criarTrabalhoEdicao,
  atualizarEtapaTrabalhoEdicao,
  excluirTrabalhoEdicao,
  criarContratoIntegrado,
  darBaixaLancamento,
  criarDespesa,
  atualizarMetaMensal,
  atualizarConfiguracoesFinanceiras,
  estornarBaixaLancamento,
  atualizarLancamentoFinanceiro,
  excluirLancamentoFinanceiro,
  excluirContratoIntegrado,
  type NovoContratoInput,
  type NovaDespesaInput,
  type ConfiguracoesFinanceiras,
  type ConfiguracoesProdutora,
  type ConfiguracoesUsuario,
  type LancamentoFinanceiroAtualizacao,
  type NovoTrabalhoEdicaoInput,
  type EtapaTrabalhoEdicao,
  type TrabalhoEdicaoCRM,
  type OrcamentoLeadCRM,
  type ConversaWhatsappCRM,
  type AtualizacaoConversaWhatsappInput,
  type NovoOrcamentoLeadInput,
  type AtualizacaoOrcamentoLeadInput,
  type WebhookFormularioCRM,
  type NovoWebhookFormularioInput,
  type ConfiguracoesIntegracoesInput,
  marcarLinkContratoEnviado,
  definirLembreteContrato,
} from '@/lib/crm-service';
import {
  AgendaCalendar,
  type AgendamentoCRM,
  type AcaoAgendaSolicitada,
  type EventoGoogle,
} from '@/components/AgendaCalendar';
import DashboardInicio from '@/components/DashboardInicio';
import GuiaPrimeirosPassos from '@/components/GuiaPrimeirosPassos';
import TarefasCRM from '@/components/TarefasCRM';
import ContratosView from '@/components/ContratosView';
import FinanceiroView from '@/components/FinanceiroView';
import AnaliseVendasView from '@/components/AnaliseVendasView';
import IntegracoesView from '@/components/IntegracoesView';
import ConfiguracoesView from '@/components/ConfiguracoesView';
import FunilOrcamentos from '@/components/orcamentos/FunilOrcamentos';
import AvisoWhatsApp from '@/components/orcamentos/AvisoWhatsApp';
import PrimeiroAcesso from '@/components/PrimeiroAcesso';
import ClientesView, { type ClienteAcervo } from '@/components/ClientesView';
import { ContaContext, dadosDaConta } from '@/components/ContaContext';
import { cancelarContrato, criarTrabalhosEdicaoPendentes, type RascunhoContrato } from '@/lib/comunicacao-abas';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type { ContratoTemplate } from '@/lib/contract-templates';
import { LayoutDashboard, Calendar, DollarSign, FileText, AlertCircle, LogOut, BarChart3, Plug, Inbox, Calculator, ShieldCheck, Settings2, ContactRound, FileSignature, Clapperboard, Receipt, FolderKanban, Megaphone, Search } from 'lucide-react';
import PrecificacaoCaixaView from '@/components/PrecificacaoCaixaView';
import ContratosDigitaisView from '@/components/contratos-digitais/ContratosDigitaisView';
import ProducaoView from '@/components/ProducaoView';
import NotasFiscaisView from '@/components/NotasFiscaisView';
import { avisoEnvioNotaAtivo, contarNotasNaoEnviadas } from '@/lib/notas-fiscais';
import AdminView from '@/components/AdminView';
import { dataLocalHoje } from '@/lib/crm-format';
import { PageTransition } from '@/components/ui/MotionPrimitives';
import { BarraCelular, CabecalhoCelular, MenuLateral, type ItemNavegacao } from '@/components/ui/NavegacaoCRM';
import BarraTopoCRM, { type AvisoSino } from '@/components/ui/BarraTopoCRM';
import BuscaRapida, { BotaoBusca, montarItensBusca, type ResultadoBusca } from '@/components/ui/BuscaRapida';
import { useAviso } from '@/components/ui/Toast';
import { EVENTO_LIXEIRA, EVENTO_RECUPERADO, recuperarDaLixeira } from '@/lib/lixeira';
import { etapaDoStatus, followUpVencido, marcarComoNaoCliente } from '@/lib/funil-orcamentos';
import { digitosTelefone } from '@/lib/caixa-whatsapp';
import { ProjetosGestaoView } from '@/components/ProjetosGestaoView';
import ConteudoView from '@/components/conteudo/ConteudoView';
import { CHAVE_ABRIR_CAPTACAO, EVENTO_CONTEUDO_ATUALIZADO, contarRespostasNovasConteudo } from '@/lib/conteudo';

const ABAS_VALIDAS = ['inicio', 'agenda', 'orcamentos', 'financeiro', 'precificacao', 'contratos', 'contratos-digitais', 'producao', 'notas-fiscais', 'clientes', 'vendas', 'integracoes', 'configuracoes', 'equipe', 'admin', 'projetos', 'conteudo'] as const;
type Aba = (typeof ABAS_VALIDAS)[number];

const ITENS_NAVEGACAO: ItemNavegacao<Aba>[] = [
  { id: 'inicio', label: 'Dashboard', dica: 'Resumo do seu mês e o que fazer agora', icon: LayoutDashboard, grupo: 'inicio' },
  { id: 'orcamentos', label: 'Orçamentos', dica: 'Pedidos de clientes e conversas do WhatsApp', icon: Inbox, grupo: 'vendas' },
  { id: 'contratos', label: 'Contratos', dica: 'Vendas já fechadas e pagamentos de cada uma', icon: FileText, grupo: 'vendas' },
  { id: 'producao', label: 'Produção', dica: 'Edição de cada trabalho fechado, até entregar ao cliente', icon: Clapperboard, grupo: 'vendas' },
  { id: 'projetos', label: 'Projetos mensais', curto: 'Mensais', dica: 'Clientes mensais, entregas avulsas e aprovação do cliente', icon: FolderKanban, grupo: 'vendas' },
  { id: 'agenda', label: 'Agenda', dica: 'Seus trabalhos e compromissos por data', icon: Calendar, grupo: 'vendas' },
  { id: 'clientes', label: 'Clientes', dica: 'Todos os seus clientes e dados de contato', icon: ContactRound, grupo: 'vendas' },
  { id: 'vendas', label: 'Vendas', dica: 'Números e resultado das suas vendas', icon: BarChart3, grupo: 'vendas' },
  { id: 'conteudo', label: 'Conteúdo', dica: 'Pautas, cronograma, aprovação e feed das redes sociais', icon: Megaphone, grupo: 'marketing' },
  { id: 'financeiro', label: 'Financeiro', dica: 'Entradas, gastos e quanto sobra', icon: DollarSign, grupo: 'financeiro' },
  { id: 'precificacao', label: 'Precificação & Caixa', curto: 'Caixa', dica: 'Quanto cobrar e como dividir o dinheiro', icon: Calculator, grupo: 'financeiro' },
  { id: 'notas-fiscais', label: 'Notas Fiscais', curto: 'Notas', dica: 'Emitir e enviar a nota de cada serviço', icon: Receipt, grupo: 'financeiro' },
  { id: 'contratos-digitais', label: 'Contratos Digitais', curto: 'Digitais', dica: 'Modelos de contrato e envio para assinar', icon: FileSignature, grupo: 'sistema' },
  { id: 'integracoes', label: 'Integrações', dica: 'Conectar WhatsApp, Google e outros', icon: Plug, grupo: 'sistema' },
  { id: 'configuracoes', label: 'Configurações', dica: 'Seus dados, senha e preferências', icon: Settings2, grupo: 'sistema' },
  { id: 'admin', label: 'Administração', curto: 'Admin', dica: 'Gestão da plataforma', icon: ShieldCheck, grupo: 'sistema' },
];
/** Barra do celular: 4 atalhos fixos + "Mais". */
const ABAS_BARRA_CELULAR: Aba[] = ['inicio', 'agenda', 'orcamentos', 'contratos'];

function isAbaValida(value: string | null): value is Aba {
  return ABAS_VALIDAS.some((item) => item === value);
}

interface Config extends ConfiguracoesFinanceiras, ConfiguracoesProdutora, ConfiguracoesUsuario {
  nome_estudio?: string;
  nome_responsavel?: string | null;
  meta_mensal?: number;
  whatsapp_conectado?: boolean;
  whatsapp_criar_cards_auto?: boolean;
  status_conta?: string | null;
  whatsapp_instancia_nome?: string;
  whatsapp_webhook_token?: string;
  assistente_api_token?: string | null;
  google_access_token?: string | null;
  google_refresh_token?: string | null;
}
interface Agendamento extends AgendamentoCRM { tipo_trabalho?: string; status?: string; contrato_id?: string | null; }
type StatusConexaoGoogle = 'conectado' | 'desconectado' | 'token_expirado' | 'erro_api';
const GOOGLE_EVENTOS_CACHE_KEY = 'crm_google_eventos_cache';


export default function CRMPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [aba, setAba] = useState<Aba>('inicio');
  const [abaInicializada, setAbaInicializada] = useState(false);
  // Só o administrador do CRM vê a aba Administração.
  const [ehAdmin, setEhAdmin] = useState(false);
  useEffect(() => {
    let ativo = true;
    fetch('/api/admin/status', { cache: 'no-store' })
      .then((resposta) => resposta.json() as Promise<{ admin?: boolean }>)
      .then((dados) => {
        if (!ativo) return;
        setEhAdmin(Boolean(dados.admin));
        if (!dados.admin) setAba((atual) => (atual === 'admin' ? 'inicio' : atual));
      })
      .catch(() => undefined);
    return () => { ativo = false; };
  }, []);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const avisar = useAviso();

  const [config, setConfig] = useState<Config>({
    nome_estudio: 'Erick Nascimento',
    meta_mensal: 10000,
    ...CONFIGURACOES_FINANCEIRAS_PADRAO,
    ...CONFIGURACOES_PRODUTORA_PADRAO,
    ...CONFIGURACOES_USUARIO_PADRAO,
    whatsapp_conectado: false,
    whatsapp_criar_cards_auto: true,
    whatsapp_instancia_nome: '',
    whatsapp_webhook_token: '',
    assistente_api_token: null,
  });
  const [templatesContrato, setTemplatesContrato] = useState<ContratoTemplate[]>([]);
  const [primeiroAcessoPendente, setPrimeiroAcessoPendente] = useState(false);
  const [visaoFinanceiro, setVisaoFinanceiro] = useState<'lancamentos' | 'analise'>('analise');
  const [contratos, setContratos] = useState<ContratoCRM[]>([]);
  const [clientes, setClientes] = useState<ClienteAcervo[]>([]);
  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([]);
  const [financeiro, setFinanceiro] = useState<LancamentoFinanceiroCRM[]>([]);
  const [trabalhosEdicao, setTrabalhosEdicao] = useState<TrabalhoEdicaoCRM[]>([]);
  const [orcamentosLeads, setOrcamentosLeads] = useState<OrcamentoLeadCRM[]>([]);
  const [conversasWhatsapp, setConversasWhatsapp] = useState<ConversaWhatsappCRM[]>([]);
  const [webhooksFormularios, setWebhooksFormularios] = useState<WebhookFormularioCRM[]>([]);

  const [modalContrato, setModalContrato] = useState(false);
  const [rascunhoContrato, setRascunhoContrato] = useState<RascunhoContrato | null>(null);
  const [contratoEmFoco, setContratoEmFoco] = useState<{ id: string; n: number; editar?: boolean } | null>(null);
  const [orcamentoEmFoco, setOrcamentoEmFoco] = useState<{ id: string; n: number } | null>(null);
  const [versaoDados, setVersaoDados] = useState(0);
  const [telefonesNaoLidos, setTelefonesNaoLidos] = useState<string[]>([]);
  const [notasNaoEnviadas, setNotasNaoEnviadas] = useState(0);
  const [respostasConteudo, setRespostasConteudo] = useState(0);
  const fecharModalContrato = useCallback(() => {
    setModalContrato(false);
    setRascunhoContrato(null);
  }, []);
  const [eventosGoogle, setEventosGoogle] = useState<EventoGoogle[]>([]);
  const [sincronizandoGoogle, setSincronizandoGoogle] = useState(false);
  const [agendaCarregada, setAgendaCarregada] = useState(false);
  const [googleConectado, setGoogleConectado] = useState(false);
  const [statusConexaoGoogle, setStatusConexaoGoogle] = useState<StatusConexaoGoogle>('desconectado');
  const [mensagemConexaoGoogle, setMensagemConexaoGoogle] = useState('');
  const [ultimaSincronizacaoGoogle, setUltimaSincronizacaoGoogle] = useState('');
  const [totalEventosGoogle, setTotalEventosGoogle] = useState(0);
  const [googleCacheRestored, setGoogleCacheRestored] = useState(false);
  const sincronizacaoAutomaticaExecutada = useRef(false);
  const googleCacheExists = useRef(false);
  const [acaoAgendaSolicitada, setAcaoAgendaSolicitada] = useState<AcaoAgendaSolicitada | null>(null);
  const sequenciaAcaoAgenda = useRef(0);

  const notificar = useCallback((mensagem: string, erro = false) => {
    if (erro) console.warn('[diagnostico-contrato] aviso de erro', mensagem);
    avisar({ tipo: erro ? 'erro' : 'sucesso', texto: mensagem, duracaoMs: erro ? 6000 : 4200 });
  }, [avisar]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const cached = window.sessionStorage.getItem(GOOGLE_EVENTOS_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as {
            eventos?: unknown;
            statusConexao?: unknown;
            mensagem?: unknown;
            ultimaSincronizacao?: unknown;
            totalEventos?: unknown;
          };
          if (Array.isArray(parsed.eventos)) {
            googleCacheExists.current = true;
            setEventosGoogle(parsed.eventos as EventoGoogle[]);
            setAgendaCarregada(true);
          }
          if (
            parsed.statusConexao === 'conectado' ||
            parsed.statusConexao === 'desconectado' ||
            parsed.statusConexao === 'token_expirado' ||
            parsed.statusConexao === 'erro_api'
          ) {
            setStatusConexaoGoogle(parsed.statusConexao);
            setGoogleConectado(parsed.statusConexao === 'conectado');
          }
          if (typeof parsed.mensagem === 'string') setMensagemConexaoGoogle(parsed.mensagem);
          if (typeof parsed.ultimaSincronizacao === 'string') {
            setUltimaSincronizacaoGoogle(parsed.ultimaSincronizacao);
          }
          if (typeof parsed.totalEventos === 'number') setTotalEventosGoogle(parsed.totalEventos);
        }
      } catch (error) {
        console.warn('Não foi possível restaurar o cache dos eventos Google.', error);
      } finally {
        setGoogleCacheRestored(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!googleCacheRestored) return;
    try {
      window.sessionStorage.setItem(GOOGLE_EVENTOS_CACHE_KEY, JSON.stringify({
        eventos: eventosGoogle,
        statusConexao: statusConexaoGoogle,
        mensagem: mensagemConexaoGoogle,
        ultimaSincronizacao: ultimaSincronizacaoGoogle,
        totalEventos: totalEventosGoogle,
      }));
    } catch (error) {
      console.warn('Não foi possível salvar o cache dos eventos Google.', error);
    }
  }, [
    eventosGoogle,
    googleCacheRestored,
    mensagemConexaoGoogle,
    statusConexaoGoogle,
    totalEventosGoogle,
    ultimaSincronizacaoGoogle,
  ]);

  const selecionarAba = useCallback((novaAba: Aba) => {
    if (novaAba === aba) return;
    setAba(novaAba);
    if (novaAba !== 'contratos') setModalContrato(false);
    if (novaAba === 'agenda' && !sincronizacaoAutomaticaExecutada.current) {
      setAgendaCarregada(googleCacheExists.current);
    }

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('crm_aba_ativa', novaAba);
      } catch (error) {
        console.warn('Não foi possível persistir a aba ativa no navegador.', error);
      }
      window.history.pushState({}, '', `/?aba=${novaAba}`);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [aba]);

  const itensVisiveis = useMemo(() => ITENS_NAVEGACAO.filter((item) => item.id !== 'admin' || ehAdmin), [ehAdmin]);
  // Contatos bloqueados (pessoais) não contam em lugar nenhum.
  const telefonesBloqueados = useMemo(
    () => new Set(orcamentosLeads.filter((l) => l.bloqueado).map((l) => digitosTelefone(l.cliente_telefone || '')).filter(Boolean)),
    [orcamentosLeads],
  );
  // Relatórios (Vendas) sem os contatos pessoais bloqueados.
  const leadsAtivos = useMemo(() => orcamentosLeads.filter((l) => !l.bloqueado), [orcamentosLeads]);
  const conversasAtivas = useMemo(
    () => conversasWhatsapp.filter((c) => !telefonesBloqueados.has(digitosTelefone(c.cliente_telefone || ''))),
    [conversasWhatsapp, telefonesBloqueados],
  );
  const naoLidasWhatsapp = useMemo(
    () => telefonesNaoLidos.filter((t) => !telefonesBloqueados.has(t)).length,
    [telefonesNaoLidos, telefonesBloqueados],
  );
  // Menu Orçamentos: quantos clientes pedem atenção (orçamento novo ou mensagem sem ler), sem contar a mesma pessoa duas vezes.
  const clientesPedindoAtencao = useMemo(() => {
    const chaves = new Set<string>();
    for (const lead of orcamentosLeads) {
      if (lead.bloqueado || etapaDoStatus(lead.status) !== 'novo') continue;
      chaves.add(digitosTelefone(lead.cliente_telefone || '') || `id:${lead.id}`);
    }
    for (const t of telefonesNaoLidos) if (!telefonesBloqueados.has(t)) chaves.add(t);
    return chaves.size;
  }, [orcamentosLeads, telefonesNaoLidos, telefonesBloqueados]);

  const contadoresNavegacao = useMemo<Partial<Record<Aba, number>>>(() => ({
    orcamentos: clientesPedindoAtencao,
    // Produção: trabalhos atrasados (o número aparece vermelho no menu).
    'notas-fiscais': notasNaoEnviadas,
    conteudo: respostasConteudo,
    producao: trabalhosEdicao.filter((t) => t.etapa !== 'entregue' && !t.arquivado && t.prazo_entrega && t.prazo_entrega.slice(0, 10) < dataLocalHoje()).length,
  }), [clientesPedindoAtencao, trabalhosEdicao, notasNaoEnviadas, respostasConteudo]);

  // Topo: valor recebido no ano (nível do estúdio) e avisos do sino
  const recebidoAno = useMemo(() => {
    // A data de hoje é lida só dentro do filtro (nunca na montagem estática da página).
    return financeiro
      .filter((l) => l.tipo === 'receita' && l.status === 'pago' && (l.data_pagamento || l.data_vencimento || '').slice(0, 4) === dataLocalHoje().slice(0, 4))
      .reduce((soma, l) => soma + (Number(l.valor) || 0), 0);
  }, [financeiro]);
  const avisosSino = useMemo<AvisoSino<Aba>[]>(() => [
    { id: 'whatsapp', texto: 'Mensagens novas de clientes', quantidade: naoLidasWhatsapp, aba: 'orcamentos' },
    { id: 'followup', texto: 'Follow-ups para fazer hoje', quantidade: orcamentosLeads.filter((l) => !l.bloqueado && followUpVencido(l)).length, aba: 'orcamentos' },
    { id: 'producao', texto: 'Trabalhos de edição atrasados', quantidade: contadoresNavegacao.producao || 0, aba: 'producao' },
    { id: 'notas', texto: 'Notas fiscais não enviadas ao cliente', quantidade: notasNaoEnviadas, aba: 'notas-fiscais' },
    { id: 'conteudo', texto: 'Respostas de clientes na aprovação de conteúdo', quantidade: respostasConteudo, aba: 'conteudo' },
    { id: 'assinatura', texto: 'Contratos aguardando assinatura', quantidade: contratos.filter((c) => ['aguardando_assinatura', 'pendente'].includes(String(c.status))).length, aba: 'contratos' },
  ], [naoLidasWhatsapp, orcamentosLeads, contadoresNavegacao, notasNaoEnviadas, contratos, respostasConteudo]);

  // Conteúdo: clientes que responderam na página de aprovação e a equipe ainda não viu (sino e menu)
  useEffect(() => {
    let ativo = true;
    const atualizar = () => { void contarRespostasNovasConteudo().then((n) => { if (ativo) setRespostasConteudo(n); }); };
    atualizar();
    const aCada = window.setInterval(atualizar, 120000);
    window.addEventListener(EVENTO_CONTEUDO_ATUALIZADO, atualizar);
    return () => { ativo = false; window.clearInterval(aCada); window.removeEventListener(EVENTO_CONTEUDO_ATUALIZADO, atualizar); };
  }, [versaoDados]);

  // Notas fiscais emitidas e ainda não enviadas ao cliente (número no menu)
  useEffect(() => {
    let ativo = true;
    const atualizar = () => { if (!avisoEnvioNotaAtivo()) { setNotasNaoEnviadas(0); return; } void contarNotasNaoEnviadas().then((n) => { if (ativo) setNotasNaoEnviadas(n); }); };
    atualizar();
    window.addEventListener('crm:notas-atualizadas', atualizar);
    return () => { ativo = false; window.removeEventListener('crm:notas-atualizadas', atualizar); };
  }, [versaoDados]);

  // Mensagens de clientes ainda não lidas no WhatsApp (menu e título da aba)
  useEffect(() => {
    let ativo = true;
    void createClient()
      .from('conversas_whatsapp')
      .select('cliente_telefone')
      .neq('direcao', 'saida')
      .is('lida_em', null)
      .limit(1000)
      .then(({ data, error }) => {
        if (ativo && !error) setTelefonesNaoLidos((data || []).map((m) => digitosTelefone(String(m.cliente_telefone || ''))).filter(Boolean));
      });
    return () => { ativo = false; };
  }, [versaoDados]);

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = naoLidasWhatsapp > 0 ? `(${naoLidasWhatsapp}) ${base}` : base;
  }, [naoLidasWhatsapp]);

  const solicitarNovoAgendamento = useCallback((data: string) => {
    setAcaoAgendaSolicitada({
      id: ++sequenciaAcaoAgenda.current,
      tipo: 'novo',
      data,
    });
    selecionarAba('agenda');
  }, [selecionarAba]);

  const solicitarAberturaEventoAgenda = useCallback((eventoId: string) => {
    setAcaoAgendaSolicitada({
      id: ++sequenciaAcaoAgenda.current,
      tipo: 'abrir',
      eventoId,
    });
    selecionarAba('agenda');
  }, [selecionarAba]);

  const concluirAcaoAgenda = useCallback((id: number) => {
    setAcaoAgendaSolicitada((atual) => atual?.id === id ? null : atual);
  }, []);

  const recarregar = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/login'); return; }
    const [dados, trabalhos, leads, conversas, webhooks] = await Promise.all([
      carregarDadosCRM(),
      listarTrabalhosEdicao(),
      listarOrcamentosLeads(),
      listarConversasWhatsapp(),
      listarWebhooksFormularios(),
    ]);
    if (dados.config) {
      setConfig({
        ...dados.config,
        whatsapp_conectado: dados.config.whatsapp_conectado === true,
        whatsapp_criar_cards_auto: dados.config.whatsapp_criar_cards_auto !== false,
        whatsapp_instancia_nome: dados.config.whatsapp_instancia_nome || '',
        whatsapp_webhook_token: dados.config.whatsapp_webhook_token || '',
        assistente_api_token: dados.config.assistente_api_token || null,
      });
    }
    setTemplatesContrato(dados.templatesContrato);
    setPrimeiroAcessoPendente(dados.primeiroAcessoPendente);
    setContratos(dados.contratos as ContratoCRM[]);
    setClientes(dados.clientes as ClienteAcervo[]);
    setAgendamentos((atuais) => {
      const agendamentosAtuais = new Map(atuais.map((item) => [item.id, item]));
      return (dados.agendamentos as Agendamento[]).filter((item) => (item.status as string) !== 'cancelado').map((item) => ({
        ...item,
        google_event_id: item.google_event_id || agendamentosAtuais.get(item.id)?.google_event_id,
      }));
    });
    // Parcelas e reservas de contratos cancelados saem das contas e da agenda.
    setFinanceiro((dados.financeiro as LancamentoFinanceiroCRM[]).filter((item) => item.status !== 'cancelado'));
    setTrabalhosEdicao(trabalhos);
    setOrcamentosLeads(leads);
    setConversasWhatsapp(conversas);
    setWebhooksFormularios(webhooks);
    setLoading(false);
  }, [router, supabase]);

  // Tudo que vai para a Lixeira mostra um aviso com "Desfazer" (8 segundos).
  useEffect(() => {
    const aoExcluir = (evento: Event) => {
      const { id, titulo } = (evento as CustomEvent<{ id: string; titulo: string }>).detail || {};
      if (!id) return;
      avisar({
        tipo: 'info',
        texto: `"${titulo}" foi para a Lixeira.`,
        duracaoMs: 8000,
        acao: {
          rotulo: 'Desfazer',
          onClick: () => {
            void recuperarDaLixeira(id)
              .then(() => {
                avisar({ tipo: 'sucesso', texto: `"${titulo}" voltou para o lugar.` });
              })
              .catch((erro) => avisar({ tipo: 'erro', texto: erro instanceof Error ? erro.message : 'Não foi possível recuperar.', duracaoMs: 7000 }));
          },
        },
      });
    };
    const aoRecuperar = () => {
      void recarregar();
      setVersaoDados((v) => v + 1);
    };
    window.addEventListener(EVENTO_LIXEIRA, aoExcluir);
    window.addEventListener(EVENTO_RECUPERADO, aoRecuperar);
    return () => {
      window.removeEventListener(EVENTO_LIXEIRA, aoExcluir);
      window.removeEventListener(EVENTO_RECUPERADO, aoRecuperar);
    };
  }, [avisar, recarregar]);

  useEffect(() => {
    // Link de convite ou de senha nova que caiu na página inicial: segue para criar a senha.
    if (/access_token=|error_description=/.test(window.location.hash)) {
      window.location.replace(`/definir-senha${window.location.hash}`);
      return;
    }
    const initialLoad = window.setTimeout(() => {
      void (async () => {
        await recarregar();
        // Evento que já passou entra sozinho na Edição.
        const novos = await criarTrabalhosEdicaoPendentes();
        if (novos > 0) {
          notificar(novos === 1 ? '1 trabalho entrou em Edição (o evento já aconteceu).' : `${novos} trabalhos entraram em Edição (os eventos já aconteceram).`);
          void recarregar();
        }
      })();
    }, 0);

    // Qualquer mudança em uma aba (ou em outro aparelho) atualiza todas, sem recarregar a página.
    let timer: number | undefined;
    const atualizarTudo = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void recarregar();
        setVersaoDados((v) => v + 1);
      }, 800);
    };
    const channel = supabase
      .channel('crm-dados-ao-vivo')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'contratos' }, (payload) => {
        const novo = payload.new as ContratoCRM;
        const antigo = payload.old as Partial<ContratoCRM>;
        if (novo.status === 'assinado' && antigo.status !== 'assinado') notificar(`Contrato "${novo.titulo_projeto}" assinado!`);
        atualizarTudo();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contratos' }, atualizarTudo)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'contratos' }, atualizarTudo)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clientes' }, atualizarTudo)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orcamentos_leads' }, atualizarTudo)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversas_whatsapp' }, atualizarTudo)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversas_whatsapp' }, atualizarTudo)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, atualizarTudo)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lancamentos_financeiros' }, atualizarTudo)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trabalhos_edicao' }, atualizarTudo)
      .subscribe();
    return () => {
      window.clearTimeout(initialLoad);
      window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [notificar, recarregar, supabase]);

  async function handleCriarContrato(input: NovoContratoInput): Promise<boolean | { token: string; id: string }> {
    setSalvando(true);
    try {
      const resultado = await criarContratoIntegrado(input);
      setContratos((atuais) => [
        {
          ...resultado.contrato,
          clientes: {
            nome: input.clienteNome,
            whatsapp: input.clienteWhatsapp,
            email: input.clienteEmail,
          },
        } as ContratoCRM,
        ...atuais.filter((item) => item.id !== resultado.contrato.id),
      ]);
      if (resultado.erroGoogle) {
        notificar(`Contrato e pré-reserva criados, mas a sincronização Google falhou: ${resultado.erroGoogle}`, true);
      } else {
        const extras = [
          resultado.clienteReaproveitado ? 'Cliente já cadastrado: usei o mesmo cadastro.' : '',
          input.orcamentoId ? 'O orçamento foi para Contrato fechado.' : '',
        ].filter(Boolean).join(' ');
        notificar(`${resultado.googleSincronizado
          ? 'Contrato, pré-reserva, parcelas e evento Google criados!'
          : 'Contrato, pré-reserva e parcelas criados. Google Calendar desconectado; evento mantido no CRM.'}${extras ? ` ${extras}` : ''}`);
      }

      try {
        await recarregar();
      } catch (error) {
        notificar(error instanceof Error ? `Contrato criado, mas não foi possível atualizar a lista: ${error.message}` : 'Contrato criado, mas não foi possível atualizar a lista.', true);
      }
      // Guarda quem criou o contrato (se o SQL do "Criado por" ainda não rodou, só ignora).
      void createClient().from('contratos').update({ criado_por: config.nome_responsavel?.trim() || 'Titular' }).eq('id', resultado.contrato.id).then(() => undefined, () => undefined);
      const tokenNovo = (resultado.contrato as { token_assinatura?: string }).token_assinatura;
      return tokenNovo ? { token: tokenNovo, id: resultado.contrato.id } : true;
    } catch (err) {
      notificar(err instanceof Error ? err.message : 'Erro ao criar contrato.', true);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  const handleAtualizarConversasWhatsapp = useCallback(async (
    ids: string[],
    atualizacao: AtualizacaoConversaWhatsappInput,
  ) => {
    await atualizarConversasWhatsapp(ids, atualizacao);
    await recarregar();
  }, [recarregar]);

  const handleNaoCliente = useCallback(async (telefone: string, nome: string) => {
    await marcarComoNaoCliente(telefone, nome);
    await recarregar();
    notificar('Pronto: esse contato saiu dos números e está em Orçamentos > Bloqueados.');
  }, [recarregar, notificar]);

  async function handleDarBaixa(item: LancamentoFinanceiroCRM) {
    const original = financeiro.find((lancamento) => lancamento.id === item.id);
    if (!original || original.status === 'pago') return;
    setSalvando(true);
    setFinanceiro((atuais) => atuais.map((lancamento) =>
      lancamento.id === item.id
        ? { ...lancamento, status: 'pago', data_pagamento: dataLocalHoje() }
        : lancamento
    ));
    try {
      await darBaixaLancamento(item.id);
      notificar(item.eh_sinal ? 'Sinal pago! A pré-reserva foi confirmada na Agenda.' : 'Lançamento pago!');
    } catch (error) {
      setFinanceiro((atuais) => atuais.map((lancamento) =>
        lancamento.id === item.id
          ? { ...lancamento, status: original.status, data_pagamento: original.data_pagamento }
          : lancamento
      ));
      notificar(error instanceof Error ? error.message : 'Não foi possível registrar o pagamento.', true);
      return;
    } finally {
      setSalvando(false);
    }
    try {
      await recarregar();
    } catch (error) {
      notificar(error instanceof Error ? `Pagamento registrado, mas a lista não foi atualizada: ${error.message}` : 'Pagamento registrado, mas a lista não foi atualizada.', true);
    }
  }

  async function handleEstornarBaixa(item: LancamentoFinanceiroCRM) {
    const original = financeiro.find((lancamento) => lancamento.id === item.id);
    if (!original || original.status !== 'pago') return;

    const agendamentosParaReverter = item.eh_sinal && item.contrato_id
      ? agendamentos.filter((agendamento) =>
        agendamento.contrato_id === item.contrato_id && agendamento.status === 'confirmado'
      )
      : [];
    const idsAgenda = new Set(agendamentosParaReverter.map((agendamento) => agendamento.id));

    setSalvando(true);
    setFinanceiro((atuais) => atuais.map((lancamento) =>
      lancamento.id === item.id
        ? { ...lancamento, status: 'pendente', data_pagamento: null }
        : lancamento
    ));
    if (idsAgenda.size > 0) {
      setAgendamentos((atuais) => atuais.map((agendamento) =>
        idsAgenda.has(agendamento.id) ? { ...agendamento, status: 'pre_reserva' } : agendamento
      ));
    }

    try {
      await estornarBaixaLancamento(item.id);
      notificar(idsAgenda.size > 0
        ? 'Baixa estornada. O evento vinculado voltou para Pré-reserva na Agenda.'
        : 'Baixa estornada. O lançamento voltou para Pendente.');
      try {
        await recarregar();
      } catch (error) {
        notificar(error instanceof Error ? `Baixa estornada, mas a lista não foi atualizada: ${error.message}` : 'Baixa estornada, mas a lista não foi atualizada.', true);
      }
    } catch (error) {
      setFinanceiro((atuais) => atuais.map((lancamento) =>
        lancamento.id === item.id ? original : lancamento
      ));
      if (idsAgenda.size > 0) {
        setAgendamentos((atuais) => atuais.map((agendamento) => {
          const anterior = agendamentosParaReverter.find((itemAgenda) => itemAgenda.id === agendamento.id);
          return anterior ? { ...agendamento, status: anterior.status } : agendamento;
        }));
      }
      notificar(error instanceof Error ? error.message : 'Não foi possível estornar a baixa.', true);
    } finally {
      setSalvando(false);
    }
  }

  async function handleEditarLancamento(
    item: LancamentoFinanceiroCRM,
    dados: LancamentoFinanceiroAtualizacao,
  ): Promise<boolean> {
    const original = financeiro.find((lancamento) => lancamento.id === item.id);
    if (!original) return false;
    setSalvando(true);
    setFinanceiro((atuais) => atuais.map((lancamento) =>
      lancamento.id === item.id ? { ...lancamento, ...dados } : lancamento
    ));
    try {
      await atualizarLancamentoFinanceiro(item.id, dados);
      notificar('Lançamento atualizado!');
      try {
        await recarregar();
      } catch (error) {
        notificar(error instanceof Error ? `Lançamento atualizado, mas a lista não foi atualizada: ${error.message}` : 'Lançamento atualizado, mas a lista não foi atualizada.', true);
      }
      return true;
    } catch (error) {
      setFinanceiro((atuais) => atuais.map((lancamento) =>
        lancamento.id === item.id ? original : lancamento
      ));
      notificar(error instanceof Error ? error.message : 'Não foi possível atualizar o lançamento.', true);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function handleExcluirLancamento(item: LancamentoFinanceiroCRM): Promise<boolean> {
    const indiceOriginal = financeiro.findIndex((lancamento) => lancamento.id === item.id);
    const original = financeiro[indiceOriginal];
    if (!original) return false;

    const outroSinalPago = original.eh_sinal && original.status === 'pago' && original.contrato_id
      ? financeiro.some((lancamento) =>
        lancamento.id !== original.id &&
        lancamento.contrato_id === original.contrato_id &&
        lancamento.eh_sinal &&
        lancamento.status === 'pago'
      )
      : true;
    const agendamentosParaReverter = !outroSinalPago && original.contrato_id
      ? agendamentos.filter((agendamento) =>
        agendamento.contrato_id === original.contrato_id && agendamento.status === 'confirmado'
      )
      : [];
    const idsAgenda = new Set(agendamentosParaReverter.map((agendamento) => agendamento.id));

    setSalvando(true);
    setFinanceiro((atuais) => atuais.filter((lancamento) => lancamento.id !== original.id));
    if (idsAgenda.size > 0) {
      setAgendamentos((atuais) => atuais.map((agendamento) =>
        idsAgenda.has(agendamento.id) ? { ...agendamento, status: 'pre_reserva' } : agendamento
      ));
    }

    try {
      await excluirLancamentoFinanceiro(original.id);
      notificar(idsAgenda.size > 0
        ? 'Lançamento excluído. Como não restou outro sinal pago, o evento voltou para Pré-reserva.'
        : 'Lançamento excluído.');
      try {
        await recarregar();
      } catch (error) {
        notificar(error instanceof Error ? `Lançamento excluído, mas a lista não foi atualizada: ${error.message}` : 'Lançamento excluído, mas a lista não foi atualizada.', true);
      }
      return true;
    } catch (error) {
      setFinanceiro((atuais) => {
        if (atuais.some((lancamento) => lancamento.id === original.id)) return atuais;
        const recuperados = [...atuais];
        recuperados.splice(Math.min(indiceOriginal, recuperados.length), 0, original);
        return recuperados;
      });
      if (idsAgenda.size > 0) {
        setAgendamentos((atuais) => atuais.map((agendamento) => {
          const anterior = agendamentosParaReverter.find((itemAgenda) => itemAgenda.id === agendamento.id);
          return anterior ? { ...agendamento, status: anterior.status } : agendamento;
        }));
      }
      notificar(error instanceof Error ? error.message : 'Não foi possível excluir o lançamento.', true);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function handleExcluirContrato(contrato: ContratoCRM): Promise<boolean> {
    const originalContrato = contratos.find((item) => item.id === contrato.id);
    if (!originalContrato) return false;
    const lancamentosRemovidos = financeiro.filter((item) => item.contrato_id === contrato.id);
    const agendamentosRemovidos = agendamentos.filter((item) => item.contrato_id === contrato.id);
    setSalvando(true);
    setContratos((atuais) => atuais.filter((item) => item.id !== contrato.id));
    setFinanceiro((atuais) => atuais.filter((item) => item.contrato_id !== contrato.id));
    setAgendamentos((atuais) => atuais.filter((item) => item.contrato_id !== contrato.id));

    try {
      await excluirContratoIntegrado(contrato.id);
      notificar('Contrato, pré-reserva e lançamentos vinculados excluídos.');
      try {
        await recarregar();
      } catch (error) {
        notificar(error instanceof Error ? `Contrato excluído, mas a lista não foi atualizada: ${error.message}` : 'Contrato excluído, mas a lista não foi atualizada.', true);
      }
      return true;
    } catch (error) {
      setContratos((atuais) => [originalContrato, ...atuais.filter((item) => item.id !== contrato.id)]);
      setFinanceiro((atuais) => {
        const idsAtuais = new Set(atuais.map((item) => item.id));
        return [...lancamentosRemovidos.filter((item) => !idsAtuais.has(item.id)), ...atuais]
          .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento));
      });
      setAgendamentos((atuais) => {
        const idsAtuais = new Set(atuais.map((item) => item.id));
        return [...agendamentosRemovidos.filter((item) => !idsAtuais.has(item.id)), ...atuais]
          .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
      });
      notificar(error instanceof Error ? error.message : 'Não foi possível excluir o contrato.', true);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function handleCriarDespesa(input: NovaDespesaInput): Promise<boolean> {
    setSalvando(true);
    const idTemporario = `despesa-temporaria-${Date.now()}`;
    const despesaOtimista: LancamentoFinanceiroCRM = {
      id: idTemporario,
      tipo: 'despesa',
      categoria: input.categoria,
      descricao: input.descricao,
      valor: input.valor,
      data_vencimento: input.dataVencimento,
      data_pagamento: input.dataVencimento,
      eh_sinal: false,
      status: 'pago',
      contrato_id: input.contratoId,
    };
    setFinanceiro((atuais) => [despesaOtimista, ...atuais]);
    try {
      await criarDespesa(input);
      notificar('Despesa registrada!');
      try {
        await recarregar();
      } catch (error) {
        notificar(error instanceof Error ? `Despesa registrada, mas a lista não foi atualizada: ${error.message}` : 'Despesa registrada, mas a lista não foi atualizada.', true);
      }
      return true;
    } catch (error) {
      setFinanceiro((atuais) => atuais.filter((item) => item.id !== idTemporario));
      notificar(error instanceof Error ? error.message : 'Não foi possível registrar a despesa.', true);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  const handleSincronizarGoogle = useCallback(async (silencioso = false) => {
    setSincronizandoGoogle(true);
    try {
      const res = await fetch('/api/google/sync');
      const data = await res.json() as {
        conectado?: boolean;
        statusConexao?: StatusConexaoGoogle;
        mensagem?: string;
        totalEventos?: number;
        ultimaSincronizacao?: string;
        eventos?: unknown;
      };
      const statusConexao = data.statusConexao || (res.ok && data.conectado ? 'conectado' : 'erro_api');
      setStatusConexaoGoogle(statusConexao);
      setGoogleConectado(Boolean(data.conectado));
      setMensagemConexaoGoogle(data.mensagem || '');
      if (typeof data.ultimaSincronizacao === 'string') {
        setUltimaSincronizacaoGoogle(data.ultimaSincronizacao);
      }
      const eventos = Array.isArray(data.eventos) ? data.eventos : [];
      if (data.conectado || eventos.length > 0) {
        setEventosGoogle(eventos as EventoGoogle[]);
        setTotalEventosGoogle(typeof data.totalEventos === 'number' ? data.totalEventos : eventos.length);
        const linksCRM = new Map(
          (eventos as EventoGoogle[])
            .filter((evento) => evento.agendamentoId)
            .map((evento) => [evento.agendamentoId as string, evento.id])
        );
        if (linksCRM.size > 0) {
          setAgendamentos((atuais) => atuais.map((item) => {
            const googleEventId = linksCRM.get(item.id);
            return googleEventId && item.google_event_id !== googleEventId
              ? { ...item, google_event_id: googleEventId }
              : item;
          }));
        }
      }
      if (!res.ok || statusConexao !== 'conectado') {
        const mensagem = data.mensagem || 'Não foi possível concluir a sincronização com o Google Calendar.';
        if (!silencioso) notificar(mensagem);
        return false;
      }
      if (!silencioso) {
        notificar(`${data.totalEventos ?? eventos.length} evento(s) sincronizado(s) do Google Calendar.`);
      }
      return true;
    } catch (error) {
      setGoogleConectado(false);
      setStatusConexaoGoogle('erro_api');
      setMensagemConexaoGoogle(error instanceof Error ? error.message : 'Falha ao conectar com o Google Calendar.');
      if (!silencioso) {
        notificar(error instanceof Error ? error.message : 'Falha ao conectar com o Google Agenda.');
      }
      return false;
    } finally {
      setSincronizandoGoogle(false);
      setAgendaCarregada(true);
    }
  }, [notificar]);

  const handleSincronizarManual = useCallback(
    () => handleSincronizarGoogle(false),
    [handleSincronizarGoogle]
  );

  async function handleCriarWebhookFormulario(input: NovoWebhookFormularioInput) {
    const webhook = await criarWebhookFormulario(input);
    setWebhooksFormularios((atuais) => [webhook, ...atuais.filter((item) => item.id !== webhook.id)]);
    notificar('Webhook criado.');
    return webhook;
  }

  async function handleAlternarWebhookFormulario(id: string, ativo: boolean) {
    try {
      const webhook = await alternarAtivoWebhookFormulario(id, ativo);
      setWebhooksFormularios((atuais) => atuais.map((item) => item.id === webhook.id ? webhook : item));
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível alterar o webhook.', true);
      return false;
    }
  }

  async function handleExcluirWebhookFormulario(id: string) {
    try {
      await excluirWebhookFormulario(id);
      setWebhooksFormularios((atuais) => atuais.filter((item) => item.id !== id));
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível excluir o webhook.', true);
      return false;
    }
  }

  async function handleAtualizarIntegracoes(input: ConfiguracoesIntegracoesInput) {
    try {
      await atualizarConfigIntegracoes(input);
      setConfig((atual) => ({ ...atual, ...input }));
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível atualizar as integrações.', true);
      return false;
    }
  }

  async function handleRotacionarTokenAssistant() {
    try {
      const token = await rotacionarTokenAssistente();
      setConfig((atual) => ({ ...atual, assistente_api_token: token }));
      return token;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível gerar um novo token.', true);
      return null;
    }
  }

  async function handleDesconectarGoogle() {
    const response = await fetch('/api/integrations/google/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmar: true }),
    });
    const result = await response.json() as { ok?: boolean; error?: string };
    if (!response.ok || !result.ok) {
      throw new Error(result.error || 'Não foi possível desconectar o Google Agenda.');
    }
    setConfig((atual) => ({ ...atual, google_access_token: null, google_refresh_token: null }));
    setGoogleConectado(false);
    setStatusConexaoGoogle('desconectado');
    setMensagemConexaoGoogle('');
    setUltimaSincronizacaoGoogle('');
    setTotalEventosGoogle(0);
    setEventosGoogle((atuais) => atuais.filter((evento) => evento.origem === 'crm'));
    setAgendaCarregada(true);
    googleCacheExists.current = false;
    notificar('A autorização do Google Agenda foi revogada.');
    return true;
  }

  const handleEventoCriado = useCallback((
    evento: EventoGoogle | null,
    agendamento: AgendamentoCRM | null,
    optimisticId?: string
  ) => {
    setAgendamentos((atuais) => [
      ...(agendamento ? [agendamento] : []),
      ...atuais.filter((item) => item.id !== agendamento?.id && item.id !== optimisticId),
    ]);
    if (evento) {
      setEventosGoogle((atuais) => [
        evento,
        ...atuais.filter((item) => item.id !== evento.id),
      ]);
      setGoogleConectado(true);
      setStatusConexaoGoogle('conectado');
      setMensagemConexaoGoogle('');
      setUltimaSincronizacaoGoogle(new Date().toISOString());
      setTotalEventosGoogle((total) => total + 1);
    }
  }, []);

  const handleEventoAtualizado = useCallback((atualizado: AgendamentoCRM) => {
    setAgendamentos((atuais) => atuais.map((item) =>
      item.id === atualizado.id ? { ...item, ...atualizado } : item
    ));
    setEventosGoogle((atuais) => atuais.map((item) =>
      item.agendamentoId === atualizado.id
        ? { ...item, status: atualizado.status }
        : item
    ));
  }, []);

  const handleEventoGoogleAtualizado = useCallback((atualizado: EventoGoogle) => {
    setEventosGoogle((atuais) => atuais.map((item) =>
      item.id === atualizado.id && (item.calendarId || 'primary') === (atualizado.calendarId || 'primary')
        ? { ...item, ...atualizado }
        : item
    ));
  }, []);

  const handleEventoExcluido = useCallback((eventId: string, agendamentoId?: string, calendarId?: string) => {
    setEventosGoogle((atuais) => atuais.filter((item) =>
      item.id !== eventId || (item.calendarId || 'primary') !== (calendarId || 'primary')
    ));
    if (!eventId.startsWith('crm-')) {
      setTotalEventosGoogle((total) => Math.max(0, total - 1));
    }
    if (agendamentoId) {
      setAgendamentos((atuais) => atuais.filter((item) => item.id !== agendamentoId));
    } else if (eventId.startsWith('crm-')) {
      const crmId = eventId.slice(4);
      setAgendamentos((atuais) => atuais.filter((item) => item.id !== crmId));
    }
  }, []);

  useEffect(() => {
    function aplicarAbaDaNavegacao() {
      const url = new URL(window.location.href);
      const googleConectadoNaUrl = url.searchParams.get('google') === 'conectado';
      const googleErroNaUrl = url.searchParams.get('google') === 'erro';
      if (googleErroNaUrl) {
        const motivo = url.searchParams.get('motivo');
        const texto = motivo === 'negado'
          ? 'Você não autorizou o Google Agenda. Para conectar, tente de novo e marque a permissão.'
          : motivo === 'expirou'
            ? 'A conexão com o Google expirou antes de terminar. Tente conectar de novo.'
            : 'Não foi possível conectar o Google agora. Tente de novo em instantes.';
        window.setTimeout(() => avisar({ tipo: 'erro', texto, duracaoMs: 8000 }), 600);
      }
      let novaAba: Aba;

      if (googleConectadoNaUrl || googleErroNaUrl) {
        novaAba = 'agenda';
        url.search = '';
        url.searchParams.set('aba', novaAba);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } else {
        const abaDaUrl = url.searchParams.get('aba');
        if (isAbaValida(abaDaUrl)) {
          novaAba = abaDaUrl;
        } else {
          let abaSalva: string | null = null;
          try {
            abaSalva = window.localStorage.getItem('crm_aba_ativa');
          } catch (error) {
            console.warn('Não foi possível ler a aba ativa salva no navegador.', error);
          }
          novaAba = isAbaValida(abaSalva) ? abaSalva : 'inicio';
        }

        if (abaDaUrl !== novaAba) {
          url.searchParams.set('aba', novaAba);
          window.history.replaceState(
            {},
            '',
            `${url.pathname}?${url.searchParams.toString()}${url.hash}`
          );
        }
      }

      setAba(novaAba);
      setAbaInicializada(true);
      if (novaAba === 'agenda') {
        if (!sincronizacaoAutomaticaExecutada.current) setAgendaCarregada(false);
      } else {
        setAgendaCarregada(true);
      }
      try {
        window.localStorage.setItem('crm_aba_ativa', novaAba);
      } catch (error) {
        console.warn('Não foi possível persistir a aba ativa no navegador.', error);
      }
    }

    window.addEventListener('popstate', aplicarAbaDaNavegacao);
    aplicarAbaDaNavegacao();
    return () => window.removeEventListener('popstate', aplicarAbaDaNavegacao);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!abaInicializada) return;
    if (!googleCacheRestored) return;
    if (aba !== 'agenda' || sincronizacaoAutomaticaExecutada.current) return;

    const initialSync = window.setTimeout(() => {
      if (sincronizacaoAutomaticaExecutada.current) return;
      sincronizacaoAutomaticaExecutada.current = true;
      void handleSincronizarGoogle(true);
    }, 0);
    return () => window.clearTimeout(initialSync);
  }, [aba, abaInicializada, googleCacheRestored, handleSincronizarGoogle]);

  async function handleAtualizarMeta(novaMeta: number): Promise<boolean> {
    const metaAnterior = config.meta_mensal;
    setConfig((atual) => ({ ...atual, meta_mensal: novaMeta }));
    try {
      await atualizarMetaMensal(novaMeta);
      notificar('Meta mensal atualizada!');
      return true;
    } catch (error) {
      setConfig((atual) => ({ ...atual, meta_mensal: metaAnterior }));
      notificar(error instanceof Error ? error.message : 'Não foi possível atualizar a meta mensal.', true);
      return false;
    }
  }

  async function handleCriarTrabalhoEdicao(input: NovoTrabalhoEdicaoInput): Promise<boolean> {
    try {
      const trabalho = await criarTrabalhoEdicao(input);
      setTrabalhosEdicao((atuais) => [trabalho, ...atuais]);
      notificar('Trabalho adicionado à pós-produção.');
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível criar o trabalho em edição.', true);
      return false;
    }
  }

  async function handleAtualizarEtapaEdicao(
    id: string,
    etapa: EtapaTrabalhoEdicao,
  ): Promise<boolean> {
    try {
      const trabalho = await atualizarEtapaTrabalhoEdicao(id, etapa);
      setTrabalhosEdicao((atuais) => atuais.map((item) => item.id === id ? trabalho : item));
      notificar('Etapa de pós-produção atualizada.');
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível atualizar a etapa.', true);
      return false;
    }
  }

  async function handleExcluirTrabalhoEdicao(id: string): Promise<boolean> {
    try {
      await excluirTrabalhoEdicao(id);
      setTrabalhosEdicao((atuais) => atuais.filter((item) => item.id !== id));
      notificar('Trabalho removido da pós-produção.');
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível remover o trabalho.', true);
      return false;
    }
  }

  async function handleCriarOrcamentoLead(input: NovoOrcamentoLeadInput): Promise<OrcamentoLeadCRM | null> {
    try {
      const orcamento = await criarOrcamentoLead(input);
      setOrcamentosLeads((atuais) => [orcamento, ...atuais]);
      notificar('Orçamento cadastrado!');
      return orcamento;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível cadastrar o orçamento.', true);
      return null;
    }
  }

  async function handleAtualizarOrcamentoLead(
    id: string,
    input: AtualizacaoOrcamentoLeadInput,
  ): Promise<OrcamentoLeadCRM | null> {
    try {
      const orcamento = await atualizarStatusOrcamentoLead(id, input);
      setOrcamentosLeads((atuais) => atuais.map((item) => item.id === id ? orcamento : item));
      notificar(input.status === 'fechado' ? 'Orçamento marcado como fechado!' : 'Status do orçamento atualizado.');
      return orcamento;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível atualizar o orçamento.', true);
      return null;
    }
  }

  async function handleExcluirOrcamentoLead(id: string): Promise<boolean> {
    try {
      await excluirOrcamentoLead(id);
      setOrcamentosLeads((atuais) => atuais.filter((item) => item.id !== id));
      notificar('Orçamento removido.');
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível excluir o orçamento.', true);
      return false;
    }
  }

  async function handleAtualizarConfiguracoes(
    dados: Partial<ConfiguracoesFinanceiras>,
  ): Promise<boolean> {
    const configAnterior = config;
    setConfig((atual) => ({ ...atual, ...dados }));
    try {
      await atualizarConfiguracoesFinanceiras(dados);
      notificar('Configurações financeiras atualizadas!');
      return true;
    } catch (error) {
      const rollback: Partial<ConfiguracoesFinanceiras> = {};
      if (dados.regime_tributario !== undefined) rollback.regime_tributario = configAnterior.regime_tributario;
      if (dados.aliquota_imposto !== undefined) rollback.aliquota_imposto = configAnterior.aliquota_imposto;
      if (dados.pct_equipamentos !== undefined) rollback.pct_equipamentos = configAnterior.pct_equipamentos;
      if (dados.pct_caixa_livre !== undefined) rollback.pct_caixa_livre = configAnterior.pct_caixa_livre;
      if (dados.pct_operacional !== undefined) rollback.pct_operacional = configAnterior.pct_operacional;
      if (dados.pct_pro_labore !== undefined) rollback.pct_pro_labore = configAnterior.pct_pro_labore;
      if (dados.pct_fixos_manual !== undefined) rollback.pct_fixos_manual = configAnterior.pct_fixos_manual;
      if (dados.custo_km_moto !== undefined) rollback.custo_km_moto = configAnterior.custo_km_moto;
      if (dados.custo_km_carro !== undefined) rollback.custo_km_carro = configAnterior.custo_km_carro;
      if (dados.taxa_cliente_km_moto !== undefined) rollback.taxa_cliente_km_moto = configAnterior.taxa_cliente_km_moto;
      if (dados.taxa_cliente_km_carro !== undefined) rollback.taxa_cliente_km_carro = configAnterior.taxa_cliente_km_carro;
      if (dados.raio_isento_km !== undefined) rollback.raio_isento_km = configAnterior.raio_isento_km;
      if (dados.custos_fixos_mensais !== undefined) rollback.custos_fixos_mensais = configAnterior.custos_fixos_mensais;
      if (dados.margem_seguranca_fixos !== undefined) rollback.margem_seguranca_fixos = configAnterior.margem_seguranca_fixos;
      if (dados.destino_transbordo_fixos !== undefined) rollback.destino_transbordo_fixos = configAnterior.destino_transbordo_fixos;
      setConfig((atual) => ({ ...atual, ...rollback }));
      notificar(error instanceof Error ? error.message : 'Não foi possível salvar as configurações financeiras.', true);
      return false;
    }
  }

  async function handleSair() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  const abrirNovoContrato = useCallback(() => {
    if (aba !== 'contratos') selecionarAba('contratos');
    setModalContrato(true);
  }, [aba, selecionarAba]);

  // Orçamento → contrato: abre o formulário já preenchido com os dados do card.
  const abrirContratoDoOrcamento = useCallback((rascunho?: RascunhoContrato) => {
    setRascunhoContrato(rascunho || null);
    if (aba !== 'contratos') selecionarAba('contratos');
    setModalContrato(true);
  }, [aba, selecionarAba]);

  const verContrato = useCallback((id: string) => {
    setContratoEmFoco({ id, n: Date.now() });
    selecionarAba('contratos');
  }, [selecionarAba]);

  // Contratos Digitais → abre direto a edição do documento (texto do contrato) do contrato aguardando.
  const editarDocumentoContrato = useCallback((id: string) => {
    setContratoEmFoco({ id, n: Date.now(), editar: true });
    selecionarAba('contratos');
  }, [selecionarAba]);

  const verOrcamento = useCallback((id: string) => {
    setOrcamentoEmFoco({ id, n: Date.now() });
    selecionarAba('orcamentos');
  }, [selecionarAba]);

  // Busca rápida (lupa no topo ou Ctrl+K).
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [clienteEmFoco, setClienteEmFoco] = useState<{ id: string; n: number } | null>(null);
  const abrirBusca = useCallback(() => setBuscaAberta(true), []);
  const verCliente = useCallback((id: string) => {
    setClienteEmFoco({ id, n: Date.now() });
    selecionarAba('clientes');
  }, [selecionarAba]);
  const fecharBusca = useCallback(() => setBuscaAberta(false), []);
  const itensBusca = useMemo(() => montarItensBusca({
    clientes,
    contratos,
    orcamentos: orcamentosLeads,
    telas: ITENS_NAVEGACAO.filter((item) => item.id !== 'admin' || ehAdmin).map((item) => ({ id: item.id, label: item.label, dica: item.dica || '' })),
  }), [clientes, contratos, orcamentosLeads, ehAdmin]);
  const escolherNaBusca = useCallback((item: ResultadoBusca) => {
    if (item.tipo === 'cliente') verCliente(item.alvo);
    else if (item.tipo === 'contrato') verContrato(item.alvo);
    else if (item.tipo === 'orcamento') verOrcamento(item.alvo);
    else if (isAbaValida(item.alvo)) selecionarAba(item.alvo);
  }, [selecionarAba, verCliente, verContrato, verOrcamento]);

  async function handleCancelarContrato(contrato: ContratoCRM): Promise<boolean> {
    setSalvando(true);
    try {
      const googleIds = agendamentos
        .filter((item) => item.contrato_id === contrato.id && item.google_event_id)
        .map((item) => item.google_event_id as string);
      const { falhaGoogle } = await cancelarContrato(contrato.id, googleIds);
      notificar(falhaGoogle
        ? 'Contrato cancelado. Não deu para tirar o evento do Google Agenda: apague lá à mão.'
        : 'Contrato cancelado. Agenda liberada, parcelas pendentes canceladas e orçamento atualizado.', falhaGoogle);
      await recarregar();
      setVersaoDados((v) => v + 1);
      return true;
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'Não foi possível cancelar o contrato.', true);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  if (loading || !abaInicializada) {
    return (
      <main role="status" aria-label="Carregando CRM" className="min-h-dvh bg-fundo p-4 text-texto sm:p-6">
        <span className="sr-only">Carregando painel e dados da produtora...</span>
        <div className="mx-auto grid min-h-[calc(100dvh-3rem)] max-w-7xl gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <aside aria-hidden="true" className="hidden rounded-2xl border border-linha bg-superficie p-5 lg:block">
            <div className="mb-9 flex items-center gap-3">
              <div className="obs-shimmer h-10 w-10 rounded-xl" />
              <div className="space-y-2"><div className="obs-shimmer h-3 w-28 rounded" /><div className="obs-shimmer h-2.5 w-36 rounded" /></div>
            </div>
            <div className="space-y-3">{[0, 1, 2, 3, 4].map((item) => <div key={item} className="obs-shimmer h-11 rounded-xl" />)}</div>
          </aside>
          <section aria-hidden="true" className="space-y-5">
            <div className="flex h-12 items-center justify-between border-b border-linha pb-3 lg:hidden">
              <div className="obs-shimmer h-8 w-40 rounded-lg" /><div className="obs-shimmer h-10 w-10 rounded-xl" />
            </div>
            <div className="rounded-3xl border border-linha bg-superficie p-5 sm:p-7">
              <div className="obs-shimmer h-3 w-32 rounded" />
              <div className="obs-shimmer mt-4 h-8 max-w-sm rounded-lg" />
              <div className="obs-shimmer mt-3 h-3 max-w-md rounded" />
              <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
                {[0, 1, 2, 3, 4].map((item) => <div key={item} className="obs-shimmer h-28 rounded-2xl border border-linha" />)}
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {[0, 1].map((item) => <div key={item} className="obs-shimmer h-64 rounded-2xl border border-linha" />)}
            </div>
          </section>
        </div>
      </main>
    );
  }

  const conta = dadosDaConta(config);

  if (config.status_conta === 'suspensa' || config.status_conta === 'encerrada') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fundo p-4 text-texto">
        <section className="w-full max-w-md rounded-3xl border border-alerta/25 obs-card p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-superficie text-alerta border-alerta/40 border"><AlertCircle className="h-6 w-6" /></span>
          <h1 className="mt-4 text-xl font-bold text-texto">{config.status_conta === 'encerrada' ? 'Conta encerrada' : 'Conta suspensa'}</h1>
          <p className="mt-2 text-sm text-texto-suave">O acesso de {conta.nomeEstudio} ao CRM está pausado. Seus dados continuam guardados. Fale com o suporte para reativar.</p>
          <button type="button" onClick={handleSair} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">
            <LogOut className="h-4 w-4" /> Sair
          </button>
        </section>
      </main>
    );
  }

  return (
    <ContaContext.Provider value={conta}>
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-fundo text-texto lg:flex-row">
      <MenuLateral<Aba>
        itens={itensVisiveis}
        aba={aba}
        onSelecionar={selecionarAba}
        nomeEstudio={conta.nomeEstudio}
        marcaErick={ehAdmin}
        avatarUrl={config.avatar_url}
        contadores={contadoresNavegacao}
        onNovoContrato={abrirNovoContrato}
        proximoPasso={avisosSino.find((a) => a.quantidade > 0) ? { texto: avisosSino.find((a) => a.quantidade > 0)!.texto, quantidade: avisosSino.find((a) => a.quantidade > 0)!.quantidade, aba: avisosSino.find((a) => a.quantidade > 0)!.aba } : null}
        onSair={handleSair}
      />

      <main className="mx-auto min-h-0 min-w-0 w-full max-w-7xl flex-1 space-y-6 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pb-8">
        <CabecalhoCelular
          nomeEstudio={conta.nomeEstudio}
          marcaErick={ehAdmin}
          titulo={aba === 'inicio' ? 'Painel' : aba === 'equipe' ? 'Equipe' : ITENS_NAVEGACAO.find((item) => item.id === aba)?.label || ''}
          acoes={<>
            {/* Em tela estreita, Administração e Integrações ficam no "Mais", para o nome da tela caber no topo. */}
            <BotaoBusca onAbrir={abrirBusca} />
            <BarraTopoCRM<Aba> nomeEstudio={conta.nomeEstudio} avatarUrl={config.avatar_url} recebidoAno={recebidoAno} avisos={avisosSino} onIr={selecionarAba} onSair={handleSair} />
            {ehAdmin && (
              <button type="button" onClick={() => selecionarAba('admin')} className="hidden h-11 w-11 items-center justify-center rounded-xl text-texto-destaque transition-colors hover:bg-superficie-suave sm:flex" aria-label="Abrir Administração">
                <ShieldCheck className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={() => selecionarAba('integracoes')} className="hidden min-h-11 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-texto transition-colors hover:bg-superficie-suave sm:flex" aria-label="Abrir Integrações">
              <Plug className="h-4 w-4 shrink-0 text-sucesso" />
              <span>Integrações</span>
            </button>
          </>}
        />
        <BuscaRapida aberta={buscaAberta} onAbrir={abrirBusca} onFechar={fecharBusca} itens={itensBusca} onEscolher={escolherNaBusca} />
        <div className="hidden items-center justify-end gap-2 sm:gap-4 lg:flex">
          <button type="button" onClick={abrirBusca} className="flex min-h-11 w-64 items-center gap-2 rounded-xl border border-linha bg-superficie px-3 text-sm text-texto-suave transition-colors hover:border-linha-forte hover:text-texto" aria-label="Buscar no CRM">
            <Search className="h-4 w-4" /><span className="flex-1 text-left">Buscar...</span><kbd className="rounded border border-linha px-1.5 text-[11px]">Ctrl K</kbd>
          </button>
          <BarraTopoCRM<Aba> nomeEstudio={conta.nomeEstudio} avatarUrl={config.avatar_url} recebidoAno={recebidoAno} avisos={avisosSino} onIr={selecionarAba} onSair={handleSair} />
        </div>
        <AvisoGeralFaixa />
        {config.status_conta === 'somente_leitura' && (
          <div role="status" className="flex items-start gap-3 rounded-2xl border border-aviso/30 bg-superficie p-4 text-sm text-aviso">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-aviso" />
            <span><strong>Sua conta está em modo somente leitura.</strong> Você pode ver tudo, mas não consegue criar nem alterar nada. Fale com o suporte para regularizar.</span>
          </div>
        )}


        <PageTransition id={aba} className="min-w-0 overflow-x-clip">
        {aba === 'inicio' && !loading && (
          <div className="mb-5 space-y-4">
            <GuiaPrimeirosPassos<Aba>
              onIr={selecionarAba}
              passos={[
                { id: 'perfil', titulo: 'Completar Meu perfil', explica: 'Seu nome, telefone e cidade entram nos contratos.', feito: Boolean(config.nome_completo?.trim() && config.telefone_contato?.trim()), aba: 'configuracoes' },
                { id: 'whatsapp', titulo: 'Conectar o WhatsApp', explica: 'Mensagens de clientes viram orçamentos sozinhas.', feito: config.whatsapp_conectado === true, aba: 'integracoes' },
                { id: 'google', titulo: 'Conectar o Google Agenda', explica: 'Seus trabalhos aparecem na agenda do celular.', feito: googleConectado, aba: 'agenda' },
                { id: 'cliente', titulo: 'Cadastrar o primeiro cliente', explica: 'Ou importe uma planilha com todos de uma vez.', feito: clientes.length > 0, aba: 'clientes' },
                { id: 'modelo', titulo: 'Criar seu modelo de contrato', explica: 'Escreva uma vez e use em todos os contratos.', feito: templatesContrato.length > 0, aba: 'contratos-digitais' },
                { id: 'contrato', titulo: 'Fechar o primeiro contrato', explica: 'O cliente assina pelo celular e as parcelas entram no Financeiro.', feito: contratos.length > 0, aba: 'contratos' },
              ]}
            />
            <TarefasCRM onNotificar={notificar} />
          </div>
        )}
        {aba === 'inicio' && (
          <DashboardInicio
            agendamentos={agendamentos}
            eventosGoogle={eventosGoogle}
            contratos={contratos}
            lancamentos={financeiro}
            configuracoes={config}
            trabalhosEdicao={trabalhosEdicao}
            metaMensal={Number(config.meta_mensal || 10000)}
            onNovoContrato={abrirNovoContrato}
            onNavegarAba={(destino) => {
              selecionarAba(destino === 'financeiro' ? 'precificacao' : destino);
            }}
            carregandoAgenda={!agendaCarregada}
            onSolicitarNovoAgendamento={solicitarNovoAgendamento}
            onAbrirEventoAgenda={solicitarAberturaEventoAgenda}
            onAtualizarMeta={handleAtualizarMeta}
            onCriarTrabalhoEdicao={handleCriarTrabalhoEdicao}
            onAtualizarEtapaTrabalhoEdicao={handleAtualizarEtapaEdicao}
            onExcluirTrabalhoEdicao={handleExcluirTrabalhoEdicao}
          />
        )}

        {aba === 'agenda' && (
          <AgendaCalendar
            agendamentos={agendamentos}
            eventosGoogle={eventosGoogle}
            sincronizando={sincronizandoGoogle}
            conectadoGoogle={googleConectado}
            statusConexaoGoogle={statusConexaoGoogle}
            mensagemConexaoGoogle={mensagemConexaoGoogle}
            ultimaSincronizacao={ultimaSincronizacaoGoogle}
            totalEventosGoogle={totalEventosGoogle}
            carregandoDados={!agendaCarregada}
            onSincronizar={handleSincronizarManual}
            onEventoCriado={handleEventoCriado}
            onEventoAtualizado={handleEventoAtualizado}
            onEventoGoogleAtualizado={handleEventoGoogleAtualizado}
            onEventoExcluido={handleEventoExcluido}
            acaoSolicitada={acaoAgendaSolicitada}
            onAcaoSolicitadaConcluida={concluirAcaoAgenda}
            contratos={contratos}
            financeiro={financeiro}
            onVerContrato={verContrato}
            modoExibicaoContrato={config.modo_exibicao_contrato}
            moeda={config.moeda}
            telefoneLembretes={config.telefone_contato}
            onAbrirCaptacao={(captacaoId) => {
              try {
                window.sessionStorage.setItem(CHAVE_ABRIR_CAPTACAO, captacaoId);
              } catch { /* sem armazenamento: abre só a aba */ }
              selecionarAba('conteudo');
            }}
          />
        )}
        {aba === 'financeiro' && (
          <FinanceiroView
            lancamentos={financeiro}
            contratos={contratos}
            configuracoes={config}
            metaMensal={Number(config.meta_mensal || 10000)}
            visao={visaoFinanceiro}
            salvando={salvando}
            onVisaoChange={setVisaoFinanceiro}
            onIrParaPrecificacao={() => selecionarAba('precificacao')}
            onAtualizarConfiguracoes={handleAtualizarConfiguracoes}
            onAtualizarMeta={handleAtualizarMeta}
            onDarBaixa={handleDarBaixa}
            onEstornarBaixa={handleEstornarBaixa}
            onEditarLancamento={handleEditarLancamento}
            onExcluirLancamento={handleExcluirLancamento}
            onCriarDespesa={handleCriarDespesa}
          />
        )}
        {aba === 'precificacao' && (
          <PrecificacaoCaixaView
            lancamentos={financeiro}
            contratos={contratos}
            configuracoes={config}
            metaMensal={Number(config.meta_mensal || 10000)}
            onAtualizarConfiguracoes={handleAtualizarConfiguracoes}
            onAtualizarMeta={handleAtualizarMeta}
            onUsarPreco={(valor, tipo) => abrirContratoDoOrcamento({
              orcamentoId: `preco-${Date.now()}`,
              clienteNome: '',
              clienteWhatsapp: '',
              clienteEmail: '',
              origem: '',
              tipoTrabalho: tipo,
              valorTotal: valor,
              dataEvento: '',
              localizacao: '',
              observacoes: '',
            })}
          />
        )}
        {aba === 'notas-fiscais' && (
          <NotasFiscaisView contratos={contratos} onNotificar={notificar} />
        )}
        {aba === 'producao' && (
          <ProducaoView
            trabalhos={trabalhosEdicao}
            onTrabalhosChange={setTrabalhosEdicao}
            nomeUsuario={config.nome_responsavel?.trim() || ''}
            onNotificar={notificar}
            contratos={contratos}
            clientes={clientes}
          />
        )}
        {aba === 'contratos-digitais' && (
          <ContratosDigitaisView
            contratos={contratos}
            templates={templatesContrato}
            nomeProdutora={config.nome_produtora || config.nome_estudio || ''}
            onAtualizarTemplates={setTemplatesContrato}
            onNotificar={notificar}
            onVerContrato={verContrato}
            onEditarContrato={editarDocumentoContrato}
            onCancelarContrato={handleCancelarContrato}
            onNovoContrato={() => abrirContratoDoOrcamento()}
            onAlterarLembrete={async (id, ativo) => {
              const quando = await definirLembreteContrato(id, ativo);
              setContratos((atuais) => atuais.map((item) => item.id === id ? { ...item, lembrete_ativo: ativo, lembrete_ativado_em: ativo ? quando : null } : item));
            }}
            onLinkEnviado={(id) => {
              const agora = new Date().toISOString();
              setContratos((atuais) => atuais.map((item) => item.id === id ? { ...item, link_enviado_em: agora } : item));
              void marcarLinkContratoEnviado(id);
            }}
          />
        )}
        {aba === 'clientes' && (
          <ClientesView
            clientes={clientes}
            contratos={contratos}
            origens={config.origens_orcamento}
            lancamentos={financeiro}
            orcamentos={orcamentosLeads}
            clienteEmFoco={clienteEmFoco}
            onNotificar={notificar}
            onRecarregar={recarregar}
          />
        )}
        
        {aba === 'projetos' && (
          <ProjetosGestaoView contratos={contratos} clientes={clientes} />
        )}

        {aba === 'conteudo' && (
          <ConteudoView
            clientes={clientes}
            contratos={contratos}
            nomeUsuario={config.nome_responsavel?.trim() || conta.nomeEstudio}
            onNotificar={notificar}
          />
        )}

        {aba === 'contratos' && (
          <ContratosView
            clientes={clientes}
            contratos={contratos}
            agendamentos={agendamentos}
            financeiro={financeiro}
            salvando={salvando}
            modalAberto={modalContrato}
            onNovoContrato={() => setModalContrato(true)}
            onFecharNovo={fecharModalContrato}
            onCriarContrato={handleCriarContrato}
            onExcluirContrato={handleExcluirContrato}
            onNotificar={notificar}
            configuracoesProdutora={config}
            tiposTrabalho={config.tipos_trabalho}
            origensOrcamento={config.origens_orcamento}
            moeda={config.moeda}
            templatesContrato={templatesContrato}
            onAtualizarTemplates={setTemplatesContrato}
            onDadosAtualizados={recarregar}
            onDarBaixa={handleDarBaixa}
            rascunho={rascunhoContrato}
            contratoEmFoco={contratoEmFoco}
            onFocoConsumido={() => setContratoEmFoco(null)}
            onVerOrcamento={verOrcamento}
            onCancelarContrato={handleCancelarContrato}
          />
        )}
        <AvisoWhatsApp onNotificar={notificar} onAbrirWhatsApp={() => selecionarAba('orcamentos')} />
        {primeiroAcessoPendente && (
          <PrimeiroAcesso
            nomeEstudio={conta.nomeEstudio}
            nomeResponsavel={config.nome_responsavel || ''}
            cidade={config.cidade_foro || ''}
            metaMensal={Number(config.meta_mensal || 0)}
            onConcluir={() => {
              setPrimeiroAcessoPendente(false);
              notificar('Tudo pronto! Seu CRM já está com o seu nome.');
              void recarregar();
            }}
          />
        )}
        {aba === 'orcamentos' && (
          <FunilOrcamentos
            onNotificar={notificar}
            onAbrirNovoContrato={abrirContratoDoOrcamento}
            onDadosAlterados={recarregar}
            contratos={contratos}
            financeiro={financeiro}
            onVerContrato={verContrato}
            orcamentoEmFoco={orcamentoEmFoco}
            versaoDados={versaoDados}
            origensOrcamento={config.origens_orcamento}
            tiposTrabalho={config.tipos_trabalho}
          />
        )}
        {aba === 'vendas' && (
          <AnaliseVendasView
            orcamentosLeads={leadsAtivos}
            conversasWhatsapp={conversasAtivas}
            contratos={contratos}
            agendamentos={agendamentos}
            lancamentos={financeiro}
            configuracoes={config}
            onCriarOrcamentoLead={handleCriarOrcamentoLead}
            onAtualizarOrcamentoLead={handleAtualizarOrcamentoLead}
            onExcluirOrcamentoLead={handleExcluirOrcamentoLead}
            onAtualizarConversasWhatsapp={handleAtualizarConversasWhatsapp}
            onNaoCliente={handleNaoCliente}
            onRecarregar={recarregar}
          />
        )}
        {aba === 'admin' && ehAdmin && <AdminView />}
        {aba === 'integracoes' && (
          <IntegracoesView
            webhooksFormularios={webhooksFormularios}
            configuracoes={config}
            statusGoogle={statusConexaoGoogle}
            mensagemGoogle={mensagemConexaoGoogle}
            ultimaSincronizacaoGoogle={ultimaSincronizacaoGoogle}
            sincronizandoGoogle={sincronizandoGoogle}
            onCriarWebhook={handleCriarWebhookFormulario}
            onAlternarWebhook={handleAlternarWebhookFormulario}
            onExcluirWebhook={handleExcluirWebhookFormulario}
            onAtualizarConfig={handleAtualizarIntegracoes}
            onRotacionarTokenAssistente={handleRotacionarTokenAssistant}
            onTestarGoogle={handleSincronizarManual}
            onDesconectarGoogle={handleDesconectarGoogle}
          />
        )}
        {(aba === 'configuracoes' || aba === 'equipe') && (
          <ConfiguracoesView
            key={aba}
            config={config}
            abaInicial={aba === 'equipe' ? 'equipe' : 'geral'}
            onDadosAtualizados={recarregar}
            onNotificar={notificar}
            googleConectado={googleConectado}
            onDesconectarGoogle={async () => { await handleDesconectarGoogle(); }}
          />
        )}
        </PageTransition>
      </main>

      <BarraCelular<Aba>
        principais={itensVisiveis.filter((item) => ABAS_BARRA_CELULAR.includes(item.id))}
        extras={itensVisiveis.filter((item) => !ABAS_BARRA_CELULAR.includes(item.id))}
        aba={aba}
        onSelecionar={selecionarAba}
        contadores={contadoresNavegacao}
        onSair={handleSair}
      />
    </div>
    </ContaContext.Provider>
  );
}
