'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  EVENTO_CONTEUDO_ATUALIZADO, carregarCaptacoesAgenda,
  type CaptacaoConteudo, type DadosCaptacoesAgenda,
} from '@/lib/conteudo';

/**
 * Captações do módulo Conteúdo para mostrar na Agenda. Carrega só no navegador,
 * recarrega quando o Conteúdo avisa que mudou e nunca quebra a tela (sem tabela = lista vazia).
 */
export function useCaptacoesAgenda() {
  const [dados, setDados] = useState<DadosCaptacoesAgenda>({ captacoes: [], perfis: [] });
  const [carregadas, setCarregadas] = useState(false);

  useEffect(() => {
    let ativo = true;
    const carregar = () => {
      void carregarCaptacoesAgenda().then((novos) => {
        if (!ativo) return;
        setDados(novos);
        setCarregadas(true);
      });
    };
    carregar();
    window.addEventListener(EVENTO_CONTEUDO_ATUALIZADO, carregar);
    return () => {
      ativo = false;
      window.removeEventListener(EVENTO_CONTEUDO_ATUALIZADO, carregar);
    };
  }, []);

  const trocarCaptacaoLocal = useCallback((captacao: CaptacaoConteudo) => {
    setDados((atual) => ({
      ...atual,
      captacoes: atual.captacoes.map((item) => (item.id === captacao.id ? captacao : item)),
    }));
  }, []);

  return { ...dados, carregadas, trocarCaptacaoLocal };
}
