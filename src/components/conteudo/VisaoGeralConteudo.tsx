'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, BarChart3, Cake, CalendarDays, Camera, ChevronRight, Hourglass, Plus, Target } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { useConteudo, type SubAbaConteudo } from '@/components/conteudo/contexto';
import { BarraProgresso, PontoPerfil, TituloSecao } from '@/components/conteudo/comum';
import { LinhaPost } from '@/components/conteudo/CronogramaConteudo';
import { useAniversarios } from '@/components/conteudo/AniversariantesConteudo';
import { contaParaMeta, dataCurta, diaDaSemana, diasEntre, estaAtrasado, horaCurta, somarDiasData } from '@/lib/conteudo';

export default function VisaoGeralConteudo() {
  const { itens, todosItens, captacoes, hoje, perfilAtual, perfisAtivos, irPara, abrirEditor } = useConteudo();
  const ano = hoje ? Number(hoje.slice(0, 4)) : 0;
  const anivAno = useAniversarios(ano);
  const anivProximo = useAniversarios(ano ? ano + 1 : 0);
  if (!hoje) return <div className="obs-card h-72 rounded-2xl" aria-busy="true" />;

  const fimSemana = somarDiasData(hoje, 6);
  const mes = hoje.slice(0, 7);
  const ativos = itens.filter((i) => i.etapa !== 'arquivado');
  const semana = ativos.filter((i) => i.etapa !== 'pauta' && i.data_publicacao && i.data_publicacao >= hoje && i.data_publicacao <= fimSemana)
    .sort((a, b) => `${a.data_publicacao}${a.hora || ''}`.localeCompare(`${b.data_publicacao}${b.hora || ''}`));
  const emAprovacao = ativos.filter((i) => i.etapa === 'aprovacao');
  const esperando = emAprovacao.filter((i) => i.aprovacao_status === 'pendente').sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const atrasados = ativos.filter((i) => estaAtrasado(i, hoje));
  const perfisMeta = (perfilAtual ? [perfilAtual] : perfisAtivos).filter((p) => p.meta_posts_mes > 0);
  const metas = perfisMeta.map((p) => ({ perfil: p, feitos: todosItens.filter((i) => i.perfil_id === p.id && contaParaMeta(i) && i.data_publicacao?.startsWith(mes)).length }));
  const metaTotal = metas.reduce((s, m) => s + m.perfil.meta_posts_mes, 0);
  const metaFeitos = metas.reduce((s, m) => s + Math.min(m.feitos, m.perfil.meta_posts_mes), 0);
  const proximasCaptacoes = captacoes.filter((c) => c.status === 'agendada' && c.data >= hoje).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 3);
  const aniversariosSemana = [...anivAno, ...anivProximo].filter((a) => a.data >= hoje && a.data <= fimSemana).slice(0, 6);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <CartaoNumero rotulo="Posts nesta semana" valor={semana.length} icone={<CalendarDays className="h-4 w-4" />} onClick={() => irPara('cronograma')} />
        <CartaoNumero rotulo="Em aprovação" valor={emAprovacao.length} icone={<Hourglass className="h-4 w-4" />} tom={emAprovacao.length ? 'ambar' : undefined} onClick={() => irPara('aprovacao')} />
        <CartaoNumero rotulo="Atrasados" valor={atrasados.length} icone={<AlertTriangle className="h-4 w-4" />} tom={atrasados.length ? 'coral' : undefined} onClick={() => irPara('producao')} />
        <CartaoNumero
          rotulo="Meta do mês"
          valor={metaTotal ? `${metaFeitos}/${metaTotal}` : '—'}
          icone={<Target className="h-4 w-4" />}
          tom={metaTotal && metaFeitos >= metaTotal ? 'esmeralda' : undefined}
          onClick={() => irPara(perfilAtual ? 'feed' : 'perfis')}
          rodape={metaTotal ? <BarraProgresso valor={metaFeitos} total={metaTotal} rotulo="Meta de posts do mês" cor={metaFeitos >= metaTotal ? '#10B981' : '#D4AF37'} /> : <span className="text-[10px] text-zinc-500">Defina a meta no perfil</span>}
        />
      </div>

      {!perfilAtual && metas.length > 1 && (
        <section className="obs-card rounded-2xl border border-white/[0.08] p-4">
          <TituloSecao icone={<Target className="h-3.5 w-3.5" />}>Meta do mês por perfil</TituloSecao>
          <ul className="grid gap-3 sm:grid-cols-2">
            {metas.map(({ perfil, feitos }) => (
              <li key={perfil.id} className="space-y-1">
                <p className="flex items-center justify-between gap-2 text-xs"><span className="flex min-w-0 items-center gap-1.5 font-semibold text-zinc-200"><PontoPerfil perfil={perfil} /><span className="truncate">{perfil.nome}</span></span><span className="font-bold tabular-nums text-zinc-300">{feitos}/{perfil.meta_posts_mes}</span></p>
                <BarraProgresso valor={feitos} total={perfil.meta_posts_mes} cor={perfil.cor} rotulo={`Meta de ${perfil.nome}`} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Bloco titulo="Próximos posts (7 dias)" icone={<CalendarDays className="h-3.5 w-3.5" />} ir="cronograma" irPara={irPara}>
          {semana.length === 0 ? (
            <Vazio texto="Nada marcado para os próximos 7 dias." acao={<Botao tamanho="pequeno" variante="secundario" icone={<Plus className="h-4 w-4" />} onClick={() => abrirEditor(null, { data_publicacao: hoje, perfil_id: perfilAtual?.id })}>Novo conteúdo</Botao>} />
          ) : (
            <ul className="space-y-2">{semana.slice(0, 6).map((i) => <li key={i.id}><LinhaPost item={i} hoje={hoje} /></li>)}</ul>
          )}
          {semana.length > 6 && <p className="mt-2 text-xs text-zinc-500">+{semana.length - 6} no cronograma</p>}
        </Bloco>

        <Bloco titulo="Esperando o cliente" icone={<Hourglass className="h-3.5 w-3.5" />} ir="aprovacao" irPara={irPara}>
          {esperando.length === 0 ? <Vazio texto="Nenhum post esperando resposta do cliente." /> : (
            <ul className="space-y-2">
              {esperando.slice(0, 5).map((i) => {
                const dias = Math.max(0, diasEntre(i.updated_at.slice(0, 10), hoje));
                return (
                  <li key={i.id} className="relative">
                    <LinhaPost item={i} hoje={hoje} />
                    <span className={`pointer-events-none absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${dias >= 3 ? 'bg-rose-500/20 text-rose-200' : 'bg-amber-400/15 text-amber-100'}`}>{dias === 0 ? 'hoje' : `há ${dias} dia${dias > 1 ? 's' : ''}`}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Bloco>

        <Bloco titulo="Próximas captações" icone={<Camera className="h-3.5 w-3.5" />} ir="captacao" irPara={irPara}>
          {proximasCaptacoes.length === 0 ? <Vazio texto="Nenhuma gravação agendada." /> : (
            <ul className="space-y-2">
              {proximasCaptacoes.map((c) => {
                const feitos = c.checklist.filter((x) => x.feito).length;
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => irPara('captacao')} className="obs-press obs-focus flex w-full items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5 text-left hover:bg-white/[0.05]">
                      <span className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg ${c.data === hoje ? 'bg-emerald-500/20 text-emerald-100' : 'bg-white/[0.05] text-zinc-200'}`}>
                        <span className="text-[9px] font-bold uppercase">{diaDaSemana(c.data)}</span>
                        <span className="text-xs font-extrabold">{dataCurta(c.data)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-zinc-50">{c.titulo}</span>
                        <span className="text-[11px] text-zinc-400">{[horaCurta(c.hora), c.local, c.checklist.length ? `equipamentos ${feitos}/${c.checklist.length}` : ''].filter(Boolean).join(' · ')}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Bloco>

        <Bloco titulo="Aniversariantes da semana" icone={<Cake className="h-3.5 w-3.5" />} ir="aniversariantes" irPara={irPara}>
          {aniversariosSemana.length === 0 ? <Vazio texto="Nenhum aniversário nos próximos 7 dias." /> : (
            <ul className="space-y-1.5">
              {aniversariosSemana.map((a) => (
                <li key={`${a.id}-${a.data}`} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <span className="w-12 shrink-0 text-xs font-bold text-pink-200">{a.data === hoje ? 'Hoje' : `${diaDaSemana(a.data)} ${a.data.slice(8, 10)}`}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-zinc-100">{a.titulo}</span>
                </li>
              ))}
            </ul>
          )}
        </Bloco>
      </div>

      <section className="flex items-center gap-3 rounded-2xl border border-dashed border-white/[0.1] p-4 text-sm text-zinc-400">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-500"><BarChart3 className="h-5 w-5" /></span>
        <span><strong className="text-zinc-200">Métricas do Instagram: em breve.</strong> Alcance, curtidas e seguidores de cada post vão aparecer aqui quando a conexão com o Instagram chegar.</span>
      </section>
    </div>
  );
}

function CartaoNumero({ rotulo, valor, icone, tom, onClick, rodape }: { rotulo: string; valor: number | string; icone: ReactNode; tom?: 'coral' | 'ambar' | 'esmeralda'; onClick: () => void; rodape?: ReactNode }) {
  const estilo = tom === 'coral' ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : tom === 'ambar' ? 'border-amber-400/40 bg-amber-400/10 text-amber-200' : tom === 'esmeralda' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-white/[0.08] obs-card text-zinc-300';
  return (
    <button type="button" onClick={onClick} className={`obs-press obs-focus flex flex-col gap-1.5 rounded-2xl border p-3 text-left transition-colors hover:border-white/[0.18] ${estilo}`}>
      <span className="flex items-center justify-between text-[11px] font-semibold">{rotulo}<span className="opacity-80">{icone}</span></span>
      <span className="text-2xl font-bold tabular-nums text-zinc-50">{valor}</span>
      {rodape}
    </button>
  );
}

function Bloco({ titulo, icone, ir, irPara, children }: { titulo: string; icone: ReactNode; ir: SubAbaConteudo; irPara: (a: SubAbaConteudo) => void; children: ReactNode }) {
  return (
    <section className="obs-card min-w-0 rounded-2xl border border-white/[0.08] p-4">
      <TituloSecao icone={icone} acao={<button type="button" onClick={() => irPara(ir)} className="obs-focus inline-flex min-h-9 items-center gap-0.5 rounded-lg px-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10">Ver tudo <ChevronRight className="h-3.5 w-3.5" /></button>}>{titulo}</TituloSecao>
      {children}
    </section>
  );
}

function Vazio({ texto, acao }: { texto: string; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-white/[0.1] p-4">
      <p className="text-sm text-zinc-500">{texto}</p>
      {acao}
    </div>
  );
}
