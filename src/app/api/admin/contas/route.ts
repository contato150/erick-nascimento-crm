import type { NextRequest } from 'next/server';
import { gerarTokenWebhook } from '@/lib/whatsapp-conexao';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';

// Contas de clientes do CRM. Só o administrador usa.
// Criar conta gera um link de acesso que o administrador manda para o cliente
// (pelo WhatsApp, por exemplo). No link o cliente cria a própria senha.

function json(body: Record<string, unknown>, status = 200) {
  return respostaJson(body, status);
}

function texto(valor: unknown, limite: number) {
  return typeof valor === 'string' ? valor.trim().slice(0, limite) : '';
}

/** Link que só gasta o código quando a pessoa toca no botão da página.
 *  O link direto do Supabase é aberto sozinho por prévias do WhatsApp e antivírus, o que o invalida. */
function linkProtegido(site: string, propriedades: { hashed_token?: string; action_link?: string } | undefined, tipo: 'invite' | 'recovery') {
  if (propriedades?.hashed_token) return `${site}/definir-senha?token_hash=${encodeURIComponent(propriedades.hashed_token)}&type=${tipo}`;
  return propriedades?.action_link || '';
}

function enderecoDoSite(request: NextRequest) {
  const configurado = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  return configurado || request.nextUrl.origin;
}

export async function GET() {
  const { sessao, erro } = await exigirAdmin();
  if (erro) return erro;
  const { admin } = sessao;
  const user = { id: sessao.userId };

  const { data: lista, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) return json({ ok: false, error: 'Não foi possível listar as contas.' }, 500);
  const usuarios = lista.users;
  const ids = usuarios.map((item) => item.id);

  const [configs, conexoes, administradores, resumo] = await Promise.all([
    admin.from('configuracoes_usuario').select('*').in('user_id', ids),
    admin.from('whatsapp_conexoes').select('user_id, numero_exibicao, status, ultimo_erro, updated_at').in('user_id', ids),
    admin.from('crm_administradores').select('user_id'),
    admin.rpc('admin_resumo_contas'),
  ]);
  type Resumo = {
    user_id: string; leads: number; leads_30d: number; contratos: number; contratos_30d: number;
    clientes: number; agendamentos: number; mensagens_30d: number; ultima_mensagem: string | null; google_conectado: boolean;
  };
  const resumoPorId = new Map(((resumo.data || []) as Resumo[]).map((item) => [item.user_id, item]));
  const configPorId = new Map((configs.data || []).map((item) => [item.user_id as string, item]));
  const conexaoPorId = new Map((conexoes.data || []).map((item) => [item.user_id as string, item]));
  const admins = new Set((administradores.data || []).map((item) => item.user_id as string));

  const contas = usuarios
    .map((item) => {
      const config = configPorId.get(item.id);
      const conexao = conexaoPorId.get(item.id);
      const numeros = resumoPorId.get(item.id);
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
        statusConta: ['suspensa', 'somente_leitura', 'encerrada'].includes(config?.status_conta as string) ? config?.status_conta : 'ativa',
        apagarApos: (config?.apagar_apos as string) || null,
        podeApagar: config?.status_conta === 'encerrada' && Boolean(config?.apagar_apos) && Date.parse(config?.apagar_apos as string) <= Date.now(),
        plano: (config?.plano as string) || 'sem_plano',
        planoValor: config?.plano_valor === null || config?.plano_valor === undefined ? null : Number(config.plano_valor),
        planoVencimento: (config?.plano_vencimento as string) || null,
        testeAte: (config?.teste_ate as string) || null,
        observacao: (config?.observacao_admin as string) || '',
        suportePermitido: Boolean(config?.suporte_permitido),
        cobrancaAutomatica: Boolean(config?.asaas_assinatura_id),
        whatsappStatus: conexao ? (conexao.status as string) : null,
        whatsappErro: conexao && conexao.status !== 'ativo' ? ((conexao.ultimo_erro as string) || null) : null,
        googleConectado: Boolean(numeros?.google_conectado),
        numeros: numeros
          ? {
            leads: Number(numeros.leads), leads30d: Number(numeros.leads_30d), contratos: Number(numeros.contratos),
            contratos30d: Number(numeros.contratos_30d), clientes: Number(numeros.clientes), agendamentos: Number(numeros.agendamentos),
            mensagens30d: Number(numeros.mensagens_30d), ultimaMensagem: numeros.ultima_mensagem,
          }
          : null,
        suspensaEm: (config?.suspensa_em as string) || null,
        voce: item.id === user.id,
      };
    })
    .sort((a, b) => String(b.criadaEm).localeCompare(String(a.criadaEm)));

  return json({ ok: true, contas });
}

export async function POST(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ permissao: 'contas_criar' });
  if (erro) return erro;
  const { admin } = sessao;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const acao = body.acao === 'link' ? 'link' : 'criar';
  if (acao === 'link' && sessao.papel !== 'dono' && sessao.papel !== 'suporte') {
    return json({ ok: false, error: 'O seu nível de acesso não permite essa ação.' }, 403);
  }
  const email = texto(body.email, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: 'Confira o e-mail.' }, 400);
  const redirectTo = `${enderecoDoSite(request)}/definir-senha`;

  if (acao === 'link') {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
    if (error || !data.properties?.action_link) {
      return json({ ok: false, error: 'Não encontrei uma conta com esse e-mail.' }, 404);
    }
    await registrarAuditoria(sessao, request, { acao: 'novo_link_acesso', contaAlvo: data.user?.id, contaAlvoEmail: email });
    return json({ ok: true, link: linkProtegido(enderecoDoSite(request), data.properties, 'recovery') });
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

  await registrarAuditoria(sessao, request, {
    acao: 'criar_conta',
    contaAlvo: data.user.id,
    contaAlvoEmail: email,
    detalhes: { nome_estudio: nomeEstudio, nome_responsavel: nomeResponsavel || null },
  });
  return json({ ok: true, link: linkProtegido(enderecoDoSite(request), data.properties, 'invite'), userId: data.user.id });
}
