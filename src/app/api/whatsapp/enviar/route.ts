import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { conexaoDoUsuario, GRAPH_VERSION, marcarErroConexao } from '@/lib/whatsapp-conexao';
import { chamarPonte, estadoDaPonte, PonteIndisponivel, ponteConfigurada } from '@/lib/whatsapp-ponte';
import type { SupabaseClient } from '@supabase/supabase-js';

// Envia uma mensagem de texto pela API oficial do WhatsApp (Cloud API da Meta)
// usando o WhatsApp da conta logada, e guarda a mensagem em conversas_whatsapp.

const headersNoCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: headersNoCache });
}

async function usuarioLogado() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

// WhatsApp por QR Code conectado nesta conta? Então o envio passa por ele.
async function qrConectado(admin: SupabaseClient, userId: string) {
  if (!ponteConfigurada()) return false;
  try {
    const dados = await chamarPonte(admin, `/sessoes/${userId}`);
    return estadoDaPonte(dados.estado).status === 'conectado';
  } catch {
    return false;
  }
}

export async function GET() {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada.' }, 401);
  const admin = createAdminClient();
  if (await qrConectado(admin, user.id)) return json({ ok: true, configurado: true, via: 'qr' });
  const conexao = await conexaoDoUsuario(admin, user.id);
  return json({ ok: true, configurado: Boolean(conexao?.token), numero: conexao?.numeroExibicao || null });
}

// Mesmo formato da função normalizar_telefone do banco.
function telefoneNormalizado(telefone: string) {
  let d = (telefone || '').replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`;
  if (d.length > 11) d = d.slice(-11);
  return d;
}

function mensagemDeErroMeta(codigo: number | undefined, mensagem: string) {
  if (codigo === 131047 || /24 hours|re-engagement/i.test(mensagem)) {
    return 'Passaram mais de 24 horas desde a última mensagem do cliente. Pelo WhatsApp oficial, agora só é possível enviar um modelo aprovado pela Meta. Use "Abrir no WhatsApp" para responder pelo celular.';
  }
  if (codigo === 190) return 'O token do WhatsApp expirou ou é inválido. Gere um novo no painel da Meta.';
  return mensagem || 'O WhatsApp recusou o envio.';
}

export async function POST(request: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);

  const admin = createAdminClient();
  const conexao = await conexaoDoUsuario(admin, user.id);
  const config = conexao?.token ? { token: conexao.token, phoneNumberId: conexao.phoneNumberId } : null;
  const viaQr = await qrConectado(admin, user.id);
  if (!config && !viaQr) {
    return json({
      ok: false,
      configurado: false,
      error: 'O envio pelo CRM ainda não está configurado. Use "Abrir no WhatsApp".',
    }, 503);
  }

  let body: { telefone?: unknown; mensagem?: unknown; lead_id?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }

  let telefone = typeof body.telefone === 'string' ? body.telefone.replace(/\D/g, '') : '';
  // Número salvo sem o código do país (ex.: "82 99144-1871"): assume Brasil.
  if (telefone.length === 10 || telefone.length === 11) telefone = `55${telefone}`;
  const mensagem = typeof body.mensagem === 'string' ? body.mensagem.trim() : '';
  let leadId = typeof body.lead_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.lead_id) ? body.lead_id : null;
  if (telefone.length < 10 || telefone.length > 15) return json({ ok: false, error: 'Telefone inválido.' }, 400);
  if (!mensagem) return json({ ok: false, error: 'Escreva a mensagem.' }, 400);
  if (mensagem.length > 4096) return json({ ok: false, error: 'A mensagem passou de 4096 caracteres.' }, 400);

  // O orçamento precisa ser do usuário logado.
  if (leadId) {
    const { data: lead } = await admin
      .from('orcamentos_leads')
      .select('id')
      .eq('id', leadId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!lead) return json({ ok: false, error: 'Orçamento não encontrado.' }, 404);
  } else {
    // Conversa aberta sem orçamento: liga a mensagem ao orçamento do mesmo telefone, se houver.
    const { data: doTelefone } = await admin
      .from('orcamentos_leads')
      .select('id')
      .eq('user_id', user.id)
      .eq('telefone_normalizado', telefoneNormalizado(telefone))
      .order('updated_at', { ascending: false })
      .limit(1);
    leadId = typeof doTelefone?.[0]?.id === 'string' ? doTelefone[0].id : null;
  }

  let providerId: string | null = null;
  let erro: string | null = null;
  if (viaQr) {
    try {
      const dados = await chamarPonte(admin, `/sessoes/${user.id}/mensagens`, {
        method: 'POST',
        body: { telefone, texto: mensagem },
      });
      providerId = typeof dados.id === 'string' ? dados.id : null;
    } catch (falha) {
      erro = falha instanceof PonteIndisponivel ? falha.message : 'Não foi possível enviar pelo WhatsApp agora. Tente de novo.';
      if (!(falha instanceof PonteIndisponivel)) console.error('Falha ao enviar pelo WhatsApp por QR Code.', falha);
    }
  } else if (config) {
    try {
      const resposta = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${config.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: telefone,
          type: 'text',
          text: { preview_url: false, body: mensagem },
        }),
      });
      const dados = (await resposta.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { code?: number; message?: string };
      };
      if (resposta.ok) {
        providerId = dados.messages?.[0]?.id || null;
      } else {
        erro = mensagemDeErroMeta(dados.error?.code, dados.error?.message || '');
        // Token recusado: a conexão salva fica marcada para a pessoa reconectar.
        if (dados.error?.code === 190 && conexao && conexao.origem !== 'ambiente') {
          await marcarErroConexao(admin, user.id, erro);
        }
      }
    } catch (falha) {
      console.error('Falha de rede ao enviar mensagem do WhatsApp.', falha);
      erro = 'Não foi possível falar com o WhatsApp agora. Tente de novo.';
    }
  }

  const { data: registro, error: erroRegistro } = await admin
    .from('conversas_whatsapp')
    .insert({
      user_id: user.id,
      lead_id: leadId,
      provider_message_id: providerId,
      cliente_telefone: telefone,
      mensagem,
      direcao: 'saida',
      status_envio: erro ? 'falhou' : 'enviada',
      erro_envio: erro,
      lida_em: new Date().toISOString(),
      payload: { provider: viaQr ? 'whatsapp-qr' : 'whatsapp-cloud', enviado_pelo_crm: true },
    })
    .select('*')
    .single();
  if (erroRegistro) console.error('Mensagem enviada, mas não foi registrada no CRM.', erroRegistro.message);

  if (erro) return json({ ok: false, error: erro, mensagem: registro ?? null }, 502);
  // Respondeu: as mensagens do cliente nesta conversa deixam de contar como não lidas.
  if (leadId) {
    await admin
      .from('conversas_whatsapp')
      .update({ lida_em: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('lead_id', leadId)
      .eq('direcao', 'entrada')
      .is('lida_em', null);
  }
  return json({ ok: true, mensagem: registro ?? null });
}
