'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Calculator, Check, Clock3, Copy, Info, Sparkles, Wallet } from 'lucide-react';
import type { ConfiguracoesFinanceiras } from '@/lib/crm-service';
import { formatarMoeda } from '@/lib/crm-format';
import { AnimatedCurrency, EASE_OUT_EXPO, SlidingTabIndicator } from '@/components/ui/MotionPrimitives';

/**
 * Calculadora de precificação no modelo de produtora: o preço nasce do
 * custo da sua hora (pró-labore desejado + custos fixos), dos custos
 * diretos do trabalho e dos percentuais que saem de todo recebimento
 * (imposto, maquininha, reserva de equipamentos e lucro da produtora).
 */

type Entradas = {
  tipo: string;
  horasCaptacao: string;
  horasEdicao: string;
  horasExtras: string;
  proLabore: string;
  horasMes: string;
  freelas: string;
  aluguel: string;
  deslocamento: string;
  alimentacao: string;
  outros: string;
  taxaCartao: string;
  margem: string;
  precoAtual: string;
};

const PRESETS: Array<{ tipo: string; captacao: number; edicao: number; extras: number }> = [
  { tipo: 'Ensaio', captacao: 2, edicao: 4, extras: 2 },
  { tipo: 'Gestante', captacao: 2, edicao: 5, extras: 2 },
  { tipo: 'Aniversário', captacao: 4, edicao: 10, extras: 2 },
  { tipo: '15 Anos', captacao: 6, edicao: 16, extras: 3 },
  { tipo: 'Casamento', captacao: 10, edicao: 30, extras: 6 },
  { tipo: 'Corporativo', captacao: 5, edicao: 8, extras: 3 },
  { tipo: 'Vídeo institucional', captacao: 8, edicao: 24, extras: 6 },
];

const CHAVE_ARMAZENAMENTO = 'crm_precificacao_v1';
const campo = 'min-h-11 w-full rounded-xl border border-white/[0.1] bg-black/30 px-3 text-base text-white outline-none transition focus:border-emerald-500/70 sm:text-sm';

function numero(valor: string) {
  const convertido = Number(String(valor).replace(',', '.'));
  return Number.isFinite(convertido) ? Math.max(0, convertido) : 0;
}

function CampoNumero({ rotulo, valor, onChange, prefixo, sufixo, ajuda, passo = '1' }: {
  rotulo: string;
  valor: string;
  onChange: (valor: string) => void;
  prefixo?: string;
  sufixo?: string;
  ajuda?: string;
  passo?: string;
}) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="text-xs font-medium text-zinc-300">{rotulo}</span>
      <span className="relative flex items-center">
        {prefixo && <span className="pointer-events-none absolute left-3 text-sm text-zinc-500">{prefixo}</span>}
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step={passo}
          value={valor}
          onChange={(evento) => onChange(evento.target.value)}
          className={`${campo} ${prefixo ? 'pl-10' : ''} ${sufixo ? 'pr-12' : ''}`}
        />
        {sufixo && <span className="pointer-events-none absolute right-3 text-xs text-zinc-500">{sufixo}</span>}
      </span>
      {ajuda && <span className="block text-[11px] leading-snug text-zinc-500">{ajuda}</span>}
    </label>
  );
}

export default function CalculadoraPrecificacao({
  configuracoes,
  metaMensal,
  ticketMedio,
  onSimularDivisao,
  onUsarPreco,
}: {
  configuracoes: ConfiguracoesFinanceiras;
  metaMensal: number;
  ticketMedio: number;
  onSimularDivisao: (valor: number) => void;
  onUsarPreco?: (valor: number, tipo: string) => void;
}) {
  const totalFixos = (configuracoes.custos_fixos_mensais || []).reduce((total, custo) => total + numero(String(custo.valor)), 0);
  const proLaborePadrao = Math.round((metaMensal * numero(String(configuracoes.pct_pro_labore))) / 100 / 50) * 50 || 3000;
  const impostoPct = configuracoes.regime_tributario === 'mei' ? 0 : numero(String(configuracoes.aliquota_imposto));
  const equipamentosPct = numero(String(configuracoes.pct_equipamentos));

  const [entradas, setEntradas] = useState<Entradas>(() => ({
    tipo: 'Ensaio',
    horasCaptacao: '2',
    horasEdicao: '4',
    horasExtras: '2',
    proLabore: String(proLaborePadrao),
    horasMes: '120',
    freelas: '0',
    aluguel: '0',
    deslocamento: '0',
    alimentacao: '0',
    outros: '0',
    taxaCartao: '0',
    margem: '20',
    precoAtual: '',
  }));
  const [faixa, setFaixa] = useState<'minimo' | 'sugerido' | 'premium'>('sugerido');
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const salvo = window.localStorage.getItem(CHAVE_ARMAZENAMENTO);
        if (salvo) setEntradas((atual) => ({ ...atual, ...(JSON.parse(salvo) as Partial<Entradas>) }));
      } catch { /* armazenamento indisponível */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const alterar = (chave: keyof Entradas) => (valor: string) => {
    setEntradas((atual) => {
      const novo = { ...atual, [chave]: valor };
      try { window.localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(novo)); } catch { /* sem armazenamento */ }
      return novo;
    });
  };

  const aplicarPreset = (preset: typeof PRESETS[number]) => {
    setEntradas((atual) => {
      const novo = { ...atual, tipo: preset.tipo, horasCaptacao: String(preset.captacao), horasEdicao: String(preset.edicao), horasExtras: String(preset.extras) };
      try { window.localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(novo)); } catch { /* sem armazenamento */ }
      return novo;
    });
  };

  const calculo = useMemo(() => {
    const horas = numero(entradas.horasCaptacao) + numero(entradas.horasEdicao) + numero(entradas.horasExtras);
    const horasMes = Math.max(1, numero(entradas.horasMes));
    const valorHoraProLabore = numero(entradas.proLabore) / horasMes;
    const valorHoraFixos = totalFixos / horasMes;
    const custoProLabore = horas * valorHoraProLabore;
    const custoFixos = horas * valorHoraFixos;
    const diretos = numero(entradas.freelas) + numero(entradas.aluguel) + numero(entradas.deslocamento) + numero(entradas.alimentacao) + numero(entradas.outros);
    const base = custoProLabore + custoFixos + diretos;
    const cartaoPct = numero(entradas.taxaCartao);
    const margemPct = numero(entradas.margem);
    const precoCom = (margem: number) => {
      const descontos = Math.min(90, impostoPct + cartaoPct + equipamentosPct + margem);
      return base / (1 - descontos / 100);
    };
    const precos = { minimo: precoCom(0), sugerido: precoCom(margemPct), premium: precoCom(margemPct + 15) };
    const margemDaFaixa = faixa === 'minimo' ? 0 : faixa === 'sugerido' ? margemPct : margemPct + 15;
    const preco = precos[faixa];
    const partes = [
      { nome: 'Seu pró-labore (tempo)', valor: custoProLabore, cor: 'bg-emerald-400', texto: 'text-emerald-300' },
      { nome: 'Custos fixos rateados', valor: custoFixos, cor: 'bg-amber-400', texto: 'text-amber-300' },
      { nome: 'Custos diretos do trabalho', valor: diretos, cor: 'bg-zinc-300', texto: 'text-zinc-200' },
      { nome: 'Imposto', valor: (preco * impostoPct) / 100, cor: 'bg-rose-400', texto: 'text-rose-300' },
      { nome: 'Maquininha / cartão', valor: (preco * cartaoPct) / 100, cor: 'bg-rose-300/70', texto: 'text-rose-200' },
      { nome: 'Reserva de equipamentos', valor: (preco * equipamentosPct) / 100, cor: 'bg-[#D4AF37]', texto: 'text-gold-text' },
      { nome: 'Lucro da produtora', valor: (preco * margemDaFaixa) / 100, cor: 'bg-emerald-600', texto: 'text-emerald-400' },
    ];
    const precoAtual = numero(entradas.precoAtual);
    const lucroAtual = precoAtual > 0 ? precoAtual * (1 - (impostoPct + cartaoPct + equipamentosPct) / 100) - base : 0;
    return {
      horas,
      valorHora: valorHoraProLabore + valorHoraFixos,
      diretos,
      base,
      precos,
      preco,
      partes,
      precoAtual,
      lucroAtual,
      margemAtual: precoAtual > 0 ? (lucroAtual / precoAtual) * 100 : 0,
      precoPorHora: horas > 0 ? preco / horas : 0,
    };
  }, [entradas, totalFixos, impostoPct, equipamentosPct, faixa]);

  async function copiarResumo() {
    const texto = [
      `Orçamento ${entradas.tipo}`,
      `Valor: ${formatarMoeda(calculo.preco)}`,
      `Sinal para reservar a data (30%): ${formatarMoeda(calculo.preco * 0.3)}`,
      `Restante: ${formatarMoeda(calculo.preco * 0.7)} até a data do evento`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1800);
    } catch { /* área de transferência indisponível */ }
  }

  const arredondar = (valor: number) => Math.max(0, Math.round(valor / 10) * 10);
  const pacotesBase = [
    { nome: 'Essencial', valor: arredondar(calculo.precos.sugerido), descricao: 'O básico do trabalho, com entrega padrão.', destaque: false },
    { nome: 'Completo', valor: arredondar(calculo.precos.sugerido * 1.35), descricao: 'Mais tempo, mais fotos ou vídeo e entrega prioritária.', destaque: true },
    { nome: 'Premium', valor: arredondar(Math.max(calculo.precos.premium, calculo.precos.sugerido * 1.8)), descricao: 'Experiência completa, com todos os extras.', destaque: false },
  ];
  const indiceTicket = ticketMedio > 0
    ? pacotesBase.reduce((melhor, item, indice) => (Math.abs(item.valor - ticketMedio) < Math.abs(pacotesBase[melhor].valor - ticketMedio) ? indice : melhor), 0)
    : -1;
  const pacotes = pacotesBase.map((item, indice) => ({ ...item, proximoTicket: indice === indiceTicket }));

  const faixas = [
    { id: 'minimo' as const, rotulo: 'Mínimo', detalhe: 'Paga tudo, sem lucro' },
    { id: 'sugerido' as const, rotulo: 'Sugerido', detalhe: `Lucro de ${numero(entradas.margem)}%` },
    { id: 'premium' as const, rotulo: 'Premium', detalhe: `Lucro de ${numero(entradas.margem) + 15}%` },
  ];
  const abaixoDoMinimo = calculo.precoAtual > 0 && calculo.precoAtual < calculo.precos.minimo;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-5">
        <section className="obs-card rounded-2xl border p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300"><Clock3 className="h-5 w-5" /></span>
            <div>
              <h2 className="font-semibold text-white">1. Quanto tempo o trabalho leva</h2>
              <p className="mt-1 text-xs text-zinc-400">Escolha um tipo para preencher horas típicas e ajuste do seu jeito. Edição costuma ser a parte mais esquecida no preço.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.tipo}
                type="button"
                onClick={() => aplicarPreset(preset)}
                className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition ${entradas.tipo === preset.tipo ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' : 'border-white/[0.1] text-zinc-300 hover:bg-white/[0.05]'}`}
              >
                {preset.tipo}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <CampoNumero rotulo="Captação (fotografar/filmar)" valor={entradas.horasCaptacao} onChange={alterar('horasCaptacao')} sufixo="h" passo="0.5" />
            <CampoNumero rotulo="Edição e tratamento" valor={entradas.horasEdicao} onChange={alterar('horasEdicao')} sufixo="h" passo="0.5" />
            <CampoNumero rotulo="Reuniões, briefing e deslocamento" valor={entradas.horasExtras} onChange={alterar('horasExtras')} sufixo="h" passo="0.5" />
          </div>
        </section>

        <section className="obs-card rounded-2xl border p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/10 text-gold-text"><Wallet className="h-5 w-5" /></span>
            <div>
              <h2 className="font-semibold text-white">2. Quanto vale a sua hora</h2>
              <p className="mt-1 text-xs text-zinc-400">A produtora precisa pagar o seu salário e as contas fixas todo mês, tendo trabalho ou não.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <CampoNumero rotulo="Quanto você quer tirar por mês" valor={entradas.proLabore} onChange={alterar('proLabore')} prefixo="R$" passo="50" ajuda="Seu pró-labore, o salário que vai para a conta pessoal." />
            <CampoNumero rotulo="Horas de trabalho por mês" valor={entradas.horasMes} onChange={alterar('horasMes')} sufixo="h" ajuda="Conte só horas produtivas. 120h é cerca de 6h por dia útil." />
          </div>
          <div className="mt-4 grid gap-2 rounded-xl border border-white/[0.06] bg-black/25 p-3 text-xs sm:grid-cols-3">
            <p className="text-zinc-400">Custos fixos cadastrados<strong className="mt-0.5 block text-sm text-zinc-100">{formatarMoeda(totalFixos)}/mês</strong></p>
            <p className="text-zinc-400">Custo da sua hora<strong className="mt-0.5 block text-sm text-emerald-300">{formatarMoeda(calculo.valorHora)}</strong></p>
            <p className="text-zinc-400">Horas neste trabalho<strong className="mt-0.5 block text-sm text-zinc-100">{calculo.horas.toLocaleString('pt-BR')}h</strong></p>
          </div>
        </section>

        <section className="obs-card rounded-2xl border p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-zinc-200"><Calculator className="h-5 w-5" /></span>
            <div>
              <h2 className="font-semibold text-white">3. Custos diretos e percentuais</h2>
              <p className="mt-1 text-xs text-zinc-400">O que sai do bolso só por causa deste trabalho, e o que sai de todo recebimento.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <CampoNumero rotulo="Freelas e assistentes" valor={entradas.freelas} onChange={alterar('freelas')} prefixo="R$" passo="10" />
            <CampoNumero rotulo="Aluguel de equipamento" valor={entradas.aluguel} onChange={alterar('aluguel')} prefixo="R$" passo="10" />
            <CampoNumero rotulo="Deslocamento" valor={entradas.deslocamento} onChange={alterar('deslocamento')} prefixo="R$" passo="10" />
            <CampoNumero rotulo="Alimentação / viagem" valor={entradas.alimentacao} onChange={alterar('alimentacao')} prefixo="R$" passo="10" />
            <CampoNumero rotulo="Outros (álbum, impressões, trilha)" valor={entradas.outros} onChange={alterar('outros')} prefixo="R$" passo="10" />
            <CampoNumero rotulo="Taxa da maquininha / cartão" valor={entradas.taxaCartao} onChange={alterar('taxaCartao')} sufixo="%" passo="0.1" />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block space-y-1.5">
              <span className="flex items-center justify-between text-xs font-medium text-zinc-300">Lucro da produtora <strong className="text-emerald-300">{numero(entradas.margem)}%</strong></span>
              <input type="range" min="0" max="50" step="1" value={numero(entradas.margem)} onChange={(evento) => alterar('margem')(evento.target.value)} className="w-full accent-emerald-500" aria-label="Lucro da produtora" />
              <span className="block text-[11px] text-zinc-500">O lucro é da empresa, separado do seu salário. Ele paga crescimento e meses fracos.</span>
            </label>
            <div className="flex flex-wrap gap-2 text-[11px] text-zinc-400">
              <span className="rounded-full border border-white/[0.08] px-2.5 py-1">Imposto {impostoPct}%{configuracoes.regime_tributario === 'mei' ? ' (MEI: DAS já está nos fixos)' : ''}</span>
              <span className="rounded-full border border-white/[0.08] px-2.5 py-1">Equipamentos {equipamentosPct}%</span>
            </div>
          </div>
        </section>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <section className="obs-hero overflow-hidden rounded-2xl p-5 sm:p-6">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300"><Sparkles className="h-3.5 w-3.5" /> Preço para {entradas.tipo}</p>
          <div role="tablist" className="relative mt-4 grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-black/30 p-1">
            {faixas.map((item) => (
              <button key={item.id} type="button" role="tab" aria-selected={faixa === item.id} onClick={() => setFaixa(item.id)} className={`relative min-h-12 rounded-lg px-2 text-center transition-colors ${faixa === item.id ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'}`}>
                {faixa === item.id && <SlidingTabIndicator layoutId="precificacao-faixa" className="rounded-lg bg-emerald-400 shadow-[0_0_20px_-6px_rgba(16,185,129,0.9)]" />}
                <span className="relative block text-xs font-bold">{item.rotulo}</span>
                <span className={`relative block text-[10px] ${faixa === item.id ? 'text-zinc-900/80' : 'text-zinc-500'}`}>{item.detalhe}</span>
              </button>
            ))}
          </div>
          <AnimatedCurrency value={calculo.preco} className="mt-5 block text-4xl font-bold tracking-tight text-white sm:text-[44px]" />
          <p className="mt-1 text-xs text-zinc-400">
            {formatarMoeda(calculo.precoPorHora)} por hora trabalhada · sinal de 30%: <strong className="text-zinc-200">{formatarMoeda(calculo.preco * 0.3)}</strong>
          </p>

          <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-white/[0.05]" aria-hidden="true">
            {calculo.partes.filter((parte) => parte.valor > 0).map((parte) => (
              <motion.span
                key={parte.nome}
                className={`h-full ${parte.cor}`}
                initial={false}
                animate={{ width: `${calculo.preco > 0 ? (parte.valor / calculo.preco) * 100 : 0}%` }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
              />
            ))}
          </div>
          <ul className="mt-3 space-y-1.5 text-xs">
            {calculo.partes.filter((parte) => parte.valor > 0).map((parte) => (
              <li key={parte.nome} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-zinc-400"><i className={`h-2 w-2 rounded-full ${parte.cor}`} />{parte.nome}</span>
                <span className={`tabular-nums font-semibold ${parte.texto}`}>{formatarMoeda(parte.valor)}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => onSimularDivisao(calculo.preco)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 text-sm font-semibold text-zinc-950 shadow-[0_10px_30px_-12px_rgba(16,185,129,0.8)] transition hover:bg-emerald-400 active:scale-[0.98]">
              Ver divisão <ArrowRight className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => void copiarResumo()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-3 text-sm font-semibold text-zinc-200 transition hover:bg-white/[0.06] active:scale-[0.98]">
              {copiado ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}{copiado ? 'Copiado' : 'Copiar orçamento'}
            </button>
          </div>
        </section>

        <section className="obs-card rounded-2xl border p-5">
          <h3 className="text-sm font-semibold text-white">Pacotes para oferecer ao cliente</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">Oferecer 3 opções ajuda o cliente a escolher o do meio. Montados a partir do preço sugerido; ajuste o que cada pacote inclui.</p>
          <ul className="mt-3 space-y-2">
            {pacotes.map((pacote) => (
              <li key={pacote.nome} className={`rounded-xl border p-3 ${pacote.destaque ? 'border-emerald-400/40 bg-emerald-500/[0.07]' : 'border-white/[0.08] bg-white/[0.02]'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">{pacote.nome}{pacote.destaque && <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">Mais vendido</span>}{pacote.proximoTicket && <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">Perto do seu ticket médio</span>}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">{pacote.descricao}</p>
                  </div>
                  <strong className="shrink-0 text-base tabular-nums text-white">{formatarMoeda(pacote.valor)}</strong>
                </div>
                {onUsarPreco && (
                  <button type="button" onClick={() => onUsarPreco(pacote.valor, entradas.tipo)} className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] px-3 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.06] active:scale-[0.98]">
                    Usar este preço no contrato <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="obs-card rounded-2xl border p-5">
          <h3 className="text-sm font-semibold text-white">Compare com o que você cobra</h3>
          <div className="mt-3">
            <CampoNumero rotulo="Quanto você cobra hoje por este trabalho" valor={entradas.precoAtual} onChange={alterar('precoAtual')} prefixo="R$" passo="50" />
          </div>
          {calculo.precoAtual > 0 ? (
            <div className={`mt-3 rounded-xl border p-3 text-xs leading-relaxed ${abaixoDoMinimo ? 'border-rose-500/30 bg-rose-500/[0.07] text-rose-200' : 'border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-100'}`}>
              {abaixoDoMinimo
                ? <>Esse valor está <strong>{formatarMoeda(calculo.precos.minimo - calculo.precoAtual)}</strong> abaixo do mínimo. A produtora paga para trabalhar: sobra {formatarMoeda(calculo.lucroAtual)} depois de pagar seu tempo e os custos.</>
                : <>Depois de pagar seu tempo, custos e reservas, sobram <strong>{formatarMoeda(calculo.lucroAtual)}</strong> de lucro para a produtora ({calculo.margemAtual.toFixed(0)}% do valor).</>}
            </div>
          ) : (
            <p className="mt-3 flex items-start gap-2 text-[11px] text-zinc-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Digite seu preço atual para ver se ele cobre seu tempo e seus custos.</p>
          )}
          {ticketMedio > 0 && (
            <p className="mt-3 text-[11px] text-zinc-400">Seu ticket médio nos contratos: <strong className="text-zinc-200">{formatarMoeda(ticketMedio)}</strong>.</p>
          )}
        </section>
      </aside>
    </div>
  );
}
