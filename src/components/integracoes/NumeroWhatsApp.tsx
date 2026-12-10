'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CircleAlert, CircleCheck, Loader2, Phone, Plug, X } from 'lucide-react';
import ConectarComMeta, { cadastroIncorporadoDisponivel } from '@/components/integracoes/ConectarComMeta';

// Número de WhatsApp desta conta (envio e recebimento pelo CRM).
// Com o app da Meta aprovado, a conexão é pelo botão oficial (QR Code ou número novo).
// "Conectar manualmente" continua disponível colando os dados da Meta.

interface Conexao {
  origem: 'manual' | 'cadastro_incorporado' | 'ambiente';
  status: 'ativo' | 'desconectado' | 'erro';
  numero: string | null;
  nome: string | null;
  phoneNumberId: string;
  ultimoErro: string | null;
  conectadoEm: string | null;
  funcionando: boolean;
}

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';

async function buscarConexao() {
  const resposta = await fetch('/api/whatsapp/conexao', { cache: 'no-store' });
  const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; conexao?: Conexao | null; criptografia?: boolean };
  return { conexao: dados.conexao ?? null, criptografia: dados.criptografia === true };
}

export default function NumeroWhatsApp() {
  const [carregando, setCarregando] = useState(true);
  const [conexao, setConexao] = useState<Conexao | null>(null);
  const [criptografia, setCriptografia] = useState(false);
  const [formAberto, setFormAberto] = useState(false);
  const [manualAberto, setManualAberto] = useState(false);
  const temBotaoMeta = cadastroIncorporadoDisponivel();
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [token, setToken] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);

  const atualizar = useCallback(async () => {
    const dados = await buscarConexao();
    setConexao(dados.conexao);
    setCriptografia(dados.criptografia);
    setCarregando(false);
  }, []);

  useEffect(() => {
    let ativo = true;
    void buscarConexao().then((dados) => {
      if (!ativo) return;
      setConexao(dados.conexao);
      setCriptografia(dados.criptografia);
      setCarregando(false);
    });
    return () => { ativo = false; };
  }, []);

  async function conectar(evento: FormEvent) {
    evento.preventDefault();
    setMensagem(null);
    setSalvando(true);
    try {
      const resposta = await fetch('/api/whatsapp/conexao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number_id: phoneNumberId, waba_id: wabaId, token }),
      });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; numero?: string | null; inscrito?: boolean };
      if (!resposta.ok || !dados.ok) {
        setMensagem({ texto: dados.error || 'Não foi possível conectar.', erro: true });
        return;
      }
      setToken('');
      setFormAberto(false);
      setMensagem({
        texto: `Número ${dados.numero || ''} conectado!${wabaId && !dados.inscrito ? ' Atenção: não consegui ligar os avisos de mensagens novas. Confira o ID da conta.' : ''}`,
        erro: false,
      });
      await atualizar();
    } finally {
      setSalvando(false);
    }
  }

  async function desconectar() {
    setSalvando(true);
    try {
      const resposta = await fetch('/api/whatsapp/conexao', { method: 'DELETE' });
      setConfirmarSaida(false);
      setMensagem(resposta.ok
        ? { texto: 'Número desconectado do CRM.', erro: false }
        : { texto: 'Não foi possível desconectar agora.', erro: true });
      await atualizar();
    } finally {
      setSalvando(false);
    }
  }

  const ativo = Boolean(conexao?.funcionando);
  const rotulo = carregando
    ? 'Verificando…'
    : ativo
      ? conexao?.origem === 'ambiente' ? 'Número principal do servidor' : 'Conectado'
      : conexao?.status === 'erro' ? 'Precisa reconectar' : 'Nenhum número conectado';

  return (
    <section className={`rounded-3xl border p-4 sm:p-6 ${ativo ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha obs-card'}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`rounded-xl p-2.5 ${ativo ? 'border-primaria bg-superficie-suave text-texto' : 'bg-superficie-suave text-texto-suave'}`}><Phone className="h-5 w-5" /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-texto">Número do WhatsApp</h2>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${ativo ? 'border border-sucesso/50 bg-superficie text-sucesso' : conexao?.status === 'erro' ? 'bg-superficie text-alerta border-alerta/40 border' : 'bg-superficie-suave text-texto-suave'}`}>{rotulo}</span>
            </div>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-texto-suave">
              {ativo && conexao?.numero
                ? <>Mensagens saem e chegam pelo número <span className="font-semibold text-texto">{conexao.numero}</span>{conexao.nome ? ` (${conexao.nome})` : ''}.</>
                : ativo
                  ? 'Mensagens saem e chegam pelo número configurado no servidor do CRM.'
                  : 'Conecte o seu número do WhatsApp Business para conversar com os clientes direto pelo CRM.'}
            </p>
            {conexao?.status === 'erro' && conexao.ultimoErro && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-alerta"><CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {conexao.ultimoErro}</p>
            )}
          </div>
        </div>
        {!carregando && (
          <div className="flex flex-wrap gap-2">
            {conexao && conexao.origem !== 'ambiente' && conexao.status !== 'desconectado' && (
              confirmarSaida ? (
                <>
                  <button type="button" disabled={salvando} onClick={() => void desconectar()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-alerta px-3 text-xs font-bold text-sobre-status hover:bg-alerta/90 disabled:opacity-60">
                    {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Sim, desconectar
                  </button>
                  <button type="button" onClick={() => setConfirmarSaida(false)} className="inline-flex min-h-11 items-center rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmarSaida(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-alerta/25 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave">
                  <X className="h-4 w-4" /> Desconectar
                </button>
              )
            )}
            <button type="button" onClick={() => setFormAberto((atual) => !atual)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-3 text-xs font-bold text-texto-sobre-primaria hover:bg-primaria/90">
              <Plug className="h-4 w-4" /> {ativo ? 'Trocar número' : 'Conectar número'}
            </button>
          </div>
        )}
      </div>

      {mensagem && (
        <p role="status" className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-sm ${mensagem.erro ? 'bg-superficie text-alerta border-alerta/40 border' : 'bg-superficie-suave text-sucesso'}`}>
          {mensagem.erro ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />} {mensagem.texto}
        </p>
      )}

      {formAberto && temBotaoMeta && (
        <div className="mt-5 space-y-3">
          <ConectarComMeta
            onConectado={(texto) => { setFormAberto(false); setMensagem({ texto, erro: false }); void atualizar(); }}
            onErro={(texto) => setMensagem({ texto, erro: true })}
          />
          <button type="button" onClick={() => setManualAberto((atual) => !atual)} className="text-xs font-semibold text-texto-suave underline-offset-4 hover:text-texto hover:underline">
            {manualAberto ? 'Esconder conexão manual' : 'Prefiro colar os dados da Meta (conexão manual)'}
          </button>
        </div>
      )}

      {formAberto && (!temBotaoMeta || manualAberto) && (
        <form onSubmit={conectar} className="mt-5 space-y-4 rounded-2xl border border-linha bg-superficie p-4">
          <div className="rounded-xl border border-destaque bg-[var(--obs-gold-bg)] p-3 text-xs leading-relaxed text-texto">
            <p className="font-semibold text-texto-destaque">Onde achar esses dados</p>
            <p className="mt-1">No painel da Meta, abra o app e vá em <b>WhatsApp → Configuração da API</b>. Lá aparecem o <b>ID do número de telefone</b> e o <b>ID da conta do WhatsApp Business</b>. O token permanente vem de um usuário do sistema do portfólio empresarial.</p>
          </div>
          {!criptografia && (
            <p className="flex items-start gap-2 rounded-xl bg-superficie p-3 text-xs text-aviso border border-aviso/40"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> O servidor ainda não tem a chave de segurança (WHATSAPP_TOKEN_KEY) para guardar o token. Peça para configurarem antes de conectar.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-texto">ID do número de telefone</span>
              <input value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} inputMode="numeric" required placeholder="Ex.: 1459561363908749" className={INPUT} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-texto">ID da conta do WhatsApp Business</span>
              <input value={wabaId} onChange={(e) => setWabaId(e.target.value)} inputMode="numeric" placeholder="Recomendado" className={INPUT} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-texto">Token de acesso permanente</span>
            <input value={token} onChange={(e) => setToken(e.target.value)} type="password" required autoComplete="off" placeholder="Cole aqui o token" className={INPUT} />
            <span className="mt-1 block text-xs text-texto-suave">Fica guardado cifrado. Ninguém consegue ver depois, nem pelo CRM.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={salvando || !criptografia} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:cursor-not-allowed disabled:opacity-50">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />} Testar e conectar
            </button>
            <button type="button" onClick={() => setFormAberto(false)} className="inline-flex min-h-11 items-center rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
