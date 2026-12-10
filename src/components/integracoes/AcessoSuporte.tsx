'use client';

import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatarDataHoraLocal } from '@/lib/crm-format';

// O cliente decide se o suporte pode ver a conta dele (só leitura) e vê
// cada acesso que o suporte fez, com o motivo.

interface SessaoSuporte {
  id: string;
  motivo: string;
  iniciada_em: string;
  expira_em: string;
  encerrada_em: string | null;
  encerrada_por: string | null;
}

function duracao(sessao: SessaoSuporte) {
  const fim = sessao.encerrada_em ? Date.parse(sessao.encerrada_em) : Math.min(Date.now(), Date.parse(sessao.expira_em));
  const minutos = Math.max(1, Math.round((fim - Date.parse(sessao.iniciada_em)) / 60000));
  return `${minutos} min`;
}

export default function AcessoSuporte() {
  const [permitido, setPermitido] = useState<boolean | null>(null);
  const [sessoes, setSessoes] = useState<SessaoSuporte[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const supabase = createClient();
    const [config, lista] = await Promise.all([
      supabase.from('configuracoes_usuario').select('suporte_permitido').maybeSingle(),
      supabase.from('admin_sessoes_suporte').select('id, motivo, iniciada_em, expira_em, encerrada_em, encerrada_por').order('iniciada_em', { ascending: false }).limit(20),
    ]);
    // Sem a coluna (banco ainda não atualizado): não mostra o cartão.
    if (config.error) return setPermitido(null);
    setPermitido(Boolean(config.data?.suporte_permitido));
    setSessoes((lista.data as SessaoSuporte[] | null) || []);
  }, []);

  useEffect(() => {
    let ativo = true;
    void (async () => { if (ativo) await carregar(); })();
    return () => { ativo = false; };
  }, [carregar]);

  async function alternar() {
    if (permitido === null) return;
    setErro('');
    setOcupado(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('definir_acesso_suporte', { permitir: !permitido });
      if (error) throw new Error('Não foi possível salvar agora.');
      await carregar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar agora.');
    } finally {
      setOcupado(false);
    }
  }

  if (permitido === null) return null;

  return (
    <section className="rounded-3xl border border-linha obs-card p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="rounded-xl border border-destaque bg-destaque/30 p-2.5 text-texto-suave"><LifeBuoy className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-texto">Acesso do suporte</h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-texto-suave">
              Ligue quando pedir ajuda: o suporte do CRM poderá <strong>ver</strong> a sua conta por até 30 minutos, sem conseguir alterar nada. Cada acesso aparece aqui embaixo, com o motivo. Você pode desligar a qualquer momento, e o acesso para na hora.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={permitido}
          aria-label="Permitir acesso do suporte"
          disabled={ocupado}
          onClick={() => void alternar()}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${permitido ? 'bg-destaque' : 'bg-superficie-suave'}`}
        >
          <span className={`inline-block h-6 w-6 rounded-full bg-superficie shadow transition-transform ${permitido ? 'translate-x-7' : 'translate-x-1'}`} />
          {ocupado && <Loader2 className="absolute -left-6 h-4 w-4 animate-spin text-texto-suave" />}
        </button>
      </div>
      <p className="mt-3 text-xs font-semibold text-texto">{permitido ? 'Permitido: o suporte pode ver a sua conta.' : 'Desligado: o suporte não consegue ver a sua conta.'}</p>
      {erro && <p role="alert" className="mt-3 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>}

      <h3 className="mt-5 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">Histórico de acessos do suporte</h3>
      {sessoes.length === 0 ? (
        <p className="mt-2 text-sm text-texto-suave">Nenhum acesso até agora.</p>
      ) : (
        <ul className="mt-2 divide-y divide-linha rounded-2xl border border-linha">
          {sessoes.map((sessao) => (
            <li key={sessao.id} className="p-3 text-sm">
              <p className="text-texto">{formatarDataHoraLocal(sessao.iniciada_em)} · {duracao(sessao)}</p>
              <p className="text-xs text-texto-suave">Motivo: {sessao.motivo}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
