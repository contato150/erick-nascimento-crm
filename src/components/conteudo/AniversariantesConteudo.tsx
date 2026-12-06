'use client';

import { useEffect, useMemo, useState } from 'react';
import { Cake, CalendarHeart, Heart, Lightbulb, MessageCircle, PartyPopper } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { AreaTexto } from '@/components/ui/Campo';
import { Botao } from '@/components/ui/Botao';
import { Selo } from '@/components/ui/Selo';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { useConteudo } from '@/components/conteudo/contexto';
import { MESES, chaveDia, diaDaSemana, linkWhatsApp } from '@/lib/conteudo';

export interface Aniversario {
  id: string;
  tipo: 'nascimento' | 'evento';
  /** Dia no ano escolhido (AAAA-MM-DD). */
  data: string;
  nome: string;
  titulo: string;
  detalhe: string;
  anos: number | null;
  telefone: string;
  clienteId: string | null;
}

function ocorrenciaNoAno(original: string, ano: number) {
  const mes = Number(original.slice(5, 7));
  let dia = Number(original.slice(8, 10));
  if (mes === 2 && dia === 29 && new Date(ano, 1, 29).getMonth() !== 1) dia = 28;
  return chaveDia(ano, mes - 1, dia);
}

function primeiroNome(nome: string) {
  return nome.trim().split(/\s+/)[0] || nome;
}

/** Junta aniversários de clientes e datas dos eventos já feitos (ex.: "1 ano do casamento"). */
export function useAniversarios(ano: number) {
  const { clientes, contratos } = useConteudo();
  return useMemo<Aniversario[]>(() => {
    if (!ano) return [];
    const lista: Aniversario[] = [];
    for (const c of clientes) {
      const nasc = c.data_nascimento?.slice(0, 10);
      if (!nasc || !/^\d{4}-\d{2}-\d{2}$/.test(nasc)) continue;
      const anoNasc = Number(nasc.slice(0, 4));
      const anos = anoNasc > 1900 && anoNasc < ano ? ano - anoNasc : null;
      lista.push({
        id: `n-${c.id}`, tipo: 'nascimento', data: ocorrenciaNoAno(nasc, ano), nome: c.nome, clienteId: c.id, telefone: c.whatsapp || '',
        titulo: `Aniversário de ${primeiroNome(c.nome)}`, detalhe: anos ? `Faz ${anos} anos` : 'Aniversário', anos,
      });
    }
    for (const k of contratos) {
      const evento = k.data_evento?.slice(0, 10);
      if (!evento || !/^\d{4}-\d{2}-\d{2}$/.test(evento) || String(k.status) === 'cancelado') continue;
      const anos = ano - Number(evento.slice(0, 4));
      if (anos < 1) continue;
      const tipo = (k.tipo_trabalho || 'evento').trim().toLowerCase();
      const nome = k.clientes?.nome || k.titulo_projeto || 'Cliente';
      lista.push({
        id: `e-${k.id}`, tipo: 'evento', data: ocorrenciaNoAno(evento, ano), nome, clienteId: k.cliente_id || null, telefone: k.clientes?.whatsapp || '',
        titulo: `${anos} ${anos === 1 ? 'ano' : 'anos'} do ${tipo} de ${primeiroNome(nome)}`, detalhe: k.titulo_projeto || k.tipo_trabalho, anos,
      });
    }
    return lista.sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome));
  }, [clientes, contratos, ano]);
}

export function mensagemAniversario(a: Aniversario) {
  const nome = primeiroNome(a.nome);
  if (a.tipo === 'nascimento') {
    return `Feliz aniversário, ${nome}! Desejo um novo ano cheio de saúde, alegria e momentos especiais para guardar para sempre. Obrigado por confiar no meu trabalho!`;
  }
  const tempo = a.anos === 1 ? '1 ano' : `${a.anos} anos`;
  return `Oi, ${nome}! Hoje faz ${tempo} daquele dia especial que tive a alegria de registrar. Passando para desejar muitas felicidades e relembrar esse momento lindo!`;
}

export default function AniversariantesConteudo() {
  const { hoje, perfis, perfilAtual, abrirEditor, clientes, contratos } = useConteudo();
  const ano = hoje ? Number(hoje.slice(0, 4)) : 0;
  const [mes0, setMes0] = useState<number | null>(null);
  const [visao, setVisao] = useState<'mes' | 'ano'>('mes');
  const [mensagem, setMensagem] = useState<{ a: Aniversario; texto: string } | null>(null);
  const todos = useAniversarios(ano);

  useEffect(() => {
    if (!hoje || mes0 !== null) return;
    const t = setTimeout(() => setMes0(Number(hoje.slice(5, 7)) - 1), 0);
    return () => clearTimeout(t);
  }, [hoje, mes0]);

  if (mes0 === null) return <div className="obs-card h-72 rounded-2xl" aria-busy="true" />;

  const prefixo = `${ano}-${String(mes0 + 1).padStart(2, '0')}`;
  const doMes = todos.filter((a) => a.data.startsWith(prefixo));
  const semDados = clientes.every((c) => !c.data_nascimento) && contratos.every((k) => !k.data_evento);

  function criarPauta(a: Aniversario) {
    const perfilDoCliente = perfis.find((p) => p.ativo && p.cliente_id && p.cliente_id === a.clienteId);
    abrirEditor(null, {
      titulo: a.titulo,
      data_comemorativa: a.titulo,
      data_publicacao: a.data,
      tema: 'Aniversariantes',
      formato: a.tipo === 'evento' ? 'carrossel' : 'story',
      roteiro: a.tipo === 'evento' ? `Relembrar o ${a.detalhe} com as fotos favoritas e uma mensagem de carinho.` : `Homenagem de aniversário para ${a.nome}.`,
      etapa: 'pauta',
      perfil_id: perfilAtual?.id || perfilDoCliente?.id,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="max-w-xl flex-1 text-sm text-texto-suave">Aniversários dos clientes e datas dos trabalhos que você já fez. Ótimo para mandar um carinho e criar conteúdo de relacionamento.</p>
        <div className="flex rounded-xl border border-linha p-0.5" role="group" aria-label="Período">
          <button type="button" onClick={() => setVisao('mes')} aria-pressed={visao === 'mes'} className={`obs-focus min-h-10 rounded-lg px-3 text-xs font-bold ${visao === 'mes' ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave'}`}>Mês</button>
          <button type="button" onClick={() => setVisao('ano')} aria-pressed={visao === 'ano'} className={`obs-focus min-h-10 rounded-lg px-3 text-xs font-bold ${visao === 'ano' ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'text-texto-suave'}`}>12 meses</button>
        </div>
      </div>

      {semDados && (
        <div className="flex items-start gap-3 rounded-2xl border border-destaque bg-destaque/30 p-3 text-sm text-texto-suave">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-texto-suave" />
          <span>Para aparecer gente aqui, preencha a <strong>data de nascimento</strong> no cadastro dos clientes e a <strong>data do evento</strong> nos contratos.</span>
        </div>
      )}

      {visao === 'ano' ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {MESES.map((nome, i) => {
            const lista = todos.filter((a) => a.data.startsWith(`${ano}-${String(i + 1).padStart(2, '0')}`));
            const atual = hoje.slice(5, 7) === String(i + 1).padStart(2, '0');
            return (
              <li key={nome}>
                <button type="button" onClick={() => { setMes0(i); setVisao('mes'); }} className={`obs-press obs-focus flex h-full w-full flex-col rounded-2xl border p-3 text-left hover:bg-superficie-suave ${atual ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha bg-superficie-suave'}`}>
                  <span className="flex items-center justify-between">
                    <span className="text-sm font-bold capitalize text-texto">{nome}</span>
                    <span className={`rounded-full px-2 text-xs font-bold tabular-nums ${lista.length ? 'bg-destaque/40 text-texto-suave' : 'bg-superficie-suave text-texto-suave'}`}>{lista.length}</span>
                  </span>
                  <span className="mt-1.5 line-clamp-2 text-xs text-texto-suave">{lista.length ? lista.slice(0, 3).map((a) => primeiroNome(a.nome)).join(', ') + (lista.length > 3 ? '...' : '') : 'Ninguém'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <div className="scrollbar-subtle -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Mês">
            {MESES.map((nome, i) => (
              <button key={nome} type="button" role="tab" aria-selected={mes0 === i} onClick={() => setMes0(i)} ref={mes0 === i ? (el) => { el?.scrollIntoView({ block: 'nearest', inline: 'center' }); } : undefined} className={`obs-focus shrink-0 rounded-full border px-3 py-2 text-xs font-bold capitalize ${mes0 === i ? 'border-destaque bg-destaque text-sobre-destaque' : 'border-linha text-texto'}`}>
                {nome.slice(0, 3)}
              </button>
            ))}
          </div>
          {doMes.length === 0 ? (
            <EstadoVazio icone={<Cake className="h-6 w-6" />} titulo={`Nenhum aniversário em ${MESES[mes0]}`} descricao="Quando houver, aparece aqui com mensagem pronta para o WhatsApp." />
          ) : (
            <ul className="space-y-2">
              {doMes.map((a) => {
                const ehHoje = a.data === hoje;
                const passou = a.data < hoje;
                return (
                  <li key={a.id} className={`obs-card flex flex-col gap-3 rounded-2xl border p-3 sm:flex-row sm:items-center ${ehHoje ? 'border-destaque' : 'border-linha'} ${passou ? 'opacity-70' : ''}`}>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl ${a.tipo === 'nascimento' ? 'bg-destaque/40 text-texto-suave' : 'bg-[var(--obs-gold-bg)] text-texto-destaque'}`}>
                        <span className="text-xs font-bold uppercase">{diaDaSemana(a.data)}</span>
                        <span className="text-base font-extrabold leading-none">{a.data.slice(8, 10)}</span>
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold text-texto">
                          {a.tipo === 'nascimento' ? <Cake className="h-4 w-4 shrink-0 text-texto-suave" aria-hidden="true" /> : <Heart className="h-4 w-4 shrink-0 text-texto-destaque" aria-hidden="true" />}
                          <span className="truncate">{a.titulo}</span>
                          {ehHoje && <Selo tom="destaque" pulsando icone={<PartyPopper className="h-3 w-3" />}>Hoje</Selo>}
                        </p>
                        <p className="truncate text-xs text-texto-suave">{a.nome} · {a.detalhe}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Botao tamanho="pequeno" icone={<MessageCircle className="h-4 w-4" />} onClick={() => setMensagem({ a, texto: mensagemAniversario(a) })} className="flex-1 sm:flex-none" aria-label={`Mensagem no WhatsApp para ${a.nome}`}><span className="sm:hidden">WhatsApp</span><span className="hidden sm:inline">Mensagem no WhatsApp</span></Botao>
                      <Botao tamanho="pequeno" variante="secundario" icone={<CalendarHeart className="h-4 w-4" />} onClick={() => criarPauta(a)} className="flex-1 sm:flex-none">Criar pauta</Botao>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {mensagem && (
        <ObsidianModal
          open
          onClose={() => setMensagem(null)}
          title="Mensagem de aniversário"
          description={mensagem.a.nome}
          footer={(
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
              <Botao variante="secundario" onClick={() => setMensagem(null)}>Fechar</Botao>
              <a href={linkWhatsApp(mensagem.texto, mensagem.a.telefone)} target="_blank" rel="noreferrer" onClick={() => setMensagem(null)} className="obs-press obs-focus inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--obs-radius-md)] bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90">
                <MessageCircle className="h-4 w-4" /> Abrir no WhatsApp
              </a>
            </div>
          )}
        >
          <AreaTexto rotulo="Texto da mensagem" value={mensagem.texto} onChange={(e) => setMensagem({ ...mensagem, texto: e.target.value })} rows={6} dica={mensagem.a.telefone ? 'Pode mudar o texto antes de enviar.' : 'Este cliente não tem WhatsApp cadastrado: você escolhe o contato ao abrir.'} />
        </ObsidianModal>
      )}
    </div>
  );
}
