'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, ExternalLink, MessageSquareWarning } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface DadosAprovacao {
  ok: boolean;
  erro?: string;
  aprovacao?: {
    token: string;
    resposta: string | null;
    comentario: string | null;
    respondido_em: string | null;
  };
  entrega?: {
    id: string;
    cliente_nome: string;
    titulo: string;
    tipo: string;
    rede_social: string;
    formato: string;
    legenda: string;
    data_publicacao: string | null;
    link_material: string;
    status: string;
  };
}

function ConteudoAprovacaoPublica() {
  const params = useParams<{ token: string }>();
  const token = params?.token || '';
  const [supabase] = useState(() => createClient());
  const [dados, setDados] = useState<DadosAprovacao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensagemFinal, setMensagemFinal] = useState('');

  useEffect(() => {
    async function buscar() {
      if (!token) return;
      setCarregando(true);
      try {
        const { data, error } = await supabase.rpc('obter_aprovacao_publica', { p_token: token });
        if (error) {
          setDados({ ok: false, erro: error.message });
        } else {
          setDados((data as DadosAprovacao) || { ok: false, erro: 'Link não encontrado.' });
          if ((data as DadosAprovacao)?.aprovacao?.comentario) {
            setComentario((data as DadosAprovacao).aprovacao?.comentario || '');
          }
        }
      } finally {
        setCarregando(false);
      }
    }
    buscar();
  }, [token, supabase]);

  async function enviarResposta(resposta: 'aprovado' | 'ajuste_solicitado') {
    if (!token) return;
    setEnviando(true);
    setMensagemFinal('');
    try {
      const { data, error } = await supabase.rpc('responder_aprovacao_publica', {
        p_token: token,
        p_resposta: resposta,
        p_comentario: comentario.trim(),
      });
      if (error || !(data as { ok?: boolean })?.ok) {
        setMensagemFinal('Não foi possível registrar a sua resposta. Tente novamente.');
      } else {
        setMensagemFinal(
          resposta === 'aprovado'
            ? 'Material aprovado com sucesso. Obrigado!'
            : 'Pedido de ajuste enviado para a equipe.'
        );
        const { data: atualizado } = await supabase.rpc('obter_aprovacao_publica', { p_token: token });
        if (atualizado) setDados(atualizado as DadosAprovacao);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#18181B] py-10 px-4 flex justify-center">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-sm border border-zinc-200/80 p-6 sm:p-8 space-y-6 h-fit">
        <div className="border-b border-zinc-100 pb-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Aprovação de Conteúdo
          </span>
          <h1 className="text-2xl font-bold mt-1">
            {carregando ? 'Carregando material...' : dados?.entrega?.titulo || 'Link de Aprovação'}
          </h1>
          {dados?.entrega?.cliente_nome && (
            <p className="text-sm text-zinc-500 mt-0.5">Cliente: {dados.entrega.cliente_nome}</p>
          )}
        </div>

        {!carregando && !dados?.ok && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {dados?.erro || 'Link inválido ou indisponível.'}
          </div>
        )}

        {!carregando && dados?.ok && dados.entrega && (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-700 font-medium">
                {dados.entrega.tipo}
              </span>
              {dados.entrega.rede_social && (
                <span className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-700 font-medium">
                  {dados.entrega.rede_social}
                </span>
              )}
              {dados.entrega.data_publicacao && (
                <span className="px-3 py-1 rounded-full bg-zinc-100 text-zinc-700 font-medium">
                  Data prevista: {dados.entrega.data_publicacao}
                </span>
              )}
            </div>

            {dados.entrega.link_material && (
              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/70 flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-600 truncate">{dados.entrega.link_material}</span>
                <a
                  href={/^https?:\/\//i.test(dados.entrega.link_material) ? dados.entrega.link_material : '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-xl bg-[#18181B] text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1.5"
                >
                  Abrir material
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            {dados.entrega.legenda && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-600 block">Legenda / Roteiro</label>
                <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/70 text-sm text-zinc-800 whitespace-pre-wrap">
                  {dados.entrega.legenda}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-600 block">
                Comentário ou observação de ajuste
              </label>
              <textarea
                rows={3}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                placeholder="Escreva aqui caso queira pedir algum ajuste no texto, corte ou imagem..."
                className="w-full p-3 rounded-2xl border border-zinc-300 text-sm text-zinc-900 focus:outline-none focus:border-emerald-700"
              />
            </div>

            {mensagemFinal && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800">
                {mensagemFinal}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                disabled={enviando}
                onClick={() => enviarResposta('aprovado')}
                className="flex-1 py-3 px-4 rounded-2xl bg-[#15803D] hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                Aprovar material
              </button>

              <button
                type="button"
                disabled={enviando}
                onClick={() => enviarResposta('ajuste_solicitado')}
                className="flex-1 py-3 px-4 rounded-2xl bg-zinc-100 hover:bg-zinc-200 disabled:opacity-50 text-zinc-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
              >
                <MessageSquareWarning className="w-4 h-4" />
                Solicitar ajuste
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PaginaAprovacaoPublica() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center text-sm text-zinc-500">
          A carregar aprovação...
        </div>
      }
    >
      <ConteudoAprovacaoPublica />
    </Suspense>
  );
}
