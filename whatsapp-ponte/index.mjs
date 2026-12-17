// Ponte do WhatsApp por QR Code.
//
// Mantém aberta a conexão de cada conta do CRM com o WhatsApp (como o WhatsApp Web)
// e repassa cada mensagem nova recebida para o webhook da própria conta no CRM,
// onde ela vira lead no funil e gera a notificação.
//
// Roda num computador sempre ligado (o Mac do dono, por enquanto, ou um VPS depois).
// O CRM conversa com a ponte por HTTP, sempre com a chave PONTE_CHAVE.
// Sem PUBLIC_URL, a ponte abre um túnel gratuito da Cloudflare (cloudflared) e
// avisa ao CRM o endereço do túnel a cada poucos minutos.

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from 'baileys';

const PASTA = path.dirname(fileURLToPath(import.meta.url));

// Configuração: variáveis de ambiente ou o arquivo ponte.env ao lado deste arquivo.
function lerArquivoEnv(arquivo) {
  if (!existsSync(arquivo)) return;
  for (const linha of readFileSync(arquivo, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
lerArquivoEnv(process.env.PONTE_ENV || path.join(PASTA, 'ponte.env'));

const CHAVE = (process.env.PONTE_CHAVE || '').trim();
const CRM_URL = (process.env.CRM_URL || '').trim().replace(/\/+$/, '');
const PORTA = Number(process.env.PORT || 3917);
const PUBLIC_URL = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
const DADOS = path.resolve(process.env.DATA_DIR || path.join(PASTA, 'dados'));
const CLOUDFLARED = process.env.CLOUDFLARED_BIN || 'cloudflared';

if (CHAVE.length < 32) {
  console.error('PONTE_CHAVE ausente ou curta (mínimo 32 caracteres).');
  process.exit(1);
}
if (!/^https:\/\//.test(CRM_URL) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(CRM_URL)) {
  console.error('CRM_URL ausente: use o endereço do CRM, por exemplo https://crm.exemplo.com.br');
  process.exit(1);
}

const log = pino({ level: process.env.LOG_LEVEL || 'info' });
const logBaileys = pino({ level: 'silent' });
const ID_VALIDO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mensagens que chegaram com a ponte desligada só são repassadas se forem destes últimos dias. */
const ATRASO_MAXIMO_S = 3 * 24 * 60 * 60;
/** Fila de mensagens que o CRM não recebeu (internet fora, por exemplo). */
const FILA_MAXIMA = 500;

/** @type {Map<string, Sessao>} */
const sessoes = new Map();

function pastaDaSessao(id) {
  return path.join(DADOS, 'sessoes', id);
}

// ---------- Texto da mensagem ----------

function desembrulhar(msg) {
  let atual = msg;
  for (let i = 0; i < 5 && atual; i++) {
    const interno =
      atual.ephemeralMessage?.message ||
      atual.viewOnceMessage?.message ||
      atual.viewOnceMessageV2?.message ||
      atual.viewOnceMessageV2Extension?.message ||
      atual.documentWithCaptionMessage?.message ||
      atual.editedMessage?.message;
    if (!interno) break;
    atual = interno;
  }
  return atual || {};
}

function textoDaMensagem(conteudo) {
  const m = desembrulhar(conteudo);
  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
  if (m.imageMessage) return m.imageMessage.caption ? `[Foto] ${m.imageMessage.caption}` : '[Foto]';
  if (m.videoMessage) return m.videoMessage.caption ? `[Vídeo] ${m.videoMessage.caption}` : '[Vídeo]';
  if (m.audioMessage) return '[Áudio]';
  if (m.documentMessage) {
    const nome = m.documentMessage.fileName || m.documentMessage.title || '';
    const legenda = m.documentMessage.caption ? ` ${m.documentMessage.caption}` : '';
    return `[Documento${nome ? `: ${nome}` : ''}]${legenda}`;
  }
  if (m.contactMessage || m.contactsArrayMessage) return '[Contato]';
  if (m.locationMessage || m.liveLocationMessage) return '[Localização]';
  if (m.buttonsResponseMessage?.selectedDisplayText) return m.buttonsResponseMessage.selectedDisplayText;
  if (m.listResponseMessage?.title) return m.listResponseMessage.title;
  if (m.templateButtonReplyMessage?.selectedDisplayText) return m.templateButtonReplyMessage.selectedDisplayText;
  return ''; // figurinha, reação, apagada, enquete, aviso do sistema: ignora
}

// ---------- Sessão de uma conta ----------

class Sessao {
  constructor(id) {
    this.id = id;
    this.status = 'parado'; // parado | iniciando | qr | conectado | reconectando | expirado | desconectado
    this.qr = null; // imagem do QR Code (data URL)
    this.numero = null;
    this.nome = null;
    this.erro = null;
    this.webhook = null;
    this.sock = null;
    this.tentativas = 0;
    this.encerrando = false;
    this.timer = null;
    this.fila = []; // mensagens ainda não entregues ao CRM
    this.enviadasPeloCrm = new Set(); // ids das mensagens que o próprio CRM mandou (já estão registradas lá)
    this.atualizadoEm = new Date().toISOString();
  }

  estado() {
    return {
      status: this.status,
      qr: this.status === 'qr' ? this.qr : null,
      numero: this.numero,
      nome: this.nome,
      erro: this.erro,
      atualizadoEm: this.atualizadoEm,
    };
  }

  mudar(status, extra = {}) {
    this.status = status;
    Object.assign(this, extra);
    this.atualizadoEm = new Date().toISOString();
    log.info({ conta: this.id.slice(0, 8), status }, 'sessão');
  }

  async salvarMeta() {
    await mkdir(pastaDaSessao(this.id), { recursive: true });
    await writeFile(path.join(pastaDaSessao(this.id), 'meta.json'), JSON.stringify({ webhook: this.webhook }), { mode: 0o600 });
  }

  async iniciar() {
    clearTimeout(this.timer);
    this.encerrando = false;
    if (this.sock) return;
    this.mudar(this.tentativas ? 'reconectando' : 'iniciando', { erro: null });
    const pastaAuth = path.join(pastaDaSessao(this.id), 'auth');
    await mkdir(pastaAuth, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(pastaAuth);
    let version;
    try {
      ({ version } = await fetchLatestBaileysVersion());
    } catch {
      version = undefined;
    }
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger: logBaileys,
      browser: Browsers.macOS('CRM'),
      markOnlineOnConnect: false, // não aparece "online" para os contatos
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false, // só mensagens novas
    });
    this.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (u) => {
      if (u.qr) {
        try {
          const qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 });
          this.mudar('qr', { qr });
        } catch (e) {
          log.error(e, 'falha ao desenhar o QR Code');
        }
      }
      if (u.connection === 'open') {
        this.tentativas = 0;
        const jid = sock.user?.id || '';
        this.mudar('conectado', {
          qr: null,
          numero: jid.split(':')[0].split('@')[0] || null,
          nome: sock.user?.name || sock.user?.verifiedName || null,
          erro: null,
        });
      }
      if (u.connection === 'close') {
        this.sock = null;
        const codigo = u.lastDisconnect?.error?.output?.statusCode;
        if (this.encerrando) return;
        if (codigo === DisconnectReason.loggedOut || codigo === DisconnectReason.forbidden) {
          // Saiu pelo celular (Aparelhos conectados) ou o WhatsApp recusou: precisa de QR novo.
          await rm(path.join(pastaDaSessao(this.id), 'auth'), { recursive: true, force: true });
          this.mudar('desconectado', { qr: null, numero: null, nome: null, erro: 'O WhatsApp foi desconectado. Conecte de novo.' });
          return;
        }
        if (codigo === DisconnectReason.connectionReplaced) {
          this.mudar('desconectado', { qr: null, erro: 'Outra conexão assumiu este WhatsApp.' });
          return;
        }
        if (this.status === 'qr' && codigo === DisconnectReason.timedOut) {
          // Ninguém escaneou a tempo.
          this.mudar('expirado', { qr: null });
          return;
        }
        // 515 logo depois de escanear é normal: o WhatsApp pede para reabrir a conexão.
        const reinicio = codigo === DisconnectReason.restartRequired;
        if (!reinicio) this.tentativas += 1;
        const espera = reinicio ? 500 : Math.min(60_000, 2_000 * 2 ** Math.min(this.tentativas, 5));
        this.mudar('reconectando');
        this.timer = setTimeout(() => this.iniciar().catch((e) => log.error(e, 'falha ao reconectar')), espera);
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      // 'notify' = mensagem nova agora. 'append' = chegou enquanto a ponte estava desligada
      // (Mac dormindo, sem internet) ou foi enviada pelo próprio CRM: repassa as recentes.
      if (type !== 'notify' && type !== 'append') return;
      const limite = Math.floor(Date.now() / 1000) - ATRASO_MAXIMO_S;
      for (const m of messages) {
        if (type === 'append' && Number(m.messageTimestamp || 0) < limite) continue;
        try {
          await this.repassar(m);
        } catch (e) {
          log.error({ conta: this.id.slice(0, 8), err: e?.message }, 'falha ao repassar mensagem');
        }
      }
    });
  }

  async telefoneDe(key) {
    const jid = key.remoteJid || '';
    if (jid.endsWith('@s.whatsapp.net')) return jid;
    if (jid.endsWith('@lid')) {
      if (key.remoteJidAlt?.endsWith('@s.whatsapp.net')) return key.remoteJidAlt;
      try {
        const pn = await this.sock?.signalRepository?.lidMapping?.getPNForLID(jid);
        if (pn) return pn;
      } catch {
        // sem mapeamento
      }
    }
    return null;
  }

  async repassar(m) {
    const key = m.key || {};
    const deMim = Boolean(key.fromMe);
    // O que o próprio CRM enviou já está registrado lá.
    if (deMim && key.id && this.enviadasPeloCrm.has(key.id)) return;
    const jid = key.remoteJid || '';
    if (!jid || jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) return;
    const texto = textoDaMensagem(m.message);
    if (!texto) return;
    const telefone = await this.telefoneDe(key);
    if (!telefone) {
      log.warn({ conta: this.id.slice(0, 8) }, 'mensagem sem telefone visível, ignorada');
      return;
    }
    // Mensagem do próprio número (anotações, "mensagem para mim") não vira lead.
    if (this.numero && String(telefone).replace(/\D/g, '') === String(this.numero).replace(/\D/g, '')) return;
    if (!this.webhook) return;
    const ts = Number(m.messageTimestamp || 0);
    // Respostas que você manda pelo celular também vão para o CRM (fromMe), para a conversa
    // ficar completa e o card parar de mostrar "esperando resposta". O CRM só guarda essas
    // respostas quando o contato já é um orçamento (conversa pessoal não vira card).
    const corpo = {
      provider: 'whatsapp-qr',
      remoteJid: telefone.replace(/:\d+@/, '@'),
      pushName: deMim ? '' : m.pushName || '', // em mensagem sua, o nome seria o seu
      fromMe: deMim,
      conversation: texto.slice(0, 10_000),
      messageTimestamp: ts > 0 ? ts : Math.floor(Date.now() / 1000),
      message_id: key.id || '',
    };
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      const resultado = await this.entregar(corpo);
      if (resultado !== 'falhou') return;
      await new Promise((ok) => setTimeout(ok, 2_000 * tentativa));
    }
    // Não perde a mensagem: guarda e tenta de novo a cada minuto.
    await this.enfileirar(corpo);
  }

  /** @returns {Promise<'ok' | 'recusado' | 'falhou'>} */
  async entregar(corpo) {
    if (!this.webhook) return 'falhou';
    try {
      const r = await fetch(this.webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) return 'ok';
      // 408/429 são temporários; os outros 4xx não adianta repetir.
      if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) {
        log.warn({ conta: this.id.slice(0, 8), status: r.status }, 'CRM recusou a mensagem');
        return 'recusado';
      }
    } catch {
      // rede
    }
    return 'falhou';
  }

  async enfileirar(corpo) {
    this.fila.push(corpo);
    if (this.fila.length > FILA_MAXIMA) this.fila.splice(0, this.fila.length - FILA_MAXIMA);
    log.warn({ conta: this.id.slice(0, 8), naFila: this.fila.length }, 'CRM fora do ar: mensagem guardada para reenviar');
    await this.salvarFila();
  }

  async salvarFila() {
    try {
      await mkdir(pastaDaSessao(this.id), { recursive: true });
      await writeFile(path.join(pastaDaSessao(this.id), 'fila.json'), JSON.stringify(this.fila), { mode: 0o600 });
    } catch (e) {
      log.error({ conta: this.id.slice(0, 8), err: e?.message }, 'não foi possível salvar a fila');
    }
  }

  async carregarFila() {
    try {
      const lista = JSON.parse(await readFile(path.join(pastaDaSessao(this.id), 'fila.json'), 'utf8'));
      if (Array.isArray(lista)) this.fila = lista.slice(-FILA_MAXIMA);
    } catch {
      this.fila = [];
    }
  }

  /** Reenvia, em ordem, o que ficou guardado. Para no primeiro erro de rede. */
  async processarFila() {
    if (!this.fila.length || this.processandoFila) return;
    this.processandoFila = true;
    const limite = Math.floor(Date.now() / 1000) - ATRASO_MAXIMO_S;
    const tamanhoAntes = this.fila.length;
    try {
      while (this.fila.length) {
        const corpo = this.fila[0];
        if (Number(corpo.messageTimestamp || 0) >= limite) {
          const resultado = await this.entregar(corpo);
          if (resultado === 'falhou') break;
        }
        this.fila.shift();
      }
    } finally {
      this.processandoFila = false;
      if (this.fila.length !== tamanhoAntes) {
        log.info({ conta: this.id.slice(0, 8), entregues: tamanhoAntes - this.fila.length, naFila: this.fila.length }, 'fila reenviada');
        await this.salvarFila();
      }
    }
  }

  async enviarTexto(telefone, texto) {
    if (this.status !== 'conectado' || !this.sock) throw Object.assign(new Error('O WhatsApp não está conectado.'), { status: 409 });
    const digitos = String(telefone).replace(/\D/g, '');
    if (digitos.length < 10 || digitos.length > 15) throw Object.assign(new Error('Telefone inválido.'), { status: 400 });
    // Descobre o endereço certo no WhatsApp (no Brasil, alguns números não têm o 9 extra).
    let jid = `${digitos}@s.whatsapp.net`;
    try {
      const [achado] = (await this.sock.onWhatsApp(digitos)) || [];
      if (achado && achado.exists === false) throw Object.assign(new Error('Este número não tem WhatsApp.'), { status: 404 });
      if (achado?.jid) jid = achado.jid;
    } catch (e) {
      if (e?.status) throw e;
    }
    const enviada = await this.sock.sendMessage(jid, { text: String(texto).slice(0, 4096) });
    const id = enviada?.key?.id || null;
    if (id) {
      this.enviadasPeloCrm.add(id);
      if (this.enviadasPeloCrm.size > 500) this.enviadasPeloCrm.delete(this.enviadasPeloCrm.values().next().value);
    }
    return id;
  }

  async encerrar({ sair }) {
    this.encerrando = true;
    clearTimeout(this.timer);
    const sock = this.sock;
    this.sock = null;
    if (sock) {
      try {
        if (sair) await sock.logout();
        else sock.end(undefined);
      } catch {
        // já fechado
      }
    }
    if (sair) {
      this.fila = [];
      await rm(pastaDaSessao(this.id), { recursive: true, force: true });
    }
    this.mudar(sair ? 'parado' : this.status, { qr: null, ...(sair ? { numero: null, nome: null, erro: null } : {}) });
  }
}

async function obterSessao(id) {
  let s = sessoes.get(id);
  if (!s) {
    s = new Sessao(id);
    sessoes.set(id, s);
  }
  return s;
}

// Ao ligar: reabre as contas que já estavam conectadas.
async function restaurar() {
  const base = path.join(DADOS, 'sessoes');
  await mkdir(base, { recursive: true });
  for (const id of await readdir(base)) {
    if (!ID_VALIDO.test(id)) continue;
    try {
      const meta = JSON.parse(await readFile(path.join(base, id, 'meta.json'), 'utf8'));
      if (!existsSync(path.join(base, id, 'auth', 'creds.json'))) continue;
      const s = await obterSessao(id);
      s.webhook = meta.webhook || null;
      await s.carregarFila();
      await s.iniciar();
    } catch (e) {
      log.warn({ conta: id.slice(0, 8), err: e?.message }, 'não foi possível restaurar');
    }
  }
}

// ---------- HTTP ----------

function chaveConfere(req) {
  const recebida = Buffer.from(String(req.headers['x-ponte-chave'] || ''));
  const esperada = Buffer.from(CHAVE);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

function responder(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corpo));
}

async function lerJson(req) {
  let tamanho = 0;
  const partes = [];
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > 16_384) throw new Error('corpo grande demais');
    partes.push(parte);
  }
  if (!partes.length) return {};
  return JSON.parse(Buffer.concat(partes).toString('utf8'));
}

function webhookValido(url) {
  try {
    const u = new URL(url);
    const crm = new URL(CRM_URL);
    return u.protocol === crm.protocol && u.host === crm.host && u.pathname === '/api/webhooks/whatsapp';
  } catch {
    return false;
  }
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://ponte');
    if (url.pathname === '/saude') return responder(res, 200, { ok: true, sessoes: sessoes.size });
    if (!chaveConfere(req)) return responder(res, 401, { ok: false, erro: 'Chave inválida.' });

    const m = url.pathname.match(/^\/sessoes\/([^/]+)(\/mensagens)?$/);
    if (!m || !ID_VALIDO.test(m[1])) return responder(res, 404, { ok: false, erro: 'Não encontrado.' });
    const id = m[1].toLowerCase();

    if (m[2]) {
      if (req.method !== 'POST') return responder(res, 405, { ok: false, erro: 'Método não permitido.' });
      const corpo = await lerJson(req);
      const s = sessoes.get(id);
      if (!s) return responder(res, 409, { ok: false, erro: 'O WhatsApp não está conectado.' });
      if (typeof corpo.texto !== 'string' || !corpo.texto.trim()) return responder(res, 400, { ok: false, erro: 'Escreva a mensagem.' });
      try {
        const idMensagem = await s.enviarTexto(corpo.telefone, corpo.texto);
        return responder(res, 200, { ok: true, id: idMensagem });
      } catch (e) {
        return responder(res, e?.status || 502, { ok: false, erro: e?.status ? e.message : 'O WhatsApp não aceitou o envio.' });
      }
    }

    if (req.method === 'GET') {
      const s = sessoes.get(id);
      return responder(res, 200, { ok: true, estado: s ? s.estado() : { status: 'parado', qr: null } });
    }
    if (req.method === 'POST') {
      const corpo = await lerJson(req);
      if (!webhookValido(corpo.webhook)) return responder(res, 400, { ok: false, erro: 'Webhook inválido.' });
      const s = await obterSessao(id);
      s.webhook = corpo.webhook;
      await s.salvarMeta();
      if (['parado', 'expirado', 'desconectado'].includes(s.status) && !s.sock) await s.iniciar();
      // Dá um instante para o primeiro QR Code aparecer.
      for (let i = 0; i < 20 && ['iniciando', 'reconectando'].includes(s.status); i++) {
        await new Promise((ok) => setTimeout(ok, 250));
      }
      return responder(res, 200, { ok: true, estado: s.estado() });
    }
    if (req.method === 'DELETE') {
      const s = sessoes.get(id);
      if (s) await s.encerrar({ sair: true });
      else await rm(pastaDaSessao(id), { recursive: true, force: true });
      sessoes.delete(id);
      return responder(res, 200, { ok: true });
    }
    return responder(res, 405, { ok: false, erro: 'Método não permitido.' });
  } catch (e) {
    log.error(e, 'erro na requisição');
    return responder(res, 500, { ok: false, erro: 'Erro interno da ponte.' });
  }
});

// ---------- Endereço público e aviso ao CRM ----------

let enderecoPublico = PUBLIC_URL || null;

async function avisarCrm() {
  if (!enderecoPublico) return;
  try {
    const r = await fetch(`${CRM_URL}/api/webhooks/whatsapp-ponte`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ponte-chave': CHAVE },
      body: JSON.stringify({ url: enderecoPublico }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) log.warn({ status: r.status }, 'o CRM não aceitou o endereço da ponte');
  } catch (e) {
    log.warn({ err: e?.message }, 'não foi possível avisar o CRM');
  }
}

function abrirTunel() {
  const proc = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORTA}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ler = (dados) => {
    const achado = String(dados).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (achado && achado[0] !== enderecoPublico) {
      enderecoPublico = achado[0];
      log.info({ url: enderecoPublico }, 'túnel aberto');
      // O endereço novo leva alguns segundos para responder.
      setTimeout(avisarCrm, 5_000);
    }
  };
  proc.stdout.on('data', ler);
  proc.stderr.on('data', ler);
  proc.on('exit', (codigo) => {
    log.warn({ codigo }, 'túnel fechou; abrindo de novo em 10 s');
    enderecoPublico = null;
    setTimeout(abrirTunel, 10_000);
  });
  proc.on('error', (e) => log.error({ err: e.message }, 'não foi possível iniciar o cloudflared'));
  process.on('exit', () => proc.kill());
}

servidor.listen(PORTA, PUBLIC_URL ? '0.0.0.0' : '127.0.0.1', async () => {
  log.info({ porta: PORTA }, 'ponte do WhatsApp ligada');
  await restaurar();
  if (PUBLIC_URL) await avisarCrm();
  else abrirTunel();
  setInterval(avisarCrm, 5 * 60_000);
  setInterval(() => {
    for (const s of sessoes.values()) void s.processarFila().catch(() => {});
  }, 60_000);
});

for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, async () => {
    for (const s of sessoes.values()) await s.encerrar({ sair: false }).catch(() => {});
    process.exit(0);
  });
}

// Para os testes automáticos.
export { Sessao, textoDaMensagem };
