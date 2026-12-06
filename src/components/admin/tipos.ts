import { dataLocalHoje } from '@/lib/crm-format';

// Tipos e regras compartilhadas da administração.

export type StatusConta = 'ativa' | 'somente_leitura' | 'suspensa' | 'encerrada';
export type Plano = 'sem_plano' | 'teste' | 'basico' | 'pro' | 'personalizado' | 'cortesia';

export interface NumerosConta {
  leads: number;
  leads30d: number;
  contratos: number;
  contratos30d: number;
  clientes: number;
  agendamentos: number;
  mensagens30d: number;
  ultimaMensagem: string | null;
}

export interface Conta {
  id: string;
  email: string;
  criadaEm: string;
  ultimoAcesso: string | null;
  nomeEstudio: string;
  nomeResponsavel: string;
  primeiroAcessoFeito: boolean;
  whatsapp: string | null;
  administrador: boolean;
  voce: boolean;
  statusConta?: StatusConta;
  apagarApos?: string | null;
  podeApagar?: boolean;
  plano?: Plano;
  planoValor?: number | null;
  planoVencimento?: string | null;
  testeAte?: string | null;
  observacao?: string;
  suportePermitido?: boolean;
  cobrancaAutomatica?: boolean;
  whatsappStatus?: string | null;
  whatsappErro?: string | null;
  googleConectado?: boolean;
  numeros?: NumerosConta | null;
}

export const NOMES_PLANOS: Record<Plano, string> = {
  sem_plano: 'Sem plano',
  teste: 'Teste grátis',
  basico: 'Básico',
  pro: 'Pro',
  personalizado: 'Personalizado',
  cortesia: 'Cortesia',
};

const PAGOS: Plano[] = ['basico', 'pro', 'personalizado'];

/** Dias entre duas datas AAAA-MM-DD (b - a). */
export function diasEntre(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type Situacao =
  | { tipo: 'em_dia'; texto: string }
  | { tipo: 'vence_logo'; texto: string; dias: number }
  | { tipo: 'atrasado'; texto: string; dias: number }
  | { tipo: 'teste'; texto: string; dias: number | null }
  | { tipo: 'teste_vencido'; texto: string; dias: number }
  | { tipo: 'neutro'; texto: string };

/** Situação de pagamento da conta, para mostrar e para pedir atenção. */
export function situacaoPagamento(conta: Conta, hoje = dataLocalHoje()): Situacao {
  const plano = conta.plano || 'sem_plano';
  if (plano === 'cortesia') return { tipo: 'neutro', texto: 'Cortesia' };
  if (plano === 'sem_plano') return { tipo: 'neutro', texto: 'Sem plano definido' };
  if (plano === 'teste') {
    if (!conta.testeAte) return { tipo: 'teste', texto: 'Em teste', dias: null };
    const dias = diasEntre(hoje, conta.testeAte);
    if (dias < 0) return { tipo: 'teste_vencido', texto: `Teste acabou há ${-dias} dia(s)`, dias: -dias };
    return { tipo: 'teste', texto: dias === 0 ? 'Teste acaba hoje' : `Teste: faltam ${dias} dia(s)`, dias };
  }
  if (PAGOS.includes(plano)) {
    if (!conta.planoVencimento) return { tipo: 'neutro', texto: 'Sem vencimento definido' };
    const dias = diasEntre(hoje, conta.planoVencimento);
    if (dias < 0) return { tipo: 'atrasado', texto: `Atrasado há ${-dias} dia(s)`, dias: -dias };
    if (dias <= 3) return { tipo: 'vence_logo', texto: dias === 0 ? 'Vence hoje' : `Vence em ${dias} dia(s)`, dias };
    return { tipo: 'em_dia', texto: 'Em dia' };
  }
  return { tipo: 'neutro', texto: '' };
}

export const COR_SITUACAO: Record<Situacao['tipo'], string> = {
  em_dia: 'bg-superficie-suave text-sucesso',
  vence_logo: 'bg-aviso/15 text-aviso',
  atrasado: 'bg-superficie text-alerta border-alerta/40 border',
  teste: 'bg-destaque/30 text-texto-suave',
  teste_vencido: 'bg-superficie text-alerta border-alerta/40 border',
  neutro: 'bg-superficie-suave text-texto-suave',
};

/** O que fazer com uma conta atrasada, pela regra recomendada (7 e 30 dias). */
export function sugestaoParaAtraso(conta: Conta, situacao: Situacao) {
  if (situacao.tipo !== 'atrasado' && situacao.tipo !== 'teste_vencido') return null;
  if (situacao.dias >= 30 && conta.statusConta !== 'suspensa') return 'Sugestão: suspender (30 dias ou mais)';
  if (situacao.dias >= 7 && conta.statusConta === 'ativa') return 'Sugestão: somente leitura (7 dias ou mais)';
  return null;
}

export const ehPlanoPago = (plano?: Plano) => Boolean(plano && PAGOS.includes(plano));
