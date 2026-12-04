'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Lightbulb, PartyPopper, Plus, Rocket, Search } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { LegendaObrigatorio, ESTILO_CAMPO } from '@/components/ui/Campo';
import { useConteudo } from '@/components/conteudo/contexto';
import { IconeFormato, Pilula, PontoPerfil, SeloFormato } from '@/components/conteudo/comum';
import { FORMATOS, corDoTema, dataCurta, type FormatoConteudo } from '@/lib/conteudo';

/** Banco de ideias: tudo que está na etapa "Pauta", agrupado por tema. */
export default function PautasConteudo() {
  const { itens, todosItens, perfilAtual, perfisAtivos, perfilDoItem, criarRapido, moverEtapa, abrirEditor } = useConteudo();
  const [titulo, setTitulo] = useState('');
  const [tema, setTema] = useState('');
  const [formato, setFormato] = useState<FormatoConteudo>('reels');
  const [perfilId, setPerfilId] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState<FormatoConteudo | 'todos'>('todos');
  const [busca, setBusca] = useState('');

  const temas = useMemo(() => Array.from(new Set(todosItens.map((i) => i.tema.trim()).filter(Boolean))).sort(), [todosItens]);
  const pautas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return itens.filter((i) => i.etapa === 'pauta' && (filtro === 'todos' || i.formato === filtro)
      && (!termo || [i.titulo, i.tema, i.roteiro, i.data_comemorativa].some((v) => v.toLowerCase().includes(termo))));
  }, [itens, filtro, busca]);
  const grupos = useMemo(() => {
    const mapa = new Map<string, typeof pautas>();
    for (const p of pautas) {
      const chave = p.tema.trim() || 'Sem tema';
      mapa.set(chave, [...(mapa.get(chave) || []), p]);
    }
    return Array.from(mapa.entries()).sort(([a], [b]) => (a === 'Sem tema' ? 1 : b === 'Sem tema' ? -1 : a.localeCompare(b)));
  }, [pautas]);

  const perfilDestino = perfilAtual?.id || perfilId || (perfisAtivos.length === 1 ? perfisAtivos[0].id : '');
  const falta = !titulo.trim() ? 'Escreva a ideia' : !perfilDestino ? 'Escolha o perfil' : '';
  const totalPautas = itens.filter((i) => i.etapa === 'pauta').length;

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (falta || salvando) return;
    setSalvando(true);
    const criado = await criarRapido({ titulo: titulo.trim().slice(0, 200), tema: tema.trim().slice(0, 80), formato, perfil_id: perfilDestino, etapa: 'pauta' });
    setSalvando(false);
    if (criado) setTitulo('');
  }

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void adicionar(e)} className="obs-card rounded-2xl border border-white/[0.08] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-bold text-zinc-100"><Lightbulb className="h-4 w-4 text-gold-text" /> Anotar ideia rápida</p>
          <LegendaObrigatorio />
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_11rem_9rem] lg:grid-cols-[1fr_12rem_9rem_auto]">
          <label className="block">
            <span className="sr-only">Ideia (obrigatório)</span>
            <span className="relative block">
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} placeholder="Ex.: 3 erros ao escolher o fotógrafo" className={ESTILO_CAMPO} aria-required="true" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-rose-400" aria-hidden="true">*</span>
            </span>
          </label>
          <label className="block">
            <span className="sr-only">Tema</span>
            <input value={tema} onChange={(e) => setTema(e.target.value)} list="pautas-temas" maxLength={80} placeholder="Tema (ex.: Dicas)" className={ESTILO_CAMPO} />
            <datalist id="pautas-temas">{temas.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label className="block">
            <span className="sr-only">Formato</span>
            <select value={formato} onChange={(e) => setFormato(e.target.value as FormatoConteudo)} className={ESTILO_CAMPO}>
              {FORMATOS.map((f) => <option key={f.chave} value={f.chave}>{f.rotulo}</option>)}
            </select>
          </label>
          {!perfilAtual && perfisAtivos.length > 1 && (
            <label className="block sm:col-span-3 lg:col-span-1 lg:col-start-1 lg:row-start-2">
              <span className="sr-only">Perfil (obrigatório)</span>
              <select value={perfilId} onChange={(e) => setPerfilId(e.target.value)} className={ESTILO_CAMPO} aria-required="true">
                <option value="">Para qual perfil? *</option>
                {perfisAtivos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          )}
          <Botao type="submit" icone={<Plus className="h-4 w-4" />} carregando={salvando} disabled={Boolean(falta)} title={falta || undefined} className="sm:col-span-3 lg:col-span-1">{falta || 'Adicionar'}</Botao>
        </div>
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="scrollbar-subtle -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Pilula ativa={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos os formatos</Pilula>
          {FORMATOS.map((f) => (
            <Pilula key={f.chave} ativa={filtro === f.chave} onClick={() => setFiltro(filtro === f.chave ? 'todos' : f.chave)}>
              <IconeFormato formato={f.chave} /> {f.rotulo}
            </Pilula>
          ))}
        </div>
        <label className="relative sm:ml-auto sm:w-60">
          <span className="sr-only">Buscar ideia</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar ideia..." className={`${ESTILO_CAMPO} pl-9`} />
        </label>
      </div>

      {totalPautas === 0 ? (
        <EstadoVazio icone={<Lightbulb className="h-6 w-6" />} titulo="Nenhuma ideia guardada ainda" descricao="Anote aqui toda ideia de post que aparecer. Depois é só tocar em Produzir quando for a hora de fazer." />
      ) : grupos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.12] p-6 text-center text-sm text-zinc-500">Nenhuma ideia com esse filtro.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {grupos.map(([nomeTema, lista]) => {
            const cor = nomeTema === 'Sem tema' ? '#71717A' : corDoTema(nomeTema, temas);
            return (
              <section key={nomeTema} className="min-w-0 rounded-2xl border bg-white/[0.02] p-3" style={{ borderColor: `${cor}40` }}>
                <h3 className="mb-2 flex items-center gap-2 px-1 text-sm font-bold" style={{ color: cor }}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: cor }} aria-hidden="true" />
                  {nomeTema}
                  <span className="rounded-full bg-white/[0.08] px-2 text-[11px] font-semibold text-zinc-300">{lista.length}</span>
                </h3>
                <ul className="space-y-2">
                  {lista.map((p) => {
                    const perfil = perfilDoItem(p);
                    return (
                      <li key={p.id} className="obs-card flex items-start gap-3 rounded-xl border border-white/[0.06] p-3" style={{ borderLeft: `3px solid ${cor}` }}>
                        <button type="button" onClick={() => abrirEditor(p)} className="obs-focus min-w-0 flex-1 rounded text-left">
                          <p className="text-sm font-semibold leading-snug text-zinc-50">{p.titulo}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <SeloFormato formato={p.formato} />
                            {!perfilAtual && perfil && <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400"><PontoPerfil perfil={perfil} className="h-2 w-2" />{perfil.nome}</span>}
                            {p.data_comemorativa && <span className="inline-flex items-center gap-1 rounded-full border border-[var(--obs-gold-border)] bg-[var(--obs-gold-bg)] px-2 py-0.5 text-[10px] font-semibold text-gold-text"><PartyPopper className="h-3 w-3" />{p.data_comemorativa}{p.data_publicacao ? ` · ${dataCurta(p.data_publicacao)}` : ''}</span>}
                          </div>
                        </button>
                        <Botao tamanho="pequeno" variante="secundario" icone={<Rocket className="h-3.5 w-3.5" />} onClick={() => void moverEtapa(p, 'producao')} aria-label={`Produzir: ${p.titulo}`}>Produzir</Botao>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
