'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { createClient } from '@/lib/supabase/client';
import { TERMOS_SECOES, TERMOS_VERSAO } from '@/lib/termos-de-uso';

// Primeiro acesso de uma conta nova: nome do estúdio, de quem usa, cidade e meta.
// Aparece uma vez só. Depois tudo isso pode ser mudado nas configurações.

interface PrimeiroAcessoProps {
  nomeEstudio: string;
  nomeResponsavel: string;
  cidade: string;
  metaMensal: number;
  onConcluir(): void;
}

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';

export default function PrimeiroAcesso({ nomeEstudio, nomeResponsavel, cidade, metaMensal, onConcluir }: PrimeiroAcessoProps) {
  const [estudio, setEstudio] = useState(nomeEstudio === 'Meu estúdio' ? '' : nomeEstudio);
  const [responsavel, setResponsavel] = useState(nomeResponsavel);
  const [cidadeAtual, setCidadeAtual] = useState(cidade);
  const [meta, setMeta] = useState(metaMensal ? String(metaMensal) : '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aceitou, setAceitou] = useState(false);
  const [lendoTermos, setLendoTermos] = useState(false);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro('');
    if (!estudio.trim()) { setErro('Escreva o nome do seu estúdio ou produtora.'); return; }
    if (!responsavel.trim()) { setErro('Escreva o seu nome.'); return; }
    if (!aceitou) { setErro('Marque que você leu e aceita os Termos de Uso para continuar.'); return; }
    const metaNumero = Number(meta.replace(/\./g, '').replace(',', '.'));
    setSalvando(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sessão expirada. Entre novamente.');
      const registro = {
          user_id: user.id,
          nome_estudio: estudio.trim(),
          nome_produtora: estudio.trim(),
          nome_responsavel: responsavel.trim(),
          cidade_foro: cidadeAtual.trim(),
          meta_mensal: Number.isFinite(metaNumero) && metaNumero > 0 ? metaNumero : 10000,
          onboarding_concluido_em: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      let { error } = await supabase.from('configuracoes_usuario').upsert(
        { ...registro, termos_aceitos_em: new Date().toISOString(), termos_versao: TERMOS_VERSAO },
        { onConflict: 'user_id' },
      );
      // Se o SQL do aceite ainda não foi aplicado, salva o cadastro sem a data do aceite.
      if (error && /termos_/.test(error.message)) {
        ({ error } = await supabase.from('configuracoes_usuario').upsert(registro, { onConflict: 'user_id' }));
      }
      if (error) throw new Error('Não foi possível salvar agora. Tente de novo.');
      onConcluir();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar agora.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <JanelaNoTopo>
      <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="primeiro-acesso-titulo" className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.12] bg-card shadow-2xl sm:max-w-md sm:rounded-3xl">
          <div className="obs-hero p-5 sm:p-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"><Sparkles className="h-5 w-5" /></span>
            <h2 id="primeiro-acesso-titulo" className="mt-3 text-xl font-bold text-white">Vamos deixar o CRM com a sua cara</h2>
            <p className="mt-1 text-sm text-zinc-400">Leva menos de um minuto. Dá para mudar tudo depois.</p>
          </div>
          <form onSubmit={salvar} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">Nome do estúdio ou produtora</span>
                <input value={estudio} onChange={(e) => setEstudio(e.target.value)} placeholder="Ex.: Studio Luz Fotografia" className={INPUT} autoFocus />
                <span className="mt-1 block text-[11px] text-zinc-500">Aparece no menu e nos contratos.</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">Seu nome</span>
                <input value={responsavel} onChange={(e) => setResponsavel(e.target.value)} placeholder="Como você assina as mensagens" className={INPUT} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">Cidade</span>
                <input value={cidadeAtual} onChange={(e) => setCidadeAtual(e.target.value)} placeholder="Ex.: Maceió/AL" className={INPUT} />
                <span className="mt-1 block text-[11px] text-zinc-500">Usada como foro nos contratos.</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">Meta de faturamento por mês (R$)</span>
                <input value={meta} onChange={(e) => setMeta(e.target.value)} inputMode="decimal" placeholder="10000" className={INPUT} />
              </label>
              <div className="rounded-xl border border-white/[0.1] bg-black/20 p-3">
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={aceitou} onChange={(e) => setAceitou(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-400" />
                  <span className="text-sm text-zinc-200">Li e aceito os Termos de Uso <span className="text-rose-400">*</span></span>
                </label>
                <button type="button" onClick={() => setLendoTermos((v) => !v)} className="mt-2 text-xs font-semibold text-emerald-300 underline-offset-2 hover:underline">
                  {lendoTermos ? 'Esconder os termos' : 'Ler os termos'}
                </button>
                {lendoTermos && (
                  <div className="mt-3 max-h-56 space-y-3 overflow-y-auto rounded-lg bg-black/30 p-3 text-xs leading-relaxed text-zinc-300">
                    {TERMOS_SECOES.map((secao) => (
                      <div key={secao.titulo}>
                        <h3 className="font-bold text-white">{secao.titulo}</h3>
                        {secao.itens.map((item) => <p key={item} className="mt-1">{item}</p>)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
              {erro && <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">{erro}</p>}
            </div>
            <div className="border-t border-white/[0.08] p-4 sm:p-5">
              <button type="submit" disabled={salvando || !aceitou} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-60">
                {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
                {salvando ? 'Salvando…' : !aceitou ? 'Aceite os termos para continuar' : 'Começar a usar'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </JanelaNoTopo>
  );
}
