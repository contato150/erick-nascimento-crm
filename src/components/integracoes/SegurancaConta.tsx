'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarCheck, CircleAlert, Loader2, LogOut, ShieldCheck, Unplug } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import BaixarMeusDados from '@/components/integracoes/BaixarMeusDados';

// Central de segurança do cliente: Google, aparelhos conectados, dados e documentos legais.
export default function SegurancaConta({
  googleConectado,
  onDesconectarGoogle,
}: {
  googleConectado: boolean;
  onDesconectarGoogle: () => Promise<void>;
}) {
  const router = useRouter();
  const [confirmandoGoogle, setConfirmandoGoogle] = useState(false);
  const [ocupado, setOcupado] = useState<'google' | 'sair' | null>(null);
  const [erro, setErro] = useState('');

  async function desconectarGoogle() {
    setErro('');
    setOcupado('google');
    try {
      await onDesconectarGoogle();
      setConfirmandoGoogle(false);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível desconectar o Google.');
    } finally {
      setOcupado(null);
    }
  }

  async function sairDeTodos() {
    setErro('');
    setOcupado('sair');
    try {
      const { error } = await createClient().auth.signOut({ scope: 'global' });
      if (error) throw error;
      router.replace('/login');
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível encerrar as sessões.');
      setOcupado(null);
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="seguranca-titulo">
      <div className="flex items-center gap-2 px-1">
        <ShieldCheck className="h-5 w-5 text-emerald-300" />
        <h2 id="seguranca-titulo" className="text-lg font-bold text-zinc-50">Segurança da conta</h2>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5 text-zinc-300"><CalendarCheck className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="font-semibold text-white">Google Agenda</p>
              <p className="mt-1 text-xs text-zinc-400">
                {googleConectado
                  ? <><span className="font-semibold text-emerald-300">Conectado.</span> O sistema lê e cria eventos só na sua agenda. Você pode cortar o acesso quando quiser.</>
                  : 'Não conectado. Para conectar, vá em Integrações.'}
              </p>
            </div>
          </div>
          {googleConectado && !confirmandoGoogle && (
            <button type="button" onClick={() => setConfirmandoGoogle(true)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-200 hover:bg-white/[0.05]">
              <Unplug className="h-4 w-4" /> Desconectar
            </button>
          )}
        </div>
        {googleConectado && confirmandoGoogle && (
          <div className="mt-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] p-3">
            <p className="text-xs leading-relaxed text-rose-200">Ao desconectar, a agenda deixa de sincronizar e os eventos do Google somem da tela. Os dados do CRM continuam. Você pode conectar de novo depois.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={ocupado === 'google'} onClick={() => void desconectarGoogle()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-500 px-4 text-xs font-bold text-white hover:bg-rose-400 disabled:opacity-60">
                {ocupado === 'google' && <Loader2 className="h-4 w-4 animate-spin" />} Sim, desconectar
              </button>
              <button type="button" onClick={() => setConfirmandoGoogle(false)} className="min-h-10 rounded-lg border border-white/[0.12] px-4 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05]">Cancelar</button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5 text-zinc-300"><LogOut className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="font-semibold text-white">Sair de todos os aparelhos</p>
              <p className="mt-1 text-xs text-zinc-400">Encerra o seu acesso no celular, computador e qualquer outro lugar. Use se perdeu um aparelho ou entrou em um computador emprestado.</p>
            </div>
          </div>
          <button type="button" disabled={ocupado === 'sair'} onClick={() => void sairDeTodos()} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-200 hover:bg-white/[0.05] disabled:opacity-60">
            {ocupado === 'sair' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Sair de tudo
          </button>
        </div>
      </div>

      <BaixarMeusDados />

      <p className="px-1 text-xs text-zinc-500">
        Veja como cuidamos dos seus dados na <Link href="/privacidade" className="text-emerald-300 underline-offset-2 hover:underline">Política de Privacidade</Link> e nos <Link href="/termos" className="text-emerald-300 underline-offset-2 hover:underline">Termos de Uso</Link>.
      </p>
      {erro && <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
    </section>
  );
}
