'use client';

import { createContext, useContext } from 'react';
import type { ClienteAcervo } from '@/components/ClientesView';
import type { ContratoCRM } from '@/components/crm-types';
import type { EquipeMembroCRM } from '@/lib/crm-service';
import type {
  ArquivoConteudo, CaptacaoConteudo, EtapaConteudo, ItemConteudo, ItemInput, PerfilConteudo,
} from '@/lib/conteudo';

export type SubAbaConteudo = 'visao' | 'cronograma' | 'pautas' | 'producao' | 'aprovacao' | 'feed' | 'captacao' | 'aniversariantes' | 'perfis';

/** Valores que já vêm preenchidos ao abrir o formulário de um conteúdo novo. */
export type RascunhoItem = Partial<ItemInput>;

export interface ContextoConteudo {
  /** AAAA-MM-DD; vazio até a tela montar no navegador. */
  hoje: string;
  perfis: PerfilConteudo[];
  perfisAtivos: PerfilConteudo[];
  /** 'todos' ou o id do perfil escolhido no topo. */
  perfilSelecionado: string;
  perfilAtual: PerfilConteudo | null;
  escolherPerfil: (id: string) => void;
  /** Conteúdos do perfil escolhido (ou de todos). */
  itens: ItemConteudo[];
  todosItens: ItemConteudo[];
  arquivos: ArquivoConteudo[];
  captacoes: CaptacaoConteudo[];
  equipe: EquipeMembroCRM[];
  clientes: ClienteAcervo[];
  contratos: ContratoCRM[];
  nomeUsuario: string;
  perfilDoItem: (item: Pick<ItemConteudo, 'perfil_id'>) => PerfilConteudo | undefined;
  nomeResponsavel: (id?: string | null) => string;
  arquivosDoItem: (itemId: string) => ArquivoConteudo[];
  abrirEditor: (item: ItemConteudo | null, rascunho?: RascunhoItem) => void;
  abrirPerfil: (perfil: PerfilConteudo | null) => void;
  irPara: (aba: SubAbaConteudo) => void;
  criarRapido: (dados: ItemInput) => Promise<ItemConteudo | null>;
  salvarItem: (item: ItemConteudo, dados: Partial<ItemConteudo>, aviso?: string) => Promise<ItemConteudo | null>;
  moverEtapa: (item: ItemConteudo, para: EtapaConteudo) => Promise<void>;
  mudarData: (item: ItemConteudo, data: string) => Promise<void>;
  trocarItemLocal: (item: ItemConteudo) => void;
  trocarArquivosLocal: (itemId: string, lista: ArquivoConteudo[]) => void;
  trocarCaptacoesLocal: (atualizar: (atuais: CaptacaoConteudo[]) => CaptacaoConteudo[]) => void;
  recarregar: () => void;
  notificar: (mensagem: string, erro?: boolean) => void;
  urls: Record<string, string>;
  pedirUrls: (caminhos: string[]) => void;
}

export const ConteudoCtx = createContext<ContextoConteudo | null>(null);

export function useConteudo() {
  const ctx = useContext(ConteudoCtx);
  if (!ctx) throw new Error('useConteudo fora do módulo Conteúdo');
  return ctx;
}
