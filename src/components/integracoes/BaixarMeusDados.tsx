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
    <section className="rounded-3xl border border-linha obs-card p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="rounded-xl border border-linha bg-superficie-suave p-2.5 text-texto"><Download className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-texto">Baixar meus dados</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-texto-suave">Gera um arquivo com tudo o que está na sua conta: clientes, contratos, agenda, financeiro e conversas. Senhas e chaves de acesso não vão no arquivo.</p>
          </div>
        </div>
        <button type="button" onClick={() => void baixar()} disabled={ocupado} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave disabled:opacity-60">
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Baixar arquivo
        </button>
      </div>
      {erro && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
    </section>
  );
}
