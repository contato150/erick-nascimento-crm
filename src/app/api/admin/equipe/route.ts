import type { NextRequest } from 'next/server';
import { exigirAdmin, registrarAuditoria, respostaJson } from '@/lib/admin-seguranca';
import { papelValido, type Papel } from '@/lib/admin-permissoes';

// Equipe da administração: só o dono vê e mexe.
// Adicionar, mudar papel e remover pedem código novo do autenticador e motivo.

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
  const { sessao, erro } = await exigirAdmin({ permissao: 'equipe' });
  if (erro) return erro;
  const { data, error } = await sessao.admin.from('crm_administradores').select('user_id, papel, adicionado_em').order('adicionado_em', { ascending: true });
  if (error) return respostaJson({ ok: false, error: 'Não foi possível ler a equipe. A atualização do banco já rodou?' }, 500);

  const membros = await Promise.all((data || []).map(async (linha) => {
    const id = linha.user_id as string;
    const [{ data: usuario }, { data: fatores }] = await Promise.all([
      sessao.admin.auth.admin.getUserById(id),
      sessao.admin.auth.admin.mfa.listFactors({ userId: id }),
    ]);
    return {
      id,
      email: usuario?.user?.email || '',
      papel: (papelValido(linha.papel) || 'dono') as Papel,
      adicionadoEm: linha.adicionado_em as string,
      ultimoAcesso: usuario?.user?.last_sign_in_at || null,
      temAutenticador: (fatores?.factors || []).some((fator) => fator.factor_type === 'totp' && fator.status === 'verified'),
      voce: id === sessao.userId,
    };
  }));
  return respostaJson({ ok: true, membros });
}

export async function POST(request: NextRequest) {
  const { sessao, erro } = await exigirAdmin({ permissao: 'equipe', codigoNaHora: true });
  if (erro) return erro;
  const { admin } = sessao;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const acao = body.acao === 'adicionar' || body.acao === 'mudar_papel' || body.acao === 'remover' ? body.acao : null;
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 500) : '';
  const papel = papelValido(body.papel);
  if (!acao) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (motivo.length < 5) return respostaJson({ ok: false, error: 'Escreva o motivo (pelo menos 5 letras).' }, 400);

  if (acao === 'adicionar') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return respostaJson({ ok: false, error: 'Confira o e-mail.' }, 400);
    if (!papel) return respostaJson({ ok: false, error: 'Escolha o nível de acesso.' }, 400);

    // Procura a conta; se não existir, cria com um link de convite.
    let alvoId = '';
    let link: string | null = null;
    for (let pagina = 1; pagina <= 20 && !alvoId; pagina += 1) {
      const { data: lista } = await admin.auth.admin.listUsers({ page: pagina, perPage: 1000 });
      alvoId = lista?.users.find((usuario) => (usuario.email || '').toLowerCase() === email)?.id || '';
      if (!lista || lista.users.length < 1000) break;
    }
    if (!alvoId) {
      const { data: convite, error: erroConvite } = await admin.auth.admin.generateLink({
        type: 'invite', email, options: { redirectTo: `${enderecoDoSite(request)}/definir-senha`, data: { nome_estudio: 'Equipe da administração' } },
      });
      if (erroConvite || !convite.user || !convite.properties?.action_link) return respostaJson({ ok: false, error: 'Não foi possível criar o acesso dessa pessoa.' }, 500);
      alvoId = convite.user.id;
      link = linkProtegido(enderecoDoSite(request), convite.properties, 'invite');
    }

    const registrado = await registrarAuditoria(sessao, request, { acao: 'equipe_adicionar', contaAlvo: alvoId, contaAlvoEmail: email, motivo, detalhes: { papel, conta_nova: Boolean(link) } });
    if (!registrado) return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi feito.' }, 500);
    const { error } = await admin.from('crm_administradores').upsert({ user_id: alvoId, papel, adicionado_por: sessao.userId, adicionado_em: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) return respostaJson({ ok: false, error: 'Não foi possível adicionar. A atualização do banco já rodou?' }, 500);
    return respostaJson({ ok: true, link });
  }

  const alvo = typeof body.user_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.user_id) ? body.user_id : '';
  if (!alvo) return respostaJson({ ok: false, error: 'Pedido inválido.' }, 400);
  if (alvo === sessao.userId) return respostaJson({ ok: false, error: 'Você não pode mudar o seu próprio acesso por aqui.' }, 400);
  const { data: atual } = await admin.from('crm_administradores').select('papel').eq('user_id', alvo).maybeSingle();
  if (!atual) return respostaJson({ ok: false, error: 'Essa pessoa não faz parte da equipe.' }, 404);
  const { data: usuario } = await admin.auth.admin.getUserById(alvo);
  const email = usuario?.user?.email || '';

  if (acao === 'mudar_papel' && !papel) return respostaJson({ ok: false, error: 'Escolha o nível de acesso.' }, 400);
  const registrado = await registrarAuditoria(sessao, request, {
    acao: acao === 'remover' ? 'equipe_remover' : 'equipe_mudar_papel', contaAlvo: alvo, contaAlvoEmail: email, motivo,
    detalhes: { antes: atual.papel, depois: acao === 'remover' ? null : papel },
  });
  if (!registrado) return respostaJson({ ok: false, error: 'Não consegui gravar o registro de auditoria, então nada foi feito.' }, 500);

  const { error } = acao === 'remover'
    ? await admin.from('crm_administradores').delete().eq('user_id', alvo)
    : await admin.from('crm_administradores').update({ papel }).eq('user_id', alvo);
  if (error) {
    const semDono = /pelo menos um dono/i.test(error.message);
    return respostaJson({ ok: false, error: semDono ? 'O CRM precisa ter pelo menos um dono.' : 'Não foi possível salvar.' }, semDono ? 400 : 500);
  }
  // Quem sai da equipe sai também da administração na hora.
  if (acao === 'remover') await admin.rpc('admin_encerrar_sessoes', { alvo });
  return respostaJson({ ok: true });
}
