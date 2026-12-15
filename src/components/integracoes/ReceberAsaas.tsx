'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, Wallet } from 'lucide-react';

// Conecta a conta Asaas da pessoa para cobrar os clientes dela (Pix, boleto, cartão)
// e dar baixa sozinho nas parcelas quando o cliente paga.

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';

interface Estado {
  bancoPronto: boolean;
  conexao: { ambiente: 'producao' | 'sandbox'; nome: string | null; conectadoEm: string; avisosLigados: boolean } | null;
}

async function buscarEstado(): Promise<Estado> {
  const resposta = await fetch('/api/asaas/conexao', { cache: 'no-store' }).catch(() => null);
  const dados = resposta ? await resposta.json().catch(() => null) : null;
  return dados?.ok ? { bancoPronto: dados.bancoPronto !== false, conexao: dados.conexao || null } : { bancoPronto: false, conexao: null };
}

export default function ReceberAsaas() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [chave, setChave] = useState('');
  const [ambiente, setAmbiente] = useState<'producao' | 'sandbox'>('sandbox');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => { setEstado(await buscarEstado()); }, []);

  useEffect(() => {
    let ativo = true;
    void buscarEstado().then((dados) => { if (ativo) setEstado(dados); });
    return () => { ativo = false; };
  }, []);

  async function conectar(event: FormEvent) {
    event.preventDefault();
    setSalvando(true);
    setErro('');
    const resposta = await fetch('/api/asaas/conexao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chave, ambiente }),
    }).catch(() => null);
    const dados = resposta ? await resposta.json().catch(() => null) : null;
    setSalvando(false);
    if (!dados?.ok) {
      setErro(dados?.error || 'Não foi possível conectar. Tente de novo.');
      return;
    }
    setChave('');
    setAberto(false);
    await carregar();
  }

  async function desconectar() {
    setSalvando(true);
    await fetch('/api/asaas/conexao', { method: 'DELETE' }).catch(() => null);
    setSalvando(false);
    await carregar();
  }

  if (!estado) return null;
  const conexao = estado.conexao;
  const faltaChave = chave.trim().length < 30;

  return (
    <section className="rounded-3xl border border-linha obs-card p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="rounded-xl border border-destaque bg-destaque/30 p-2.5 text-texto-destaque"><Wallet className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-texto">Receber pelo Asaas</h2>
          <p className="mt-1 text-xs leading-relaxed text-texto-suave">
            Cobre cada parcela do contrato com um link de Pix, boleto ou cartão. Quando o cliente paga, a parcela vira &quot;Recebido&quot; sozinha. O Asaas não cobra mensalidade: a taxa sai da sua conta Asaas só quando o cliente paga.
          </p>
        </div>
      </div>

      {!estado.bancoPronto && (
        <p className="mt-4 rounded-2xl border border-aviso/40 bg-superficie p-3 text-sm text-aviso">Falta rodar o SQL de atualização do Asaas no Supabase.</p>
      )}

      {estado.bancoPronto && conexao && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sucesso/40 bg-superficie p-3">
          <p className="flex items-center gap-2 text-sm text-texto">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-sucesso" />
            <span>
              <strong>Conectado</strong>{conexao.nome ? ` · ${conexao.nome}` : ''}
              {conexao.ambiente === 'sandbox' && <span className="ml-2 rounded-full border border-aviso/50 px-2 py-0.5 text-xs font-bold text-aviso">MODO TESTE</span>}
              {!conexao.avisosLigados && <span className="block text-xs text-aviso">A baixa automática não foi ligada. Desconecte e conecte de novo.</span>}
            </span>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAberto(true)} className="min-h-11 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Trocar chave</button>
            <button type="button" disabled={salvando} onClick={() => void desconectar()} className="min-h-11 rounded-xl border border-alerta/30 px-3 text-xs font-semibold text-alerta hover:bg-superficie-suave disabled:opacity-50">Desconectar</button>
          </div>
        </div>
      )}

      {estado.bancoPronto && !conexao && !aberto && (
        <button type="button" onClick={() => setAberto(true)} className="mt-4 min-h-11 w-full rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 sm:w-auto">Conectar meu Asaas</button>
      )}

      {estado.bancoPronto && aberto && (
        <form onSubmit={(event) => void conectar(event)} className="mt-4 space-y-3 rounded-2xl border border-linha bg-superficie p-4">
          <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-texto-suave">
            <li>Entre no Asaas (<a href="https://www.asaas.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-texto underline">asaas.com <ExternalLink className="h-3 w-3" /></a>). Para testar sem dinheiro de verdade, use o <a href="https://sandbox.asaas.com" target="_blank" rel="noreferrer" className="font-semibold text-texto underline">modo teste</a>.</li>
            <li>Vá em <strong>Integrações &gt; Chaves de API</strong> e crie uma chave.</li>
            <li>Copie a chave inteira (começa com <code>$aact_</code>) e cole abaixo.</li>
          </ol>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1.5 text-xs font-medium text-texto-suave">Qual conta? <span className="text-alerta">*</span></legend>
            {([['sandbox', 'Modo teste'], ['producao', 'Conta real']] as const).map(([valor, rotulo]) => (
              <label key={valor} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${ambiente === valor ? 'border-primaria text-texto' : 'border-linha text-texto-suave'}`}>
                <input type="radio" name="ambiente-asaas" checked={ambiente === valor} onChange={() => setAmbiente(valor)} /> {rotulo}
              </label>
            ))}
          </fieldset>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-texto-suave">Chave da API do Asaas<span className="text-alerta"> *</span></span>
            <input type="password" autoComplete="off" value={chave} onChange={(event) => setChave(event.target.value)} placeholder="$aact_..." className={INPUT} />
          </label>
          <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
          {erro && <p className="rounded-xl border border-alerta/40 bg-superficie p-3 text-sm text-alerta">{erro}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={salvando || faltaChave} className="min-h-11 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
              {salvando ? 'Conectando...' : faltaChave ? 'Cole a chave da API' : 'Conectar'}
            </button>
            <button type="button" onClick={() => { setAberto(false); setErro(''); }} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
