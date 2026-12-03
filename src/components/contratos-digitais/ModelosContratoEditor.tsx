'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { Copy, Eye, FilePlus2, FileText, Pencil, Save, Search, Trash2, X } from 'lucide-react';
import { JanelaNoTopo } from '@/components/ui/MotionPrimitives';
import { useModalBehavior } from '@/components/useModalBehavior';
import { excluirTemplateContrato, salvarTemplateContrato } from '@/lib/crm-service';
import {
  renderizarTextoContrato,
  VARIAVEIS_CONTRATO,
  type ContratoTemplate,
  type DadosContratoTemplate,
} from '@/lib/contract-templates';

const GRUPOS: Array<{ titulo: string; chaves: string[] }> = [
  { titulo: 'Cliente', chaves: ['qualificacao_cliente', 'nome_cliente', 'documento_cliente', 'rg_cliente', 'email_cliente', 'telefone_cliente', 'endereco_cliente', 'instagram_cliente'] },
  { titulo: 'Cliente: pessoa física', chaves: ['nacionalidade_cliente', 'estado_civil_cliente', 'profissao_cliente', 'data_nascimento_cliente', 'orgao_emissor_rg_cliente'] },
  { titulo: 'Cliente: empresa', chaves: ['razao_social_cliente', 'nome_fantasia_cliente', 'inscricao_cliente', 'responsavel_nome_cliente', 'responsavel_cpf_cliente', 'responsavel_cargo_cliente', 'email_financeiro_cliente'] },
  { titulo: 'Testemunha', chaves: ['testemunha', 'testemunha_nome', 'testemunha_cpf'] },
  { titulo: 'Trabalho e datas', chaves: ['numero_contrato', 'tipo_trabalho', 'data_evento', 'horario_evento', 'local_evento', 'data_atual'] },
  { titulo: 'Valores e pagamento', chaves: ['valor_total', 'valor_sinal', 'saldo_restante', 'quantidade_parcelas', 'valor_parcela', 'vencimento_sinal', 'forma_pagamento'] },
  { titulo: 'Sua empresa (contratada)', chaves: ['nome_produtora', 'documento_produtora', 'endereco_produtora', 'telefone_produtora', 'email_produtora', 'cidade_foro', 'instagram_produtora', 'site_produtora'] },
];

const NOMES_CURTOS: Record<string, string> = {
  qualificacao_cliente: 'Dados completos do cliente (automático)',
  documento_cliente: 'CPF ou CNPJ',
  documento_produtora: 'CPF ou CNPJ da empresa',
};

const DADOS_EXEMPLO: DadosContratoTemplate = {
  numero_contrato: 'CTR-2026-0001',
  nome_cliente: 'Maria Souza',
  cpf_cliente: '529.982.247-25',
  rg_cliente: '1234567',
  email_cliente: 'maria@exemplo.com',
  telefone_cliente: '(82) 99999-0000',
  endereco_cliente: 'Rua das Flores, 100, Ponta Verde, Maceió/AL, CEP 57035-000',
  instagram_cliente: '@mariasouza',
  tipo_trabalho: 'Ensaio fotográfico',
  data_evento: '24/01/2027',
  horario_evento: '09:00 às 13:00',
  local_evento: 'Praia de Pajuçara, Maceió/AL',
  valor_total: 'R$ 1.500,00',
  valor_sinal: 'R$ 500,00',
  saldo_restante: 'R$ 1.000,00',
  quantidade_parcelas: 2,
  valor_parcela: 'R$ 500,00',
  vencimento_sinal: '05/12/2026',
  forma_pagamento: 'PIX',
  nome_produtora: 'Sua Produtora',
  documento_produtora: '00.000.000/0001-00',
  endereco_produtora: 'Av. Exemplo, 10, Maceió/AL',
  telefone_produtora: '(82) 98888-0000',
  email_produtora: 'contato@suaprodutora.com',
  cidade_foro: 'Maceió',
  data_atual: '02/12/2026',
};

const RASCUNHO_VAZIO: ContratoTemplate = { id: '', nome: '', texto: '' };
const classesInput = 'min-h-11 w-full rounded-xl border border-white/[0.12] bg-obsidian px-3 text-base text-white outline-none transition placeholder:text-zinc-500 focus:border-emerald-500 sm:text-sm';

function variaveisUsadas(texto: string) {
  return Array.from(new Set(Array.from(texto.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)).map((item) => item[1])));
}

export default function ModelosContratoEditor({
  templates,
  onAtualizar,
  onNotificar,
  onFechar,
}: {
  templates: ContratoTemplate[];
  onAtualizar: (templates: ContratoTemplate[]) => void;
  onNotificar: (mensagem: string, erro?: boolean) => void;
  onFechar: () => void;
}) {
  const [rascunho, setRascunho] = useState<ContratoTemplate | null>(null);
  const [busca, setBusca] = useState('');
  const [painel, setPainel] = useState<'editar' | 'preview'>('editar');
  const [salvando, setSalvando] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const campoRef = useRef<HTMLTextAreaElement | null>(null);

  const fechar = useCallback(() => {
    if (rascunho) setRascunho(null);
    else onFechar();
  }, [rascunho, onFechar]);
  useModalBehavior(true, fechar);

  const titulos = useMemo(() => new Map<string, string>(VARIAVEIS_CONTRATO.map((item) => [item.chave, item.titulo])), []);
  const termo = busca.trim().toLowerCase();
  const gruposVisiveis = useMemo(() => GRUPOS.map((grupo) => ({
    ...grupo,
    chaves: grupo.chaves.filter((chave) => titulos.has(chave) && (!termo || (NOMES_CURTOS[chave] || titulos.get(chave) || '').toLowerCase().includes(termo))),
  })).filter((grupo) => grupo.chaves.length), [termo, titulos]);

  const preview = useMemo(() => (rascunho ? renderizarTextoContrato(rascunho.texto, DADOS_EXEMPLO) : ''), [rascunho]);
  const ehPadrao = Boolean(rascunho?.id.startsWith('padrao-'));

  function inserirVariavel(chave: string) {
    if (!rascunho || ehPadrao) return;
    const campo = campoRef.current;
    const marcador = `{{${chave}}}`;
    if (!campo) {
      setRascunho({ ...rascunho, texto: `${rascunho.texto}${marcador}` });
      return;
    }
    const inicio = campo.selectionStart ?? rascunho.texto.length;
    const fim = campo.selectionEnd ?? inicio;
    const texto = `${rascunho.texto.slice(0, inicio)}${marcador}${rascunho.texto.slice(fim)}`;
    setRascunho({ ...rascunho, texto });
    window.requestAnimationFrame(() => {
      campo.focus();
      const posicao = inicio + marcador.length;
      campo.setSelectionRange(posicao, posicao);
    });
  }

  async function salvar() {
    if (!rascunho) return;
    setSalvando(true);
    try {
      const salvo = await salvarTemplateContrato({ id: rascunho.id || undefined, nome: rascunho.nome, texto: rascunho.texto });
      onAtualizar([...templates.filter((item) => item.id !== salvo.id), salvo]);
      setRascunho(salvo);
      onNotificar('Modelo salvo!');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível salvar o modelo.', true);
    } finally {
      setSalvando(false);
    }
  }

  async function duplicar(modelo: ContratoTemplate) {
    setSalvando(true);
    try {
      const copia = await salvarTemplateContrato({ nome: `${modelo.nome} (cópia)`, texto: modelo.texto });
      onAtualizar([...templates, copia]);
      setRascunho(copia);
      setPainel('editar');
      onNotificar('Cópia criada. Agora você pode editar à vontade.');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível duplicar o modelo.', true);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!rascunho || !rascunho.id || ehPadrao) return;
    setSalvando(true);
    try {
      await excluirTemplateContrato(rascunho.id);
      onAtualizar(templates.filter((item) => item.id !== rascunho.id));
      setRascunho(null);
      setConfirmandoExclusao(false);
      onNotificar('Modelo excluído.');
    } catch (erro) {
      onNotificar(erro instanceof Error ? erro.message : 'Não foi possível excluir o modelo.', true);
    } finally {
      setSalvando(false);
    }
  }

  const faltando = !rascunho ? '' : !rascunho.nome.trim() ? 'Dê um nome ao modelo para salvar.' : !rascunho.texto.trim() ? 'Escreva o texto do contrato para salvar.' : '';

  return (
    <JanelaNoTopo>
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4" onMouseDown={(evento) => { if (evento.target === evento.currentTarget && !rascunho) onFechar(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="modelos-titulo" className="flex h-[100dvh] w-full flex-col overflow-hidden bg-card shadow-2xl sm:h-[92dvh] sm:max-w-6xl sm:rounded-3xl sm:border sm:border-white/[0.12]">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-6 sm:py-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Contratos digitais</p>
              <h2 id="modelos-titulo" className="mt-0.5 truncate text-lg font-bold text-white">{rascunho ? (rascunho.id ? 'Editar modelo' : 'Novo modelo') : 'Modelos de contrato'}</h2>
            </div>
            <button type="button" onClick={fechar} aria-label={rascunho ? 'Voltar para a lista' : 'Fechar'} className="rounded-xl p-2 text-zinc-400 hover:bg-elevated hover:text-white"><X className="h-5 w-5" /></button>
          </header>

          {!rascunho ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-sm text-zinc-300">Escreva o contrato uma vez só. Os dados do cliente, do trabalho e do pagamento entram sozinhos quando você gerar cada contrato.</p>
                <button type="button" onClick={() => { setRascunho({ ...RASCUNHO_VAZIO }); setPainel('editar'); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 hover:bg-emerald-400"><FilePlus2 className="h-4 w-4" /> Novo modelo</button>
              </div>
              <ul className="mt-5 grid gap-3 md:grid-cols-2">
                {templates.map((modelo) => {
                  const padrao = modelo.id.startsWith('padrao-');
                  const usadas = variaveisUsadas(modelo.texto);
                  return (
                    <li key={modelo.id} className="flex flex-col rounded-2xl border border-white/[0.08] bg-obsidian/50 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2 text-zinc-300"><FileText className="h-4 w-4" /></span>
                          <div className="min-w-0">
                            <p className="font-semibold text-white">{modelo.nome}</p>
                            <p className="mt-0.5 text-[11px] text-zinc-400">{padrao ? 'Modelo do sistema' : 'Seu modelo'} · {usadas.length} campos automáticos</p>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${padrao ? 'bg-white/[0.06] text-zinc-300' : 'bg-emerald-500/15 text-emerald-300'}`}>{padrao ? 'PADRÃO' : 'SEU'}</span>
                      </div>
                      <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-zinc-400">{modelo.texto.replace(/\{\{[^}]+\}\}/g, '…').slice(0, 220)}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" onClick={() => { setRascunho(modelo); setPainel('preview'); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 hover:bg-elevated"><Eye className="h-3.5 w-3.5" /> Ver</button>
                        {padrao ? (
                          <button type="button" disabled={salvando} onClick={() => void duplicar(modelo)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"><Copy className="h-3.5 w-3.5" /> Usar como base</button>
                        ) : (
                          <>
                            <button type="button" onClick={() => { setRascunho(modelo); setPainel('editar'); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 hover:bg-emerald-400"><Pencil className="h-3.5 w-3.5" /> Editar</button>
                            <button type="button" disabled={salvando} onClick={() => void duplicar(modelo)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200 hover:bg-elevated disabled:opacity-60"><Copy className="h-3.5 w-3.5" /> Duplicar</button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 gap-1 border-b border-white/[0.08] px-4 py-2 lg:hidden" role="tablist">
                {(['editar', 'preview'] as const).map((aba) => (
                  <button key={aba} type="button" role="tab" aria-selected={painel === aba} onClick={() => setPainel(aba)} className={`min-h-10 flex-1 rounded-lg text-sm font-semibold ${painel === aba ? 'bg-emerald-400 text-zinc-950' : 'text-zinc-400'}`}>{aba === 'editar' ? 'Escrever' : 'Ver como fica'}</button>
                ))}
              </div>
              <div className="grid min-h-0 flex-1 lg:grid-cols-2">
                <div className={`${painel === 'editar' ? 'flex' : 'hidden'} min-h-0 flex-col gap-4 overflow-y-auto p-4 sm:p-6 lg:flex`}>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-zinc-300">Nome do modelo <span className="text-rose-400">*</span></span>
                    <input value={rascunho.nome} disabled={ehPadrao} onChange={(evento) => setRascunho({ ...rascunho, nome: evento.target.value })} placeholder="Ex.: Contrato de casamento" className={classesInput} />
                  </label>
                  {ehPadrao && <p className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-3 text-xs text-amber-100">Este é um modelo do sistema e não pode ser alterado. Use &quot;Usar como base&quot; na lista para criar a sua cópia.</p>}
                  <div className="rounded-2xl border border-white/[0.08] bg-obsidian/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-zinc-200">Campos automáticos <span className="font-normal text-zinc-500">· toque para inserir no texto</span></p>
                    </div>
                    <label className="mt-2 flex min-h-10 items-center gap-2 rounded-lg border border-white/[0.1] bg-obsidian px-3 text-zinc-400"><Search className="h-4 w-4" /><input value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Buscar campo" className="w-full bg-transparent text-base text-white outline-none placeholder:text-zinc-500 sm:text-sm" aria-label="Buscar campo automático" /></label>
                    <div className="mt-3 max-h-56 space-y-3 overflow-y-auto pr-1">
                      {gruposVisiveis.map((grupo) => (
                        <div key={grupo.titulo}>
                          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300/80">{grupo.titulo}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {grupo.chaves.map((chave) => (
                              <button key={chave} type="button" disabled={ehPadrao} onClick={() => inserirVariavel(chave)} className="min-h-9 rounded-full border border-white/[0.12] px-3 text-xs text-zinc-200 transition hover:border-emerald-400/50 hover:bg-emerald-500/10 disabled:opacity-50">{NOMES_CURTOS[chave] || titulos.get(chave)}</button>
                            ))}
                          </div>
                        </div>
                      ))}
                      {!gruposVisiveis.length && <p className="py-2 text-center text-xs text-zinc-500">Nenhum campo encontrado.</p>}
                    </div>
                  </div>
                  <label className="flex min-h-0 flex-1 flex-col">
                    <span className="mb-1.5 block text-xs font-semibold text-zinc-300">Texto do contrato <span className="text-rose-400">*</span></span>
                    <textarea ref={campoRef} value={rascunho.texto} disabled={ehPadrao} onChange={(evento) => setRascunho({ ...rascunho, texto: evento.target.value })} placeholder="Escreva as cláusulas. Não precisa colocar campo de assinatura: o cliente assina digitalmente." className={`${classesInput} min-h-[40dvh] flex-1 resize-y py-3 font-serif leading-6`} />
                  </label>
                  <p className="text-[11px] text-zinc-500"><span className="text-rose-400">*</span> obrigatório</p>
                </div>
                <div className={`${painel === 'preview' ? 'flex' : 'hidden'} min-h-0 flex-col border-white/[0.08] p-4 sm:p-6 lg:flex lg:border-l`}>
                  <div className="mb-3">
                    <p className="text-sm font-bold text-white">Como vai ficar</p>
                    <p className="text-xs text-zinc-400">Com dados de exemplo. No contrato real entram os dados do seu cliente.</p>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto rounded-xl bg-white/10 p-3 sm:p-5">
                    <article className="mx-auto min-h-full max-w-2xl bg-white p-5 text-slate-800 shadow-lg sm:p-8">
                      {preview.trim()
                        ? <pre className="whitespace-pre-wrap font-serif text-[13px] leading-6">{preview}</pre>
                        : <p className="py-10 text-center text-sm text-slate-400">Escreva o texto para ver o contrato aqui.</p>}
                    </article>
                  </div>
                </div>
              </div>
              <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/[0.08] bg-card px-4 py-3 sm:px-6">
                <button type="button" onClick={() => { setRascunho(null); setConfirmandoExclusao(false); }} className="min-h-11 rounded-xl border border-white/[0.12] px-4 text-sm font-semibold text-zinc-300 hover:bg-elevated">Voltar</button>
                {rascunho.id && !ehPadrao && (confirmandoExclusao
                  ? <button type="button" disabled={salvando} onClick={() => void excluir()} className="min-h-11 rounded-xl bg-rose-500 px-4 text-sm font-bold text-white hover:bg-rose-400 disabled:opacity-60">Confirmar exclusão</button>
                  : <button type="button" onClick={() => setConfirmandoExclusao(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-500/30 px-4 text-sm font-semibold text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /> Excluir</button>)}
                <div className="ml-auto flex items-center gap-3">
                  {faltando && !ehPadrao && <span className="hidden text-xs text-amber-200 sm:inline">{faltando}</span>}
                  {!ehPadrao && <button type="button" disabled={salvando || Boolean(faltando)} onClick={() => void salvar()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-4 w-4" /> {salvando ? 'Salvando...' : 'Salvar modelo'}</button>}
                </div>
              </footer>
            </>
          )}
        </section>
      </div>
    </JanelaNoTopo>
  );
}
