'use client';

import {
  ArrowRight,
  Banknote,
  BookOpen,
  Camera,
  CircleDollarSign,
  Play,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type {
  CustoFixoMensal,
  DestinoTransbordoFixos,
  RegimeTributario,
} from '@/lib/crm-service';
import { formatarMoeda } from '@/lib/crm-format';

// Cole aqui o link público do vídeo no YouTube para ativar o player.
const YOUTUBE_GUIA_URL = '';
const EXEMPLO_FATURAMENTO = 1000;
const DAS_MEI_SERVICOS_2026 = 86.05;

interface GuiaCaixaAudiovisualProps {
  pctEquipamentos: number;
  pctCaixaLivre: number;
  pctProLabore: number;
  aliquotaImposto: number;
  regimeTributario: RegimeTributario;
  custosFixosMensais: CustoFixoMensal[];
  pctFixosAtivo: number;
  destinoTransbordoFixos: DestinoTransbordoFixos;
  onIrParaSimulador: () => void;
}

interface PoteGuia {
  titulo: string;
  percentual: string;
  valor: number;
  descricao: string;
  cor: string;
  fundo: string;
  icone: typeof Wallet;
}

function percentualOuPadrao(valor: number, padrao: number) {
  return Number.isFinite(valor) && valor >= 0 ? valor : padrao;
}

export function extrairYoutubeEmbedUrl(url: string) {
  const link = url.trim();
  if (!link) return '';

  try {
    const urlComProtocolo = /^[a-z][a-z\d+.-]*:\/\//i.test(link) ? link : `https://${link}`;
    const parsed = new URL(urlComProtocolo);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let id = '';

    if (host === 'youtu.be') {
      id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v') || '';
      } else {
        id = parsed.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]+)/)?.[1] || '';
      }
    }

    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return '';
    return `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
  } catch {
    return '';
  }
}

export default function GuiaCaixaAudiovisual({
  pctEquipamentos,
  pctCaixaLivre,
  pctProLabore,
  aliquotaImposto,
  regimeTributario,
  custosFixosMensais,
  pctFixosAtivo,
  destinoTransbordoFixos,
  onIrParaSimulador,
}: GuiaCaixaAudiovisualProps) {
  const equipamentos = percentualOuPadrao(pctEquipamentos, 15);
  const caixaLivre = percentualOuPadrao(pctCaixaLivre, 15);
  const proLabore = percentualOuPadrao(pctProLabore, 50);
  const aliquota = percentualOuPadrao(aliquotaImposto, 6);
  const totalCustosFixos = custosFixosMensais.reduce((total, custo) => total + Math.max(0, Number(custo.valor) || 0), 0);
  const percentualFixos = percentualOuPadrao(pctFixosAtivo, 0);
  const valorFixos = EXEMPLO_FATURAMENTO * percentualFixos / 100;
  const imposto = regimeTributario === 'mei'
    ? 0
    : Math.max(0, EXEMPLO_FATURAMENTO - valorFixos) * aliquota / 100;
  const saldoParaPotes = Math.max(0, EXEMPLO_FATURAMENTO - valorFixos - imposto);
  const somaPesos = equipamentos + caixaLivre + proLabore;
  const pesos = somaPesos > 0 ? [equipamentos, caixaLivre, proLabore] : [0, 0, 1];
  const somaPesosEfetiva = pesos.reduce((total, peso) => total + peso, 0);
  const valoresPotes = pesos.map((peso) => saldoParaPotes * peso / somaPesosEfetiva);
  const temDasMei = custosFixosMensais.some((custo) => custo.nome.toLocaleLowerCase('pt-BR').includes('das-mei'));
  const pots = [
    {
      titulo: 'Seu Pró-Labore',
      percentual: `${proLabore}% do saldo · ${(EXEMPLO_FATURAMENTO > 0 ? valoresPotes[2] / EXEMPLO_FATURAMENTO * 100 : 0).toFixed(1)}% do bruto`,
      valor: valoresPotes[2],
      descricao: 'Seu salário limpo. É o dinheiro que vai para sua vida pessoal sem culpa.',
      cor: 'text-emerald-300',
      fundo: 'bg-emerald-500/10',
      icone: Wallet,
    },
    {
      titulo: 'Equipamentos & Manutenção',
      percentual: `${equipamentos}% do saldo · ${(EXEMPLO_FATURAMENTO > 0 ? valoresPotes[0] / EXEMPLO_FATURAMENTO * 100 : 0).toFixed(1)}% do bruto`,
      valor: valoresPotes[0],
      descricao: 'Limpeza de sensor, troca de obturador, baterias, cartões SD/SSDs, seguro e fundo para trocar câmera ou lente sem se endividar.',
      cor: 'text-cyan-300',
      fundo: 'bg-cyan-500/10',
      icone: Camera,
    },
    {
      titulo: 'Caixa de Apoio / Reserva',
      percentual: `${caixaLivre}% do saldo · ${(EXEMPLO_FATURAMENTO > 0 ? valoresPotes[1] / EXEMPLO_FATURAMENTO * 100 : 0).toFixed(1)}% do bruto`,
      valor: valoresPotes[1],
      descricao: 'Colchão para meses mais fracos, capital de giro, marketing e contratação de freelas.',
      cor: 'text-violet-300',
      fundo: 'bg-violet-500/10',
      icone: ShieldCheck,
    },
    {
      titulo: 'Custos Fixos (MEI + Softwares)',
      percentual: `${percentualFixos.toFixed(1)}% aplicado`,
      valor: valorFixos,
      descricao: `Custos cadastrados somam ${formatarMoeda(totalCustosFixos)}/mês. Após quitar 100%, o excedente transborda para ${destinoTransbordoFixos === 'caixa_livre' ? 'Caixa Livre' : 'Equipamentos & Manutenção'}.`,
      cor: 'text-sky-300',
      fundo: 'bg-sky-500/10',
      icone: CircleDollarSign,
    },
    {
      titulo: 'Provisão de Impostos (MEI ou Simples %)',
      percentual: regimeTributario === 'mei' ? 'Incluído nos fixos' : `${aliquota}% do saldo`,
      valor: imposto,
      descricao: regimeTributario === 'mei'
        ? `Sem provisão percentual duplicada. DAS-MEI de referência: ${formatarMoeda(DAS_MEI_SERVICOS_2026)} mensais${temDasMei ? ', incluído nos custos fixos cadastrados.' : '; cadastre-o no card de custos fixos.'}`
        : `Reserva intocável para o DAS: provisão de ${aliquota}% sobre o faturamento recebido.`,
      cor: 'text-amber-300',
      fundo: 'bg-amber-500/10',
      icone: Banknote,
    },
  ] satisfies PoteGuia[];
  const embedUrl = extrairYoutubeEmbedUrl(YOUTUBE_GUIA_URL);
  const videoConfigurado = YOUTUBE_GUIA_URL.trim().length > 0 && embedUrl.length > 0;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border border-slate-700/70 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/50 p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <BookOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">Guia da produtora</p>
            <h1 className="mt-1 text-xl font-bold text-white sm:text-2xl">Método dos Potes Audiovisual</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
              Um jeito simples de organizar cada recebimento, proteger a empresa e deixar seu salário previsível.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Assista: Como organizar o caixa da sua produtora em 3 minutos
          </h2>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Aula Rápida</span>
        </div>
        {videoConfigurado ? (
          <div className="aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
            <iframe
              src={embedUrl}
              title="Como organizar o caixa da sua produtora em 3 minutos"
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-6 text-center shadow-inner">
            <div className="absolute inset-0 opacity-30" aria-hidden="true">
              <div className="absolute -left-10 top-0 h-40 w-40 rounded-full bg-emerald-500/20 blur-3xl" />
              <div className="absolute -right-10 bottom-0 h-40 w-40 rounded-full bg-cyan-500/20 blur-3xl" />
            </div>
            <div className="relative max-w-lg">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/10 text-emerald-300 shadow-lg">
                <Play className="ml-1 h-6 w-6 fill-current" />
              </span>
              <p className="text-sm font-semibold leading-relaxed text-white sm:text-base">
                {YOUTUBE_GUIA_URL.trim()
                  ? 'Não foi possível reconhecer o link do YouTube. Confira o endereço colado em YOUTUBE_GUIA_URL.'
                  : 'Vídeo explicativo em breve — cole o link do YouTube em YOUTUBE_GUIA_URL para ativar'}
              </p>
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">Na prática</p>
          <h2 className="mt-1 text-lg font-bold text-white sm:text-xl">Como dividir cada trabalho</h2>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          <PassoCard
            numero="1"
            titulo="Regra de Ouro"
            texto="Caiu o Pix do cliente? Não misture com sua conta pessoal. O valor do job pertence primeiro à produtora."
          />
          <PassoCard
            numero="2"
            titulo="Separe nos Potes"
            texto="Separe primeiro a contribuição automática dos custos fixos; depois distribua o saldo nos demais potes usando as Caixinhas/Cofrinhos do seu banco."
          />
          <PassoCard
            numero="3"
            titulo="Pague seu Pró-Labore"
            texto="Transfira apenas a sua fatia de Pró-Labore para sua conta pessoal. Assim seu salário fica previsível e a empresa nunca quebra."
          />
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">Exemplo prático</p>
            <h2 className="mt-1 text-lg font-bold text-white sm:text-xl">Mapa completo dos potes</h2>
          </div>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300">
            Base: {formatarMoeda(EXEMPLO_FATURAMENTO)}
          </span>
        </div>
        <div className="mb-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <p className="text-sm font-semibold text-emerald-100">
            Modelo híbrido: {formatarMoeda(totalCustosFixos)} em custos fixos mensais representam {percentualFixos.toFixed(1)}% de cada trabalho.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            A contribuição quita MEI + softwares ao longo do mês. Quando o ponto de equilíbrio chega a 100%, a parcela de custos fixos dos próximos trabalhos é redirecionada para {destinoTransbordoFixos === 'caixa_livre' ? 'Caixa Livre' : 'Equipamentos & Manutenção'}.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pots.map((pote) => {
            const Icon = pote.icone;
            return (
              <article key={pote.titulo} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${pote.fundo} ${pote.cor}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className={`max-w-[68%] rounded-full px-2.5 py-1 text-right text-xs font-semibold leading-tight ${pote.fundo} ${pote.cor}`}>
                    {pote.percentual}
                  </span>
                </div>
                <h3 className="mt-4 font-bold text-white">{pote.titulo}</h3>
                <p className="mt-2 min-h-16 text-xs leading-relaxed text-slate-400">{pote.descricao}</p>
                <div className="mt-4 flex items-end justify-between gap-3 border-t border-slate-800 pt-3">
                  <span className="text-xs text-slate-500">Exemplo neste trabalho</span>
                  <strong className={`text-lg ${pote.cor}`}>{formatarMoeda(pote.valor)}</strong>
                </div>
              </article>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          Os valores ilustram a configuração atual. No MEI, o DAS mensal deve estar cadastrado nos custos fixos e não é cobrado novamente como percentual. A divisão nunca ultrapassa o valor disponível para os potes.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-300">
            <CircleDollarSign className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">Logística profissional</p>
            <h2 className="mt-1 text-lg font-bold text-white">Custo real e taxa de deslocamento são coisas diferentes</h2>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <article className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <h3 className="font-semibold text-white">Custo Real/km</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              É o valor interno do veículo por quilômetro: combustível, manutenção, pneus e desgaste. Separe esse custo mesmo quando o job está dentro do raio local isento.
            </p>
          </article>
          <article className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <h3 className="font-semibold text-white">Taxa de Deslocamento/km</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              É o valor apresentado ao cliente, geralmente maior que o custo real, para cobrir o veículo, o tempo em trânsito e o risco do deslocamento.
            </p>
          </article>
        </div>
        <p className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm leading-relaxed text-slate-300">
          Configure um <strong className="text-emerald-200">Raio Local Isento</strong>: nos jobs próximos, embuta a logística no preço do serviço e guarde o custo real internamente. Para distâncias maiores, orce como <strong className="text-white">“Logística / Taxa de Deslocamento”</strong> — não como “gasolina”.
        </p>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="font-bold text-white">Quer testar com o valor de um trabalho real?</h2>
          <p className="mt-1 text-sm text-slate-300">Simule o faturamento e veja quanto separar em cada pote.</p>
        </div>
        <button
          type="button"
          onClick={onIrParaSimulador}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
        >
          Testar no Simulador de Trabalho <ArrowRight className="h-4 w-4" />
        </button>
      </section>
    </div>
  );
}

function PassoCard({
  numero,
  titulo,
  texto,
}: {
  numero: string;
  titulo: string;
  texto: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-sm font-black text-slate-950">
          {numero}
        </span>
        <h3 className="font-bold text-white">{titulo}</h3>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-slate-300">{texto}</p>
    </article>
  );
}
