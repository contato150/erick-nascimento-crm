'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Camera, Check, ChevronDown, Clapperboard, Clock, MapPin, Plus, Trash2, Users, X } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { AreaTexto, Campo, ESTILO_CAMPO, LegendaObrigatorio, Selecao } from '@/components/ui/Campo';
import { Botao } from '@/components/ui/Botao';
import { Selo } from '@/components/ui/Selo';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { useConteudo } from '@/components/conteudo/contexto';
import { BarraProgresso, PontoPerfil, SeloEtapa, TituloSecao } from '@/components/conteudo/comum';
import { iniciais } from '@/lib/producao';
import {
  checklistPadrao, dataCurta, diaDaSemana, excluirCaptacao, horaCurta, novoIdLocal, salvarCaptacao,
  type CaptacaoConteudo, type ItemChecklistCaptacao, type ParticipanteCaptacao, type StatusCaptacao,
} from '@/lib/conteudo';

const STATUS: Record<StatusCaptacao, { rotulo: string; tom: 'info' | 'positivo' | 'perigo' }> = {
  agendada: { rotulo: 'Agendada', tom: 'info' },
  gravada: { rotulo: 'Gravada', tom: 'positivo' },
  cancelada: { rotulo: 'Cancelada', tom: 'perigo' },
};

/** Dias de gravação: o que levar, quem vai e quais posts saem dali. */
export default function CaptacaoConteudo({ abrirCaptacao = null, onFecharPedida }: {
  /** Captação que já abre na tela (pedida pela Agenda). */
  abrirCaptacao?: CaptacaoConteudo | null;
  onFecharPedida?: () => void;
} = {}) {
  const { captacoes, hoje, todosItens, salvarItem, trocarCaptacoesLocal, notificar } = useConteudo();
  const [form, setForm] = useState<{ captacao: CaptacaoConteudo | null } | null>(() => (abrirCaptacao ? { captacao: abrirCaptacao } : null));
  const [passadasAbertas, setPassadasAbertas] = useState(false);

  const proximas = useMemo(() => captacoes.filter((c) => c.status === 'agendada').sort((a, b) => `${a.data}${a.hora || ''}`.localeCompare(`${b.data}${b.hora || ''}`)), [captacoes]);
  const passadas = useMemo(() => captacoes.filter((c) => c.status !== 'agendada').sort((a, b) => b.data.localeCompare(a.data)), [captacoes]);

  async function marcarGravada(c: CaptacaoConteudo) {
    try {
      const { id: _id, created_at: _c, ...resto } = c;
      void _id; void _c;
      const salva = await salvarCaptacao({ ...resto, status: 'gravada' }, c.id);
      trocarCaptacoesLocal((a) => a.map((x) => (x.id === c.id ? salva : x)));
      const emProducao = todosItens.filter((i) => c.item_ids.includes(i.id) && (i.etapa === 'producao' || i.etapa === 'pauta'));
      await Promise.all(emProducao.map((i) => salvarItem(i, { etapa: 'pronto' })));
      notificar(emProducao.length ? `Captação gravada! ${emProducao.length} post${emProducao.length > 1 ? 's foram' : ' foi'} para Pronto.` : 'Captação marcada como gravada.');
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível salvar.', true); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-zinc-400">Organize os dias de gravação: equipamentos, quem vai e quais posts serão gravados.</p>
        <Botao icone={<Plus className="h-4 w-4" />} onClick={() => setForm({ captacao: null })}>Nova captação</Botao>
      </div>

      {proximas.length === 0 ? (
        <EstadoVazio icone={<Camera className="h-6 w-6" />} titulo="Nenhuma captação agendada" descricao="Junte vários posts numa gravação só e economize tempo. Crie a primeira captação." acao={<Botao variante="secundario" icone={<Plus className="h-4 w-4" />} onClick={() => setForm({ captacao: null })}>Agendar captação</Botao>} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {proximas.map((c) => <CartaoCaptacao key={c.id} c={c} hoje={hoje} onAbrir={() => setForm({ captacao: c })} onGravada={() => void marcarGravada(c)} />)}
        </ul>
      )}

      {passadas.length > 0 && (
        <section className="obs-card rounded-2xl border border-white/[0.08]">
          <button type="button" onClick={() => setPassadasAbertas((v) => !v)} aria-expanded={passadasAbertas} className="obs-focus flex min-h-12 w-full items-center justify-between px-4 text-sm font-semibold text-zinc-200">
            Gravadas e canceladas ({passadas.length})
            <ChevronDown className={`h-4 w-4 transition-transform ${passadasAbertas ? 'rotate-180' : ''}`} />
          </button>
          {passadasAbertas && <ul className="grid gap-3 p-3 pt-0 md:grid-cols-2">{passadas.map((c) => <CartaoCaptacao key={c.id} c={c} hoje={hoje} onAbrir={() => setForm({ captacao: c })} />)}</ul>}
        </section>
      )}

      {form && <FormCaptacao captacao={form.captacao} onFechar={() => { setForm(null); onFecharPedida?.(); }} />}
    </div>
  );
}

function CartaoCaptacao({ c, hoje, onAbrir, onGravada }: { c: CaptacaoConteudo; hoje: string; onAbrir: () => void; onGravada?: () => void }) {
  const { perfis } = useConteudo();
  const feitos = c.checklist.filter((i) => i.feito).length;
  const perfil = perfis.find((p) => p.id === c.perfil_id);
  const atrasada = c.status === 'agendada' && Boolean(hoje) && c.data < hoje;
  const ehHoje = c.data === hoje;
  return (
    <li className={`obs-card min-w-0 rounded-2xl border p-4 ${atrasada ? 'border-rose-500/40' : ehHoje ? 'border-emerald-500/50' : 'border-white/[0.08]'}`}>
      <button type="button" onClick={onAbrir} className="obs-focus block w-full rounded-lg text-left">
        <div className="flex items-start gap-3">
          <span className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border text-center ${ehHoje ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-100' : 'border-white/[0.1] bg-white/[0.03] text-zinc-200'}`}>
            <span className="text-[9px] font-bold uppercase">{diaDaSemana(c.data)}</span>
            <span className="text-sm font-extrabold leading-none">{dataCurta(c.data)}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-bold text-zinc-50">{c.titulo}</span>
              {c.status !== 'agendada' && <Selo tom={STATUS[c.status].tom}>{STATUS[c.status].rotulo}</Selo>}
              {ehHoje && c.status === 'agendada' && <Selo tom="positivo" pulsando>Hoje</Selo>}
              {atrasada && <Selo tom="perigo" icone={<AlertTriangle className="h-3 w-3" />}>Passou da data</Selo>}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              {c.hora && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{horaCurta(c.hora)}</span>}
              {c.local && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{c.local}</span></span>}
              {perfil && <span className="inline-flex items-center gap-1"><PontoPerfil perfil={perfil} className="h-2 w-2" />{perfil.nome}</span>}
              {c.item_ids.length > 0 && <span className="inline-flex items-center gap-1"><Clapperboard className="h-3 w-3" />{c.item_ids.length} post{c.item_ids.length > 1 ? 's' : ''}</span>}
            </span>
          </span>
        </div>
        {c.checklist.length > 0 && (
          <span className="mt-3 block space-y-1">
            <span className="flex justify-between text-[11px] text-zinc-400"><span>Equipamentos</span><span className="font-bold tabular-nums text-zinc-200">{feitos}/{c.checklist.length}</span></span>
            <BarraProgresso valor={feitos} total={c.checklist.length} cor={feitos === c.checklist.length ? '#10B981' : '#F59E0B'} rotulo="Checklist de equipamentos" />
          </span>
        )}
        {c.participantes.length > 0 && (
          <span className="mt-3 flex items-center gap-1">
            <Users className="mr-1 h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
            {c.participantes.slice(0, 6).map((p) => <span key={p.id} title={p.nome} className="flex h-7 w-7 items-center justify-center rounded-full border border-obsidian bg-white/[0.1] text-[10px] font-bold text-zinc-100">{iniciais(p.nome)}</span>)}
            {c.participantes.length > 6 && <span className="text-[11px] text-zinc-400">+{c.participantes.length - 6}</span>}
          </span>
        )}
      </button>
      {onGravada && (
        <div className="mt-3 flex gap-2">
          <Botao tamanho="pequeno" icone={<Check className="h-4 w-4" />} onClick={onGravada} larguraTotal>Marcar como gravada</Botao>
        </div>
      )}
    </li>
  );
}

function FormCaptacao({ captacao, onFechar }: { captacao: CaptacaoConteudo | null; onFechar: () => void }) {
  const { perfisAtivos, perfis, perfilAtual, todosItens, equipe, hoje, trocarCaptacoesLocal, notificar } = useConteudo();
  const [titulo, setTitulo] = useState(captacao?.titulo || '');
  const [data, setData] = useState(captacao?.data || hoje);
  const [hora, setHora] = useState(captacao?.hora?.slice(0, 5) || '');
  const [local, setLocal] = useState(captacao?.local || '');
  const [perfilId, setPerfilId] = useState(captacao ? captacao.perfil_id || '' : perfilAtual?.id || '');
  const [roteiro, setRoteiro] = useState(captacao?.roteiro || '');
  const [itemIds, setItemIds] = useState<string[]>(captacao?.item_ids || []);
  const [checklist, setChecklist] = useState<ItemChecklistCaptacao[]>(captacao?.checklist.length ? captacao.checklist : captacao ? [] : checklistPadrao());
  const [participantes, setParticipantes] = useState<ParticipanteCaptacao[]>(captacao?.participantes || []);
  const [status, setStatus] = useState<StatusCaptacao>(captacao?.status || 'agendada');
  const [novoItem, setNovoItem] = useState('');
  const [nomeExtra, setNomeExtra] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  const postsDisponiveis = todosItens.filter((i) => (!perfilId || i.perfil_id === perfilId) && (itemIds.includes(i.id) || !['postado', 'arquivado', 'agendado'].includes(i.etapa)));
  const falta = !titulo.trim() ? 'Falta o título' : !data ? 'Falta a data' : '';

  function alternarParticipante(p: ParticipanteCaptacao) {
    setParticipantes((a) => (a.some((x) => x.id === p.id) ? a.filter((x) => x.id !== p.id) : [...a, p]));
  }

  async function salvar() {
    if (falta || salvando) return;
    setSalvando(true);
    try {
      const salva = await salvarCaptacao({
        titulo: titulo.trim().slice(0, 160), data, hora: hora || null, local: local.trim().slice(0, 200), perfil_id: perfilId || null,
        roteiro, item_ids: itemIds, checklist, participantes, status,
      }, captacao?.id);
      trocarCaptacoesLocal((a) => (a.some((x) => x.id === salva.id) ? a.map((x) => (x.id === salva.id ? salva : x)) : [...a, salva]));
      notificar(captacao ? 'Captação salva.' : 'Captação agendada.');
      onFechar();
    } catch (erro) {
      notificar(erro instanceof Error ? erro.message : 'Não foi possível salvar.', true);
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!captacao) return;
    try {
      await excluirCaptacao(captacao.id);
      trocarCaptacoesLocal((a) => a.filter((x) => x.id !== captacao.id));
      notificar('Captação excluída.');
      onFechar();
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível excluir.', true); }
  }

  const feitos = checklist.filter((i) => i.feito).length;

  return (
    <ObsidianModal
      open
      onClose={onFechar}
      title={captacao ? 'Captação' : 'Nova captação'}
      description={captacao ? undefined : 'Um dia de gravação para vários posts.'}
      widthClassName="sm:max-w-2xl"
      footer={(
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
          <Botao variante="secundario" onClick={onFechar}>Cancelar</Botao>
          <Botao onClick={() => void salvar()} carregando={salvando} desabilitadoPorque={falta || undefined} className="sm:min-w-40">{captacao ? 'Salvar' : 'Agendar captação'}</Botao>
        </div>
      )}
    >
      <form onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-5">
        <LegendaObrigatorio />
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Título" obrigatorio value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Gravação de Reels no escritório" maxLength={160} className="col-span-2" autoFocus={!captacao} />
          <Campo rotulo="Data" obrigatorio type="date" value={data} onChange={(e) => setData(e.target.value)} />
          <Campo rotulo="Horário" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          <Campo rotulo="Local" value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Endereço ou nome do lugar" maxLength={200} className="col-span-2 sm:col-span-1" />
          <Selecao rotulo="Perfil" value={perfilId} onChange={(e) => setPerfilId(e.target.value)} className="col-span-2 sm:col-span-1">
            <option value="">Vários perfis / nenhum</option>
            {perfis.filter((p) => p.ativo || p.id === perfilId).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Selecao>
          {captacao && (
            <Selecao rotulo="Situação" value={status} onChange={(e) => setStatus(e.target.value as StatusCaptacao)} className="col-span-2 sm:col-span-1">
              {(Object.keys(STATUS) as StatusCaptacao[]).map((s) => <option key={s} value={s}>{STATUS[s].rotulo}</option>)}
            </Selecao>
          )}
        </div>
        <AreaTexto rotulo="Roteiro do dia" value={roteiro} onChange={(e) => setRoteiro(e.target.value)} rows={3} placeholder="Ordem das cenas, falas, troca de roupa, horários..." />

        <section>
          <TituloSecao icone={<Clapperboard className="h-3.5 w-3.5" />}>Posts que serão gravados</TituloSecao>
          {postsDisponiveis.length === 0 ? <p className="text-xs text-zinc-500">Nenhum post em aberto{perfilId ? ' neste perfil' : ''}. Crie pautas antes para ligar aqui.</p> : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
              {postsDisponiveis.map((i) => (
                <li key={i.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg bg-white/[0.03] px-3 text-sm text-zinc-200">
                    <input type="checkbox" checked={itemIds.includes(i.id)} onChange={() => setItemIds((a) => (a.includes(i.id) ? a.filter((x) => x !== i.id) : [...a, i.id]))} className="h-5 w-5 accent-emerald-500" />
                    <span className="min-w-0 flex-1 truncate">{i.titulo}</span>
                    <SeloEtapa etapa={i.etapa} pequeno />
                  </label>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 text-[11px] text-zinc-500">Ao marcar como gravada, os posts em produção vão sozinhos para &quot;Pronto&quot;.</p>
        </section>

        <section>
          <TituloSecao acao={<span className="text-xs font-bold tabular-nums text-zinc-300">{feitos}/{checklist.length}</span>}>Checklist de equipamentos</TituloSecao>
          <ul className="space-y-1.5">
            {checklist.map((item) => (
              <li key={item.id} className="flex min-h-11 items-center gap-2 rounded-lg bg-white/[0.03] pl-3 pr-1 text-sm text-zinc-200">
                <input type="checkbox" checked={item.feito} onChange={() => setChecklist((a) => a.map((x) => (x.id === item.id ? { ...x, feito: !x.feito } : x)))} aria-label={`Separado: ${item.texto}`} className="h-5 w-5 shrink-0 accent-emerald-500" />
                <input value={item.texto} onChange={(e) => setChecklist((a) => a.map((x) => (x.id === item.id ? { ...x, texto: e.target.value.slice(0, 120) } : x)))} aria-label="Nome do item" className={`min-h-10 min-w-0 flex-1 rounded bg-transparent px-1 text-base outline-none focus:bg-white/[0.04] sm:text-sm ${item.feito ? 'text-zinc-500 line-through' : ''}`} />
                <button type="button" onClick={() => setChecklist((a) => a.filter((x) => x.id !== item.id))} aria-label={`Tirar ${item.texto}`} className="obs-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-500/10 hover:text-rose-300"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <label className="sr-only" htmlFor="novo-equipamento">Novo item</label>
            <input id="novo-equipamento" value={novoItem} onChange={(e) => setNovoItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (novoItem.trim()) { setChecklist((a) => [...a, { id: novoIdLocal(), texto: novoItem.trim().slice(0, 120), feito: false }]); setNovoItem(''); } } }} placeholder="Adicionar item (ex.: Gimbal)" className={ESTILO_CAMPO} />
            <Botao variante="secundario" disabled={!novoItem.trim()} onClick={() => { setChecklist((a) => [...a, { id: novoIdLocal(), texto: novoItem.trim().slice(0, 120), feito: false }]); setNovoItem(''); }}>Incluir</Botao>
          </div>
        </section>

        <section>
          <TituloSecao icone={<Users className="h-3.5 w-3.5" />}>Quem vai</TituloSecao>
          <div className="flex flex-wrap gap-1.5">
            {equipe.map((m) => {
              const dentro = participantes.some((p) => p.id === m.id);
              return (
                <button key={m.id} type="button" onClick={() => alternarParticipante({ id: m.id, nome: m.nome })} aria-pressed={dentro} className={`obs-press obs-focus inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${dentro ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100' : 'border-white/[0.12] text-zinc-300'}`}>
                  {dentro && <Check className="h-3.5 w-3.5" />}{m.nome}
                </button>
              );
            })}
            {participantes.filter((p) => !equipe.some((m) => m.id === p.id)).map((p) => (
              <button key={p.id} type="button" onClick={() => alternarParticipante(p)} aria-label={`Tirar ${p.nome}`} className="obs-press obs-focus inline-flex min-h-10 items-center gap-1.5 rounded-full border border-emerald-400 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-100">{p.nome} <X className="h-3 w-3" /></button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <label className="sr-only" htmlFor="participante-extra">Outra pessoa</label>
            <input id="participante-extra" value={nomeExtra} onChange={(e) => setNomeExtra(e.target.value)} placeholder={equipe.length ? 'Outra pessoa (ex.: modelo, cliente)' : 'Nome de quem vai'} maxLength={80} className={ESTILO_CAMPO} />
            <Botao variante="secundario" disabled={!nomeExtra.trim()} onClick={() => { alternarParticipante({ id: `extra-${novoIdLocal()}`, nome: nomeExtra.trim() }); setNomeExtra(''); }}>Incluir</Botao>
          </div>
        </section>

        {captacao && (
          <div className="border-t border-white/[0.08] pt-4">
            {confirmar ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
                <AlertTriangle className="h-4 w-4" /> <span className="flex-1">Excluir esta captação? Os posts ligados continuam.</span>
                <Botao variante="perigo" tamanho="pequeno" onClick={() => void excluir()}>Excluir</Botao>
                <Botao variante="secundario" tamanho="pequeno" onClick={() => setConfirmar(false)}>Cancelar</Botao>
              </div>
            ) : (
              <Botao variante="fantasma" tamanho="pequeno" icone={<Trash2 className="h-4 w-4" />} className="!text-rose-300" onClick={() => setConfirmar(true)}>Excluir captação</Botao>
            )}
          </div>
        )}
        {perfisAtivos.length === 0 && <p className="text-xs text-zinc-500">Dica: crie um perfil para ligar captação e posts.</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </ObsidianModal>
  );
}
