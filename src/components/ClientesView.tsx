'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpDown, Download, Filter, GitMerge, Mail, MessageCircle, Pencil, Phone, Plus, Search, SlidersHorizontal, Trash2, Upload, UsersRound } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import CamposExtraClienteForm from '@/components/CamposExtraClienteForm';
import { useFecharAoClicarFora } from '@/components/ui/useFecharAoClicarFora';
import { createClient } from '@/lib/supabase/client';
import { formatarMoeda } from '@/lib/crm-format';
import type { ContratoCRM, LancamentoFinanceiroCRM } from '@/components/crm-types';
import { whatsappInternacional } from '@/lib/envio-contrato';
import { guardarNaLixeira, lerParaLixeira } from '@/lib/lixeira';
import FichaCliente from '@/components/FichaCliente';
import type { OrcamentoLeadCRM } from '@/lib/crm-service';
import {
  OPCOES_TIPO_DOCUMENTO, erroDocumentos, juntarDocumentos, mascararCep, mascararCnpj, mascararCpf,
  mascararTelefone, separarDocumentos, somenteDigitos, type TipoDocumento,
} from '@/lib/documento-cliente';

// Acervo de clientes: quem já contratou (ou vai contratar), com CPF e/ou CNPJ.

export interface ClienteAcervo {
  id: string;
  nome: string;
  whatsapp?: string | null;
  email?: string | null;
  cpf?: string | null;
  rg?: string | null;
  endereco?: string | null;
  instagram?: string | null;
  origem?: string | null;
  cep?: string | null;
  numero_endereco?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  data_nascimento?: string | null;
  estado_civil?: string | null;
  profissao?: string | null;
  nacionalidade?: string | null;
  orgao_emissor_rg?: string | null;
  contato_emergencia_nome?: string | null;
  contato_emergencia_telefone?: string | null;
  razao_social?: string | null;
  nome_fantasia?: string | null;
  responsavel_nome?: string | null;
  responsavel_cpf?: string | null;
  responsavel_cargo?: string | null;
  inscricao_estadual_municipal?: string | null;
  site?: string | null;
  email_financeiro?: string | null;
  lgpd_consentimento_em?: string | null;
  created_at?: string | null;
}

type Props = {
  clientes: ClienteAcervo[];
  contratos: ContratoCRM[];
  origens: string[];
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onRecarregar: () => Promise<void> | void;
  /** Para a ficha do cliente (linha do tempo). */
  lancamentos?: LancamentoFinanceiroCRM[];
  orcamentos?: OrcamentoLeadCRM[];
  /** Busca rápida: abre a ficha deste cliente. */
  clienteEmFoco?: { id: string; n: number } | null;
};

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria sm:text-sm';
const BOTAO = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria transition hover:bg-primaria/90 active:scale-[0.98] disabled:opacity-50';
const BOTAO_2 = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha bg-superficie px-4 text-sm font-semibold text-texto transition hover:border-linha-forte active:scale-[0.98] disabled:opacity-50';
const ROTULO = 'text-xs font-bold uppercase tracking-[0.02em] text-texto-suave';
const CAMPO = `${INPUT} font-normal normal-case tracking-normal`;

type Filtro = 'todos' | 'pf' | 'pj' | 'sem';

function tipoDe(c: ClienteAcervo): Filtro {
  if (!somenteDigitos(c.cpf)) return 'sem';
  const d = separarDocumentos(c.cpf);
  return d.cnpj && !d.cpf ? 'pj' : 'pf';
}

function enderecoTexto(f: { rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; cep: string }) {
  const linha1 = [f.rua, f.numero].filter(Boolean).join(', ');
  const linha2 = [f.complemento, f.bairro].filter(Boolean).join(' - ');
  const linha3 = [f.cidade, f.uf].filter(Boolean).join('/');
  return [linha1, linha2, linha3, f.cep ? `CEP ${f.cep}` : ''].filter(Boolean).join(', ');
}

export default function ClientesView({ clientes, contratos, origens, onNotificar, onRecarregar, lancamentos = [], orcamentos = [], clienteEmFoco = null }: Props) {
  const [ficha, setFicha] = useState<ClienteAcervo | null>(null);
  const [focoAberto, setFocoAberto] = useState(0);
  if (clienteEmFoco && clienteEmFoco.n !== focoAberto) {
    // Ajuste de estado durante a renderização (padrão do React para reagir a uma prop nova).
    setFocoAberto(clienteEmFoco.n);
    setFicha(clientes.find((c) => c.id === clienteEmFoco.id) || null);
  }
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [editando, setEditando] = useState<ClienteAcervo | 'novo' | null>(null);
  const [excluindo, setExcluindo] = useState<ClienteAcervo | null>(null);
  const [mesclando, setMesclando] = useState<{ manter: ClienteAcervo; remover: ClienteAcervo } | null>(null);
  const [mesclandoOcupado, setMesclandoOcupado] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [aba, setAba] = useState<'ativo' | 'lead' | 'inativo' | 'todos'>('todos');
  const [filtroOrigem, setFiltroOrigem] = useState('');
  const [ordem, setOrdem] = useState<{ campo: string; dir: 'asc' | 'desc' }>({ campo: 'nome', dir: 'asc' });
  const [marcados, setMarcados] = useState<string[]>([]);
  const [menuFiltro, setMenuFiltro] = useState(false);
  const [menuColunas, setMenuColunas] = useState(false);
  const refMenuFiltro = useFecharAoClicarFora(menuFiltro, () => setMenuFiltro(false));
  const refMenuColunas = useFecharAoClicarFora(menuColunas, () => setMenuColunas(false));
  const [colunasOcultas, setColunasOcultas] = useState<string[]>([]);
  const [importando, setImportando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const c = window.localStorage.getItem('crm-clientes-colunas-ocultas');
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (c) { const l = JSON.parse(c); if (Array.isArray(l)) setColunasOcultas(l.filter((x) => typeof x === 'string')); }
    } catch { /* ok */ }
  }, []);

  const resumo = useMemo(() => {
    const mapa = new Map<string, { qtd: number; total: number; ultimo: number }>();
    for (const c of contratos) {
      if (!c.cliente_id || c.status === 'cancelado') continue;
      const atual = mapa.get(c.cliente_id) || { qtd: 0, total: 0, ultimo: 0 };
      const quando = Date.parse(`${(c.data_evento || c.created_at || '').slice(0, 10)}T12:00:00`);
      if (Number.isFinite(quando) && quando > atual.ultimo) atual.ultimo = quando;
      atual.qtd += 1;
      atual.total += Number(c.valor_total) || 0;
      mapa.set(c.cliente_id, atual);
    }
    return mapa;
  }, [contratos]);

  const contagem = useMemo(() => ({
    todos: clientes.length,
    pf: clientes.filter((c) => tipoDe(c) === 'pf').length,
    pj: clientes.filter((c) => tipoDe(c) === 'pj').length,
    sem: clientes.filter((c) => tipoDe(c) === 'sem').length,
  }), [clientes]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return clientes.filter((c) => {
      if (filtro !== 'todos' && tipoDe(c) !== filtro) return false;
      if (!termo) return true;
      return (
        c.nome.toLowerCase().includes(termo) ||
        (c.email || '').toLowerCase().includes(termo) ||
        (c.cidade || '').toLowerCase().includes(termo) ||
        (digitos.length >= 3 && (somenteDigitos(c.whatsapp).includes(digitos) || somenteDigitos(c.cpf).includes(digitos)))
      );
    });
  }, [clientes, busca, filtro]);

  // Mesmo nome (sem diferenciar maiúsculas e acentos): provável cadastro repetido.
  const parDuplicado = useMemo(() => {
    const chave = (nome: string) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const grupos = new Map<string, ClienteAcervo[]>();
    clientes.forEach((c) => { const k = chave(c.nome); if (k) grupos.set(k, [...(grupos.get(k) || []), c]); });
    const mapa = new Map<string, ClienteAcervo>();
    grupos.forEach((lista) => {
      if (lista.length < 2) return;
      lista.forEach((c) => { const outro = lista.find((x) => x.id !== c.id); if (outro) mapa.set(c.id, outro); });
    });
    return mapa;
  }, [clientes]);

  async function mesclar() {
    if (!mesclando) return;
    const { manter, remover } = mesclando;
    setMesclandoOcupado(true);
    try {
      const supabase = createClient();
      const completar: Record<string, unknown> = {};
      (Object.keys(remover) as Array<keyof ClienteAcervo>).forEach((campo) => {
        if (['id', 'user_id', 'created_at', 'updated_at', 'telefone_normalizado'].includes(String(campo))) return;
        if (!manter[campo] && remover[campo]) completar[campo as string] = remover[campo];
      });
      if (Object.keys(completar).length) {
        const { error } = await supabase.from('clientes').update(completar).eq('id', manter.id);
        if (error) throw error;
      }
      const { error: e1 } = await supabase.from('contratos').update({ cliente_id: manter.id }).eq('cliente_id', remover.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from('orcamentos_leads').update({ cliente_id: manter.id }).eq('cliente_id', remover.id);
      if (e2) throw e2;
      const { error: e3 } = await supabase.from('clientes').delete().eq('id', remover.id);
      if (e3) throw e3;
      onNotificar(`Cadastros de ${manter.nome} unidos em um só.`);
      setMesclando(null);
      await onRecarregar();
    } catch {
      onNotificar('Não foi possível unir os cadastros agora. Nada foi apagado.', true);
    } finally {
      setMesclandoOcupado(false);
    }
  }

  async function apagar() {
    if (!excluindo) return;
    setApagando(true);
    try {
      const copia = await lerParaLixeira('clientes', 'id', [excluindo.id]);
      const { error } = await createClient().from('clientes').delete().eq('id', excluindo.id);
      if (!error) await guardarNaLixeira('cliente', excluindo.nome, [{ tabela: 'clientes', linhas: copia }]);
      if (error) {
        onNotificar(/foreign|violates|restrict/i.test(error.message)
          ? 'Esse cliente tem contratos e não pode ser apagado.'
          : 'Não foi possível apagar o cliente agora.', true);
        return;
      }
      onNotificar(`Cliente ${excluindo.nome} apagado.`);
      setExcluindo(null);
      await onRecarregar();
    } finally {
      setApagando(false);
    }
  }

  const [hoje] = useState(() => Date.now());
  const COLUNAS: Array<[string, string]> = [['contato', 'Contato'], ['tags', 'Tags'], ['ultimo', 'Último trabalho'], ['contratos', 'Contratos'], ['valor', 'Valor total'], ['status', 'Status']];
  const mostrar = (id: string) => !colunasOcultas.includes(id);
  const alternarColuna = (id: string) => {
    setColunasOcultas((atual) => {
      const novo = atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id];
      try { window.localStorage.setItem('crm-clientes-colunas-ocultas', JSON.stringify(novo)); } catch { /* ok */ }
      return novo;
    });
  };
  const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  const coresAvatar = ['bg-superficie-suave text-texto', 'bg-superficie-suave text-texto', 'bg-superficie-suave text-texto', 'bg-superficie-suave text-texto', 'bg-superficie-suave text-texto', 'bg-superficie-suave text-texto'];
  const corAvatar = (nome: string) => coresAvatar[[...nome].reduce((t, ch) => t + ch.charCodeAt(0), 0) % coresAvatar.length];
  const relativo = (ms: number | null) => {
    if (!ms) return 'nunca comprou';
    const dias = Math.max(0, Math.floor((hoje - ms) / 86400000));
    if (dias < 1) return 'hoje';
    if (dias < 30) return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
    const meses = Math.floor(dias / 30);
    if (meses < 12) return `há ${meses} ${meses === 1 ? 'mês' : 'meses'}`;
    const anos = Math.floor(meses / 12);
    return `há ${anos} ${anos === 1 ? 'ano' : 'anos'}`;
  };
  const statusDe = (c: ClienteAcervo): 'ativo' | 'lead' | 'inativo' => {
    const r = resumo.get(c.id);
    if (!r) return 'lead';
    return r.ultimo && hoje - r.ultimo > 365 * 86400000 ? 'inativo' : 'ativo';
  };
  const contagemStatus = { ativo: 0, lead: 0, inativo: 0 };
  for (const c of clientes) contagemStatus[statusDe(c)] += 1;
  const abas: Array<['ativo' | 'lead' | 'inativo' | 'todos', string, number]> = [
    ['ativo', 'Ativos', contagemStatus.ativo], ['lead', 'Leads', contagemStatus.lead], ['inativo', 'Inativos', contagemStatus.inativo], ['todos', 'Todos', clientes.length],
  ];
  const origensUsadas = [...new Set(clientes.map((c) => c.origem).filter((o): o is string => Boolean(o)))].sort();

  const lista = filtrados
    .filter((c) => (aba === 'todos' || statusDe(c) === aba) && (!filtroOrigem || c.origem === filtroOrigem))
    .sort((x, y) => {
      const rx = resumo.get(x.id); const ry = resumo.get(y.id);
      const v = (c: ClienteAcervo, r: typeof rx): number | string => ordem.campo === 'contratos' ? (r?.qtd || 0) : ordem.campo === 'valor' ? (r?.total || 0) : ordem.campo === 'ultimo' ? (r?.ultimo || 0) : c.nome.toLowerCase();
      const vx = v(x, rx); const vy = v(y, ry);
      const cmp = typeof vx === 'string' ? vx.localeCompare(String(vy), 'pt-BR') : Number(vx) - Number(vy);
      return ordem.dir === 'asc' ? cmp : -cmp;
    });
  const ordenar = (campo: string) => setOrdem((o) => (o.campo === campo ? { campo, dir: o.dir === 'asc' ? 'desc' : 'asc' } : { campo, dir: campo === 'nome' ? 'asc' : 'desc' }));
  const todosMarcados = lista.length > 0 && lista.every((c) => marcados.includes(c.id));

  function exportarCsv() {
    const base = marcados.length ? lista.filter((c) => marcados.includes(c.id)) : lista;
    const linhas = [['Nome', 'WhatsApp', 'E-mail', 'CPF/CNPJ', 'Origem', 'Cidade', 'UF', 'Contratos', 'Valor total', 'Status']];
    for (const c of base) {
      const r = resumo.get(c.id);
      linhas.push([c.nome, c.whatsapp || '', c.email || '', c.cpf || '', c.origem || '', c.cidade || '', c.estado || '', String(r?.qtd || 0), (r?.total || 0).toFixed(2).replace('.', ','), statusDe(c)]);
    }
    const csv = linhas.map((l) => l.map((v) => { const t = String(v); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; }).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = `clientes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotificar(`${base.length} ${base.length === 1 ? 'cliente exportado' : 'clientes exportados'}.`);
  }

  async function importarCsv(arquivo: File) {
    setImportando(true);
    try {
      const texto = (await arquivo.text()).replace(/^﻿/, '');
      const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
      if (linhas.length < 2) { onNotificar('O arquivo está vazio. Use a 1ª linha com os títulos: nome;whatsapp;email;cpf;origem.', true); return; }
      const sep = linhas[0].includes(';') ? ';' : ',';
      const corta = (l: string) => l.split(sep).map((v) => v.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
      const cab = corta(linhas[0]).map((h) => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
      const idx = (...nomes: string[]) => cab.findIndex((h) => nomes.some((n) => h.includes(n)));
      const iNome = idx('nome'); const iZap = idx('whatsapp', 'telefone', 'celular'); const iMail = idx('mail'); const iDoc = idx('cpf', 'cnpj', 'documento'); const iOrigem = idx('origem');
      if (iNome < 0) { onNotificar('Não achei a coluna "nome" na 1ª linha do arquivo.', true); return; }
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { onNotificar('Sessão expirada. Entre novamente.', true); return; }
      const jaTem = new Set(clientes.map((c) => somenteDigitos(c.whatsapp)).filter(Boolean));
      const novos: Array<Record<string, string | null>> = [];
      let ignorados = 0;
      for (const linha of linhas.slice(1)) {
        const col = corta(linha);
        const nome = (col[iNome] || '').trim();
        const zap = iZap >= 0 ? somenteDigitos(col[iZap]) : '';
        const zapFinal = zap ? (zap.startsWith('55') ? zap : `55${zap}`) : '';
        if (!nome || (zapFinal && jaTem.has(zapFinal))) { ignorados += 1; continue; }
        if (zapFinal) jaTem.add(zapFinal);
        novos.push({ user_id: user.id, nome, whatsapp: zapFinal || null, email: iMail >= 0 ? (col[iMail] || null) : null, cpf: iDoc >= 0 ? (col[iDoc] || null) : null, origem: iOrigem >= 0 ? (col[iOrigem] || null) : null });
      }
      if (!novos.length) { onNotificar(`Nada novo para importar (${ignorados} linhas repetidas ou sem nome).`, true); return; }
      const { error } = await supabase.from('clientes').insert(novos);
      if (error) { onNotificar('Não foi possível importar agora. Confira o arquivo e tente de novo.', true); return; }
      onNotificar(`${novos.length} clientes importados${ignorados ? `, ${ignorados} ignorados (repetidos ou sem nome)` : ''}.`);
      await onRecarregar();
    } finally {
      setImportando(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  }

  const botaoTopo = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-linha bg-superficie px-3 text-sm font-semibold text-texto transition hover:bg-superficie-suave active:scale-[0.98] disabled:opacity-50';
  const cabecalho = (campo: string, rotulo: string, extra = '') => (
    <button type="button" onClick={() => ordenar(campo)} className={`inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-[0.02em] text-texto ${extra}`}>
      {rotulo}<ArrowUpDown className={`h-3 w-3 ${ordem.campo === campo ? 'text-sucesso' : 'text-texto-suave'}`} />
    </button>
  );

  return (
    <div className="space-y-4">
      <section className="obs-hero rounded-3xl border border-linha p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-3 text-xl font-extrabold uppercase tracking-[0.02em] text-texto sm:text-2xl">
            <UsersRound className="h-6 w-6 text-sucesso" /> Clientes
            <span className="rounded-full bg-primaria px-3 py-0.5 text-sm font-bold normal-case tracking-normal text-texto-sobre-primaria">{lista.length} de {clientes.length}</span>
          </h1>
        </div>
        <div className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div role="tablist" aria-label="Situação do cliente" className="inline-flex w-full max-w-full overflow-x-auto rounded-full border border-linha bg-superficie-suave p-1 xl:w-auto">
            {abas.map(([id, rotulo, qtd]) => (
              <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
                className={`min-h-9 shrink-0 grow rounded-full px-2 text-sm font-semibold transition sm:px-4 xl:grow-0 ${aba === id ? 'bg-linha text-texto shadow' : 'text-texto hover:text-texto'}`}>
                {rotulo} <span className="ml-1 text-xs opacity-70">{id === 'todos' ? '' : qtd}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[12rem] flex-1 xl:w-64 xl:flex-none">
              <span className="sr-only">Buscar cliente</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar..." className={`${INPUT} border-linha bg-superficie-suave pl-9`} />
            </label>
            <div className="relative" ref={refMenuFiltro}>
              <button type="button" onClick={() => { setMenuFiltro((v) => !v); setMenuColunas(false); }} aria-expanded={menuFiltro} className={botaoTopo}><Filter className="h-4 w-4" /> Filtrar{(filtro !== 'todos' || filtroOrigem) && <span className="rounded-full bg-primaria px-1.5 text-xs font-bold text-texto-sobre-primaria">ativo</span>}</button>
              {menuFiltro && (
                <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-linha bg-superficie p-3 shadow-cartao">
                  <p className={ROTULO}>Tipo de documento</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {([['todos', 'Todos'], ['pf', 'CPF'], ['pj', 'CNPJ'], ['sem', 'Sem documento']] as Array<[Filtro, string]>).map(([id, rotulo]) => (
                      <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={filtro === id} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${filtro === id ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha text-texto'}`}>{rotulo} ({contagem[id]})</button>
                    ))}
                  </div>
                  <p className={`${ROTULO} mt-3`}>Origem</p>
                  <select value={filtroOrigem} onChange={(e) => setFiltroOrigem(e.target.value)} className={`${INPUT} mt-1.5`}>
                    <option value="">Todas as origens</option>
                    {origensUsadas.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                  <button type="button" onClick={() => { setFiltro('todos'); setFiltroOrigem(''); }} className="mt-3 text-xs font-semibold text-sucesso hover:underline">Limpar filtros</button>
                </div>
              )}
            </div>
            <div className="relative hidden md:block" ref={refMenuColunas}>
              <button type="button" onClick={() => { setMenuColunas((v) => !v); setMenuFiltro(false); }} aria-expanded={menuColunas} className={botaoTopo}><SlidersHorizontal className="h-4 w-4" /> Colunas{colunasOcultas.length > 0 && <span className="rounded-full bg-linha px-1.5 text-xs font-bold">{colunasOcultas.length} ocultas</span>}</button>
              {menuColunas && (
                <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-linha bg-superficie p-3 shadow-cartao">
                  <p className={ROTULO}>Mostrar colunas</p>
                  <ul className="mt-2 space-y-1">
                    {COLUNAS.map(([id, rotulo]) => (
                      <li key={id}><label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-texto"><input type="checkbox" checked={mostrar(id)} onChange={() => alternarColuna(id)} className="h-4 w-4 accent-primaria" />{rotulo}</label></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <button type="button" onClick={exportarCsv} className={botaoTopo}><Download className="h-4 w-4" /> Exportar{marcados.length > 0 && ` (${marcados.length})`}</button>
            <button type="button" onClick={() => arquivoRef.current?.click()} disabled={importando} className={botaoTopo}><Upload className="h-4 w-4" /> {importando ? 'Importando...' : 'Importar'}</button>
            <input ref={arquivoRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importarCsv(f); }} />
            <button type="button" onClick={() => setEditando('novo')} className={`${BOTAO} w-full sm:w-auto`}><Plus className="h-4 w-4" /> Novo</button>
          </div>
        </div>
      </section>

      {lista.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-linha p-8 text-center text-sm text-texto-suave">
          {clientes.length === 0 ? 'Nenhum cliente ainda. Clique em "Novo", importe um arquivo CSV ou crie um contrato.' : 'Nenhum cliente com esses filtros.'}
        </p>
      ) : (
        <>
        <ul className="space-y-2 md:hidden" aria-label="Clientes">
          {lista.map((c) => {
            const r = resumo.get(c.id);
            const zap = somenteDigitos(c.whatsapp);
            const st = statusDe(c);
            return (
              <li key={c.id} className="rounded-2xl border border-linha bg-superficie p-3">
                <div className="flex items-start gap-3">
                  <button type="button" onClick={() => setFicha(c)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-superficie-suave text-sm font-extrabold text-texto ring-1 ring-linha">{iniciais(c.nome)}</span>
                    <span className="min-w-0">
                      <span className="block break-words font-bold leading-tight text-texto">{c.nome}</span>
                      <span className="mt-0.5 block truncate text-xs text-texto-suave">{c.whatsapp || c.email || 'Sem contato'}</span>
                    </span>
                  </button>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold ${st === 'ativo' ? 'border-sucesso/50 bg-superficie text-sucesso' : st === 'lead' ? 'border-aviso/50 bg-superficie text-aviso' : 'border-linha bg-superficie text-texto-suave'}`}>{st === 'ativo' ? 'Ativo' : st === 'lead' ? 'Lead' : 'Inativo'}</span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-linha pt-3">
                  <p className="text-xs text-texto-suave">{r?.qtd || 0} {(r?.qtd || 0) === 1 ? 'contrato' : 'contratos'} · <span className="font-bold text-texto">{formatarMoeda(r?.total || 0)}</span></p>
                  <div className="flex items-center gap-1.5">
                    {zap && <a href={`https://wa.me/${whatsappInternacional(zap) || zap}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nome}`} className="flex h-11 w-11 items-center justify-center rounded-lg border border-linha text-sucesso"><MessageCircle className="h-5 w-5" /></a>}
                    <button type="button" onClick={() => setEditando(c)} aria-label={`Editar ${c.nome}`} className="flex h-11 w-11 items-center justify-center rounded-lg border border-linha text-texto-suave"><Pencil className="h-4 w-4" /></button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-hidden rounded-2xl border border-linha obs-card text-texto md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse text-sm">
              <thead>
                <tr className="bg-superficie-suave text-left">
                  <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Selecionar todos" checked={todosMarcados} onChange={() => setMarcados(todosMarcados ? [] : lista.map((c) => c.id))} className="h-4 w-4 accent-primaria" /></th>
                  <th className="px-3 py-3">{cabecalho('nome', 'Cliente')}</th>
                  {mostrar('contato') && <th className="px-3 py-3 text-xs font-extrabold uppercase tracking-[0.02em] text-texto">Contato</th>}
                  {mostrar('tags') && <th className="px-3 py-3 text-xs font-extrabold uppercase tracking-[0.02em] text-texto">Tags</th>}
                  {mostrar('ultimo') && <th className="px-3 py-3">{cabecalho('ultimo', 'Último trabalho')}</th>}
                  {mostrar('contratos') && <th className="px-3 py-3 text-center">{cabecalho('contratos', 'Contratos')}</th>}
                  {mostrar('valor') && <th className="px-3 py-3 text-right">{cabecalho('valor', 'Valor total')}</th>}
                  {mostrar('status') && <th className="px-3 py-3 text-xs font-extrabold uppercase tracking-[0.02em] text-texto">Status</th>}
                  <th className="px-3 py-3 text-right text-xs font-extrabold uppercase tracking-[0.02em] text-texto-suave">Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => {
                  const r = resumo.get(c.id);
                  const zap = somenteDigitos(c.whatsapp);
                  const st = statusDe(c);
                  return (
                    <tr key={c.id} onClick={() => setFicha(c)} className="cursor-pointer border-t border-linha transition hover:bg-superficie-suave">
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Selecionar ${c.nome}`} checked={marcados.includes(c.id)} onChange={() => setMarcados((m) => (m.includes(c.id) ? m.filter((x) => x !== c.id) : [...m, c.id]))} className="h-4 w-4 accent-primaria" /></td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${corAvatar(c.nome)} !text-texto ring-1 ring-linha`}>{iniciais(c.nome)}</span>
                          <div className="min-w-0">
                            <p className="max-w-[14rem] break-words font-bold leading-tight text-texto">{c.nome}{parDuplicado.has(c.id) && <span className="ml-2 rounded-full bg-superficie px-2 py-0.5 align-middle text-xs font-bold uppercase tracking-[0.02em] text-aviso border border-aviso/40">Possível duplicado</span>}</p>
                            <p className="text-xs text-texto-suave">{c.created_at ? `Cliente desde ${new Date(c.created_at).toLocaleDateString('pt-BR')}` : 'Cliente cadastrado'}</p>
                          </div>
                        </div>
                      </td>
                      {mostrar('contato') && <td className="px-3 py-3 text-xs text-texto">{c.email && <p className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{c.email}</span></p>}{c.whatsapp ? <p className="mt-1 flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 shrink-0" />{c.whatsapp}</p> : !c.email && '—'}</td>}
                      {mostrar('tags') && <td className="px-3 py-3 text-xs">{c.origem ? <span className="rounded-full bg-superficie-suave px-2 py-0.5 font-semibold text-texto-suave">{c.origem}</span> : <span className="text-texto-suave">-</span>}</td>}
                      {mostrar('ultimo') && <td className="px-3 py-3 text-xs text-texto-suave">{relativo(r?.ultimo ?? null)}</td>}
                      {mostrar('contratos') && <td className="px-3 py-3 text-center text-lg font-extrabold text-texto">{r?.qtd || 0}</td>}
                      {mostrar('valor') && <td className="px-3 py-3 text-right font-bold text-texto">{formatarMoeda(r?.total || 0)}</td>}
                      {mostrar('status') && <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold border ${st === 'ativo' ? 'border-sucesso/50 bg-superficie text-sucesso' : st === 'lead' ? 'border-aviso/50 bg-superficie text-aviso' : 'border-linha bg-superficie text-texto-suave'}`}>{st === 'ativo' ? 'Ativo' : st === 'lead' ? 'Lead' : 'Inativo'}</span></td>}
                      <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {zap && <a href={`https://wa.me/${whatsappInternacional(zap) || zap}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nome}`} className="flex h-9 w-9 items-center justify-center rounded-full text-sucesso hover:bg-superficie-suave"><MessageCircle className="h-5 w-5" /></a>}
                          {parDuplicado.has(c.id) && <button type="button" title="Unir este cadastro com o outro do mesmo nome" onClick={() => { const outro = parDuplicado.get(c.id)!; const antigo = (Date.parse(c.created_at || '') || 0) <= (Date.parse(outro.created_at || '') || 0); setMesclando(antigo ? { manter: c, remover: outro } : { manter: outro, remover: c }); }} aria-label={`Unir ${c.nome} com o cadastro repetido`} className="flex h-9 w-9 items-center justify-center rounded-lg bg-aviso text-sobre-status hover:bg-aviso/90"><GitMerge className="h-4 w-4" /></button>}
                          <button type="button" onClick={() => setEditando(c)} aria-label={`Editar ${c.nome}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-linha text-texto-suave transition-colors hover:border-linha-forte hover:text-texto"><Pencil className="h-4 w-4" /></button>
                          <button type="button" onClick={() => setExcluindo(c)} aria-label={`Apagar ${c.nome}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-linha text-alerta transition-colors hover:border-alerta hover:bg-alerta hover:text-sobre-status"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {ficha && (
        <FichaCliente
          cliente={ficha}
          contratos={contratos}
          lancamentos={lancamentos}
          orcamentos={orcamentos}
          onFechar={() => setFicha(null)}
          onEditar={() => { setEditando(ficha); setFicha(null); }}
          onNotificar={onNotificar}
        />
      )}

      {editando && (
        <FormularioCliente
          cliente={editando === 'novo' ? null : editando}
          origens={origens}
          clientes={clientes}
          onFechar={() => setEditando(null)}
          onSalvo={async (nome, novo) => {
            setEditando(null);
            onNotificar(novo ? `Cliente ${nome} cadastrado.` : `Cliente ${nome} atualizado.`);
            await onRecarregar();
          }}
          onErro={(m) => onNotificar(m, true)}
        />
      )}

      <ObsidianModal open={Boolean(mesclando)} onClose={() => setMesclando(null)} title="Unir cadastros repetidos" description="Confirmar ação">
        <div className="grid gap-4">
          <p className="text-sm text-texto">Existem dois cadastros de <strong className="text-texto">{mesclando?.manter.nome}</strong>. Vou manter o mais antigo (cliente desde {mesclando?.manter.created_at ? new Date(mesclando.manter.created_at).toLocaleDateString('pt-BR') : '—'}), passar para ele os contratos e orçamentos do outro e completar os dados que estiverem vazios. Depois o cadastro repetido é apagado.</p>
          <p className="rounded-lg bg-superficie-suave p-3 text-xs text-texto">Fica: {mesclando?.manter.whatsapp || 'sem WhatsApp'}<br />Sai: {mesclando?.remover.whatsapp || 'sem WhatsApp'}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMesclando(null)} className={BOTAO_2}>Cancelar</button>
            <button type="button" onClick={() => void mesclar()} disabled={mesclandoOcupado} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-aviso px-4 text-sm font-bold text-sobre-status hover:bg-aviso/90 disabled:opacity-50"><GitMerge className="h-4 w-4" />{mesclandoOcupado ? 'Unindo...' : 'Unir cadastros'}</button>
          </div>
        </div>
      </ObsidianModal>

      <ObsidianModal open={Boolean(excluindo)} onClose={() => setExcluindo(null)} title="Apagar cliente" description="Confirmar ação">
        <div className="grid gap-4">
          <p className="text-sm text-texto">Apagar <strong className="text-texto">{excluindo?.nome}</strong>? Ele vai para a Lixeira e dá para recuperar por 30 dias. Clientes com contratos não podem ser apagados.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExcluindo(null)} className={BOTAO_2}>Cancelar</button>
            <button type="button" onClick={() => void apagar()} disabled={apagando} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-alerta px-4 text-sm font-bold text-sobre-status hover:bg-alerta/90 disabled:opacity-50"><Trash2 className="h-4 w-4" /> {apagando ? 'Apagando...' : 'Apagar'}</button>
          </div>
        </div>
      </ObsidianModal>
    </div>
  );
}

function FormularioCliente({ cliente, origens, clientes, onFechar, onSalvo, onErro }: {
  cliente: ClienteAcervo | null;
  origens: string[];
  clientes: ClienteAcervo[];
  onFechar: () => void;
  onSalvo: (nome: string, novo: boolean) => Promise<void>;
  onErro: (mensagem: string) => void;
}) {
  const docs = separarDocumentos(cliente?.cpf);
  const [tipo, setTipo] = useState<TipoDocumento>(cliente?.cpf ? docs.tipo : 'cpf');
  const [cpf, setCpf] = useState(docs.cpf);
  const [cnpj, setCnpj] = useState(docs.cnpj);
  const [nome, setNome] = useState(cliente?.nome || '');
  const [whatsapp, setWhatsapp] = useState(cliente?.whatsapp ? mascararTelefone(cliente.whatsapp.replace(/^55/, '')) : '');
  const [email, setEmail] = useState(cliente?.email || '');
  const [rg, setRg] = useState(cliente?.rg || '');
  const [instagram, setInstagram] = useState(cliente?.instagram || '');
  const [origem, setOrigem] = useState(cliente?.origem || '');
  const [cep, setCep] = useState(cliente?.cep ? mascararCep(cliente.cep) : '');
  const [rua, setRua] = useState(cliente?.endereco && !cliente.cep ? cliente.endereco : '');
  const [numero, setNumero] = useState(cliente?.numero_endereco || '');
  const [complemento, setComplemento] = useState(cliente?.complemento || '');
  const [bairro, setBairro] = useState(cliente?.bairro || '');
  const [cidade, setCidade] = useState(cliente?.cidade || '');
  const [uf, setUf] = useState(cliente?.estado || '');
  const [extra, setExtra] = useState({
    data_nascimento: cliente?.data_nascimento || '',
    estado_civil: cliente?.estado_civil || '',
    profissao: cliente?.profissao || '',
    nacionalidade: cliente?.nacionalidade || 'Brasileiro(a)',
    orgao_emissor_rg: cliente?.orgao_emissor_rg || '',
    contato_emergencia_nome: cliente?.contato_emergencia_nome || '',
    contato_emergencia_telefone: cliente?.contato_emergencia_telefone || '',
    razao_social: cliente?.razao_social || '',
    nome_fantasia: cliente?.nome_fantasia || '',
    responsavel_nome: cliente?.responsavel_nome || '',
    responsavel_cpf: cliente?.responsavel_cpf || '',
    responsavel_cargo: cliente?.responsavel_cargo || '',
    inscricao_estadual_municipal: cliente?.inscricao_estadual_municipal || '',
    site: cliente?.site || '',
    email_financeiro: cliente?.email_financeiro || '',
  });
  const [lgpd, setLgpd] = useState(Boolean(cliente?.lgpd_consentimento_em));
  const ajustar = (campo: keyof typeof extra, valor: string) => setExtra((atual) => ({ ...atual, [campo]: valor }));
  const [avisoCep, setAvisoCep] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const cepDigitos = somenteDigitos(cep);
  useEffect(() => {
    if (cepDigitos.length !== 8) return;
    const controle = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const resposta = await fetch(`https://viacep.com.br/ws/${cepDigitos}/json/`, { signal: controle.signal });
        const dados = await resposta.json() as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
        if (dados.erro) { setAvisoCep('CEP não encontrado. Preencha à mão.'); return; }
        setAvisoCep('');
        setRua((a) => dados.logradouro || a);
        setBairro((a) => dados.bairro || a);
        setCidade((a) => dados.localidade || a);
        setUf((a) => dados.uf || a);
      } catch { /* sem internet ou cancelado: preenche à mão */ }
    }, 350);
    return () => { window.clearTimeout(timer); controle.abort(); };
  }, [cepDigitos]);

  const duplicado = useMemo(() => {
    const d = somenteDigitos(whatsapp);
    if (d.length < 10) return null;
    return clientes.find((c) => c.id !== cliente?.id && somenteDigitos(c.whatsapp).endsWith(d)) || null;
  }, [whatsapp, clientes, cliente]);

  // Só o nome é obrigatório. Os outros dados podem ficar para depois;
  // se a pessoa começou a digitar um campo, ele precisa estar completo.
  const zapDigitos = somenteDigitos(whatsapp);
  const faltando = !nome.trim() ? 'Escreva o nome do cliente'
    : zapDigitos.length > 0 && zapDigitos.length < 10 ? 'Complete o WhatsApp com DDD'
    : cepDigitos.length > 0 && cepDigitos.length !== 8 ? 'Complete o CEP'
    : '';

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (faltando) return;
    const problema = erroDocumentos(tipo, cpf, cnpj, false);
    if (problema) { setErro(problema); return; }
    setSalvando(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sessão expirada. Entre novamente.');
      const zap = somenteDigitos(whatsapp);
      const cepFormatado = cepDigitos ? mascararCep(cep) : '';
      const registro = {
        nome: nome.trim(),
        whatsapp: zap ? (zap.startsWith('55') ? zap : `55${zap}`) : null,
        email: email.trim() || null,
        cpf: juntarDocumentos(tipo, cpf, cnpj) || null,
        rg: rg.trim() || null,
        ...(tipo === 'cnpj'
          ? {
            razao_social: extra.razao_social.trim() || null,
            nome_fantasia: extra.nome_fantasia.trim() || null,
            responsavel_nome: extra.responsavel_nome.trim() || null,
            responsavel_cpf: somenteDigitos(extra.responsavel_cpf) ? mascararCpf(extra.responsavel_cpf) : null,
            responsavel_cargo: extra.responsavel_cargo.trim() || null,
            inscricao_estadual_municipal: extra.inscricao_estadual_municipal.trim() || null,
            site: extra.site.trim() || null,
            email_financeiro: extra.email_financeiro.trim() || null,
          }
          : {
            data_nascimento: extra.data_nascimento || null,
            estado_civil: extra.estado_civil || null,
            profissao: extra.profissao.trim() || null,
            nacionalidade: extra.nacionalidade.trim() || null,
            orgao_emissor_rg: extra.orgao_emissor_rg.trim() || null,
            contato_emergencia_nome: extra.contato_emergencia_nome.trim() || null,
            contato_emergencia_telefone: extra.contato_emergencia_telefone.trim() || null,
          }),
        lgpd_consentimento_em: lgpd ? (cliente?.lgpd_consentimento_em || new Date().toISOString()) : null,
        instagram: instagram.trim() || null,
        origem: origem || null,
        cep: cepFormatado || null,
        numero_endereco: numero.trim() || null,
        complemento: complemento.trim() || null,
        bairro: bairro.trim() || null,
        cidade: cidade.trim() || null,
        estado: uf.trim().toUpperCase() || null,
        endereco: enderecoTexto({ rua: rua.trim(), numero: numero.trim(), complemento: complemento.trim(), bairro: bairro.trim(), cidade: cidade.trim(), uf: uf.trim().toUpperCase(), cep: cepFormatado }) || null,
      };
      const { error } = cliente
        ? await supabase.from('clientes').update(registro).eq('id', cliente.id)
        : await supabase.from('clientes').insert({ ...registro, user_id: user.id });
      if (error) throw new Error('Não foi possível salvar o cliente agora.');
      await onSalvo(registro.nome, !cliente);
    } catch (falha) {
      const mensagem = falha instanceof Error ? falha.message : 'Não foi possível salvar.';
      setErro(mensagem);
      onErro(mensagem);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <ObsidianModal open onClose={onFechar} title={cliente ? 'Editar cliente' : 'Novo cliente'} description="Dados usados nos contratos" widthClassName="sm:max-w-xl">
      <form onSubmit={(e) => void salvar(e)} className="grid gap-4">
        <div role="tablist" aria-label="Tipo de documento" className="grid grid-cols-2 gap-1 rounded-xl border border-linha bg-superficie-suave p-1">
          {OPCOES_TIPO_DOCUMENTO.map((op) => (
            <button key={op.id} type="button" role="tab" aria-selected={tipo === op.id} onClick={() => setTipo(op.id)}
              className={`min-h-11 rounded-lg text-sm font-semibold transition ${tipo === op.id ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto hover:text-texto'}`}>{op.rotulo}</button>
          ))}
        </div>
        <label className={`grid gap-1.5 ${ROTULO}`}><span>Nome <span className="text-alerta">*</span></span>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === 'cnpj' ? 'Razão social ou nome fantasia' : 'Nome completo'} className={CAMPO} autoFocus />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {(tipo === 'cpf' || tipo === 'ambos') && (
            <label className={`grid gap-1.5 ${ROTULO}`}><span>CPF</span>
              <input value={cpf} onChange={(e) => setCpf(mascararCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" className={CAMPO} />
            </label>
          )}
          {(tipo === 'cnpj' || tipo === 'ambos') && (
            <label className={`grid gap-1.5 ${ROTULO}`}><span>CNPJ</span>
              <input value={cnpj} onChange={(e) => setCnpj(mascararCnpj(e.target.value))} inputMode="numeric" placeholder="00.000.000/0000-00" className={CAMPO} />
            </label>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`grid gap-1.5 ${ROTULO}`}><span>WhatsApp</span>
            <input value={whatsapp} onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))} inputMode="tel" placeholder="(82) 90000-0000" className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@email.com" className={CAMPO} />
          </label>
        </div>
        {duplicado && <p className="rounded-lg bg-superficie p-3 text-xs text-aviso border border-aviso/40">Esse WhatsApp já está cadastrado para <strong>{duplicado.nome}</strong>.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {tipo !== 'cnpj' && (
            <label className={`grid gap-1.5 ${ROTULO}`}>RG
              <input value={rg} onChange={(e) => setRg(e.target.value)} className={CAMPO} />
            </label>
          )}
          <label className={`grid gap-1.5 ${ROTULO}`}>Instagram
            <input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@usuario" className={CAMPO} />
          </label>
        </div>
        <CamposExtraClienteForm
          tipo={tipo === 'cnpj' ? 'cnpj' : 'cpf'}
          valores={extra}
          onChange={ajustar}
          classeCampo={CAMPO}
          classeRotulo={ROTULO}
          obrigatorios={[]}
        />
        <label className={`grid gap-1.5 ${ROTULO}`}>Como conheceu
          <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={CAMPO}>
            <option value="">Selecione...</option>
            {[...new Set([...origens, ...(origem && !origens.includes(origem) ? [origem] : [])])].map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <h3 className="mt-1 border-t border-linha pt-4 text-sm font-extrabold uppercase tracking-[0.02em] text-texto">Endereço</h3>
        <label className={`grid gap-1.5 ${ROTULO}`}><span>CEP</span>
          <input value={cep} onChange={(e) => setCep(mascararCep(e.target.value))} inputMode="numeric" placeholder="00000-000" className={CAMPO} />
          {avisoCep && <span className="text-xs font-normal normal-case tracking-normal text-aviso">{avisoCep}</span>}
        </label>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <label className={`grid gap-1.5 ${ROTULO}`}>Logradouro
            <input value={rua} onChange={(e) => setRua(e.target.value)} placeholder="Rua, avenida..." className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}><span>Nº</span>
            <input value={numero} onChange={(e) => setNumero(e.target.value)} className={CAMPO} />
          </label>
        </div>
        <label className={`grid gap-1.5 ${ROTULO}`}>Complemento
          <input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Apto, bloco..." className={CAMPO} />
        </label>
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_5rem]">
          <label className={`grid gap-1.5 ${ROTULO}`}>Bairro
            <input value={bairro} onChange={(e) => setBairro(e.target.value)} className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>Cidade
            <input value={cidade} onChange={(e) => setCidade(e.target.value)} className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>UF
            <input value={uf} maxLength={2} onChange={(e) => setUf(e.target.value.toUpperCase())} className={CAMPO} />
          </label>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-linha bg-superficie p-3 text-xs text-texto">
          <input type="checkbox" checked={lgpd} onChange={(e) => setLgpd(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primaria" />
          <span>O cliente autorizou o uso dos dados para este atendimento (LGPD). A data fica registrada.</span>
        </label>
        <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório. O resto você pode completar depois.</p>
        {erro && <p role="alert" className="rounded-lg bg-superficie p-3 text-sm text-alerta border-alerta/40 border">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onFechar} className={BOTAO_2}>Cancelar</button>
          <button type="submit" disabled={salvando || Boolean(faltando)} className={BOTAO}>
            {salvando ? 'Salvando...' : faltando || (cliente ? 'Salvar alterações' : 'Cadastrar cliente')}
          </button>
        </div>
      </form>
    </ObsidianModal>
  );
}
