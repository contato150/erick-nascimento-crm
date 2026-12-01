'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Search } from 'lucide-react';

// Registro de todas as ações do administrador. Ninguém consegue apagar.

interface Registro {
  id: number;
  criado_em: string;
  admin_email: string | null;
  acao: string;
  conta_alvo_email: string | null;
  motivo: string | null;
  resultado: 'ok' | 'falhou' | 'alerta';
  detalhes: Record<string, unknown> | null;
  ip: string | null;
  navegador: string | null;
}

const NOMES_ACOES: Record<string, string> = {
  criar_conta: 'Criou conta',
  novo_link_acesso: 'Gerou link de acesso',
  suspender: 'Suspendeu conta',
  reativar: 'Reativou conta',
  derrubar_sessoes: 'Derrubou as sessões',
  somente_leitura: 'Colocou em somente leitura',
  definir_plano: 'Mudou o plano',
  suporte_iniciar: 'Abriu o modo suporte',
  suporte_encerrar: 'Encerrou o modo suporte',
  login_aparelho_novo: 'Entrou de um aparelho novo',
  encerrar: 'Encerrou conta',
  apagar: 'Apagou conta de vez',
  exportar_dados: 'Exportou os dados da conta',
  aviso_criar: 'Publicou aviso geral',
  aviso_desativar: 'Tirou aviso geral',
  equipe_adicionar: 'Adicionou pessoa à equipe',
  equipe_mudar_papel: 'Mudou o nível de acesso',
  equipe_remover: 'Tirou pessoa da equipe',
  cobranca_ativar: 'Ativou a cobrança automática',
  cobranca_cancelar: 'Cancelou a cobrança automática',
};

const CORES: Record<Registro['resultado'], string> = {
  ok: 'bg-emerald-500/10 text-emerald-300',
  falhou: 'bg-rose-500/10 text-rose-300',
  alerta: 'bg-amber-400/15 text-amber-200',
};

function dataHora(valor: string) {
  const data = new Date(valor);
  return Number.isFinite(data.getTime())
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(data)
    : valor;
}

function celulaCsv(valor: unknown) {
  const texto = valor === null || valor === undefined ? '' : typeof valor === 'string' ? valor : JSON.stringify(valor);
  return `"${texto.replace(/"/g, '""')}"`;
}

export default function RegistroAdmin({ onPrecisaCodigo }: { onPrecisaCodigo: (mensagem?: string) => void }) {
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const resposta = await fetch('/api/admin/auditoria', { cache: 'no-store' });
        const dados = (await resposta.json()) as { ok?: boolean; codigo?: string; error?: string; registros?: Registro[] };
        if (!ativo) return;
        if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo(dados.error);
        if (!resposta.ok || !dados.ok) return setErro(dados.error || 'Não foi possível ler o registro.');
        setRegistros(dados.registros || []);
      } catch {
        if (ativo) setErro('Não foi possível ler o registro.');
      }
    })();
    return () => { ativo = false; };
  }, [onPrecisaCodigo]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!registros || !termo) return registros || [];
    return registros.filter((item) =>
      [item.conta_alvo_email, item.motivo, NOMES_ACOES[item.acao] || item.acao, item.ip].some((campo) => (campo || '').toLowerCase().includes(termo)));
  }, [registros, busca]);

  function exportar() {
    const cabecalho = ['data', 'admin', 'acao', 'conta', 'motivo', 'resultado', 'detalhes', 'ip', 'navegador'];
    const linhas = filtrados.map((item) => [
      item.criado_em, item.admin_email, item.acao, item.conta_alvo_email, item.motivo, item.resultado, item.detalhes, item.ip, item.navegador,
    ].map(celulaCsv).join(','));
    const arquivo = new Blob([`﻿${cabecalho.join(',')}\n${linhas.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement('a');
    link.href = url;
    link.download = `registro-administracao-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-zinc-50">Registro de ações</h2>
          <p className="mt-1 text-xs text-zinc-400">Tudo o que foi feito na administração: quem, quando, de onde e por quê. Não pode ser alterado nem apagado.</p>
        </div>
        <button type="button" onClick={exportar} disabled={!filtrados.length} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.05] disabled:opacity-50">
          <Download className="h-4 w-4" /> Baixar planilha (CSV)
        </button>
      </div>

      <label className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-obsidian px-3">
        <Search className="h-4 w-4 text-zinc-500" />
        <input value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Buscar por e-mail, ação ou motivo" className="w-full bg-transparent text-base text-white outline-none placeholder:text-zinc-500 sm:text-sm" />
      </label>

      {erro && <p role="alert" className="mt-4 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{erro}</p>}
      {!registros && !erro && <p className="mt-4 flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>}
      {registros && !filtrados.length && <p className="mt-4 text-sm text-zinc-400">Nenhuma ação registrada ainda.</p>}

      {filtrados.length > 0 && (
        <ul className="mt-4 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08]">
          {filtrados.map((item) => (
            <li key={item.id} className="p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-zinc-100">{NOMES_ACOES[item.acao] || item.acao}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CORES[item.resultado]}`}>
                  {item.resultado === 'ok' ? 'Feito' : item.resultado === 'falhou' ? 'Falhou' : 'Alerta'}
                </span>
                <span className="text-xs text-zinc-500">{dataHora(item.criado_em)}</span>
              </div>
              {item.conta_alvo_email && <p className="mt-1 text-xs text-zinc-300">Conta: {item.conta_alvo_email}</p>}
              {item.motivo && <p className="mt-1 text-xs text-zinc-400">Motivo: {item.motivo}</p>}
              <p className="mt-1 truncate text-[11px] text-zinc-500">{item.ip ? `IP ${item.ip} · ` : ''}{item.navegador || ''}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
