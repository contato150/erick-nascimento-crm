'use client';

import { useState, type FormEvent } from 'react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { DADOS_FISCAIS_VAZIO, REGIMES, salvarDadosFiscais, type DadosFiscais } from '@/lib/dados-fiscais';
import { mascararTelefone } from '@/lib/documento-cliente';

const campo = 'min-h-11 w-full rounded-xl border border-linha bg-superficie px-3 text-sm text-texto outline-none focus:border-primaria/60';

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
                className={`rounded-xl border px-4 py-3 text-left transition ${ativo ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha hover:border-linha-forte'}`}>
                <span className={`block text-sm font-bold ${ativo ? 'text-sucesso' : 'text-texto'}`}>{r.titulo}</span>
                <span className="block text-xs text-texto-suave">{r.descricao}</span>
              </button>
            );
          })}
        </div>
        {d.regime !== 'contador' && (
          <label className="block text-sm text-texto">Cidade onde você emite<input value={d.cidade} onChange={(e) => set('cidade', e.target.value)} placeholder="Ex.: Maceió" className={`${campo} mt-1`} /></label>
        )}
        {d.regime === 'simples' && (
          <>
            <label className="block text-sm text-texto">Link do emissor da prefeitura <span className="text-texto-suave">(opcional)</span><input value={d.link_emissor} onChange={(e) => set('link_emissor', e.target.value)} placeholder="https://... (se vazio, usamos o portal nacional)" className={`${campo} mt-1`} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-texto">Código do serviço<input value={d.codigo_servico} onChange={(e) => set('codigo_servico', e.target.value)} placeholder="Ex.: 13.05" className={`${campo} mt-1`} /></label>
              <label className="block text-sm text-texto">Alíquota (%)<input value={d.aliquota} onChange={(e) => set('aliquota', e.target.value)} placeholder="Ex.: 6" className={`${campo} mt-1`} /></label>
            </div>
            <p className="text-xs text-texto-suave">Pergunte ao seu contador o código e a alíquota certos para a sua cidade.</p>
          </>
        )}
        {d.regime === 'contador' && (
          <div className="grid gap-3">
            <label className="block text-sm text-texto">Nome do contador<input value={d.contador_nome} onChange={(e) => set('contador_nome', e.target.value)} className={`${campo} mt-1`} /></label>
            <label className="block text-sm text-texto">WhatsApp do contador<input inputMode="tel" value={d.contador_whatsapp} onChange={(e) => set('contador_whatsapp', mascararTelefone(e.target.value))} className={`${campo} mt-1`} /></label>
            <label className="block text-sm text-texto">E-mail do contador<input type="email" value={d.contador_email} onChange={(e) => set('contador_email', e.target.value)} className={`${campo} mt-1`} /></label>
            <p className="text-xs text-texto-suave">Informe pelo menos o WhatsApp ou o e-mail.</p>
          </div>
        )}
        <button type="submit" disabled={Boolean(falta) || salvando} className="min-h-12 w-full rounded-xl bg-primaria text-sm font-bold text-texto-sobre-primaria disabled:bg-superficie-suave disabled:text-texto-suave">{falta || (salvando ? 'Salvando...' : 'Salvar dados fiscais')}</button>
      </form>
    </ObsidianModal>
  );
}
