// Teste rápido, sem WhatsApp de verdade: confere o texto extraído e o envio ao CRM.
process.env.PUBLIC_URL = 'https://ponte.teste.invalid';
process.env.PORT = '3918';
process.env.PONTE_CHAVE = 'x'.repeat(64);
process.env.CRM_URL = 'https://crm.teste';
process.env.DATA_DIR = (await import('node:os')).tmpdir() + '/ponte-teste-' + process.pid;
process.env.LOG_LEVEL = 'silent';
const { Sessao, textoDaMensagem } = await import('./index.mjs');
const assert = (await import('node:assert/strict')).default;

assert.equal(textoDaMensagem({ conversation: 'Oi' }), 'Oi');
assert.equal(textoDaMensagem({ extendedTextMessage: { text: 'Valor?' } }), 'Valor?');
assert.equal(textoDaMensagem({ ephemeralMessage: { message: { conversation: 'some' } } }), 'some');
assert.equal(textoDaMensagem({ imageMessage: { caption: 'ref' } }), '[Foto] ref');
assert.equal(textoDaMensagem({ audioMessage: {} }), '[Áudio]');
assert.equal(textoDaMensagem({ reactionMessage: { text: '👍' } }), '');

const enviados = [];
globalThis.fetch = async (url, init) => { enviados.push({ url, corpo: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); };
const s = new Sessao('00000000-0000-4000-8000-000000000002');
s.webhook = 'https://crm.teste/api/webhooks/whatsapp?token=t';
s.sock = { signalRepository: { lidMapping: { getPNForLID: async (lid) => (lid === '111@lid' ? '5582999990000:3@s.whatsapp.net' : null) } } };
const base = { messageTimestamp: 1797300000, pushName: 'Ana' };
await s.repassar({ ...base, key: { remoteJid: '5582988887777@s.whatsapp.net', id: 'A1', fromMe: false }, message: { conversation: 'Quero orçamento' } });
await s.repassar({ ...base, key: { remoteJid: '5582988887777@s.whatsapp.net', id: 'A2', fromMe: true }, message: { conversation: 'eu' } });
await s.repassar({ ...base, key: { remoteJid: '1203@g.us', id: 'A3' }, message: { conversation: 'grupo' } });
await s.repassar({ ...base, key: { remoteJid: 'status@broadcast', id: 'A4' }, message: { conversation: 'status' } });
await s.repassar({ ...base, key: { remoteJid: '111@lid', id: 'A5' }, message: { conversation: 'via lid' } });
await s.repassar({ ...base, key: { remoteJid: '222@lid', remoteJidAlt: '5582977776666@s.whatsapp.net', id: 'A6' }, message: { conversation: 'alt' } });
await s.repassar({ ...base, key: { remoteJid: '333@lid', id: 'A7' }, message: { conversation: 'sem número' } });
assert.deepEqual(enviados.map((e) => e.corpo.remoteJid), ['5582988887777@s.whatsapp.net', '5582988887777@s.whatsapp.net', '5582999990000@s.whatsapp.net', '5582977776666@s.whatsapp.net']);
assert.equal(enviados[0].corpo.conversation, 'Quero orçamento');
assert.equal(enviados[0].corpo.pushName, 'Ana');
assert.equal(enviados[0].corpo.message_id, 'A1');
assert.equal(enviados[0].corpo.fromMe, false);
// Resposta mandada pelo celular: vai como sua, sem o seu nome no lugar do nome do cliente.
assert.equal(enviados[1].corpo.fromMe, true);
assert.equal(enviados[1].corpo.pushName, '');
assert.equal(enviados[1].corpo.message_id, 'A2');

// Envio: usa o endereço que o WhatsApp devolve (sem o 9 extra, quando for o caso).
const envios = [];
s.status = 'conectado';
s.sock.onWhatsApp = async (n) => [{ exists: true, jid: n === '5582991662298' ? '558291662298@s.whatsapp.net' : `${n}@s.whatsapp.net` }];
s.sock.sendMessage = async (jid, conteudo) => { envios.push({ jid, conteudo }); return { key: { id: 'MSG1' } }; };
assert.equal(await s.enviarTexto('+55 (82) 99166-2298', 'Olá'), 'MSG1');
assert.deepEqual(envios[0], { jid: '558291662298@s.whatsapp.net', conteudo: { text: 'Olá' } });
s.sock.onWhatsApp = async () => [{ exists: false }];
await assert.rejects(() => s.enviarTexto('5582900000000', 'x'), /não tem WhatsApp/);
// O eco da mensagem que o próprio CRM mandou não volta para o CRM.
enviados.length = 0;
s.sock.onWhatsApp = async (n) => [{ exists: true, jid: `${n}@s.whatsapp.net` }];
await s.enviarTexto('5582988887777', 'Oi');
await s.repassar({ ...base, key: { remoteJid: '5582988887777@s.whatsapp.net', id: 'MSG1', fromMe: true }, message: { conversation: 'Oi' } });
assert.equal(enviados.length, 0);

// CRM fora do ar: a mensagem fica guardada e sai quando ele voltar.
let crmNoAr = false;
globalThis.fetch = async (url, init) => {
  if (!crmNoAr) throw new Error('sem internet');
  enviados.push({ url, corpo: JSON.parse(init.body) });
  return new Response('{}', { status: 200 });
};
const esperaOriginal = globalThis.setTimeout;
globalThis.setTimeout = (fn) => esperaOriginal(fn, 0);
await s.repassar({ ...base, messageTimestamp: Math.floor(Date.now() / 1000), key: { remoteJid: '5582988887777@s.whatsapp.net', id: 'F1' }, message: { conversation: 'guardada' } });
globalThis.setTimeout = esperaOriginal;
assert.equal(s.fila.length, 1);
await s.processarFila();
assert.equal(s.fila.length, 1);
crmNoAr = true;
await s.processarFila();
assert.equal(s.fila.length, 0);
assert.equal(enviados.at(-1).corpo.message_id, 'F1');
// Guardada em disco: volta depois de reiniciar.
s.fila = [{ message_id: 'F2', messageTimestamp: Math.floor(Date.now() / 1000) }];
await s.salvarFila();
const s2 = new Sessao(s.id);
await s2.carregarFila();
assert.equal(s2.fila[0].message_id, 'F2');

s.status = 'qr';
await assert.rejects(() => s.enviarTexto('5582900000000', 'x'), /não está conectado/);
console.log('ok: todos os testes passaram');
process.exit(0);
