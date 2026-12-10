'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Archive, Ban, CircleAlert, Copy, CreditCard, Download, Eye, Receipt, KeyRound, LifeBuoy, Link2, Loader2, LogOut, MessageCircle, RotateCcw, Trash2, UserPlus, Users } from 'lucide-react';
import AcaoContaModal, { type AcaoConta } from '@/components/admin/AcaoContaModal';
import PlanoModal from '@/components/admin/PlanoModal';
import CobrancaModal from '@/components/admin/CobrancaModal';
import { pode, type Papel } from '@/lib/admin-permissoes';
import { COR_SITUACAO, NOMES_PLANOS, situacaoPagamento, sugestaoParaAtraso, type Conta } from '@/components/admin/tipos';

// Contas de clientes do CRM (só aparece para o administrador).
// Criar conta gera um link: o cliente abre, cria a senha e já usa o CRM.


interface LinkGerado {
  link: string;
  nome: string;
  email: string;
}

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';

async function buscarContas(): Promise<{ contas: Conta[] | null; codigo?: string; error?: string }> {
  const resposta = await fetch('/api/admin/contas', { cache: 'no-store' });
  const dados = (await resposta.json().catch(() => ({}))) as { contas?: Conta[]; codigo?: string; error?: string };
  if (!resposta.ok) return { contas: null, codigo: dados.codigo, error: dados.error };
  return { contas: dados.contas ?? [] };
}

function dataCurta(valor: string | null) {
  if (!valor) return '';
  const data = new Date(valor);
  return Number.isFinite(data.getTime()) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(data) : '';
}

export default function ContasClientes({ papel = 'dono', onPrecisaCodigo, onAbrirSuporte }: {
  papel?: Papel;
  onPrecisaCodigo?: (mensagem?: string) => void;
  onAbrirSuporte?: (sessaoId: string, nome: string) => void;
}) {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [estudio, setEstudio] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [email, setEmail] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');
  const [linkGerado, setLinkGerado] = useState<LinkGerado | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [acaoAberta, setAcaoAberta] = useState<{ acao: AcaoConta; conta: Conta } | null>(null);
  const [aviso, setAviso] = useState('');
  const [planoAberto, setPlanoAberto] = useState<Conta | null>(null);
  const [cobrancaAberta, setCobrancaAberta] = useState<Conta | null>(null);

  const aplicar = useCallback((resultado: Awaited<ReturnType<typeof buscarContas>>) => {
    if (resultado.codigo === 'precisa_autenticador') onPrecisaCodigo?.(resultado.error);
    setContas(resultado.contas);
  }, [onPrecisaCodigo]);

  const atualizar = useCallback(async () => {
    aplicar(await buscarContas());
  }, [aplicar]);

  useEffect(() => {
    let ativo = true;
    void buscarContas().then((resultado) => { if (ativo) aplicar(resultado); });
    return () => { ativo = false; };
  }, [aplicar]);

  async function pedir(corpo: Record<string, string>) {
    const resposta = await fetch('/api/admin/contas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; link?: string; codigo?: string };
    if (dados.codigo === 'precisa_autenticador') onPrecisaCodigo?.(dados.error);
    if (!resposta.ok || !dados.ok || !dados.link) throw new Error(dados.error || 'Não foi possível gerar o link.');
    return dados.link;
  }

  async function criar(evento: FormEvent) {
    evento.preventDefault();
    setErro('');
    setOcupado('criar');
    try {
      const link = await pedir({ acao: 'criar', email, nome_estudio: estudio, nome_responsavel: responsavel });
      setLinkGerado({ link, nome: responsavel || estudio, email });
      setCopiado(false);
      setFormAberto(false);
      setEstudio('');
      setResponsavel('');
      setEmail('');
      await atualizar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível criar a conta.');
    } finally {
      setOcupado('');
    }
  }

  async function novoLink(conta: Conta) {
    setErro('');
    setOcupado(conta.id);
    try {
      const link = await pedir({ acao: 'link', email: conta.email });
      setLinkGerado({ link, nome: conta.nomeResponsavel || conta.nomeEstudio, email: conta.email });
      setCopiado(false);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível gerar o link.');
    } finally {
      setOcupado('');
    }
  }

  async function copiarLink() {
    if (!linkGerado) return;
    try {
      await navigator.clipboard.writeText(linkGerado.link);
      setCopiado(true);
    } catch {
      setErro('Não consegui copiar. Selecione o link e copie à mão.');
    }
  }

  // Não é administrador (ou a migração ainda não rodou): não mostra nada.
  if (contas === null) return null;

  const textoWhatsApp = linkGerado
    ? `Oi${linkGerado.nome ? `, ${linkGerado.nome.split(/\s+/)[0]}` : ''}! Seu acesso ao CRM está pronto. Abra este link, crie sua senha e pronto: ${linkGerado.link}`
    : '';

  return (
    <section className="rounded-3xl border border-linha obs-card p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="rounded-xl border border-destaque bg-destaque/30 p-2.5 text-texto-destaque"><Users className="h-5 w-5" /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-texto">Contas de clientes</h2>
              <span className="rounded-full bg-[var(--obs-gold-bg)] px-2.5 py-1 text-xs font-bold text-texto-destaque">Só você vê</span>
            </div>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-texto-suave">Crie o acesso de um cliente. Cada conta tem os próprios contratos, agenda, financeiro e WhatsApp, separados das outras.</p>
          </div>
        </div>
        {pode(papel, 'contas_criar') && <button type="button" onClick={() => { setFormAberto((atual) => !atual); setErro(''); }} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90">
          <UserPlus className="h-4 w-4" /> Nova conta
        </button>}
      </div>

      {formAberto && (
        <form onSubmit={criar} className="mt-5 space-y-4 rounded-2xl border border-linha bg-superficie p-4">
          <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-texto">Nome do estúdio ou produtora <span className="text-alerta" aria-hidden="true">*</span></span>
              <input value={estudio} onChange={(e) => setEstudio(e.target.value)} required placeholder="Ex.: Studio Luz Fotografia" className={INPUT} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-texto">Nome do cliente</span>
              <input value={responsavel} onChange={(e) => setResponsavel(e.target.value)} placeholder="Ex.: Ana" className={INPUT} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-texto">E-mail do cliente <span className="text-alerta" aria-hidden="true">*</span></span>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required autoCapitalize="none" spellCheck={false} placeholder="cliente@exemplo.com" className={INPUT} />
            <span className="mt-1 block text-xs text-texto-suave">É o e-mail que ele vai usar para entrar.</span>
          </label>
          <button type="submit" disabled={ocupado === 'criar'} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-60">
            {ocupado === 'criar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Criar conta e gerar link
          </button>
        </form>
      )}

      {aviso && <p role="status" className="mt-4 rounded-xl bg-superficie-suave p-3 text-sm text-sucesso">{aviso}</p>}
      {erro && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}

      {linkGerado && (
        <div className="mt-5 rounded-2xl border border-linha bg-superficie p-4">
          <p className="text-sm font-bold text-sucesso">Link de acesso de {linkGerado.email}</p>
          <p className="mt-1 text-xs text-texto-suave">Mande para o cliente. O link funciona uma vez só e vale por 24 horas.</p>
          <code className="mt-3 block break-all rounded-xl border border-linha bg-superficie p-3 text-xs text-texto">{linkGerado.link}</code>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void copiarLink()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">
              <Copy className="h-4 w-4" /> {copiado ? 'Copiado!' : 'Copiar link'}
            </button>
            <a href={`https://wa.me/?text=${encodeURIComponent(textoWhatsApp)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90">
              <MessageCircle className="h-4 w-4" /> Enviar pelo WhatsApp
            </a>
          </div>
        </div>
      )}

      <ul className="mt-5 divide-y divide-linha overflow-hidden rounded-2xl border border-linha">
        {contas.map((conta) => (
          <li key={conta.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-texto">{conta.nomeEstudio || conta.email}</p>
              <p className="truncate text-xs text-texto-suave">{conta.email}{conta.nomeResponsavel ? ` · ${conta.nomeResponsavel}` : ''}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
                {conta.voce && <span className="rounded-full bg-superficie px-2 py-0.5 text-sucesso border-sucesso/50 border">Você</span>}
                {conta.statusConta === 'suspensa' && <span className="rounded-full bg-superficie px-2 py-0.5 text-alerta border-alerta/40 border">Suspensa</span>}
                {conta.statusConta === 'encerrada' && (
                  <span className="rounded-full bg-superficie px-2 py-0.5 text-alerta border-alerta/40 border">
                    Encerrada{conta.apagarApos ? (conta.podeApagar ? ' · pronta para apagar' : ` · pode apagar a partir de ${dataCurta(conta.apagarApos ?? null)}`) : ''}
                  </span>
                )}
                {conta.statusConta === 'somente_leitura' && <span className="rounded-full bg-superficie px-2 py-0.5 text-aviso border border-aviso/40">Somente leitura</span>}
                {!conta.voce && <span className="rounded-full bg-[var(--obs-gold-bg)] px-2 py-0.5 text-texto-destaque">{NOMES_PLANOS[conta.plano || 'sem_plano']}{conta.planoValor ? ` · R$ ${conta.planoValor.toFixed(2).replace('.', ',')}` : ''}</span>}
                {!conta.voce && (() => {
                  const situacao = situacaoPagamento(conta);
                  return situacao.texto && situacao.tipo !== 'neutro'
                    ? <span className={`rounded-full px-2 py-0.5 ${COR_SITUACAO[situacao.tipo]}`}>{situacao.texto}</span>
                    : null;
                })()}
                {!conta.voce && !conta.administrador && (conta.suportePermitido
                  ? <span className="rounded-full bg-destaque/30 px-2 py-0.5 text-texto-suave">Suporte liberado</span>
                  : <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-texto-suave">Suporte não liberado</span>)}
                {conta.cobrancaAutomatica && <span className="rounded-full bg-superficie px-2 py-0.5 text-sucesso border-sucesso/50 border">Cobrança automática</span>}
                {conta.whatsappErro && <span className="rounded-full bg-superficie px-2 py-0.5 text-alerta border-alerta/40 border">WhatsApp com erro</span>}
                {!conta.voce && (conta.ultimoAcesso
                  ? <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-texto">Último acesso {dataCurta(conta.ultimoAcesso)}</span>
                  : <span className="rounded-full bg-[var(--obs-gold-bg)] px-2 py-0.5 text-texto-destaque">Ainda não entrou</span>)}
                {conta.whatsapp
                  ? <span className="rounded-full bg-superficie px-2 py-0.5 text-sucesso border-sucesso/50 border">WhatsApp {conta.whatsapp}</span>
                  : !conta.voce && <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-texto-suave">Sem WhatsApp</span>}
              </div>
              {conta.numeros && (
                <p className="mt-2 text-xs text-texto-suave">
                  {conta.numeros.leads} orçamentos ({conta.numeros.leads30d} no mês) · {conta.numeros.contratos} contratos · {conta.numeros.clientes} clientes · {conta.numeros.mensagens30d} mensagens no mês{conta.googleConectado ? ' · Google Agenda ligado' : ''}
                </p>
              )}
              {!conta.voce && (() => {
                const sugestao = sugestaoParaAtraso(conta, situacaoPagamento(conta));
                return sugestao ? <p className="mt-1 text-xs font-semibold text-aviso">{sugestao}</p> : null;
              })()}
              {conta.observacao && <p className="mt-1 text-xs italic text-texto-suave">{conta.observacao}</p>}
            </div>
            {!conta.voce && (
              <div className="flex flex-wrap gap-2 self-start sm:justify-end sm:self-center">
                {pode(papel, 'novo_link') && <button type="button" disabled={ocupado === conta.id} onClick={() => void novoLink(conta)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave disabled:opacity-60">
                  {ocupado === conta.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Novo link
                </button>}
                {!conta.administrador && (
                  <>
                    {pode(papel, 'suporte') && <button type="button" disabled={!conta.suportePermitido} title={conta.suportePermitido ? 'Ver a conta só para leitura' : 'O cliente ainda não liberou o acesso do suporte'} onClick={() => { setAviso(''); setAcaoAberta({ acao: 'suporte', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-destaque px-3 text-xs font-semibold text-texto-suave hover:bg-destaque/30 disabled:cursor-not-allowed disabled:opacity-40">
                      <LifeBuoy className="h-4 w-4" /> Modo suporte
                    </button>}
                    {pode(papel, 'plano') && <button type="button" onClick={() => { setAviso(''); setPlanoAberto(conta); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-destaque px-3 text-xs font-semibold text-texto-destaque hover:bg-destaque/30">
                      <CreditCard className="h-4 w-4" /> Plano
                    </button>}
                    {pode(papel, 'plano') && <button type="button" onClick={() => { setAviso(''); setCobrancaAberta(conta); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-destaque px-3 text-xs font-semibold text-texto-destaque hover:bg-destaque/30">
                      <Receipt className="h-4 w-4" /> Cobrança
                    </button>}
                    {pode(papel, 'derrubar_sessoes') && <button type="button" onClick={() => { setAviso(''); setAcaoAberta({ acao: 'derrubar_sessoes', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">
                      <LogOut className="h-4 w-4" /> Derrubar sessões
                    </button>}
                    {conta.statusConta === 'ativa' && pode(papel, 'somente_leitura') && (
                      <button type="button" onClick={() => { setAviso(''); setAcaoAberta({ acao: 'somente_leitura', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-aviso/30 px-3 text-xs font-semibold text-aviso hover:bg-superficie-suave">
                        <Eye className="h-4 w-4" /> Somente leitura
                      </button>
                    )}
                    {conta.statusConta && conta.statusConta !== 'ativa' && pode(papel, conta.statusConta === 'somente_leitura' ? 'reativar_leitura' : 'reativar') && (
                      <button type="button" onClick={() => { setAviso(''); setAcaoAberta({ acao: 'reativar', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-sucesso/30 px-3 text-xs font-semibold text-sucesso hover:bg-superficie-suave">
                        <RotateCcw className="h-4 w-4" /> Reativar
                      </button>
                    )}
                    {conta.statusConta !== 'suspensa' && conta.statusConta !== 'encerrada' && pode(papel, 'suspender') && (
                      <button type="button" onClick={() => { setAviso(''); setAcaoAberta({ acao: 'suspender', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-alerta/30 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave">
                        <Ban className="h-4 w-4" /> Suspender
                      </button>
                    )}
                    {pode(papel, 'exportar') && <button type="button" onClick={() => { setAviso(''); setAcaoAberta({ acao: 'exportar', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">
                      <Download className="h-4 w-4" /> Exportar dados
                    </button>}
                    {conta.statusConta !== 'encerrada' && pode(papel, 'encerrar') && (
                      <button type="button" onClick={() => { setAviso(''); setAcaoAberta({ acao: 'encerrar', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-alerta/30 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave">
                        <Archive className="h-4 w-4" /> Encerrar conta
                      </button>
                    )}
                    {conta.statusConta === 'encerrada' && pode(papel, 'apagar') && (() => {
                      const liberado = Boolean(conta.podeApagar);
                      return (
                        <button type="button" disabled={!liberado} title={liberado ? 'Apagar todos os dados para sempre' : `Só depois de ${dataCurta(conta.apagarApos ?? null)} (30 dias após encerrar)`} onClick={() => { setAviso(''); setAcaoAberta({ acao: 'apagar', conta }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-alerta px-3 text-xs font-bold text-sobre-status hover:bg-alerta/90 disabled:cursor-not-allowed disabled:opacity-40">
                          <Trash2 className="h-4 w-4" /> {liberado ? 'Apagar de vez' : `Apagar de vez (a partir de ${dataCurta(conta.apagarApos ?? null)})`}
                        </button>
                      );
                    })()}
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {cobrancaAberta && (
        <CobrancaModal
          conta={cobrancaAberta}
          onFechar={() => setCobrancaAberta(null)}
          onFeito={(mensagem) => { setCobrancaAberta(null); setAviso(mensagem); void atualizar(); }}
          onPrecisaCodigo={onPrecisaCodigo}
        />
      )}

      {planoAberto && (
        <PlanoModal
          conta={planoAberto}
          onFechar={() => setPlanoAberto(null)}
          onFeito={(mensagem) => { setPlanoAberto(null); setAviso(mensagem); void atualizar(); }}
          onPrecisaCodigo={onPrecisaCodigo}
        />
      )}

      {acaoAberta && (
        <AcaoContaModal
          acao={acaoAberta.acao}
          conta={{ id: acaoAberta.conta.id, email: acaoAberta.conta.email, nome: acaoAberta.conta.nomeEstudio || acaoAberta.conta.email }}
          onFechar={() => setAcaoAberta(null)}
          onFeito={(mensagem, dados) => {
            const atual = acaoAberta;
            setAcaoAberta(null);
            if (atual.acao === 'suporte' && dados?.sessaoId) {
              onAbrirSuporte?.(dados.sessaoId, atual.conta.nomeEstudio || atual.conta.email);
              return;
            }
            setAviso(mensagem);
            void atualizar();
          }}
        />
      )}
    </section>
  );
}
