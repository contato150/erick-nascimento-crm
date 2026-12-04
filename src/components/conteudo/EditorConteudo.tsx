'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Archive, ExternalLink, MessageCircle, Send, Trash2 } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { AreaTexto, Campo, LegendaObrigatorio, Selecao } from '@/components/ui/Campo';
import { Botao } from '@/components/ui/Botao';
import { Selo } from '@/components/ui/Selo';
import { useConteudo, type RascunhoItem } from '@/components/conteudo/contexto';
import { ArquivosDoPost, FilaArquivos } from '@/components/conteudo/ArquivosConteudo';
import { IconeFormato, SeloEtapa, TituloSecao } from '@/components/conteudo/comum';
import {
  APROVACAO, ETAPAS_CONTEUDO, ETAPA_ARQUIVADO, FORMATOS, comentarComoEquipe, enviarArquivo, estaAtrasado, excluirItem,
  extrasAoMudarEtapa, listarComentarios, marcarRespostasVistas,
  type ComentarioConteudo, type EtapaConteudo, type FormatoConteudo, type ItemConteudo,
} from '@/lib/conteudo';

const LIMITE_LEGENDA = 2200;

export default function EditorConteudo({ item, rascunho, onFechar }: { item: ItemConteudo | null; rascunho?: RascunhoItem; onFechar: () => void }) {
  const ctx = useConteudo();
  const { perfis, perfisAtivos, perfilAtual, equipe, todosItens, hoje, criarRapido, salvarItem, notificar, trocarItemLocal, trocarArquivosLocal, recarregar } = ctx;
  const base = item || rascunho || {};
  const [titulo, setTitulo] = useState(base.titulo || '');
  const [perfilId, setPerfilId] = useState(base.perfil_id || perfilAtual?.id || (perfisAtivos.length === 1 ? perfisAtivos[0].id : ''));
  const [formato, setFormato] = useState<FormatoConteudo>(base.formato || 'reels');
  const [etapa, setEtapa] = useState<EtapaConteudo>(base.etapa || 'pauta');
  const [data, setData] = useState(base.data_publicacao?.slice(0, 10) || '');
  const [hora, setHora] = useState(base.hora?.slice(0, 5) || '');
  const [tema, setTema] = useState(base.tema || '');
  const [responsavel, setResponsavel] = useState(base.responsavel_id || '');
  const [comemorativa, setComemorativa] = useState(base.data_comemorativa || '');
  const [roteiro, setRoteiro] = useState(base.roteiro || '');
  const [legenda, setLegenda] = useState(base.legenda || '');
  const [link, setLink] = useState(base.link_publicado || '');
  const [fila, setFila] = useState<File[]>([]);
  const [salvando, setSalvando] = useState('');
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);

  const temas = useMemo(() => Array.from(new Set(todosItens.map((i) => i.tema.trim()).filter(Boolean))).sort(), [todosItens]);
  const perfisDoSelect = perfis.filter((p) => p.ativo || p.id === perfilId);
  const atrasado = item ? estaAtrasado(item, hoje) : false;

  // Ao abrir um post com resposta nova do cliente, ela conta como vista.
  useEffect(() => {
    if (item && !item.resposta_vista) {
      trocarItemLocal({ ...item, resposta_vista: true });
      void marcarRespostasVistas([item.id]);
    }
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const falta = !titulo.trim() ? 'Falta o título' : !perfilId ? 'Escolha o perfil' : legenda.length > LIMITE_LEGENDA ? `A legenda passou de ${LIMITE_LEGENDA} caracteres` : '';

  async function salvar(evento?: FormEvent) {
    evento?.preventDefault();
    if (falta || salvando) return;
    const dados = {
      titulo: titulo.trim().slice(0, 200), perfil_id: perfilId, formato, tema: tema.trim().slice(0, 80), data_publicacao: data || null,
      hora: hora || null, responsavel_id: responsavel || null, data_comemorativa: comemorativa.trim().slice(0, 120), roteiro, legenda,
      link_publicado: link.trim().slice(0, 500),
    };
    setSalvando('Salvando...');
    if (item) {
      const mudouEtapa = etapa !== item.etapa ? extrasAoMudarEtapa(item, etapa) : {};
      const salvo = await salvarItem(item, { ...dados, ...mudouEtapa }, 'Conteúdo salvo.');
      setSalvando('');
      if (salvo) onFechar();
      return;
    }
    const criado = await criarRapido({ ...dados, etapa, ...(etapa === 'aprovacao' ? { aprovacao_status: 'pendente' as const } : {}) });
    if (!criado) { setSalvando(''); return; }
    if (fila.length) {
      const enviados = [];
      for (let i = 0; i < fila.length; i += 1) {
        setSalvando(`Enviando arquivo ${i + 1} de ${fila.length}...`);
        try { enviados.push(await enviarArquivo(criado.id, fila[i], i)); } catch (erro) {
          notificar(erro instanceof Error ? `${erro.message} O conteúdo foi salvo; tente enviar de novo abrindo o post.` : 'Falha ao enviar arquivos.', true);
          break;
        }
      }
      trocarArquivosLocal(criado.id, enviados);
    }
    setSalvando('');
    onFechar();
  }

  async function arquivar() {
    if (!item) return;
    const salvo = await salvarItem(item, { etapa: 'arquivado' }, 'Conteúdo arquivado. Ele some do planejamento, mas continua guardado.');
    if (salvo) onFechar();
  }

  async function excluir() {
    if (!item) return;
    try {
      await excluirItem(item, ctx.arquivos);
      notificar('Conteúdo excluído.');
      onFechar();
      recarregar();
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível excluir.', true); }
  }

  const aprovacao = item && item.aprovacao_status !== 'pendente' ? APROVACAO[item.aprovacao_status] : null;

  return (
    <ObsidianModal
      open
      onClose={onFechar}
      title={item ? 'Editar conteúdo' : 'Novo conteúdo'}
      description={item ? undefined : 'Preencha só o título e o perfil para começar. O resto pode vir depois.'}
      widthClassName="sm:max-w-2xl"
      footer={(
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-start sm:justify-end">
          <Botao variante="secundario" onClick={onFechar} className="sm:w-auto">Cancelar</Botao>
          <Botao onClick={() => void salvar()} carregando={Boolean(salvando)} desabilitadoPorque={falta || undefined} larguraTotal className="sm:min-w-44">
            {salvando || (item ? 'Salvar alterações' : 'Criar conteúdo')}
          </Botao>
        </div>
      )}
    >
      <form onSubmit={(e) => void salvar(e)} className="space-y-5">
        {item && (
          <div className="flex flex-wrap items-center gap-2">
            <SeloEtapa etapa={item.etapa} />
            {atrasado && <Selo tom="perigo" icone={<AlertTriangle className="h-3 w-3" />}>Atrasado</Selo>}
            {aprovacao && <Selo tom={aprovacao.tom}>{aprovacao.rotulo}{item.aprovacao_nome ? ` · ${item.aprovacao_nome}` : ''}</Selo>}
          </div>
        )}
        <LegendaObrigatorio />
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Título" obrigatorio value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Bastidores do ensaio na praia" maxLength={200} className="sm:col-span-2" autoFocus={!item} />
          <Selecao rotulo="Perfil" obrigatorio value={perfilId} onChange={(e) => setPerfilId(e.target.value)} dica="Em qual perfil este post vai sair">
            <option value="">Escolha...</option>
            {perfisDoSelect.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.arroba ? ` (@${p.arroba.replace(/^@/, '')})` : ''}</option>)}
          </Selecao>
          <Selecao rotulo="Etapa" value={etapa} onChange={(e) => setEtapa(e.target.value as EtapaConteudo)} dica={ETAPAS_CONTEUDO.find((x) => x.chave === etapa)?.dica || ETAPA_ARQUIVADO.dica}>
            {[...ETAPAS_CONTEUDO, ETAPA_ARQUIVADO].map((x) => <option key={x.chave} value={x.chave}>{x.rotulo}</option>)}
          </Selecao>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-zinc-300">Formato</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {FORMATOS.map((f) => (
              <button key={f.chave} type="button" onClick={() => setFormato(f.chave)} aria-pressed={formato === f.chave} title={f.dica}
                className={`obs-press obs-focus flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border text-xs font-semibold ${formato === f.chave ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100' : 'border-white/[0.1] text-zinc-300 hover:border-white/[0.2]'}`}>
                <IconeFormato formato={f.chave} className="h-4 w-4" />{f.rotulo}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Data de publicação" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          <Campo rotulo="Horário" type="time" value={hora} onChange={(e) => setHora(e.target.value)} dica="Opcional" />
          <div className="col-span-2 sm:col-span-1">
            <Campo rotulo="Tema" value={tema} onChange={(e) => setTema(e.target.value)} list="conteudo-temas" placeholder="Ex.: Bastidores, Dicas, Depoimentos" maxLength={80} dica="Agrupa as ideias na aba Pautas" />
            <datalist id="conteudo-temas">{temas.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
          <Selecao rotulo="Responsável" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} className="col-span-2 sm:col-span-1" dica={equipe.length ? undefined : 'Cadastre a equipe em Configurações'}>
            <option value="">Sem responsável</option>
            {equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </Selecao>
          <Campo rotulo="Data comemorativa" value={comemorativa} onChange={(e) => setComemorativa(e.target.value)} placeholder="Ex.: Dia das Mães" maxLength={120} className="col-span-2" dica="Se o post é por causa de uma data especial" />
        </div>

        <AreaTexto rotulo="Roteiro ou descrição" value={roteiro} onChange={(e) => setRoteiro(e.target.value)} rows={4} placeholder="O que vai aparecer, falas, cenas, referências..." />
        <div>
          <AreaTexto rotulo="Legenda" value={legenda} onChange={(e) => setLegenda(e.target.value)} rows={5} placeholder="Texto que vai junto do post, com hashtags se quiser" erro={legenda.length > LIMITE_LEGENDA ? `Passou ${legenda.length - LIMITE_LEGENDA} caracteres do limite do Instagram` : undefined} />
          <p className={`mt-1 text-right text-[11px] tabular-nums ${legenda.length > LIMITE_LEGENDA ? 'text-rose-300' : 'text-zinc-500'}`}>{legenda.length}/{LIMITE_LEGENDA}</p>
        </div>
        {(etapa === 'postado' || link) && (
          <div className="flex items-end gap-2">
            <Campo rotulo="Link do post publicado" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://instagram.com/p/..." className="flex-1" />
            {/^https?:\/\//.test(link.trim()) && <a href={link.trim()} target="_blank" rel="noreferrer" aria-label="Abrir post publicado" className="obs-focus mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]"><ExternalLink className="h-4 w-4" /></a>}
          </div>
        )}

        <section>
          <TituloSecao>Arquivos {formato === 'carrossel' ? '(slides do carrossel)' : ''}</TituloSecao>
          {item ? <ArquivosDoPost itemId={item.id} /> : <FilaArquivos fila={fila} onFila={setFila} />}
        </section>

        {item && <ComentariosDoPost item={item} />}

        {item && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
            {confirmarExcluir ? (
              <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
                <AlertTriangle className="h-4 w-4 shrink-0" /> <span className="flex-1">Excluir para sempre, com arquivos e comentários? Não dá para desfazer.</span>
                <Botao variante="perigo" tamanho="pequeno" onClick={() => void excluir()}>Sim, excluir</Botao>
                <Botao variante="secundario" tamanho="pequeno" onClick={() => setConfirmarExcluir(false)}>Cancelar</Botao>
              </div>
            ) : (
              <>
                {item.etapa !== 'arquivado' && <Botao variante="fantasma" tamanho="pequeno" icone={<Archive className="h-4 w-4" />} onClick={() => void arquivar()}>Arquivar</Botao>}
                <Botao variante="fantasma" tamanho="pequeno" icone={<Trash2 className="h-4 w-4" />} className="!text-rose-300 hover:!bg-rose-500/10" onClick={() => setConfirmarExcluir(true)}>Excluir</Botao>
              </>
            )}
          </div>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </ObsidianModal>
  );
}

/** Conversa do post: comentários do cliente (pela página de aprovação) e respostas da equipe. */
export function ComentariosDoPost({ item, compacto }: { item: ItemConteudo; compacto?: boolean }) {
  const { nomeUsuario, notificar, arquivosDoItem } = useConteudo();
  const [lista, setLista] = useState<ComentarioConteudo[] | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const slides = arquivosDoItem(item.id);

  useEffect(() => {
    let ativo = true;
    void listarComentarios([item.id]).then((l) => { if (ativo) setLista(l); });
    return () => { ativo = false; };
  }, [item.id, item.aprovacao_respondida_em]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    try {
      const novo = await comentarComoEquipe(item.id, texto, nomeUsuario || 'Equipe');
      setLista((a) => [...(a || []), novo]);
      setTexto('');
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível comentar.', true); }
    setEnviando(false);
  }

  return (
    <section>
      {!compacto && <TituloSecao icone={<MessageCircle className="h-3.5 w-3.5" />}>Comentários</TituloSecao>}
      {lista === null ? (
        <p className="text-xs text-zinc-500">Carregando comentários...</p>
      ) : lista.length === 0 ? (
        <p className="text-xs text-zinc-500">Nenhum comentário ainda. O que o cliente escrever na página de aprovação aparece aqui.</p>
      ) : (
        <ul className="space-y-2">
          {lista.map((c) => {
            const slide = c.arquivo_id ? slides.findIndex((a) => a.id === c.arquivo_id) : -1;
            const cliente = c.autor === 'cliente';
            return (
              <li key={c.id} className={`rounded-xl border px-3 py-2 text-sm ${cliente ? 'border-[var(--obs-gold-border)] bg-[var(--obs-gold-bg)] text-zinc-100' : 'ml-6 border-white/[0.08] bg-white/[0.03] text-zinc-200'}`}>
                <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-400">
                  <span className={`font-bold ${cliente ? 'text-gold-text' : 'text-zinc-100'}`}>{c.nome_autor || (cliente ? 'Cliente' : 'Equipe')}</span>
                  <span>{cliente ? 'Cliente' : 'Equipe'}</span>
                  {slide >= 0 && <span className="rounded-full bg-white/[0.08] px-1.5 font-semibold text-zinc-200">Slide {slide + 1}</span>}
                  <span>{new Date(c.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words">{c.texto}</p>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={(e) => void enviar(e)} className="mt-2 flex gap-2">
        <label className="sr-only" htmlFor={`resposta-${item.id}`}>Responder</label>
        <input id={`resposta-${item.id}`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} placeholder="Responder ao cliente ou deixar recado..." className="min-h-11 w-full min-w-0 rounded-[var(--obs-radius-sm)] border border-white/[0.12] bg-field px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm" />
        <Botao type="submit" disabled={!texto.trim()} carregando={enviando} icone={<Send className="h-4 w-4" />} aria-label="Enviar comentário"><span className="hidden sm:inline">Enviar</span></Botao>
      </form>
    </section>
  );
}
