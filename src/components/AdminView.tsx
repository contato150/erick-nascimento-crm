'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { PageTransition, SlidingTabIndicator } from '@/components/ui/MotionPrimitives';
import { AlertTriangle, LayoutDashboard, Loader2, Megaphone, ScrollText, ShieldCheck, Users, UsersRound } from 'lucide-react';
import ContasClientes from '@/components/integracoes/ContasClientes';
import PortaoAutenticador from '@/components/admin/PortaoAutenticador';
import RegistroAdmin from '@/components/admin/RegistroAdmin';
import VisaoGeralAdmin from '@/components/admin/VisaoGeralAdmin';
import ModoSuporteView from '@/components/admin/ModoSuporteView';
import AvisosGerais from '@/components/admin/AvisosGerais';
import EquipeAdmin from '@/components/admin/EquipeAdmin';
import { NOMES_PAPEIS, papelValido, pode, type Papel } from '@/lib/admin-permissoes';

// Administração geral do CRM: só o administrador vê esta aba, e só depois
// de passar pelo autenticador do celular.

type Estado = 'carregando' | 'nao_admin' | 'sem_fator' | 'precisa_codigo' | 'ok' | 'erro';
type Aba = 'geral' | 'contas' | 'avisos' | 'equipe' | 'registro';

const INATIVIDADE_MS = 30 * 60 * 1000;

export default function AdminView() {
  const [estado, setEstado] = useState<Estado>('carregando');
  const [motivoTrava, setMotivoTrava] = useState('');
  const [alertas, setAlertas] = useState(0);
  const [papel, setPapel] = useState<Papel>('leitura');
  const [aba, setAba] = useState<Aba>('geral');
  const [suporte, setSuporte] = useState<{ sessaoId: string; nome: string } | null>(null);
  const ultimaAtividade = useRef(0);

  const carregarStatus = useCallback(async () => {
    try {
      const resposta = await fetch('/api/admin/status', { cache: 'no-store' });
      const dados = (await resposta.json()) as { admin?: boolean; autenticador?: string; alertasSemana?: number; papel?: string };
      if (!dados.admin) return setEstado('nao_admin');
      if (dados.autenticador === 'sem_fator') return setEstado('sem_fator');
      if (dados.autenticador === 'precisa_codigo') return setEstado('precisa_codigo');
      setAlertas(dados.alertasSemana || 0);
      setPapel(papelValido(dados.papel) || 'dono');
      ultimaAtividade.current = Date.now();
      setEstado('ok');
    } catch {
      setEstado('erro');
    }
  }, []);

  useEffect(() => {
    let ativo = true;
    void (async () => { if (ativo) await carregarStatus(); })();
    return () => { ativo = false; };
  }, [carregarStatus]);

  // Trava sozinha depois de 30 minutos parada.
  useEffect(() => {
    if (estado !== 'ok') return;
    const marcar = () => { ultimaAtividade.current = Date.now(); };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    eventos.forEach((nome) => window.addEventListener(nome, marcar, { passive: true }));
    const relogio = window.setInterval(() => {
      if (Date.now() - ultimaAtividade.current > INATIVIDADE_MS) {
        setMotivoTrava('A administração ficou 30 minutos parada e travou por segurança. Digite o código para voltar.');
        setEstado('precisa_codigo');
      }
    }, 30_000);
    return () => {
      eventos.forEach((nome) => window.removeEventListener(nome, marcar));
      window.clearInterval(relogio);
    };
  }, [estado]);

  const pedirCodigo = useCallback((mensagem?: string) => {
    setMotivoTrava(mensagem || 'Por segurança, digite o código do autenticador de novo.');
    setEstado('precisa_codigo');
  }, []);

  return (
    <div className="space-y-6">
      <section className="obs-hero rounded-3xl p-5 sm:p-7">
        <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-text">
          <ShieldCheck className="h-4 w-4" /> Só você vê esta área
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Administração geral</h1>
        <p className="mt-2 text-sm text-zinc-300">Crie, acompanhe e controle as contas dos estúdios que usam o seu CRM. Tudo o que você faz aqui fica registrado.</p>
      </section>

      {estado === 'carregando' && (
        <div role="status" className="space-y-3"><p className="flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Conferindo o acesso...</p><div className="obs-shimmer h-24 rounded-2xl" /></div>
      )}
      {estado === 'erro' && <p className="text-sm text-rose-300">Não foi possível conferir o acesso. Recarregue a página.</p>}
      {estado === 'nao_admin' && <p className="text-sm text-zinc-400">Esta área é só do administrador do CRM.</p>}

      {(estado === 'sem_fator' || estado === 'precisa_codigo') && (
        <PortaoAutenticador
          modo={estado}
          motivo={motivoTrava}
          onLiberado={() => { setMotivoTrava(''); setEstado('carregando'); void carregarStatus(); }}
        />
      )}

      {estado === 'ok' && suporte && (
        <ModoSuporteView sessaoId={suporte.sessaoId} nome={suporte.nome} onPrecisaCodigo={pedirCodigo} onSair={() => { setSuporte(null); setAba('contas'); }} />
      )}

      {estado === 'ok' && !suporte && (
        <>
          {alertas > 0 && (
            <motion.button initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} type="button" onClick={() => setAba('registro')} className="flex w-full items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-left text-sm text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span><strong>{alertas} alerta(s) de segurança nos últimos 7 dias</strong>, como entrada na administração por um aparelho novo. Toque para ver no registro.</span>
            </motion.button>
          )}
          {papel !== 'dono' && (
            <p className="rounded-2xl border border-white/[0.08] bg-card/60 p-3 text-xs text-zinc-400">Seu nível de acesso: <strong className="text-zinc-200">{NOMES_PAPEIS[papel].nome}</strong>. {NOMES_PAPEIS[papel].explica}</p>
          )}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Seções da administração">
            {([
              { id: 'geral', rotulo: 'Visão geral', icone: LayoutDashboard, mostra: true },
              { id: 'contas', rotulo: 'Contas', icone: Users, mostra: true },
              { id: 'avisos', rotulo: 'Avisos', icone: Megaphone, mostra: pode(papel, 'avisos') },
              { id: 'equipe', rotulo: 'Equipe', icone: UsersRound, mostra: pode(papel, 'equipe') },
              { id: 'registro', rotulo: 'Registro de ações', icone: ScrollText, mostra: true },
            ] as const).filter((item) => item.mostra).map(({ id, rotulo, icone: Icone }) => (
              <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
                className={`relative inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${aba === id ? 'border-emerald-500/30 text-emerald-100' : 'border-white/[0.08] text-zinc-400 hover:text-zinc-100'}`}>
                {aba === id && <SlidingTabIndicator layoutId="admin-aba" className="rounded-xl bg-emerald-500/15" />}
                <Icone className="relative h-4 w-4" /> <span className="relative">{rotulo}</span>
              </button>
            ))}
          </div>
          <PageTransition id={aba}>
          {aba === 'geral' && <VisaoGeralAdmin onPrecisaCodigo={pedirCodigo} onIrParaContas={() => setAba('contas')} />}
          {aba === 'contas' && <ContasClientes papel={papel} onPrecisaCodigo={pedirCodigo} onAbrirSuporte={(sessaoId, nome) => setSuporte({ sessaoId, nome })} />}
          {aba === 'avisos' && pode(papel, 'avisos') && <AvisosGerais onPrecisaCodigo={pedirCodigo} />}
          {aba === 'equipe' && pode(papel, 'equipe') && <EquipeAdmin onPrecisaCodigo={pedirCodigo} />}
          {aba === 'registro' && <RegistroAdmin onPrecisaCodigo={pedirCodigo} />}
          </PageTransition>
        </>
      )}
    </div>
  );
}
