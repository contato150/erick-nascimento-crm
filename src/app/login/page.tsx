'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Lock } from 'lucide-react';

// Verificação "não sou robô" (Cloudflare Turnstile). Só aparece se a chave do site estiver configurada.
const CHAVE_TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';

interface TurnstileApi {
  render: (el: HTMLElement, opcoes: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
}
declare global {
  interface Window { turnstile?: TurnstileApi }
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);
  const [aviso, setAviso] = useState('');
  const [captcha, setCaptcha] = useState('');
  const caixaCaptcha = useRef<HTMLDivElement>(null);
  const widgetCaptcha = useRef<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  // Link de convite ou de senha nova que caiu aqui: segue para criar a senha.
  useEffect(() => {
    if (/access_token=|error_description=/.test(window.location.hash)) {
      window.location.replace(`/definir-senha${window.location.hash}`);
    }
  }, []);

  // Carrega o Turnstile e desenha a caixinha de verificação.
  useEffect(() => {
    if (!CHAVE_TURNSTILE) return;
    let cancelado = false;
    function desenhar() {
      if (cancelado || !caixaCaptcha.current || !window.turnstile || widgetCaptcha.current) return;
      widgetCaptcha.current = window.turnstile.render(caixaCaptcha.current, {
        sitekey: CHAVE_TURNSTILE,
        theme: 'light',
        callback: (token: string) => setCaptcha(token),
        'expired-callback': () => setCaptcha(''),
        'error-callback': () => setCaptcha(''),
      });
    }
    if (window.turnstile) {
      desenhar();
    } else {
      let script = document.querySelector<HTMLScriptElement>('script[data-turnstile]');
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.dataset.turnstile = '1';
        document.head.appendChild(script);
      }
      script.addEventListener('load', desenhar);
    }
    return () => {
      cancelado = true;
      if (widgetCaptcha.current && window.turnstile) window.turnstile.remove(widgetCaptcha.current);
      widgetCaptcha.current = null;
    };
  }, []);

  // Cada token vale uma tentativa: depois de usar, pede outro.
  function renovarCaptcha() {
    setCaptcha('');
    if (widgetCaptcha.current && window.turnstile) window.turnstile.reset(widgetCaptcha.current);
  }

  async function esqueciSenha() {
    setErro('');
    setAviso('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErro('Digite seu e-mail acima e toque de novo em "Esqueci minha senha".'); return; }
    if (CHAVE_TURNSTILE && !captcha) { setErro('Marque a verificação "não sou robô" abaixo e toque de novo em "Esqueci minha senha".'); return; }
    setLoading(true);
    try {
      // Link protegido: só é gasto quando a pessoa toca em "Continuar" (o Gmail abre links sozinho).
      const resposta = await fetch('/api/recuperar-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), captcha }),
      });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; usarPadrao?: boolean; error?: string };
      if (dados.usarPadrao) {
        await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/definir-senha`, ...(CHAVE_TURNSTILE ? { captchaToken: captcha } : {}) });
      } else if (!dados.ok) {
        if (CHAVE_TURNSTILE) renovarCaptcha();
        setErro(dados.error || 'Não foi possível enviar agora. Tente de novo em instantes.');
        return;
      }
      if (CHAVE_TURNSTILE) renovarCaptcha();
      setAviso('Se esse e-mail tiver conta, enviamos um link para criar uma senha nova. Confira também o spam.');
    } catch {
      setErro('Não foi possível enviar agora. Tente de novo em instantes.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErro('');
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password, ...(CHAVE_TURNSTILE ? { options: { captchaToken: captcha } } : {}) });
      if (error) {
        if (CHAVE_TURNSTILE) renovarCaptcha();
        setErro(error.code === 'user_banned' || /banned/i.test(error.message)
          ? 'Esta conta está suspensa. Fale com o suporte para reativar.'
          : 'E-mail ou senha inválidos. Confira os dados e tente novamente.');
        return;
      }
      router.replace('/');
    } catch {
      setErro('Não foi possível conectar agora. Verifique sua internet e tente novamente.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div data-theme="claro" className="min-h-screen bg-fundo flex items-center justify-center p-4">
      <div className="obs-entrar w-full max-w-sm bg-superficie border border-linha rounded-2xl p-8 shadow-cartao">
        <div className="flex flex-col items-center mb-8">
          <Image src="/marca/assinatura-escura.png" alt="Erick Nascimento" width={1307} height={318} priority className="mb-5 h-10 w-auto object-contain" />
          <h1 className="text-xl font-bold text-texto">Entrar no CRM</h1>
          <p className="text-xs text-texto-suave mt-1">Seu CRM</p>
        </div>
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-texto">E-mail</label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seuemail@exemplo.com"
              aria-invalid={Boolean(erro)}
              aria-describedby={erro ? 'login-error' : undefined}
              className="min-h-12 w-full rounded-xl border border-linha-forte bg-fundo px-3.5 py-2.5 text-base text-texto obs-focus focus:border-primaria sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-texto">Senha</label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              aria-invalid={Boolean(erro)}
              aria-describedby={erro ? 'login-error' : undefined}
              className="min-h-12 w-full rounded-xl border border-linha-forte bg-fundo px-3.5 py-2.5 text-base text-texto obs-focus focus:border-primaria sm:text-sm"
            />
          </div>
          {CHAVE_TURNSTILE && <div ref={caixaCaptcha} className="flex min-h-[65px] justify-center" aria-label="Verificação de segurança" />}
          {aviso && <p role="status" className="rounded-lg bg-superficie-suave p-3 text-sm text-sucesso">{aviso}</p>}
          {erro && <p key={erro} id="login-error" role="alert" className="obs-shake rounded-lg bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>}
          <button
            type="submit"
            disabled={loading || Boolean(CHAVE_TURNSTILE && !captcha)}
            className="obs-press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-50"
          >
            <Lock className="w-4 h-4" />
            {loading ? 'Entrando...' : CHAVE_TURNSTILE && !captcha ? 'Aguarde a verificação acima' : 'Entrar no CRM'}
          </button>
          <button type="button" onClick={() => void esqueciSenha()} disabled={loading} className="min-h-11 w-full rounded-xl text-sm font-medium text-texto-suave hover:text-texto disabled:opacity-50">Esqueci minha senha</button>
        </form>
      </div>
    </div>
  );
}
