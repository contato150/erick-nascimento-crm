import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, SupabaseAdminConfigurationError } from '@/lib/supabase/admin';
import { ipDaRequisicao, localizacaoDaRequisicao } from '@/lib/localizacao-ip';
import { extraVazio, type CamposExtraCliente } from '@/lib/dados-cliente-extra';
import { cnpjValido, cpfValido, separarDocumentos, somenteDigitos } from '@/lib/documento-cliente';
import {
  CAMPOS_CLIENTE_FECHAMENTO,
  dataAtualBrasil,
  juntarEnderecoCliente,
  montarTextoContratoPublico,
  textosContratoIguais,
  type DadosClienteFechamento,
} from '@/lib/texto-contrato-publico';

const noCache = { 'Cache-Control': 'no-store' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const FORMATO_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Só aceita a imagem PNG desenhada no campo de assinatura (nada de link externo ou outro tipo de arquivo).
const FORMATO_ASSINATURA = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const TAMANHO_MAXIMO_CAMPO = 1000;

// Sem "trim": o texto precisa ficar idêntico ao que a tela do cliente montou.
function texto(valor: unknown) {
  return typeof valor === 'string' ? valor.slice(0, TAMANHO_MAXIMO_CAMPO) : '';
}

/** Dados complementares como vieram da tela (campo vazio continua vazio). */
function limparExtra(dados: unknown) {
  const extra = extraVazio();
  const origem = isRecord(dados) ? dados : {};
  for (const campo of Object.keys(extra) as Array<keyof CamposExtraCliente>) extra[campo] = texto(origem[campo]);
  return extra;
}

/** Limpa os dados que vieram do navegador: só campos conhecidos, só texto, tamanho limitado. */
function limparCliente(dados: Record<string, unknown>) {
  const cliente = {} as DadosClienteFechamento;
  for (const campo of CAMPOS_CLIENTE_FECHAMENTO) cliente[campo] = texto(dados[campo]);
  return cliente;
}

/** Mesmas regras obrigatórias da tela, conferidas de novo no servidor. */
function faltaNoCliente(cliente: DadosClienteFechamento) {
  if (!cliente.nome.trim()) return 'Informe o nome.';
  const docs = separarDocumentos(cliente.cpf);
  if (docs.tipo !== 'cnpj' && !cpfValido(docs.cpf)) return 'O CPF informado não é válido.';
  if (docs.tipo !== 'cpf' && !cnpjValido(docs.cnpj)) return 'O CNPJ informado não é válido.';
  if (somenteDigitos(cliente.whatsapp).length < 10) return 'Informe o WhatsApp com DDD.';
  if (somenteDigitos(cliente.cep).length !== 8) return 'Informe o CEP.';
  if (!cliente.numero_endereco.trim()) return 'Informe o número do endereço.';
  return '';
}

export async function POST(req: NextRequest) {
  try {
    const tamanho = Number(req.headers.get('content-length') || '0');
    if (tamanho > 2_500_000) {
      return NextResponse.json({ error: 'A assinatura enviada é grande demais.' }, { status: 413, headers: noCache });
    }
    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: 'Os dados da assinatura são inválidos.' }, { status: 400, headers: noCache });
    }
    if (!isRecord(payload)) {
      return NextResponse.json({ error: 'Os dados da assinatura são inválidos.' }, { status: 400, headers: noCache });
    }
    const token = typeof payload.token === 'string' ? payload.token.trim() : '';
    const clienteDados = payload.cliente_dados;
    const textoEnviado = typeof payload.texto_final === 'string' ? payload.texto_final : '';
    const assinatura = typeof payload.assinatura_base64 === 'string' ? payload.assinatura_base64 : '';
    if (!token || !isRecord(clienteDados) || !textoEnviado || !assinatura) {
      return NextResponse.json({ error: 'Token, dados do cliente, contrato e assinatura são obrigatórios.' }, { status: 400, headers: noCache });
    }
    if (!FORMATO_TOKEN.test(token)) {
      return NextResponse.json({ error: 'Link de assinatura inválido.' }, { status: 400, headers: noCache });
    }
    if (!FORMATO_ASSINATURA.test(assinatura) || assinatura.length > 2_000_000) {
      return NextResponse.json({ error: 'A assinatura enviada não é válida. Limpe o campo e assine de novo.' }, { status: 400, headers: noCache });
    }
    if (payload.aceitou_lgpd !== true) {
      return NextResponse.json({ error: 'É necessário confirmar o aviso de privacidade.' }, { status: 400, headers: noCache });
    }
    const cliente = limparCliente(clienteDados);
    const falta = faltaNoCliente(cliente);
    if (falta) {
      return NextResponse.json({ error: falta }, { status: 400, headers: noCache });
    }
    const extra = limparExtra(payload.dados_extra);

    const supabaseAdmin = createAdminClient();

    // O texto que vale é o que o SERVIDOR monta com os dados guardados no CRM.
    // Assim ninguém consegue trocar cláusulas ou valores pelo navegador antes de assinar.
    const { data: contrato, error: erroContrato } = await supabaseAdmin
      .from('contratos')
      .select('user_id, status, numero_contrato, tipo_trabalho, valor_total, valor_sinal, quantidade_parcelas, vencimento_sinal, data_evento, horario_evento, local_evento, forma_pagamento, conteudo_final, texto_contrato_gerado, incluir_termo_imagem')
      .eq('token_assinatura', token)
      .maybeSingle();
    if (erroContrato) throw new Error(erroContrato.message);
    if (!contrato) {
      return NextResponse.json({ error: 'Contrato não encontrado.' }, { status: 404, headers: noCache });
    }
    if (contrato.status === 'assinado') {
      return NextResponse.json({ error: 'Este contrato já foi assinado.' }, { status: 400, headers: noCache });
    }
    if (contrato.status !== 'aguardando_assinatura' && contrato.status !== 'pendente') {
      return NextResponse.json({ error: 'Este contrato foi cancelado ou não está disponível para assinatura.' }, { status: 400, headers: noCache });
    }
    if (contrato.incluir_termo_imagem && payload.aceitou_termo_imagem !== true) {
      return NextResponse.json({ error: 'É necessário aceitar o termo de uso de imagem.' }, { status: 400, headers: noCache });
    }
    const { data: produtora, error: erroProdutora } = await supabaseAdmin
      .from('configuracoes_usuario')
      .select('nome_produtora, documento_produtora, endereco_produtora, cidade_foro')
      .eq('user_id', contrato.user_id)
      .maybeSingle();
    if (erroProdutora) throw new Error(erroProdutora.message);
    const textoFinal = montarTextoContratoPublico({
      contrato,
      produtora,
      cliente,
      documentos: cliente.cpf,
      extra,
      dataAtual: dataAtualBrasil(),
    });
    if (!textoFinal.trim()) {
      return NextResponse.json({ error: 'O texto deste contrato está vazio. Fale com a produtora.' }, { status: 400, headers: noCache });
    }
    if (!textosContratoIguais(textoFinal, textoEnviado)) {
      // O texto da tela não bate com o do servidor: contrato mudou depois que a página abriu (ou foi alterado no navegador).
      return NextResponse.json({
        error: 'O contrato foi atualizado. Recarregue a página, leia de novo e assine.',
        codigo: 'contrato_mudou',
      }, { status: 409, headers: noCache });
    }

    // IP e localização vêm do servidor (não do navegador), para valerem no log de auditoria.
    const ip = ipDaRequisicao(req);
    const localizacao = localizacaoDaRequisicao(req);
    const userAgent = (req.headers.get('user-agent') || '').slice(0, 500);
    const base = {
      p_token: token,
      p_cliente_dados: { ...cliente, endereco: juntarEnderecoCliente(cliente) },
      p_texto_final: textoFinal,
      p_assinatura_base64: assinatura,
      p_assinado_ip: ip,
      p_user_agent: userAgent,
      p_aceitou_termo_imagem: payload.aceitou_termo_imagem === true,
      p_aceitou_lgpd: true,
    };
    let { data, error } = await supabaseAdmin.rpc('concluir_fechamento_contrato_v3', { ...base, p_localizacao: localizacao });
    if (error && (error.code === 'PGRST202' || /concluir_fechamento_contrato_v3/.test(error.message))) {
      // O SQL novo ainda não foi aplicado no Supabase: assina do jeito antigo (sem localização).
      ({ data, error } = await supabaseAdmin.rpc('concluir_fechamento_contrato_v2', base));
    }
    if (error || !data) {
      console.error('Falha ao concluir assinatura.', error?.message || 'Sem resultado da RPC.');
      const jaAssinado = /já foi assinado/i.test(error?.message || '');
      return NextResponse.json({ error: jaAssinado ? 'Este contrato já foi assinado.' : 'Não foi possível concluir a assinatura. Confira os dados e os aceites.' }, { status: 400, headers: noCache });
    }
    return NextResponse.json({ ok: true, resultado: data }, { status: 201, headers: noCache });
  } catch (err) {
    const message = err instanceof SupabaseAdminConfigurationError
      ? err.message
      : 'Não foi possível concluir a assinatura.';
    return NextResponse.json({ error: message }, { status: 500, headers: noCache });
  }
}
