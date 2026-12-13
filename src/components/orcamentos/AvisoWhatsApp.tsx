'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BellRing, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { MensagemWhatsApp } from '@/lib/caixa-whatsapp';
import { contarFollowUpsVencidos } from '@/lib/funil-orcamentos';

// Avisa em qualquer aba do CRM quando chega mensagem nova de cliente no WhatsApp:
// toca um som, mostra um aviso na tela e, com a aba escondida, uma notificação do sistema.

type Props = {
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onAbrirWhatsApp: () => void;
};

const CHAVE_DISPENSADO = 'crm-aviso-whatsapp-dispensado';
const CHAVE_LEMBRETE_FOLLOWUP = 'crm-lembrete-followup-dia';
const semInscricao = () => () => {};

let contextoAudio: AudioContext | null = null;

function obterAudio() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  contextoAudio ??= new Ctor();
  return contextoAudio;
}

/** Dois toques curtos, parecido com o aviso do WhatsApp. */
function tocarSom() {
  const ctx = obterAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  const inicio = ctx.currentTime + 0.02;
  [880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const t = inicio + i * 0.16;
    ganho.gain.setValueAtTime(0.0001, t);
    ganho.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(ganho).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  });
}

/** Registra este aparelho para receber aviso mesmo com o CRM fechado. */
async function ativarPush(): Promise<boolean> {
  try {
    const chave = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!chave || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    const registro = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    let inscricao = await registro.pushManager.getSubscription();
    if (!inscricao) {
      const bytes = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      inscricao = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    }
    const resposta = await fetch('/api/push/inscrever', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inscricao.toJSON()),
    });
    return resposta.ok;
  } catch {
    return false;
  }
}

function permissaoAtual(): NotificationPermission | 'indisponivel' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'indisponivel';
  return Notification.permission;
}

function lerDispensado() {
  try {
    return window.localStorage.getItem(CHAVE_DISPENSADO) === '1';
  } catch {
    return false;
  }
}

export default function AvisoWhatsApp({ onNotificar, onAbrirWhatsApp }: Props) {
  const [permissao, setPermissao] = useState<NotificationPermission | 'indisponivel'>(() => permissaoAtual());
  const [dispensado, setDispensado] = useState(() => (typeof window === 'undefined' ? true : lerDispensado()));
  // Só mostra o convite depois da hidratação (o servidor não conhece a permissão do navegador)
  const montado = useSyncExternalStore(semInscricao, () => true, () => false);
  const naoVistasRef = useRef(0);
  const tituloOriginalRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onNotificar, onAbrirWhatsApp });

  useEffect(() => {
    callbacksRef.current = { onNotificar, onAbrirWhatsApp };
  }, [onNotificar, onAbrirWhatsApp]);

  const avisar = useCallback((m: MensagemWhatsApp) => {
    const quem = m.cliente_nome?.trim() || m.cliente_telefone || 'Cliente';
    const texto = (m.mensagem || '').trim();
    const trecho = texto.length > 90 ? `${texto.slice(0, 90)}…` : texto;

    tocarSom();
    callbacksRef.current.onNotificar(`💬 ${quem}: ${trecho || 'nova mensagem no WhatsApp'}`);

    if (document.hidden) {
      naoVistasRef.current += 1;
      tituloOriginalRef.current ??= document.title;
      document.title = `(${naoVistasRef.current}) Nova mensagem · ${tituloOriginalRef.current}`;
    }

    if (permissaoAtual() === 'granted' && document.hidden) {
      try {
        const n = new Notification(`WhatsApp · ${quem}`, {
          body: trecho || 'Nova mensagem',
          icon: '/favicon.ico',
          tag: `whatsapp-${m.cliente_telefone}`,
        });
        n.onclick = () => {
          window.focus();
          callbacksRef.current.onAbrirWhatsApp();
          n.close();
        };
      } catch {
        // Alguns navegadores (iPhone) não deixam criar notificação por aqui.
      }
    }
  }, []);

  // Quem já liberou as notificações registra o aparelho para o aviso com o CRM fechado
  useEffect(() => {
    if (permissaoAtual() === 'granted') void ativarPush();
  }, []);

  // Escuta as mensagens novas do usuário logado
  useEffect(() => {
    let ativo = true;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | null = null;

    void supabase.auth.getUser().then(({ data }) => {
      const id = data.user?.id;
      if (!ativo || !id) return;
      canal = supabase
        .channel('aviso-whatsapp')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'conversas_whatsapp', filter: `user_id=eq.${id}` },
          (payload) => {
            const nova = payload.new as MensagemWhatsApp;
            if (nova.direcao === 'saida') return;
            avisar(nova);
          },
        )
        .subscribe();
    });

    return () => {
      ativo = false;
      if (canal) void supabase.removeChannel(canal);
    };
  }, [avisar]);

  // Ao abrir o CRM, lembra uma vez por dia dos follow-ups vencidos
  useEffect(() => {
    let ativo = true;
    const hoje = new Date().toLocaleDateString('sv-SE');
    let jaAvisou = false;
    try { jaAvisou = window.localStorage.getItem(CHAVE_LEMBRETE_FOLLOWUP) === hoje; } catch { /* sem armazenamento */ }
    if (jaAvisou) return;
    const timer = window.setTimeout(() => {
      void contarFollowUpsVencidos().then((total) => {
        if (!ativo || total === 0) return;
        callbacksRef.current.onNotificar(
          `📌 ${total} ${total === 1 ? 'cliente precisa' : 'clientes precisam'} de follow-up hoje. Veja em Orçamentos.`,
        );
        try { window.localStorage.setItem(CHAVE_LEMBRETE_FOLLOWUP, hoje); } catch { /* sem armazenamento */ }
      });
    }, 2500);
    return () => { ativo = false; window.clearTimeout(timer); };
  }, []);

  // Volta o título da aba ao normal quando o Erick olha a tela
  useEffect(() => {
    const aoVoltar = () => {
      if (document.hidden || tituloOriginalRef.current === null) return;
      document.title = tituloOriginalRef.current;
      tituloOriginalRef.current = null;
      naoVistasRef.current = 0;
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, []);

  const ativar = async () => {
    // O clique libera o som no navegador
    const ctx = obterAudio();
    if (ctx?.state === 'suspended') await ctx.resume().catch(() => undefined);
    tocarSom();
    if (permissaoAtual() === 'default') {
      const resultado = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
      setPermissao(resultado);
      if (resultado === 'granted') {
        const push = await ativarPush();
        onNotificar(push ? 'Avisos do WhatsApp ligados, inclusive com o CRM fechado.' : 'Avisos do WhatsApp ligados. Você vai ouvir um som e ver um aviso quando chegar mensagem.');
      }
      else onNotificar('O navegador bloqueou as notificações. O som e o aviso na tela continuam funcionando.', true);
    }
    dispensar();
  };

  const dispensar = () => {
    setDispensado(true);
    try {
      window.localStorage.setItem(CHAVE_DISPENSADO, '1');
    } catch {
      // sem armazenamento: só some até recarregar
    }
  };

  if (!montado || dispensado || permissao !== 'default') return null;

  return (
    <div role="dialog" aria-label="Ativar avisos do WhatsApp"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl border border-sucesso/30 bg-superficie py-2 pl-4 pr-1 shadow-janela sm:inset-x-auto sm:bottom-24 sm:right-4 sm:max-w-xs sm:items-start sm:p-4 lg:bottom-6">
      <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-superficie-suave text-texto-suave sm:flex">
        <BellRing className="h-4 w-4" />
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:block">
        <p className="min-w-0 flex-1 text-sm font-bold leading-snug text-texto">Avisar quando chegar WhatsApp?</p>
        <p className="mt-0.5 hidden text-xs text-texto-suave sm:block">Toca um som e mostra uma notificação mesmo com o CRM em outra aba.</p>
        <button type="button" onClick={() => void ativar()}
          className="inline-flex min-h-9 shrink-0 items-center rounded-xl sm:mt-3 bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90">
          Ativar avisos
        </button>
      </div>
      <button type="button" onClick={dispensar} aria-label="Agora não" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-texto-suave sm:h-8 sm:w-8 hover:text-texto">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
