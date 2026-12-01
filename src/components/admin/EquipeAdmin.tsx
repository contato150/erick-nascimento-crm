'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CircleAlert, Copy, Loader2, ShieldAlert, UserMinus, UserPlus, UsersRound, X } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { confirmarCodigo } from '@/lib/autenticador-cliente';
import { NOMES_PAPEIS, type Papel } from '@/lib/admin-permissoes';

// Equipe da administração: quem mais pode entrar aqui e com qual nível.

interface Membro {
  id: string;
  email: string;
  papel: Papel;
  adicionadoEm: string;
  ultimoAcesso: string | null;
  temAutenticador: boolean;
  voce: boolean;
}

type Janela =
  | { tipo: 'adicionar' }
  | { tipo: 'mudar_papel'; membro: Membro }
  | { tipo: 'remover'; membro: Membro };

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';
const PAPEIS: Papel[] = ['suporte', 'financeiro', 'leitura', 'dono'];
const COR_PAPEL: Record<Papel, string> = {
  dono: 'bg-[var(--obs-gold-bg)] text-gold-text',
  suporte: 'bg-sky-400/10 text-sky-200',
  financeiro: 'bg-emerald-500/10 text-emerald-200',
  leitura: 'bg-white/[0.06] text-zinc-300',
};

function dataCurta(valor: string | null) {
  if (!valor) return '';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(valor));
}

export default function EquipeAdmin({ onPrecisaCodigo }: { onPrecisaCodigo: (mensagem?: string) => void }) {
  const [membros, setMembros] = useState<Membro[] | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [link, setLink] = useState('');
  const [janela, setJanela] = useState<Janela | null>(null);

  const carregar = useCallback(async () => {
    const resposta = await fetch('/api/admin/equipe', { cache: 'no-store' });
    const dados = (await resposta.json().catch(() => ({}))) as { membros?: Membro[]; codigo?: string; error?: string };
    if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo(dados.error);
    if (!resposta.ok) return setErro(dados.error || 'Não foi possível carregar a equipe.');
    setMembros(dados.membros || []);
  }, [onPrecisaCodigo]);

  useEffect(() => {
    let ativo = true;
    void (async () => { if (ativo) await carregar(); })();
    return () => { ativo = false; };
  }, [carregar]);

  return (
    <section className="rounded-3xl border border-white/[0.08] obs-card p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/10 p-2.5 text-gold-text"><UsersRound className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-zinc-50">Equipe da administração</h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-400">Quem mais pode entrar nesta área e o que cada um pode fazer. Toda pessoa da equipe precisa do autenticador no celular, e tudo o que ela faz fica no registro com o nome dela.</p>
          </div>
        </div>
        <button type="button" onClick={() => { setAviso(''); setLink(''); setJanela({ tipo: 'adicionar' }); }} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800">
          <UserPlus className="h-4 w-4" /> Adicionar pessoa
        </button>
      </div>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {(['dono', 'suporte', 'financeiro', 'leitura'] as Papel[]).map((papel) => (
          <div key={papel} className="rounded-2xl border border-white/[0.06] bg-card/60 p-3">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${COR_PAPEL[papel]}`}>{NOMES_PAPEIS[papel].nome}</span>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">{NOMES_PAPEIS[papel].explica}</p>
          </div>
        ))}
      </div>

      {aviso && <p role="status" className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-200">{aviso}</p>}
      {link && (
        <div className="mt-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] p-4">
          <p className="text-sm font-bold text-emerald-100">Link de acesso da pessoa nova</p>
          <p className="mt-1 text-xs text-zinc-400">Ela ainda não tinha conta. Mande este link: ela cria a senha, depois entra em Administração e cadastra o autenticador. Vale por 24 horas.</p>
          <code className="mt-3 block break-all rounded-xl border border-white/[0.08] bg-elevated p-3 text-[11px] text-zinc-300">{link}</code>
          <button type="button" onClick={() => void navigator.clipboard.writeText(link).then(() => setAviso('Link copiado.'))} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.05]">
            <Copy className="h-4 w-4" /> Copiar link
          </button>
        </div>
      )}
      {erro && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}

      {membros === null && !erro && <p className="mt-4 flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>}
      {membros && (
        <ul className="mt-5 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08]">
          {membros.map((membro) => (
            <li key={membro.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-100">{membro.email}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
                  {membro.voce && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-200">Você</span>}
                  <span className={`rounded-full px-2 py-0.5 ${COR_PAPEL[membro.papel]}`}>{NOMES_PAPEIS[membro.papel].nome}</span>
                  {membro.temAutenticador
                    ? <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-zinc-300">Autenticador ok</span>
                    : <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-amber-200"><ShieldAlert className="h-3 w-3" /> Ainda sem autenticador</span>}
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-zinc-400">{membro.ultimoAcesso ? `Último acesso ${dataCurta(membro.ultimoAcesso)}` : 'Ainda não entrou'}</span>
                </div>
              </div>
              {!membro.voce && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setAviso(''); setLink(''); setJanela({ tipo: 'mudar_papel', membro }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05]">
                    Mudar nível
                  </button>
                  <button type="button" onClick={() => { setAviso(''); setLink(''); setJanela({ tipo: 'remover', membro }); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-500/30 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/10">
                    <UserMinus className="h-4 w-4" /> Tirar da equipe
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {janela && (
        <JanelaEquipe
          janela={janela}
          onFechar={() => setJanela(null)}
          onFeito={(mensagem, novoLink) => { setJanela(null); setAviso(mensagem); setLink(novoLink || ''); void carregar(); }}
          onPrecisaCodigo={onPrecisaCodigo}
        />
      )}
    </section>
  );
}

function JanelaEquipe({ janela, onFechar, onFeito, onPrecisaCodigo }: {
  janela: Janela;
  onFechar: () => void;
  onFeito: (mensagem: string, link?: string) => void;
  onPrecisaCodigo: (mensagem?: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<Papel>(janela.tipo === 'mudar_papel' ? janela.membro.papel : 'suporte');
  const [motivo, setMotivo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const titulo = janela.tipo === 'adicionar' ? 'Adicionar pessoa à equipe' : janela.tipo === 'remover' ? 'Tirar da equipe' : 'Mudar nível de acesso';
  const emailOk = janela.tipo !== 'adicionar' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const pronto = emailOk && motivo.trim().length >= 5 && codigo.length === 6;
  const falta = [
    !emailOk && 'o e-mail',
    motivo.trim().length < 5 && 'o motivo (pelo menos 5 letras)',
    codigo.length !== 6 && 'o código de 6 números',
  ].filter(Boolean).join(', ');

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!pronto) return;
    setErro('');
    setOcupado(true);
    try {
      await confirmarCodigo(codigo);
      const corpo = janela.tipo === 'adicionar'
        ? { acao: 'adicionar', email, papel, motivo }
        : { acao: janela.tipo, user_id: janela.membro.id, papel, motivo };
      const resposta = await fetch('/api/admin/equipe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const dados = (await resposta.json().catch(() => ({}))) as { ok?: boolean; error?: string; codigo?: string; link?: string | null };
      if (dados.codigo === 'precisa_autenticador') return onPrecisaCodigo(dados.error);
      if (!resposta.ok || !dados.ok) throw new Error(dados.error || 'Não foi possível salvar.');
      onFeito(
        janela.tipo === 'adicionar' ? `${email} agora faz parte da equipe como ${NOMES_PAPEIS[papel].nome}.`
          : janela.tipo === 'remover' ? `${janela.membro.email} saiu da equipe.`
            : `${janela.membro.email} agora é ${NOMES_PAPEIS[papel].nome}.`,
        dados.link || undefined,
      );
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar.');
      setCodigo('');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <JanelaNoTopo>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="presentation" onClick={onFechar}>
        <form role="dialog" aria-modal="true" aria-labelledby="equipe-titulo" onClick={(e) => e.stopPropagation()} onSubmit={enviar}
          className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-card p-5 sm:rounded-3xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="equipe-titulo" className="text-lg font-bold text-white">{titulo}</h2>
              {janela.tipo !== 'adicionar' && <p className="truncate text-xs text-zinc-400">{janela.membro.email}</p>}
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/[0.05]"><X className="h-4 w-4" /></button>
          </div>
          {janela.tipo === 'remover' && <p className="mt-3 text-sm text-zinc-300">A pessoa perde o acesso à Administração e sai de todos os aparelhos na hora. A conta dela no CRM continua existindo.</p>}

          <p className="mt-3 text-[11px] text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
          {janela.tipo === 'adicionar' && (
            <label className="mt-2 block">
              <span className="mb-1.5 block text-xs font-medium text-zinc-300">E-mail da pessoa <span className="text-rose-400" aria-hidden="true">*</span></span>
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoCapitalize="none" spellCheck={false} placeholder="pessoa@exemplo.com" className={INPUT} />
              <span className="mt-1 block text-[11px] text-zinc-500">Se ela ainda não tiver conta, eu gero um link para ela criar a senha.</span>
            </label>
          )}
          {janela.tipo !== 'remover' && (
            <fieldset className="mt-3">
              <legend className="mb-1.5 block text-xs font-medium text-zinc-300">Nível de acesso <span className="text-rose-400" aria-hidden="true">*</span></legend>
              <div className="space-y-2">
                {PAPEIS.map((opcao) => (
                  <label key={opcao} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 ${papel === opcao ? 'border-emerald-500/40 bg-emerald-500/[0.06]' : 'border-white/[0.08]'}`}>
                    <input type="radio" name="papel" checked={papel === opcao} onChange={() => setPapel(opcao)} className="mt-0.5 h-4 w-4 accent-emerald-500" />
                    <span className="text-sm text-zinc-100">{NOMES_PAPEIS[opcao].nome}<span className="mt-0.5 block text-[11px] text-zinc-400">{NOMES_PAPEIS[opcao].explica}</span></span>
                  </label>
                ))}
              </div>
              {papel === 'dono' && <p className="mt-2 text-xs text-amber-200">Atenção: um dono pode tudo, inclusive tirar você da equipe. Só dê para quem você confia totalmente.</p>}
            </fieldset>
          )}
          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Motivo (fica no registro) <span className="text-rose-400" aria-hidden="true">*</span></span>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: nova pessoa do atendimento" className={`${INPUT} py-2`} />
          </label>
          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Código do autenticador (6 números) <span className="text-rose-400" aria-hidden="true">*</span></span>
            <input value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className={`${INPUT} font-mono tracking-[0.3em]`} />
          </label>
          {!pronto && !erro && <p className="mt-3 text-xs text-amber-200">Para liberar o botão, falta: {falta}.</p>}
          {erro && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-white/[0.05]">Cancelar</button>
            <button type="submit" disabled={!pronto || ocupado} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${janela.tipo === 'remover' ? 'bg-rose-500 text-white hover:bg-rose-400' : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'}`}>
              {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} {janela.tipo === 'adicionar' ? 'Adicionar' : janela.tipo === 'remover' ? 'Tirar da equipe' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </JanelaNoTopo>
  );
}
