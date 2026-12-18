import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ErroAsaas } from '@/lib/asaas';
import { separarDocumentos } from '@/lib/documento-cliente';
import {
  celularParaAsaas,
  chamarAsaas,
  conexaoAsaasDoUsuario,
  hojeBrasil,
  somenteDigitos,
  type ConexaoAsaas,
} from '@/lib/asaas-recebimentos';

// Cria (ou reaproveita) a cobrança do Asaas de uma parcela do contrato.
// O cliente escolhe na página do Asaas: Pix, boleto ou cartão.

const semCache = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: semCache });
}

interface ClienteBanco {
  nome?: string | null;
  cpf?: string | null;
  cpf_cnpj?: string | null;
  email?: string | null;
  whatsapp?: string | null;
}

async function clienteNoAsaas(conexao: ConexaoAsaas, cliente: ClienteBanco, documento: string) {
  const { chave, ambiente } = conexao;
  const busca = await chamarAsaas<{ data?: { id: string }[] }>(chave, ambiente, `/customers?cpfCnpj=${documento}&limit=1`);
  if (busca.data?.[0]?.id) return busca.data[0].id;
  const celular = celularParaAsaas(cliente.whatsapp);
  const novo = await chamarAsaas<{ id: string }>(chave, ambiente, '/customers', {
    method: 'POST',
    body: {
      name: String(cliente.nome || 'Cliente').slice(0, 120),
      cpfCnpj: documento,
      email: cliente.email || undefined,
      mobilePhone: celular || undefined,
    },
  });
  return novo.id;
}

async function pixDaCobranca(conexao: ConexaoAsaas, cobrancaId: string) {
  try {
    const pix = await chamarAsaas<{ payload?: string }>(conexao.chave, conexao.ambiente, `/payments/${encodeURIComponent(cobrancaId)}/pixQrCode`);
    return pix.payload || null;
  } catch {
    return null; // conta sem chave Pix cadastrada: o link ainda funciona com boleto/cartão
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ ok: false, error: 'Sessão expirada. Entre novamente.' }, 401);

  let body: { lancamento_id?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Pedido inválido.' }, 400);
  }
  const lancamentoId = typeof body.lancamento_id === 'string' ? body.lancamento_id : '';
  if (!/^[0-9a-f-]{36}$/i.test(lancamentoId)) return json({ ok: false, error: 'Parcela inválida.' }, 400);

  const admin = createAdminClient();
  const conexao = await conexaoAsaasDoUsuario(admin, user.id);
  if (!conexao) return json({ ok: false, error: 'Conecte sua conta do Asaas em Integrações antes de cobrar.', semConexao: true }, 400);

  // Lê a parcela com o cliente do contrato (só da própria conta).
  const { data: parcela, error } = await admin
    .from('lancamentos_financeiros')
    .select('id, user_id, tipo, descricao, valor, data_vencimento, status, asaas_cobranca_id, asaas_link, asaas_status, contratos(titulo_projeto, clientes(*))')
    .eq('id', lancamentoId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) return json({ ok: false, error: 'O banco ainda não tem os campos do Asaas. Rode o SQL de atualização no Supabase.' }, 500);
  if (!parcela) return json({ ok: false, error: 'Parcela não encontrada.' }, 404);
  if (parcela.tipo !== 'receita') return json({ ok: false, error: 'Só dá para cobrar parcelas a receber.' }, 400);
  if (parcela.status === 'pago') return json({ ok: false, error: 'Essa parcela já está marcada como recebida.' }, 400);

  const contrato = (Array.isArray(parcela.contratos) ? parcela.contratos[0] : parcela.contratos) as { titulo_projeto?: string; clientes?: ClienteBanco | ClienteBanco[] } | null;
  const cliente = (Array.isArray(contrato?.clientes) ? contrato?.clientes[0] : contrato?.clientes) || null;
  const whatsapp = somenteDigitos(cliente?.whatsapp);

  try {
    // Já existe cobrança ativa: devolve a mesma, mas antes confere se o valor ou a data
    // da parcela mudaram depois que ela foi criada (senão o cliente pagaria o valor antigo).
    if (parcela.asaas_cobranca_id && parcela.asaas_status !== 'DELETED' && parcela.asaas_link) {
      const cobrancaId = String(parcela.asaas_cobranca_id);
      const atual = await chamarAsaas<{ status?: string; value?: number; dueDate?: string; deleted?: boolean }>(
        conexao.chave, conexao.ambiente, `/payments/${encodeURIComponent(cobrancaId)}`,
      ).catch(() => null);
      const aberta = atual && !atual.deleted && (atual.status === 'PENDING' || atual.status === 'OVERDUE');
      if (aberta) {
        const valorNovo = Number(parcela.valor);
        const hoje = hojeBrasil();
        const vencimentoParcela = String(parcela.data_vencimento).slice(0, 10);
        const vencimentoNovo = vencimentoParcela < hoje ? hoje : vencimentoParcela;
        const mudouValor = Math.abs(Number(atual.value) - valorNovo) >= 0.01;
        const mudouData = vencimentoParcela >= hoje && atual.dueDate !== vencimentoNovo;
        if (mudouValor || mudouData) {
          await chamarAsaas(conexao.chave, conexao.ambiente, `/payments/${encodeURIComponent(cobrancaId)}`, {
            method: 'POST',
            body: { value: valorNovo, dueDate: vencimentoNovo },
          });
        }
      }
      if (!atual || aberta || !atual.deleted) {
        return json({ ok: true, link: parcela.asaas_link, pix: await pixDaCobranca(conexao, cobrancaId), whatsapp, cliente: cliente?.nome || '' });
      }
      // A cobrança foi apagada direto no Asaas: segue para criar uma nova.
    }

    if (!cliente) return json({ ok: false, error: 'Essa parcela não está ligada a um cliente.' }, 400);
    const { cpf, cnpj } = separarDocumentos(cliente.cpf || cliente.cpf_cnpj);
    const documento = somenteDigitos(cnpj || cpf);
    if (documento.length !== 11 && documento.length !== 14) {
      return json({ ok: false, error: `O Asaas exige CPF ou CNPJ. Cadastre o documento de ${cliente.nome || 'cliente'} e tente de novo.` }, 400);
    }

    const clienteId = await clienteNoAsaas(conexao, cliente, documento);
    const hoje = hojeBrasil();
    const vencimento = String(parcela.data_vencimento).slice(0, 10);
    const cobranca = await chamarAsaas<{ id: string; invoiceUrl?: string; status?: string }>(conexao.chave, conexao.ambiente, '/payments', {
      method: 'POST',
      body: {
        customer: clienteId,
        billingType: 'UNDEFINED',
        value: Number(parcela.valor),
        dueDate: vencimento < hoje ? hoje : vencimento,
        description: `${parcela.descricao}${contrato?.titulo_projeto ? ` - ${contrato.titulo_projeto}` : ''}`.slice(0, 500),
        // Prefixo "parcela:" para o aviso da mensalidade do CRM (/api/webhooks/asaas) não confundir com uma conta.
        externalReference: `parcela:${parcela.id}`,
      },
    });

    const { error: erroSalvar } = await admin
      .from('lancamentos_financeiros')
      .update({ asaas_cobranca_id: cobranca.id, asaas_link: cobranca.invoiceUrl || null, asaas_status: cobranca.status || 'PENDING' })
      .eq('id', parcela.id)
      .eq('user_id', user.id);
    if (erroSalvar) return json({ ok: false, error: 'A cobrança foi criada no Asaas, mas o CRM não conseguiu guardar o link.' }, 500);

    return json({ ok: true, link: cobranca.invoiceUrl || null, pix: await pixDaCobranca(conexao, cobranca.id), whatsapp, cliente: cliente.nome || '' });
  } catch (erro) {
    return json({ ok: false, error: erro instanceof ErroAsaas ? erro.message : 'Não foi possível criar a cobrança.' }, 400);
  }
}
