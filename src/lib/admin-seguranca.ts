import 'server-only';

import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { papelDoAdministrador } from '@/lib/whatsapp-conexao';
import { pode, type Papel, type Permissao } from '@/lib/admin-permissoes';

// Travas do painel de administração. Toda rota /api/admin/* passa por aqui.
// Regras: está logado, está na tabela crm_administradores, a sessão passou
// pelo autenticador (aal2) há no máximo 12 horas e, nas ações perigosas, o
// código foi digitado há no máximo 5 minutos.

export const VALIDADE_AUTENTICADOR_MS = 12 * 60 * 60 * 1000;
export const VALIDADE_CODIGO_NA_HORA_MS = 5 * 60 * 1000;

const headersNoCache = { 'Cache-Control': 'no-store' };

export function respostaJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: headersNoCache });
}

type EntradaAmr = { method?: string; timestamp?: number } | string;

/** Momento (ms) da última vez que o código do autenticador foi digitado nesta sessão. */
export function ultimoCodigoAutenticador(amr: unknown): number | null {
  if (!Array.isArray(amr)) return null;
  let maior: number | null = null;
  for (const item of amr as EntradaAmr[]) {
    if (typeof item !== 'object' || !item) continue;
    if (item.method !== 'totp' && item.method !== 'mfa/totp') continue;
    if (typeof item.timestamp !== 'number') continue;
    const ms = item.timestamp * 1000;
    if (maior === null || ms > maior) maior = ms;
  }
  return maior;
}

// Limite simples de pedidos por usuário (por instância do servidor).
const janelas = new Map<string, { inicio: number; total: number }>();
export function passouDoLimite(chave: string, maximo: number, janelaMs: number) {
  const agora = Date.now();
  const atual = janelas.get(chave);
  if (!atual || agora - atual.inicio > janelaMs) {
    janelas.set(chave, { inicio: agora, total: 1 });
    return false;
  }
  atual.total += 1;
  return atual.total > maximo;
}

export interface SessaoAdmin {
  userId: string;
  email: string;
  admin: SupabaseClient;
  papel: Papel;
}

type Resultado = { sessao: SessaoAdmin; erro?: undefined } | { sessao?: undefined; erro: NextResponse };

/**
 * Confere tudo antes de uma rota de admin rodar.
 * codigoNaHora: exige o código do autenticador digitado nos últimos 5 minutos.
 */
export async function exigirAdmin(opcoes: { codigoNaHora?: boolean; permissao?: Permissao } = {}): Promise<Resultado> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) {
    return { erro: respostaJson({ ok: false, codigo: 'sem_sessao', error: 'Sessão expirada. Entre de novo.' }, 401) };
  }
  const userId = claims.sub;

  if (passouDoLimite(`admin:${userId}`, 60, 60_000)) {
    return { erro: respostaJson({ ok: false, codigo: 'limite', error: 'Muitos pedidos seguidos. Espere um minuto.' }, 429) };
  }

  const admin = createAdminClient();
  const papel = await papelDoAdministrador(admin, userId);
  if (!papel) {
    return { erro: respostaJson({ ok: false, codigo: 'nao_admin', error: 'Só o administrador do CRM pode fazer isso.' }, 403) };
  }

  const ultimoCodigo = ultimoCodigoAutenticador(claims.amr);
  if (claims.aal !== 'aal2' || !ultimoCodigo || Date.now() - ultimoCodigo > VALIDADE_AUTENTICADOR_MS) {
    return { erro: respostaJson({ ok: false, codigo: 'precisa_autenticador', error: 'Digite o código do autenticador para continuar.' }, 403) };
  }
  if (opcoes.codigoNaHora && Date.now() - ultimoCodigo > VALIDADE_CODIGO_NA_HORA_MS) {
    return { erro: respostaJson({ ok: false, codigo: 'precisa_codigo_agora', error: 'Para essa ação, digite um código novo do autenticador.' }, 403) };
  }

  if (!pode(papel, opcoes.permissao || 'ver')) {
    return { erro: respostaJson({ ok: false, codigo: 'sem_permissao', error: 'O seu nível de acesso não permite essa ação. Fale com o dono do CRM.' }, 403) };
  }

  return { sessao: { userId, email: typeof claims.email === 'string' ? claims.email : '', admin, papel } };
}

export function ipDoPedido(request: NextRequest | Request) {
  const encaminhado = request.headers.get('x-forwarded-for') || '';
  return (encaminhado.split(',')[0] || request.headers.get('x-real-ip') || '').trim().slice(0, 64);
}

export function navegadorDoPedido(request: NextRequest | Request) {
  return (request.headers.get('user-agent') || '').slice(0, 300);
}

export function assinaturaDoAparelho(request: NextRequest | Request) {
  return createHash('sha256').update(navegadorDoPedido(request)).digest('hex').slice(0, 32);
}

export interface RegistroAuditoria {
  acao: string;
  contaAlvo?: string | null;
  contaAlvoEmail?: string | null;
  motivo?: string | null;
  resultado?: 'ok' | 'falhou' | 'alerta';
  detalhes?: Record<string, unknown>;
}

/** Grava uma linha no registro de auditoria. Devolve false se não conseguiu. */
export async function registrarAuditoria(sessao: SessaoAdmin, request: NextRequest | Request, registro: RegistroAuditoria) {
  const { error } = await sessao.admin.from('admin_auditoria').insert({
    admin_id: sessao.userId,
    admin_email: sessao.email || null,
    acao: registro.acao,
    conta_alvo: registro.contaAlvo || null,
    conta_alvo_email: registro.contaAlvoEmail || null,
    motivo: registro.motivo || null,
    resultado: registro.resultado || 'ok',
    detalhes: registro.detalhes || {},
    ip: ipDoPedido(request) || null,
    navegador: navegadorDoPedido(request) || null,
  });
  if (error) console.error('Falha ao gravar a auditoria do admin.', error.message);
  return !error;
}
