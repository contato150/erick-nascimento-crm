import 'server-only';

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// WhatsApp de cada conta do CRM.
// Cada conta guarda o próprio número (whatsapp_conexoes). O token fica cifrado
// com a chave WHATSAPP_TOKEN_KEY, que só existe no servidor.
// O dono do CRM, enquanto não tiver uma conexão salva, continua usando as
// variáveis WHATSAPP_ACCESS_TOKEN e WHATSAPP_PHONE_NUMBER_ID.

export const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION?.trim() || 'v21.0';

export type OrigemConexao = 'manual' | 'cadastro_incorporado' | 'ambiente';
export type StatusConexao = 'ativo' | 'desconectado' | 'erro';

export interface ConexaoWhatsApp {
  userId: string;
  phoneNumberId: string;
  wabaId: string | null;
  numeroExibicao: string | null;
  nomeExibicao: string | null;
  origem: OrigemConexao;
  status: StatusConexao;
  ultimoErro: string | null;
  conectadoEm: string | null;
  /** Token pronto para usar. Nunca vai para o navegador. */
  token: string | null;
}

interface LinhaConexao {
  user_id: string;
  phone_number_id: string;
  waba_id: string | null;
  numero_exibicao: string | null;
  nome_exibicao: string | null;
  token_cifrado: string | null;
  origem: 'manual' | 'cadastro_incorporado';
  status: StatusConexao;
  ultimo_erro: string | null;
  conectado_em: string | null;
}

function chaveCriptografia(): Buffer | null {
  const bruta = process.env.WHATSAPP_TOKEN_KEY?.trim();
  if (!bruta) return null;
  const chave = /^[0-9a-f]{64}$/i.test(bruta) ? Buffer.from(bruta, 'hex') : Buffer.from(bruta, 'base64');
  return chave.length === 32 ? chave : null;
}

export function criptografiaDisponivel() {
  return chaveCriptografia() !== null;
}

export function cifrarToken(token: string) {
  const chave = chaveCriptografia();
  if (!chave) throw new Error('A chave WHATSAPP_TOKEN_KEY não está configurada no servidor.');
  const iv = randomBytes(12);
  const cifra = createCipheriv('aes-256-gcm', chave, iv);
  const conteudo = Buffer.concat([cifra.update(token, 'utf8'), cifra.final()]);
  const etiqueta = cifra.getAuthTag();
  return ['v1', iv.toString('base64'), etiqueta.toString('base64'), conteudo.toString('base64')].join(':');
}

export function decifrarToken(valor: string): string | null {
  const chave = chaveCriptografia();
  const partes = valor.split(':');
  if (!chave || partes.length !== 4 || partes[0] !== 'v1') return null;
  try {
    const decifra = createDecipheriv('aes-256-gcm', chave, Buffer.from(partes[1], 'base64'));
    decifra.setAuthTag(Buffer.from(partes[2], 'base64'));
    return Buffer.concat([decifra.update(Buffer.from(partes[3], 'base64')), decifra.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function gerarTokenWebhook() {
  return randomBytes(32).toString('hex');
}

function tabelaAusente(erro: { code?: string; message?: string } | null) {
  if (!erro) return false;
  return erro.code === '42P01' || erro.code === 'PGRST205' || /does not exist|could not find the table/i.test(erro.message || '');
}

/**
 * true: é administrador. false: não é.
 * null: a migração ainda não rodou (o CRM ainda é de uma pessoa só).
 */
/**
 * Papel da pessoa na equipe da administração (null = não faz parte).
 * Antes da Fase E (sem a coluna papel), todo administrador conta como dono.
 * undefined = a tabela ainda não existe.
 */
export async function papelDoAdministrador(admin: SupabaseClient, userId: string): Promise<'dono' | 'suporte' | 'financeiro' | 'leitura' | null | undefined> {
  const { data, error } = await admin.from('crm_administradores').select('papel').eq('user_id', userId).maybeSingle();
  if (error) {
    if (error.code === '42703') return (await ehAdministrador(admin, userId)) ? 'dono' : null;
    return tabelaAusente(error) ? undefined : null;
  }
  if (!data) return null;
  const papel = (data as { papel?: string }).papel;
  return papel === 'suporte' || papel === 'financeiro' || papel === 'leitura' ? papel : 'dono';
}

export async function ehAdministrador(admin: SupabaseClient, userId: string): Promise<boolean | null> {
  const { data, error } = await admin
    .from('crm_administradores')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return tabelaAusente(error) ? null : false;
  return Boolean(data);
}

function conexaoDoAmbiente() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  return token && phoneNumberId ? { token, phoneNumberId } : null;
}

/** Número das variáveis de ambiente (o do dono do CRM). */
export function phoneNumberIdDoAmbiente() {
  return process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
}

function deLinha(linha: LinhaConexao): ConexaoWhatsApp {
  const token = linha.status === 'ativo' && linha.token_cifrado ? decifrarToken(linha.token_cifrado) : null;
  return {
    userId: linha.user_id,
    phoneNumberId: linha.phone_number_id,
    wabaId: linha.waba_id,
    numeroExibicao: linha.numero_exibicao,
    nomeExibicao: linha.nome_exibicao,
    origem: linha.origem,
    status: linha.status,
    ultimoErro: linha.ultimo_erro,
    conectadoEm: linha.conectado_em,
    token,
  };
}

/** WhatsApp da conta. null quando a conta ainda não conectou um número. */
export async function conexaoDoUsuario(admin: SupabaseClient, userId: string): Promise<ConexaoWhatsApp | null> {
  const { data, error } = await admin
    .from('whatsapp_conexoes')
    .select('user_id, phone_number_id, waba_id, numero_exibicao, nome_exibicao, token_cifrado, origem, status, ultimo_erro, conectado_em')
    .eq('user_id', userId)
    .maybeSingle();
  if (!error && data) return deLinha(data as LinhaConexao);
  if (error && !tabelaAusente(error)) {
    console.error('Falha ao consultar o WhatsApp da conta.', error.message);
    return null;
  }

  const ambiente = conexaoDoAmbiente();
  if (!ambiente) return null;
  // O número do .env é do dono do CRM: só um dono usa (ou todos, antes da tabela existir).
  const papel = await papelDoAdministrador(admin, userId);
  if (papel !== undefined && papel !== 'dono') return null;
  return {
    userId,
    phoneNumberId: ambiente.phoneNumberId,
    wabaId: null,
    numeroExibicao: null,
    nomeExibicao: null,
    origem: 'ambiente',
    status: 'ativo',
    ultimoErro: null,
    conectadoEm: null,
    token: ambiente.token,
  };
}

/** Conta dona de um número (pelo phone_number_id que a Meta manda no webhook). */
export async function contaDoNumero(
  admin: SupabaseClient,
  phoneNumberId: string,
): Promise<{ userId: string; status: StatusConexao } | null> {
  const { data, error } = await admin
    .from('whatsapp_conexoes')
    .select('user_id, status')
    .eq('phone_number_id', phoneNumberId)
    .maybeSingle();
  if (error || !data) return null;
  return { userId: data.user_id as string, status: data.status as StatusConexao };
}

export async function marcarErroConexao(admin: SupabaseClient, userId: string, mensagem: string) {
  await admin
    .from('whatsapp_conexoes')
    .update({ status: 'erro', ultimo_erro: mensagem.slice(0, 500), updated_at: new Date().toISOString() })
    .eq('user_id', userId);
}

/** Confere na Meta se o número e o token funcionam. */
export async function consultarNumeroNaMeta(phoneNumberId: string, token: string) {
  const resposta = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
  );
  const dados = (await resposta.json().catch(() => ({}))) as {
    display_phone_number?: string;
    verified_name?: string;
    error?: { code?: number; message?: string };
  };
  if (!resposta.ok) {
    return {
      ok: false as const,
      erro: dados.error?.code === 190
        ? 'O token foi recusado pela Meta (expirado ou inválido).'
        : dados.error?.message || 'A Meta não encontrou esse número com esse token.',
    };
  }
  return { ok: true as const, numero: dados.display_phone_number || null, nome: dados.verified_name || null };
}

/** Liga o app do CRM à conta do WhatsApp Business, para os avisos chegarem no webhook. */
export async function inscreverAppNaWaba(wabaId: string, token: string) {
  try {
    const resposta = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(wabaId)}/subscribed_apps`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    return resposta.ok;
  } catch {
    return false;
  }
}

/**
 * Número que está no app WhatsApp Business do celular, dentro da conta conectada.
 * Na coexistência a Meta devolve só o ID da conta (waba_id).
 */
export async function descobrirNumeroDoApp(wabaId: string, token: string): Promise<string | null> {
  try {
    const resposta = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(wabaId)}/phone_numbers?fields=id,is_on_biz_app&limit=50`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    const dados = (await resposta.json().catch(() => ({}))) as {
      data?: Array<{ id?: string; is_on_biz_app?: boolean }>;
      error?: { message?: string };
    };
    if (!resposta.ok) {
      console.error('Meta não listou os números da conta.', dados.error?.message || resposta.status);
      return null;
    }
    const numeros = (dados.data || []).filter((item) => /^\d{5,30}$/.test(item.id || ''));
    const doApp = numeros.filter((item) => item.is_on_biz_app === true);
    // Só escolhe quando não há dúvida de qual é.
    const escolhido = doApp.length === 1 ? doApp[0] : numeros.length === 1 ? numeros[0] : null;
    return escolhido?.id || null;
  } catch {
    return null;
  }
}

/**
 * Pede à Meta a sincronização com o app do celular (contatos e histórico).
 * É obrigatório em até 24 horas e só pode ser feito uma vez por conexão.
 * O CRM não guarda esses dados antigos: o webhook só confirma que recebeu.
 */
export async function iniciarSincronizacaoDoApp(phoneNumberId: string, token: string) {
  let tudoCerto = true;
  for (const tipo of ['smb_app_state_sync', 'history']) {
    try {
      const resposta = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/smb_app_data`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', sync_type: tipo }),
        cache: 'no-store',
      });
      const dados = (await resposta.json().catch(() => ({}))) as { request_id?: string; error?: { message?: string } };
      if (resposta.ok) console.info('[whatsapp] sincronização pedida', { tipo, requestId: dados.request_id });
      else {
        tudoCerto = false;
        console.error('[whatsapp] sincronização recusada', { tipo, erro: dados.error?.message || resposta.status });
      }
    } catch {
      tudoCerto = false;
    }
  }
  return tudoCerto;
}

/** A Meta avisou que o número saiu do CRM (pelo celular ou por inatividade). */
export async function marcarSaidaDaConta(admin: SupabaseClient, wabaId: string) {
  const { error } = await admin
    .from('whatsapp_conexoes')
    .update({
      status: 'erro',
      ultimo_erro: 'O número foi desconectado pelo celular ou pela Meta. Conecte de novo para voltar a receber mensagens.',
      updated_at: new Date().toISOString(),
    })
    .eq('waba_id', wabaId)
    .eq('status', 'ativo');
  if (error) console.error('[whatsapp] falha ao marcar a desconexão', error.message);
}
