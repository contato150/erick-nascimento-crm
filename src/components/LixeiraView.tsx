'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, LoaderCircle, RotateCcw, Trash2 } from 'lucide-react';
import { useConfirmar } from '@/components/ui/Confirmar';
import { DIAS_NA_LIXEIRA, ROTULO_TIPO_LIXEIRA, apagarDeVez, listarLixeira, recuperarDaLixeira, type ItemLixeira } from '@/lib/lixeira';

// Configurações › Lixeira: o que foi excluído nos últimos 30 dias, com "Recuperar".

function diasRestantes(apagadoEm: string) {
  const passados = Math.floor((Date.now() - Date.parse(apagadoEm)) / (24 * 60 * 60 * 1000));
  return Math.max(0, DIAS_NA_LIXEIRA - passados);
}

function dataCurta(valor: string) {
  return new Date(valor).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function LixeiraView({ onNotificar }: { onNotificar: (mensagem: string, erro?: boolean) => void }) {
  const confirmar = useConfirmar();
  const [aberta, setAberta] = useState(false);
  const [itens, setItens] = useState<ItemLixeira[]>([]);
  const [disponivel, setDisponivel] = useState(true);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const resultado = await listarLixeira();
      setItens(resultado.itens);
      setDisponivel(resultado.disponivel);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!aberta) return;
    const t = window.setTimeout(() => { void carregar(); }, 0);
    return () => window.clearTimeout(t);
  }, [aberta, carregar]);

  async function recuperar(item: ItemLixeira) {
    setOcupado(item.id);
    try {
      await recuperarDaLixeira(item.id);
      setItens((atual) => atual.filter((i) => i.id !== item.id));
      onNotificar(`"${item.titulo}" voltou para o lugar.`);
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível recuperar.', true);
    } finally {
      setOcupado(null);
    }
  }

  async function apagar(item: ItemLixeira) {
    if (!(await confirmar({ titulo: `Apagar "${item.titulo}" de vez?`, texto: 'Depois disso não dá mais para recuperar.', botao: 'Apagar de vez' }))) return;
    setOcupado(item.id);
    try {
      await apagarDeVez(item.id);
      setItens((atual) => atual.filter((i) => i.id !== item.id));
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível apagar.', true);
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="rounded-2xl border border-linha bg-superficie">
      <button type="button" onClick={() => setAberta((a) => !a)} aria-expanded={aberta} className="flex min-h-20 w-full items-center gap-4 p-4 text-left sm:p-5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-superficie-suave text-texto-suave"><Trash2 className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-texto">Lixeira</span>
          <span className="mt-1 block text-xs leading-relaxed text-texto-suave">O que você excluiu fica aqui por {DIAS_NA_LIXEIRA} dias. Dá para recuperar com um toque.</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-texto-suave transition ${aberta ? 'rotate-180' : ''}`} />
      </button>
      {aberta && (
        <div className="border-t border-linha p-4 sm:p-5">
          {carregando ? (
            <p className="flex items-center gap-2 text-sm text-texto-suave"><LoaderCircle className="h-4 w-4 animate-spin" /> Abrindo a Lixeira...</p>
          ) : !disponivel ? (
            <p className="text-sm text-aviso">A Lixeira ainda não foi ativada no banco de dados. Rode o SQL &quot;lixeira e tarefas&quot; no Supabase.</p>
          ) : itens.length === 0 ? (
            <p className="text-sm text-texto-suave">A Lixeira está vazia. Quando você excluir um orçamento, contrato, cliente, lançamento, trabalho ou nota, ele aparece aqui.</p>
          ) : (
            <ul className="divide-y divide-linha">
              {itens.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-texto">{item.titulo}</p>
                    <p className="text-xs text-texto-suave">{ROTULO_TIPO_LIXEIRA[item.tipo] || 'Item'} · excluído em {dataCurta(item.apagado_em)} · some em {diasRestantes(item.apagado_em)} dias</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={ocupado === item.id} onClick={() => void recuperar(item)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria disabled:opacity-60">
                      {ocupado === item.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />} Recuperar
                    </button>
                    <button type="button" disabled={ocupado === item.id} onClick={() => void apagar(item)} aria-label={`Apagar ${item.titulo} de vez`} className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-alerta/30 text-alerta disabled:opacity-60">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
