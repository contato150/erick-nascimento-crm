'use client';

import { useState } from 'react';
import { BarChart3, Calculator, Calendar, DollarSign, FileText, Inbox, LayoutDashboard, Plug, ShieldCheck } from 'lucide-react';
import { BarraCelular, CabecalhoCelular, MenuLateral, type ItemNavegacao } from '@/components/ui/NavegacaoCRM';
import { PageTransition } from '@/components/ui/MotionPrimitives';
import { EsqueletoCartao } from '@/components/ui/Esqueleto';
import { Botao } from '@/components/ui/Botao';
import { useAviso } from '@/components/ui/Toast';

// Demonstração da estrutura nova (menu, cabeçalho, barra do celular) sem dados reais.
type Aba = 'inicio' | 'agenda' | 'orcamentos' | 'contratos' | 'vendas' | 'financeiro' | 'precificacao' | 'integracoes' | 'admin';
const ITENS: ItemNavegacao<Aba>[] = [
  { id: 'inicio', label: 'Início', icon: LayoutDashboard, grupo: 'atendimento' },
  { id: 'agenda', label: 'Agenda', icon: Calendar, grupo: 'atendimento' },
  { id: 'orcamentos', label: 'Orçamentos', icon: Inbox, grupo: 'atendimento' },
  { id: 'contratos', label: 'Contratos', icon: FileText, grupo: 'trabalhos' },
  { id: 'vendas', label: 'Vendas', icon: BarChart3, grupo: 'trabalhos' },
  { id: 'financeiro', label: 'Financeiro', icon: DollarSign, grupo: 'trabalhos' },
  { id: 'precificacao', label: 'Precificação & Caixa', curto: 'Caixa', icon: Calculator, grupo: 'trabalhos' },
  { id: 'integracoes', label: 'Integrações', icon: Plug, grupo: 'sistema' },
  { id: 'admin', label: 'Administração', icon: ShieldCheck, grupo: 'sistema' },
];
const BARRA: Aba[] = ['inicio', 'agenda', 'orcamentos', 'contratos'];

export default function EstruturaDemo() {
  const [aba, setAba] = useState<Aba>('inicio');
  const avisar = useAviso();
  const titulo = ITENS.find((item) => item.id === aba)?.label || '';
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-obsidian text-zinc-100 lg:flex-row">
      <MenuLateral<Aba> itens={ITENS} aba={aba} onSelecionar={setAba} nomeEstudio="Studio Exemplo" contadores={{ orcamentos: 3 }} onNovoContrato={() => avisar({ tipo: 'info', texto: 'Abriria o novo contrato.' })} onSair={() => undefined} />
      <main className="mx-auto min-w-0 w-full max-w-7xl flex-1 space-y-6 px-4 pb-24 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pb-8">
        <CabecalhoCelular nomeEstudio="Studio Exemplo" titulo={aba === 'inicio' ? 'Painel' : titulo} acoes={<Botao variante="fantasma" tamanho="pequeno" icone={<Plug className="h-4 w-4 text-emerald-300" />}>Integrações</Botao>} />
        <PageTransition id={aba} className="min-w-0 space-y-4">
          <section className="obs-hero rounded-[var(--obs-radius-xl)] p-5 sm:p-7">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold-text">{titulo}</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">Conteúdo de {titulo}</h1>
            <p className="mt-2 text-sm text-zinc-300">Cada aba entra com um movimento curto. As telas em si mudam nas próximas fases.</p>
            <div className="mt-4"><Botao onClick={() => avisar({ tipo: 'sucesso', texto: 'Salvo com sucesso.', acao: { rotulo: 'Desfazer', onClick: () => undefined } })}>Testar aviso</Botao></div>
          </section>
          <div className="grid gap-4 md:grid-cols-2"><EsqueletoCartao /><EsqueletoCartao linhas={4} /></div>
        </PageTransition>
      </main>
      <BarraCelular<Aba> principais={ITENS.filter((item) => BARRA.includes(item.id))} extras={ITENS.filter((item) => !BARRA.includes(item.id))} aba={aba} onSelecionar={setAba} contadores={{ orcamentos: 3 }} onSair={() => undefined} />
    </div>
  );
}
