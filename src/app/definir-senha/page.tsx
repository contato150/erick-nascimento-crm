'use client';

import Image from 'next/image';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { AlertTriangle, Eye, EyeOff, KeyRound, Loader2, MailCheck, RefreshCw } from 'lucide-react';

type Fase = 'carregando' | 'pronto' | 'expirado';

// Mesmo padrão visual da tela de login (marca do CRM, tema claro).
const INPUT =
  'min-h-12 w-full rounded-xl border border-linha-forte bg-fundo px-3.5 py-2.5 text-base text-texto placeholder:text-texto-suave obs-focus focus:border-primaria sm:text-sm';
const ROTULO = 'mb-1.5 block text-xs font-medium text-texto';

export default function DefinirSenhaPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [fase, setFase] = useState<Fase>('carregando');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [codigo, setCodigo] = useState('');
  const [precisaCodigo, setPrecisaCodigo] = useState(false);
  const [verSenha, setVerSenha] = useState(false);
  const [primeiroAcesso, setPrimeiroAcesso] = useState(false);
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
        const ehConvite =
          type === 'invite' || type === 'signup' || /type=(invite|signup)/.test(window.location.hash);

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

        setPrimeiroAcesso(ehConvite);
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

  const titulo = primeiroAcesso ? 'Criar sua senha' : 'Definir nova senha';
  const subtitulo = primeiroAcesso
    ? 'Bem-vindo! Crie a senha que você vai usar para entrar no CRM.'
    : 'Escolha uma senha nova para voltar a entrar no CRM.';

  return (
    <div data-theme="claro" className="min-h-screen bg-fundo flex items-center justify-center p-4">
      <div className="obs-entrar w-full max-w-sm bg-superficie border border-linha rounded-2xl p-8 shadow-cartao">
        <div className="flex flex-col items-center mb-7 text-center">
          <Image src="/marca/assinatura-escura.png" alt="Erick Nascimento" width={1307} height={318} priority className="mb-5 h-10 w-auto object-contain" />
          <h1 className="text-xl font-bold text-texto">{fase === 'expirado' ? 'Link vencido' : titulo}</h1>
          <p className="text-xs text-texto-suave mt-1">
            {fase === 'expirado' ? 'Peça um link novo abaixo, leva menos de um minuto.' : subtitulo}
          </p>
        </div>

        {fase === 'carregando' && (
          <div className="py-8 flex flex-col items-center justify-center gap-3 text-sm text-texto-suave" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-primaria" />
            <span>Conferindo seu link...</span>
          </div>
        )}

        {fase === 'expirado' && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-linha bg-superficie-suave p-4 text-sm text-texto">
              <AlertTriangle className="h-5 w-5 shrink-0 text-aviso mt-0.5" />
              <div>
                <p className="font-semibold">Este link já foi usado ou venceu.</p>
                <p className="text-xs text-texto-suave mt-0.5">
                  Digite seu e-mail, toque em enviar e abra o link novo assim que ele chegar.
                </p>
              </div>
            </div>

            {enviadoNovoLink ? (
              <div role="status" className="flex items-start gap-2.5 rounded-xl border border-linha bg-superficie-suave p-4 text-sm text-texto">
                <MailCheck className="h-5 w-5 shrink-0 text-sucesso mt-0.5" />
                <div>
                  <p className="font-semibold text-sucesso">Link novo enviado!</p>
                  <p className="text-xs text-texto-suave mt-0.5">
                    Olhe sua caixa de entrada e também a pasta de spam. Use sempre o link mais recente.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={reenviarLink} className="space-y-3">
                <div>
                  <label htmlFor="email-reenvio" className={ROTULO}>
                    Seu e-mail de acesso
                  </label>
                  <input
                    id="email-reenvio"
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={emailReenvio}
                    onChange={(e) => setEmailReenvio(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className={INPUT}
                  />
                </div>
                {erroReenvio && (
                  <p role="alert" className="obs-shake rounded-lg border border-alerta/40 bg-superficie p-3 text-sm text-alerta">
                    {erroReenvio}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={reenviando}
                  className="obs-press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${reenviando ? 'animate-spin' : ''}`} />
                  {reenviando ? 'Enviando link novo...' : 'Enviar link novo'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => router.replace('/login')}
              className="min-h-11 w-full rounded-xl text-sm font-medium text-texto-suave hover:text-texto"
            >
              Voltar para o login
            </button>
          </div>
        )}

        {fase === 'pronto' && (
          <form onSubmit={salvar} className="space-y-4">
            {email && (
              <p className="rounded-lg bg-superficie-suave px-3 py-2 text-xs text-texto-suave">
                Conta: <span className="font-semibold text-texto break-all">{email}</span>
              </p>
            )}

            <div>
              <label htmlFor="nova-senha" className={ROTULO}>
                {primeiroAcesso ? 'Sua senha' : 'Nova senha'} <span className="text-texto-suave">(mínimo 8 caracteres)</span>
              </label>
              <div className="relative">
                <input
                  id="nova-senha"
                  type={verSenha ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="••••••••"
                  className={`${INPUT} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setVerSenha((v) => !v)}
                  aria-label={verSenha ? 'Esconder senha' : 'Mostrar senha'}
                  className="obs-focus absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-texto-suave hover:text-texto"
                >
                  {verSenha ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {senha.length > 0 && senha.length < 8 && (
                <p className="mt-1 text-xs text-texto-suave">Faltam {8 - senha.length} caracteres.</p>
              )}
            </div>

            <div>
              <label htmlFor="confirmar-senha" className={ROTULO}>
                Repita a senha
              </label>
              <input
                id="confirmar-senha"
                type={verSenha ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                placeholder="••••••••"
                className={INPUT}
              />
              {confirmar.length >= senha.length && confirmar.length > 0 && confirmar !== senha && (
                <p className="mt-1 text-xs text-alerta">As duas senhas ainda não estão iguais.</p>
              )}
            </div>

            {precisaCodigo && (
              <div>
                <label htmlFor="codigo-mfa" className={ROTULO}>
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
                  className={`${INPUT} tracking-[0.3em]`}
                />
              </div>
            )}

            {erro && (
              <p key={erro} role="alert" className="obs-shake rounded-lg border border-alerta/40 bg-superficie p-3 text-sm text-alerta">
                {erro}
              </p>
            )}

            <button
              type="submit"
              disabled={salvando}
              className="obs-press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-50"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {salvando ? 'Salvando...' : primeiroAcesso ? 'Criar senha e entrar' : 'Salvar senha e entrar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
