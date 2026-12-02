'use client';

import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Calculator, Landmark, PieChart, Target } from 'lucide-react';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import type { ConfiguracoesFinanceiras } from '@/lib/crm-service';
import CalculadoraPrecificacao from '@/components/CalculadoraPrecificacao';
import GuiaCaixaAudiovisual from '@/components/GuiaCaixaAudiovisual';
import PlanejamentoProdutora from '@/components/PlanejamentoProdutora';
import { SlidingTabIndicator } from '@/components/ui/MotionPrimitives';

type SubAba = 'meta' | 'precificacao' | 'divisao' | 'guia';

const SUB_ABAS: Array<{ id: SubAba; rotulo: string; icone: typeof Target; descricao: string }> = [
  { id: 'meta', rotulo: 'Meta & custos', icone: Target, descricao: 'Termômetro da meta do mês, custos fixos e impostos da produtora.' },
  { id: 'precificacao', rotulo: 'Precificação', icone: Calculator, descricao: 'Descubra o preço certo de cada trabalho a partir do valor da sua hora.' },
  { id: 'divisao', rotulo: 'Divisão do caixa', icone: PieChart, descricao: 'Veja para onde vai cada real que entrou no mês, ou simule um trabalho.' },
  { id: 'guia', rotulo: 'Guia & vídeo', icone: BookOpen, descricao: 'Aprenda o método de separar o dinheiro como uma produtora.' },
];

const CHAVE_SUBABA = 'crm_precificacao_subaba';

export default function PrecificacaoCaixaView({
  lancamentos,
  contratos,
  configuracoes,
  metaMensal,
  onAtualizarConfiguracoes,
  onAtualizarMeta,
  onUsarPreco,
}: {
  lancamentos: LancamentoFinanceiroCRM[];
  contratos: ContratoCRM[];
  configuracoes: ConfiguracoesFinanceiras;
  metaMensal: number;
  onAtualizarConfiguracoes: (dados: Partial<ConfiguracoesFinanceiras>) => Promise<boolean>;
  onAtualizarMeta: (valor: number) => Promise<boolean>;
  onUsarPreco?: (valor: number, tipo: string) => void;
}) {
  const [subAba, setSubAbaState] = useState<SubAba>('meta');
  const [simulacaoExterna, setSimulacaoExterna] = useState<{ valor: number; nonce: number } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const salva = window.localStorage.getItem(CHAVE_SUBABA);
        if (salva && SUB_ABAS.some((item) => item.id === salva)) setSubAbaState(salva as SubAba);
      } catch { /* armazenamento indisponível */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const setSubAba = (nova: SubAba) => {
    setSubAbaState(nova);
    try { window.localStorage.setItem(CHAVE_SUBABA, nova); } catch { /* sem armazenamento */ }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const totalCustosFixos = (configuracoes.custos_fixos_mensais || []).reduce((total, custo) => total + Math.max(0, Number(custo.valor) || 0), 0);
  const baseFixos = metaMensal * (configuracoes.margem_seguranca_fixos === 70 ? 0.7 : 1);
  const pctFixosAutomatico = baseFixos > 0 ? Number(((totalCustosFixos / baseFixos) * 100).toFixed(1)) : 0;
  const pctFixosAtivo = configuracoes.pct_fixos_manual ?? pctFixosAutomatico;

  const ticketMedio = useMemo(() => {
    const validos = contratos.filter((item) => !['cancelado', 'encerrado'].includes(String(item.status).toLowerCase()));
    if (!validos.length) return 0;
    return validos.reduce((total, item) => total + Math.max(0, Number(item.valor_total) || 0), 0) / validos.length;
  }, [contratos]);

  const atual = SUB_ABAS.find((item) => item.id === subAba) || SUB_ABAS[0];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <section className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />
        <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
          <Landmark className="h-4 w-4" /> Sistema de produtora
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Precificação &amp; Caixa</h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-300">
          Pense e cobre como uma produtora: sua hora tem preço, a empresa tem contas fixas e cada real que entra já tem destino.
        </p>
      </section>

      <div role="tablist" aria-label="Seções de Precificação & Caixa" className="scrollbar-subtle relative flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-card p-1.5">
        {SUB_ABAS.map((item) => {
          const Icone = item.icone;
          const ativo = subAba === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setSubAba(item.id)}
              className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors sm:text-sm ${ativo ? 'text-zinc-950' : 'text-zinc-400 hover:bg-white/[0.04] hover:text-white'}`}
            >
              {ativo && <SlidingTabIndicator layoutId="precificacao-subaba" className="rounded-xl bg-emerald-500 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]" />}
              <Icone className="relative h-4 w-4" />
              <span className="relative">{item.rotulo}</span>
            </button>
          );
        })}
      </div>
      <p className="-mt-2 px-1 text-xs text-zinc-500">{atual.descricao}</p>

      <div key={subAba} className="crm-subview-enter min-w-0 space-y-5">
        {subAba === 'meta' && (
          <PlanejamentoProdutora
            secao="meta"
            financeiro={lancamentos}
            contratos={contratos}
            configuracoes={configuracoes}
            metaMensal={metaMensal}
            onAtualizarConfiguracoes={onAtualizarConfiguracoes}
            onAtualizarMeta={onAtualizarMeta}
          />
        )}
        {subAba === 'precificacao' && (
          <CalculadoraPrecificacao
            configuracoes={configuracoes}
            metaMensal={metaMensal}
            ticketMedio={ticketMedio}
            onUsarPreco={onUsarPreco}
            onSimularDivisao={(valor) => {
              setSimulacaoExterna({ valor, nonce: Date.now() });
              setSubAba('divisao');
            }}
          />
        )}
        {subAba === 'divisao' && (
          <PlanejamentoProdutora
            secao="divisao"
            financeiro={lancamentos}
            contratos={contratos}
            configuracoes={configuracoes}
            metaMensal={metaMensal}
            simulacaoExterna={simulacaoExterna}
            onAtualizarConfiguracoes={onAtualizarConfiguracoes}
            onAtualizarMeta={onAtualizarMeta}
            onIrParaGuia={() => setSubAba('guia')}
          />
        )}
        {subAba === 'guia' && (
          <GuiaCaixaAudiovisual
            pctEquipamentos={configuracoes.pct_equipamentos}
            pctCaixaLivre={configuracoes.pct_caixa_livre}
            pctProLabore={configuracoes.pct_pro_labore}
            aliquotaImposto={configuracoes.aliquota_imposto}
            regimeTributario={configuracoes.regime_tributario}
            custosFixosMensais={configuracoes.custos_fixos_mensais}
            pctFixosAtivo={pctFixosAtivo}
            onIrParaSimulador={() => setSubAba('divisao')}
          />
        )}
      </div>
    </div>
  );
}
