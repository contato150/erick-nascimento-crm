'use client';

import { createContext, useContext } from 'react';

// Nome do estúdio e de quem usa a conta, para cada cliente do CRM ver o próprio nome.
export interface DadosConta {
  nomeEstudio: string;
  nomeResponsavel: string;
}

export const ContaContext = createContext<DadosConta>({ nomeEstudio: 'Meu estúdio', nomeResponsavel: '' });

export function useConta() {
  return useContext(ContaContext);
}

export function dadosDaConta(config: { nome_produtora?: string | null; nome_estudio?: string | null; nome_responsavel?: string | null }): DadosConta {
  const nomeEstudio = (config.nome_produtora || config.nome_estudio || '').trim() || 'Meu estúdio';
  const nomeResponsavel = (config.nome_responsavel || '').trim()
    || (nomeEstudio === 'Meu estúdio' ? '' : nomeEstudio.split(/\s+/)[0]);
  return { nomeEstudio, nomeResponsavel };
}
