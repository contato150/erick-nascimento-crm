import 'server-only';
import { createSign, createPrivateKey } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// Web Push sem texto dentro (o service worker busca a última mensagem ao receber).
// Precisa de VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (base64url) e opcionalmente VAPID_SUBJECT.

const b64u = (b: Buffer) => b.toString('base64url');

function chavesVapid() {
  const publica = process.env.VAPID_PUBLIC_KEY?.trim();
  const privada = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publica || !privada) return null;
  return { publica, privada };
}

export function pushDisponivel() {
  return chavesVapid() !== null;
}

function jwtVapid(endpoint: string, publica: string, privada: string) {
  const audiencia = new URL(endpoint).origin;
  const cabecalho = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = b64u(Buffer.from(JSON.stringify({
    aud: audiencia,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: process.env.VAPID_SUBJECT?.trim() || 'mailto:contato@ericknascimento.com.br',
  })));
  const pub = Buffer.from(publica, 'base64url');
  const chave = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: privada, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  const assinatura = createSign('SHA256').update(`${cabecalho}.${corpo}`).sign({ key: chave, dsaEncoding: 'ieee-p1363' });
  return `${cabecalho}.${corpo}.${b64u(assinatura)}`;
}

/** Envia o "toque" para todos os aparelhos do usuário. Remove inscrições mortas. */
export async function enviarPushAoUsuario(admin: SupabaseClient, userId: string) {
  const chaves = chavesVapid();
  if (!chaves) return { enviados: 0 };
  const { data } = await admin.from('push_inscricoes').select('id, endpoint').eq('user_id', userId).limit(20);
  const inscricoes = (data || []) as Array<{ id: string; endpoint: string }>;
  let enviados = 0;
  await Promise.allSettled(inscricoes.map(async (inscricao) => {
    try {
      const resposta = await fetch(inscricao.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `vapid t=${jwtVapid(inscricao.endpoint, chaves.publica, chaves.privada)}, k=${chaves.publica}`,
          TTL: '3600',
          Urgency: 'high',
          'Content-Length': '0',
        },
        signal: AbortSignal.timeout(6000),
      });
      if (resposta.status === 404 || resposta.status === 410) {
        await admin.from('push_inscricoes').delete().eq('id', inscricao.id);
      } else if (resposta.ok) {
        enviados += 1;
      } else {
        console.warn('[push] falha', resposta.status);
      }
    } catch (erro) {
      console.warn('[push] erro de rede', erro instanceof Error ? erro.message : erro);
    }
  }));
  return { enviados };
}
