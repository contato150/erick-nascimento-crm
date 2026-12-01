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

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';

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
    <section className={`rounded-3xl border p-4 sm:p-6 ${ativo ? 'border-emerald-500/25 bg-emerald-500/[0.06]' : 'border-white/[0.08] obs-card'}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`rounded-xl p-2.5 ${ativo ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.06] text-zinc-400'}`}><Phone className="h-5 w-5" /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-zinc-50">Número do WhatsApp</h2>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${ativo ? 'bg-emerald-500/15 text-emerald-200' : conexao?.status === 'erro' ? 'bg-rose-500/15 text-rose-200' : 'bg-white/[0.06] text-zinc-400'}`}>{rotulo}</span>
            </div>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">
              {ativo && conexao?.numero
                ? <>Mensagens saem e chegam pelo número <span className="font-semibold text-zinc-200">{conexao.numero}</span>{conexao.nome ? ` (${conexao.nome})` : ''}.</>
                : ativo
                  ? 'Mensagens saem e chegam pelo número configurado no servidor do CRM.'
                  : 'Conecte o seu número do WhatsApp Business para conversar com os clientes direto pelo CRM.'}
            </p>
            {conexao?.status === 'erro' && conexao.ultimoErro && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-rose-300"><CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {conexao.ultimoErro}</p>
            )}
          </div>
        </div>
        {!carregando && (
          <div className="flex flex-wrap gap-2">
            {conexao && conexao.origem !== 'ambiente' && conexao.status !== 'desconectado' && (
              confirmarSaida ? (
                <>
                  <button type="button" disabled={salvando} onClick={() => void desconectar()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-60">
                    {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Sim, desconectar
                  </button>
                  <button type="button" onClick={() => setConfirmarSaida(false)} className="inline-flex min-h-11 items-center rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05]">Cancelar</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmarSaida(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-500/25 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/10">
                  <X className="h-4 w-4" /> Desconectar
                </button>
              )
            )}
            <button type="button" onClick={() => setFormAberto((atual) => !atual)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800">
              <Plug className="h-4 w-4" /> {ativo ? 'Trocar número' : 'Conectar número'}
            </button>
          </div>
        )}
      </div>

      {mensagem && (
        <p role="status" className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-sm ${mensagem.erro ? 'bg-rose-500/10 text-rose-300' : 'bg-emerald-500/10 text-emerald-200'}`}>
          {mensagem.erro ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />} {mensagem.texto}
        </p>
      )}

      {formAberto && temBotaoMeta && (
        <div className="mt-5 space-y-3">
          <ConectarComMeta
            onConectado={(texto) => { setFormAberto(false); setMensagem({ texto, erro: false }); void atualizar(); }}
            onErro={(texto) => setMensagem({ texto, erro: true })}
          />
          <button type="button" onClick={() => setManualAberto((atual) => !atual)} className="text-xs font-semibold text-zinc-400 underline-offset-4 hover:text-zinc-200 hover:underline">
            {manualAberto ? 'Esconder conexão manual' : 'Prefiro colar os dados da Meta (conexão manual)'}
          </button>
        </div>
      )}

      {formAberto && (!temBotaoMeta || manualAberto) && (
        <form onSubmit={conectar} className="mt-5 space-y-4 rounded-2xl border border-white/[0.08] bg-card/80 p-4">
          <div className="rounded-xl border border-[#D4AF37]/20 bg-[var(--obs-gold-bg)] p-3 text-xs leading-relaxed text-zinc-300">
            <p className="font-semibold text-gold-text">Onde achar esses dados</p>
            <p className="mt-1">No painel da Meta, abra o app e vá em <b>WhatsApp → Configuração da API</b>. Lá aparecem o <b>ID do número de telefone</b> e o <b>ID da conta do WhatsApp Business</b>. O token permanente vem de um usuário do sistema do portfólio empresarial.</p>
          </div>
          {!criptografia && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-200"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> O servidor ainda não tem a chave de segurança (WHATSAPP_TOKEN_KEY) para guardar o token. Peça para configurarem antes de conectar.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-zinc-300">ID do número de telefone</span>
              <input value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} inputMode="numeric" required placeholder="Ex.: 1459561363908749" className={INPUT} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-zinc-300">ID da conta do WhatsApp Business</span>
              <input value={wabaId} onChange={(e) => setWabaId(e.target.value)} inputMode="numeric" placeholder="Recomendado" className={INPUT} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Token de acesso permanente</span>
            <input value={token} onChange={(e) => setToken(e.target.value)} type="password" required autoComplete="off" placeholder="Cole aqui o token" className={INPUT} />
            <span className="mt-1 block text-[11px] text-zinc-500">Fica guardado cifrado. Ninguém consegue ver depois, nem pelo CRM.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={salvando || !criptografia} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />} Testar e conectar
            </button>
            <button type="button" onClick={() => setFormAberto(false)} className="inline-flex min-h-11 items-center rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-white/[0.05]">Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
