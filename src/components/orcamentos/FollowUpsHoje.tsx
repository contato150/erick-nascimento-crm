'use client';

import { useMemo, useState } from 'react';
import { BellOff, CalendarClock, CheckCircle2, ExternalLink, Send, UserX } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { enviarMensagemWhatsApp } from '@/lib/caixa-whatsapp';
import { formatarMoeda } from '@/lib/crm-format';
import {
  MAX_FOLLOWUPS,
  adiarFollowUp,
  diasDesde,
  followUpsEnviados,
  linkWhatsApp,
  mensagemFollowUpNumero,
  registrarFollowUpEnviado,
  semRespostaAposFollowUps,
  type OrcamentoFunil,
} from '@/lib/funil-orcamentos';

type Props = {
  aberto: boolean;
  onFechar: () => void;
  itens: OrcamentoFunil[];
  agora: number;
  envioPeloCrm: boolean;
  onAtualizado: (item: OrcamentoFunil) => void;
  onEncerrar: (item: OrcamentoFunil) => void;
  onNotificar: (mensagem: string, erro?: boolean) => void;
};

export default function FollowUpsHoje({ aberto, onFechar, itens, agora, envioPeloCrm, onAtualizado, onEncerrar, onNotificar }: Props) {
  const ordenados = useMemo(
    () => [...itens].sort((a, b) => Date.parse(a.proximo_followup_em || '') - Date.parse(b.proximo_followup_em || '')),
    [itens],
  );

  return (
    <ObsidianModal
      open={aberto}
      onClose={onFechar}
      title="Follow-ups de hoje"
      description="Clientes que receberam proposta e ainda não responderam. A mensagem já vem pronta, é só revisar e enviar."
      widthClassName="sm:max-w-2xl"
    >
      {ordenados.length === 0 ? (
        <div className="py-8 text-center text-sm text-zinc-400">
          <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-400" />
          Tudo em dia! Nenhum follow-up para hoje.
        </div>
      ) : (
        <ul className="space-y-3">
          {ordenados.map((item) => (
            <LinhaFollowUp
              key={item.id}
              item={item}
              agora={agora}
              envioPeloCrm={envioPeloCrm}
              onAtualizado={onAtualizado}
              onEncerrar={onEncerrar}
              onNotificar={onNotificar}
            />
          ))}
        </ul>
      )}
    </ObsidianModal>
  );
}

function LinhaFollowUp({ item, agora, envioPeloCrm, onAtualizado, onEncerrar, onNotificar }: Omit<Props, 'aberto' | 'onFechar' | 'itens'> & { item: OrcamentoFunil }) {
  const enviados = followUpsEnviados(item);
  const encerrar = semRespostaAposFollowUps(item);
  const numero = Math.min(enviados + 1, MAX_FOLLOWUPS);
  const [texto, setTexto] = useState(() => mensagemFollowUpNumero(item, numero));
  const [ocupado, setOcupado] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const diasSemResposta = diasDesde(item.ultima_msg_cliente_em || item.etapa_desde || item.updated_at, agora);
  const link = linkWhatsApp(item.cliente_telefone || '', texto.trim());

  const registrar = async () => {
    const salvo = await registrarFollowUpEnviado(item);
    onAtualizado(salvo);
    onNotificar(
      salvo.followups_enviados && salvo.followups_enviados >= MAX_FOLLOWUPS
        ? `Último follow-up para ${item.cliente_nome} registrado. Se não responder, o CRM sugere encerrar em 5 dias.`
        : `Follow-up ${salvo.followups_enviados} de ${MAX_FOLLOWUPS} enviado para ${item.cliente_nome}.`,
    );
  };

  const enviarPeloCrm = async () => {
    if (!texto.trim()) return;
    setOcupado(true);
    setErroEnvio(null);
    try {
      const resultado = await enviarMensagemWhatsApp({ telefone: item.cliente_telefone, mensagem: texto.trim(), leadId: item.id });
      if (!resultado.ok) {
        setErroEnvio(resultado.error || 'O WhatsApp recusou o envio.');
        return;
      }
      await registrar();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível enviar.', true);
    } finally {
      setOcupado(false);
    }
  };

  const abrirNoWhatsApp = async () => {
    if (link) window.open(link, '_blank', 'noopener');
    setOcupado(true);
    try {
      await registrar();
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível registrar.', true);
    } finally {
      setOcupado(false);
    }
  };

  const adiar = async () => {
    setOcupado(true);
    try {
      const salvo = await adiarFollowUp(item, 1);
      onAtualizado(salvo);
      onNotificar(`Lembrete de ${item.cliente_nome} adiado para amanhã.`);
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível adiar.', true);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <li className={`rounded-2xl border p-3 sm:p-4 ${encerrar ? 'border-rose-500/30 bg-rose-500/[0.05]' : 'border-amber-400/25 bg-amber-500/[0.04]'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-white">{item.cliente_nome}</p>
          <p className="text-xs text-zinc-400">
            {item.tipo_trabalho || 'Sem tipo'}
            {Number(item.valor_estimado) > 0 && <> · <span className="font-semibold text-gold-text">{formatarMoeda(item.valor_estimado)}</span></>}
            {' · '}sem resposta há {diasSemResposta} {diasSemResposta === 1 ? 'dia' : 'dias'}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${encerrar ? 'bg-rose-500/15 text-rose-200' : 'bg-amber-500/15 text-amber-200'}`}>
          {encerrar ? `${MAX_FOLLOWUPS} lembretes sem resposta` : `Follow-up ${numero} de ${MAX_FOLLOWUPS}`}
        </span>
      </div>

      {encerrar ? (
        <p className="mt-3 text-sm text-zinc-300">
          Você já mandou {MAX_FOLLOWUPS} lembretes e o cliente não respondeu. Sugestão: marcar como <strong>não fechado</strong> para limpar o funil. Se ele voltar a falar, o orçamento continua no histórico.
        </p>
      ) : (
        <label className="mt-3 block">
          <span className="sr-only">Mensagem de follow-up</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3}
            className="w-full resize-y rounded-xl border border-white/[0.1] bg-obsidian px-3 py-2 text-base text-white outline-none focus:border-emerald-400 sm:text-sm" />
        </label>
      )}

      {erroEnvio && (
        <p role="alert" className="mt-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          {erroEnvio} Use &quot;Abrir no WhatsApp&quot; para mandar pelo celular.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {encerrar ? (
          <>
            <button type="button" disabled={ocupado} onClick={() => onEncerrar(item)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-rose-500/90 px-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50">
              <UserX className="h-4 w-4" /> Marcar como não fechado
            </button>
            <button type="button" disabled={ocupado} onClick={() => void adiar()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/[0.1] px-3 text-xs font-semibold text-zinc-200 hover:border-white/20 disabled:opacity-50">
              <CalendarClock className="h-4 w-4" /> Esperar mais um dia
            </button>
          </>
        ) : (
          <>
            {envioPeloCrm && (
              <button type="button" disabled={ocupado || !texto.trim()} onClick={() => void enviarPeloCrm()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50">
                <Send className="h-4 w-4" /> {ocupado ? 'Enviando' : 'Enviar pelo CRM'}
              </button>
            )}
            {link && (
              <button type="button" disabled={ocupado} onClick={() => void abrirNoWhatsApp()}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50 ${envioPeloCrm ? 'border border-white/[0.1] text-zinc-200 hover:border-white/20' : 'bg-emerald-500 font-bold text-zinc-950 hover:bg-emerald-400'}`}>
                <ExternalLink className="h-4 w-4" /> Abrir no WhatsApp
              </button>
            )}
            <button type="button" disabled={ocupado} onClick={() => void adiar()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-zinc-400 hover:text-zinc-100 disabled:opacity-50">
              <BellOff className="h-4 w-4" /> Lembrar amanhã
            </button>
            <button type="button" disabled={ocupado} onClick={() => onEncerrar(item)}
              className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-zinc-500 hover:text-rose-300 disabled:opacity-50">
              <UserX className="h-4 w-4" /> Não fechou
            </button>
          </>
        )}
      </div>
    </li>
  );
}
