'use client';

import { useState } from 'react';
import { AlertTriangle, AtSign, Check, Pencil, Plus, Target, Users } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { AreaTexto, Campo, LegendaObrigatorio, Selecao } from '@/components/ui/Campo';
import { Botao } from '@/components/ui/Botao';
import { Selo } from '@/components/ui/Selo';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { useConteudo } from '@/components/conteudo/contexto';
import { BarraProgresso } from '@/components/conteudo/comum';
import { CORES_PERFIL, REDES, contaParaMeta, excluirPerfil, salvarPerfil, type PerfilConteudo, type RedeConteudo } from '@/lib/conteudo';

export function rotuloRede(rede: RedeConteudo) {
  return REDES.find((r) => r.chave === rede)?.rotulo || rede;
}

export function arrobaFormatada(arroba: string) {
  const limpa = arroba.trim().replace(/^@+/, '');
  return limpa ? `@${limpa}` : '';
}

/** Lista de perfis com meta do mês e botões de editar. */
export default function PerfisConteudo() {
  const { perfis, todosItens, hoje, abrirPerfil, clientes, escolherPerfil, irPara } = useConteudo();
  const mes = hoje.slice(0, 7);
  if (!perfis.length) return <BoasVindasPerfis />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-zinc-400">Cada perfil é uma conta de rede social que você cuida: a sua ou a de um cliente. Todo conteúdo pertence a um perfil.</p>
        <Botao icone={<Plus className="h-4 w-4" />} onClick={() => abrirPerfil(null)}>Novo perfil</Botao>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {perfis.map((p) => {
          const doMes = todosItens.filter((i) => i.perfil_id === p.id && contaParaMeta(i) && i.data_publicacao?.startsWith(mes)).length;
          const cliente = clientes.find((c) => c.id === p.cliente_id);
          return (
            <li key={p.id} className={`obs-card min-w-0 rounded-2xl border border-white/[0.08] p-4 ${p.ativo ? '' : 'opacity-60'}`}>
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-extrabold text-zinc-950" style={{ background: p.cor }}>{p.nome.trim()[0]?.toUpperCase() || '?'}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-zinc-50">{p.nome}</p>
                  <p className="truncate text-xs text-zinc-400">{[arrobaFormatada(p.arroba), rotuloRede(p.rede)].filter(Boolean).join(' · ')}</p>
                  {cliente && <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-zinc-500"><Users className="h-3 w-3" /> {cliente.nome}</p>}
                </div>
                {!p.ativo && <Selo>Pausado</Selo>}
              </div>
              {p.meta_posts_mes > 0 && (
                <div className="mt-4 space-y-1.5">
                  <p className="flex items-center justify-between text-xs text-zinc-400"><span className="flex items-center gap-1"><Target className="h-3.5 w-3.5" /> Meta do mês</span><span className="font-bold tabular-nums text-zinc-100">{doMes}/{p.meta_posts_mes}</span></p>
                  <BarraProgresso valor={doMes} total={p.meta_posts_mes} cor={p.cor} rotulo={`Meta de posts de ${p.nome}`} />
                </div>
              )}
              {p.linha_editorial && <p className="mt-3 line-clamp-2 text-xs text-zinc-400">{p.linha_editorial}</p>}
              <div className="mt-4 flex gap-2">
                <Botao variante="secundario" tamanho="pequeno" icone={<Pencil className="h-3.5 w-3.5" />} onClick={() => abrirPerfil(p)}>Editar</Botao>
                <Botao variante="fantasma" tamanho="pequeno" onClick={() => { escolherPerfil(p.id); irPara('feed'); }}>Ver feed</Botao>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Primeiro acesso: explica o módulo e chama para criar o perfil. */
export function BoasVindasPerfis() {
  const { abrirPerfil } = useConteudo();
  return (
    <EstadoVazio
      icone={<AtSign className="h-6 w-6" />}
      titulo="Comece criando o primeiro perfil"
      descricao={<>Um perfil é a conta de rede social que você cuida, como o seu Instagram ou o de um cliente. Depois é só planejar as pautas, montar o cronograma e mandar os posts para o cliente aprovar.</>}
      acao={<Botao icone={<Plus className="h-4 w-4" />} onClick={() => abrirPerfil(null)}>Criar primeiro perfil</Botao>}
      className="py-14"
    />
  );
}

export function FormPerfil({ perfil, onFechar, onSalvo, onExcluido }: { perfil: PerfilConteudo | null; onFechar: () => void; onSalvo: (p: PerfilConteudo) => void; onExcluido: (id: string) => void }) {
  const { clientes, notificar, todosItens, arquivos } = useConteudo();
  const [nome, setNome] = useState(perfil?.nome || '');
  const [arroba, setArroba] = useState(perfil?.arroba || '');
  const [rede, setRede] = useState<RedeConteudo>(perfil?.rede || 'instagram');
  const [clienteId, setClienteId] = useState(perfil?.cliente_id || '');
  const [cor, setCor] = useState(perfil?.cor || CORES_PERFIL[0]);
  const [linha, setLinha] = useState(perfil?.linha_editorial || '');
  const [meta, setMeta] = useState(String(perfil?.meta_posts_mes ?? 12));
  const [ativo, setAtivo] = useState(perfil?.ativo ?? true);
  const [salvando, setSalvando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const metaNumero = Number(meta);
  const falta = !nome.trim() ? 'Falta o nome do perfil' : !Number.isInteger(metaNumero) || metaNumero < 0 || metaNumero > 999 ? 'A meta precisa ser um número de 0 a 999' : '';
  const quantos = perfil ? todosItens.filter((i) => i.perfil_id === perfil.id).length : 0;

  async function salvar() {
    if (falta) return;
    setSalvando(true);
    try {
      const salvo = await salvarPerfil({
        nome: nome.trim().slice(0, 80), arroba: arroba.trim().replace(/^@+/, '').slice(0, 60), rede, cliente_id: clienteId || null, cor,
        linha_editorial: linha.trim().slice(0, 2000), meta_posts_mes: metaNumero, ativo,
      }, perfil?.id);
      notificar(perfil ? 'Perfil salvo.' : 'Perfil criado. Agora é só planejar os conteúdos!');
      onSalvo(salvo);
    } catch (erro) {
      notificar(erro instanceof Error ? erro.message : 'Não foi possível salvar.', true);
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!perfil) return;
    try {
      const ids = new Set(todosItens.filter((i) => i.perfil_id === perfil.id).map((i) => i.id));
      await excluirPerfil(perfil.id, arquivos.filter((a) => ids.has(a.item_id)).map((a) => a.storage_path));
      notificar('Perfil excluído.');
      onExcluido(perfil.id);
    } catch (erro) { notificar(erro instanceof Error ? erro.message : 'Não foi possível excluir.', true); }
  }

  return (
    <ObsidianModal
      open
      onClose={onFechar}
      title={perfil ? 'Editar perfil' : 'Novo perfil'}
      description={perfil ? undefined : 'A conta de rede social que você vai planejar.'}
      footer={(
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
          <Botao variante="secundario" onClick={onFechar}>Cancelar</Botao>
          <Botao onClick={() => void salvar()} carregando={salvando} desabilitadoPorque={falta || undefined} className="sm:min-w-40">{perfil ? 'Salvar perfil' : 'Criar perfil'}</Botao>
        </div>
      )}
    >
      <form onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-4">
        <LegendaObrigatorio />
        <Campo rotulo="Nome do perfil" obrigatorio value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Meu Instagram, Loja da Ana" maxLength={80} autoFocus={!perfil} />
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Arroba" value={arroba} onChange={(e) => setArroba(e.target.value)} placeholder="@seuperfil" maxLength={61} autoCapitalize="none" autoCorrect="off" />
          <Selecao rotulo="Rede" value={rede} onChange={(e) => setRede(e.target.value as RedeConteudo)}>
            {REDES.map((r) => <option key={r.chave} value={r.chave}>{r.rotulo}</option>)}
          </Selecao>
        </div>
        <Selecao rotulo="Cliente dono do perfil" value={clienteId} onChange={(e) => setClienteId(e.target.value)} dica="Deixe em branco se o perfil é seu">
          <option value="">Perfil próprio (sem cliente)</option>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Selecao>
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-zinc-300">Cor do perfil</legend>
          <div className="flex flex-wrap gap-2">
            {CORES_PERFIL.map((c) => (
              <button key={c} type="button" onClick={() => setCor(c)} aria-label={`Cor ${c}`} aria-pressed={cor === c} className="obs-press obs-focus flex h-10 w-10 items-center justify-center rounded-full border-2" style={{ background: c, borderColor: cor === c ? '#fff' : 'transparent' }}>
                {cor === c && <Check className="h-4 w-4 text-zinc-950" />}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">Ajuda a reconhecer o perfil no cronograma.</p>
        </fieldset>
        <Campo rotulo="Meta de posts por mês" type="number" inputMode="numeric" min={0} max={999} value={meta} onChange={(e) => setMeta(e.target.value)} dica="Quantos posts por mês foram combinados. Use 0 para não ter meta." />
        <AreaTexto rotulo="Linha editorial" value={linha} onChange={(e) => setLinha(e.target.value)} rows={4} placeholder="Tom de voz, assuntos, o que pode e o que não pode, cores, referências..." dica="Aparece na Prévia do feed para todo mundo seguir o mesmo estilo." />
        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-white/[0.08] px-3 text-sm text-zinc-200">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="h-5 w-5 accent-emerald-500" />
          <span className="flex-1">Perfil ativo <span className="block text-[11px] text-zinc-500">Desmarque para pausar sem apagar nada.</span></span>
        </label>
        {perfil && (
          <div className="border-t border-white/[0.08] pt-4">
            {confirmar ? (
              <div className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
                <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Excluir o perfil apaga {quantos === 1 ? '1 conteúdo' : `${quantos} conteúdos`} e todos os arquivos dele. Não dá para desfazer. Se quiser só parar, desmarque &quot;Perfil ativo&quot;.</p>
                <div className="flex gap-2">
                  <Botao variante="perigo" tamanho="pequeno" onClick={() => void excluir()}>Sim, excluir tudo</Botao>
                  <Botao variante="secundario" tamanho="pequeno" onClick={() => setConfirmar(false)}>Cancelar</Botao>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmar(true)} className="obs-focus min-h-10 rounded-lg px-2 text-sm font-semibold text-rose-300 hover:bg-rose-500/10">Excluir perfil</button>
            )}
          </div>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </ObsidianModal>
  );
}
