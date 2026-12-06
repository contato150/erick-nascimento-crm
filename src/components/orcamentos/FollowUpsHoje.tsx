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
        <div className="py-8 text-center text-sm text-texto-suave">
          <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-sucesso" />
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
    <li className={`rounded-2xl border p-3 sm:p-4 ${encerrar ? 'border-alerta/40 bg-superficie' : 'border-aviso/25 bg-superficie'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-texto">{item.cliente_nome}</p>
          <p className="text-xs text-texto-suave">
            {item.tipo_trabalho || 'Sem tipo'}
            {Number(item.valor_estimado) > 0 && <> · <span className="font-semibold text-texto-destaque">{formatarMoeda(item.valor_estimado)}</span></>}
            {' · '}sem resposta há {diasSemResposta} {diasSemResposta === 1 ? 'dia' : 'dias'}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${encerrar ? 'bg-superficie text-alerta border-alerta/40 border' : 'bg-superficie text-aviso border border-aviso/40'}`}>
          {encerrar ? `${MAX_FOLLOWUPS} lembretes sem resposta` : `Follow-up ${numero} de ${MAX_FOLLOWUPS}`}
        </span>
      </div>

      {encerrar ? (
        <p className="mt-3 text-sm text-texto">
          Você já mandou {MAX_FOLLOWUPS} lembretes e o cliente não respondeu. Sugestão: marcar como <strong>não fechado</strong> para limpar o funil. Se ele voltar a falar, o orçamento continua no histórico.
        </p>
      ) : (
        <label className="mt-3 block">
          <span className="sr-only">Mensagem de follow-up</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3}
            className="w-full resize-y rounded-xl border border-linha bg-fundo px-3 py-2 text-base text-texto outline-none focus:border-primaria sm:text-sm" />
        </label>
      )}

      {erroEnvio && (
        <p role="alert" className="mt-2 rounded-xl border border-alerta/40 bg-superficie px-3 py-2 text-xs text-alerta">
          {erroEnvio} Use &quot;Abrir no WhatsApp&quot; para mandar pelo celular.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {encerrar ? (
          <>
            <button type="button" disabled={ocupado} onClick={() => onEncerrar(item)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-superficie px-3 text-xs font-bold text-texto hover:bg-alerta disabled:opacity-50 border-alerta/40 border">
              <UserX className="h-4 w-4" /> Marcar como não fechado
            </button>
            <button type="button" disabled={ocupado} onClick={() => void adiar()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:border-linha-forte disabled:opacity-50">
              <CalendarClock className="h-4 w-4" /> Esperar mais um dia
            </button>
          </>
        ) : (
          <>
            {envioPeloCrm && (
              <button type="button" disabled={ocupado || !texto.trim()} onClick={() => void enviarPeloCrm()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
                <Send className="h-4 w-4" /> {ocupado ? 'Enviando' : 'Enviar pelo CRM'}
              </button>
            )}
            {link && (
              <button type="button" disabled={ocupado} onClick={() => void abrirNoWhatsApp()}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:opacity-50 ${envioPeloCrm ? 'border border-linha text-texto hover:border-linha-forte' : 'bg-primaria font-bold text-texto-sobre-primaria hover:bg-primaria/90'}`}>
                <ExternalLink className="h-4 w-4" /> Abrir no WhatsApp
              </button>
            )}
            <button type="button" disabled={ocupado} onClick={() => void adiar()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-texto-suave hover:text-texto disabled:opacity-50">
              <BellOff className="h-4 w-4" /> Lembrar amanhã
            </button>
            <button type="button" disabled={ocupado} onClick={() => onEncerrar(item)}
              className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-texto-suave hover:text-alerta disabled:opacity-50">
              <UserX className="h-4 w-4" /> Não fechou
            </button>
          </>
        )}
      </div>
    </li>
  );
}
