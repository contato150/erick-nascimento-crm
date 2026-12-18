'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderKanban,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { lerValorDigitado } from '@/lib/crm-format';
import { linkWhatsAppComTexto, whatsappDoCliente } from '@/lib/envio-contrato';
import type { ContratoCRM } from '@/components/crm-types';

export interface ServicoRecorrente {
  id: string;
  user_id: string;
  cliente_id?: string | null;
  cliente_nome: string;
  nome: string;
  valor_mensal: number;
  dia_vencimento: number;
  entregas_mes_combinadas: { posts?: number; videos?: number; [key: string]: number | undefined };
  ativo: boolean;
}

export interface EntregaItem {
  id: string;
  user_id: string;
  servico_recorrente_id?: string | null;
  contrato_id?: string | null;
  cliente_nome: string;
  titulo: string;
  tipo: string;
  rede_social: string;
  formato: string;
  legenda: string;
  data_publicacao?: string | null;
  prazo?: string | null;
  etapa_kanban: string;
  status: 'rascunho' | 'em_criacao' | 'aguardando_cliente' | 'aprovado' | 'ajuste_solicitado' | 'agendado' | 'publicado';
  responsavel: string;
  link_material: string;
  created_at?: string;
}

interface Props {
  userId?: string;
  /** Para abrir o WhatsApp já na conversa do cliente. */
  contratos?: ContratoCRM[];
  clientes?: { nome: string; whatsapp?: string | null }[];
}

const ETAPAS_POR_MODALIDADE: Record<string, string[]> = {
  audiovisual: ['Roteiro', 'Gravação', 'Edição', 'Aprovação', 'Entregue'],
  social_media: ['Pauta', 'Criação', 'Aprovação', 'Agendado', 'Publicado'],
  padrao: ['Briefing', 'Produção', 'Revisão', 'Aprovação', 'Entregue'],
};

const STATUS_BADGE: Record<EntregaItem['status'], { label: string; cls: string }> = {
  rascunho: { label: 'Rascunho', cls: 'bg-superficie text-texto-suave border-linha-forte' },
  em_criacao: { label: 'Em criação', cls: 'bg-destaque/40 text-texto-suave border-destaque' },
  aguardando_cliente: { label: 'Aguardando cliente', cls: 'bg-superficie text-aviso border-aviso/30' },
  aprovado: { label: 'Aprovado', cls: 'bg-superficie-suave text-sucesso border-linha' },
  ajuste_solicitado: { label: 'Ajuste pedido', cls: 'bg-superficie text-alerta border-alerta/40' },
  agendado: { label: 'Agendado', cls: 'bg-destaque/40 text-texto-suave border-destaque' },
  publicado: { label: 'Publicado', cls: 'bg-superficie-suave text-sucesso border-linha' },
};

const COR_REDE: Record<string, string> = {
  Instagram: 'border-destaque bg-destaque/30 text-texto-suave',
  TikTok: 'border-destaque bg-destaque/30 text-texto-suave',
  YouTube: 'border-alerta/40 bg-superficie text-alerta',
  LinkedIn: 'border-destaque bg-destaque/30 text-texto-suave',
};

function detectarModalidade(tipo: string): 'audiovisual' | 'social_media' | 'padrao' {
  const t = (tipo || '').toLowerCase();
  if (t.includes('social') || t.includes('perfil') || t.includes('pauta') || t.includes('post')) {
    return 'social_media';
  }
  if (t.includes('vídeo') || t.includes('video') || t.includes('reels') || t.includes('film') || t.includes('edição') || t.includes('edicao')) {
    return 'audiovisual';
  }
  return 'padrao';
}

export function ProjetosGestaoView({ userId: propUserId, contratos = [], clientes = [] }: Props) {
  const [supabase] = useState(() => createClient());
  const [uid, setUid] = useState(propUserId || '');
  const [visao, setVisao] = useState<'projetos' | 'mensais' | 'calendario' | 'custos'>('mensais');
  const [filtroKpi, setFiltroKpi] = useState<'todos' | 'atrasados' | 'aguardando' | 'entregues_mes'>('todos');
  const [servicos, setServicos] = useState<ServicoRecorrente[]>([]);
  const [entregas, setEntregas] = useState<EntregaItem[]>([]);
  const [tiposTrabalho, setTiposTrabalho] = useState<string[]>([
    'Social media',
    'Reels',
    'Edição de vídeo',
    'Gestão de perfil',
    'Filmagem',
    'Corporativo',
  ]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');

  // Modal Novo Projeto / Entrega
  const [modalAberto, setModalAberto] = useState(false);
  const [clienteNome, setClienteNome] = useState('');
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('Social media');
  const [redeSocial, setRedeSocial] = useState('Instagram');
  const [formato] = useState('Reels / Feed');
  const [dataPublicacao, setDataPublicacao] = useState('');
  const [prazo, setPrazo] = useState('');
  const [valorEstimado, setValorEstimado] = useState('');
  const [jaRecebido, setJaRecebido] = useState(false);
  const [dataRecebido, setDataRecebido] = useState('');
  const [servicoRecorrenteId, setServicoRecorrenteId] = useState('');
  const [linkMaterial, setLinkMaterial] = useState('');
  const [legenda, setLegenda] = useState('');
  const [salvando, setSalvando] = useState(false);

  // Modal Novo Cliente Mensal
  const [modalMensalAberto, setModalMensalAberto] = useState(false);
  const [mCliente, setMCliente] = useState('');
  const [mNomePlano, setMNomePlano] = useState('Gestão Mensal de Conteúdo');
  const [mValor, setMValor] = useState('1800');
  const [mDiaVenc, setMDiaVenc] = useState('10');
  const [mPosts, setMPosts] = useState('12');
  const [mVideos, setMVideos] = useState('4');
  const [mEditandoId, setMEditandoId] = useState<string | null>(null);

  // Ações do card de cliente mensal
  const [menuAcoesId, setMenuAcoesId] = useState<string | null>(null);
  const [srvParaApagar, setSrvParaApagar] = useState<ServicoRecorrente | null>(null);
  const [apagando, setApagando] = useState(false);
  const [alternandoId, setAlternandoId] = useState<string | null>(null);

  // Menu "..." fecha com clique fora ou Esc
  useEffect(() => {
    if (!menuAcoesId) return;
    const aoClicar = (ev: MouseEvent) => {
      const alvo = ev.target as HTMLElement | null;
      if (alvo && alvo.closest(`[data-menu-acoes="${menuAcoesId}"]`)) return;
      setMenuAcoesId(null);
    };
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuAcoesId(null);
    };
    document.addEventListener('mousedown', aoClicar);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', aoClicar);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [menuAcoesId]);

  // Esc fecha o modal do cliente mensal e a confirmação de apagar
  useEffect(() => {
    if (!modalMensalAberto && !srvParaApagar) return;
    const aoTeclar = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (srvParaApagar) {
        if (!apagando) setSrvParaApagar(null);
      } else if (!salvando) {
        setModalMensalAberto(false);
      }
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [modalMensalAberto, srvParaApagar, apagando, salvando]);

  const carregarDados = useCallback(async () => {
    setLoading(true);
    try {
      let currentUser = propUserId || '';
      if (!currentUser) {
        const { data: authData } = await supabase.auth.getUser();
        if (!authData?.user) return;
        currentUser = authData.user.id;
      }
      setUid(currentUser);

      const [{ data: cfg }, { data: rec }, { data: ent }] = await Promise.all([
        supabase
          .from('configuracoes_usuario')
          .select('tipos_trabalho')
          .eq('user_id', currentUser)
          .maybeSingle(),
        supabase
          .from('servicos_recorrentes')
          .select('*')
          .eq('user_id', currentUser)
          .order('created_at', { ascending: false }),
        supabase
          .from('entregas')
          .select('*')
          .eq('user_id', currentUser)
          .order('created_at', { ascending: false }),
      ]);

      if (Array.isArray(cfg?.tipos_trabalho) && cfg.tipos_trabalho.length > 0) {
        const nomes = cfg.tipos_trabalho
          .map((item: unknown) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object' && 'nome' in item) {
              return String((item as { nome?: string }).nome || '');
            }
            return '';
          })
          .filter(Boolean);
        if (nomes.length > 0) {
          setTiposTrabalho((prev) => Array.from(new Set([...nomes, ...prev])));
        }
      }

      setServicos((rec as ServicoRecorrente[]) || []);
      setEntregas((ent as EntregaItem[]) || []);
    } finally {
      setLoading(false);
    }
  }, [propUserId, supabase]);

  const [hojeStr, setHojeStr] = useState('');
  useEffect(() => {
    // Datas só depois de montar (evita erro na pré-renderização).
    const timer = setTimeout(() => {
      const agora = new Date();
      setHojeStr(`${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`);
      void carregarDados();
    }, 0);
    return () => clearTimeout(timer);
  }, [carregarDados]);
  const mesAtualStr = hojeStr.slice(0, 7);

  const kpis = useMemo(() => {
    const atrasados = entregas.filter(
      (e) =>
        e.status !== 'publicado' &&
        e.etapa_kanban !== 'Entregue' &&
        e.etapa_kanban !== 'Publicado' &&
        ((e.prazo && e.prazo < hojeStr) || (e.data_publicacao && e.data_publicacao < hojeStr))
    ).length;

    const aguardando = entregas.filter((e) => e.status === 'aguardando_cliente').length;

    const entreguesMes = entregas.filter((e) => {
      const ref = e.data_publicacao || e.prazo || e.created_at || '';
      return (e.status === 'publicado' || e.status === 'aprovado' || e.etapa_kanban === 'Entregue' || e.etapa_kanban === 'Publicado') &&
        (Boolean(mesAtualStr) && ref.startsWith(mesAtualStr));
    }).length;

    return { atrasados, aguardando, entreguesMes };
  }, [entregas, hojeStr, mesAtualStr]);

  const entregasFiltradas = useMemo(() => {
    return entregas.filter((e) => {
      if (filtroKpi === 'atrasados') {
        return (
          e.status !== 'publicado' &&
          ((e.prazo && e.prazo < hojeStr) || (e.data_publicacao && e.data_publicacao < hojeStr))
        );
      }
      if (filtroKpi === 'aguardando') return e.status === 'aguardando_cliente';
      if (filtroKpi === 'entregues_mes') {
        const ref = e.data_publicacao || e.prazo || e.created_at || '';
        return (e.status === 'publicado' || e.status === 'aprovado') && (Boolean(mesAtualStr) && ref.startsWith(mesAtualStr));
      }
      return true;
    });
  }, [entregas, filtroKpi, hojeStr, mesAtualStr]);

  const camposFaltandoProjeto = useMemo(() => {
    const faltas: string[] = [];
    if (!clienteNome.trim()) faltas.push('Cliente');
    if (!titulo.trim()) faltas.push('Título do projeto/entrega');
    if (!tipo.trim()) faltas.push('Tipo de trabalho');
    if (jaRecebido && !servicoRecorrenteId) {
      const v = lerValorDigitado(valorEstimado);
      if (!(v > 0)) faltas.push('Valor recebido');
      if (!dataRecebido) faltas.push('Data em que recebeu');
    }
    return faltas;
  }, [clienteNome, titulo, tipo, jaRecebido, servicoRecorrenteId, valorEstimado, dataRecebido]);

  async function criarProjetoOuEntrega(e: React.FormEvent) {
    e.preventDefault();
    if (camposFaltandoProjeto.length > 0 || !uid) return;
    setSalvando(true);
    setFeedback('');
    try {
      const mod = detectarModalidade(tipo);
      const etapas = ETAPAS_POR_MODALIDADE[mod] || ETAPAS_POR_MODALIDADE.padrao;
      const etapaInicial = etapas[0];

      const { data: criada, error } = await supabase
        .from('entregas')
        .insert({
          user_id: uid,
          servico_recorrente_id: servicoRecorrenteId || null,
          cliente_nome: clienteNome.trim(),
          titulo: titulo.trim(),
          tipo,
          rede_social: redeSocial,
          formato,
          legenda,
          data_publicacao: dataPublicacao || null,
          prazo: prazo || null,
          etapa_kanban: etapaInicial,
          status: 'em_criacao',
          responsavel: 'Equipe',
          link_material: linkMaterial.trim(),
        })
        .select('*')
        .single();

      if (error) throw error;

      const valorNum = lerValorDigitado(valorEstimado);
      let avisoFinanceiro = '';
      if (!servicoRecorrenteId && !Number.isNaN(valorNum) && valorNum > 0) {
        const { error: erroFinanceiro } = await supabase.from('lancamentos_financeiros').insert({
          user_id: uid,
          tipo: 'receita',
          descricao: `Projeto: ${titulo.trim()} — ${clienteNome.trim()}`,
          valor: valorNum,
          data_vencimento: jaRecebido ? dataRecebido : prazo || hojeStr,
          status: jaRecebido ? 'pago' : 'pendente',
          ...(jaRecebido ? { data_pagamento: dataRecebido } : {}),
          categoria: 'Projetos / Audiovisual',
        });
        if (erroFinanceiro) avisoFinanceiro = ' Atenção: o valor não entrou no Financeiro. Lance o valor por lá.';
      }

      if (criada) {
        setEntregas((prev) => [criada as EntregaItem, ...prev]);
      }

      setClienteNome('');
      setTitulo('');
      setDataPublicacao('');
      setPrazo('');
      setValorEstimado('');
      setJaRecebido(false);
      setDataRecebido('');
      setServicoRecorrenteId('');
      setLinkMaterial('');
      setLegenda('');
      setModalAberto(false);
      setFeedback(`Projeto / entrega cadastrado com sucesso.${avisoFinanceiro}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  function abrirNovoMensal() {
    setMEditandoId(null);
    setMCliente('');
    setMNomePlano('Gestão Mensal de Conteúdo');
    setMValor('1800');
    setMDiaVenc('10');
    setMPosts('12');
    setMVideos('4');
    setModalMensalAberto(true);
  }

  function abrirEditarMensal(srv: ServicoRecorrente) {
    setMenuAcoesId(null);
    setMEditandoId(srv.id);
    setMCliente(srv.cliente_nome || '');
    setMNomePlano(srv.nome || '');
    setMValor(String(Number(srv.valor_mensal || 0)).replace('.', ','));
    setMDiaVenc(String(srv.dia_vencimento || 10));
    setMPosts(String(Number(srv.entregas_mes_combinadas?.posts || 0)));
    setMVideos(String(Number(srv.entregas_mes_combinadas?.videos || 0)));
    setModalMensalAberto(true);
  }

  async function salvarServicoRecorrente(e: React.FormEvent) {
    e.preventDefault();
    if (!mCliente.trim() || !uid) return;
    setSalvando(true);
    setFeedback('');
    try {
      const valorTxt = String(mValor).trim();
      const valorMensal =
        lerValorDigitado(valorTxt) || 0;
      const diaVenc = Math.min(31, Math.max(1, Number(mDiaVenc) || 10));
      const campos = {
        cliente_nome: mCliente.trim(),
        nome: mNomePlano.trim() || 'Plano Mensal',
        valor_mensal: valorMensal,
        dia_vencimento: diaVenc,
        entregas_mes_combinadas: {
          posts: Number(mPosts) || 0,
          videos: Number(mVideos) || 0,
        },
      };

      if (mEditandoId) {
        const { data, error } = await supabase
          .from('servicos_recorrentes')
          .update({ ...campos, updated_at: new Date().toISOString() })
          .eq('id', mEditandoId)
          .eq('user_id', uid)
          .select('*')
          .single();
        if (error) throw error;
        if (data) {
          setServicos((prev) => prev.map((s) => (s.id === mEditandoId ? (data as ServicoRecorrente) : s)));
        }
        setFeedback('Cliente mensal atualizado.');
      } else {
        const { data, error } = await supabase
          .from('servicos_recorrentes')
          .insert({ user_id: uid, ...campos, ativo: true })
          .select('*')
          .single();
        if (error) throw error;
        if (data) {
          setServicos((prev) => [data as ServicoRecorrente, ...prev]);
        }
        setFeedback('Cliente mensal ativado.');
      }
      setMCliente('');
      setMEditandoId(null);
      setModalMensalAberto(false);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar cliente mensal.');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivoServico(srv: ServicoRecorrente) {
    if (!uid) return;
    setMenuAcoesId(null);
    setAlternandoId(srv.id);
    setFeedback('');
    const novoAtivo = !srv.ativo;
    const { error } = await supabase
      .from('servicos_recorrentes')
      .update({ ativo: novoAtivo, updated_at: new Date().toISOString() })
      .eq('id', srv.id)
      .eq('user_id', uid);
    setAlternandoId(null);
    if (error) {
      setFeedback(`Erro ao ${novoAtivo ? 'reativar' : 'pausar'}: ${error.message}`);
      return;
    }
    setServicos((prev) => prev.map((s) => (s.id === srv.id ? { ...s, ativo: novoAtivo } : s)));
    setFeedback(novoAtivo ? `${srv.cliente_nome} reativado.` : `${srv.cliente_nome} pausado.`);
  }

  async function apagarServicoConfirmado() {
    const srv = srvParaApagar;
    if (!srv || !uid) return;
    setApagando(true);
    setFeedback('');
    try {
      // Desvincula as entregas antes (o banco já faz "set null", isto só garante).
      const { error: erroEntregas } = await supabase
        .from('entregas')
        .update({ servico_recorrente_id: null })
        .eq('servico_recorrente_id', srv.id)
        .eq('user_id', uid);
      if (erroEntregas) throw erroEntregas;

      const { error } = await supabase
        .from('servicos_recorrentes')
        .delete()
        .eq('id', srv.id)
        .eq('user_id', uid);
      if (error) {
        if ((error as { code?: string }).code === '23503') {
          setFeedback('Não deu para apagar porque há registros ligados a este cliente mensal. Use "Pausar" em vez de apagar.');
          setSrvParaApagar(null);
          return;
        }
        throw error;
      }
      setServicos((prev) => prev.filter((s) => s.id !== srv.id));
      setEntregas((prev) =>
        prev.map((e) => (e.servico_recorrente_id === srv.id ? { ...e, servico_recorrente_id: null } : e))
      );
      setSrvParaApagar(null);
      setFeedback(`${srv.cliente_nome} apagado. As cobranças já lançadas no Financeiro continuam lá.`);
    } catch (err) {
      setFeedback(err instanceof Error ? `Erro ao apagar: ${err.message}` : 'Erro ao apagar cliente mensal.');
    } finally {
      setApagando(false);
    }
  }

  async function gerarCobrancaMensal(srv: ServicoRecorrente) {
    if (!uid || !hojeStr || !srv.ativo) return;
    setFeedback('');
    const anoMes = hojeStr.slice(0, 7);
    const dia = String(Math.min(28, Math.max(1, srv.dia_vencimento || 10))).padStart(2, '0');
    const vencimento = `${anoMes}-${dia}`;

    const descricaoMensal = `Mensalidade (${anoMes}) — ${srv.nome} — ${srv.cliente_nome}`;
    const { data: jaExiste } = await supabase
      .from('lancamentos_financeiros')
      .select('id')
      .eq('user_id', uid)
      .eq('descricao', descricaoMensal)
      .limit(1);
    if (jaExiste && jaExiste.length > 0) {
      setFeedback(`A mensalidade de ${anoMes} deste cliente já foi lançada no Financeiro.`);
      return;
    }

    const { error } = await supabase.from('lancamentos_financeiros').insert({
      user_id: uid,
      tipo: 'receita',
      descricao: descricaoMensal,
      valor: Number(srv.valor_mensal || 0),
      data_vencimento: vencimento,
      status: 'pendente',
      categoria: 'Contratos Mensais',
    });

    if (error) {
      setFeedback(`Erro ao lançar no Financeiro: ${error.message}`);
    } else {
      setFeedback(`Lançamento previsto de R$ ${Number(srv.valor_mensal || 0).toFixed(2)} gerado no Financeiro para ${vencimento}.`);
    }
  }

  async function moverEtapaEntrega(entrega: EntregaItem, novaEtapa: string) {
    const novoStatus: EntregaItem['status'] =
      novaEtapa === 'Aprovação'
        ? 'aguardando_cliente'
        : novaEtapa === 'Agendado'
        ? 'agendado'
        : novaEtapa === 'Publicado' || novaEtapa === 'Entregue'
        ? 'publicado'
        : entrega.status === 'aguardando_cliente'
        ? 'em_criacao'
        : entrega.status;

    setEntregas((prev) =>
      prev.map((item) =>
        item.id === entrega.id ? { ...item, etapa_kanban: novaEtapa, status: novoStatus } : item
      )
    );

    const { error } = await supabase
      .from('entregas')
      .update({ etapa_kanban: novaEtapa, status: novoStatus, updated_at: new Date().toISOString() })
      .eq('id', entrega.id);
    if (error) {
      // Não salvou: volta o card para onde estava e avisa, em vez de fingir que mudou.
      setEntregas((prev) => prev.map((item) => (item.id === entrega.id ? entrega : item)));
      setFeedback('Não foi possível mudar a etapa. Confira sua internet e tente de novo.');
    }
  }

  async function gerarLinkAprovacao(entrega: EntregaItem) {
    if (!uid) return;
    // Abre a janela já no clique, senão o navegador bloqueia o WhatsApp depois da espera.
    const janelaWhatsApp = window.open('about:blank', '_blank');
    const { data: existente } = await supabase
      .from('aprovacoes')
      .select('token')
      .eq('entrega_id', entrega.id)
      .maybeSingle();

    let token = existente?.token;
    if (!token) {
      const { data: nova, error } = await supabase
        .from('aprovacoes')
        .insert({ user_id: uid, entrega_id: entrega.id })
        .select('token')
        .single();
      if (error || !nova) {
        janelaWhatsApp?.close();
        setFeedback('Não foi possível gerar o link de aprovação.');
        return;
      }
      token = nova.token;
    }

    await supabase.from('entregas').update({ status: 'aguardando_cliente' }).eq('id', entrega.id);
    setEntregas((prev) =>
      prev.map((item) => (item.id === entrega.id ? { ...item, status: 'aguardando_cliente' } : item))
    );

    const url = `${window.location.origin}/aprovar/${token}`;
    const primeiroNome = entrega.cliente_nome.trim().split(' ')[0] || '';
    const mensagem = `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! O material "${entrega.titulo}" está pronto para a sua aprovação. É só abrir o link, conferir e aprovar ou pedir ajuste: ${url}`;
    const numeroCliente = whatsappDoCliente({ contratoId: entrega.contrato_id, nome: entrega.cliente_nome }, contratos, clientes);
    const enderecoWhatsApp = linkWhatsAppComTexto(numeroCliente, mensagem);
    if (janelaWhatsApp) {
      janelaWhatsApp.location.href = enderecoWhatsApp;
      setFeedback(numeroCliente ? 'WhatsApp aberto na conversa do cliente com a mensagem pronta. É só enviar.' : 'WhatsApp aberto com a mensagem pronta. Escolha o contato e envie.');
    } else {
      setFeedback(`Seu navegador bloqueou a janela. Copie e envie este link ao cliente: ${url}`);
    }
  }

  return (
    <div className="space-y-6 text-texto">
      {/* Cabeçalho e Ação Principal Sempre Visível */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-texto flex items-center gap-2">
            <FolderKanban className="w-6 h-6 text-sucesso" />
            Gerenciamento &amp; Recorrência
          </h1>
          <p className="text-xs sm:text-sm text-texto-suave mt-1">
            Gerenciamento de projetos audiovisuais, clientes mensais, calendário editorial e aprovação por link.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 *:min-h-11 *:justify-center sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={carregarDados}
            className="px-3 py-2.5 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-xs font-medium text-texto flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>

          <button
            type="button"
            onClick={abrirNovoMensal}
            className="px-3.5 py-2.5 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha-forte text-xs font-semibold text-aviso flex items-center gap-1.5 transition"
          >
            <Repeat className="w-3.5 h-3.5" />
            Novo cliente mensal
          </button>

          <button
            type="button"
            onClick={() => setModalAberto(true)}
            className="col-span-2 px-4 py-2.5 rounded-xl bg-primaria hover:bg-primaria/90 text-texto-sobre-primaria text-sm font-semibold flex items-center gap-1.5 shadow-cartao transition"
          >
            <Plus className="w-4 h-4" />
            Novo projeto
          </button>
        </div>
      </div>

      {/* 3 Números Grandes Clicáveis de Filtro */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => setFiltroKpi((f) => (f === 'atrasados' ? 'todos' : 'atrasados'))}
          className={`flex flex-col justify-between text-left p-3 sm:p-4 rounded-2xl border transition ${
            filtroKpi === 'atrasados'
              ? 'bg-superficie border-alerta/40'
              : 'bg-superficie border-linha hover:border-alerta/30'
          }`}
        >
          <span className="text-xs font-medium text-alerta block">Atrasados</span>
          <span className="text-3xl font-bold tabular-nums text-alerta mt-1 block">{kpis.atrasados}</span>
        </button>

        <button
          type="button"
          onClick={() => setFiltroKpi((f) => (f === 'aguardando' ? 'todos' : 'aguardando'))}
          className={`flex flex-col justify-between text-left p-3 sm:p-4 rounded-2xl border transition ${
            filtroKpi === 'aguardando'
              ? 'bg-superficie border-aviso/50'
              : 'bg-superficie border-linha hover:border-aviso/30'
          }`}
        >
          <span className="text-xs font-medium text-aviso block">Aguardando aprovação</span>
          <span className="text-3xl font-bold tabular-nums text-texto-destaque mt-1 block">{kpis.aguardando}</span>
        </button>

        <button
          type="button"
          onClick={() => setFiltroKpi((f) => (f === 'entregues_mes' ? 'todos' : 'entregues_mes'))}
          className={`flex flex-col justify-between text-left p-3 sm:p-4 rounded-2xl border transition ${
            filtroKpi === 'entregues_mes'
              ? 'border-primaria bg-superficie-suave text-texto'
              : 'bg-superficie border-linha hover:border-sucesso/30'
          }`}
        >
          <span className="text-xs font-medium text-sucesso block">Entregues no mês</span>
          <span className="text-3xl font-bold tabular-nums text-sucesso mt-1 block">{kpis.entreguesMes}</span>
        </button>
      </div>

      {/* Alternância de Visões no Topo */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-superficie p-1.5 rounded-2xl border border-linha">
        <div className="grid w-full grid-cols-2 gap-1.5 *:min-h-11 *:text-left sm:flex sm:w-auto sm:flex-wrap">
          <button
            type="button"
            onClick={() => setVisao('projetos')}
            className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 [&>svg]:shrink-0 transition ${
              visao === 'projetos' ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" />
            Por projeto
          </button>

          <button
            type="button"
            onClick={() => setVisao('mensais')}
            className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 [&>svg]:shrink-0 transition ${
              visao === 'mensais' ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Por cliente mensal ({servicos.length})
          </button>

          <button
            type="button"
            onClick={() => setVisao('calendario')}
            className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 [&>svg]:shrink-0 transition ${
              visao === 'calendario' ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Calendário de conteúdo
          </button>

          <button
            type="button"
            onClick={() => setVisao('custos')}
            className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 [&>svg]:shrink-0 transition ${
              visao === 'custos' ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Custos de freelancer
          </button>
        </div>

        {filtroKpi !== 'todos' && (
          <button
            type="button"
            onClick={() => setFiltroKpi('todos')}
            className="px-3 py-1.5 text-xs text-sucesso hover:underline"
          >
            Limpar filtro ativo
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-superficie border border-linha text-xs text-sucesso flex items-center justify-between gap-2">
          <span className="break-all">{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-sucesso font-semibold shrink-0">
            OK
          </button>
        </div>
      )}

      {/* VISÃO 1: POR PROJETO (Kanban + seletor "Mover para" no mobile) */}
      {visao === 'projetos' && (
        <div className="space-y-4">
          {entregasFiltradas.length === 0 ? (
            <div className="p-8 rounded-2xl bg-superficie border border-linha text-center space-y-3">
              <Sparkles className="w-7 h-7 text-sucesso mx-auto" />
              <p className="text-sm font-semibold text-texto">Nenhum projeto ou entrega neste filtro</p>
              <p className="text-xs text-texto-suave max-w-md mx-auto">
                Cadastre um novo projeto audiovisual, peça de social media ou cliente mensal para acompanhar etapas e links de aprovação.
              </p>
              <button
                type="button"
                onClick={() => setModalAberto(true)}
                className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 text-xs font-semibold text-texto-sobre-primaria inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Criar primeiro projeto
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {entregasFiltradas.map((item) => {
                const mod = detectarModalidade(item.tipo);
                const etapas = ETAPAS_POR_MODALIDADE[mod] || ETAPAS_POR_MODALIDADE.padrao;
                const badge = STATUS_BADGE[item.status] || STATUS_BADGE.rascunho;
                const redeCls = COR_REDE[item.rede_social] || 'border-linha-forte bg-superficie-suave text-texto';

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl bg-superficie border border-linha hover:border-linha-forte flex flex-col justify-between gap-3 transition"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-sucesso truncate">
                          {item.cliente_nome || 'Cliente'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-texto leading-snug">{item.titulo}</h3>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-superficie-suave text-texto border border-linha">
                          {item.tipo}
                        </span>
                        {item.rede_social && (
                          <span className={`px-2 py-0.5 rounded-md border ${redeCls}`}>
                            {item.rede_social}
                          </span>
                        )}
                        {(item.data_publicacao || item.prazo) && (
                          <span className="px-2 py-0.5 rounded-md bg-superficie-suave text-texto-suave flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {(item.data_publicacao || item.prazo || '').slice(0, 10).split('-').reverse().join('/')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-linha space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs text-texto-suave">Mover para:</label>
                        <select
                          aria-label="Mover para etapa"
                          value={item.etapa_kanban}
                          onChange={(e) => moverEtapaEntrega(item, e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-superficie border border-linha-forte text-xs text-texto focus:outline-none focus:border-primaria"
                        >
                          {etapas.map((et) => (
                            <option key={et} value={et}>
                              {et}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => gerarLinkAprovacao(item)}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-xs font-medium text-texto flex items-center justify-center gap-1.5 transition"
                        >
                          <Send className="w-3.5 h-3.5 text-sucesso" />
                          Enviar aprovação no WhatsApp
                        </button>

                        {item.link_material && (
                          <a
                            href={/^https?:\/\//i.test(item.link_material) ? item.link_material : "#"}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-xs font-medium text-sucesso flex items-center gap-1 transition"
                          >
                            Material
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VISÃO 2: POR CLIENTE MENSAL */}
      {visao === 'mensais' && (
        <div className="space-y-4">
          {servicos.length === 0 ? (
            <div className="p-8 rounded-2xl bg-superficie border border-linha text-center space-y-3">
              <Repeat className="w-7 h-7 text-aviso mx-auto" />
              <p className="text-sm font-semibold text-texto">Nenhum cliente mensal cadastrado</p>
              <p className="text-xs text-texto-suave max-w-md mx-auto">
                Cadastre contratos recorrentes de social media ou edição mensal com cota de posts/vídeos e geração de cobrança no Financeiro.
              </p>
              <button
                type="button"
                onClick={abrirNovoMensal}
                className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 text-xs font-semibold text-texto-sobre-primaria inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar cliente mensal
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {servicos.map((srv) => {
                const entregasDoCliente = entregas.filter(
                  (e) =>
                    e.servico_recorrente_id === srv.id ||
                    (e.cliente_nome && srv.cliente_nome && e.cliente_nome.toLowerCase() === srv.cliente_nome.toLowerCase())
                );
                const metaPosts = Number(srv.entregas_mes_combinadas?.posts || 0);
                const metaVideos = Number(srv.entregas_mes_combinadas?.videos || 0);
                const metaTotal = Math.max(1, metaPosts + metaVideos);
                const feitas = entregasDoCliente.length;
                const pct = Math.min(100, Math.round((feitas / metaTotal) * 100));

                return (
                  <div
                    key={srv.id}
                    className={`p-5 rounded-2xl bg-superficie border space-y-4 transition ${
                      srv.ativo ? 'border-linha' : 'border-linha opacity-60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-sucesso">{srv.cliente_nome}</span>
                        <h3 className="text-base font-bold text-texto">{srv.nome}</h3>
                        <p className="text-xs text-texto-suave mt-0.5 tabular-nums">
                          Vencimento todo dia {srv.dia_vencimento} ·{' '}
                          <span className="text-texto-destaque font-semibold">
                            R$ {Number(srv.valor_mensal || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                            srv.ativo
                              ? 'border-primaria bg-superficie-suave text-texto'
                              : 'bg-superficie text-texto-suave border-linha-forte'
                          }`}
                        >
                          {srv.ativo ? 'Ativo' : 'Pausado'}
                        </span>
                        <div className="relative" data-menu-acoes={srv.id}>
                          <button
                            type="button"
                            aria-label={`Ações de ${srv.cliente_nome}`}
                            aria-haspopup="menu"
                            aria-expanded={menuAcoesId === srv.id}
                            onClick={() => setMenuAcoesId((atual) => (atual === srv.id ? null : srv.id))}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-texto-suave hover:text-texto hover:bg-superficie-suave border border-transparent hover:border-linha transition"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          {menuAcoesId === srv.id && (
                            <div
                              role="menu"
                              className="absolute right-0 top-10 z-30 w-48 rounded-xl bg-superficie border border-linha-forte shadow-cartao p-1 text-xs"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => abrirEditarMensal(srv)}
                                className="w-full px-3 py-2.5 rounded-lg flex items-center gap-2 text-texto hover:bg-superficie-suave text-left"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Editar
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={alternandoId === srv.id}
                                onClick={() => alternarAtivoServico(srv)}
                                className="w-full px-3 py-2.5 rounded-lg flex items-center gap-2 text-texto hover:bg-superficie-suave disabled:opacity-50 text-left"
                              >
                                {srv.ativo ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                {srv.ativo ? 'Pausar' : 'Reativar'}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuAcoesId(null);
                                  setSrvParaApagar(srv);
                                }}
                                className="w-full px-3 py-2.5 rounded-lg flex items-center gap-2 text-alerta hover:bg-superficie-suave text-left"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Apagar
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-texto">
                          {feitas} de {metaTotal} entregas no mês ({metaPosts} posts · {metaVideos} vídeos)
                        </span>
                        <span className="text-sucesso font-semibold">{pct}%</span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-superficie-suave overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primaria transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-linha">
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          onClick={() => gerarCobrancaMensal(srv)}
                          disabled={!srv.ativo}
                          title={srv.ativo ? undefined : 'Cliente pausado: reative para gerar cobrança'}
                          className="px-3 py-2 rounded-xl bg-primaria hover:bg-primaria/90 disabled:bg-superficie-suave disabled:hover:bg-superficie-suave disabled:text-texto-suave disabled:cursor-not-allowed text-xs font-semibold text-texto-sobre-primaria flex items-center gap-1.5 transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Gerar cobrança no Financeiro
                        </button>
                        {!srv.ativo && (
                          <span className="text-xs text-texto-suave">Pausado: reative no menu ⋮ para gerar cobrança.</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setServicoRecorrenteId(srv.id);
                          setClienteNome(srv.cliente_nome);
                          setModalAberto(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-xs font-medium text-texto flex items-center gap-1.5 transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Nova entrega
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VISÃO 3: CALENDÁRIO DE CONTEÚDO */}
      {visao === 'calendario' && (
        <CalendarioConteudo entregas={entregasFiltradas} hojeStr={hojeStr} onEnviar={gerarLinkAprovacao} />
      )}

      {visao === 'custos' && uid && (
        <CustosFreelancer uid={uid} entregas={entregas} hojeStr={hojeStr} />
      )}

      {/* MODAL NOVO PROJETO / ENTREGA */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-preto/60 janela-fundo flex items-center justify-center p-4">
          <form
            onSubmit={criarProjetoOuEntrega}
            className="w-full max-w-lg rounded-2xl bg-superficie border border-linha-forte p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-linha pb-3">
              <h2 className="text-base font-bold text-texto">Novo projeto / entrega</h2>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="text-xs text-texto-suave hover:text-texto"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-texto mb-1">
                  Cliente <span className="text-alerta">*</span>
                </label>
                <input
                  required
                  value={clienteNome}
                  onChange={(e) => setClienteNome(e.target.value)}
                  placeholder="Nome do cliente ou marca"
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>

              <div>
                <label className="block text-texto mb-1">
                  Tipo de trabalho <span className="text-alerta">*</span>
                </label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                >
                  {tiposTrabalho.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-texto mb-1">
                  Título da entrega ou projeto <span className="text-alerta">*</span>
                </label>
                <input
                  required
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex.: Reels lançamento coleção ou Vídeo institucional"
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>

              <div>
                <label className="block text-texto mb-1">Rede social</label>
                <select
                  value={redeSocial}
                  onChange={(e) => setRedeSocial(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                >
                  <option value="Instagram">Instagram</option>
                  <option value="TikTok">TikTok</option>
                  <option value="YouTube">YouTube</option>
                  <option value="LinkedIn">LinkedIn</option>
                </select>
              </div>

              <div>
                <label className="block text-texto mb-1">Data de publicação / prazo</label>
                <input
                  type="date"
                  value={dataPublicacao || prazo}
                  onChange={(e) => {
                    setDataPublicacao(e.target.value);
                    setPrazo(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>

              <div>
                <label className="block text-texto mb-1">Vincular a cliente mensal</label>
                <select
                  value={servicoRecorrenteId}
                  onChange={(e) => setServicoRecorrenteId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                >
                  <option value="">Avulso / Projeto único</option>
                  {servicos.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.cliente_nome} — {s.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-texto mb-1">Valor (R$, se avulso)</label>
                <input
                  value={valorEstimado}
                  onChange={(e) => setValorEstimado(e.target.value)}
                  placeholder="Ex.: 1200"
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>

              {!servicoRecorrenteId && (
                <div className="sm:col-span-2 rounded-xl border border-linha bg-superficie p-3 space-y-2">
                  <label className="flex items-start gap-2 text-texto cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jaRecebido}
                      onChange={(e) => {
                        setJaRecebido(e.target.checked);
                        if (e.target.checked && !dataRecebido) setDataRecebido(hojeStr);
                      }}
                      className="mt-0.5 h-4 w-4 accent-primaria"
                    />
                    <span>
                      Esse projeto já foi fechado e eu já recebi o valor
                      <span className="block text-xs text-texto-suave">
                        Entra como recebido no Financeiro e soma na meta do mês da data escolhida.
                      </span>
                    </span>
                  </label>
                  {jaRecebido && (
                    <div>
                      <label className="block text-texto mb-1">
                        Data em que recebeu <span className="text-alerta">*</span>
                      </label>
                      <input
                        type="date"
                        value={dataRecebido}
                        onChange={(e) => setDataRecebido(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl bg-superficie border text-base sm:text-xs text-texto ${dataRecebido ? 'border-linha-forte' : 'border-alerta/60'}`}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-texto mb-1">Link do material (Drive / Frame / Preview)</label>
                <input
                  value={linkMaterial}
                  onChange={(e) => setLinkMaterial(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-texto mb-1">Legenda / roteiro / observações</label>
                <textarea
                  rows={2}
                  value={legenda}
                  onChange={(e) => setLegenda(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>
            </div>

            {camposFaltandoProjeto.length > 0 && (
              <p className="text-xs text-aviso">
                Preencha para liberar: {camposFaltandoProjeto.join(', ')}.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-linha">
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="px-4 py-2 rounded-xl bg-superficie-suave text-xs text-texto"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando || camposFaltandoProjeto.length > 0}
                className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 disabled:opacity-50 text-xs font-semibold text-texto-sobre-primaria"
              >
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL NOVO / EDITAR CLIENTE MENSAL */}
      {modalMensalAberto && (
        <JanelaNoTopo>
        <div
          role="presentation"
          className="fixed inset-0 z-[80] bg-preto/60 janela-fundo flex items-end sm:items-center justify-center p-0 sm:p-4"
          onMouseDown={(ev) => {
            if (ev.target === ev.currentTarget && !salvando) setModalMensalAberto(false);
          }}
        >
          <form
            onSubmit={salvarServicoRecorrente}
            role="dialog"
            aria-modal="true"
            aria-label={mEditandoId ? 'Editar cliente mensal' : 'Novo cliente mensal'}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-superficie border border-linha-forte p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-linha pb-3">
              <h2 className="text-base font-bold text-texto">{mEditandoId ? 'Editar cliente mensal' : 'Novo cliente mensal'}</h2>
              <button
                type="button"
                onClick={() => setModalMensalAberto(false)}
                className="text-xs text-texto-suave hover:text-texto"
              >
                Fechar
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-texto mb-1">
                  Cliente <span className="text-alerta">*</span>
                </label>
                <input
                  required
                  value={mCliente}
                  onChange={(e) => setMCliente(e.target.value)}
                  placeholder="Nome do cliente"
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
                <p className="mt-1 text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
              </div>

              <div>
                <label className="block text-texto mb-1">Nome do plano / serviço</label>
                <input
                  value={mNomePlano}
                  onChange={(e) => setMNomePlano(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-texto mb-1">Valor mensal (R$)</label>
                  <input
                    value={mValor}
                    onChange={(e) => setMValor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                  />
                </div>
                <div>
                  <label className="block text-texto mb-1">Dia vencimento (1–31)</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={mDiaVenc}
                    onChange={(e) => setMDiaVenc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-texto mb-1">Posts / mês</label>
                  <input
                    type="number"
                    min={0}
                    value={mPosts}
                    onChange={(e) => setMPosts(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                  />
                </div>
                <div>
                  <label className="block text-texto mb-1">Vídeos / mês</label>
                  <input
                    type="number"
                    min={0}
                    value={mVideos}
                    onChange={(e) => setMVideos(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-linha">
              <button
                type="button"
                onClick={() => setModalMensalAberto(false)}
                className="px-4 py-2 rounded-xl bg-superficie-suave text-xs text-texto"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando || !mCliente.trim()}
                className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 disabled:opacity-50 text-xs font-semibold text-texto-sobre-primaria"
              >
                {salvando ? 'Salvando...' : mEditandoId ? 'Salvar alterações' : 'Salvar plano mensal'}
              </button>
            </div>
          </form>
        </div>
        </JanelaNoTopo>
      )}

      {/* CONFIRMAÇÃO DE APAGAR CLIENTE MENSAL */}
      {srvParaApagar && (
        <JanelaNoTopo>
        <div
          role="presentation"
          className="fixed inset-0 z-[90] bg-preto/60 janela-fundo flex items-end sm:items-center justify-center p-0 sm:p-4"
          onMouseDown={(ev) => {
            if (ev.target === ev.currentTarget && !apagando) setSrvParaApagar(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Apagar cliente mensal"
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-superficie border border-linha-forte p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-superficie border border-alerta/40 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4 text-alerta" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-texto">Apagar cliente mensal?</h2>
                <p className="text-xs text-texto">
                  <span className="font-semibold text-texto">{srvParaApagar.cliente_nome}</span> · {srvParaApagar.nome}
                </p>
              </div>
            </div>
            <ul className="text-xs text-texto-suave space-y-1.5 list-disc pl-5">
              <li>
                As cobranças já lançadas no Financeiro <span className="text-texto font-semibold">NÃO</span> são apagadas.
              </li>
              <li>As entregas deste cliente continuam na lista, só deixam de estar ligadas ao plano.</li>
              <li>Isto não pode ser desfeito. Se for só uma pausa, use &quot;Pausar&quot; no menu.</li>
            </ul>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-linha">
              <button
                type="button"
                disabled={apagando}
                onClick={() => setSrvParaApagar(null)}
                className="px-4 py-2.5 rounded-xl bg-superficie-suave hover:bg-linha/50 text-xs text-texto disabled:opacity-50"
              >
                Cancelar
              </button>
              {srvParaApagar.ativo && (
                <button
                  type="button"
                  disabled={apagando}
                  onClick={() => {
                    const alvo = srvParaApagar;
                    setSrvParaApagar(null);
                    void alternarAtivoServico(alvo);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-xs text-texto disabled:opacity-50"
                >
                  Só pausar
                </button>
              )}
              <button
                type="button"
                disabled={apagando}
                onClick={apagarServicoConfirmado}
                className="px-4 py-2.5 rounded-xl bg-alerta hover:bg-alerta/90 disabled:opacity-50 text-xs font-semibold text-sobre-status"
              >
                {apagando ? 'Apagando...' : 'Apagar'}
              </button>
            </div>
          </div>
        </div>
        </JanelaNoTopo>
      )}
    </div>
  );
}


const NOMES_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PONTO_REDE: Record<string, string> = {
  Instagram: 'bg-destaque',
  TikTok: 'bg-destaque',
  YouTube: 'bg-alerta',
  LinkedIn: 'bg-destaque',
};

function dataDaEntrega(e: EntregaItem) {
  return e.data_publicacao || e.prazo || '';
}

function CalendarioConteudo({ entregas, hojeStr, onEnviar }: { entregas: EntregaItem[]; hojeStr: string; onEnviar: (e: EntregaItem) => void }) {
  const [mesManual, setMesManual] = useState<string | null>(null);
  const [diaManual, setDiaManual] = useState<string | null>(null);
  const mes = mesManual ?? hojeStr.slice(0, 7);
  const diaSelecionado = diaManual ?? hojeStr;

  const porDia = useMemo(() => {
    const mapa: Record<string, EntregaItem[]> = {};
    entregas.forEach((e) => {
      const dia = dataDaEntrega(e);
      if (!dia) return;
      (mapa[dia] ||= []).push(e);
    });
    return mapa;
  }, [entregas]);
  const semData = useMemo(() => entregas.filter((e) => !dataDaEntrega(e)), [entregas]);

  if (!mes) return <div className="h-40 rounded-2xl bg-superficie border border-linha" />;

  const [ano, mesNum] = mes.split('-').map(Number);
  const primeiroDia = new Date(ano, mesNum - 1, 1).getDay();
  const diasNoMes = new Date(ano, mesNum, 0).getDate();
  const celulas: (string | null)[] = [
    ...Array.from({ length: primeiroDia }, () => null),
    ...Array.from({ length: diasNoMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`),
  ];
  const mudarMes = (delta: number) => {
    const d = new Date(ano, mesNum - 1 + delta, 1);
    setMesManual(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    setDiaManual(null);
  };
  const itensDoDia = (porDia[diaSelecionado] || []).slice();
  const totalMes = Object.entries(porDia).filter(([dia]) => dia.startsWith(mes)).reduce((n, [, lista]) => n + lista.length, 0);

  return (
    <div className="space-y-4">
      <div className="p-4 sm:p-5 rounded-2xl bg-superficie border border-linha space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
          <div>
            <h2 className="text-base font-bold text-texto">Calendário de conteúdo</h2>
            <p className="text-xs text-texto-suave">{totalMes ? `${totalMes} ${totalMes === 1 ? 'entrega' : 'entregas'} em ${NOMES_MESES[mesNum - 1]}` : 'Nenhuma entrega com data neste mês.'}</p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => mudarMes(-1)} aria-label="Mês anterior" className="min-h-10 min-w-10 rounded-xl border border-linha text-texto hover:bg-superficie-suave">‹</button>
            <span className="min-w-32 flex-1 text-center text-sm font-semibold text-texto sm:flex-none">{NOMES_MESES[mesNum - 1]} {ano}</span>
            <button type="button" onClick={() => mudarMes(1)} aria-label="Próximo mês" className="min-h-10 min-w-10 rounded-xl border border-linha text-texto hover:bg-superficie-suave">›</button>
            <button type="button" onClick={() => { setMesManual(null); setDiaManual(null); }} className="ml-1 min-h-10 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Hoje</button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">
          {DIAS_SEMANA.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {celulas.map((dia, i) => {
            if (!dia) return <span key={`vazio-${i}`} />;
            const itens = porDia[dia] || [];
            const ehHoje = dia === hojeStr;
            const ativo = dia === diaSelecionado;
            return (
              <button
                key={dia}
                type="button"
                onClick={() => setDiaManual(dia)}
                aria-label={`Dia ${Number(dia.slice(8))}, ${itens.length} ${itens.length === 1 ? 'entrega' : 'entregas'}`}
                className={`min-h-14 sm:min-h-20 rounded-xl border p-1.5 text-left transition ${ativo ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha bg-superficie-suave hover:bg-linha/50'}`}
              >
                <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${ehHoje ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto'}`}>{Number(dia.slice(8))}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {itens.slice(0, 4).map((e) => (
                    <span key={e.id} className={`h-2 w-2 rounded-full ${PONTO_REDE[e.rede_social] || 'bg-linha-forte'}`} />
                  ))}
                  {itens.length > 4 && <span className="text-xs text-texto-suave">+{itens.length - 4}</span>}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3 text-xs text-texto-suave">
          {Object.entries(PONTO_REDE).map(([rede, cor]) => (
            <span key={rede} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${cor}`} />{rede}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-linha-forte" />Outra rede</span>
        </div>
      </div>

      <div className="p-4 sm:p-5 rounded-2xl bg-superficie border border-linha space-y-3">
        <h3 className="text-sm font-bold text-texto">
          {diaSelecionado ? `${diaSelecionado.slice(8)}/${diaSelecionado.slice(5, 7)}` : 'Dia'} · {itensDoDia.length} {itensDoDia.length === 1 ? 'entrega' : 'entregas'}
        </h3>
        {itensDoDia.length === 0 && <p className="text-sm text-texto-suave">Nada marcado para este dia. Para agendar, use o botão &quot;Novo&quot; e escolha a data de publicação.</p>}
        <div className="divide-y divide-linha">
          {itensDoDia.map((ev) => <LinhaEntregaCalendario key={ev.id} ev={ev} onEnviar={onEnviar} />)}
        </div>
      </div>

      {semData.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-superficie border border-aviso/20 space-y-3">
          <h3 className="text-sm font-bold text-aviso">Sem data definida ({semData.length})</h3>
          <p className="text-xs text-texto-suave">Estas entregas ainda não têm data de publicação nem prazo, por isso não aparecem no calendário.</p>
          <div className="divide-y divide-linha">
            {semData.map((ev) => <LinhaEntregaCalendario key={ev.id} ev={ev} onEnviar={onEnviar} />)}
          </div>
        </div>
      )}
    </div>
  );
}

function LinhaEntregaCalendario({ ev, onEnviar }: { ev: EntregaItem; onEnviar: (e: EntregaItem) => void }) {
  const badge = STATUS_BADGE[ev.status] || STATUS_BADGE.rascunho;
  const redeCls = COR_REDE[ev.rede_social] || 'border-linha-forte bg-superficie-suave text-texto';
  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`px-2 py-0.5 rounded-md border text-xs ${redeCls}`}>{ev.rede_social || 'Social'}</span>
          <span className="text-texto-suave text-xs">{ev.formato || ev.tipo}</span>
        </div>
        <p className="text-sm font-semibold text-texto break-words">
          {ev.titulo} <span className="text-texto-suave font-normal">· {ev.cliente_nome}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${badge.cls}`}>{badge.label}</span>
        <button type="button" onClick={() => onEnviar(ev)} className="min-h-9 px-3 rounded-lg bg-superficie-suave hover:bg-linha/50 border border-linha text-xs text-texto flex items-center gap-1">
          <Send className="w-3 h-3 text-sucesso" />
          Enviar no WhatsApp
        </button>
      </div>
    </div>
  );
}


interface CustoFreela {
  id: string;
  descricao: string;
  valor: number;
  data_vencimento: string;
  data_pagamento: string | null;
  status: string;
}

function CustosFreelancer({ uid, entregas, hojeStr }: { uid: string; entregas: EntregaItem[]; hojeStr: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [itens, setItens] = useState<CustoFreela[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [nome, setNome] = useState('');
  const [projeto, setProjeto] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState('');
  const [pago, setPago] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState('');

  const carregar = useCallback(async () => {
    const { data: linhas, error } = await supabase
      .from('lancamentos_financeiros')
      .select('id, descricao, valor, data_vencimento, data_pagamento, status')
      .eq('user_id', uid)
      .eq('tipo', 'despesa')
      .eq('categoria', 'Freelancer')
      .order('data_vencimento', { ascending: false })
      .limit(200);
    if (error) setMsg(error.message);
    else setItens((linhas || []) as CustoFreela[]);
    setCarregando(false);
  }, [supabase, uid]);

  useEffect(() => {
    const t = setTimeout(() => { void carregar(); }, 0);
    return () => clearTimeout(t);
  }, [carregar]);

  const projetos = useMemo(() => Array.from(new Set(entregas.map((e) => e.titulo))).slice(0, 80), [entregas]);
  const valorNum = lerValorDigitado(valor);
  const faltas: string[] = [];
  if (!nome.trim()) faltas.push('Nome do freelancer');
  if (!(valorNum > 0)) faltas.push('Valor');
  if (!(data || hojeStr)) faltas.push('Data');

  const mes = hojeStr.slice(0, 7);
  const doMes = itens.filter((i) => String(i.data_pagamento || i.data_vencimento).slice(0, 7) === mes);
  const totalMes = doMes.reduce((a, i) => a + Number(i.valor), 0);
  const aPagar = itens.filter((i) => i.status === 'pendente' || i.status === 'atrasado').reduce((a, i) => a + Number(i.valor), 0);
  const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (faltas.length > 0) return;
    setSalvando(true);
    setMsg('');
    const dia = data || hojeStr;
    const { error } = await supabase.from('lancamentos_financeiros').insert({
      user_id: uid,
      tipo: 'despesa',
      categoria: 'Freelancer',
      descricao: `Freelancer ${nome.trim()} — ${projeto || 'Geral'}`,
      valor: valorNum,
      data_vencimento: dia,
      status: pago ? 'pago' : 'pendente',
      ...(pago ? { data_pagamento: dia } : {}),
    });
    setSalvando(false);
    if (error) { setMsg(error.message); return; }
    setNome(''); setValor(''); setProjeto(''); setData(''); setPago(false);
    setMsg('Custo salvo. Ele já aparece nas despesas do Financeiro.');
    void carregar();
  }

  async function marcarPago(item: CustoFreela) {
    const { error } = await supabase
      .from('lancamentos_financeiros')
      .update({ status: 'pago', data_pagamento: hojeStr })
      .eq('id', item.id)
      .eq('user_id', uid);
    if (error) setMsg(error.message);
    else void carregar();
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-linha bg-superficie p-4">
          <p className="text-xs text-texto-suave">Gasto com freelancers no mês</p>
          <p className="text-lg font-bold text-alerta">{brl(totalMes)}</p>
        </div>
        <div className="rounded-2xl border border-linha bg-superficie p-4">
          <p className="text-xs text-texto-suave">Ainda a pagar</p>
          <p className="text-lg font-bold text-aviso">{brl(aPagar)}</p>
        </div>
      </div>

      <form onSubmit={salvar} className="rounded-2xl border border-linha bg-superficie p-4 space-y-3 text-xs">
        <p className="text-sm font-semibold text-texto">Novo custo de freelancer</p>
        <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-texto mb-1">Nome do freelancer <span className="text-alerta">*</span></label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: João (editor)"
              className={`w-full px-3 py-2 rounded-xl bg-superficie border text-base sm:text-xs text-texto ${nome.trim() ? 'border-linha-forte' : 'border-alerta/60'}`} />
          </div>
          <div>
            <label className="block text-texto mb-1">Projeto</label>
            <select value={projeto} onChange={(e) => setProjeto(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto">
              <option value="">Geral (sem projeto)</option>
              {projetos.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-texto mb-1">Valor (R$) <span className="text-alerta">*</span></label>
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 300"
              className={`w-full px-3 py-2 rounded-xl bg-superficie border text-base sm:text-xs text-texto ${valorNum > 0 ? 'border-linha-forte' : 'border-alerta/60'}`} />
          </div>
          <div>
            <label className="block text-texto mb-1">Data</label>
            <input type="date" value={data || hojeStr} onChange={(e) => setData(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-superficie border border-linha-forte text-base sm:text-xs text-texto" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-texto cursor-pointer">
          <input type="checkbox" checked={pago} onChange={(e) => setPago(e.target.checked)} className="h-4 w-4 accent-primaria" />
          Já paguei esse freelancer
        </label>
        {faltas.length > 0 && <p className="text-aviso">Preencha para liberar: {faltas.join(', ')}.</p>}
        <button type="submit" disabled={salvando || faltas.length > 0}
          className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 disabled:opacity-50 text-xs font-semibold text-texto-sobre-primaria">
          {salvando ? 'Salvando...' : 'Salvar custo'}
        </button>
        {msg && <p className="text-sucesso">{msg}</p>}
      </form>

      <div className="rounded-2xl border border-linha bg-superficie divide-y divide-linha">
        {carregando ? (
          <p className="p-4 text-xs text-texto-suave">Carregando...</p>
        ) : itens.length === 0 ? (
          <p className="p-4 text-xs text-texto-suave">Nenhum custo de freelancer ainda.</p>
        ) : (
          itens.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 p-3 text-xs">
              <div className="min-w-0">
                <p className="truncate font-medium text-texto">{i.descricao.replace(/^Freelancer /, '')}</p>
                <p className="text-xs text-texto-suave">{String(i.data_pagamento || i.data_vencimento).slice(0, 10).split('-').reverse().join('/')}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-semibold text-alerta">{brl(Number(i.valor))}</span>
                {i.status === 'pago' ? (
                  <span className="rounded-full bg-superficie px-2 py-0.5 text-xs text-sucesso border-sucesso/50 border">Pago</span>
                ) : (
                  <button type="button" onClick={() => marcarPago(i)} className="rounded-full bg-superficie px-2.5 py-1 text-xs text-aviso hover:bg-superficie-suave border border-aviso/40">
                    Marcar pago
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
