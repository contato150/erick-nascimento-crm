'use client';

import Image from 'next/image';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// Página do link de acesso: o cliente convidado (ou quem pediu senha nova)
// chega aqui com a sessão no endereço e cria a própria senha.

type Fase = 'carregando' | 'confirmar' | 'pronto' | 'invalido';

const INPUT = 'min-h-12 w-full rounded-xl border border-linha bg-fundo px-3.5 py-2.5 text-base text-texto obs-focus focus:border-primaria sm:text-sm';

export default function DefinirSenhaPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [fase, setFase] = useState<Fase>('carregando');
  const [convite, setConvite] = useState(true);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [precisaCodigo, setPrecisaCodigo] = useState(false);
  const [codigo, setCodigo] = useState('');

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const consulta = new URLSearchParams(window.location.search);
      if (consulta.get('token_hash')) {
        // Link novo: só gasta o código quando a pessoa toca em "Continuar".
        setConvite(consulta.get('type') !== 'recovery');
        setFase('confirmar');
        return;
      }
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const tipo = params.get('type');
      const erroLink = params.get('error_description');
      if (accessToken && refreshToken) {
        await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        window.history.replaceState(null, '', window.location.pathname);
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (!ativo) return;
      if (!user) {
        setErro(erroLink
          ? 'Esse link já foi usado ou expirou. Peça um link novo para quem te convidou.'
          : 'Abra esta página pelo link que você recebeu.');
        setFase('invalido');
        return;
      }
      setEmail(user.email || '');
      setConvite(tipo !== 'recovery');
      setFase('pronto');
    })();
    return () => { ativo = false; };
  }, [supabase]);

  async function confirmarLink() {
    setErro('');
    setSalvando(true);
    try {
      const consulta = new URLSearchParams(window.location.search);
      const tipo = consulta.get('type') === 'recovery' ? 'recovery' : 'invite';
      const { error } = await supabase.auth.verifyOtp({ token_hash: consulta.get('token_hash') || '', type: tipo });
      if (error) {
        setErro(tipo === 'recovery'
          ? 'Esse link já foi usado ou expirou. Volte ao login e toque em "Esqueci minha senha" para receber outro.'
          : 'Esse link já foi usado ou expirou. Peça um link novo para quem te convidou.');
        setFase('invalido');
        return;
      }
      window.history.replaceState(null, '', window.location.pathname);
      const { data: { user } } = await supabase.auth.getUser();
      setEmail(user?.email || '');
      setFase('pronto');
    } catch {
      setErro('Não foi possível conectar agora. Verifique sua internet e tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro('');
    if (senha.length < 8) { setErro('A senha precisa ter pelo menos 8 caracteres.'); return; }
    if (senha !== confirmar) { setErro('As duas senhas não estão iguais.'); return; }
    if (precisaCodigo && !/^\d{6}$/.test(codigo.trim())) { setErro('Digite o código de 6 números do seu app autenticador.'); return; }
    setSalvando(true);
    try {
      if (precisaCodigo) {
        // Conta com verificação em duas etapas: confirma o código antes de trocar a senha.
        const { data: fatores } = await supabase.auth.mfa.listFactors();
        const fator = fatores?.totp?.find((f) => f.status === 'verified');
        if (!fator) { setErro('Não encontrei o autenticador desta conta. Peça ajuda a quem administra.'); return; }
        const { error: erroCodigo } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo.trim() });
        if (erroCodigo) { setErro('Código incorreto ou vencido. Digite o código atual do app.'); return; }
      }
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) {
        if (/aal2/i.test(error.message)) {
          setPrecisaCodigo(true);
          setErro('Sua conta tem verificação em duas etapas. Digite o código de 6 números do app autenticador e toque em salvar de novo.');
          return;
        }
        setErro(/different|same/i.test(error.message)
          ? 'Escolha uma senha diferente da anterior.'
          : 'Não foi possível salvar a senha. Tente de novo.');
        return;
      }
      router.replace('/');
    } catch {
      setErro('Não foi possível conectar agora. Verifique sua internet e tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div data-theme="claro" className="flex min-h-screen items-center justify-center bg-fundo p-4">
      <div className="obs-entrar w-full max-w-sm rounded-2xl border border-linha bg-superficie p-8 shadow-cartao">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image src="/marca/assinatura-escura.png" alt="Erick Nascimento" width={1307} height={318} priority className="mb-5 h-10 w-auto object-contain" />
          <h1 className="text-xl font-bold text-texto">{convite ? 'Bem-vindo ao CRM' : 'Criar nova senha'}</h1>
          <p className="mt-1 text-xs text-texto-suave">
            {fase === 'pronto' ? `Crie a senha da conta ${email}` : 'Seu CRM'}
          </p>
        </div>

        {fase === 'carregando' && (
          <p className="flex items-center justify-center gap-2 text-sm text-texto-suave"><Loader2 className="h-4 w-4 animate-spin" /> Conferindo o link…</p>
        )}

        {fase === 'confirmar' && (
          <div className="space-y-4">
            <p className="text-center text-sm text-texto">Toque no botão para liberar a criação da sua senha.</p>
            {erro && <p role="alert" className="rounded-lg bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>}
            <button type="button" onClick={() => void confirmarLink()} disabled={salvando} className="obs-press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-50">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {salvando ? 'Conferindo…' : 'Continuar'}
            </button>
          </div>
        )}

        {fase === 'invalido' && (
          <div className="space-y-4">
            <p role="alert" className="rounded-lg bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>
            <a href="/login" className="flex min-h-12 w-full items-center justify-center rounded-xl border border-linha text-sm font-semibold text-texto hover:bg-superficie-suave">Ir para o login</a>
          </div>
        )}

        {fase === 'pronto' && (
          <form onSubmit={salvar} className="space-y-4">
            <div>
              <label htmlFor="nova-senha" className="mb-1.5 block text-xs font-medium text-texto">Nova senha</label>
              <input id="nova-senha" type="password" required minLength={8} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Pelo menos 8 caracteres" className={INPUT} />
            </div>
            <div>
              <label htmlFor="confirmar-senha" className="mb-1.5 block text-xs font-medium text-texto">Repita a senha</label>
              <input id="confirmar-senha" type="password" required minLength={8} autoComplete="new-password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)} className={INPUT} />
            </div>
            {precisaCodigo && (
              <div>
                <label htmlFor="codigo-mfa" className="mb-1.5 block text-xs font-medium text-texto">Código do app autenticador</label>
                <input id="codigo-mfa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} placeholder="6 números" className={INPUT} />
              </div>
            )}
            {erro && <p key={erro} role="alert" className="obs-shake rounded-lg bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>}
            <button type="submit" disabled={salvando} className="obs-press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-semibold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-50">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {salvando ? 'Salvando…' : 'Salvar senha e entrar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
