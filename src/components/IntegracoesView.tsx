'use client';

import { motion } from 'framer-motion';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bot,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  Copy,
  Globe,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { JanelaNoTopo, StaggerCard, StaggerGrid } from '@/components/ui/MotionPrimitives';
import { useModalBehavior } from '@/components/useModalBehavior';
import AcessoSuporte from '@/components/integracoes/AcessoSuporte';
import BaixarMeusDados from '@/components/integracoes/BaixarMeusDados';
import MinhaAssinatura from '@/components/integracoes/MinhaAssinatura';
import NumeroWhatsApp from '@/components/integracoes/NumeroWhatsApp';
import type {
  ConfiguracoesIntegracoesInput,
  NovoWebhookFormularioInput,
  WebhookFormularioCRM,
} from '@/lib/crm-service';

type Modal = 'novo-webhook' | 'whatsapp' | 'desconectar-google' | 'rotacionar-token' | 'excluir-webhook' | null;
type StatusGoogle = 'conectado' | 'desconectado' | 'token_expirado' | 'erro_api';
type ConfiguracoesIntegracoes = ConfiguracoesIntegracoesInput & {
  assistente_api_token?: string | null;
};

interface IntegracoesViewProps {
  webhooksFormularios: WebhookFormularioCRM[];
  configuracoes: ConfiguracoesIntegracoes;
  statusGoogle: StatusGoogle;
  mensagemGoogle: string;
  ultimaSincronizacaoGoogle: string;
  sincronizandoGoogle: boolean;
  onCriarWebhook(input: NovoWebhookFormularioInput): Promise<WebhookFormularioCRM | null>;
  onAlternarWebhook(id: string, ativo: boolean): Promise<boolean>;
  onExcluirWebhook(id: string): Promise<boolean>;
  onAtualizarConfig(input: ConfiguracoesIntegracoesInput): Promise<boolean>;
  onRotacionarTokenAssistente(): Promise<string | null>;
  onTestarGoogle(): Promise<boolean>;
  onDesconectarGoogle(): Promise<boolean>;
}

const INPUT_CLASS = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-400 focus:border-emerald-400 sm:text-sm';

function gerarTokenLocal() {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Este navegador não oferece geração segura de tokens.');
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function formatarDataHora(valor?: string | null) {
  if (!valor) return 'Ainda não recebeu envios';
  const data = new Date(valor);
  if (!Number.isFinite(data.getTime())) return 'Data indisponível';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(data);
}

function BotaoCopiar({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.08] obs-card px-3 text-xs font-semibold text-zinc-300 transition-colors hover:bg-white/[0.05]"
    >
      <Copy className="h-4 w-4" /> {children}
    </button>
  );
}

export default function IntegracoesView({
  webhooksFormularios,
  configuracoes,
  statusGoogle,
  mensagemGoogle,
  ultimaSincronizacaoGoogle,
  sincronizandoGoogle,
  onCriarWebhook,
  onAlternarWebhook,
  onExcluirWebhook,
  onAtualizarConfig,
  onRotacionarTokenAssistente,
  onTestarGoogle,
  onDesconectarGoogle,
}: IntegracoesViewProps) {
  const [modal, setModal] = useState<Modal>(null);
  const [expandedWebhook, setExpandedWebhook] = useState<string | null>(null);
  const [webhookParaExcluir, setWebhookParaExcluir] = useState<WebhookFormularioCRM | null>(null);
  const [origin, setOrigin] = useState('');
  const [tokenAssistenteLocal, setTokenAssistenteLocal] = useState('');
  const [feedback, setFeedback] = useState<{ texto: string; erro: boolean } | null>(null);
  const [erroFormulario, setErroFormulario] = useState('');
  const [busy, setBusy] = useState('');
  const [formWebhook, setFormWebhook] = useState<NovoWebhookFormularioInput>({
    nome: '',
    origem: 'site',
    especialidade_padrao: '',
  });
  const fecharModal = useCallback(() => {
    setModal(null);
    setErroFormulario('');
    setWebhookParaExcluir(null);
  }, []);
  useModalBehavior(Boolean(modal), fecharModal);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setOrigin(window.location.origin));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const whatsappToken = configuracoes.whatsapp_webhook_token || '';
  const whatsappTokenValido = /^[a-f0-9]{64}$/i.test(whatsappToken);
  const whatsappConectado = configuracoes.whatsapp_conectado === true && whatsappTokenValido;
  const assistantToken = tokenAssistenteLocal || configuracoes.assistente_api_token || '';
  const whatsappUrl = whatsappToken
    ? `${origin}/api/webhooks/whatsapp?token=${encodeURIComponent(whatsappToken)}`
    : '';
  const assistantUrl = `${origin}/api/assistente`;
  const googleConnected = statusGoogle === 'conectado';

  const copiar = async (value: string, label: string) => {
    if (!value) {
      setFeedback({ texto: 'O endereço ainda não está disponível.', erro: true });
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ texto: `${label} copiado.`, erro: false });
    } catch {
      setFeedback({ texto: 'Não foi possível copiar. Selecione e copie o texto manualmente.', erro: true });
    }
  };

  const submitWebhook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErroFormulario('');
    setBusy('criando-webhook');
    try {
      const created = await onCriarWebhook(formWebhook);
      if (created) {
        setExpandedWebhook(created.id);
        setFormWebhook({ nome: '', origem: 'site', especialidade_padrao: '' });
        fecharModal();
        setFeedback({ texto: 'Webhook criado e pronto para receber formulários.', erro: false });
      }
    } catch (error) {
      setErroFormulario(error instanceof Error ? error.message : 'Não foi possível criar o webhook.');
    } finally {
      setBusy('');
    }
  };

  const alternarWhatsapp = async (atualizar: ConfiguracoesIntegracoesInput) => {
    setBusy('whatsapp');
    try {
      const ok = await onAtualizarConfig(atualizar);
      if (!ok) {
        setFeedback({ texto: 'Não foi possível salvar as configurações do WhatsApp.', erro: true });
        return false;
      }
      return true;
    } finally {
      setBusy('');
    }
  };

  const conectarWhatsapp = async () => {
    let token = whatsappTokenValido ? whatsappToken : '';
    if (!token) {
      try {
        token = gerarTokenLocal();
      } catch (error) {
        setFeedback({ texto: error instanceof Error ? error.message : 'Não foi possível gerar um token.', erro: true });
        return;
      }
    }
    if (await alternarWhatsapp({ whatsapp_conectado: true, whatsapp_webhook_token: token })) {
      setModal('whatsapp');
    }
  };

  const verificarWhatsapp = async () => {
    if (!whatsappTokenValido) {
      setFeedback({ texto: 'Conecte o WhatsApp para gerar o endereço de webhook.', erro: true });
      return;
    }
    setBusy('verificando-whatsapp');
    try {
      const response = await fetch(`/api/webhooks/whatsapp?token=${encodeURIComponent(whatsappToken)}`, {
        cache: 'no-store',
      });
      const data = await response.json() as { ok?: boolean; conectado?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setFeedback({ texto: data.error || 'Não foi possível verificar o webhook do WhatsApp.', erro: true });
      } else {
        setFeedback({
          texto: data.conectado ? 'Webhook do WhatsApp ativo e validado.' : 'Webhook encontrado, mas está desconectado.',
          erro: !data.conectado,
        });
      }
    } catch {
      setFeedback({ texto: 'Não foi possível acessar o endpoint do WhatsApp.', erro: true });
    } finally {
      setBusy('');
    }
  };

  const rotacionarAssistente = async () => {
    setBusy('token-assistente');
    try {
      const token = await onRotacionarTokenAssistente();
      if (token) {
        setTokenAssistenteLocal(token);
        fecharModal();
        setFeedback({ texto: 'Novo token gerado. O token anterior foi invalidado.', erro: false });
      }
    } catch (error) {
      setFeedback({ texto: error instanceof Error ? error.message : 'Não foi possível gerar um novo token.', erro: true });
    } finally {
      setBusy('');
    }
  };

  const testarWebhook = async (webhook: WebhookFormularioCRM) => {
    const url = `${origin}/api/webhooks/formulario/${encodeURIComponent(webhook.token)}`;
    setBusy(`teste-${webhook.id}`);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: '[TESTE] Lead do webhook',
          telefone: '+550000000000',
          email: 'teste-webhook@example.invalid',
          tipo_trabalho: webhook.especialidade_padrao || 'Teste de integração',
          mensagem: 'Lead gerado pelo botão Testar envio.',
        }),
      });
      const data = await response.json() as { ok?: boolean; error?: string };
      setFeedback(response.ok && data.ok
        ? { texto: 'Teste recebido. Um lead de teste foi adicionado à aba Vendas.', erro: false }
        : { texto: data.error || 'O teste do webhook falhou.', erro: true });
    } catch {
      setFeedback({ texto: 'Não foi possível chamar o webhook. Verifique a conexão e tente novamente.', erro: true });
    } finally {
      setBusy('');
    }
  };

  const confirmarExclusaoWebhook = async () => {
    if (!webhookParaExcluir) return;
    setBusy(`excluir-${webhookParaExcluir.id}`);
    try {
      if (await onExcluirWebhook(webhookParaExcluir.id)) {
        fecharModal();
        setFeedback({ texto: 'Webhook excluído.', erro: false });
      }
    } catch (error) {
      setFeedback({ texto: error instanceof Error ? error.message : 'Não foi possível excluir o webhook.', erro: true });
    } finally {
      setBusy('');
    }
  };

  const desconectarGoogle = async () => {
    setBusy('google-disconnect');
    try {
      if (await onDesconectarGoogle()) {
        fecharModal();
        setFeedback({ texto: 'A autorização do Google Agenda foi revogada.', erro: false });
      }
    } catch (error) {
      setFeedback({ texto: error instanceof Error ? error.message : 'Não foi possível desconectar o Google Agenda.', erro: true });
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="min-w-0 space-y-5 overflow-x-clip text-zinc-50 sm:space-y-6">
      <section className="obs-hero rounded-3xl p-5 sm:p-7">
        <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
          <Plug className="h-4 w-4" /> Conectividade da produtora
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Integrações</h1>
        <p className="mt-2 text-sm text-zinc-300">Conecte o sistema às suas ferramentas externas</p>
        <StaggerGrid className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([
            { nome: 'Formulários', detalhe: `${webhooksFormularios.filter((item) => item.ativo !== false).length} ativo(s)`, ok: webhooksFormularios.some((item) => item.ativo !== false), icon: Globe },
            { nome: 'WhatsApp', detalhe: whatsappConectado ? 'Recebendo mensagens' : 'Desconectado', ok: whatsappConectado, icon: MessageCircle },
            { nome: 'Google Agenda', detalhe: googleConnected ? 'Sincronizado' : statusGoogle === 'token_expirado' ? 'Token expirado' : 'Desconectado', ok: googleConnected, icon: CalendarDays },
            { nome: 'Assistente IA', detalhe: assistantToken ? 'Token ativo' : 'Sem token', ok: Boolean(assistantToken), icon: Bot },
          ]).map(({ nome, detalhe, ok, icon: Icone }) => (
            <StaggerCard key={nome} className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-black/25 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-xl border ${ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400'}`}><Icone className="h-4 w-4" /></span>
                <span className="relative flex h-2.5 w-2.5">
                  {ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
                  <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${ok ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]' : 'bg-zinc-600'}`} />
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-zinc-100">{nome}</p>
              <p className={`text-[11px] ${ok ? 'text-emerald-300' : 'text-zinc-400'}`}>{detalhe}</p>
            </StaggerCard>
          ))}
        </StaggerGrid>
      </section>

      {feedback && (
        <motion.div role="status" initial={{ opacity: 0, y: -8 }} animate={feedback.erro ? { opacity: 1, y: 0, x: [0, -4, 4, -4, 4, 0] } : { opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${feedback.erro ? 'border-rose-500/25 bg-rose-500/10 text-rose-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'}`}>
          {feedback.erro ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{feedback.texto}</span>
        </motion.div>
      )}

      <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-2.5 text-emerald-300"><Globe className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-zinc-50">Formulários do site (webhook)</h2>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">
                Um endereço por formulário. Cada envio vira um lead novo em Orçamentos / Vendas, já com a origem configurada aqui; assim dá para acompanhar de onde cada lead veio.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setModal('novo-webhook')} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700">
            <Plus className="h-4 w-4" /> Novo webhook
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {webhooksFormularios.length ? webhooksFormularios.map((webhook) => {
            const aberto = expandedWebhook === webhook.id;
            const url = `${origin}/api/webhooks/formulario/${encodeURIComponent(webhook.token)}`;
            return (
              <article key={webhook.id} className="overflow-hidden rounded-2xl border border-white/[0.08] bg-elevated/60">
                <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                  <button
                    type="button"
                    aria-expanded={aberto}
                    onClick={() => setExpandedWebhook(aberto ? null : webhook.id)}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${webhook.ativo ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/10 text-zinc-400'}`}><Globe className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-zinc-50">{webhook.nome}</span>
                        <span className="rounded-full bg-[#D4AF37]/15 px-2 py-0.5 text-[10px] font-bold text-gold-text">modo captura</span>
                        {!webhook.ativo && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-400">Pausado</span>}
                      </span>
                      <span className="mt-1 block text-xs text-zinc-400">Origem: {webhook.origem} · <span className="tabular-nums">{webhook.total_envios || 0}</span> envio(s)</span>
                    </span>
                    {aberto ? <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" /> : <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />}
                  </button>
                </div>
                {aberto && (
                  <div className="space-y-4 border-t border-white/[0.08] obs-card p-3 sm:p-4">
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-400">URL completa do webhook</p>
                        <code className="mt-1 block break-all rounded-xl border border-white/[0.08] bg-elevated p-3 text-xs text-zinc-300">{url || `/api/webhooks/formulario/${webhook.token}`}</code>
                        <p className="mt-1 text-[10px] text-zinc-400">Último envio: {formatarDataHora(webhook.ultimo_envio_em)}</p>
                      </div>
                      <BotaoCopiar onClick={() => void copiar(url || `/api/webhooks/formulario/${webhook.token}`, 'URL do webhook')}>Copiar URL</BotaoCopiar>
                    </div>
                    <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
                      <button type="button" disabled={!webhook.ativo || busy === `teste-${webhook.id}`} onClick={() => void testarWebhook(webhook)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                        {busy === `teste-${webhook.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Testar envio de lead
                      </button>
                      <button type="button" disabled={busy === `toggle-${webhook.id}`} onClick={async () => {
                        setBusy(`toggle-${webhook.id}`);
                        try {
                          const ok = await onAlternarWebhook(webhook.id, !webhook.ativo);
                          if (ok) setFeedback({ texto: webhook.ativo ? 'Webhook pausado.' : 'Webhook ativado.', erro: false });
                        } catch (error) {
                          setFeedback({ texto: error instanceof Error ? error.message : 'Não foi possível atualizar o webhook.', erro: true });
                        } finally {
                          setBusy('');
                        }
                      }} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${webhook.ativo ? 'border-amber-500/25 text-amber-300 hover:bg-amber-500/10' : 'border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/10'}`}>
                        {webhook.ativo ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{webhook.ativo ? 'Pausar' : 'Ativar'}
                      </button>
                      <button type="button" onClick={() => { setWebhookParaExcluir(webhook); setModal('excluir-webhook'); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/10">
                        <Trash2 className="h-4 w-4" /> Excluir
                      </button>
                    </div>
                    <p className="text-[10px] leading-relaxed text-zinc-400">O botão de teste cria um lead de teste real na aba Vendas para validar a captura de ponta a ponta.</p>
                  </div>
                )}
              </article>
            );
          }) : (
            <div className="rounded-2xl border border-dashed border-white/[0.12] p-6 text-center">
              <Globe className="mx-auto h-6 w-6 text-zinc-400" />
              <p className="mt-2 text-sm font-semibold text-zinc-300">Nenhum formulário conectado</p>
              <p className="mt-1 text-xs text-zinc-400">Crie um webhook para começar a receber leads do site.</p>
            </div>
          )}
        </div>
      </section>

      <section className={`rounded-3xl border p-4 shadow-sm transition-colors sm:p-6 ${whatsappConectado ? 'border-emerald-500/25 bg-emerald-500/10' : 'border-white/[0.08] obs-card'}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className={`rounded-xl p-2.5 ${whatsappConectado ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.06] text-zinc-400'}`}><MessageCircle className="h-5 w-5" /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-zinc-50">WhatsApp</h2>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${whatsappConectado ? 'bg-emerald-500/15 text-emerald-200' : 'bg-white/[0.06] text-zinc-400'}`}>
                  {whatsappConectado ? 'WhatsApp Conectado' : 'Desconectado'}
                </span>
              </div>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">Conecte seu WhatsApp para receber mensagens de clientes e criar orçamentos/leads automaticamente.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy === 'verificando-whatsapp'} onClick={() => void verificarWhatsapp()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.12] obs-card px-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05] disabled:opacity-60">
              {busy === 'verificando-whatsapp' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Verificar Status
            </button>
            {whatsappConectado ? (
              <button type="button" disabled={busy === 'whatsapp'} onClick={() => void alternarWhatsapp({ whatsapp_conectado: false })} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 obs-card px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-60">
                {busy === 'whatsapp' ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Desconectar
              </button>
            ) : (
              <button type="button" disabled={busy === 'whatsapp'} onClick={() => void conectarWhatsapp()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60">
                {busy === 'whatsapp' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />} Conectar
              </button>
            )}
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-emerald-500/20 bg-card/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-bold text-zinc-100">Criar cards automaticamente</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">Cada mensagem recebida vira um card/lead na aba de Orçamentos / Vendas.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={configuracoes.whatsapp_criar_cards_auto !== false}
            disabled={busy === 'whatsapp'}
            onClick={() => void alternarWhatsapp({ whatsapp_criar_cards_auto: configuracoes.whatsapp_criar_cards_auto === false })}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${configuracoes.whatsapp_criar_cards_auto !== false ? 'bg-emerald-600' : 'bg-zinc-600'}`}
            aria-label="Criar cards de leads automaticamente a partir das mensagens do WhatsApp"
          >
            <span className={`inline-block h-5 w-5 rounded-full obs-card shadow transition-transform ${configuracoes.whatsapp_criar_cards_auto !== false ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>
        {configuracoes.whatsapp_instancia_nome && <p className="mt-3 text-xs text-zinc-400">Instância: <span className="font-semibold text-zinc-300">{configuracoes.whatsapp_instancia_nome}</span></p>}
      </section>

      <NumeroWhatsApp />

      <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-xl bg-white/[0.06] p-2.5 text-zinc-300"><CalendarDays className="h-5 w-5" /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-zinc-50">Integração Google Agenda</h2>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${googleConnected ? 'bg-emerald-500/15 text-emerald-200' : 'bg-white/[0.06] text-zinc-400'}`}>
                  {googleConnected ? 'Conectado ao Google Agenda' : statusGoogle === 'token_expirado' ? 'Token expirado' : 'Desconectado'}
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">{googleConnected ? `Sincronização mais recente: ${formatarDataHora(ultimaSincronizacaoGoogle)}` : mensagemGoogle || 'Conecte a conta Google para sincronizar eventos da Agenda.'}</p>
              {mensagemGoogle && googleConnected && <p className="mt-1 text-xs text-amber-300">{mensagemGoogle}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {googleConnected ? (
              <>
                <button type="button" disabled={sincronizandoGoogle} onClick={() => void onTestarGoogle()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/25 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60">
                  {sincronizandoGoogle ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Testar Conexão
                </button>
                <button type="button" onClick={() => setModal('desconectar-google')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/10">
                  <X className="h-4 w-4" /> Desconectar
                </button>
              </>
            ) : (
              <>
                <a href="/api/google/auth" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800">
                  <Plug className="h-4 w-4" /> Conectar Google
                </a>
                <button type="button" disabled={sincronizandoGoogle} onClick={() => void onTestarGoogle()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.08] px-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05] disabled:opacity-60">
                  <RefreshCw className="h-4 w-4" /> Testar Conexão
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/10 p-2.5 text-gold-text"><Bot className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-zinc-50">ChatGPT e Claude na sua conta</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Conecte o CRM ao ChatGPT ou ao Claude e peça em conversa: “quem me deve esta semana?”, “agenda um ensaio da Maria dia 20 às 15h”, “move o orçamento da Ana para fechado”. A API só acessa os dados da conta deste token; mudanças exigem confirmação e não existe ação de exclusão.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4AF37]/20 bg-[#D4AF37]/[0.06] p-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-gold-text">Endpoint REST seguro</p>
            <code className="mt-1 block break-all text-xs text-zinc-300">{assistantUrl || '/api/assistente'}</code>
          </div>
          <div className="flex flex-wrap gap-2">
            <BotaoCopiar onClick={() => void copiar(assistantUrl || '/api/assistente', 'Endpoint do assistente')}>Copiar endpoint</BotaoCopiar>
            <button type="button" onClick={() => setModal('rotacionar-token')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/25 obs-card px-3 text-xs font-semibold text-gold-text hover:bg-[#D4AF37]/10">
              <RotateCcw className="h-4 w-4" /> {assistantToken ? 'Rotacionar token' : 'Gerar token'}
            </button>
          </div>
        </div>
        {assistantToken && (
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-400">Token da conta</p>
              <code className="mt-1 block max-h-24 overflow-auto break-all rounded-xl border border-white/[0.08] bg-elevated p-3 text-xs text-zinc-300">{assistantToken}</code>
            </div>
            <BotaoCopiar onClick={() => void copiar(assistantToken, 'Token do assistente')}>Copiar token</BotaoCopiar>
          </div>
        )}
        <p className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-amber-300">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          O token concede acesso aos dados desta conta. Guarde-o como uma senha, compartilhe apenas com a integração escolhida e rotacione-o se houver suspeita de exposição. Ações de escrita exigem <code>confirmado: true</code>; exclusões não são disponibilizadas.
        </p>
      </section>

      {modal && (
        <ModalShell title={modalTitle(modal)} onClose={fecharModal}>
          {modal === 'novo-webhook' && (
            <form onSubmit={(event) => void submitWebhook(event)} className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                <Field label="Nome do formulário">
                  <input required maxLength={100} value={formWebhook.nome} onChange={(event) => setFormWebhook((atual) => ({ ...atual, nome: event.target.value }))} placeholder="Ex.: Formulário de casamento" className={INPUT_CLASS} />
                </Field>
                <Field label="Origem">
                  <input required maxLength={100} value={formWebhook.origem} onChange={(event) => setFormWebhook((atual) => ({ ...atual, origem: event.target.value }))} placeholder="site, instagram-ads, casamento..." className={INPUT_CLASS} />
                </Field>
                <Field label="Especialidade padrão">
                  <input maxLength={120} value={formWebhook.especialidade_padrao} onChange={(event) => setFormWebhook((atual) => ({ ...atual, especialidade_padrao: event.target.value }))} placeholder="Ex.: Casamento · foto e vídeo" className={INPUT_CLASS} />
                </Field>
                {erroFormulario && <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-200">{erroFormulario}</p>}
              </div>
              <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-white/[0.08] pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={fecharModal} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
                <button type="submit" disabled={busy === 'criando-webhook'} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60">
                  {busy === 'criando-webhook' && <Loader2 className="h-4 w-4 animate-spin" />} Criar webhook
                </button>
              </div>
            </form>
          )}
          {modal === 'whatsapp' && (
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-sm text-zinc-300">
                <p>Configure este endereço no provedor de WhatsApp como destino dos eventos de mensagens recebidas. O endpoint aceita webhooks JSON e o formato de mensagens do WhatsApp Cloud API.</p>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-400">URL do webhook</p>
                  <code className="mt-1 block break-all rounded-xl border border-white/[0.12] bg-obsidian p-3 text-xs text-emerald-200">{whatsappUrl || `${origin}/api/webhooks/whatsapp`}</code>
                </div>
                <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-zinc-400">
                  <li>Cadastre a URL no provedor e selecione o evento de mensagens recebidas.</li>
                  <li>Para validação Meta, use o token presente na URL como verify token.</li>
                  <li>Envie uma mensagem de teste e use “Verificar Status” para conferir a configuração.</li>
                  <li>As mensagens precisam incluir telefone e conteúdo; leads são agrupados por telefone enquanto estiverem abertos.</li>
                </ol>
                <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">Este endereço contém uma credencial privada. Não publique a URL nem a inclua em código do navegador.</p>
              </div>
              <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-white/[0.08] pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={fecharModal} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-elevated">Fechar</button>
                <button type="button" onClick={() => void copiar(whatsappUrl, 'URL do WhatsApp')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400"><Copy className="h-4 w-4" /> Copiar URL</button>
              </div>
            </div>
          )}
          {modal === 'desconectar-google' && (
            <Confirmacao
              texto="A autorização será revogada no Google e os tokens serão removidos do CRM. Os agendamentos existentes permanecem no sistema."
              confirmar="Desconectar Google"
              busy={busy === 'google-disconnect'}
              onCancel={fecharModal}
              onConfirm={() => void desconectarGoogle()}
              destructive
            />
          )}
          {modal === 'rotacionar-token' && (
            <Confirmacao
              texto={assistantToken ? 'O token atual deixará de funcionar imediatamente. Atualize as integrações que dependem dele.' : 'Será gerado um token privado de acesso à API do assistente.'}
              confirmar={assistantToken ? 'Rotacionar token' : 'Gerar token'}
              busy={busy === 'token-assistente'}
              onCancel={fecharModal}
              onConfirm={() => void rotacionarAssistente()}
            />
          )}
          {modal === 'excluir-webhook' && webhookParaExcluir && (
            <Confirmacao
              texto={`Excluir “${webhookParaExcluir.nome}” invalida a URL atual. Leads já capturados não serão removidos.`}
              confirmar="Excluir webhook"
              busy={busy === `excluir-${webhookParaExcluir.id}`}
              onCancel={fecharModal}
              onConfirm={() => void confirmarExclusaoWebhook()}
              destructive
            />
          )}
        </ModalShell>
      )}


      <MinhaAssinatura />
      <AcessoSuporte />
      <BaixarMeusDados />
    </div>
  );
}

function modalTitle(modal: Exclude<Modal, null>) {
  if (modal === 'novo-webhook') return 'Novo webhook de formulário';
  if (modal === 'whatsapp') return 'Configurar webhook do WhatsApp';
  if (modal === 'desconectar-google') return 'Desconectar Google Agenda';
  if (modal === 'rotacionar-token') return 'Token do assistente';
  return 'Excluir webhook';
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <JanelaNoTopo><div role="presentation" className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="integracoes-modal-titulo" className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-xl sm:rounded-3xl">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-4 sm:px-6">
          <h2 id="integracoes-modal-titulo" className="text-lg font-bold text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-elevated hover:text-white"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 p-4 sm:p-6">{children}</div>
      </section>
    </div></JanelaNoTopo>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-300">{label}</span>{children}</label>;
}

function Confirmacao({
  texto,
  confirmar,
  busy,
  onCancel,
  onConfirm,
  destructive = false,
}: {
  texto: string;
  confirmar: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  destructive?: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className="min-h-0 flex-1 overflow-y-auto text-sm leading-relaxed text-zinc-300">{texto}</p>
      <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-white/[0.08] pt-4 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-elevated">Cancelar</button>
        <button type="button" disabled={busy} onClick={onConfirm} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60 ${destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{confirmar}
        </button>
      </div>
    </div>
  );
}
