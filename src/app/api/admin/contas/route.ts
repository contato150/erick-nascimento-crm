import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ehAdministrador, gerarTokenWebhook } from '@/lib/whatsapp-conexao';

// Contas de clientes do CRM. Só o administrador usa.
// Criar conta gera um link de acesso que o administrador manda para o cliente
// (pelo WhatsApp, por exemplo). No link o cliente cria a própria senha.

const headersNoCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: headersNoCache });
}

async function administradorLogado() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erro: json({ ok: false, error: 'Sessão expirada.' }, 401) };
  const admin = createAdminClient();
  if ((await ehAdministrador(admin, user.id)) !== true) {
    return { erro: json({ ok: false, error: 'Só o administrador do CRM pode ver as contas.' }, 403) };
  }
  return { user, admin };
}

function texto(valor: unknown, limite: number) {
  return typeof valor === 'string' ? valor.trim().slice(0, limite) : '';
}

function enderecoDoSite(request: NextRequest) {
  const configurado = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  return configurado || request.nextUrl.origin;
}

export async function GET() {
  const sessao = await administradorLogado();
  if (sessao.erro) return sessao.erro;
  const { admin, user } = sessao;

  const { data: lista, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) return json({ ok: false, error: 'Não foi possível listar as contas.' }, 500);
  const usuarios = lista.users;
  const ids = usuarios.map((item) => item.id);

  const [configs, conexoes, administradores] = await Promise.all([
    admin.from('configuracoes_usuario').select('user_id, nome_produtora, nome_estudio, nome_responsavel, onboarding_concluido_em').in('user_id', ids),
    admin.from('whatsapp_conexoes').select('user_id, numero_exibicao, status').in('user_id', ids),
    admin.from('crm_administradores').select('user_id'),
  ]);
  const configPorId = new Map((configs.data || []).map((item) => [item.user_id as string, item]));
  const conexaoPorId = new Map((conexoes.data || []).map((item) => [item.user_id as string, item]));
  const admins = new Set((administradores.data || []).map((item) => item.user_id as string));

  const contas = usuarios
    .map((item) => {
      const config = configPorId.get(item.id);
      const conexao = conexaoPorId.get(item.id);
      return {
        id: item.id,
        email: item.email || '',
        criadaEm: item.created_at,
        ultimoAcesso: item.last_sign_in_at || null,
        nomeEstudio: (config?.nome_produtora as string) || (config?.nome_estudio as string) || '',
        nomeResponsavel: (config?.nome_responsavel as string) || '',
        primeiroAcessoFeito: Boolean(config?.onboarding_concluido_em),
        whatsapp: conexao && conexao.status === 'ativo' ? (conexao.numero_exibicao as string) || 'Conectado' : null,
        administrador: admins.has(item.id),
        voce: item.id === user.id,
      };
    })
    .sort((a, b) => String(b.criadaEm).localeCompare(String(a.criadaEm)));

  return json({ ok: true, contas });
}

export async function POST(request: NextRequest) {
  const sessao = await administradorLogado();
  if (sessao.erro) return sessao.erro;
  const { admin } = sessao;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const acao = body.acao === 'link' ? 'link' : 'criar';
  const email = texto(body.email, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: 'Confira o e-mail.' }, 400);
  const redirectTo = `${enderecoDoSite(request)}/definir-senha`;

  if (acao === 'link') {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
    if (error || !data.properties?.action_link) {
      return json({ ok: false, error: 'Não encontrei uma conta com esse e-mail.' }, 404);
    }
    return json({ ok: true, link: data.properties.action_link });
  }

  const nomeEstudio = texto(body.nome_estudio, 120);
  const nomeResponsavel = texto(body.nome_responsavel, 80);
  if (!nomeEstudio) return json({ ok: false, error: 'Informe o nome do estúdio ou da produtora.' }, 400);

  const { data, error } = await admin.auth.admin.generateLink({
    type: 'invite',
    email,
    options: { redirectTo, data: { nome_estudio: nomeEstudio, nome_responsavel: nomeResponsavel } },
  });
  if (error || !data.user || !data.properties?.action_link) {
    const jaExiste = /already|registered|exists/i.test(error?.message || '');
    return json({
      ok: false,
      error: jaExiste
        ? 'Esse e-mail já tem conta. Use "Novo link de acesso" para mandar outro link.'
        : 'Não foi possível criar a conta agora.',
    }, jaExiste ? 409 : 500);
  }

  const { error: erroConfig } = await admin.from('configuracoes_usuario').upsert(
    {
      user_id: data.user.id,
      nome_estudio: nomeEstudio,
      nome_produtora: nomeEstudio,
      nome_responsavel: nomeResponsavel || null,
      whatsapp_conectado: false,
      whatsapp_webhook_token: gerarTokenWebhook(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (erroConfig) console.error('Conta criada, mas os dados iniciais não foram salvos.', erroConfig.message);

  return json({ ok: true, link: data.properties.action_link, userId: data.user.id });
}
