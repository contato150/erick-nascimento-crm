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
        <ShieldCheck className="h-5 w-5 text-sucesso" />
        <h2 id="seguranca-titulo" className="text-lg font-bold text-texto">Segurança da conta</h2>
      </div>

      <div className="rounded-2xl border border-linha bg-superficie p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-xl border border-linha bg-superficie-suave p-2.5 text-texto"><CalendarCheck className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="font-semibold text-texto">Google Agenda</p>
              <p className="mt-1 text-xs text-texto-suave">
                {googleConectado
                  ? <><span className="font-semibold text-sucesso">Conectado.</span> O sistema lê e cria eventos só na sua agenda. Você pode cortar o acesso quando quiser.</>
                  : 'Não conectado. Para conectar, vá em Integrações.'}
              </p>
            </div>
          </div>
          {googleConectado && !confirmandoGoogle && (
            <button type="button" onClick={() => setConfirmandoGoogle(true)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">
              <Unplug className="h-4 w-4" /> Desconectar
            </button>
          )}
        </div>
        {googleConectado && confirmandoGoogle && (
          <div className="mt-3 rounded-xl border border-alerta/40 bg-superficie p-3">
            <p className="text-xs leading-relaxed text-alerta">Ao desconectar, a agenda deixa de sincronizar e os eventos do Google somem da tela. Os dados do CRM continuam. Você pode conectar de novo depois.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={ocupado === 'google'} onClick={() => void desconectarGoogle()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-alerta px-4 text-xs font-bold text-sobre-status hover:bg-alerta/90 disabled:opacity-60">
                {ocupado === 'google' && <Loader2 className="h-4 w-4 animate-spin" />} Sim, desconectar
              </button>
              <button type="button" onClick={() => setConfirmandoGoogle(false)} className="min-h-10 rounded-lg border border-linha px-4 text-xs font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-linha bg-superficie p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-xl border border-linha bg-superficie-suave p-2.5 text-texto"><LogOut className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="font-semibold text-texto">Sair de todos os aparelhos</p>
              <p className="mt-1 text-xs text-texto-suave">Encerra o seu acesso no celular, computador e qualquer outro lugar. Use se perdeu um aparelho ou entrou em um computador emprestado.</p>
            </div>
          </div>
          <button type="button" disabled={ocupado === 'sair'} onClick={() => void sairDeTodos()} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave disabled:opacity-60">
            {ocupado === 'sair' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Sair de tudo
          </button>
        </div>
      </div>

      <BaixarMeusDados />

      <p className="px-1 text-xs text-texto-suave">
        Veja como cuidamos dos seus dados na <Link href="/privacidade" className="text-sucesso underline-offset-2 hover:underline">Política de Privacidade</Link> e nos <Link href="/termos" className="text-sucesso underline-offset-2 hover:underline">Termos de Uso</Link>.
      </p>
      {erro && <p role="alert" className="flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
    </section>
  );
}
