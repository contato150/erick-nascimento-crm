import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import { readIntegrationPayload, WebhookPayloadError } from '@/lib/integration-webhook-payload';

// Página pública /aprovar-conteudo/[token]: o cliente vê os posts, comenta e aprova.
// Usa service role, mas só depois de validar o token e a validade do link.

const semCache = { 'Cache-Control': 'no-store' };
const TOKEN = /^[a-f0-9]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ETAPAS_FECHADAS = ['agendado', 'postado', 'arquivado'];
const RESPOSTAS = ['aprovado', 'ajustes', 'reprovado'] as const;
type Resposta = (typeof RESPOSTAS)[number];
/** Para onde o post vai quando o cliente responde. */
const ETAPA_DA_RESPOSTA: Record<Resposta, string> = { aprovado: 'aprovado', ajustes: 'producao', reprovado: 'pauta' };

interface LinkLinha { id: string; user_id: string; perfil_id: string | null; item_ids: string[] | null; expira_em: string }

function falha(mensagem: string, status: number) {
  return NextResponse.json({ ok: false, error: mensagem }, { status, headers: semCache });
}

function texto(valor: unknown, max: number) {
  return typeof valor === 'string' ? valor.trim().slice(0, max) : '';
}

type Admin = ReturnType<typeof createAdminClient>;

async function validarLink(admin: Admin, token: string): Promise<LinkLinha | NextResponse> {
  if (!TOKEN.test(token)) return falha('Link inválido.', 400);
  const { data, error } = await admin.from('conteudo_aprovacao_links').select('id, user_id, perfil_id, item_ids, expira_em').eq('token', token).maybeSingle();
  if (error) {
    console.error('[conteudo/aprovacao] falha ao ler link', error.message);
    return falha('Não foi possível abrir agora. Tente de novo em instantes.', 500);
  }
  if (!data) return falha('Este link não existe ou foi desativado. Peça um novo a quem te enviou.', 404);
  const link = data as LinkLinha;
  if (new Date(link.expira_em).getTime() < Date.now()) return falha('Este link expirou. Peça um novo a quem te enviou.', 410);
  return link;
}

export async function GET(req: NextRequest) {
  try {
    const admin = createAdminClient();
    const link = await validarLink(admin, req.nextUrl.searchParams.get('token') || '');
    if (link instanceof NextResponse) return link;
    const ids = (link.item_ids || []).filter((id) => UUID.test(id));

    const [perfilRes, itensRes, configRes] = await Promise.all([
      link.perfil_id ? admin.from('conteudo_perfis').select('nome, arroba, rede, cor').eq('id', link.perfil_id).eq('user_id', link.user_id).maybeSingle() : Promise.resolve({ data: null }),
      ids.length
        ? admin.from('conteudo_itens')
          .select('id, titulo, legenda, formato, etapa, data_publicacao, hora, aprovacao_status, aprovacao_nome, aprovacao_respondida_em')
          .in('id', ids).eq('user_id', link.user_id).neq('etapa', 'arquivado')
        : Promise.resolve({ data: [] }),
      admin.from('configuracoes_usuario').select('nome_produtora, nome_estudio').eq('user_id', link.user_id).maybeSingle(),
    ]);
    const itens = ((itensRes.data || []) as Array<Record<string, unknown> & { id: string }>)
      .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    const idsValidos = itens.map((i) => i.id);

    const [arquivosRes, comentariosRes] = idsValidos.length
      ? await Promise.all([
        admin.from('conteudo_arquivos').select('id, item_id, storage_path, nome, tipo, ordem').in('item_id', idsValidos).order('ordem', { ascending: true }),
        admin.from('conteudo_comentarios').select('id, item_id, arquivo_id, autor, nome_autor, texto, criado_em').in('item_id', idsValidos).order('criado_em', { ascending: true }).limit(1000),
      ])
      : [{ data: [] }, { data: [] }];

    const arquivos = (arquivosRes.data || []) as Array<{ id: string; item_id: string; storage_path: string; nome: string; tipo: string; ordem: number }>;
    const caminhos = arquivos.map((a) => a.storage_path);
    const urls: Record<string, string> = {};
    for (let i = 0; i < caminhos.length; i += 100) {
      const { data } = await admin.storage.from('conteudo').createSignedUrls(caminhos.slice(i, i + 100), 60 * 60 * 3);
      for (const assinado of data || []) if (assinado.path && assinado.signedUrl) urls[assinado.path] = assinado.signedUrl;
    }

    const config = configRes.data as { nome_produtora?: string | null; nome_estudio?: string | null } | null;
    return NextResponse.json({
      ok: true,
      responsavel: config?.nome_produtora || config?.nome_estudio || '',
      perfil: perfilRes.data || null,
      expira_em: link.expira_em,
      itens: itens.map((item) => ({
        ...item,
        bloqueado: ETAPAS_FECHADAS.includes(String(item.etapa)),
        arquivos: arquivos.filter((a) => a.item_id === item.id).map((a) => ({ id: a.id, nome: a.nome, tipo: a.tipo, url: urls[a.storage_path] || '' })),
      })),
      comentarios: comentariosRes.data || [],
    }, { headers: semCache });
  } catch (erro) {
    return falha(erro instanceof SupabaseAdminConfigurationError ? erro.message : 'Não foi possível abrir agora.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    let payload: unknown;
    try {
      ({ payload } = await readIntegrationPayload(req, 20_000));
    } catch (erro) {
      if (erro instanceof WebhookPayloadError) return falha(erro.message, erro.status);
      throw erro;
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return falha('Dados inválidos.', 400);
    const corpo = payload as Record<string, unknown>;
    const admin = createAdminClient();
    const link = await validarLink(admin, texto(corpo.token, 100));
    if (link instanceof NextResponse) return link;

    const itemId = texto(corpo.item_id, 40);
    if (!UUID.test(itemId) || !(link.item_ids || []).includes(itemId)) return falha('Este post não faz parte do link.', 400);
    const nome = texto(corpo.nome, 80);
    if (nome.length < 2) return falha('Informe seu nome para continuar.', 400);

    const { data: item } = await admin.from('conteudo_itens').select('id, etapa').eq('id', itemId).eq('user_id', link.user_id).maybeSingle();
    if (!item) return falha('Este post não está mais disponível.', 404);

    const acao = corpo.acao;
    if (acao === 'comentar') {
      const mensagem = texto(corpo.texto, 2000);
      if (!mensagem) return falha('Escreva o comentário.', 400);
      const { count } = await admin.from('conteudo_comentarios').select('id', { count: 'exact', head: true }).eq('item_id', itemId).eq('autor', 'cliente');
      if ((count || 0) >= 300) return falha('Limite de comentários neste post atingido.', 429);
      let arquivoId: string | null = null;
      const pedido = texto(corpo.arquivo_id, 40);
      if (pedido && UUID.test(pedido)) {
        const { data: arquivo } = await admin.from('conteudo_arquivos').select('id').eq('id', pedido).eq('item_id', itemId).maybeSingle();
        arquivoId = arquivo ? pedido : null;
      }
      const { data: comentario, error } = await admin.from('conteudo_comentarios')
        .insert({ user_id: link.user_id, item_id: itemId, arquivo_id: arquivoId, autor: 'cliente', nome_autor: nome, texto: mensagem })
        .select('id, item_id, arquivo_id, autor, nome_autor, texto, criado_em').single();
      if (error) {
        console.error('[conteudo/aprovacao] falha ao comentar', error.message);
        return falha('Não foi possível enviar o comentário. Tente de novo.', 500);
      }
      await admin.from('conteudo_itens').update({ resposta_vista: false }).eq('id', itemId);
      return NextResponse.json({ ok: true, comentario }, { status: 201, headers: semCache });
    }

    if (acao === 'responder') {
      const resposta = corpo.resposta as Resposta;
      if (!RESPOSTAS.includes(resposta)) return falha('Resposta inválida.', 400);
      if (ETAPAS_FECHADAS.includes(String(item.etapa))) return falha('Este post já foi agendado ou publicado, então não dá mais para mudar a resposta.', 409);
      const observacao = texto(corpo.texto, 2000);
      if (resposta !== 'aprovado' && !observacao) return falha('Conte o que precisa mudar para a equipe entender.', 400);
      const agora = new Date().toISOString();
      const { error } = await admin.from('conteudo_itens').update({
        aprovacao_status: resposta, aprovacao_nome: nome, aprovacao_respondida_em: agora, resposta_vista: false, etapa: ETAPA_DA_RESPOSTA[resposta],
      }).eq('id', itemId).eq('user_id', link.user_id);
      if (error) {
        console.error('[conteudo/aprovacao] falha ao responder', error.message);
        return falha('Não foi possível registrar a resposta. Tente de novo.', 500);
      }
      let comentario = null;
      if (observacao) {
        const { data } = await admin.from('conteudo_comentarios')
          .insert({ user_id: link.user_id, item_id: itemId, autor: 'cliente', nome_autor: nome, texto: observacao })
          .select('id, item_id, arquivo_id, autor, nome_autor, texto, criado_em').single();
        comentario = data;
      }
      return NextResponse.json({ ok: true, aprovacao_status: resposta, aprovacao_nome: nome, aprovacao_respondida_em: agora, comentario }, { headers: semCache });
    }

    return falha('Ação inválida.', 400);
  } catch (erro) {
    return falha(erro instanceof SupabaseAdminConfigurationError ? erro.message : 'Não foi possível enviar.', 500);
  }
}
