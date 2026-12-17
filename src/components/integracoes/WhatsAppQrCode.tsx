'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Loader2, LogOut, QrCode, RefreshCw, Smartphone } from 'lucide-react';

// WhatsApp por QR Code, como o WhatsApp Web: a pessoa escaneia com o celular
// e cada cliente novo que escreve vira lead no funil, com notificação.
// Só aparece quando o servidor do CRM tem a ponte configurada (PONTE_CHAVE).

type Status = 'parado' | 'iniciando' | 'qr' | 'conectado' | 'reconectando' | 'expirado' | 'desconectado';

interface Estado {
  status: Status;
  qr: string | null;
  numero: string | null;
  nome: string | null;
  erro: string | null;
}

interface Resposta {
  ok?: boolean;
  disponivel?: boolean;
  online?: boolean;
  estado?: Estado | null;
  error?: string;
}

function formatarNumero(numero: string | null) {
  if (!numero) return '';
  const d = numero.replace(/\D/g, '');
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : `+${d}`;
}

export default function WhatsAppQrCode() {
  const [carregando, setCarregando] = useState(true);
  const [disponivel, setDisponivel] = useState(false);
  const [online, setOnline] = useState(true);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);
  const montado = useRef(true);

  const atualizar = useCallback(async () => {
    try {
      const r = await fetch('/api/whatsapp/qr', { cache: 'no-store' });
      const dados = (await r.json().catch(() => ({}))) as Resposta;
      if (!montado.current) return;
      setDisponivel(dados.disponivel === true);
      setOnline(dados.online !== false);
      setEstado(dados.estado ?? null);
    } finally {
      if (montado.current) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    montado.current = true;
    void atualizar();
    return () => { montado.current = false; };
  }, [atualizar]);

  // Enquanto espera o QR Code ser escaneado (ou a conexão abrir), confere a cada 2 s.
  const status = estado?.status;
  const aguardando = status === 'qr' || status === 'iniciando' || status === 'reconectando';
  useEffect(() => {
    if (!aguardando) return;
    const id = setInterval(() => void atualizar(), 2000);
    return () => clearInterval(id);
  }, [aguardando, atualizar]);

  async function conectar() {
    setMensagem(null);
    setOcupado(true);
    try {
      const r = await fetch('/api/whatsapp/qr', { method: 'POST' });
      const dados = (await r.json().catch(() => ({}))) as Resposta;
      if (!r.ok || !dados.ok) {
        setMensagem({ texto: dados.error || 'Não foi possível gerar o QR Code.', erro: true });
        return;
      }
      setOnline(true);
      setEstado(dados.estado ?? null);
    } finally {
      setOcupado(false);
    }
  }

  async function desconectar() {
    setMensagem(null);
    setOcupado(true);
    try {
      const r = await fetch('/api/whatsapp/qr', { method: 'DELETE' });
      const dados = (await r.json().catch(() => ({}))) as Resposta;
      if (!r.ok || !dados.ok) {
        setMensagem({ texto: dados.error || 'Não foi possível desconectar.', erro: true });
        return;
      }
      setConfirmarSaida(false);
      setEstado({ status: 'parado', qr: null, numero: null, nome: null, erro: null });
      setMensagem({ texto: 'WhatsApp desconectado do CRM. Seu WhatsApp continua normal no celular.', erro: false });
    } finally {
      setOcupado(false);
    }
  }

  if (carregando || !disponivel) return null;

  const conectado = status === 'conectado';
  const botaoPrincipal = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:opacity-60';

  return (
    <section className="rounded-3xl border border-linha obs-card p-4 sm:p-6">
      <div className="flex min-w-0 items-start gap-3">
        <span className="rounded-xl border border-linha bg-superficie-suave p-2.5 text-sucesso"><QrCode className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-texto">WhatsApp</h2>
            {conectado && <span className="rounded-full bg-sucesso/15 px-2 py-0.5 text-xs font-bold text-sucesso">Conectado</span>}
            {status === 'reconectando' && <span className="rounded-full bg-aviso/15 px-2 py-0.5 text-xs font-bold text-aviso">Reconectando</span>}
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-texto-suave">
            Conecte como no WhatsApp Web. Cada cliente novo que escrever vira lead em Orçamentos, e você recebe uma notificação. Pode responder pelo CRM ou pelo celular: as respostas do celular também aparecem na conversa do CRM.
          </p>
        </div>
      </div>

      {mensagem && (
        <div className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-sm ${mensagem.erro ? 'border-alerta/30 text-alerta' : 'border-sucesso/30 text-sucesso'}`}>
          {mensagem.erro ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{mensagem.texto}</span>
        </div>
      )}

      {!online && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-aviso/30 p-3 text-sm text-aviso">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>O servidor que mantém a conexão do WhatsApp está desligado agora (o computador pode estar desligado ou dormindo). As mensagens continuam no seu celular e as dos últimos 3 dias entram no CRM quando ele voltar.</span>
        </div>
      )}

      <div className="mt-5">
        {conectado ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-linha bg-superficie p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 text-sucesso" />
              <div>
                <p className="text-sm font-bold text-texto">{formatarNumero(estado?.numero ?? null) || 'WhatsApp conectado'}</p>
                {estado?.nome && <p className="text-xs text-texto-suave">{estado.nome}</p>}
              </div>
            </div>
            {confirmarSaida ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-texto-suave">Desconectar do CRM?</span>
                <button type="button" disabled={ocupado} onClick={() => void desconectar()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-alerta/30 px-3 text-xs font-bold text-alerta hover:bg-superficie-suave disabled:opacity-60">
                  {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Sim, desconectar
                </button>
                <button type="button" onClick={() => setConfirmarSaida(false)} className="inline-flex min-h-11 items-center rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmarSaida(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">
                <LogOut className="h-4 w-4" /> Desconectar
              </button>
            )}
          </div>
        ) : status === 'qr' && estado?.qr ? (
          <div className="grid gap-5 rounded-2xl border border-linha bg-superficie p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={estado.qr} alt="QR Code para conectar o WhatsApp" width={256} height={256} className="mx-auto h-64 w-64 rounded-xl bg-white p-2" />
            <ol className="list-decimal space-y-2 pl-5 text-sm text-texto">
              <li>Abra o WhatsApp no celular.</li>
              <li>Toque em <strong>Mais opções</strong> (⋮) ou <strong>Configurações</strong> e depois em <strong>Aparelhos conectados</strong>.</li>
              <li>Toque em <strong>Conectar um aparelho</strong> e aponte a câmera para este QR Code.</li>
              <li className="list-none pt-1 text-xs text-texto-suave">O código muda sozinho a cada poucos segundos. Esta tela atualiza quando conectar.</li>
            </ol>
          </div>
        ) : status === 'iniciando' || status === 'reconectando' ? (
          <div className="flex items-center gap-2 text-sm text-texto-suave"><Loader2 className="h-4 w-4 animate-spin" /> {status === 'iniciando' ? 'Gerando o QR Code…' : 'Reconectando ao WhatsApp…'}</div>
        ) : (
          <div className="flex flex-col gap-3">
            {status === 'expirado' && <p className="text-sm text-texto-suave">O QR Code expirou sem ser escaneado. Gere outro.</p>}
            {status === 'desconectado' && estado?.erro && <p className="text-sm text-aviso">{estado.erro}</p>}
            <div>
              <button type="button" disabled={ocupado || !online} onClick={() => void conectar()} className={botaoPrincipal}>
                {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : status === 'expirado' ? <RefreshCw className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
                {status === 'expirado' ? 'Gerar novo QR Code' : 'Conectar WhatsApp'}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-texto-suave">
              Esta conexão não é oficial da Meta. Para reduzir o risco de restrição do número, use o CRM para receber os contatos e evite disparos em massa.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
