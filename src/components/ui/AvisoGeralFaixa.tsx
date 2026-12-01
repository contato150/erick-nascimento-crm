'use client';

import { useEffect, useState } from 'react';
import { Info, Megaphone, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// Faixa com o aviso geral publicado pelo administrador do CRM.
// O cliente pode fechar; o aviso fechado não volta neste navegador.

interface Aviso { id: string; mensagem: string; tipo: 'info' | 'alerta' }
const CHAVE = 'crm-avisos-fechados';

function lerFechados(): string[] {
  try {
    const valor = JSON.parse(window.localStorage.getItem(CHAVE) || '[]');
    return Array.isArray(valor) ? valor.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export default function AvisoGeralFaixa() {
  const [avisos, setAvisos] = useState<Aviso[]>([]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const agora = new Date().toISOString();
      const { data, error } = await createClient()
        .from('avisos_gerais')
        .select('id, mensagem, tipo')
        .eq('ativo', true)
        .or(`expira_em.is.null,expira_em.gt.${agora}`)
        .order('criado_em', { ascending: false })
        .limit(3);
      if (!ativo || error || !data) return;
      const fechados = lerFechados();
      setAvisos((data as Aviso[]).filter((aviso) => !fechados.includes(aviso.id)));
    })();
    return () => { ativo = false; };
  }, []);

  function fechar(id: string) {
    setAvisos((atual) => atual.filter((aviso) => aviso.id !== id));
    try {
      window.localStorage.setItem(CHAVE, JSON.stringify([...lerFechados(), id].slice(-50)));
    } catch {
      // Sem armazenamento: o aviso some só até recarregar.
    }
  }

  if (avisos.length === 0) return null;
  return (
    <>
      {avisos.map((aviso) => {
        const alerta = aviso.tipo === 'alerta';
        const Icone = alerta ? Megaphone : Info;
        return (
          <div key={aviso.id} role="status" className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${alerta ? 'border-amber-400/30 bg-amber-400/10 text-amber-100' : 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-50'}`}>
            <Icone className={`mt-0.5 h-4 w-4 shrink-0 ${alerta ? 'text-amber-300' : 'text-emerald-300'}`} />
            <span className="min-w-0 flex-1 whitespace-pre-line">{aviso.mensagem}</span>
            <button type="button" onClick={() => fechar(aviso.id)} aria-label="Fechar aviso" className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/[0.06]">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </>
  );
}
