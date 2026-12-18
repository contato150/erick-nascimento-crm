'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, ListTodo, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { dataLocalHoje, formatarDataLocal } from '@/lib/crm-format';
import { EVENTO_TAREFAS, criarTarefa, excluirTarefa, listarTarefasAte, listarTarefasDoCliente, marcarTarefa, type TarefaCRM } from '@/lib/tarefas';

// Tarefas com data. Dois usos:
//  - no Início (sem cliente): "Tarefas de hoje", inclui as atrasadas;
//  - na ficha do cliente: tarefas só daquele cliente.

const campo = 'min-h-11 w-full rounded-xl border border-linha bg-superficie px-3 text-base text-texto outline-none focus:border-primaria/60 sm:text-sm';

function rotuloData(data: string, hoje: string) {
  if (!hoje) return formatarDataLocal(data);
  if (data === hoje) return 'Hoje';
  if (data < hoje) return `Atrasada · ${formatarDataLocal(data)}`;
  return formatarDataLocal(data);
}

export default function TarefasCRM({ cliente, compacto = false, onNotificar }: {
  cliente?: { id: string; nome: string } | null;
  compacto?: boolean;
  onNotificar: (mensagem: string, erro?: boolean) => void;
}) {
  const [tarefas, setTarefas] = useState<TarefaCRM[]>([]);
  const [disponivel, setDisponivel] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [titulo, setTitulo] = useState('');
  const [data, setData] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [mostrarForm, setMostrarForm] = useState(!compacto);
  // A data de hoje é lida só no navegador (ler a data durante a montagem do site quebra o build).
  const [hoje, setHoje] = useState('');

  const carregar = useCallback(async () => {
    const dia = dataLocalHoje();
    setHoje(dia);
    const resultado = cliente ? await listarTarefasDoCliente(cliente.id) : await listarTarefasAte(dia);
    setTarefas(resultado.tarefas);
    setDisponivel(resultado.disponivel);
    setCarregando(false);
  }, [cliente]);

  useEffect(() => {
    const t = window.setTimeout(() => { void carregar(); }, 0);
    const recarregar = () => { void carregar(); };
    window.addEventListener(EVENTO_TAREFAS, recarregar);
    return () => { window.clearTimeout(t); window.removeEventListener(EVENTO_TAREFAS, recarregar); };
  }, [carregar]);

  async function adicionar(evento: FormEvent) {
    evento.preventDefault();
    if (!titulo.trim()) return;
    setSalvando(true);
    try {
      await criarTarefa({ titulo, data: data || dataLocalHoje(), clienteId: cliente?.id, clienteNome: cliente?.nome });
      setTitulo('');
      setData('');
      onNotificar('Tarefa criada. Ela aparece no Início no dia marcado.');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível criar a tarefa.', true);
    } finally {
      setSalvando(false);
    }
  }

  async function alternar(tarefa: TarefaCRM) {
    const feita = !tarefa.feita_em;
    setTarefas((atual) => atual.map((t) => (t.id === tarefa.id ? { ...t, feita_em: feita ? new Date().toISOString() : null } : t)));
    try {
      await marcarTarefa(tarefa.id, feita);
      if (feita) onNotificar('Tarefa concluída. 👏');
    } catch (erro) {
      setTarefas((atual) => atual.map((t) => (t.id === tarefa.id ? tarefa : t)));
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível atualizar.', true);
    }
  }

  async function remover(tarefa: TarefaCRM) {
    try {
      await excluirTarefa(tarefa.id);
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível apagar.', true);
    }
  }

  const visiveis = cliente ? tarefas : tarefas.filter((t) => !t.feita_em);

  if (!disponivel) {
    return cliente ? <p className="text-xs text-aviso">As tarefas ainda não foram ativadas no banco (falta rodar o SQL &quot;lixeira e tarefas&quot;).</p> : null;
  }

  return (
    <section className={cliente ? '' : 'rounded-2xl border border-linha bg-superficie p-4 sm:p-5'}>
      <header className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-texto"><ListTodo className="h-4 w-4 text-sucesso" />{cliente ? 'Tarefas deste cliente' : 'Tarefas de hoje'}</h3>
        {compacto && !mostrarForm && (
          <button type="button" onClick={() => setMostrarForm(true)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave"><Plus className="h-3.5 w-3.5" /> Nova</button>
        )}
      </header>
      {mostrarForm && (
        <form onSubmit={adicionar} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={cliente ? `Ex.: Ligar para ${cliente.nome.split(' ')[0]} sobre a proposta` : 'Ex.: Mandar orçamento para a Ana'} className={campo} maxLength={300} />
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Dia da tarefa (vazio = hoje)" className={`${campo} sm:w-44`} />
          <button type="submit" disabled={!titulo.trim() || salvando} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria disabled:bg-superficie-suave disabled:text-texto-suave">
            {salvando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} {titulo.trim() ? 'Adicionar' : 'Escreva a tarefa'}
          </button>
        </form>
      )}
      {mostrarForm && <p className="mt-1 text-xs text-texto-suave">Sem data, a tarefa fica para hoje.</p>}
      {carregando ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-texto-suave"><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Carregando...</p>
      ) : visiveis.length === 0 ? (
        <p className="mt-3 text-xs text-texto-suave">{cliente ? 'Nenhuma tarefa para este cliente.' : 'Nada para hoje. Crie uma tarefa para não esquecer de retornar um cliente.'}</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {visiveis.map((tarefa) => {
            const atrasada = Boolean(hoje) && !tarefa.feita_em && tarefa.data < hoje;
            return (
              <li key={tarefa.id} className="flex items-center gap-3 rounded-xl border border-linha bg-superficie-suave px-3 py-2">
                <button type="button" onClick={() => void alternar(tarefa)} aria-label={tarefa.feita_em ? 'Marcar como não feita' : 'Marcar como feita'}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${tarefa.feita_em ? 'border-sucesso bg-sucesso text-sobre-status' : 'border-linha-forte text-transparent hover:text-texto-suave'}`}>
                  <Check className="h-4 w-4" />
                </button>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${tarefa.feita_em ? 'text-texto-suave line-through' : 'text-texto'}`}>{tarefa.titulo}</span>
                  <span className={`block text-xs ${atrasada ? 'font-semibold text-alerta' : 'text-texto-suave'}`}>
                    {rotuloData(tarefa.data, hoje)}{!cliente && tarefa.cliente_nome ? ` · ${tarefa.cliente_nome}` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => void remover(tarefa)} aria-label="Apagar tarefa" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-texto-suave hover:text-alerta"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
