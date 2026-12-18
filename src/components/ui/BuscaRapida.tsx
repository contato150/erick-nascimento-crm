'use client';

import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { ContactRound, CornerDownLeft, FileText, Inbox, LayoutGrid, Search, X } from 'lucide-react';
import { digitosTelefone } from '@/lib/caixa-whatsapp';
import { formatarMoeda } from '@/lib/crm-format';

// Busca rápida: lupa no topo (ou Ctrl+K / ⌘K). Acha cliente, contrato, orçamento
// ou uma tela do CRM digitando parte do nome ou do telefone.

export interface ResultadoBusca {
  id: string;
  tipo: 'cliente' | 'contrato' | 'orcamento' | 'tela';
  titulo: string;
  detalhe: string;
  textoBusca: string;
  /** id do registro (ou da tela) que a busca abre. */
  alvo: string;
}

const TIPOS: Record<ResultadoBusca['tipo'], { rotulo: string; Icone: ComponentType<{ className?: string }> }> = {
  tela: { rotulo: 'Telas', Icone: LayoutGrid },
  cliente: { rotulo: 'Clientes', Icone: ContactRound },
  contrato: { rotulo: 'Contratos', Icone: FileText },
  orcamento: { rotulo: 'Orçamentos', Icone: Inbox },
};

export function normalizarBusca(texto: string) {
  return texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function BotaoBusca({ onAbrir, className = '' }: { onAbrir: () => void; className?: string }) {
  return (
    <button type="button" onClick={onAbrir} aria-label="Buscar no CRM" title="Buscar (Ctrl+K)"
      className={`flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl text-texto-suave transition-colors hover:bg-superficie-suave hover:text-texto ${className}`}>
      <Search className="h-4 w-4" />
    </button>
  );
}

export function montarItensBusca(dados: {
  clientes: { id: string; nome: string; whatsapp?: string | null; email?: string | null; cpf?: string | null }[];
  contratos: { id: string; titulo_projeto: string; valor_total: number; status: string; numero_contrato?: string | null; clientes?: { nome?: string | null } | null }[];
  orcamentos: { id: string; cliente_nome: string; cliente_telefone: string; tipo_trabalho: string; bloqueado?: boolean | null }[];
  telas: { id: string; label: string; dica: string }[];
}): ResultadoBusca[] {
  const itens: ResultadoBusca[] = [];
  for (const t of dados.telas) {
    itens.push({ id: `t-${t.id}`, tipo: 'tela', titulo: t.label, detalhe: t.dica, textoBusca: normalizarBusca(`${t.label} ${t.dica}`), alvo: t.id });
  }
  for (const c of dados.clientes) {
    itens.push({ id: `c-${c.id}`, tipo: 'cliente', titulo: c.nome, detalhe: c.whatsapp || c.email || 'Sem contato', textoBusca: normalizarBusca(`${c.nome} ${c.email || ''} ${digitosTelefone(c.whatsapp || '')} ${(c.cpf || '').replace(/\D/g, '')}`), alvo: c.id });
  }
  for (const c of dados.contratos) {
    const cliente = c.clientes?.nome || '';
    itens.push({ id: `k-${c.id}`, tipo: 'contrato', titulo: c.titulo_projeto, detalhe: [cliente, formatarMoeda(c.valor_total), c.status === 'assinado' ? 'Assinado' : c.status === 'cancelado' ? 'Cancelado' : 'Aguardando assinatura'].filter(Boolean).join(' · '), textoBusca: normalizarBusca(`${c.titulo_projeto} ${cliente} ${c.numero_contrato || ''}`), alvo: c.id });
  }
  for (const o of dados.orcamentos) {
    if (o.bloqueado) continue;
    itens.push({ id: `o-${o.id}`, tipo: 'orcamento', titulo: o.cliente_nome || o.cliente_telefone, detalhe: [o.tipo_trabalho, o.cliente_telefone].filter(Boolean).join(' · '), textoBusca: normalizarBusca(`${o.cliente_nome} ${o.tipo_trabalho} ${digitosTelefone(o.cliente_telefone || '')}`), alvo: o.id });
  }
  return itens;
}

export default function BuscaRapida({ aberta, onAbrir, onFechar, itens, onEscolher }: { aberta: boolean; onAbrir: () => void; onFechar: () => void; itens: ResultadoBusca[]; onEscolher: (item: ResultadoBusca) => void }) {
  const [termo, setTermo] = useState('');
  const [selecionado, setSelecionado] = useState(0);
  const campo = useRef<HTMLInputElement>(null);

  // Ctrl+K (Windows) ou ⌘K (Mac) abre de qualquer tela.
  useEffect(() => {
    const tecla = (evento: KeyboardEvent) => {
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
        evento.preventDefault();
        onAbrir();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onAbrir]);

  useEffect(() => {
    if (!aberta) return;
    const t = window.setTimeout(() => campo.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [aberta]);

  const resultados = useMemo(() => {
    const busca = normalizarBusca(termo);
    if (!busca) return itens.filter((i) => i.tipo === 'tela').slice(0, 8);
    const digitos = busca.replace(/\D/g, '');
    const partes = busca.split(/\s+/).filter(Boolean);
    return itens
      .filter((i) => partes.every((p) => i.textoBusca.includes(p)) || (digitos.length >= 4 && i.textoBusca.includes(digitos)))
      .sort((a, b) => Number(b.textoBusca.startsWith(busca)) - Number(a.textoBusca.startsWith(busca)))
      .slice(0, 30);
  }, [itens, termo]);

  if (!aberta || typeof document === 'undefined') return null;

  const fechar = () => { setTermo(''); setSelecionado(0); onFechar(); };
  const abrir = (item: ResultadoBusca | undefined) => { if (!item) return; fechar(); onEscolher(item); };

  let indice = -1;
  const grupos = (['tela', 'cliente', 'contrato', 'orcamento'] as const)
    .map((tipo) => ({ tipo, lista: resultados.filter((r) => r.tipo === tipo) }))
    .filter((g) => g.lista.length > 0);

  return createPortal(
    <div className="obsidian fixed inset-0 z-[90] flex items-start justify-center bg-preto/60 p-0 sm:p-4 sm:pt-[12vh]" role="presentation" onClick={fechar}>
      <div role="dialog" aria-modal="true" aria-label="Buscar no CRM" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[100dvh] w-full max-w-xl flex-col overflow-hidden border border-linha bg-superficie shadow-cartao sm:max-h-[70vh] sm:rounded-3xl">
        <div className="flex items-center gap-2 border-b border-linha px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
          <Search className="h-5 w-5 shrink-0 text-texto-suave" />
          <input ref={campo} value={termo}
            onChange={(e) => { setTermo(e.target.value); setSelecionado(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') fechar();
              if (e.key === 'ArrowDown') { e.preventDefault(); setSelecionado((s) => Math.min(s + 1, resultados.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSelecionado((s) => Math.max(s - 1, 0)); }
              if (e.key === 'Enter') { e.preventDefault(); abrir(grupos.flatMap((g) => g.lista)[selecionado]); }
            }}
            placeholder="Buscar cliente, contrato, orçamento ou tela..."
            className="min-h-11 flex-1 bg-transparent text-base text-texto outline-none placeholder:text-texto-suave" />
          <button type="button" onClick={fechar} aria-label="Fechar busca" className="flex h-10 w-10 items-center justify-center rounded-lg text-texto-suave hover:bg-superficie-suave"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {!termo.trim() && <p className="px-3 pb-2 pt-1 text-xs text-texto-suave">Digite um nome, telefone ou o nome de uma tela. Dica: no computador, aperte Ctrl+K (ou ⌘K) de qualquer lugar.</p>}
          {termo.trim() && resultados.length === 0 && <p className="px-3 py-6 text-center text-sm text-texto-suave">Nada encontrado para &quot;{termo}&quot;.</p>}
          {grupos.map(({ tipo, lista }) => {
            const { rotulo, Icone } = TIPOS[tipo];
            return (
              <div key={tipo} className="mb-2">
                <p className="px-3 py-1 text-xs font-bold uppercase tracking-[0.02em] text-texto-suave">{rotulo}</p>
                {lista.map((item) => {
                  indice += 1;
                  const ativo = indice === selecionado;
                  return (
                    <button key={item.id} type="button" onClick={() => abrir(item)}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${ativo ? 'bg-superficie-suave' : 'hover:bg-superficie-suave'}`}>
                      <Icone className="h-4 w-4 shrink-0 text-texto-suave" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-texto">{item.titulo}</span>
                        <span className="block truncate text-xs text-texto-suave">{item.detalhe}</span>
                      </span>
                      {ativo && <CornerDownLeft className="hidden h-4 w-4 shrink-0 text-texto-suave sm:block" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
