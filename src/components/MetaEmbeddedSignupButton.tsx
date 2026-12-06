'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

interface Props {
  userId?: string;
  onConnected?: () => void;
}

interface FBLoginResponse {
  authResponse?: { code?: string };
}

interface MetaWindow extends Window {
  fbAsyncInit?: () => void;
  FB?: {
    init: (params: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
    login: (cb: (res: FBLoginResponse) => void, opts: Record<string, unknown>) => void;
  };
}

const APP_ID = (process.env.NEXT_PUBLIC_META_APP_ID || "1139610002333502").trim();
const CONFIG_ID = (process.env.NEXT_PUBLIC_META_CONFIG_ID || "1620644342644763").trim();

export function MetaEmbeddedSignupButton({ userId: propUserId, onConnected }: Props) {
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState(propUserId || '');
  const [wabaId, setWabaId] = useState<string | null>(null);
  const [phoneNumberId, setPhoneNumberId] = useState<string | null>(null);
  const [sdkPronto, setSdkPronto] = useState(false);
  const [status, setStatus] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [mostrarTeste, setMostrarTeste] = useState(false);
  const [telefoneTeste, setTelefoneTeste] = useState('');
  const [msgTeste, setMsgTeste] = useState('Olá! Teste oficial do CRM via Meta Cloud API.');
  const [enviando, setEnviando] = useState(false);

  const carregarStatus = useCallback(async () => {
    let uid = propUserId || '';
    if (!uid) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      uid = user.id;
    }
    setUserId(uid);

    const { data } = await supabase
      .from('configuracoes_usuario')
      .select('whatsapp_waba_id, whatsapp_phone_number_id')
      .eq('user_id', uid)
      .maybeSingle();

    setWabaId(data?.whatsapp_waba_id || null);
    setPhoneNumberId(data?.whatsapp_phone_number_id || null);
  }, [propUserId, supabase]);

  useEffect(() => {
    carregarStatus();
  }, [carregarStatus]);

  useEffect(() => {
    const win = window as MetaWindow;

    const handleMessage = async (event: MessageEvent) => {
      if (!event.origin.endsWith('facebook.com')) return;
      try {
        const parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (parsed?.type !== 'WA_EMBEDDED_SIGNUP') return;

        if (parsed.event === 'FINISH' || parsed.event === 'FINISH_ONLY_WABA') {
          const novoWaba = parsed.data?.waba_id;
          const novoPhone = parsed.data?.phone_number_id;

          if (novoWaba && novoPhone && userId) {
            setStatus('Salvando conexão oficial no CRM...');
            const res = await fetch('/api/whatsapp/meta/callback', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId, wabaId: novoWaba, phoneNumberId: novoPhone }),
            });
            const data = await res.json();
            if (data.ok) {
              setWabaId(novoWaba);
              setPhoneNumberId(novoPhone);
              setStatus('WhatsApp Oficial (Meta) conectado e salvo com sucesso!');
              onConnected?.();
            } else {
              setStatus(`Erro ao salvar: ${data.error}`);
            }
          }
        } else if (parsed.event === 'CANCEL') {
          setStatus('Conexão cancelada antes de finalizar.');
        }
      } catch {
        // Ignora mensagens de outros scripts
      } finally {
        setCarregando(false);
      }
    };

    window.addEventListener('message', handleMessage);

    if (win.FB) {
      setSdkPronto(true);
    } else {
      win.fbAsyncInit = () => {
        win.FB?.init({
          appId: APP_ID,
          autoLogAppEvents: true,
          xfbml: true,
          version: 'v22.0',
        });
        setSdkPronto(true);
      };

      if (!document.getElementById('facebook-jssdk')) {
        const script = document.createElement('script');
        script.id = 'facebook-jssdk';
        script.src = 'https://connect.facebook.net/pt_BR/sdk.js';
        script.async = true;
        script.defer = true;
        document.body.appendChild(script);
      }
    }

    return () => window.removeEventListener('message', handleMessage);
  }, [userId, onConnected]);

  function iniciarCadastroIncorporado() {
    const win = window as MetaWindow;
    if (!win.FB) {
      setStatus('Carregando SDK da Meta... clique novamente em 2 segundos.');
      return;
    }

    setCarregando(true);
    setStatus('Abrindo janela oficial da Meta...');

    win.FB.login(
      (response) => {
        if (!response?.authResponse) {
          setCarregando(false);
        }
      },
      {
        config_id: CONFIG_ID,
        response_type: 'code',
        override_default_response_type: true,
        extras: {
          setup: {},
          featureType: 'whatsapp_business_app_onboarding',
          sessionInfoVersion: '3',
        },
      }
    );
  }

  async function enviarTeste(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setStatus('');
    try {
      const res = await fetch('/api/whatsapp/meta/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, telefone: telefoneTeste, mensagem: msgTeste }),
      });
      const data = await res.json();
      setStatus(data.ok ? `Mensagem enviada! ID: ${data.messageId}` : `Erro no envio: ${data.error}`);
    } catch {
      setStatus('Erro de conexão ao disparar mensagem.');
    } finally {
      setEnviando(false);
    }
  }

  const linkHospedado = `https://business.facebook.com/messaging/whatsapp/onboard/?app_id=${APP_ID}&config_id=${CONFIG_ID}&extras=%7B%22version%22%3A%22v4%22%2C%22sessionInfoVersion%22%3A%223%22%7D`;

  return (
    <div className="mt-4 pt-4 border-t border-linha space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-texto">Conexão Oficial Meta (Cloud API)</p>
          <p className="text-xs text-texto-suave">
            {phoneNumberId
              ? `Conectado · WABA: ${wabaId} · Phone ID: ${phoneNumberId}`
              : 'Vincule seu WhatsApp Business oficial para receber leads e disparar mensagens pelo CRM.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={iniciarCadastroIncorporado}
            disabled={!sdkPronto || carregando || !userId}
            className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 disabled:opacity-50 text-texto-sobre-primaria font-semibold text-xs transition"
          >
            {carregando ? 'Conectando...' : phoneNumberId ? 'Reconectar Meta' : 'Conectar WhatsApp Oficial (Meta)'}
          </button>

          <a
            href={linkHospedado}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-texto font-medium text-xs transition"
          >
            Link Meta
          </a>

          {phoneNumberId && (
            <button
              type="button"
              onClick={() => setMostrarTeste((v) => !v)}
              className="px-3 py-2 rounded-xl bg-superficie hover:bg-superficie-suave border border-linha text-sucesso font-medium text-xs transition"
            >
              {mostrarTeste ? 'Fechar teste' : 'Testar envio'}
            </button>
          )}
        </div>
      </div>

      {mostrarTeste && phoneNumberId && (
        <form onSubmit={enviarTeste} className="flex flex-col sm:flex-row gap-2 pt-2">
          <input
            required
            placeholder="Telefone com DDI+DDD (ex: 5582999999999)"
            value={telefoneTeste}
            onChange={(e) => setTelefoneTeste(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl bg-superficie border border-linha text-xs text-texto"
          />
          <input
            required
            value={msgTeste}
            onChange={(e) => setMsgTeste(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl bg-superficie border border-linha text-xs text-texto"
          />
          <button
            type="submit"
            disabled={enviando}
            className="px-4 py-2 rounded-xl bg-primaria hover:bg-primaria/90 disabled:opacity-50 text-texto-sobre-primaria font-semibold text-xs transition"
          >
            {enviando ? 'Enviando...' : 'Enviar'}
          </button>
        </form>
      )}

      {status && (
        <p className="text-xs text-sucesso bg-sucesso/10 border border-sucesso/20 px-3 py-2 rounded-lg">
          {status}
        </p>
      )}
    </div>
  );
}
