import 'server-only';

import { timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// Ponte do WhatsApp por QR Code (pasta whatsapp-ponte/ do projeto).
// A ponte roda fora da Vercel (no Mac do dono ou num VPS) e mantém a conexão de cada conta.
// O CRM fala com ela usando a chave PONTE_CHAVE.
// Endereço da ponte: PONTE_URL (fixo, para um VPS) ou o último endereço que a própria
// ponte informou (tabela whatsapp_ponte), quando ela usa o túnel gratuito da Cloudflare.

export type StatusQr = 'parado' | 'iniciando' | 'qr' | 'conectado' | 'reconectando' | 'expirado' | 'desconectado';

export interface EstadoQr {
  status: StatusQr;
  qr: string | null;
  numero: string | null;
  nome: string | null;
  erro: string | null;
}

/** A ponte avisa o endereço a cada 5 minutos; depois de 15 sem aviso, consideramos desligada. */
const PONTE_SILENCIOSA_MS = 15 * 60 * 1000;

export function chavePonte() {
  const chave = process.env.PONTE_CHAVE?.trim() || '';
  return chave.length >= 32 ? chave : '';
}

export function ponteConfigurada() {
  return Boolean(chavePonte());
}

export function chavePonteConfere(recebida: string | null) {
  const chave = chavePonte();
  if (!chave || !recebida) return false;
  const a = Buffer.from(recebida);
  const b = Buffer.from(chave);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function enderecoDaPonte(admin: SupabaseClient): Promise<{ url: string | null; online: boolean }> {
  const fixo = process.env.PONTE_URL?.trim().replace(/\/+$/, '');
  if (fixo) return { url: fixo, online: true };
  const { data, error } = await admin.from('whatsapp_ponte').select('url, atualizado_em').eq('id', 1).maybeSingle();
  if (error || !data?.url) return { url: null, online: false };
  const idade = Date.now() - new Date(String(data.atualizado_em)).getTime();
  return { url: String(data.url), online: Number.isFinite(idade) && idade < PONTE_SILENCIOSA_MS };
}

export async function salvarEnderecoDaPonte(admin: SupabaseClient, url: string) {
  const { error } = await admin
    .from('whatsapp_ponte')
    .upsert({ id: 1, url, atualizado_em: new Date().toISOString() }, { onConflict: 'id' });
  return !error;
}

export function enderecoDePonteValido(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 300) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return false;
    if (u.pathname !== '/' && u.pathname !== '') return false;
    // Túnel gratuito da Cloudflare, ou um domínio fixo liberado em PONTE_HOSTS (separados por vírgula).
    if (/^[a-z0-9-]+\.trycloudflare\.com$/.test(u.hostname)) return true;
    const liberados = (process.env.PONTE_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
    return liberados.includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export class PonteIndisponivel extends Error {}

export async function chamarPonte(
  admin: SupabaseClient,
  caminho: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Record<string, unknown>> {
  const chave = chavePonte();
  const { url, online } = await enderecoDaPonte(admin);
  if (!chave || !url) throw new PonteIndisponivel('A conexão por QR Code ainda não está ligada no servidor.');
  let resposta: Response;
  try {
    resposta = await fetch(`${url.replace(/\/+$/, '')}${caminho}`, {
      method: init.method || 'GET',
      headers: { 'x-ponte-chave': chave, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new PonteIndisponivel(online
      ? 'O servidor do WhatsApp não respondeu. Tente de novo em instantes.'
      : 'O servidor do WhatsApp está desligado. Verifique se o computador que mantém a conexão está ligado.');
  }
  const dados = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) throw new PonteIndisponivel(typeof dados.erro === 'string' ? dados.erro : 'O servidor do WhatsApp recusou o pedido.');
  return dados;
}

export function estadoDaPonte(valor: unknown): EstadoQr {
  const e = (valor && typeof valor === 'object' ? valor : {}) as Record<string, unknown>;
  const status = typeof e.status === 'string' ? e.status : 'parado';
  const validos: StatusQr[] = ['parado', 'iniciando', 'qr', 'conectado', 'reconectando', 'expirado', 'desconectado'];
  const texto = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const qr = texto(e.qr);
  return {
    status: (validos as string[]).includes(status) ? (status as StatusQr) : 'parado',
    qr: qr && qr.startsWith('data:image/png;base64,') && qr.length < 200_000 ? qr : null,
    numero: texto(e.numero),
    nome: texto(e.nome),
    erro: texto(e.erro),
  };
}
