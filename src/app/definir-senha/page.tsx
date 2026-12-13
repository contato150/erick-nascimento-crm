'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { KeyRound, Loader2, MailCheck, RefreshCw } from 'lucide-react';

type Fase = 'carregando' | 'pronto' | 'expirado';

const INPUT =
  'w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none';

export default function DefinirSenhaPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [fase, setFase] = useState<Fase>('carregando');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [codigo, setCodigo] = useState('');
  const [precisaCodigo, setPrecisaCodigo] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const [emailReenvio, setEmailReenvio] = useState('');
  const [reenviando, setReenviando] = useState(false);
  const [enviadoNovoLink, setEnviadoNovoLink] = useState(false);
  const [erroReenvio, setErroReenvio] = useState('');

  useEffect(() => {
    let ativo = true;

    async function prepararSessaoRecuperacao() {
      try {
        const url = new URL(window.location.href);
        const tokenHash = url.searchParams.get('token_hash');
        const type = url.searchParams.get('type');
        const code = url.searchParams.get('code');

        if (tokenHash) {
          const otpType =
            type === 'signup' ||
            type === 'invite' ||
            type === 'magiclink' ||
            type === 'email_change'
              ? type
              : 'recovery';

          const { error: otpError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
          });
          if (otpError) throw otpError;
        } else if (code) {
          const { error: codeError } = await supabase.auth.exchangeCodeForSession(code);
          if (codeError) throw codeError;
        } else if (window.location.hash && window.location.hash.includes('access_token')) {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (accessToken && refreshToken) {
            const { error: sessionError } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (sessionError) throw sessionError;
          }
        }

        window.history.replaceState(null, '', window.location.pathname);

        const { data: { user } } = await supabase.auth.getUser();
        if (!ativo) return;

        if (!user) {
          setFase('expirado');
          return;
        }

        setEmail(user.email || '');
        setEmailReenvio(user.email || '');
        setFase('pronto');
      } catch {
        if (!ativo) return;
        window.history.replaceState(null, '', window.location.pathname);
        setFase('expirado');
      }
    }

    prepararSessaoRecuperacao();
    return () => {
      ativo = false;
    };
  }, [supabase]);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro('');

    if (senha.length < 8) {
      setErro('A senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (senha !== confirmar) {
      setErro('As duas senhas não estão iguais.');
      return;
    }
    if (precisaCodigo && !/^\d{6}$/.test(codigo.trim())) {
      setErro('Digite o código de 6 números do seu app autenticador.');
      return;
    }

    setSalvando(true);
    try {
      if (precisaCodigo) {
        const { data: fatores } = await supabase.auth.mfa.listFactors();
        const fator = fatores?.totp?.find((f) => f.status === 'verified');
        if (!fator) {
          setErro('Não encontrei o autenticador desta conta. Peça ajuda a quem administra.');
          return;
        }
        const { error: erroCodigo } = await supabase.auth.mfa.challengeAndVerify({
          factorId: fator.id,
          code: codigo.trim(),
        });
        if (erroCodigo) {
          setErro('Código incorreto ou vencido. Digite o código atual do app.');
          return;
        }
      }

      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) {
        if (/aal2/i.test(error.message)) {
          setPrecisaCodigo(true);
          setErro('Sua conta tem verificação em duas etapas. Digite o código de 6 números do app autenticador e toque em salvar de novo.');
          return;
        }
        setErro(
          /different|same/i.test(error.message)
            ? 'Escolha uma senha diferente da anterior.'
            : 'Não foi possível salvar a senha. Tente de novo.'
        );
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setErro('Não foi possível conectar agora. Verifique sua internet e tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  async function reenviarLink(evento: FormEvent) {
    evento.preventDefault();
    setErroReenvio('');
    setEnviadoNovoLink(false);

    const destino = emailReenvio.trim();
    if (!destino || !destino.includes('@')) {
      setErroReenvio('Digite um e-mail válido para receber um link novo.');
      return;
    }

    setReenviando(true);
    try {
      const res = await fetch('/api/recuperar-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: destino }),
      });

      if (!res.ok) {
        const { error: padraoError } = await supabase.auth.resetPasswordForEmail(destino, {
          redirectTo: `${window.location.origin}/definir-senha`,
        });
        if (padraoError) {
          setErroReenvio('Não foi possível enviar o link agora. Tente novamente em instantes.');
          return;
        }
      }

      setEnviadoNovoLink(true);
    } catch {
      setErroReenvio('Falha de conexão ao solicitar o link novo.');
    } finally {
      setReenviando(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-2xl space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Erick Nascimento — CRM
          </p>
          <h1 className="text-xl font-bold text-white mt-1">Definir nova senha</h1>
        </div>

        {fase === 'carregando' && (
          <div className="py-8 flex flex-col items-center justify-center gap-3 text-sm text-slate-300">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
            <span>Validando seu link de recuperação...</span>
          </div>
        )}

        {fase === 'expirado' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200 space-y-1">
              <p className="font-semibold">Este link já foi utilizado ou expirou.</p>
              <p className="text-xs text-amber-300/90">
                Solicite um link novo abaixo e abra-o logo em seguida em uma única tentativa.
              </p>
            </div>

            {enviadoNovoLink ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200 flex items-start gap-2.5">
                <MailCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Novo link enviado!</p>
                  <p className="text-xs text-emerald-300/90 mt-0.5">
                    Verifique sua caixa de entrada e a pasta de spam para abrir o link mais recente.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={reenviarLink} className="space-y-3">
                <div>
                  <label htmlFor="email-reenvio" className="mb-1.5 block text-xs font-medium text-slate-300">
                    Seu e-mail de acesso
                  </label>
                  <input
                    id="email-reenvio"
                    type="email"
                    required
                    value={emailReenvio}
                    onChange={(e) => setEmailReenvio(e.target.value)}
                    placeholder="seu@email.com"
                    className={INPUT}
                  />
                </div>
                {erroReenvio && (
                  <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
                    {erroReenvio}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={reenviando}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition"
                >
                  <RefreshCw className={`h-4 w-4 ${reenviando ? 'animate-spin' : ''}`} />
                  {reenviando ? 'Enviando novo link...' : 'Enviar novo link de recuperação'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => router.replace('/login')}
              className="w-full py-2 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              Ir para o login
            </button>
          </div>
        )}

        {fase === 'pronto' && (
          <form onSubmit={salvar} className="space-y-4">
            {email && (
              <p className="text-xs text-slate-400">
                Conta: <span className="font-medium text-slate-200">{email}</span>
              </p>
            )}

            <div>
              <label htmlFor="nova-senha" className="mb-1.5 block text-xs font-medium text-slate-300">
                Nova senha (mínimo 8 caracteres)
              </label>
              <input
                id="nova-senha"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className={INPUT}
              />
            </div>

            <div>
              <label htmlFor="confirmar-senha" className="mb-1.5 block text-xs font-medium text-slate-300">
                Repita a senha
              </label>
              <input
                id="confirmar-senha"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                className={INPUT}
              />
            </div>

            {precisaCodigo && (
              <div>
                <label htmlFor="codigo-mfa" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Código do app autenticador
                </label>
                <input
                  id="codigo-mfa"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
                  placeholder="6 números"
                  className={INPUT}
                />
              </div>
            )}

            {erro && (
              <p key={erro} role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                {erro}
              </p>
            )}

            <button
              type="submit"
              disabled={salvando}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-50 transition"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {salvando ? 'Salvando...' : 'Salvar senha e entrar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
