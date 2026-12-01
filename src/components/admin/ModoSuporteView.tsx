'use client';

import { useCallback, useEffect, useState } from 'react';
import { Eye, Loader2, LogOut } from 'lucide-react';
import { formatarDataHoraLocal, formatarDataLocal, formatarMoeda } from '@/lib/crm-format';

// Modo suporte: a conta do cliente só para leitura, com relógio de 30 minutos.

type Linha = Record<string, unknown>;

interface Dados {
  sessao: { id: string; expiraEm: string; motivo: string };
  configuracoes: Linha;
  whatsapp: Linha | null;
  clientes: Linha[];
  orcamentos: Linha[];
  contratos: Linha[];
  agenda: Linha[];
  financeiro: Linha[];
  mensagens: Linha[];
}

type Coluna = { chave: string; rotulo: string; tipo?: 'data' | 'dataHora' | 'moeda' };
type Aba = 'resumo' | 'clientes' | 'orcamentos' | 'contratos' | 'agenda' | 'financeiro' | 'mensagens';

const COLUNAS: Record<Exclude<Aba, 'resumo'>, Coluna[]> = {
  clientes: [
    { chave: 'nome', rotulo: 'Nome' }, { chave: 'whatsapp', rotulo: 'WhatsApp' }, { chave: 'email', rotulo: 'E-mail' },
    { chave: 'cidade', rotulo: 'Cidade' }, { chave: 'documento', rotulo: 'Documento' }, { chave: 'created_at', rotulo: 'Criado em', tipo: 'data' },
  ],
  orcamentos: [
    { chave: 'cliente_nome', rotulo: 'Cliente' }, { chave: 'tipo_trabalho', rotulo: 'Trabalho' }, { chave: 'status', rotulo: 'Etapa' },
    { chave: 'valor_estimado', rotulo: 'Valor', tipo: 'moeda' }, { chave: 'data_evento', rotulo: 'Evento', tipo: 'data' },
    { chave: 'proximo_followup_em', rotulo: 'Próximo follow-up', tipo: 'dataHora' },
  ],
  contratos: [
    { chave: 'numero_contrato', rotulo: 'Nº' }, { chave: 'titulo_projeto', rotulo: 'Projeto' }, { chave: 'status', rotulo: 'Situação' },
    { chave: 'valor_total', rotulo: 'Valor', tipo: 'moeda' }, { chave: 'data_evento', rotulo: 'Evento', tipo: 'data' },
    { chave: 'assinado_em', rotulo: 'Assinado em', tipo: 'dataHora' },
  ],
  agenda: [
    { chave: 'titulo', rotulo: 'Título' }, { chave: 'tipo_trabalho', rotulo: 'Trabalho' }, { chave: 'data_inicio', rotulo: 'Início', tipo: 'dataHora' },
    { chave: 'data_fim', rotulo: 'Fim', tipo: 'dataHora' }, { chave: 'status', rotulo: 'Situação' }, { chave: 'localizacao', rotulo: 'Local' },
  ],
  financeiro: [
    { chave: 'tipo', rotulo: 'Tipo' }, { chave: 'descricao', rotulo: 'Descrição' }, { chave: 'categoria', rotulo: 'Categoria' },
    { chave: 'valor', rotulo: 'Valor', tipo: 'moeda' }, { chave: 'data_vencimento', rotulo: 'Vencimento', tipo: 'data' },
    { chave: 'data_pagamento', rotulo: 'Pago em', tipo: 'data' }, { chave: 'status', rotulo: 'Situação' },
  ],
  mensagens: [
    { chave: 'created_at', rotulo: 'Quando', tipo: 'dataHora' }, { chave: 'direcao', rotulo: 'Direção' }, { chave: 'cliente_nome', rotulo: 'Contato' },
    { chave: 'mensagem', rotulo: 'Mensagem' }, { chave: 'status_envio', rotulo: 'Envio' }, { chave: 'erro_envio', rotulo: 'Erro' },
  ],
};

const ROTULOS_ABAS: Record<Aba, string> = {
  resumo: 'Resumo', clientes: 'Clientes', orcamentos: 'Orçamentos', contratos: 'Contratos',
  agenda: 'Agenda', financeiro: 'Financeiro', mensagens: 'WhatsApp',
};

function formatar(valor: unknown, tipo?: Coluna['tipo']) {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (tipo === 'moeda') return formatarMoeda(valor as number);
  if (tipo === 'data') return formatarDataLocal(valor as string) || String(valor);
  if (tipo === 'dataHora') return formatarDataHoraLocal(valor as string) || String(valor);
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor);
}

function Tabela({ linhas, colunas }: { linhas: Linha[]; colunas: Coluna[] }) {
  if (!linhas.length) return <p className="p-4 text-sm text-zinc-400">Nada aqui.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead className="text-zinc-400">
          <tr>{colunas.map((coluna) => <th key={coluna.chave} className="border-b border-white/[0.08] px-3 py-2 font-semibold">{coluna.rotulo}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((linha, indice) => (
            <tr key={String(linha.id ?? indice)} className="border-b border-white/[0.04] align-top text-zinc-200">
              {colunas.map((coluna) => <td key={coluna.chave} className="max-w-[320px] px-3 py-2 break-words">{formatar(linha[coluna.chave], coluna.tipo)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ROTULOS_CONFIG: Record<string, string> = {
  nome_estudio: 'Nome do estúdio', nome_produtora: 'Nome da produtora', nome_responsavel: 'Responsável',
  plano: 'Plano', status_conta: 'Situação da conta', whatsapp_conectado: 'WhatsApp conectado',
  whatsapp_criar_cards_auto: 'Criar cards automaticamente', meta_mensal: 'Meta mensal', cidade_foro: 'Cidade',
  onboarding_concluido_em: 'Primeiro acesso feito em', updated_at: 'Última alteração',
};

export default function ModoSuporteView({ sessaoId, nome, onSair, onPrecisaCodigo }: {
  sessaoId: string;
  nome: string;
  onSair: () => void;
  onPrecisaCodigo: (mensagem?: string) => void;
}) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<Aba>('resumo');
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const resposta = await fetch(`/api/admin/suporte?sessao=${encodeURIComponent(sessaoId)}`, { cache: 'no-store' });
        const corpo = (await resposta.json()) as Dados & { ok?: boolean; codigo?: string; error?: string };
        if (!ativo) return;
        if (corpo.codigo === 'precisa_autenticador') return onPrecisaCodigo(corpo.error);
        if (!resposta.ok || !corpo.ok) return setErro(corpo.error || 'Não foi possível abrir a conta.');
        setDados(corpo);
      } catch {
        if (ativo) setErro('Não foi possível abrir a conta.');
      }
    })();
    return () => { ativo = false; };
  }, [sessaoId, onPrecisaCodigo]);

  const encerrar = useCallback(async () => {
    try {
      await fetch('/api/admin/suporte', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'encerrar', sessao_id: sessaoId }),
      });
    } finally {
      onSair();
    }
  }, [sessaoId, onSair]);

  useEffect(() => {
    const relogio = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(relogio);
  }, []);

  const restanteMs = dados ? Date.parse(dados.sessao.expiraEm) - agora : null;
  useEffect(() => {
    if (restanteMs !== null && restanteMs <= 0) onSair();
  }, [restanteMs, onSair]);

  const minutos = restanteMs !== null ? Math.max(0, Math.floor(restanteMs / 60000)) : 30;
  const segundos = restanteMs !== null ? Math.max(0, Math.floor((restanteMs % 60000) / 1000)) : 0;

  return (
    <div className="space-y-4">
      <div className="sticky top-2 z-20 flex flex-col gap-3 rounded-2xl border border-sky-400/30 bg-[#0b1620]/95 p-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Eye className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" />
          <div>
            <p className="text-sm font-bold text-sky-100">Modo suporte: {nome}</p>
            <p className="text-xs text-sky-200/80">Só leitura. Termina em {String(minutos).padStart(2, '0')}:{String(segundos).padStart(2, '0')}.{dados ? ` Motivo: ${dados.sessao.motivo}` : ''}</p>
          </div>
        </div>
        <button type="button" onClick={() => void encerrar()} className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl bg-sky-500 px-4 text-sm font-bold text-zinc-950 hover:bg-sky-400 sm:self-center">
          <LogOut className="h-4 w-4" /> Encerrar
        </button>
      </div>

      {erro && (
        <div className="rounded-xl bg-rose-500/10 p-4 text-sm text-rose-300">
          <p role="alert">{erro}</p>
          <button type="button" onClick={onSair} className="mt-3 min-h-11 rounded-xl border border-white/[0.12] px-3 text-xs font-semibold text-zinc-200">Voltar</button>
        </div>
      )}
      {!dados && !erro && <p className="flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Abrindo a conta...</p>}

      {dados && (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Partes da conta">
            {(Object.keys(ROTULOS_ABAS) as Aba[]).map((id) => {
              const total = id === 'resumo' ? null : (dados[id] as Linha[]).length;
              return (
                <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
                  className={`min-h-11 rounded-xl px-3 text-xs font-semibold ${aba === id ? 'border border-sky-400/30 bg-sky-400/10 text-sky-100' : 'border border-white/[0.08] text-zinc-400 hover:text-zinc-100'}`}>
                  {ROTULOS_ABAS[id]}{total !== null ? ` (${total})` : ''}
                </button>
              );
            })}
          </div>

          <section className="overflow-hidden rounded-2xl border border-white/[0.08] obs-card">
            {aba === 'resumo' ? (
              <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2">
                {Object.entries(ROTULOS_CONFIG).map(([chave, rotulo]) => (
                  chave in dados.configuracoes ? (
                    <div key={chave}>
                      <dt className="text-[11px] text-zinc-500">{rotulo}</dt>
                      <dd className="text-zinc-100">{formatar(dados.configuracoes[chave], /_em$|updated_at/.test(chave) ? 'dataHora' : chave === 'meta_mensal' ? 'moeda' : undefined)}</dd>
                    </div>
                  ) : null
                ))}
                <div>
                  <dt className="text-[11px] text-zinc-500">Número do WhatsApp</dt>
                  <dd className="text-zinc-100">{dados.whatsapp ? `${formatar(dados.whatsapp.numero_exibicao)} · ${formatar(dados.whatsapp.status)}` : 'Nenhum número próprio'}</dd>
                  {dados.whatsapp?.ultimo_erro ? <dd className="mt-1 text-xs text-rose-300">Último erro: {formatar(dados.whatsapp.ultimo_erro)}</dd> : null}
                </div>
              </dl>
            ) : (
              <Tabela linhas={dados[aba] as Linha[]} colunas={COLUNAS[aba]} />
            )}
          </section>
          <p className="text-[11px] text-zinc-500">Documentos (CPF/CNPJ) aparecem mascarados. Tokens e senhas nunca aparecem.</p>
        </>
      )}
    </div>
  );
}
