'use client';

import { useState, type FormEvent } from 'react';
import { CircleAlert, Loader2, X } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { confirmarCodigo } from '@/lib/autenticador-cliente';

// Janela de confirmação das ações perigosas sobre uma conta.
// Pede motivo + código novo do autenticador (e o e-mail, para suspender).

export type AcaoConta = 'suspender' | 'reativar' | 'derrubar_sessoes' | 'somente_leitura' | 'suporte' | 'encerrar' | 'apagar' | 'exportar';
const PEDE_EMAIL: AcaoConta[] = ['suspender', 'encerrar', 'apagar'];
const AVISA_CLIENTE: AcaoConta[] = ['suspender', 'somente_leitura', 'encerrar', 'reativar'];

const TEXTOS: Record<AcaoConta, { titulo: string; explica: string; botao: string; perigo: boolean }> = {
  suspender: {
    titulo: 'Suspender conta',
    explica: 'O cliente sai na hora de todos os aparelhos e não consegue mais entrar. Os dados dele ficam guardados e você pode reativar quando quiser.',
    botao: 'Suspender agora',
    perigo: true,
  },
  reativar: {
    titulo: 'Reativar conta',
    explica: 'O cliente volta a entrar normalmente, com todos os dados como estavam.',
    botao: 'Reativar',
    perigo: false,
  },
  suporte: {
    titulo: 'Abrir modo suporte',
    explica: 'Você vai ver a conta deste cliente só para leitura, por 30 minutos. Não dá para alterar nada. O cliente vê este acesso, com o motivo, no histórico dele.',
    botao: 'Abrir modo suporte',
    perigo: false,
  },
  somente_leitura: {
    titulo: 'Colocar em somente leitura',
    explica: 'O cliente continua entrando e vendo tudo, mas não consegue criar nem alterar nada até você reativar. Bom para pagamento atrasado.',
    botao: 'Ativar somente leitura',
    perigo: true,
  },
  encerrar: {
    titulo: 'Encerrar conta',
    explica: 'O cliente sai na hora e não entra mais. Os dados ficam guardados por 30 dias: nesse prazo você ainda pode reativar. Depois dos 30 dias aparece o botão "Apagar de vez". Dica: antes de encerrar, use "Exportar dados" para entregar uma cópia ao cliente.',
    botao: 'Encerrar conta',
    perigo: true,
  },
  apagar: {
    titulo: 'Apagar de vez',
    explica: 'Apaga para sempre todos os dados deste cliente (clientes, contratos, agenda, financeiro, conversas) e o login dele. Não tem como desfazer. O registro de auditoria continua guardado.',
    botao: 'Apagar para sempre',
    perigo: true,
  },
  exportar: {
    titulo: 'Exportar dados da conta',
    explica: 'Baixa um arquivo com todos os dados deste cliente (sem senhas nem chaves). Use quando o cliente pedir uma cópia dos dados ou antes de encerrar a conta.',
    botao: 'Baixar arquivo',
    perigo: false,
  },
  derrubar_sessoes: {
    titulo: 'Derrubar todas as sessões',
    explica: 'O cliente sai de todos os aparelhos (celular, computador) e precisa entrar de novo com a senha. Use se houver suspeita de invasão ou aparelho perdido.',
    botao: 'Derrubar sessões',
    perigo: true,
  },
};

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';

export default function AcaoContaModal({ acao, conta, onFechar, onFeito }: {
  acao: AcaoConta;
  conta: { id: string; email: string; nome: string };
  onFechar: () => void;
  onFeito: (mensagem: string, dados?: { sessaoId?: string }) => void;
}) {
  const textos = TEXTOS[acao];
  const [motivo, setMotivo] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [avisarCliente, setAvisarCliente] = useState(true);

  const pronto = motivo.trim().length >= 5 && codigo.length === 6
    && (!PEDE_EMAIL.includes(acao) || confirmacao.trim().toLowerCase() === conta.email.toLowerCase());

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!pronto) return;
    setErro('');
    setOcupado(true);
    try {
      await confirmarCodigo(codigo);
      if (acao === 'exportar') {
        const arquivo = await fetch(`/api/admin/contas/exportar?user_id=${encodeURIComponent(conta.id)}&motivo=${encodeURIComponent(motivo)}`);
        if (!arquivo.ok) {
          const falha = (await arquivo.json().catch(() => ({}))) as { error?: string };
          throw new Error(falha.error || 'Não foi possível exportar.');
        }
        const blob = await arquivo.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `dados-${conta.email.replace(/[^a-z0-9]+/gi, '-')}-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(link.href);
        onFeito(`Arquivo com os dados de ${conta.nome} baixado.`);
        return;
      }
      const resposta = acao === 'suporte'
        ? await fetch('/api/admin/suporte', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acao: 'iniciar', user_id: conta.id, motivo }),
        })
        : await fetch('/api/admin/contas/acao', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acao, user_id: conta.id, motivo, confirmacao, avisar_cliente: avisarCliente }),
        });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; sessoesEncerradas?: number; sessaoId?: string };
      if (!resposta.ok || !dados.ok) throw new Error(dados.error || 'A ação não foi feita.');
      if (acao === 'suporte') {
        onFeito('', { sessaoId: dados.sessaoId });
        return;
      }
      onFeito(acao === 'suspender'
        ? `${conta.nome} foi suspensa.`
        : acao === 'encerrar'
          ? `${conta.nome} foi encerrada. Os dados ficam guardados por 30 dias.`
        : acao === 'apagar'
          ? `${conta.nome} foi apagada de vez.`
        : acao === 'somente_leitura'
          ? `${conta.nome} agora está em somente leitura.`
        : acao === 'reativar'
          ? `${conta.nome} foi reativada.`
          : `Sessões de ${conta.nome} derrubadas (${dados.sessoesEncerradas ?? 0}).`);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'A ação não foi feita.');
      setCodigo('');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <JanelaNoTopo>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="presentation" onClick={onFechar}>
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="acao-conta-titulo"
          onClick={(evento) => evento.stopPropagation()}
          onSubmit={enviar}
          className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-card p-5 sm:rounded-3xl sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="acao-conta-titulo" className="text-lg font-bold text-white">{textos.titulo}</h2>
              <p className="truncate text-xs text-zinc-400">{conta.nome} · {conta.email}</p>
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.05]"><X className="h-4 w-4" /></button>
          </div>
          <p className="mt-3 text-sm text-zinc-300">{textos.explica}</p>

          <p className="mt-3 text-[11px] text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
          <label className="mt-2 block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Motivo (fica no registro) <span className="text-rose-400" aria-hidden="true">*</span></span>
            <textarea value={motivo} onChange={(evento) => setMotivo(evento.target.value)} rows={2} maxLength={500} placeholder="Ex.: mensalidade de novembro em atraso" className={`${INPUT} py-2`} />
          </label>

          {PEDE_EMAIL.includes(acao) && (
            <label className="mt-3 block">
              <span className="mb-1.5 block text-xs font-medium text-zinc-300">Para confirmar, digite o e-mail da conta <span className="text-rose-400" aria-hidden="true">*</span></span>
              <input value={confirmacao} onChange={(evento) => setConfirmacao(evento.target.value)} autoCapitalize="none" spellCheck={false} placeholder={conta.email} className={INPUT} />
            </label>
          )}

          {AVISA_CLIENTE.includes(acao) && (
            <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] p-3">
              <input type="checkbox" checked={avisarCliente} onChange={(evento) => setAvisarCliente(evento.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-500" />
              <span className="text-sm text-zinc-200">
                Avisar o cliente por e-mail
                <span className="mt-0.5 block text-[11px] text-zinc-500">Só sai se o envio de e-mail estiver ligado. O motivo não vai no e-mail.</span>
              </span>
            </label>
          )}

          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Código do autenticador (6 números) <span className="text-rose-400" aria-hidden="true">*</span></span>
            <input value={codigo} onChange={(evento) => setCodigo(evento.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className={`${INPUT} font-mono tracking-[0.3em]`} />
          </label>

          {!pronto && !erro && (
            <p className="mt-3 text-xs text-amber-200">Para liberar o botão: escreva o motivo (pelo menos 5 letras){PEDE_EMAIL.includes(acao) ? ', digite o e-mail da conta' : ''} e o código de 6 números.</p>
          )}
          {erro && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-white/[0.05]">Cancelar</button>
            <button type="submit" disabled={!pronto || ocupado} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${textos.perigo ? 'bg-rose-500 text-white hover:bg-rose-400' : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'}`}>
              {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} {textos.botao}
            </button>
          </div>
        </form>
      </div>
    </JanelaNoTopo>
  );
}
