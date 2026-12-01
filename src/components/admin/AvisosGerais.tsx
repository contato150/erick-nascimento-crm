'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CircleAlert, Loader2, Megaphone, X } from 'lucide-react';

// Avisos gerais: uma faixa que aparece no topo do CRM de todos os clientes
// (ex.: "Manutenção domingo às 22h", "Novidade: agenda por semana").

interface Aviso {
  id: string;
  mensagem: string;
  tipo: 'info' | 'alerta';
  ativo: boolean;
  criado_em: string;
  expira_em: string | null;
  no_ar: boolean;
}

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';

function dataCurta(valor: string | null) {
  if (!valor) return '';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(valor));
}

export default function AvisosGerais({ onPrecisaCodigo }: { onPrecisaCodigo: (mensagem?: string) => void }) {
  const [avisos, setAvisos] = useState<Aviso[] | null>(null);
  const [mensagem, setMensagem] = useState('');
  const [tipo, setTipo] = useState<'info' | 'alerta'>('info');
  const [dias, setDias] = useState('7');
  const [porEmail, setPorEmail] = useState(false);
  const [emailAtivo, setEmailAtivo] = useState(false);
  const [resultado, setResultado] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const resposta = await fetch('/api/admin/avisos', { cache: 'no-store' });
    const dados = (await resposta.json().catch(() => ({}))) as { avisos?: Aviso[]; codigo?: string; error?: string; emailLigado?: boolean };
    if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo(dados.error);
    if (!resposta.ok) return setErro(dados.error || 'Não foi possível carregar os avisos.');
    setAvisos(dados.avisos || []);
    setEmailAtivo(Boolean(dados.emailLigado));
  }, [onPrecisaCodigo]);

  useEffect(() => {
    let ativo = true;
    void (async () => { if (ativo) await carregar(); })();
    return () => { ativo = false; };
  }, [carregar]);

  async function enviar(corpo: Record<string, unknown>, chave: string) {
    setErro('');
    setOcupado(chave);
    try {
      const resposta = await fetch('/api/admin/avisos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; codigo?: string; error?: string; emailsEnviados?: number };
      if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo(dados.error);
      if (!resposta.ok || !dados.ok) throw new Error(dados.error || 'Não foi possível salvar.');
      if (corpo.por_email) setResultado(`Aviso publicado e enviado por e-mail para ${dados.emailsEnviados ?? 0} cliente(s).`);
      else if (corpo.acao === 'criar') setResultado('Aviso publicado.');
      await carregar();
      return true;
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar.');
      return false;
    } finally {
      setOcupado('');
    }
  }

  async function publicar(evento: FormEvent) {
    evento.preventDefault();
    if (mensagem.trim().length < 3) return;
    setResultado('');
    const ok = await enviar({ acao: 'criar', mensagem, tipo, dias: dias ? Number(dias) : null, por_email: porEmail && emailAtivo }, 'criar');
    if (ok) { setMensagem(''); setPorEmail(false); }
  }

  const noAr = (aviso: Aviso) => aviso.no_ar;

  return (
    <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/10 p-2.5 text-gold-text"><Megaphone className="h-5 w-5" /></span>
        <div>
          <h2 className="text-lg font-bold text-zinc-50">Avisos para todos os clientes</h2>
          <p className="mt-1 text-xs text-zinc-400">A mensagem aparece numa faixa no topo do CRM de todas as contas. O cliente pode fechar a faixa.</p>
        </div>
      </div>

      <form onSubmit={publicar} className="mt-5 space-y-3 rounded-2xl border border-white/[0.08] bg-card/80 p-4">
        <p className="text-[11px] text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-300">Mensagem <span className="text-rose-400" aria-hidden="true">*</span></span>
          <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={2} maxLength={400} placeholder="Ex.: Manutenção domingo às 22h. O CRM pode ficar fora do ar por 10 minutos." className={`${INPUT} py-2`} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Tipo</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value === 'alerta' ? 'alerta' : 'info')} className={INPUT}>
              <option value="info">Informação (verde)</option>
              <option value="alerta">Atenção (amarelo)</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Some sozinho depois de</span>
            <select value={dias} onChange={(e) => setDias(e.target.value)} className={INPUT}>
              <option value="1">1 dia</option>
              <option value="3">3 dias</option>
              <option value="7">7 dias</option>
              <option value="30">30 dias</option>
              <option value="">Só quando eu tirar</option>
            </select>
          </label>
        </div>
        <label className={`flex min-h-11 items-start gap-3 rounded-xl border border-white/[0.08] p-3 ${emailAtivo ? 'cursor-pointer' : 'opacity-60'}`}>
          <input type="checkbox" checked={porEmail && emailAtivo} disabled={!emailAtivo} onChange={(e) => setPorEmail(e.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-500" />
          <span className="text-sm text-zinc-200">
            Mandar também por e-mail para todos os clientes
            <span className="mt-0.5 block text-[11px] text-zinc-500">{emailAtivo ? 'Vai para todas as contas ativas (não vai para suspensas nem encerradas).' : 'O envio de e-mail ainda não está ligado (falta a chave do Resend na Vercel).'}</span>
          </span>
        </label>
        {mensagem.trim().length < 3 && <p className="text-xs text-amber-200">Para liberar o botão: escreva a mensagem.</p>}
        <button type="submit" disabled={mensagem.trim().length < 3 || ocupado === 'criar'} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50">
          {ocupado === 'criar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />} Publicar aviso
        </button>
      </form>

      {resultado && <p role="status" className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-200">{resultado}</p>}
      {erro && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}

      {avisos === null && !erro && <p className="mt-4 flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>}
      {avisos && avisos.length === 0 && <p className="mt-4 text-sm text-zinc-500">Nenhum aviso publicado ainda.</p>}
      {avisos && avisos.length > 0 && (
        <ul className="mt-5 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08]">
          {avisos.map((aviso) => (
            <li key={aviso.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm text-zinc-100">{aviso.mensagem}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
                  {noAr(aviso)
                    ? <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-200">No ar</span>
                    : <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-zinc-500">Fora do ar</span>}
                  <span className={`rounded-full px-2 py-0.5 ${aviso.tipo === 'alerta' ? 'bg-amber-400/15 text-amber-200' : 'bg-sky-400/10 text-sky-200'}`}>{aviso.tipo === 'alerta' ? 'Atenção' : 'Informação'}</span>
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-zinc-400">Publicado {dataCurta(aviso.criado_em)}{aviso.expira_em ? ` · some em ${dataCurta(aviso.expira_em)}` : ''}</span>
                </div>
              </div>
              {noAr(aviso) && (
                <button type="button" disabled={ocupado === aviso.id} onClick={() => void enviar({ acao: 'desativar', id: aviso.id }, aviso.id)} className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05] disabled:opacity-60 sm:self-center">
                  {ocupado === aviso.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Tirar do ar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
