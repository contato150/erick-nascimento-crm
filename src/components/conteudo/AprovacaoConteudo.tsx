'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCheck, ChevronDown, Clock, Copy, ExternalLink, Link2, MessageCircle, Send, Sparkles, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Selo } from '@/components/ui/Selo';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { AreaTexto } from '@/components/ui/Campo';
import { useConteudo } from '@/components/conteudo/contexto';
import { ComentariosDoPost } from '@/components/conteudo/EditorConteudo';
import { Miniatura, PontoPerfil, SeloEtapa, SeloFormato, TituloSecao } from '@/components/conteudo/comum';
import {
  APROVACAO, criarLinkAprovacao, dataCurta, excluirLinkAprovacao, linkWhatsApp, listarLinksAprovacao, marcarRespostasVistas, mensagemAprovacao,
  urlAprovacaoConteudo, type ItemConteudo, type LinkAprovacao,
} from '@/lib/conteudo';

export default function AprovacaoConteudo() {
  const { itens, todosItens, perfis, perfilAtual, perfilDoItem, clientes, moverEtapa, trocarItemLocal, notificar, abrirEditor } = useConteudo();
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [gerando, setGerando] = useState(false);
  const [linkNovo, setLinkNovo] = useState<{ link: LinkAprovacao; mensagem: string; telefone: string } | null>(null);
  const [links, setLinks] = useState<LinkAprovacao[] | null>(null);
  const [linksAbertos, setLinksAbertos] = useState(false);
  const [expandido, setExpandido] = useState<string | null>(null);
  const [agora, setAgora] = useState('');
  // Respostas novas: ficam destacadas nesta visita e deixam de contar no sino.
  const [novas] = useState(() => new Set(todosItens.filter((i) => !i.resposta_vista).map((i) => i.id)));
  useEffect(() => {
    const ids = Array.from(novas);
    if (ids.length) {
      ids.forEach((id) => { const item = todosItens.find((i) => i.id === id); if (item) trocarItemLocal({ ...item, resposta_vista: true }); });
      void marcarRespostasVistas(ids);
    }
    void listarLinksAprovacao().then(setLinks);
    const t = setTimeout(() => setAgora(new Date().toISOString()), 0);
    return () => clearTimeout(t);
    // só ao abrir a aba
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const aguardando = useMemo(() => itens.filter((i) => i.etapa === 'aprovacao' && i.aprovacao_status === 'pendente'), [itens]);
  const prontos = useMemo(() => itens.filter((i) => i.etapa === 'pronto'), [itens]);
  const respondidos = useMemo(() => itens
    .filter((i) => novas.has(i.id) || (i.aprovacao_respondida_em && i.aprovacao_status !== 'pendente' && !['postado', 'arquivado'].includes(i.etapa)))
    .sort((a, b) => Number(novas.has(b.id)) - Number(novas.has(a.id)) || (b.aprovacao_respondida_em || b.updated_at).localeCompare(a.aprovacao_respondida_em || a.updated_at)), [itens, novas]);

  const escolhidos = aguardando.filter((i) => selecionados.includes(i.id));
  const perfisEscolhidos = Array.from(new Set(escolhidos.map((i) => i.perfil_id)));
  const faltaGerar = !escolhidos.length ? 'Marque pelo menos um post' : perfisEscolhidos.length > 1 ? 'Escolha posts de um perfil só' : '';

  function alternar(id: string) {
    setSelecionados((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  }

  async function gerar() {
    if (faltaGerar || gerando) return;
    setGerando(true);
    try {
      const perfilId = perfisEscolhidos[0] || null;
      const link = await criarLinkAprovacao(perfilId, escolhidos.map((i) => i.id));
      const perfil = perfis.find((p) => p.id === perfilId);
      const cliente = clientes.find((c) => c.id === perfil?.cliente_id);
      setLinkNovo({ link, mensagem: mensagemAprovacao(cliente?.nome || '', escolhidos.length, urlAprovacaoConteudo(link.token)), telefone: cliente?.whatsapp || '' });
      setLinks((a) => [link, ...(a || [])]);
      setSelecionados([]);
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível gerar o link.', true); }
    setGerando(false);
  }

  async function copiar(texto: string, aviso: string) {
    try { await navigator.clipboard.writeText(texto); notificar(aviso); } catch { notificar('Não foi possível copiar. Segure o texto e copie manualmente.', true); }
  }

  async function desativar(link: LinkAprovacao) {
    try {
      await excluirLinkAprovacao(link.id);
      setLinks((a) => (a || []).filter((l) => l.id !== link.id));
      notificar('Link desativado. O cliente não consegue mais abrir.');
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível desativar.', true); }
  }

  return (
    <div className="space-y-6">
      <section className="obs-card rounded-2xl border border-white/[0.08] p-4">
        <TituloSecao icone={<Send className="h-3.5 w-3.5" />}>Mandar para o cliente aprovar</TituloSecao>
        <p className="-mt-1 mb-3 text-xs text-zinc-400">Marque os posts em aprovação, gere o link e mande no WhatsApp. O cliente vê cada post, comenta e aprova pelo celular, sem precisar de senha.</p>
        {aguardando.length === 0 ? (
          <EstadoVazio
            icone={<CheckCheck className="h-6 w-6" />}
            titulo="Nenhum post esperando aprovação"
            descricao={prontos.length ? `Você tem ${prontos.length} post${prontos.length > 1 ? 's' : ''} pronto${prontos.length > 1 ? 's' : ''}. Mande para aprovação aqui embaixo.` : 'Quando um post estiver na etapa "Em aprovação", ele aparece aqui para gerar o link.'}
          />
        ) : (
          <>
            <div className="mb-2 flex items-center justify-between gap-2">
              <button type="button" onClick={() => setSelecionados(selecionados.length === aguardando.length ? [] : aguardando.map((i) => i.id))} className="obs-focus min-h-10 rounded-lg px-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10">
                {selecionados.length === aguardando.length ? 'Desmarcar todos' : 'Marcar todos'}
              </button>
              <span className="text-xs text-zinc-400">{escolhidos.length} de {aguardando.length} marcados</span>
            </div>
            <ul className="space-y-2">
              {aguardando.map((i) => (
                <li key={i.id}>
                  <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2 transition-colors ${selecionados.includes(i.id) ? 'border-emerald-400/60 bg-emerald-500/10' : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]'}`}>
                    <input type="checkbox" checked={selecionados.includes(i.id)} onChange={() => alternar(i.id)} className="h-5 w-5 shrink-0 accent-emerald-500" />
                    <Miniatura item={i} className="h-12 w-12 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-zinc-50">{i.titulo}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                        <SeloFormato formato={i.formato} />
                        {i.data_publicacao && <span>{dataCurta(i.data_publicacao)}</span>}
                        {!perfilAtual && <span className="inline-flex items-center gap-1"><PontoPerfil perfil={perfilDoItem(i)} className="h-2 w-2" />{perfilDoItem(i)?.nome}</span>}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <Botao icone={<Link2 className="h-4 w-4" />} onClick={() => void gerar()} carregando={gerando} desabilitadoPorque={faltaGerar || undefined} larguraTotal>Gerar link de aprovação</Botao>
            </div>
          </>
        )}

        {linkNovo && (
          <div className="mt-4 space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/[0.07] p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-emerald-100"><Sparkles className="h-4 w-4" /> Link pronto! Vale por 30 dias.</p>
            <div className="flex gap-2">
              <input readOnly value={urlAprovacaoConteudo(linkNovo.link.token)} onFocus={(e) => e.target.select()} aria-label="Link de aprovação" className="min-h-11 w-full min-w-0 rounded-[var(--obs-radius-sm)] border border-white/[0.12] bg-field px-3 text-sm text-zinc-200" />
              <Botao variante="secundario" icone={<Copy className="h-4 w-4" />} onClick={() => void copiar(urlAprovacaoConteudo(linkNovo.link.token), 'Link copiado.')} aria-label="Copiar link"><span className="hidden sm:inline">Copiar</span></Botao>
            </div>
            <AreaTexto rotulo="Mensagem para o WhatsApp" value={linkNovo.mensagem} onChange={(e) => setLinkNovo({ ...linkNovo, mensagem: e.target.value })} rows={5} dica={linkNovo.telefone ? 'Vai direto para o WhatsApp do cliente do perfil. Pode mudar o texto antes.' : 'O perfil não tem cliente com WhatsApp: você escolhe o contato ao abrir.'} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <a href={linkWhatsApp(linkNovo.mensagem, linkNovo.telefone)} target="_blank" rel="noreferrer" className="obs-press obs-focus inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[var(--obs-radius-md)] bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400">
                <MessageCircle className="h-4 w-4" /> Enviar no WhatsApp
              </a>
              <Botao variante="secundario" icone={<Copy className="h-4 w-4" />} onClick={() => void copiar(linkNovo.mensagem, 'Mensagem copiada.')}>Copiar mensagem</Botao>
            </div>
          </div>
        )}
      </section>

      {prontos.length > 0 && (
        <section>
          <TituloSecao icone={<Clock className="h-3.5 w-3.5" />}>Prontos, ainda não enviados</TituloSecao>
          <ul className="grid gap-2 sm:grid-cols-2">
            {prontos.map((i) => (
              <li key={i.id} className="obs-card flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.06] p-2">
                <button type="button" onClick={() => abrirEditor(i)} className="obs-focus flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left">
                  <Miniatura item={i} className="h-11 w-11 rounded-lg" />
                  <span className="line-clamp-2 min-w-0 text-sm font-semibold text-zinc-100">{i.titulo}</span>
                </button>
                <Botao tamanho="pequeno" variante="secundario" onClick={() => void moverEtapa(i, 'aprovacao')}>Mandar p/ aprovação</Botao>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <TituloSecao icone={<MessageCircle className="h-3.5 w-3.5" />}>Respostas do cliente</TituloSecao>
        {respondidos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/[0.12] p-5 text-center text-sm text-zinc-500">Quando o cliente responder pelo link, a resposta e os comentários aparecem aqui.</p>
        ) : (
          <ul className="space-y-2">
            {respondidos.map((i) => (
              <LinhaResposta key={i.id} item={i} nova={novas.has(i.id)} aberto={expandido === i.id} onAlternar={() => setExpandido(expandido === i.id ? null : i.id)} />
            ))}
          </ul>
        )}
      </section>

      <section className="obs-card rounded-2xl border border-white/[0.08]">
        <button type="button" onClick={() => setLinksAbertos((v) => !v)} aria-expanded={linksAbertos} className="obs-focus flex min-h-12 w-full items-center justify-between px-4 text-sm font-semibold text-zinc-200">
          Links já enviados {links ? `(${links.length})` : ''}
          <ChevronDown className={`h-4 w-4 transition-transform ${linksAbertos ? 'rotate-180' : ''}`} />
        </button>
        {linksAbertos && (
          <ul className="space-y-2 p-3 pt-0">
            {links === null && <li className="text-xs text-zinc-500">Carregando...</li>}
            {links?.length === 0 && <li className="text-xs text-zinc-500">Nenhum link gerado ainda.</li>}
            {links?.map((l) => {
              const expirado = Boolean(agora) && l.expira_em < agora;
              const perfil = perfis.find((p) => p.id === l.perfil_id);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5 text-xs text-zinc-300">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-zinc-100">{l.item_ids.length} post{l.item_ids.length !== 1 ? 's' : ''}{perfil ? ` · ${perfil.nome}` : ''}</span>
                    <span className="text-zinc-500">Criado em {dataCurta(l.criado_em)} · {expirado ? 'expirou' : `vale até ${dataCurta(l.expira_em)}`}</span>
                  </span>
                  {expirado ? <Selo tom="perigo">Expirado</Selo> : (
                    <>
                      <button type="button" onClick={() => void copiar(urlAprovacaoConteudo(l.token), 'Link copiado.')} aria-label="Copiar link" className="obs-focus flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/[0.06]"><Copy className="h-4 w-4" /></button>
                      <a href={urlAprovacaoConteudo(l.token)} target="_blank" rel="noreferrer" aria-label="Abrir página do cliente" className="obs-focus flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/[0.06]"><ExternalLink className="h-4 w-4" /></a>
                    </>
                  )}
                  <button type="button" onClick={() => void desativar(l)} aria-label="Desativar link" className="obs-focus flex h-10 w-10 items-center justify-center rounded-lg text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function LinhaResposta({ item, nova, aberto, onAlternar }: { item: ItemConteudo; nova: boolean; aberto: boolean; onAlternar: () => void }) {
  const { abrirEditor, moverEtapa } = useConteudo();
  const status = APROVACAO[item.aprovacao_status];
  return (
    <li className={`obs-card rounded-xl border p-3 ${nova ? 'border-amber-400/50' : 'border-white/[0.06]'}`}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => abrirEditor(item)} className="obs-focus shrink-0 rounded-lg" aria-label={`Abrir ${item.titulo}`}><Miniatura item={item} className="h-12 w-12 rounded-lg" /></button>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-zinc-50">
            <span className="truncate">{item.titulo}</span>
            {nova && <Selo tom="atencao" pulsando>Nova</Selo>}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
            {item.aprovacao_status === 'pendente' ? <Selo tom="info">Cliente comentou</Selo> : <Selo tom={status.tom}>{status.rotulo}</Selo>}
            <SeloEtapa etapa={item.etapa} pequeno />
            <span>{item.aprovacao_nome ? `${item.aprovacao_nome} · ` : ''}{item.aprovacao_respondida_em ? new Date(item.aprovacao_respondida_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Botao tamanho="pequeno" variante="secundario" icone={<MessageCircle className="h-3.5 w-3.5" />} onClick={onAlternar} aria-expanded={aberto}>{aberto ? 'Fechar conversa' : 'Ver comentários e responder'}</Botao>
        {item.aprovacao_status === 'aprovado' && item.etapa === 'aprovado' && <Botao tamanho="pequeno" variante="dourado" onClick={() => void moverEtapa(item, 'agendado')}>Marcar como agendado</Botao>}
        {item.aprovacao_status === 'ajustes' && item.etapa === 'producao' && <Botao tamanho="pequeno" variante="fantasma" onClick={() => abrirEditor(item)}>Fazer ajustes</Botao>}
      </div>
      {aberto && <div className="mt-3 border-t border-white/[0.06] pt-3"><ComentariosDoPost item={item} compacto /></div>}
    </li>
  );
}
