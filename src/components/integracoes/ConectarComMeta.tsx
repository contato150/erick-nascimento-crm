'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';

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

  // Deixa o SDK pronto antes do clique, para o navegador não bloquear a janela.
  useEffect(() => {
    void carregarSdk().catch(() => {});
  }, []);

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
      // Com o número do app do celular, a Meta manda só a conta (waba_id).
      // O servidor descobre qual é o número.
      const coexistencia = dados.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING';
      const phoneNumberId = dados.data?.phone_number_id || '';
      const wabaId = dados.data?.waba_id || '';
      if (!wabaId || (!phoneNumberId && !coexistencia)) return;
      sessaoRef.current = { phoneNumberId, wabaId, coexistencia };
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
        // Se a Meta não disser qual número foi escolhido, não deixa o botão girando para sempre.
        window.setTimeout(() => {
          if (codigoRef.current !== codigo || enviadoRef.current) return;
          codigoRef.current = null;
          setOcupado('');
          callbacksRef.current.onErro('A Meta não informou qual número foi escolhido. Clique em Conectar WhatsApp de novo e vá até o fim.');
        }, 20_000);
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
    <div>
      <button type="button" disabled={Boolean(ocupado)} onClick={() => void abrir('qr')} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-5 text-sm font-bold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:opacity-60 sm:w-auto">
        {ocupado ? <Loader2 className="h-5 w-5 animate-spin" /> : <MessageCircle className="h-5 w-5" />} {ocupado ? 'Conectando…' : 'Conectar WhatsApp'}
      </button>
      <div className="mt-4 rounded-2xl border border-linha bg-superficie p-4">
        <p className="text-sm font-bold text-texto">Como conectar</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-texto-suave">
          <li>Clique em <b className="text-texto">Conectar WhatsApp</b> e entre com o seu Facebook.</li>
          <li>Digite o número do seu WhatsApp Business.</li>
          <li>No celular, abra a mensagem da Meta no WhatsApp Business, toque em <b className="text-texto">Conectar</b> e confirme. Se aparecer um código, digite na janela da Meta.</li>
          <li>Clique em <b className="text-texto">Concluir</b> no final, sem fechar a janela antes.</li>
        </ol>
        <p className="mt-3 text-xs text-texto-suave">Você continua usando o WhatsApp Business no celular. As mensagens novas passam a aparecer no CRM; as conversas antigas ficam só no celular.</p>
      </div>
      <button type="button" disabled={Boolean(ocupado)} onClick={() => void abrir('novo')} className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-texto-suave underline-offset-4 hover:text-texto hover:underline disabled:opacity-60">
        Usar um número que não está em nenhum WhatsApp
      </button>
    </div>
  );
}
