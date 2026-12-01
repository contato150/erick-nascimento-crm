'use client';

import { useState } from 'react';
import { CircleAlert, Download, Loader2 } from 'lucide-react';

// O cliente baixa uma cópia de todos os dados da conta dele (LGPD).
export default function BaixarMeusDados() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function baixar() {
    setErro('');
    setOcupado(true);
    try {
      const resposta = await fetch('/api/conta/exportar', { cache: 'no-store' });
      if (!resposta.ok) {
        const dados = (await resposta.json().catch(() => ({}))) as { error?: string };
        throw new Error(dados.error || 'Não foi possível gerar o arquivo.');
      }
      const blob = await resposta.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `meus-dados-crm-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível gerar o arquivo.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5 text-zinc-300"><Download className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-zinc-50">Baixar meus dados</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-400">Gera um arquivo com tudo o que está na sua conta: clientes, contratos, agenda, financeiro e conversas. Senhas e chaves de acesso não vão no arquivo.</p>
          </div>
        </div>
        <button type="button" onClick={() => void baixar()} disabled={ocupado} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-200 hover:bg-white/[0.05] disabled:opacity-60">
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Baixar arquivo
        </button>
      </div>
      {erro && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
    </section>
  );
}
