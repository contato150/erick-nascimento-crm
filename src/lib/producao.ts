// Regras da aba Produção: etapas, prazo com cor, checklists padrão e iniciais da equipe.
import type { EtapaTrabalhoEdicao, TrabalhoEdicaoCRM } from '@/lib/crm-service';

export interface EtapaProducao {
  chave: EtapaTrabalhoEdicao;
  rotulo: string;
  cor: string;
}

// A chave 'revisao' continua a mesma no banco; só o rótulo vira "Finalização".
export const ETAPAS_PRODUCAO: EtapaProducao[] = [
  { chave: 'backup', rotulo: 'Backup', cor: '#5E7D6A' },
  { chave: 'selecao', rotulo: 'Seleção', cor: '#3F7A52' },
  { chave: 'edicao', rotulo: 'Edição', cor: '#B08A2E' },
  { chave: 'revisao', rotulo: 'Finalização', cor: '#8A6A4A' },
  { chave: 'entregue', rotulo: 'Entrega', cor: '#9C6B5E' },
];

export function rotuloEtapa(chave: string) {
  return ETAPAS_PRODUCAO.find((etapa) => etapa.chave === chave)?.rotulo || chave;
}

export type NivelPrazo = 'sem' | 'no_prazo' | 'proximo' | 'urgente' | 'atrasado';

export interface SituacaoPrazo {
  nivel: NivelPrazo;
  rotulo: string;
  classe: string;
}

function diasAte(prazo: string, hoje: string) {
  const alvo = new Date(`${prazo.slice(0, 10)}T12:00:00`).getTime();
  const base = new Date(`${hoje.slice(0, 10)}T12:00:00`).getTime();
  return Math.round((alvo - base) / 86400000);
}

export function situacaoPrazo(prazo: string | null | undefined, hoje: string, entregue = false): SituacaoPrazo {
  if (entregue) return { nivel: 'no_prazo', rotulo: 'Entregue', classe: 'bg-superficie-suave text-sucesso' };
  if (!prazo) return { nivel: 'sem', rotulo: 'Sem prazo', classe: 'bg-superficie-suave text-texto-suave' };
  const dias = diasAte(prazo, hoje);
  if (dias < 0) return { nivel: 'atrasado', rotulo: dias === -1 ? 'Atrasado 1 dia' : `Atrasado ${-dias} dias`, classe: 'bg-superficie text-alerta border-alerta/40 border' };
  if (dias <= 1) return { nivel: 'urgente', rotulo: dias === 0 ? 'Entrega hoje' : 'Entrega amanhã', classe: 'bg-aviso/15 text-aviso' };
  if (dias <= 3) return { nivel: 'proximo', rotulo: `Em ${dias} dias`, classe: 'bg-aviso/15 text-aviso' };
  return { nivel: 'no_prazo', rotulo: `Em ${dias} dias`, classe: 'bg-superficie-suave text-sucesso' };
}

export function somarDias(data: string | null | undefined, dias: number) {
  if (!data) return null;
  const base = new Date(`${data.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + dias);
  const mes = String(base.getMonth() + 1).padStart(2, '0');
  const dia = String(base.getDate()).padStart(2, '0');
  return `${base.getFullYear()}-${mes}-${dia}`;
}

/** Prazo padrão de entrega, em dias depois do trabalho, por tipo. */
export function prazoPadraoDias(tipo: string) {
  const texto = tipo.toLowerCase();
  if (texto.includes('casamento')) return 45;
  if (texto.includes('vídeo') || texto.includes('video') || texto.includes('institucional')) return 20;
  if (texto.includes('15') || texto.includes('formatura') || texto.includes('aniversário') || texto.includes('aniversario')) return 30;
  return 15;
}

export interface ItemChecklist {
  id: string;
  texto: string;
  feito: boolean;
  etapa: EtapaTrabalhoEdicao;
}

const CHECKLIST_BASE: Record<EtapaTrabalhoEdicao, string[]> = {
  backup: ['Copiar os arquivos para o HD principal', 'Copiar para a nuvem ou segundo HD', 'Conferir se todos os cartões foram copiados'],
  selecao: ['Separar as melhores fotos', 'Enviar a seleção para o cliente aprovar'],
  edicao: ['Corrigir cor e luz', 'Tratar pele e detalhes', 'Exportar em alta resolução'],
  revisao: ['Revisar tudo antes de entregar', 'Montar a galeria ou pasta final'],
  entregue: ['Enviar o link da galeria ao cliente', 'Confirmar que o cliente recebeu'],
};

const CHECKLIST_EXTRA: Array<{ casa: string[]; etapa: EtapaTrabalhoEdicao; itens: string[] }> = [
  { casa: ['casamento'], etapa: 'selecao', itens: ['Separar as fotos da cerimônia e da festa'] },
  { casa: ['casamento'], etapa: 'revisao', itens: ['Montar o álbum, se contratado'] },
  { casa: ['vídeo', 'video', 'institucional', 'corporativo'], etapa: 'edicao', itens: ['Cortar e sincronizar o áudio', 'Aplicar trilha e correção de cor'] },
  { casa: ['vídeo', 'video', 'institucional'], etapa: 'revisao', itens: ['Exportar nos formatos combinados'] },
];

function novoId() {
  return Math.random().toString(36).slice(2, 10);
}

export function checklistDaEtapa(tipo: string, etapa: EtapaTrabalhoEdicao): ItemChecklist[] {
  const texto = tipo.toLowerCase();
  const extras = CHECKLIST_EXTRA
    .filter((regra) => regra.etapa === etapa && regra.casa.some((palavra) => texto.includes(palavra)))
    .flatMap((regra) => regra.itens);
  return [...CHECKLIST_BASE[etapa], ...extras].map((item) => ({ id: novoId(), texto: item, feito: false, etapa }));
}

/** Ao entrar numa etapa, copia o checklist dela, sem repetir quem já está no card. */
export function checklistAoEntrar(atual: ItemChecklist[], tipo: string, etapa: EtapaTrabalhoEdicao) {
  if (atual.some((item) => item.etapa === etapa)) return atual;
  return [...atual, ...checklistDaEtapa(tipo, etapa)];
}

export function lerChecklist(trabalho: Pick<TrabalhoEdicaoCRM, 'checklist'>): ItemChecklist[] {
  const bruto = trabalho.checklist;
  if (!Array.isArray(bruto)) return [];
  return bruto.filter((item): item is ItemChecklist => Boolean(item) && typeof item.texto === 'string' && typeof item.id === 'string');
}

export function iniciais(nome?: string | null) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}
