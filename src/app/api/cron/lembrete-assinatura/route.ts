import type { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { chamarPonte, estadoDaPonte, PonteIndisponivel, ponteConfigurada } from '@/lib/whatsapp-ponte';
import { mensagemLembreteAssinatura, whatsappInternacional } from '@/lib/envio-contrato';

// Roda uma vez por dia às 9h de Maceió (vercel.json).
// Só para os contratos em que o dono ligou o sininho "Lembrete" (lembrete_ativo), aguardando
// assinatura e com o evento ainda por vir. No máximo 2 lembretes pelo WhatsApp do QR Code:
// o 1º na manhã seguinte à escolha (ou 2 dias depois do envio do link, se ele foi mandado agora),
// o 2º 3 dias depois do 1º. Se o WhatsApp da conta não estiver conectado, pula e tenta amanhã.

export const maxDuration = 60;

const DIA = 86_400_000;
const MAX_POR_CONTA = 5;

type Contrato = {
  id: string;
  user_id: string;
  numero_contrato: string | null;
  token_assinatura: string | null;
  data_evento: string | null;
  link_enviado_em: string | null;
  lembrete_ativado_em: string | null;
  lembrete_assinatura_qtd: number | null;
  lembrete_assinatura_em: string | null;
  cliente_id: string | null;
  clientes: { nome: string | null; whatsapp: string | null } | null;
};

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

const hora = 60 * 60 * 1000;
const tempo = (valor: string | null) => (valor ? new Date(valor).getTime() : NaN);

function devido(contrato: Contrato, agora: number) {
  const qtd = contrato.lembrete_assinatura_qtd || 0;
  if (qtd >= 2) return false;
  if (qtd === 1) {
    const ultimo = tempo(contrato.lembrete_assinatura_em);
    return Number.isFinite(ultimo) && agora >= ultimo + 3 * DIA - hora;
  }
  const ativado = tempo(contrato.lembrete_ativado_em);
  if (!Number.isFinite(ativado)) return false;
  let quando = ativado + 12 * hora; // na manhã seguinte à escolha
  const enviado = tempo(contrato.link_enviado_em);
  if (Number.isFinite(enviado)) quando = Math.max(quando, enviado + 2 * DIA - hora);
  return agora >= quando;
}

export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get('authorization') !== `Bearer ${segredo}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  if (!ponteConfigurada()) return Response.json({ ok: true, enviados: 0, motivo: 'WhatsApp por QR Code desligado no servidor' });

  const site = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, '');
  const admin = createAdminClient();
  const { data: marcados, error: erroContas } = await admin
    .from('contratos')
    .select('user_id')
    .eq('lembrete_ativo', true)
    .in('status', ['aguardando_assinatura', 'pendente'])
    .limit(1000);
  if (erroContas) return Response.json({ ok: false, erro: 'colunas do lembrete ainda não existem' }, { status: 500 });
  const contas = [...new Set((marcados || []).map((linha) => String(linha.user_id)))].map((user_id) => ({ user_id }));

  const agora = Date.now();
  const hoje = new Date(agora - 3 * 60 * 60 * 1000).toISOString().slice(0, 10); // data de hoje em Maceió
  const resumo: Array<{ conta: string; enviados: number; pulou?: string }> = [];

  for (const conta of contas || []) {
    const userId = String(conta.user_id);
    const { data: lista } = await admin
      .from('contratos')
      .select('id, user_id, numero_contrato, token_assinatura, data_evento, link_enviado_em, lembrete_ativado_em, lembrete_assinatura_qtd, lembrete_assinatura_em, cliente_id, clientes(nome, whatsapp)')
      .eq('user_id', userId)
      .in('status', ['aguardando_assinatura', 'pendente'])
      .eq('lembrete_ativo', true)
      .lt('lembrete_assinatura_qtd', 2)
      .order('lembrete_ativado_em', { ascending: true })
      .limit(50);
    const pendentes = ((lista || []) as unknown as Contrato[])
      .filter((c) => c.token_assinatura && (!c.data_evento || c.data_evento >= hoje) && devido(c, agora))
      .slice(0, MAX_POR_CONTA);
    if (!pendentes.length) continue;

    // O WhatsApp por QR Code desta conta precisa estar conectado agora.
    try {
      const sessao = await chamarPonte(admin, `/sessoes/${userId}`);
      if (estadoDaPonte(sessao.estado).status !== 'conectado') { resumo.push({ conta: userId, enviados: 0, pulou: 'whatsapp desconectado' }); continue; }
    } catch {
      resumo.push({ conta: userId, enviados: 0, pulou: 'servidor do whatsapp desligado' });
      continue;
    }

    let enviados = 0;
    for (const contrato of pendentes) {
      const telefone = whatsappInternacional(contrato.clientes?.whatsapp);
      if (!telefone) continue;
      const qtd = contrato.lembrete_assinatura_qtd || 0;
      const link = `${site}/fechar/${contrato.token_assinatura}`;
      const mensagem = mensagemLembreteAssinatura(qtd + 1, contrato.clientes?.nome, link, contrato.numero_contrato);
      let providerId: string | null = null;
      let erro: string | null = null;
      try {
        const dados = await chamarPonte(admin, `/sessoes/${userId}/mensagens`, { method: 'POST', body: { telefone, texto: mensagem } });
        providerId = typeof dados.id === 'string' ? dados.id : null;
      } catch (falha) {
        erro = falha instanceof PonteIndisponivel ? falha.message : 'Falha ao enviar o lembrete.';
      }
      await admin.from('conversas_whatsapp').insert({
        user_id: userId,
        provider_message_id: providerId,
        cliente_telefone: telefone,
        mensagem,
        direcao: 'saida',
        status_envio: erro ? 'falhou' : 'enviada',
        erro_envio: erro,
        lida_em: new Date().toISOString(),
        payload: { provider: 'whatsapp-qr', enviado_pelo_crm: true, automatico: 'lembrete_assinatura', contrato_id: contrato.id },
      });
      if (erro) break; // WhatsApp caiu no meio: para por hoje e tenta amanhã.
      await admin
        .from('contratos')
        .update({ lembrete_assinatura_qtd: qtd + 1, lembrete_assinatura_em: new Date().toISOString() })
        .eq('id', contrato.id)
        .eq('user_id', userId);
      enviados += 1;
      // Intervalo entre mensagens, para não parecer disparo em massa.
      await esperar(3000 + Math.floor(Math.random() * 3000));
    }
    resumo.push({ conta: userId, enviados });
  }

  return Response.json({ ok: true, resumo });
}
