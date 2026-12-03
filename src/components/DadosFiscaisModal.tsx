'use client';

import { useState, type FormEvent } from 'react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { DADOS_FISCAIS_VAZIO, REGIMES, salvarDadosFiscais, type DadosFiscais } from '@/lib/dados-fiscais';
import { mascararTelefone } from '@/lib/documento-cliente';

const campo = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-elevated px-3 text-sm text-zinc-100 outline-none focus:border-emerald-400/60';

/** Escolha do regime fiscal: define o caminho da aba Notas Fiscais. */
export default function DadosFiscaisModal({ inicial, onFechar, onSalvo, onErro }: { inicial: DadosFiscais | null; onFechar: () => void; onSalvo: (d: DadosFiscais) => void; onErro: (m: string) => void }) {
  const [d, setD] = useState<DadosFiscais>(inicial || DADOS_FISCAIS_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof DadosFiscais, v: string) => setD((a) => ({ ...a, [k]: v }));
  const falta = d.regime === 'contador' && !d.contador_whatsapp.trim() && !d.contador_email.trim() ? 'Falta o WhatsApp ou e-mail do contador' : '';

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (falta) return;
    setSalvando(true);
    try { await salvarDadosFiscais(d); onSalvo(d); } catch (erro) { onErro(erro instanceof Error ? erro.message : 'Erro ao salvar.'); setSalvando(false); }
  }

  return (
    <ObsidianModal open onClose={onFechar} title="Dados fiscais" description="Escolha uma vez como você emite suas notas." widthClassName="sm:max-w-xl">
      <form onSubmit={salvar} className="space-y-4">
        <div role="radiogroup" aria-label="Como você emite notas" className="grid gap-2">
          {REGIMES.map((r) => {
            const ativo = d.regime === r.id;
            return (
              <button key={r.id} type="button" role="radio" aria-checked={ativo} onClick={() => set('regime', r.id)}
                className={`rounded-xl border px-4 py-3 text-left transition ${ativo ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/[0.12] hover:border-white/25'}`}>
                <span className={`block text-sm font-bold ${ativo ? 'text-emerald-200' : 'text-zinc-100'}`}>{r.titulo}</span>
                <span className="block text-xs text-zinc-400">{r.descricao}</span>
              </button>
            );
          })}
        </div>
        {d.regime !== 'contador' && (
          <label className="block text-sm text-zinc-300">Cidade onde você emite<input value={d.cidade} onChange={(e) => set('cidade', e.target.value)} placeholder="Ex.: Maceió" className={`${campo} mt-1`} /></label>
        )}
        {d.regime === 'simples' && (
          <>
            <label className="block text-sm text-zinc-300">Link do emissor da prefeitura <span className="text-zinc-500">(opcional)</span><input value={d.link_emissor} onChange={(e) => set('link_emissor', e.target.value)} placeholder="https://... (se vazio, usamos o portal nacional)" className={`${campo} mt-1`} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-zinc-300">Código do serviço<input value={d.codigo_servico} onChange={(e) => set('codigo_servico', e.target.value)} placeholder="Ex.: 13.05" className={`${campo} mt-1`} /></label>
              <label className="block text-sm text-zinc-300">Alíquota (%)<input value={d.aliquota} onChange={(e) => set('aliquota', e.target.value)} placeholder="Ex.: 6" className={`${campo} mt-1`} /></label>
            </div>
            <p className="text-xs text-zinc-500">Pergunte ao seu contador o código e a alíquota certos para a sua cidade.</p>
          </>
        )}
        {d.regime === 'contador' && (
          <div className="grid gap-3">
            <label className="block text-sm text-zinc-300">Nome do contador<input value={d.contador_nome} onChange={(e) => set('contador_nome', e.target.value)} className={`${campo} mt-1`} /></label>
            <label className="block text-sm text-zinc-300">WhatsApp do contador<input inputMode="tel" value={d.contador_whatsapp} onChange={(e) => set('contador_whatsapp', mascararTelefone(e.target.value))} className={`${campo} mt-1`} /></label>
            <label className="block text-sm text-zinc-300">E-mail do contador<input type="email" value={d.contador_email} onChange={(e) => set('contador_email', e.target.value)} className={`${campo} mt-1`} /></label>
            <p className="text-xs text-zinc-500">Informe pelo menos o WhatsApp ou o e-mail.</p>
          </div>
        )}
        <button type="submit" disabled={Boolean(falta) || salvando} className="min-h-12 w-full rounded-xl bg-emerald-500 text-sm font-bold text-black disabled:bg-white/10 disabled:text-zinc-400">{falta || (salvando ? 'Salvando...' : 'Salvar dados fiscais')}</button>
      </form>
    </ObsidianModal>
  );
}
