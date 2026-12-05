'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderKanban,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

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
}

const ETAPAS_POR_MODALIDADE: Record<string, string[]> = {
  audiovisual: ['Roteiro', 'Gravação', 'Edição', 'Aprovação', 'Entregue'],
  social_media: ['Pauta', 'Criação', 'Aprovação', 'Agendado', 'Publicado'],
  padrao: ['Briefing', 'Produção', 'Revisão', 'Aprovação', 'Entregue'],
};

const STATUS_BADGE: Record<EntregaItem['status'], { label: string; cls: string }> = {
  rascunho: { label: 'Rascunho', cls: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30' },
  em_criacao: { label: 'Em criação', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  aguardando_cliente: { label: 'Aguardando cliente', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  aprovado: { label: 'Aprovado', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  ajuste_solicitado: { label: 'Ajuste pedido', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  agendado: { label: 'Agendado', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
  publicado: { label: 'Publicado', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' },
};

const COR_REDE: Record<string, string> = {
  Instagram: 'border-pink-500/40 bg-pink-500/10 text-pink-200',
  TikTok: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200',
  YouTube: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  LinkedIn: 'border-blue-500/40 bg-blue-500/10 text-blue-200',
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

export function ProjetosGestaoView({ userId: propUserId }: Props) {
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
      const v = Number(String(valorEstimado).replace(',', '.'));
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

      const valorNum = Number(String(valorEstimado).replace(',', '.'));
      if (!servicoRecorrenteId && !Number.isNaN(valorNum) && valorNum > 0) {
        await supabase.from('lancamentos_financeiros').insert({
          user_id: uid,
          tipo: 'receita',
          descricao: `Projeto: ${titulo.trim()} — ${clienteNome.trim()}`,
          valor: valorNum,
          data_vencimento: jaRecebido ? dataRecebido : prazo || hojeStr,
          status: jaRecebido ? 'pago' : 'pendente',
          ...(jaRecebido ? { data_pagamento: dataRecebido } : {}),
          categoria: 'Projetos / Audiovisual',
        });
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
      setFeedback('Projeto / entrega cadastrado com sucesso.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  async function criarServicoRecorrente(e: React.FormEvent) {
    e.preventDefault();
    if (!mCliente.trim() || !uid) return;
    setSalvando(true);
    setFeedback('');
    try {
      const valorMensal = Number(String(mValor).replace(',', '.')) || 0;
      const diaVenc = Math.min(31, Math.max(1, Number(mDiaVenc) || 10));
      const { data, error } = await supabase
        .from('servicos_recorrentes')
        .insert({
          user_id: uid,
          cliente_nome: mCliente.trim(),
          nome: mNomePlano.trim() || 'Plano Mensal',
          valor_mensal: valorMensal,
          dia_vencimento: diaVenc,
          entregas_mes_combinadas: {
            posts: Number(mPosts) || 0,
            videos: Number(mVideos) || 0,
          },
          ativo: true,
        })
        .select('*')
        .single();

      if (error) throw error;
      if (data) {
        setServicos((prev) => [data as ServicoRecorrente, ...prev]);
      }
      setMCliente('');
      setModalMensalAberto(false);
      setFeedback('Cliente mensal ativado.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao criar cliente mensal.');
    } finally {
      setSalvando(false);
    }
  }

  async function gerarCobrancaMensal(srv: ServicoRecorrente) {
    if (!uid || !hojeStr) return;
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

    await supabase
      .from('entregas')
      .update({ etapa_kanban: novaEtapa, status: novoStatus, updated_at: new Date().toISOString() })
      .eq('id', entrega.id);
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
    const enderecoWhatsApp = `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
    if (janelaWhatsApp) {
      janelaWhatsApp.location.href = enderecoWhatsApp;
      setFeedback('WhatsApp aberto com a mensagem pronta. Escolha o contato e envie.');
    } else {
      setFeedback(`Seu navegador bloqueou a janela. Copie e envie este link ao cliente: ${url}`);
    }
  }

  return (
    <div className="space-y-6 text-zinc-100">
      {/* Cabeçalho e Ação Principal Sempre Visível */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <FolderKanban className="w-6 h-6 text-emerald-400" />
            Gerenciamento &amp; Recorrência
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Gerenciamento de projetos audiovisuais, clientes mensais, calendário editorial e aprovação por link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={carregarDados}
            className="px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>

          <button
            type="button"
            onClick={() => setModalMensalAberto(true)}
            className="px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition"
          >
            <Repeat className="w-3.5 h-3.5" />
            Novo cliente mensal
          </button>

          <button
            type="button"
            onClick={() => setModalAberto(true)}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-lg shadow-emerald-950/50 transition"
          >
            <Plus className="w-4 h-4" />
            Novo projeto
          </button>
        </div>
      </div>

      {/* 3 Números Grandes Clicáveis de Filtro */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setFiltroKpi((f) => (f === 'atrasados' ? 'todos' : 'atrasados'))}
          className={`text-left p-4 rounded-2xl border transition ${
            filtroKpi === 'atrasados'
              ? 'bg-rose-500/15 border-rose-500/50'
              : 'bg-[#121216] border-white/[0.08] hover:border-rose-500/30'
          }`}
        >
          <span className="text-xs font-medium text-rose-300 block">Atrasados</span>
          <span className="text-3xl font-bold tabular-nums text-rose-400 mt-1 block">{kpis.atrasados}</span>
        </button>

        <button
          type="button"
          onClick={() => setFiltroKpi((f) => (f === 'aguardando' ? 'todos' : 'aguardando'))}
          className={`text-left p-4 rounded-2xl border transition ${
            filtroKpi === 'aguardando'
              ? 'bg-amber-500/15 border-amber-500/50'
              : 'bg-[#121216] border-white/[0.08] hover:border-amber-500/30'
          }`}
        >
          <span className="text-xs font-medium text-amber-300 block">Aguardando aprovação</span>
          <span className="text-3xl font-bold tabular-nums text-[#E5C158] mt-1 block">{kpis.aguardando}</span>
        </button>

        <button
          type="button"
          onClick={() => setFiltroKpi((f) => (f === 'entregues_mes' ? 'todos' : 'entregues_mes'))}
          className={`text-left p-4 rounded-2xl border transition ${
            filtroKpi === 'entregues_mes'
              ? 'bg-emerald-500/15 border-emerald-500/50'
              : 'bg-[#121216] border-white/[0.08] hover:border-emerald-500/30'
          }`}
        >
          <span className="text-xs font-medium text-emerald-300 block">Entregues no mês</span>
          <span className="text-3xl font-bold tabular-nums text-emerald-400 mt-1 block">{kpis.entreguesMes}</span>
        </button>
      </div>

      {/* Alternância de Visões no Topo */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#121216] p-1.5 rounded-2xl border border-white/[0.08]">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setVisao('projetos')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              visao === 'projetos' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" />
            Por projeto
          </button>

          <button
            type="button"
            onClick={() => setVisao('mensais')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              visao === 'mensais' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Por cliente mensal ({servicos.length})
          </button>

          <button
            type="button"
            onClick={() => setVisao('calendario')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              visao === 'calendario' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Calendário de conteúdo
          </button>

          <button
            type="button"
            onClick={() => setVisao('custos')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
              visao === 'custos' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-white'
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
            className="px-3 py-1.5 text-xs text-emerald-300 hover:underline"
          >
            Limpar filtro ativo
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span className="break-all">{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-emerald-300 font-semibold shrink-0">
            OK
          </button>
        </div>
      )}

      {/* VISÃO 1: POR PROJETO (Kanban + seletor "Mover para" no mobile) */}
      {visao === 'projetos' && (
        <div className="space-y-4">
          {entregasFiltradas.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#121216] border border-white/[0.08] text-center space-y-3">
              <Sparkles className="w-7 h-7 text-emerald-400 mx-auto" />
              <p className="text-sm font-semibold text-white">Nenhum projeto ou entrega neste filtro</p>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Cadastre um novo projeto audiovisual, peça de social media ou cliente mensal para acompanhar etapas e links de aprovação.
              </p>
              <button
                type="button"
                onClick={() => setModalAberto(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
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
                const redeCls = COR_REDE[item.rede_social] || 'border-white/15 bg-white/5 text-zinc-200';

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl bg-[#121216] border border-white/[0.08] hover:border-white/15 flex flex-col justify-between gap-3 transition"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-400 truncate">
                          {item.cliente_nome || 'Cliente'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-white leading-snug">{item.titulo}</h3>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-white/[0.05] text-zinc-300 border border-white/10">
                          {item.tipo}
                        </span>
                        {item.rede_social && (
                          <span className={`px-2 py-0.5 rounded-md border ${redeCls}`}>
                            {item.rede_social}
                          </span>
                        )}
                        {(item.data_publicacao || item.prazo) && (
                          <span className="px-2 py-0.5 rounded-md bg-white/[0.04] text-zinc-400 flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {item.data_publicacao || item.prazo}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] text-zinc-400">Mover para:</label>
                        <select
                          aria-label="Mover para etapa"
                          value={item.etapa_kanban}
                          onChange={(e) => moverEtapaEntrega(item, e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0C0C0F] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-500"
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
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition"
                        >
                          <Send className="w-3.5 h-3.5 text-emerald-400" />
                          Enviar aprovação no WhatsApp
                        </button>

                        {item.link_material && (
                          <a
                            href={/^https?:\/\//i.test(item.link_material) ? item.link_material : "#"}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-xs font-medium text-emerald-300 flex items-center gap-1 transition"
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
            <div className="p-8 rounded-2xl bg-[#121216] border border-white/[0.08] text-center space-y-3">
              <Repeat className="w-7 h-7 text-amber-400 mx-auto" />
              <p className="text-sm font-semibold text-white">Nenhum cliente mensal cadastrado</p>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Cadastre contratos recorrentes de social media ou edição mensal com cota de posts/vídeos e geração de cobrança no Financeiro.
              </p>
              <button
                type="button"
                onClick={() => setModalMensalAberto(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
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
                    className="p-5 rounded-2xl bg-[#121216] border border-white/[0.08] space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold text-emerald-400">{srv.cliente_nome}</span>
                        <h3 className="text-base font-bold text-white">{srv.nome}</h3>
                        <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                          Vencimento todo dia {srv.dia_vencimento} ·{' '}
                          <span className="text-[#E5C158] font-semibold">
                            R$ {Number(srv.valor_mensal || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês
                          </span>
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {srv.ativo ? 'Ativo' : 'Pausado'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-zinc-300">
                          {feitas} de {metaTotal} entregas no mês ({metaPosts} posts · {metaVideos} vídeos)
                        </span>
                        <span className="text-emerald-400 font-semibold">{pct}%</span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-[#D4AF37] transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => gerarCobrancaMensal(srv)}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Gerar cobrança no Financeiro
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setServicoRecorrenteId(srv.id);
                          setClienteNome(srv.cliente_nome);
                          setModalAberto(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition"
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={criarProjetoOuEntrega}
            className="w-full max-w-lg rounded-2xl bg-[#121216] border border-white/15 p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-white">Novo projeto / entrega</h2>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-zinc-300 mb-1">
                  Cliente <span className="text-rose-400">*</span>
                </label>
                <input
                  required
                  value={clienteNome}
                  onChange={(e) => setClienteNome(e.target.value)}
                  placeholder="Nome do cliente ou marca"
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">
                  Tipo de trabalho <span className="text-rose-400">*</span>
                </label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                >
                  {tiposTrabalho.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-zinc-300 mb-1">
                  Título da entrega ou projeto <span className="text-rose-400">*</span>
                </label>
                <input
                  required
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex.: Reels lançamento coleção ou Vídeo institucional"
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Rede social</label>
                <select
                  value={redeSocial}
                  onChange={(e) => setRedeSocial(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                >
                  <option value="Instagram">Instagram</option>
                  <option value="TikTok">TikTok</option>
                  <option value="YouTube">YouTube</option>
                  <option value="LinkedIn">LinkedIn</option>
                </select>
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Data de publicação / prazo</label>
                <input
                  type="date"
                  value={dataPublicacao || prazo}
                  onChange={(e) => {
                    setDataPublicacao(e.target.value);
                    setPrazo(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Vincular a cliente mensal</label>
                <select
                  value={servicoRecorrenteId}
                  onChange={(e) => setServicoRecorrenteId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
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
                <label className="block text-zinc-300 mb-1">Valor (R$, se avulso)</label>
                <input
                  value={valorEstimado}
                  onChange={(e) => setValorEstimado(e.target.value)}
                  placeholder="Ex.: 1200"
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              {!servicoRecorrenteId && (
                <div className="sm:col-span-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3 space-y-2">
                  <label className="flex items-start gap-2 text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jaRecebido}
                      onChange={(e) => {
                        setJaRecebido(e.target.checked);
                        if (e.target.checked && !dataRecebido) setDataRecebido(hojeStr);
                      }}
                      className="mt-0.5 h-4 w-4 accent-emerald-500"
                    />
                    <span>
                      Esse projeto já foi fechado e eu já recebi o valor
                      <span className="block text-[11px] text-zinc-400">
                        Entra como recebido no Financeiro e soma na meta do mês da data escolhida.
                      </span>
                    </span>
                  </label>
                  {jaRecebido && (
                    <div>
                      <label className="block text-zinc-300 mb-1">
                        Data em que recebeu <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="date"
                        value={dataRecebido}
                        onChange={(e) => setDataRecebido(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border text-base sm:text-xs text-white ${dataRecebido ? 'border-white/15' : 'border-red-500/60'}`}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-zinc-300 mb-1">Link do material (Drive / Frame / Preview)</label>
                <input
                  value={linkMaterial}
                  onChange={(e) => setLinkMaterial(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-zinc-300 mb-1">Legenda / roteiro / observações</label>
                <textarea
                  rows={2}
                  value={legenda}
                  onChange={(e) => setLegenda(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>
            </div>

            {camposFaltandoProjeto.length > 0 && (
              <p className="text-xs text-amber-300">
                Preencha para liberar: {camposFaltandoProjeto.join(', ')}.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] text-xs text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando || camposFaltandoProjeto.length > 0}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL NOVO CLIENTE MENSAL */}
      {modalMensalAberto && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={criarServicoRecorrente}
            className="w-full max-w-md rounded-2xl bg-[#121216] border border-white/15 p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-white">Novo cliente mensal</h2>
              <button
                type="button"
                onClick={() => setModalMensalAberto(false)}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Fechar
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-300 mb-1">
                  Cliente <span className="text-rose-400">*</span>
                </label>
                <input
                  required
                  value={mCliente}
                  onChange={(e) => setMCliente(e.target.value)}
                  placeholder="Nome do cliente"
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">Nome do plano / serviço</label>
                <input
                  value={mNomePlano}
                  onChange={(e) => setMNomePlano(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300 mb-1">Valor mensal (R$)</label>
                  <input
                    value={mValor}
                    onChange={(e) => setMValor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-300 mb-1">Dia vencimento (1–31)</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={mDiaVenc}
                    onChange={(e) => setMDiaVenc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300 mb-1">Posts / mês</label>
                  <input
                    type="number"
                    min={0}
                    value={mPosts}
                    onChange={(e) => setMPosts(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-300 mb-1">Vídeos / mês</label>
                  <input
                    type="number"
                    min={0}
                    value={mVideos}
                    onChange={(e) => setMVideos(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setModalMensalAberto(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] text-xs text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando || !mCliente.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                {salvando ? 'Salvando...' : 'Salvar plano mensal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}


const NOMES_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PONTO_REDE: Record<string, string> = {
  Instagram: 'bg-pink-400',
  TikTok: 'bg-cyan-400',
  YouTube: 'bg-rose-400',
  LinkedIn: 'bg-blue-400',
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

  if (!mes) return <div className="h-40 rounded-2xl bg-[#121216] border border-white/[0.08]" />;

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
      <div className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-white/[0.08] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">Calendário de conteúdo</h2>
            <p className="text-xs text-zinc-400">{totalMes ? `${totalMes} ${totalMes === 1 ? 'entrega' : 'entregas'} em ${NOMES_MESES[mesNum - 1]}` : 'Nenhuma entrega com data neste mês.'}</p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => mudarMes(-1)} aria-label="Mês anterior" className="min-h-10 min-w-10 rounded-xl border border-white/10 text-zinc-200 hover:bg-white/[0.06]">‹</button>
            <span className="min-w-32 text-center text-sm font-semibold text-white">{NOMES_MESES[mesNum - 1]} {ano}</span>
            <button type="button" onClick={() => mudarMes(1)} aria-label="Próximo mês" className="min-h-10 min-w-10 rounded-xl border border-white/10 text-zinc-200 hover:bg-white/[0.06]">›</button>
            <button type="button" onClick={() => { setMesManual(null); setDiaManual(null); }} className="ml-1 min-h-10 rounded-xl border border-white/10 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06]">Hoje</button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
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
                className={`min-h-14 sm:min-h-20 rounded-xl border p-1.5 text-left transition ${ativo ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'}`}
              >
                <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${ehHoje ? 'bg-emerald-500 text-black' : 'text-zinc-200'}`}>{Number(dia.slice(8))}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {itens.slice(0, 4).map((e) => (
                    <span key={e.id} className={`h-2 w-2 rounded-full ${PONTO_REDE[e.rede_social] || 'bg-zinc-400'}`} />
                  ))}
                  {itens.length > 4 && <span className="text-[10px] text-zinc-400">+{itens.length - 4}</span>}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3 text-[11px] text-zinc-400">
          {Object.entries(PONTO_REDE).map(([rede, cor]) => (
            <span key={rede} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${cor}`} />{rede}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-zinc-400" />Outra rede</span>
        </div>
      </div>

      <div className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-white/[0.08] space-y-3">
        <h3 className="text-sm font-bold text-white">
          {diaSelecionado ? `${diaSelecionado.slice(8)}/${diaSelecionado.slice(5, 7)}` : 'Dia'} · {itensDoDia.length} {itensDoDia.length === 1 ? 'entrega' : 'entregas'}
        </h3>
        {itensDoDia.length === 0 && <p className="text-sm text-zinc-400">Nada marcado para este dia. Para agendar, use o botão &quot;Novo&quot; e escolha a data de publicação.</p>}
        <div className="divide-y divide-white/[0.06]">
          {itensDoDia.map((ev) => <LinhaEntregaCalendario key={ev.id} ev={ev} onEnviar={onEnviar} />)}
        </div>
      </div>

      {semData.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-amber-500/20 space-y-3">
          <h3 className="text-sm font-bold text-amber-200">Sem data definida ({semData.length})</h3>
          <p className="text-xs text-zinc-400">Estas entregas ainda não têm data de publicação nem prazo, por isso não aparecem no calendário.</p>
          <div className="divide-y divide-white/[0.06]">
            {semData.map((ev) => <LinhaEntregaCalendario key={ev.id} ev={ev} onEnviar={onEnviar} />)}
          </div>
        </div>
      )}
    </div>
  );
}

function LinhaEntregaCalendario({ ev, onEnviar }: { ev: EntregaItem; onEnviar: (e: EntregaItem) => void }) {
  const badge = STATUS_BADGE[ev.status] || STATUS_BADGE.rascunho;
  const redeCls = COR_REDE[ev.rede_social] || 'border-white/15 bg-white/5 text-zinc-200';
  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <div className="space-y-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`px-2 py-0.5 rounded-md border text-[11px] ${redeCls}`}>{ev.rede_social || 'Social'}</span>
          <span className="text-zinc-400 text-[11px]">{ev.formato || ev.tipo}</span>
        </div>
        <p className="text-sm font-semibold text-white break-words">
          {ev.titulo} <span className="text-zinc-400 font-normal">· {ev.cliente_nome}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${badge.cls}`}>{badge.label}</span>
        <button type="button" onClick={() => onEnviar(ev)} className="min-h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] text-zinc-200 flex items-center gap-1">
          <Send className="w-3 h-3 text-emerald-400" />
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
  const valorNum = Number(String(valor).replace(',', '.'));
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
        <div className="rounded-2xl border border-white/[0.08] bg-[#121216] p-4">
          <p className="text-[11px] text-zinc-400">Gasto com freelancers no mês</p>
          <p className="text-lg font-bold text-rose-300">{brl(totalMes)}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#121216] p-4">
          <p className="text-[11px] text-zinc-400">Ainda a pagar</p>
          <p className="text-lg font-bold text-amber-300">{brl(aPagar)}</p>
        </div>
      </div>

      <form onSubmit={salvar} className="rounded-2xl border border-white/[0.08] bg-[#121216] p-4 space-y-3 text-xs">
        <p className="text-sm font-semibold text-white">Novo custo de freelancer</p>
        <p className="text-[11px] text-zinc-400"><span className="text-red-400">*</span> obrigatório</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-zinc-300 mb-1">Nome do freelancer <span className="text-red-400">*</span></label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: João (editor)"
              className={`w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border text-base sm:text-xs text-white ${nome.trim() ? 'border-white/15' : 'border-red-500/60'}`} />
          </div>
          <div>
            <label className="block text-zinc-300 mb-1">Projeto</label>
            <select value={projeto} onChange={(e) => setProjeto(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white">
              <option value="">Geral (sem projeto)</option>
              {projetos.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-zinc-300 mb-1">Valor (R$) <span className="text-red-400">*</span></label>
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 300"
              className={`w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border text-base sm:text-xs text-white ${valorNum > 0 ? 'border-white/15' : 'border-red-500/60'}`} />
          </div>
          <div>
            <label className="block text-zinc-300 mb-1">Data</label>
            <input type="date" value={data || hojeStr} onChange={(e) => setData(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0C0C0F] border border-white/15 text-base sm:text-xs text-white" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
          <input type="checkbox" checked={pago} onChange={(e) => setPago(e.target.checked)} className="h-4 w-4 accent-emerald-500" />
          Já paguei esse freelancer
        </label>
        {faltas.length > 0 && <p className="text-amber-300">Preencha para liberar: {faltas.join(', ')}.</p>}
        <button type="submit" disabled={salvando || faltas.length > 0}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white">
          {salvando ? 'Salvando...' : 'Salvar custo'}
        </button>
        {msg && <p className="text-emerald-300">{msg}</p>}
      </form>

      <div className="rounded-2xl border border-white/[0.08] bg-[#121216] divide-y divide-white/[0.06]">
        {carregando ? (
          <p className="p-4 text-xs text-zinc-400">Carregando...</p>
        ) : itens.length === 0 ? (
          <p className="p-4 text-xs text-zinc-400">Nenhum custo de freelancer ainda.</p>
        ) : (
          itens.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 p-3 text-xs">
              <div className="min-w-0">
                <p className="truncate font-medium text-white">{i.descricao.replace(/^Freelancer /, '')}</p>
                <p className="text-[11px] text-zinc-400">{String(i.data_pagamento || i.data_vencimento).slice(0, 10).split('-').reverse().join('/')}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-semibold text-rose-300">{brl(Number(i.valor))}</span>
                {i.status === 'pago' ? (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">Pago</span>
                ) : (
                  <button type="button" onClick={() => marcarPago(i)} className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/25">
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
