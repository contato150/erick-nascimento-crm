'use client';

import { useCallback, useEffect, useState } from 'react';
import { BellRing, ChevronDown, Loader2, MessageCircle, Send, Smartphone, X } from 'lucide-react';
import { ObsidianSheet } from '@/components/ui/MotionPrimitives';
import { mascararTelefone, normalizarTelefoneBr } from '@/lib/documento-cliente';
import { ativarPush, iphoneForaDaTelaInicial, pushAtivoNesteAparelho, pushSuportado } from '@/lib/push-cliente';

// Janela "Lembretes no celular" da Agenda: escolhe o número que recebe os avisos pelo WhatsApp,
// quanto tempo antes avisar, os resumos de manhã e de noite, e liga o aviso do CRM neste aparelho.

type Config = {
  ativo: boolean;
  telefone: string | null;
  antecedencias: number[];
  resumo_noite: boolean;
  hora_noite: number;
  resumo_manha: boolean;
  hora_manha: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  telefoneSugerido?: string | null;
  onNotificar?: (mensagem: string, erro?: boolean) => void;
};

const OPCOES_ANTES: Array<{ minutos: number; rotulo: string }> = [
  { minutos: 1440, rotulo: '1 dia antes' },
  { minutos: 180, rotulo: '3 horas' },
  { minutos: 120, rotulo: '2 horas' },
  { minutos: 60, rotulo: '1 hora' },
  { minutos: 30, rotulo: '30 min' },
  { minutos: 15, rotulo: '15 min' },
];

const HORAS = Array.from({ length: 24 }, (_, h) => h);
const PADRAO: Config = { ativo: false, telefone: null, antecedencias: [120, 60], resumo_noite: true, hora_noite: 20, resumo_manha: true, hora_manha: 7 };

function Chave({ ligado, onMudar, rotulo, id }: { ligado: boolean; onMudar: (v: boolean) => void; rotulo: string; id: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      onClick={() => onMudar(!ligado)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition ${ligado ? 'border-primaria bg-primaria' : 'border-linha bg-superficie-suave'}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${ligado ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

function ConteudoLembretes({ onClose, telefoneSugerido, onNotificar }: Omit<Props, 'open'>) {
  const [carregando, setCarregando] = useState(true);
  const [config, setConfig] = useState<Config>(PADRAO);
  const [telefone, setTelefone] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [tabelaExiste, setTabelaExiste] = useState(true);
  const [whatsappServidor, setWhatsappServidor] = useState(true);
  const [pushServidor, setPushServidor] = useState(false);
  const [statusWhatsapp, setStatusWhatsapp] = useState<{ conectado: boolean; numero: string | null } | null>(null);
  const [pushAqui, setPushAqui] = useState(false);
  const [ativandoPush, setAtivandoPush] = useState(false);
  const [ajudaGoogle, setAjudaGoogle] = useState(false);

  // Monta de novo a cada abertura (estado limpo); o primeiro setState só vem depois da rede.
  const carregar = useCallback(async () => {
    try {
      const [respConfig, respQr] = await Promise.all([
        fetch('/api/lembretes-agenda', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
        fetch('/api/whatsapp/qr', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
      ]);
      if (respConfig?.ok) {
        const c = { ...PADRAO, ...respConfig.config } as Config;
        setConfig(c);
        setTelefone(mascararTelefone(c.telefone || (respConfig.salvo ? '' : telefoneSugerido || '')));
        setTabelaExiste(respConfig.tabelaExiste !== false);
        setWhatsappServidor(Boolean(respConfig.whatsappDisponivel));
        setPushServidor(Boolean(respConfig.pushDisponivel));
      } else {
        setErro(respConfig?.error || 'Não foi possível carregar os lembretes.');
      }
      const estado = respQr?.estado as { status?: string; numero?: string | null } | null | undefined;
      setStatusWhatsapp(respQr?.ok ? { conectado: estado?.status === 'conectado', numero: estado?.numero || null } : null);
      setPushAqui(await pushAtivoNesteAparelho());
    } finally {
      setCarregando(false);
    }
  }, [telefoneSugerido]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const digitos = normalizarTelefoneBr(telefone);
  const telefoneValido = digitos.length === 10 || digitos.length === 11;
  const mesmoNumeroDoCrm = Boolean(statusWhatsapp?.numero && telefoneValido && normalizarTelefoneBr(statusWhatsapp.numero) === digitos);
  const faltando: string[] = [];
  if (config.ativo && !telefoneValido) faltando.push('o número que recebe');
  if (config.ativo && !config.antecedencias.length && !config.resumo_manha && !config.resumo_noite) faltando.push('pelo menos um tipo de aviso');

  const alternarAntes = (minutos: number) => {
    setConfig((atual) => ({
      ...atual,
      antecedencias: atual.antecedencias.includes(minutos)
        ? atual.antecedencias.filter((m) => m !== minutos)
        : [...atual.antecedencias, minutos].sort((a, b) => b - a),
    }));
  };

  const salvar = async (fechar = true) => {
    if (faltando.length) return false;
    setSalvando(true);
    setErro('');
    try {
      const resposta = await fetch('/api/lembretes-agenda', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...config, telefone: telefoneValido ? digitos : null }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok || !dados.ok) {
        setErro(dados.error || 'Não foi possível salvar.');
        return false;
      }
      if (fechar) {
        onNotificar?.(config.ativo ? '🔔 Lembretes da agenda ligados.' : 'Lembretes da agenda desligados.');
        onClose();
      }
      return true;
    } finally {
      setSalvando(false);
    }
  };

  const testar = async () => {
    setAviso('');
    setErro('');
    if (!telefoneValido) {
      setErro('Informe o número que vai receber antes de testar.');
      return;
    }
    setTestando(true);
    try {
      if (!(await salvar(false))) return;
      const resposta = await fetch('/api/lembretes-agenda', { method: 'POST' });
      const dados = await resposta.json().catch(() => ({}));
      const partes: string[] = [];
      if (dados.whatsapp) partes.push('mensagem enviada pelo WhatsApp');
      if (dados.push) partes.push('aviso enviado para os aparelhos com o aviso ligado');
      if (partes.length) setAviso(`Pronto: ${partes.join(' e ')}. Confira o celular.`);
      if (dados.erro) setErro(dados.erro);
      if (!partes.length && !dados.erro) setErro('Não foi possível enviar o teste.');
    } finally {
      setTestando(false);
    }
  };

  const ligarPushAqui = async () => {
    setAtivandoPush(true);
    setErro('');
    try {
      const ok = await ativarPush();
      setPushAqui(ok);
      if (!ok) {
        setErro(iphoneForaDaTelaInicial()
          ? 'No iPhone, adicione o CRM à Tela de Início (Compartilhar › Adicionar à Tela de Início), abra por lá e toque aqui de novo.'
          : 'O aviso não foi ligado. Verifique se o navegador permite notificações deste site.');
      }
    } finally {
      setAtivandoPush(false);
    }
  };

  return (
        <>
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-linha px-4 py-4 sm:px-6">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primaria text-texto-sobre-primaria"><BellRing className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h3 id="lembretes-agenda-titulo" className="text-lg font-bold">Lembretes no celular</h3>
                <p className="text-xs text-texto-suave">O CRM te avisa no WhatsApp antes de cada compromisso e manda o resumo do dia.</p>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
            {carregando ? (
              <p className="flex items-center gap-2 py-8 text-sm text-texto-suave"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p>
            ) : (
              <>
                {!tabelaExiste && (
                  <p className="rounded-xl border border-alerta/40 bg-superficie p-3 text-sm text-alerta">Falta rodar o SQL dos lembretes no Supabase. Sem ele, nada é salvo.</p>
                )}

                {/* 1. Liga/desliga + número */}
                <section className="space-y-3 rounded-2xl border border-linha bg-superficie p-4">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="lembretes-ativo" className="flex items-center gap-2 text-sm font-bold"><MessageCircle className="h-4 w-4 text-sucesso" />Receber pelo WhatsApp</label>
                    <Chave id="lembretes-ativo" ligado={config.ativo} onMudar={(v) => setConfig({ ...config, ativo: v })} rotulo="Receber lembretes pelo WhatsApp" />
                  </div>
                  <div>
                    <label htmlFor="lembretes-telefone" className="text-xs font-semibold text-texto-suave">
                      Número que recebe os lembretes{config.ativo && <span className="text-alerta"> *</span>}
                    </label>
                    <input
                      id="lembretes-telefone"
                      type="tel"
                      inputMode="tel"
                      value={telefone}
                      onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
                      placeholder="(82) 99999-9999"
                      className={`mt-1 min-h-11 w-full rounded-xl border bg-superficie-suave px-3 text-base text-texto focus:border-primaria/70 focus:outline-none sm:text-sm ${config.ativo && !telefoneValido ? 'border-alerta' : 'border-linha'}`}
                    />
                    <p className="mt-1 text-xs text-texto-suave">A mensagem sai do WhatsApp conectado no CRM (Integrações) para este número.</p>
                  </div>
                  {mesmoNumeroDoCrm && (
                    <p className="rounded-xl border border-aviso/40 bg-superficie-suave p-3 text-xs text-aviso">
                      Este é o mesmo número conectado ao CRM. A mensagem chega no seu chat “Você”, mas o WhatsApp não toca para mensagens de você para você. Ligue também o <strong>aviso neste celular</strong> logo abaixo para ouvir o lembrete.
                    </p>
                  )}
                  {statusWhatsapp && !statusWhatsapp.conectado && (
                    <p className="rounded-xl border border-alerta/40 bg-superficie-suave p-3 text-xs text-alerta">O WhatsApp do CRM está desconectado agora. Conecte em Integrações › Conectar WhatsApp para os lembretes saírem.</p>
                  )}
                  {!whatsappServidor && (
                    <p className="rounded-xl border border-alerta/40 bg-superficie-suave p-3 text-xs text-alerta">O WhatsApp por QR Code não está ligado no servidor. Os lembretes saem só como aviso no celular.</p>
                  )}
                </section>

                {/* 2. Quando avisar */}
                <section className="space-y-3 rounded-2xl border border-linha bg-superficie p-4">
                  <p className="text-sm font-bold">Avisar antes de cada compromisso</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Quanto tempo antes avisar">
                    {OPCOES_ANTES.map((op) => {
                      const ativo = config.antecedencias.includes(op.minutos);
                      return (
                        <button
                          key={op.minutos}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() => alternarAntes(op.minutos)}
                          className={`min-h-10 rounded-full border px-3.5 text-sm font-semibold transition ${ativo ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha text-texto-suave hover:text-texto'}`}
                        >
                          {op.rotulo}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-texto-suave">Vale para compromissos com horário. Eventos de dia inteiro (ex.: “Leitura”) entram só nos resumos.</p>
                </section>

                {/* 3. Resumos */}
                <section className="space-y-3 rounded-2xl border border-linha bg-superficie p-4">
                  <p className="text-sm font-bold">Resumo do dia</p>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="lembretes-noite" className="min-w-0 text-sm">🌙 À noite: “Amanhã você tem…”</label>
                    <div className="flex shrink-0 items-center gap-2">
                      <select aria-label="Hora do resumo da noite" value={config.hora_noite} disabled={!config.resumo_noite} onChange={(e) => setConfig({ ...config, hora_noite: Number(e.target.value) })} className="min-h-10 rounded-lg border border-linha bg-superficie-suave px-2 text-sm disabled:opacity-50">
                        {HORAS.filter((h) => h >= 16).map((h) => <option key={h} value={h}>{h}h</option>)}
                      </select>
                      <Chave id="lembretes-noite" ligado={config.resumo_noite} onMudar={(v) => setConfig({ ...config, resumo_noite: v })} rotulo="Resumo da noite" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="lembretes-manha" className="min-w-0 text-sm">☀️ De manhã: “Hoje você tem…”</label>
                    <div className="flex shrink-0 items-center gap-2">
                      <select aria-label="Hora do resumo da manhã" value={config.hora_manha} disabled={!config.resumo_manha} onChange={(e) => setConfig({ ...config, hora_manha: Number(e.target.value) })} className="min-h-10 rounded-lg border border-linha bg-superficie-suave px-2 text-sm disabled:opacity-50">
                        {HORAS.filter((h) => h >= 4 && h <= 11).map((h) => <option key={h} value={h}>{h}h</option>)}
                      </select>
                      <Chave id="lembretes-manha" ligado={config.resumo_manha} onMudar={(v) => setConfig({ ...config, resumo_manha: v })} rotulo="Resumo da manhã" />
                    </div>
                  </div>
                  <p className="text-xs text-texto-suave">Só chega quando há compromisso com horário no dia.</p>
                </section>

                {/* 4. Aviso do CRM neste aparelho */}
                {pushServidor && pushSuportado() && (
                  <section className="space-y-2 rounded-2xl border border-linha bg-superficie p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="flex items-center gap-2 text-sm font-bold"><Smartphone className="h-4 w-4 text-sucesso" />Aviso neste celular</p>
                      {pushAqui ? (
                        <span className="rounded-full border border-sucesso/50 px-2.5 py-1 text-xs font-semibold text-sucesso">Ligado</span>
                      ) : (
                        <button type="button" onClick={() => void ligarPushAqui()} disabled={ativandoPush} className="min-h-10 rounded-xl border border-primaria px-3 text-sm font-semibold text-sucesso disabled:opacity-50">
                          {ativandoPush ? 'Ligando…' : 'Ligar aqui'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-texto-suave">Toca como notificação do CRM, mesmo com ele fechado. Ligue em cada aparelho que quiser receber.{iphoneForaDaTelaInicial() ? ' No iPhone, primeiro adicione o CRM à Tela de Início (Compartilhar › Adicionar à Tela de Início) e abra por lá.' : ''}</p>
                  </section>
                )}

                {/* Ajuda: Google Agenda */}
                <section className="rounded-2xl border border-linha bg-superficie">
                  <button type="button" onClick={() => setAjudaGoogle(!ajudaGoogle)} aria-expanded={ajudaGoogle} className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-left text-sm font-semibold">
                    Por que o Google Agenda não me avisa?
                    <ChevronDown className={`h-4 w-4 shrink-0 transition ${ajudaGoogle ? 'rotate-180' : ''}`} />
                  </button>
                  {ajudaGoogle && (
                    <ol className="list-decimal space-y-1.5 px-4 pb-4 pl-8 text-xs text-texto-suave">
                      <li>Os eventos criados pelo CRM já vão com aviso 1 dia antes e 2 horas antes. Os seus eventos do Google usam o padrão da sua conta (30 min antes).</li>
                      <li>No celular, abra o app <strong>Google Agenda</strong> e confira se a conta ligada ao CRM está lá e marcada (menu ☰).</li>
                      <li>No app: ☰ › Configurações › Geral › Notificações: deixe ligado “Notificar neste dispositivo”.</li>
                      <li>Nas configurações do celular › Notificações › Google Agenda: permita notificações (no iPhone, também “Alertas” e “Sons”).</li>
                      <li>Eventos de dia inteiro só avisam na véspera ou no dia (por padrão, às 9h), não 1 hora antes.</li>
                      <li>Modo Foco / Não perturbe e economia de bateria escondem os avisos.</li>
                    </ol>
                  )}
                </section>

                {aviso && <p className="rounded-xl border border-sucesso/50 bg-superficie p-3 text-sm text-sucesso">{aviso}</p>}
                {erro && <p className="rounded-xl border border-alerta/40 bg-superficie p-3 text-sm text-alerta">{erro}</p>}
              </>
            )}
          </div>

          <footer className="shrink-0 space-y-2 border-t border-linha px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            {config.ativo && <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => void testar()} disabled={carregando || testando || salvando || !telefoneValido} title={!telefoneValido ? 'Informe o número que recebe' : undefined} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-linha px-3.5 text-sm font-semibold disabled:opacity-50">
                {testando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Testar
              </button>
              <button type="button" onClick={() => void salvar()} disabled={carregando || salvando || faltando.length > 0} className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria disabled:opacity-50">
                {salvando ? 'Salvando…' : faltando.length ? `Falta ${faltando.join(' e ')}` : 'Salvar'}
              </button>
            </div>
          </footer>
        </>
  );
}

export default function LembretesAgenda({ open, onClose, telefoneSugerido, onNotificar }: Props) {
  return (
    <ObsidianSheet open={open} onClose={onClose} as="div" className="max-w-lg" labelledBy="lembretes-agenda-titulo">
      {open && <ConteudoLembretes onClose={onClose} telefoneSugerido={telefoneSugerido} onNotificar={onNotificar} />}
    </ObsidianSheet>
  );
}
