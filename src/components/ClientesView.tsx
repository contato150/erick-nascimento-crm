'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Building2, MessageCircle, Pencil, Plus, Search, Trash2, UserRound, UsersRound } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { createClient } from '@/lib/supabase/client';
import { formatarMoeda } from '@/lib/crm-format';
import type { ContratoCRM } from '@/components/crm-types';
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
  created_at?: string | null;
}

type Props = {
  clientes: ClienteAcervo[];
  contratos: ContratoCRM[];
  origens: string[];
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onRecarregar: () => Promise<void> | void;
};

const INPUT = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-emerald-400 sm:text-sm';
const BOTAO = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50';
const BOTAO_2 = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-elevated px-4 text-sm font-semibold text-zinc-100 transition hover:border-white/20 active:scale-[0.98] disabled:opacity-50';
const ROTULO = 'text-[11px] font-bold uppercase tracking-wide text-zinc-400';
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

export default function ClientesView({ clientes, contratos, origens, onNotificar, onRecarregar }: Props) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [editando, setEditando] = useState<ClienteAcervo | 'novo' | null>(null);
  const [excluindo, setExcluindo] = useState<ClienteAcervo | null>(null);
  const [apagando, setApagando] = useState(false);

  const resumo = useMemo(() => {
    const mapa = new Map<string, { qtd: number; total: number }>();
    for (const c of contratos) {
      if (!c.cliente_id || c.status === 'cancelado') continue;
      const atual = mapa.get(c.cliente_id) || { qtd: 0, total: 0 };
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

  async function apagar() {
    if (!excluindo) return;
    setApagando(true);
    try {
      const { error } = await createClient().from('clientes').delete().eq('id', excluindo.id);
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

  const chips: Array<[Filtro, string]> = [['todos', 'Todos'], ['pf', 'Pessoa física (CPF)'], ['pj', 'Empresa (CNPJ)'], ['sem', 'Sem documento']];

  return (
    <div className="space-y-5">
      <section className="obs-hero rounded-3xl border border-white/[0.1] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300"><UsersRound className="h-3.5 w-3.5" /> Acervo</p>
            <h1 className="mt-1 flex items-center gap-3 text-3xl font-extrabold text-white">Clientes <span className="rounded-full bg-[#d4af37]/15 px-2.5 py-0.5 text-sm text-gold-text">{clientes.length}</span></h1>
            <p className="mt-1 text-sm text-zinc-300">Todos os clientes cadastrados, pessoa física ou empresa. Quem vira contrato entra aqui sozinho.</p>
          </div>
          <button type="button" onClick={() => setEditando('novo')} className={BOTAO}><Plus className="h-4 w-4" /> Novo cliente</button>
        </div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Buscar cliente</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF/CNPJ, telefone, e-mail ou cidade" className={`${INPUT} pl-9`} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {chips.map(([id, rotulo]) => (
            <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={filtro === id}
              className={`min-h-10 rounded-full border px-4 text-sm font-semibold transition ${filtro === id ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100' : 'border-white/[0.1] text-zinc-300 hover:border-white/25'}`}>
              {rotulo} ({contagem[id]})
            </button>
          ))}
        </div>
      </section>

      {filtrados.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/[0.1] p-8 text-center text-sm text-zinc-400">
          {clientes.length === 0 ? 'Nenhum cliente ainda. Clique em "Novo cliente" ou crie um contrato.' : 'Nenhum cliente com esse filtro.'}
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtrados.map((c) => {
            const docs = separarDocumentos(c.cpf);
            const tipo = tipoDe(c);
            const r = resumo.get(c.id);
            const zap = somenteDigitos(c.whatsapp);
            return (
              <li key={c.id} className="rounded-2xl border border-white/[0.1] bg-card/70 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tipo === 'pj' ? 'bg-sky-500/15 text-sky-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                      {tipo === 'pj' ? <Building2 className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate font-bold text-white">{c.nome}</h2>
                      <p className="truncate text-xs text-zinc-400">{[c.cidade, c.estado].filter(Boolean).join('/') || c.origem || 'Sem cidade'}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button type="button" onClick={() => setEditando(c)} aria-label={`Editar ${c.nome}`} className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-700/60 text-zinc-100 hover:bg-zinc-600"><Pencil className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setExcluindo(c)} aria-label={`Apagar ${c.nome}`} className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                <dl className="mt-3 grid gap-1 text-xs text-zinc-300">
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-zinc-500">CPF</dt><dd>{docs.cpf || '—'}</dd></div>
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-zinc-500">CNPJ</dt><dd>{docs.cnpj || '—'}</dd></div>
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-zinc-500">WhatsApp</dt><dd>{c.whatsapp ? mascararTelefone(c.whatsapp.replace(/^55/, '')) : '—'}</dd></div>
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-zinc-500">E-mail</dt><dd className="truncate">{c.email || '—'}</dd></div>
                </dl>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <p className="text-xs text-zinc-400">
                    {r ? <><strong className="text-white">{r.qtd}</strong> {r.qtd === 1 ? 'contrato' : 'contratos'} · <strong className="text-gold-text">{formatarMoeda(r.total)}</strong></> : 'Sem contratos'}
                  </p>
                  {zap && (
                    <a href={`https://wa.me/${zap.startsWith('55') ? zap : `55${zap}`}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nome}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-white hover:bg-emerald-500"><MessageCircle className="h-4 w-4" /></a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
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

      <ObsidianModal open={Boolean(excluindo)} onClose={() => setExcluindo(null)} title="Apagar cliente" description="Confirmar ação">
        <div className="grid gap-4">
          <p className="text-sm text-zinc-300">Apagar <strong className="text-white">{excluindo?.nome}</strong>? Isso não pode ser desfeito. Clientes com contratos não podem ser apagados.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setExcluindo(null)} className={BOTAO_2}>Cancelar</button>
            <button type="button" onClick={() => void apagar()} disabled={apagando} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50"><Trash2 className="h-4 w-4" /> {apagando ? 'Apagando...' : 'Apagar'}</button>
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

  const faltando = !nome.trim() ? 'Escreva o nome do cliente' : somenteDigitos(whatsapp).length < 10 ? 'Escreva o WhatsApp com DDD' : '';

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
        whatsapp: zap.startsWith('55') ? zap : `55${zap}`,
        email: email.trim() || null,
        cpf: juntarDocumentos(tipo, cpf, cnpj) || null,
        rg: rg.trim() || null,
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
        <div role="tablist" aria-label="Tipo de documento" className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.1] bg-black/30 p-1">
          {OPCOES_TIPO_DOCUMENTO.map((op) => (
            <button key={op.id} type="button" role="tab" aria-selected={tipo === op.id} onClick={() => setTipo(op.id)}
              className={`min-h-11 rounded-lg text-sm font-semibold transition ${tipo === op.id ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-300 hover:text-white'}`}>{op.rotulo}</button>
          ))}
        </div>
        <label className={`grid gap-1.5 ${ROTULO}`}><span>Nome <span className="text-rose-400">*</span></span>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === 'cnpj' ? 'Razão social ou nome fantasia' : 'Nome completo'} className={CAMPO} autoFocus />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {(tipo === 'cpf' || tipo === 'ambos') && (
            <label className={`grid gap-1.5 ${ROTULO}`}>CPF
              <input value={cpf} onChange={(e) => setCpf(mascararCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" className={CAMPO} />
            </label>
          )}
          {(tipo === 'cnpj' || tipo === 'ambos') && (
            <label className={`grid gap-1.5 ${ROTULO}`}>CNPJ
              <input value={cnpj} onChange={(e) => setCnpj(mascararCnpj(e.target.value))} inputMode="numeric" placeholder="00.000.000/0000-00" className={CAMPO} />
            </label>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`grid gap-1.5 ${ROTULO}`}><span>WhatsApp <span className="text-rose-400">*</span></span>
            <input value={whatsapp} onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))} inputMode="tel" placeholder="(82) 90000-0000" className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@email.com" className={CAMPO} />
          </label>
        </div>
        {duplicado && <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-200">Esse WhatsApp já está cadastrado para <strong>{duplicado.nome}</strong>.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`grid gap-1.5 ${ROTULO}`}>RG
            <input value={rg} onChange={(e) => setRg(e.target.value)} className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>Instagram
            <input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@usuario" className={CAMPO} />
          </label>
        </div>
        <label className={`grid gap-1.5 ${ROTULO}`}>Como conheceu
          <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={CAMPO}>
            <option value="">Selecione...</option>
            {[...new Set([...origens, ...(origem && !origens.includes(origem) ? [origem] : [])])].map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <h3 className="mt-1 border-t border-white/[0.08] pt-4 text-sm font-extrabold uppercase tracking-wide text-white">Endereço</h3>
        <label className={`grid gap-1.5 ${ROTULO}`}>CEP
          <input value={cep} onChange={(e) => setCep(mascararCep(e.target.value))} inputMode="numeric" placeholder="00000-000" className={CAMPO} />
          {avisoCep && <span className="text-[11px] font-normal normal-case tracking-normal text-amber-300">{avisoCep}</span>}
        </label>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <label className={`grid gap-1.5 ${ROTULO}`}>Logradouro
            <input value={rua} onChange={(e) => setRua(e.target.value)} placeholder="Rua, avenida..." className={CAMPO} />
          </label>
          <label className={`grid gap-1.5 ${ROTULO}`}>Nº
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
        <p className="text-xs text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
        {erro && <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">{erro}</p>}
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
