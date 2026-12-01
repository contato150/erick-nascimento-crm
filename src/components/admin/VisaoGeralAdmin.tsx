'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, CircleDollarSign, Loader2, MessageCircle, UserCheck, Users } from 'lucide-react';
import { dataLocalHoje, formatarMoeda } from '@/lib/crm-format';
import { diasEntre, ehPlanoPago, situacaoPagamento, sugestaoParaAtraso, type Conta } from '@/components/admin/tipos';

// Visão geral de todas as contas: números e o que precisa de atenção.
// Só contagens: o conteúdo de cada estúdio continua sendo dele.

interface Atencao {
  id: string;
  conta: string;
  texto: string;
  grave: boolean;
}

export default function VisaoGeralAdmin({ onPrecisaCodigo, onIrParaContas }: {
  onPrecisaCodigo: (mensagem?: string) => void;
  onIrParaContas: () => void;
}) {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const resposta = await fetch('/api/admin/contas', { cache: 'no-store' });
        const dados = (await resposta.json()) as { contas?: Conta[]; codigo?: string; error?: string };
        if (!ativo) return;
        if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo(dados.error);
        if (!resposta.ok) return setErro(dados.error || 'Não foi possível carregar os números.');
        setContas(dados.contas || []);
      } catch {
        if (ativo) setErro('Não foi possível carregar os números.');
      }
    })();
    return () => { ativo = false; };
  }, [onPrecisaCodigo]);

  const resumo = useMemo(() => {
    if (!contas) return null;
    const hoje = dataLocalHoje();
    const clientes = contas.filter((conta) => !conta.administrador);
    const ativas7d = clientes.filter((conta) => conta.ultimoAcesso && diasEntre(conta.ultimoAcesso.slice(0, 10), hoje) <= 7).length;
    const emTeste = clientes.filter((conta) => conta.plano === 'teste').length;
    const travadas = clientes.filter((conta) => conta.statusConta && conta.statusConta !== 'ativa').length;
    const receita = clientes
      .filter((conta) => ehPlanoPago(conta.plano) && conta.statusConta !== 'suspensa' && conta.statusConta !== 'encerrada')
      .reduce((soma, conta) => soma + (conta.planoValor || 0), 0);
    const mensagens = clientes.reduce((soma, conta) => soma + (conta.numeros?.mensagens30d || 0), 0);

    const atencao: Atencao[] = [];
    for (const conta of clientes) {
      const nome = conta.nomeEstudio || conta.email;
      if (conta.statusConta === 'encerrada') {
        if (conta.podeApagar) {
          atencao.push({ id: `${conta.id}-apagar`, conta: nome, texto: 'Encerrada há 30 dias: já pode ser apagada de vez', grave: false });
        }
        continue;
      }
      const situacao = situacaoPagamento(conta, hoje);
      if (situacao.tipo === 'atrasado' || situacao.tipo === 'teste_vencido') {
        const sugestao = sugestaoParaAtraso(conta, situacao);
        atencao.push({ id: `${conta.id}-pag`, conta: nome, texto: `${situacao.texto}${sugestao ? `. ${sugestao}` : ''}`, grave: true });
      } else if (situacao.tipo === 'vence_logo' || (situacao.tipo === 'teste' && situacao.dias !== null && situacao.dias <= 3)) {
        atencao.push({ id: `${conta.id}-pag`, conta: nome, texto: situacao.texto, grave: false });
      }
      if (conta.whatsappErro || conta.whatsappStatus === 'erro') {
        atencao.push({ id: `${conta.id}-wa`, conta: nome, texto: `WhatsApp com erro${conta.whatsappErro ? `: ${conta.whatsappErro.slice(0, 120)}` : ''}`, grave: true });
      }
      if (!conta.ultimoAcesso && diasEntre(conta.criadaEm.slice(0, 10), hoje) >= 3) {
        atencao.push({ id: `${conta.id}-acesso`, conta: nome, texto: 'Criada há 3 dias ou mais e ainda não entrou. Mande o link de novo.', grave: false });
      }
    }
    atencao.sort((a, b) => Number(b.grave) - Number(a.grave));
    return { total: clientes.length, ativas7d, emTeste, travadas, receita, mensagens, atencao };
  }, [contas]);

  if (erro) return <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{erro}</p>;
  if (!resumo) return <p className="flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando os números...</p>;

  const blocos = [
    { rotulo: 'Contas de clientes', valor: String(resumo.total), detalhe: `${resumo.emTeste} em teste`, icone: Users },
    { rotulo: 'Usaram nos últimos 7 dias', valor: String(resumo.ativas7d), detalhe: resumo.total ? `${Math.round((resumo.ativas7d / resumo.total) * 100)}% das contas` : 'nenhuma conta ainda', icone: UserCheck },
    { rotulo: 'Receita mensal prevista', valor: formatarMoeda(resumo.receita), detalhe: 'soma dos planos pagos ativos', icone: CircleDollarSign },
    { rotulo: 'Mensagens no mês', valor: String(resumo.mensagens), detalhe: 'WhatsApp de todas as contas', icone: MessageCircle },
    { rotulo: 'Travadas', valor: String(resumo.travadas), detalhe: 'suspensas ou somente leitura', icone: CalendarClock },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {blocos.map(({ rotulo, valor, detalhe, icone: Icone }) => (
          <div key={rotulo} className="rounded-2xl border border-white/[0.08] obs-card p-4">
            <Icone className="h-4 w-4 text-gold-text" />
            <p className="mt-3 text-2xl font-bold tracking-tight text-white">{valor}</p>
            <p className="mt-1 text-xs font-semibold text-zinc-300">{rotulo}</p>
            <p className="mt-0.5 text-[11px] text-zinc-500">{detalhe}</p>
          </div>
        ))}
      </div>

      <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-zinc-50"><AlertTriangle className="h-5 w-5 text-amber-300" /> Precisa de atenção</h2>
        {resumo.atencao.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-400">Tudo certo: nenhum pagamento atrasado, nenhum WhatsApp com erro.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {resumo.atencao.map((item) => (
              <li key={item.id} className={`rounded-xl border p-3 text-sm ${item.grave ? 'border-rose-500/25 bg-rose-500/[0.06]' : 'border-amber-400/25 bg-amber-400/[0.06]'}`}>
                <p className="font-semibold text-zinc-100">{item.conta}</p>
                <p className="mt-0.5 text-xs text-zinc-300">{item.texto}</p>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onIrParaContas} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.05]">
          <Users className="h-4 w-4" /> Abrir as contas
        </button>
      </section>
    </div>
  );
}
