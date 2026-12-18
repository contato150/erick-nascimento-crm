import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { googleCalendarRequest, readGoogleResponse } from '@/lib/google-calendar';
import { chamarPonte, PonteIndisponivel, ponteConfigurada } from '@/lib/whatsapp-ponte';
import { whatsappInternacional } from '@/lib/envio-contrato';
import { enviarPushAoUsuario } from '@/lib/push';

// Lembretes da agenda no celular, parecido com o Google Agenda:
// - "Daqui a 1 hora você tem ..." antes de cada compromisso com horário (antecedências escolhidas);
// - resumo da manhã ("Hoje você tem ...") e da noite ("Amanhã você tem ...").
// Sai pelo WhatsApp conectado por QR Code para o número escolhido pela conta e, junto,
// como aviso do CRM no celular (push). Roda a cada ~5 min, chamado quando a ponte do
// WhatsApp dá sinal de vida (ela avisa o CRM a cada 5 minutos) ou pelo cron.

export type ConfigLembretes = {
  user_id: string;
  ativo: boolean;
  telefone: string | null;
  antecedencias: number[];
  resumo_noite: boolean;
  hora_noite: number;
  resumo_manha: boolean;
  hora_manha: number;
  fuso: string;
};

export const ANTECEDENCIAS_POSSIVEIS = [15, 30, 60, 120, 180, 1440] as const;

export const CONFIG_PADRAO: Omit<ConfigLembretes, 'user_id'> = {
  ativo: false,
  telefone: null,
  antecedencias: [120, 60],
  resumo_noite: true,
  hora_noite: 20,
  resumo_manha: true,
  hora_manha: 7,
  fuso: 'America/Maceio',
};

type Compromisso = {
  chave: string;
  titulo: string;
  diaInteiro: boolean;
  inicio: number; // ms (dia inteiro: meia-noite local aproximada, só para ordenar)
  data: string; // AAAA-MM-DD no fuso da conta
  hora: string; // HH:MM ('' para dia inteiro)
  local: string;
};

const MIN = 60_000;

function fusoValido(fuso: string) {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

/** Data (AAAA-MM-DD), hora (0-23) e HH:MM de um instante, no fuso da conta. */
function partesLocais(ms: number, fuso: string) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]),
  );
  return { data: `${partes.year}-${partes.month}-${partes.day}`, hora: Number(partes.hour), hhmm: `${partes.hour}:${partes.minute}` };
}

function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function diaDaSemana(data: string) {
  const d = new Date(`${data}T12:00:00Z`);
  const nome = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(d);
  return `${nome}, ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

export function rotuloAntecedencia(minutos: number) {
  if (minutos >= 1440 && minutos % 1440 === 0) return minutos === 1440 ? '1 dia' : `${minutos / 1440} dias`;
  if (minutos >= 60 && minutos % 60 === 0) return minutos === 60 ? '1 hora' : `${minutos / 60} horas`;
  return `${minutos} minutos`;
}

function tempoAte(minutos: number) {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

export function normalizarConfig(linha: Partial<ConfigLembretes> | null | undefined, userId: string): ConfigLembretes {
  const antecedencias = Array.isArray(linha?.antecedencias)
    ? [...new Set(linha.antecedencias.map(Number).filter((n) => (ANTECEDENCIAS_POSSIVEIS as readonly number[]).includes(n)))]
    : CONFIG_PADRAO.antecedencias;
  const hora = (v: unknown, padrao: number) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 23 ? Number(v) : padrao);
  return {
    user_id: userId,
    ativo: Boolean(linha?.ativo),
    telefone: typeof linha?.telefone === 'string' && linha.telefone.trim() ? linha.telefone.trim() : null,
    antecedencias,
    resumo_noite: linha?.resumo_noite ?? CONFIG_PADRAO.resumo_noite,
    hora_noite: hora(linha?.hora_noite, CONFIG_PADRAO.hora_noite),
    resumo_manha: linha?.resumo_manha ?? CONFIG_PADRAO.resumo_manha,
    hora_manha: hora(linha?.hora_manha, CONFIG_PADRAO.hora_manha),
    fuso: typeof linha?.fuso === 'string' && fusoValido(linha.fuso) ? linha.fuso : CONFIG_PADRAO.fuso,
  };
}

// ---------- Leitura dos compromissos ----------

const CALENDARIOS_IGNORADOS = /#holiday@group\.v\.calendar\.google\.com$|#contacts@group\.v\.calendar\.google\.com$|addressbook#/;

async function compromissosDoGoogle(admin: SupabaseClient, userId: string, de: number, ate: number, fuso: string): Promise<Compromisso[] | null> {
  // O cliente admin serve aqui: a leitura e a renovação dos tokens já usam a tabela só do servidor.
  const cliente = admin as unknown as Parameters<typeof googleCalendarRequest>[0];
  const lista = await googleCalendarRequest(cliente, userId, 'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=250');
  if (!lista) return null; // Google não conectado
  const corpoLista = await readGoogleResponse(lista);
  let calendarios: string[] = ['primary'];
  if (lista.ok && Array.isArray(corpoLista.items)) {
    calendarios = (corpoLista.items as Array<Record<string, unknown>>)
      .filter((c) => c.selected !== false && typeof c.id === 'string' && !CALENDARIOS_IGNORADOS.test(String(c.id)))
      .map((c) => String(c.id));
    if (!calendarios.length) calendarios = ['primary'];
  }

  const resultado: Compromisso[] = [];
  const vistos = new Set<string>();
  await Promise.allSettled(calendarios.map(async (calendario) => {
    const params = new URLSearchParams({
      timeMin: new Date(de).toISOString(),
      timeMax: new Date(ate).toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      showDeleted: 'false',
      maxResults: '250',
    });
    const resposta = await googleCalendarRequest(cliente, userId, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendario)}/events?${params}`);
    if (!resposta?.ok) return;
    const corpo = await readGoogleResponse(resposta);
    for (const ev of (Array.isArray(corpo.items) ? corpo.items : []) as Array<Record<string, unknown>>) {
      if (ev.status === 'cancelled' || typeof ev.id !== 'string') continue;
      const eu = Array.isArray(ev.attendees) ? (ev.attendees as Array<Record<string, unknown>>).find((a) => a.self) : null;
      if (eu?.responseStatus === 'declined') continue;
      const inicio = (ev.start || {}) as { dateTime?: string; date?: string };
      const id = String(ev.iCalUID || ev.id);
      const chaveInicio = inicio.dateTime || inicio.date || '';
      if (vistos.has(`${id}|${chaveInicio}`)) continue; // mesmo evento em dois calendários
      vistos.add(`${id}|${chaveInicio}`);
      const titulo = typeof ev.summary === 'string' && ev.summary.trim() ? ev.summary.trim() : '(sem título)';
      const local = typeof ev.location === 'string' ? ev.location.trim() : '';
      if (inicio.dateTime) {
        const ms = new Date(inicio.dateTime).getTime();
        if (!Number.isFinite(ms)) continue;
        const p = partesLocais(ms, fuso);
        resultado.push({ chave: `g:${ev.id}:${ms}`, titulo, diaInteiro: false, inicio: ms, data: p.data, hora: p.hhmm, local });
      } else if (inicio.date) {
        const fim = ((ev.end || {}) as { date?: string }).date || somarDias(inicio.date, 1);
        // Evento de dia inteiro que dura vários dias aparece em cada dia.
        for (let d = inicio.date; d < fim; d = somarDias(d, 1)) {
          resultado.push({ chave: `g:${ev.id}:${d}`, titulo, diaInteiro: true, inicio: new Date(`${d}T00:00:00Z`).getTime(), data: d, hora: '', local });
          if (resultado.length > 2000) break;
        }
      }
    }
  }));
  return resultado;
}

async function compromissosDoCrm(admin: SupabaseClient, userId: string, de: number, ate: number, fuso: string, soSemGoogle: boolean): Promise<Compromisso[]> {
  let consulta = admin
    .from('agendamentos')
    .select('id, titulo, data_inicio, localizacao, status, google_event_id')
    .eq('user_id', userId)
    .neq('status', 'cancelado')
    .gte('data_inicio', new Date(de).toISOString())
    .lte('data_inicio', new Date(ate).toISOString())
    .limit(300);
  if (soSemGoogle) consulta = consulta.is('google_event_id', null);
  const { data } = await consulta;
  return ((data || []) as Array<Record<string, unknown>>).flatMap((a) => {
    const ms = new Date(String(a.data_inicio)).getTime();
    if (!Number.isFinite(ms)) return [];
    const p = partesLocais(ms, fuso);
    return [{
      chave: `c:${a.id}:${ms}`,
      titulo: String(a.titulo || 'Compromisso'),
      diaInteiro: false,
      inicio: ms,
      data: p.data,
      hora: p.hhmm,
      local: typeof a.localizacao === 'string' ? a.localizacao.trim() : '',
    }];
  });
}

export async function compromissosDaConta(admin: SupabaseClient, config: ConfigLembretes, agora: number) {
  const hoje = partesLocais(agora, config.fuso).data;
  const de = new Date(`${hoje}T00:00:00Z`).getTime() - 14 * 60 * MIN; // folga para qualquer fuso
  const ate = new Date(`${somarDias(hoje, 2)}T00:00:00Z`).getTime() + 14 * 60 * MIN;
  let google: Compromisso[] | null = null;
  try {
    google = await compromissosDoGoogle(admin, config.user_id, de, ate, config.fuso);
  } catch {
    google = null;
  }
  // Com o Google conectado, os agendamentos do CRM já estão lá; somam-se só os que não foram para o Google.
  const crm = await compromissosDoCrm(admin, config.user_id, de, ate, config.fuso, google !== null);
  return { hoje, compromissos: [...(google || []), ...crm].sort((a, b) => a.inicio - b.inicio) };
}

// ---------- Textos ----------

function linhaDoDia(c: Compromisso) {
  return c.diaInteiro ? `• Dia todo: ${c.titulo}` : `• ${c.hora} ${c.titulo}${c.local ? ` (${c.local})` : ''}`;
}

export function textoResumo(quando: 'hoje' | 'amanha', data: string, lista: Compromisso[]) {
  const comHora = lista.filter((c) => !c.diaInteiro);
  const diaTodo = lista.filter((c) => c.diaInteiro);
  const ordenada = [...comHora, ...diaTodo];
  const qtd = comHora.length;
  const cabeca = quando === 'hoje' ? `☀️ Bom dia! Hoje (${diaDaSemana(data)})` : `🌙 Amanhã (${diaDaSemana(data)})`;
  const titulo = quando === 'hoje' ? 'Sua agenda de hoje' : 'Sua agenda de amanhã';
  const resumo = qtd === 0
    ? `${cabeca} você não tem compromissos com horário.`
    : `${cabeca} você tem ${qtd} ${qtd === 1 ? 'compromisso' : 'compromissos'}:`;
  const primeiro = comHora[0];
  const dica = quando === 'amanha' && primeiro ? `\n\nO primeiro é às ${primeiro.hora}. Bom descanso!` : '';
  return {
    titulo,
    texto: `${resumo}\n${ordenada.map(linhaDoDia).join('\n')}${dica}`.trim(),
    curto: qtd === 0 ? 'Nenhum compromisso com horário.' : ordenada.slice(0, 3).map((c) => (c.diaInteiro ? c.titulo : `${c.hora} ${c.titulo}`)).join(' · '),
  };
}

export function textoAntecedencia(c: Compromisso, antecedencia: number, minutosAte: number, hoje = '') {
  const dia = c.data === hoje ? 'hoje' : 'amanhã';
  const titulo = antecedencia >= 1440 ? `${dia === 'hoje' ? 'Hoje' : 'Amanhã'} às ${c.hora}: ${c.titulo}` : `Daqui a ${rotuloAntecedencia(antecedencia)}: ${c.titulo}`;
  const mapa = c.local ? `\n📍 ${c.local}\nhttps://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.local)}` : '';
  const texto = antecedencia >= 1440
    ? `🗓️ Lembrete: ${dia} às ${c.hora} você tem *${c.titulo}*.${mapa}`
    : `⏰ Daqui a ${tempoAte(minutosAte)} você tem *${c.titulo}* (começa às ${c.hora}).${mapa}`;
  return { titulo, texto, curto: `Começa às ${c.hora}${c.local ? ` · ${c.local}` : ''}` };
}

// ---------- Envio ----------

type Aviso = { chave: string; titulo: string; texto: string; curto: string };

async function enviarAviso(admin: SupabaseClient, config: ConfigLembretes, aviso: Aviso) {
  // Reserva a chave antes de mandar: se duas rodadas coincidirem, só uma envia.
  const { error: conflito } = await admin.from('lembretes_agenda_enviados').insert({
    user_id: config.user_id, chave: aviso.chave, titulo: aviso.titulo, corpo: aviso.curto, canal: 'enviando',
  });
  if (conflito) return { enviado: false, motivo: 'ja_enviado' as const };

  const canais: string[] = [];
  let erroWhatsapp: string | null = null;
  const telefone = whatsappInternacional(config.telefone);
  if (telefone && ponteConfigurada()) {
    try {
      await chamarPonte(admin, `/sessoes/${config.user_id}/mensagens`, { method: 'POST', body: { telefone, texto: aviso.texto } });
      canais.push('whatsapp');
    } catch (falha) {
      erroWhatsapp = falha instanceof PonteIndisponivel ? falha.message : 'Falha ao enviar pelo WhatsApp.';
    }
  } else {
    erroWhatsapp = telefone ? 'WhatsApp por QR Code desligado no servidor.' : 'Nenhum número para receber.';
  }
  try {
    const { enviados } = await enviarPushAoUsuario(admin, config.user_id);
    if (enviados > 0) canais.push('push');
  } catch { /* sem push */ }

  if (!canais.length) {
    // Nada saiu: libera para tentar de novo na próxima rodada.
    await admin.from('lembretes_agenda_enviados').delete().eq('user_id', config.user_id).eq('chave', aviso.chave);
    return { enviado: false, motivo: 'falhou' as const, erro: erroWhatsapp };
  }
  await admin.from('lembretes_agenda_enviados').update({ canal: canais.join('+') }).eq('user_id', config.user_id).eq('chave', aviso.chave);
  return { enviado: true, canais, erro: erroWhatsapp };
}

/** Decide o que está na hora de avisar para uma conta e envia. */
export async function processarConta(admin: SupabaseClient, config: ConfigLembretes, agora = Date.now()) {
  const { hoje, compromissos } = await compromissosDaConta(admin, config, agora);
  const avisos: Aviso[] = [];
  const horaLocal = partesLocais(agora, config.fuso).hora;
  const amanha = somarDias(hoje, 1);

  // Antecedências: manda só a menor que já venceu (se a rodada atrasar, não chegam duas de uma vez).
  const antecedencias = [...config.antecedencias].sort((a, b) => a - b);
  for (const c of compromissos) {
    if (c.diaInteiro || c.inicio <= agora) continue;
    const minutosAte = Math.round((c.inicio - agora) / MIN);
    if (minutosAte < 1) continue;
    const vencida = antecedencias.find((n) => minutosAte <= n);
    if (vencida === undefined) continue;
    // O de 1 dia não faz sentido se já está a menos de 3 horas (os outros cobrem).
    if (vencida >= 1440 && minutosAte < 180) continue;
    avisos.push({ chave: `antes:${vencida}:${c.chave}`, ...textoAntecedencia(c, vencida, minutosAte, hoje) });
  }

  // Resumo da manhã: entre a hora escolhida e 4 horas depois.
  if (config.resumo_manha && horaLocal >= config.hora_manha && horaLocal < config.hora_manha + 4) {
    const doDia = compromissos.filter((c) => c.data === hoje && (c.diaInteiro || c.inicio > agora));
    if (doDia.some((c) => !c.diaInteiro)) avisos.push({ chave: `manha:${hoje}`, ...textoResumo('hoje', hoje, doDia) });
  }
  // Resumo da noite: da hora escolhida até o fim do dia.
  if (config.resumo_noite && horaLocal >= config.hora_noite) {
    const doDia = compromissos.filter((c) => c.data === amanha);
    if (doDia.some((c) => !c.diaInteiro)) avisos.push({ chave: `noite:${amanha}`, ...textoResumo('amanha', amanha, doDia) });
  }

  const resultados = [];
  for (const aviso of avisos.slice(0, 6)) {
    resultados.push({ chave: aviso.chave, ...(await enviarAviso(admin, config, aviso)) });
  }
  return resultados.filter((r) => r.motivo !== 'ja_enviado');
}

let ultimaRodada = 0;

/** Passa por todas as contas com lembretes ligados. */
export async function processarLembretesAgenda(admin: SupabaseClient, { forcar = false } = {}) {
  const agora = Date.now();
  if (!forcar && agora - ultimaRodada < 3 * MIN) return { contas: 0, enviados: 0, pulou: 'rodou há pouco' };
  ultimaRodada = agora;
  const { data, error } = await admin.from('lembretes_agenda').select('*').eq('ativo', true).limit(500);
  if (error) return { contas: 0, enviados: 0, erro: 'tabela lembretes_agenda ainda não existe' };
  let enviados = 0;
  for (const linha of (data || []) as Array<Partial<ConfigLembretes> & { user_id: string }>) {
    try {
      const r = await processarConta(admin, normalizarConfig(linha, linha.user_id), agora);
      enviados += r.filter((x) => x.enviado).length;
    } catch (falha) {
      console.warn('[lembretes-agenda] conta falhou', linha.user_id.slice(0, 8), falha instanceof Error ? falha.message : falha);
    }
  }
  return { contas: data?.length || 0, enviados };
}

/** Mensagem de teste com a agenda real de hoje/amanhã (não marca nada como enviado). */
export async function enviarTeste(admin: SupabaseClient, config: ConfigLembretes) {
  const agora = Date.now();
  const { hoje, compromissos } = await compromissosDaConta(admin, config, agora);
  const proximo = compromissos.find((c) => !c.diaInteiro && c.inicio > agora);
  const amanha = somarDias(hoje, 1);
  const deAmanha = compromissos.filter((c) => c.data === amanha);
  const partes = ['✅ Teste dos lembretes da agenda do CRM. É assim que os avisos vão chegar:'];
  if (proximo) partes.push(textoAntecedencia(proximo, 60, Math.round((proximo.inicio - agora) / MIN), hoje).texto);
  partes.push(textoResumo('amanha', amanha, deAmanha).texto);
  const texto = partes.join('\n\n');
  const resultado: { whatsapp: boolean; push: boolean; erro: string | null } = { whatsapp: false, push: false, erro: null };
  const telefone = whatsappInternacional(config.telefone);
  if (!telefone) resultado.erro = 'Informe o número que vai receber os lembretes.';
  else if (!ponteConfigurada()) resultado.erro = 'O WhatsApp por QR Code não está ligado no servidor.';
  else {
    try {
      await chamarPonte(admin, `/sessoes/${config.user_id}/mensagens`, { method: 'POST', body: { telefone, texto } });
      resultado.whatsapp = true;
    } catch (falha) {
      resultado.erro = falha instanceof PonteIndisponivel ? falha.message : 'Falha ao enviar pelo WhatsApp.';
    }
  }
  await admin.from('lembretes_agenda_enviados').upsert(
    { user_id: config.user_id, chave: `teste:${agora}`, titulo: 'Teste dos lembretes da agenda', corpo: 'Se você viu isto, o aviso no celular está funcionando.', canal: 'teste' },
    { onConflict: 'user_id,chave' },
  );
  try {
    resultado.push = (await enviarPushAoUsuario(admin, config.user_id)).enviados > 0;
  } catch { /* sem push */ }
  return resultado;
}
