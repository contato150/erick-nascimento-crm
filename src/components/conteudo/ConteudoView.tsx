'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign, Bell, Cake, CalendarDays, Camera, CheckCheck, ChevronRight, Database, Kanban, LayoutDashboard, LayoutGrid, Lightbulb, Plus, RefreshCw,
} from 'lucide-react';
import type { ClienteAcervo } from '@/components/ClientesView';
import type { ContratoCRM } from '@/components/crm-types';
import { Abas, type Aba } from '@/components/ui/Abas';
import { Botao } from '@/components/ui/Botao';
import { EsqueletoCartao } from '@/components/ui/Esqueleto';
import { useAviso } from '@/components/ui/Toast';
import { listarEquipe, type EquipeMembroCRM } from '@/lib/crm-service';
import { dataLocalHoje } from '@/lib/crm-format';
import {
  CHAVE_ABRIR_CAPTACAO, ModuloConteudoInativo, atualizarItem, avisarConteudoAtualizado, carregarConteudo, criarItem, dataCurta,
  extrasAoMudarEtapa, infoEtapa, urlsAssinadas,
  type ArquivoConteudo, type CaptacaoConteudo, type DadosConteudo, type EtapaConteudo, type ItemConteudo, type ItemInput, type PerfilConteudo,
} from '@/lib/conteudo';
import { ConteudoCtx, type ContextoConteudo, type RascunhoItem, type SubAbaConteudo } from '@/components/conteudo/contexto';
import { PontoPerfil } from '@/components/conteudo/comum';
import EditorConteudo from '@/components/conteudo/EditorConteudo';
import PerfisConteudo, { BoasVindasPerfis, FormPerfil } from '@/components/conteudo/PerfisConteudo';
import VisaoGeralConteudo from '@/components/conteudo/VisaoGeralConteudo';
import CronogramaConteudo from '@/components/conteudo/CronogramaConteudo';
import PautasConteudo from '@/components/conteudo/PautasConteudo';
import ProducaoConteudo from '@/components/conteudo/ProducaoConteudo';
import AprovacaoConteudo from '@/components/conteudo/AprovacaoConteudo';
import FeedConteudo from '@/components/conteudo/FeedConteudo';
import CaptacaoView from '@/components/conteudo/CaptacaoConteudo';
import AniversariantesConteudo from '@/components/conteudo/AniversariantesConteudo';

interface Props {
  clientes: ClienteAcervo[];
  contratos: ContratoCRM[];
  nomeUsuario: string;
  onNotificar: (mensagem: string, erro?: boolean) => void;
}

const CHAVE_PERFIL = 'crm:conteudo-perfil';
const CHAVE_ABA = 'crm:conteudo-aba';

const SUB_ABAS: Array<Aba<SubAbaConteudo> & { precisaPerfil: boolean }> = [
  { id: 'visao', rotulo: 'Visão geral', icone: <LayoutDashboard className="h-4 w-4" />, precisaPerfil: true },
  { id: 'cronograma', rotulo: 'Cronograma', icone: <CalendarDays className="h-4 w-4" />, precisaPerfil: true },
  { id: 'pautas', rotulo: 'Pautas', icone: <Lightbulb className="h-4 w-4" />, precisaPerfil: true },
  { id: 'producao', rotulo: 'Produção', icone: <Kanban className="h-4 w-4" />, precisaPerfil: true },
  { id: 'aprovacao', rotulo: 'Aprovação', icone: <CheckCheck className="h-4 w-4" />, precisaPerfil: true },
  { id: 'feed', rotulo: 'Prévia do feed', icone: <LayoutGrid className="h-4 w-4" />, precisaPerfil: true },
  { id: 'captacao', rotulo: 'Captação', icone: <Camera className="h-4 w-4" />, precisaPerfil: true },
  { id: 'aniversariantes', rotulo: 'Aniversariantes', icone: <Cake className="h-4 w-4" />, precisaPerfil: false },
  { id: 'perfis', rotulo: 'Perfis', icone: <AtSign className="h-4 w-4" />, precisaPerfil: false },
];

function lerLocal(chave: string) {
  try { return window.localStorage.getItem(chave) || ''; } catch { return ''; }
}
function gravarLocal(chave: string, valor: string) {
  try { window.localStorage.setItem(chave, valor); } catch { /* sem armazenamento */ }
}

export default function ConteudoView({ clientes, contratos, nomeUsuario, onNotificar }: Props) {
  const avisar = useAviso();
  const [dados, setDados] = useState<DadosConteudo | null>(null);
  const [inativo, setInativo] = useState(false);
  const [erro, setErro] = useState('');
  const [hoje, setHoje] = useState('');
  const [equipe, setEquipe] = useState<EquipeMembroCRM[]>([]);
  const [perfilSelecionado, setPerfilSelecionado] = useState('todos');
  const [sub, setSub] = useState<SubAbaConteudo>('visao');
  const [editor, setEditor] = useState<{ item: ItemConteudo | null; rascunho?: RascunhoItem; chave: number } | null>(null);
  const [perfilForm, setPerfilForm] = useState<{ perfil: PerfilConteudo | null } | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  /** Captação pedida pela Agenda ("Abrir no Conteúdo"). */
  const [captacaoPedida, setCaptacaoPedida] = useState<string | null>(null);
  const pedidos = useRef(new Set<string>());
  const fila = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      const novo = await carregarConteudo();
      setDados(novo);
      setInativo(false);
    } catch (e) {
      if (e instanceof ModuloConteudoInativo) setInativo(true);
      else setErro(e instanceof Error ? e.message : 'Não foi possível carregar.');
    }
  }, []);

  // A data de hoje e o que ficou salvo no aparelho só são lidos no navegador.
  useEffect(() => {
    const t = setTimeout(() => {
      setHoje(dataLocalHoje());
      const aba = lerLocal(CHAVE_ABA);
      if (SUB_ABAS.some((a) => a.id === aba)) setSub(aba as SubAbaConteudo);
      let pedida = '';
      try {
        pedida = window.sessionStorage.getItem(CHAVE_ABRIR_CAPTACAO) || '';
        window.sessionStorage.removeItem(CHAVE_ABRIR_CAPTACAO);
      } catch { /* sem armazenamento */ }
      if (pedida) {
        setSub('captacao');
        gravarLocal(CHAVE_ABA, 'captacao');
        setCaptacaoPedida(pedida);
      }
      const perfil = lerLocal(CHAVE_PERFIL);
      if (perfil) setPerfilSelecionado(perfil);
      void carregar();
    }, 0);
    void listarEquipe().then((l) => setEquipe(l.filter((m) => m.ativo))).catch(() => undefined);
    return () => clearTimeout(t);
  }, [carregar]);

  const perfis = useMemo(() => dados?.perfis || [], [dados]);
  const perfisAtivos = useMemo(() => perfis.filter((p) => p.ativo), [perfis]);
  const perfilAtual = perfis.find((p) => p.id === perfilSelecionado) || null;
  const todosItens = useMemo(() => dados?.itens || [], [dados]);
  const itens = useMemo(() => (perfilAtual ? todosItens.filter((i) => i.perfil_id === perfilAtual.id) : todosItens), [todosItens, perfilAtual]);
  const arquivos = useMemo(() => dados?.arquivos || [], [dados]);
  const captacoes = useMemo(() => {
    const lista = dados?.captacoes || [];
    return perfilAtual ? lista.filter((c) => !c.perfil_id || c.perfil_id === perfilAtual.id) : lista;
  }, [dados, perfilAtual]);
  const arquivosPorItem = useMemo(() => {
    const mapa = new Map<string, ArquivoConteudo[]>();
    for (const a of arquivos) mapa.set(a.item_id, [...(mapa.get(a.item_id) || []), a]);
    for (const lista of mapa.values()) lista.sort((x, y) => x.ordem - y.ordem);
    return mapa;
  }, [arquivos]);
  const respostasNovas = useMemo(() => todosItens.filter((i) => !i.resposta_vista).length, [todosItens]);

  const escolherPerfil = useCallback((id: string) => { setPerfilSelecionado(id); gravarLocal(CHAVE_PERFIL, id); }, []);
  const irPara = useCallback((aba: SubAbaConteudo) => {
    setSub(aba);
    setCaptacaoPedida(null);
    gravarLocal(CHAVE_ABA, aba);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const trocarItemLocal = useCallback((item: ItemConteudo) => {
    setDados((atual) => atual && ({ ...atual, itens: atual.itens.some((i) => i.id === item.id) ? atual.itens.map((i) => (i.id === item.id ? item : i)) : [...atual.itens, item] }));
  }, []);
  const trocarArquivosLocal = useCallback((itemId: string, lista: ArquivoConteudo[]) => {
    setDados((atual) => atual && ({ ...atual, arquivos: [...atual.arquivos.filter((a) => a.item_id !== itemId), ...lista] }));
  }, []);
  const trocarCaptacoesLocal = useCallback((atualizar: (a: CaptacaoConteudo[]) => CaptacaoConteudo[]) => {
    setDados((atual) => atual && ({ ...atual, captacoes: atualizar(atual.captacoes) }));
  }, []);

  const tratarErro = useCallback((e: unknown, padrao: string) => {
    if (e instanceof ModuloConteudoInativo) setInativo(true);
    onNotificar(e instanceof Error ? e.message : padrao, true);
  }, [onNotificar]);

  const criarRapido = useCallback(async (entrada: ItemInput) => {
    try {
      const novo = await criarItem(entrada);
      trocarItemLocal(novo);
      onNotificar('Conteúdo criado.');
      return novo;
    } catch (e) { tratarErro(e, 'Não foi possível criar.'); return null; }
  }, [onNotificar, trocarItemLocal, tratarErro]);

  const salvarItem = useCallback(async (item: ItemConteudo, mudancas: Partial<ItemConteudo>, aviso?: string) => {
    try {
      const salvo = await atualizarItem(item.id, mudancas);
      trocarItemLocal(salvo);
      if (aviso) onNotificar(aviso);
      return salvo;
    } catch (e) { tratarErro(e, 'Não foi possível salvar.'); return null; }
  }, [onNotificar, trocarItemLocal, tratarErro]);

  const moverEtapa = useCallback(async (item: ItemConteudo, para: EtapaConteudo) => {
    if (item.etapa === para) return;
    const antes = { etapa: item.etapa, aprovacao_status: item.aprovacao_status, aprovacao_nome: item.aprovacao_nome, aprovacao_respondida_em: item.aprovacao_respondida_em };
    const mudancas = extrasAoMudarEtapa(item, para);
    trocarItemLocal({ ...item, ...mudancas });
    try {
      const salvo = await atualizarItem(item.id, mudancas);
      trocarItemLocal(salvo);
      avisar({
        tipo: 'sucesso',
        texto: `"${item.titulo}" foi para ${infoEtapa(para).rotulo}.`,
        acao: { rotulo: 'Desfazer', onClick: () => { void atualizarItem(item.id, antes).then(trocarItemLocal).catch(() => onNotificar('Não foi possível desfazer.', true)); } },
      });
    } catch (e) { trocarItemLocal(item); tratarErro(e, 'Não foi possível mover.'); }
  }, [avisar, onNotificar, trocarItemLocal, tratarErro]);

  const mudarData = useCallback(async (item: ItemConteudo, data: string) => {
    if (item.data_publicacao?.slice(0, 10) === data) return;
    const anterior = item.data_publicacao;
    trocarItemLocal({ ...item, data_publicacao: data });
    try {
      const salvo = await atualizarItem(item.id, { data_publicacao: data });
      trocarItemLocal(salvo);
      avisar({
        tipo: 'sucesso',
        texto: `"${item.titulo}" agora sai em ${dataCurta(data)}.`,
        acao: { rotulo: 'Desfazer', onClick: () => { void atualizarItem(item.id, { data_publicacao: anterior }).then(trocarItemLocal).catch(() => onNotificar('Não foi possível desfazer.', true)); } },
      });
    } catch (e) { trocarItemLocal(item); tratarErro(e, 'Não foi possível mudar a data.'); }
  }, [avisar, onNotificar, trocarItemLocal, tratarErro]);

  // URLs assinadas: junta os pedidos de vários cartões numa chamada só.
  const pedirUrls = useCallback((caminhos: string[]) => {
    let novos = false;
    for (const c of caminhos) if (c && !pedidos.current.has(c)) { pedidos.current.add(c); fila.current.add(c); novos = true; }
    if (!novos || timer.current) return;
    timer.current = setTimeout(() => {
      const lote = Array.from(fila.current);
      fila.current.clear();
      timer.current = null;
      void urlsAssinadas(lote).then((r) => setUrls((atual) => ({ ...atual, ...r }))).catch(() => { lote.forEach((c) => pedidos.current.delete(c)); });
    }, 30);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const contexto = useMemo<ContextoConteudo>(() => ({
    hoje, perfis, perfisAtivos, perfilSelecionado: perfilAtual ? perfilAtual.id : 'todos', perfilAtual, escolherPerfil,
    itens, todosItens, arquivos, captacoes, equipe, clientes, contratos, nomeUsuario,
    perfilDoItem: (item) => perfis.find((p) => p.id === item.perfil_id),
    nomeResponsavel: (id) => equipe.find((m) => m.id === id)?.nome || '',
    arquivosDoItem: (id) => arquivosPorItem.get(id) || [],
    abrirEditor: (item, rascunho) => setEditor({ item, rascunho, chave: Date.now() }),
    abrirPerfil: (perfil) => setPerfilForm({ perfil }),
    irPara, criarRapido, salvarItem, moverEtapa, mudarData, trocarItemLocal, trocarArquivosLocal, trocarCaptacoesLocal,
    recarregar: () => { void carregar(); avisarConteudoAtualizado(); },
    notificar: onNotificar, urls, pedirUrls,
  }), [hoje, perfis, perfisAtivos, perfilAtual, escolherPerfil, itens, todosItens, arquivos, captacoes, equipe, clientes, contratos, nomeUsuario, arquivosPorItem, irPara, criarRapido, salvarItem, moverEtapa, mudarData, trocarItemLocal, trocarArquivosLocal, trocarCaptacoesLocal, carregar, onNotificar, urls, pedirUrls]);

  const itemEditor = editor?.item ? todosItens.find((i) => i.id === editor.item?.id) || editor.item : null;
  const abas = SUB_ABAS.map((a) => ({ ...a, contador: a.id === 'aprovacao' ? itens.filter((i) => i.etapa === 'aprovacao').length || undefined : undefined }));
  const semPerfis = Boolean(dados) && perfis.length === 0;
  const subAtual = SUB_ABAS.find((a) => a.id === sub) || SUB_ABAS[0];

  return (
    <ConteudoCtx.Provider value={contexto}>
      <div className="space-y-4">
        <header className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-300">Marketing</p>
              <h1 className="mt-1 text-2xl font-bold text-zinc-50">Conteúdo</h1>
              <p className="mt-1 max-w-xl text-sm text-zinc-400">Planeje, produza e aprove os posts das redes sociais, seus e dos seus clientes.</p>
            </div>
            {dados && perfis.length > 0 && (
              <Botao icone={<Plus className="h-4 w-4" />} onClick={() => contexto.abrirEditor(null)} className="max-sm:w-full">Novo conteúdo</Botao>
            )}
          </div>
          {dados && perfis.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500" id="rotulo-perfil">Perfil</p>
              <div role="radiogroup" aria-labelledby="rotulo-perfil" className="scrollbar-subtle -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                <EscolhaPerfil ativo={!perfilAtual} onClick={() => escolherPerfil('todos')}>Todos</EscolhaPerfil>
                {perfisAtivos.map((p) => (
                  <EscolhaPerfil key={p.id} ativo={perfilAtual?.id === p.id} cor={p.cor} onClick={() => escolherPerfil(p.id)}>
                    <PontoPerfil perfil={p} className={perfilAtual?.id === p.id ? 'ring-2 ring-zinc-950/40' : ''} />{p.nome}
                  </EscolhaPerfil>
                ))}
                {perfilAtual && !perfilAtual.ativo && <EscolhaPerfil ativo cor={perfilAtual.cor} onClick={() => undefined}>{perfilAtual.nome} (pausado)</EscolhaPerfil>}
                <button type="button" onClick={() => setPerfilForm({ perfil: null })} className="obs-press obs-focus inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full border border-dashed border-white/[0.2] px-3 text-xs font-semibold text-zinc-400 hover:text-white">
                  <Plus className="h-3.5 w-3.5" /> Perfil
                </button>
              </div>
            </div>
          )}
        </header>

        {inativo ? (
          <ModuloInativo onTentar={() => void carregar()} />
        ) : erro ? (
          <div role="alert" className="obs-card flex flex-col items-start gap-3 rounded-2xl border border-rose-500/30 p-5 text-sm text-rose-100">
            <p>{erro}</p>
            <Botao variante="secundario" tamanho="pequeno" icone={<RefreshCw className="h-4 w-4" />} onClick={() => void carregar()}>Tentar de novo</Botao>
          </div>
        ) : !dados ? (
          <div className="grid gap-4 sm:grid-cols-2"><EsqueletoCartao /><EsqueletoCartao /></div>
        ) : (
          <>
            <Abas abas={abas} ativa={sub} onTrocar={irPara} rotuloGrupo="Seções do Conteúdo" />
            {respostasNovas > 0 && sub !== 'aprovacao' && (
              <button type="button" onClick={() => irPara('aprovacao')} className="obs-press obs-focus flex w-full items-center gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3 text-left text-sm text-amber-50 hover:bg-amber-400/15">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-200"><Bell className="h-4 w-4" /></span>
                <span className="flex-1"><strong>{respostasNovas === 1 ? '1 resposta nova' : `${respostasNovas} respostas novas`}</strong> de cliente na aprovação.</span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-200">Ver <ChevronRight className="h-4 w-4" /></span>
              </button>
            )}
            {semPerfis && subAtual.precisaPerfil ? <BoasVindasPerfis /> : (
              <div key={sub} className="obs-entrar">
                {sub === 'visao' && <VisaoGeralConteudo />}
                {sub === 'cronograma' && <CronogramaConteudo />}
                {sub === 'pautas' && <PautasConteudo />}
                {sub === 'producao' && <ProducaoConteudo />}
                {sub === 'aprovacao' && <AprovacaoConteudo />}
                {sub === 'feed' && <FeedConteudo />}
                {sub === 'captacao' && (
                  <CaptacaoView
                    abrirCaptacao={captacaoPedida ? dados.captacoes.find((c) => c.id === captacaoPedida) || null : null}
                    onFecharPedida={() => setCaptacaoPedida(null)}
                  />
                )}
                {sub === 'aniversariantes' && <AniversariantesConteudo />}
                {sub === 'perfis' && <PerfisConteudo />}
              </div>
            )}
          </>
        )}
      </div>

      {editor && <EditorConteudo key={editor.chave} item={itemEditor} rascunho={editor.rascunho} onFechar={() => setEditor(null)} />}
      {perfilForm && (
        <FormPerfil
          perfil={perfilForm.perfil}
          onFechar={() => setPerfilForm(null)}
          onSalvo={(p) => {
            setDados((atual) => atual && ({ ...atual, perfis: atual.perfis.some((x) => x.id === p.id) ? atual.perfis.map((x) => (x.id === p.id ? p : x)) : [...atual.perfis, p] }));
            if (!perfilForm.perfil) escolherPerfil(p.id);
            setPerfilForm(null);
          }}
          onExcluido={(id) => {
            setPerfilForm(null);
            if (perfilSelecionado === id) escolherPerfil('todos');
            void carregar();
          }}
        />
      )}
    </ConteudoCtx.Provider>
  );
}

function EscolhaPerfil({ ativo, cor, onClick, children }: { ativo: boolean; cor?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onClick}
      className={`obs-press obs-focus inline-flex min-h-10 max-w-[14rem] shrink-0 items-center gap-1.5 truncate whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-colors ${ativo ? 'text-zinc-950' : 'border-white/[0.12] bg-white/[0.02] text-zinc-300 hover:text-white'}`}
      style={ativo ? { background: cor || '#10B981', borderColor: cor || '#10B981' } : undefined}
    >
      {children}
    </button>
  );
}

function ModuloInativo({ onTentar }: { onTentar: () => void }) {
  return (
    <section className="obs-card rounded-2xl border border-amber-400/30 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-200"><Database className="h-5 w-5" /></span>
        <div className="min-w-0 space-y-2">
          <h2 className="text-lg font-bold text-zinc-50">Falta um passo para ligar o Conteúdo</h2>
          <p className="text-sm text-zinc-400">O módulo é novo e precisa criar as tabelas dele no banco de dados. Leva menos de um minuto:</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
            <li>Abra o Supabase do seu projeto e entre em <strong>SQL Editor</strong>.</li>
            <li>Cole todo o conteúdo do arquivo <code className="rounded bg-white/[0.08] px-1 text-xs">colar-no-supabase-conteudo.sql</code> e clique em <strong>Run</strong>.</li>
            <li>Volte aqui e toque em &quot;Já rodei, verificar&quot;.</li>
          </ol>
          <p className="text-xs text-zinc-500">O resto do CRM continua funcionando normalmente enquanto isso.</p>
          <Botao variante="secundario" tamanho="pequeno" icone={<RefreshCw className="h-4 w-4" />} onClick={onTentar}>Já rodei, verificar</Botao>
        </div>
      </div>
    </section>
  );
}
