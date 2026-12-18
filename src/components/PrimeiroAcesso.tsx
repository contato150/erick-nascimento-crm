'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { createClient } from '@/lib/supabase/client';
import { TERMOS_SECOES, TERMOS_VERSAO } from '@/lib/termos-de-uso';
import { lerValorDigitado } from '@/lib/crm-format';

// Primeiro acesso de uma conta nova: nome do estúdio, de quem usa, cidade e meta.
// Aparece uma vez só. Depois tudo isso pode ser mudado nas configurações.

interface PrimeiroAcessoProps {
  nomeEstudio: string;
  nomeResponsavel: string;
  cidade: string;
  metaMensal: number;
  onConcluir(): void;
}

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';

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
    const metaNumero = lerValorDigitado(meta);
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
      <div className="fixed inset-0 z-[80] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="primeiro-acesso-titulo" className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-md sm:rounded-3xl">
          <div className="obs-hero p-5 sm:p-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-linha bg-superficie-suave text-texto-suave"><Sparkles className="h-5 w-5" /></span>
            <h2 id="primeiro-acesso-titulo" className="mt-3 text-xl font-bold text-texto">Vamos deixar o CRM com a sua cara</h2>
            <p className="mt-1 text-sm text-texto-suave">Leva menos de um minuto. Dá para mudar tudo depois.</p>
          </div>
          <form onSubmit={salvar} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Nome do estúdio ou produtora</span>
                <input value={estudio} onChange={(e) => setEstudio(e.target.value)} placeholder="Ex.: Studio Luz Fotografia" className={INPUT} autoFocus />
                <span className="mt-1 block text-xs text-texto-suave">Aparece no menu e nos contratos.</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Seu nome</span>
                <input value={responsavel} onChange={(e) => setResponsavel(e.target.value)} placeholder="Como você assina as mensagens" className={INPUT} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Cidade</span>
                <input value={cidadeAtual} onChange={(e) => setCidadeAtual(e.target.value)} placeholder="Ex.: Maceió/AL" className={INPUT} />
                <span className="mt-1 block text-xs text-texto-suave">Usada como foro nos contratos.</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-texto">Meta de faturamento por mês (R$)</span>
                <input value={meta} onChange={(e) => setMeta(e.target.value)} inputMode="decimal" placeholder="10000" className={INPUT} />
              </label>
              <div className="rounded-xl border border-linha bg-superficie p-3">
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={aceitou} onChange={(e) => setAceitou(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primaria" />
                  <span className="text-sm text-texto">Li e aceito os Termos de Uso <span className="text-alerta">*</span></span>
                </label>
                <button type="button" onClick={() => setLendoTermos((v) => !v)} className="mt-2 text-xs font-semibold text-sucesso underline-offset-2 hover:underline">
                  {lendoTermos ? 'Esconder os termos' : 'Ler os termos'}
                </button>
                {lendoTermos && (
                  <div className="mt-3 max-h-56 space-y-3 overflow-y-auto rounded-lg bg-superficie-suave p-3 text-xs leading-relaxed text-texto">
                    {TERMOS_SECOES.map((secao) => (
                      <div key={secao.titulo}>
                        <h3 className="font-bold text-texto">{secao.titulo}</h3>
                        {secao.itens.map((item) => <p key={item} className="mt-1">{item}</p>)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
              {erro && <p role="alert" className="rounded-lg bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>}
            </div>
            <div className="border-t border-linha p-4 sm:p-5">
              <button type="submit" disabled={salvando || !aceitou} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-60">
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
