'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, QrCode, Smartphone } from 'lucide-react';

// Botão oficial "Conectar WhatsApp" (Cadastro Incorporado da Meta).
// QR Code: o cliente continua usando o app WhatsApp Business no celular (coexistência).
// Número novo: um número que não está em nenhum WhatsApp.
// Só aparece quando NEXT_PUBLIC_META_APP_ID e NEXT_PUBLIC_META_CONFIG_ID existem.

const APP_ID = process.env.NEXT_PUBLIC_META_APP_ID || '';
const CONFIG_ID = process.env.NEXT_PUBLIC_META_CONFIG_ID || '';
const GRAPH_VERSION = process.env.NEXT_PUBLIC_WHATSAPP_GRAPH_VERSION || 'v25.0';

interface RespostaLogin {
  authResponse?: { code?: string } | null;
  status?: string;
}

interface SdkFacebook {
  init(opcoes: Record<string, unknown>): void;
  login(callback: (resposta: RespostaLogin) => void, opcoes: Record<string, unknown>): void;
}

declare global {
  interface Window {
    FB?: SdkFacebook;
    fbAsyncInit?: () => void;
  }
}

let carregamentoSdk: Promise<SdkFacebook> | null = null;

function carregarSdk(): Promise<SdkFacebook> {
  if (window.FB) return Promise.resolve(window.FB);
  if (carregamentoSdk) return carregamentoSdk;
  carregamentoSdk = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      if (!window.FB) { reject(new Error('SDK da Meta indisponível.')); return; }
      window.FB.init({ appId: APP_ID, autoLogAppEvents: true, xfbml: false, version: GRAPH_VERSION });
      resolve(window.FB);
    };
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/pt_BR/sdk.js';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => { carregamentoSdk = null; reject(new Error('Não foi possível abrir a janela da Meta. Confira sua internet ou bloqueador de anúncios.')); };
    document.body.appendChild(script);
  });
  return carregamentoSdk;
}

export function cadastroIncorporadoDisponivel() {
  return Boolean(APP_ID && CONFIG_ID);
}

interface Props {
  onConectado(mensagem: string): void;
  onErro(mensagem: string): void;
}

interface DadosSessao {
  phoneNumberId: string;
  wabaId: string;
  coexistencia: boolean;
}

export default function ConectarComMeta({ onConectado, onErro }: Props) {
  const [ocupado, setOcupado] = useState<'' | 'qr' | 'novo'>('');
  const codigoRef = useRef<string | null>(null);
  const sessaoRef = useRef<DadosSessao | null>(null);
  const enviadoRef = useRef(false);
  const callbacksRef = useRef({ onConectado, onErro });

  useEffect(() => {
    callbacksRef.current = { onConectado, onErro };
  }, [onConectado, onErro]);

  // Quando o código e os dados do número chegaram, termina a conexão no servidor.
  const finalizarRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    finalizarRef.current = async () => {
      const codigo = codigoRef.current;
      const sessao = sessaoRef.current;
      if (!codigo || !sessao || enviadoRef.current) return;
      enviadoRef.current = true;
      try {
        const resposta = await fetch('/api/whatsapp/cadastro-incorporado', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: codigo, phone_number_id: sessao.phoneNumberId, waba_id: sessao.wabaId, coexistencia: sessao.coexistencia }),
        });
        const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; numero?: string | null };
        if (!resposta.ok || !dados.ok) callbacksRef.current.onErro(dados.error || 'Não foi possível concluir a conexão.');
        else callbacksRef.current.onConectado(`WhatsApp ${dados.numero || ''} conectado ao CRM!`);
      } catch {
        callbacksRef.current.onErro('Não foi possível falar com o servidor. Tente de novo.');
      } finally {
        setOcupado('');
      }
    };
  });

  // A janela da Meta avisa qual número e qual conta foram escolhidos.
  useEffect(() => {
    function receber(evento: MessageEvent) {
      if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(evento.origin)) return;
      let dados: { type?: string; event?: string; data?: Record<string, string> } | null = null;
      try {
        dados = typeof evento.data === 'string' ? JSON.parse(evento.data) : evento.data;
      } catch {
        return;
      }
      if (!dados || dados.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (dados.event === 'CANCEL' || dados.event === 'ERROR') {
        setOcupado('');
        if (dados.event === 'ERROR') callbacksRef.current.onErro('A Meta informou um erro durante a conexão. Tente de novo.');
        return;
      }
      const phoneNumberId = dados.data?.phone_number_id || '';
      const wabaId = dados.data?.waba_id || '';
      if (!phoneNumberId || !wabaId) return;
      sessaoRef.current = {
        phoneNumberId,
        wabaId,
        coexistencia: dados.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',
      };
      void finalizarRef.current();
    }
    window.addEventListener('message', receber);
    return () => window.removeEventListener('message', receber);
  }, []);

  async function abrir(tipo: 'qr' | 'novo') {
    setOcupado(tipo);
    codigoRef.current = null;
    sessaoRef.current = null;
    enviadoRef.current = false;
    try {
      const FB = await carregarSdk();
      const extras: Record<string, unknown> = { setup: {}, sessionInfoVersion: '3' };
      if (tipo === 'qr') extras.featureType = 'whatsapp_business_app_onboarding';
      FB.login((resposta) => {
        const codigo = resposta.authResponse?.code;
        if (!codigo) {
          setOcupado('');
          return;
        }
        codigoRef.current = codigo;
        void finalizarRef.current();
      }, {
        config_id: CONFIG_ID,
        response_type: 'code',
        override_default_response_type: true,
        extras,
      });
    } catch (falha) {
      setOcupado('');
      callbacksRef.current.onErro(falha instanceof Error ? falha.message : 'Não foi possível abrir a janela da Meta.');
    }
  }

  return (
    <div className="rounded-2xl border border-emerald-500/20 bg-card/80 p-4">
      <p className="text-sm font-bold text-zinc-100">Conectar com a Meta</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-400">Abre a janela oficial do Facebook. Você entra com a sua conta, escolhe a empresa e o número, e pronto.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <button type="button" disabled={Boolean(ocupado)} onClick={() => void abrir('qr')} className="flex min-h-14 items-center gap-3 rounded-xl bg-emerald-500 px-4 text-left text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60">
          {ocupado === 'qr' ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <QrCode className="h-5 w-5 shrink-0" />}
          <span>
            <span className="block text-sm font-bold">Usar meu WhatsApp Business</span>
            <span className="block text-[11px] font-medium opacity-80">Escaneia um QR Code e continua usando o app no celular</span>
          </span>
        </button>
        <button type="button" disabled={Boolean(ocupado)} onClick={() => void abrir('novo')} className="flex min-h-14 items-center gap-3 rounded-xl border border-white/[0.12] px-4 text-left text-zinc-200 transition-colors hover:bg-white/[0.05] disabled:opacity-60">
          {ocupado === 'novo' ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <Smartphone className="h-5 w-5 shrink-0" />}
          <span>
            <span className="block text-sm font-bold">Usar um número novo</span>
            <span className="block text-[11px] font-medium text-zinc-400">Número que não está em nenhum WhatsApp</span>
          </span>
        </button>
      </div>
    </div>
  );
}
