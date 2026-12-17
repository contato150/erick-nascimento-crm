'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import { CheckCircle2, FileSignature, LoaderCircle, PenLine } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { dataAtualBrasil, juntarEnderecoCliente, montarTextoContratoPublico, type DadosClienteFechamento } from '@/lib/texto-contrato-publico';
import CamposExtraClienteForm from '@/components/CamposExtraClienteForm';
import LogAuditoriaAssinatura from '@/components/contratos-digitais/LogAuditoriaAssinatura';
import { extraDeCliente, extraParaRegistro, extraVazio } from '@/lib/dados-cliente-extra';
import { formatarDataHoraLocal, formatarDataLocal, formatarMoeda } from '@/lib/crm-format';
import {
  OPCOES_TIPO_DOCUMENTO,
  avisoCampoDocumento,
  erroDocumentos,
  juntarDocumentos,
  mascararCnpj,
  mascararCpf,
  mascararTelefone,
  rotuloDocumentos,
  separarDocumentos,
  type TipoDocumento,
} from '@/lib/documento-cliente';

type DadosCliente = DadosClienteFechamento;

interface ContratoPublico {
  id: string;
  token_assinatura: string;
  numero_contrato?: string | null;
  titulo_projeto: string;
  tipo_trabalho: string;
  valor_total: number;
  valor_sinal: number;
  quantidade_parcelas?: number | null;
  vencimento_sinal?: string | null;
  data_evento?: string | null;
  horario_evento?: string | null;
  local_evento?: string | null;
  forma_pagamento?: string | null;
  status: string;
  conteudo_final?: string | null;
  texto_contrato_gerado?: string | null;
  incluir_termo_imagem?: boolean;
  texto_termo_imagem?: string | null;
  termo_imagem_aceito?: boolean | null;
  assinatura_base64?: string | null;
  assinado_em?: string | null;
  assinado_ip?: string | null;
  assinado_user_agent?: string | null;
}

interface DadosPublicos {
  contrato: ContratoPublico;
  cliente: Partial<DadosCliente> & { endereco?: string };
  produtora: {
    nome_produtora?: string;
    documento_produtora?: string;
    endereco_produtora?: string;
    cidade_foro?: string;
  };
}

const clienteInicial: DadosCliente = {
  nome: '', cpf: '', rg: '', email: '', whatsapp: '', instagram: '', cep: '',
  rua: '', bairro: '', cidade: '', estado: '', numero_endereco: '', complemento: '',
};
const inputClass = 'min-h-12 w-full rounded-xl border border-linha bg-superficie px-3 text-base text-texto outline-none placeholder:text-texto-suave focus:border-primaria focus:ring-2 focus:ring-primaria/15 sm:text-sm';

function somenteDigitos(valor: string) {
  return valor.replace(/\D/g, '');
}

function stringOuVazio(valor: unknown) {
  return typeof valor === 'string' ? valor : '';
}

function mascararCep(valor: string) {
  return somenteDigitos(valor).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
}

const juntarEndereco = juntarEnderecoCliente;

/** Traço mínimo (em pixels) para valer como assinatura: evita que um toque sem querer vire "assinatura". */
const TRACO_MINIMO_ASSINATURA = 80;

export default function FecharContratoPage() {
  return (
    <Suspense fallback={<CenteredState><LoaderCircle className="h-6 w-6 animate-spin text-sucesso" />Carregando contrato...</CenteredState>}>
      <FecharContratoComToken />
    </Suspense>
  );
}

function FecharContratoComToken() {
  const { token } = useParams<{ token: string }>();
  const supabase = useMemo(() => createClient(), []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const ultimoPonto = useRef<{ x: number; y: number } | null>(null);
  const tamanhoTraco = useRef(0);
  const assinaturaAtual = useRef('');
  const larguraCanvas = useRef(0);
  const [dadosPublicos, setDadosPublicos] = useState<DadosPublicos | null>(null);
  const [cliente, setCliente] = useState<DadosCliente>(clienteInicial);
  const [extraCliente, setExtraCliente] = useState(extraVazio());
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [tentou, setTentou] = useState(false);
  const [aceiteContrato, setAceiteContrato] = useState(false);
  const [aceiteImagem, setAceiteImagem] = useState(false);
  const [aceiteLgpd, setAceiteLgpd] = useState(false);
  const [assinatura, setAssinatura] = useState('');
  const [tracoCurto, setTracoCurto] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [salvandoDadosCliente, setSalvandoDadosCliente] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>('cpf');
  const [docCpf, setDocCpf] = useState('');
  const [docCnpj, setDocCnpj] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    if (!token) return;
    setCarregando(true);
    setErro('');
    const { data, error } = await supabase.rpc('obter_contrato_publico', { p_token: token });
    if (error) {
      setErro('Não foi possível carregar o contrato agora. Confira sua conexão e tente novamente.');
      setCarregando(false);
      return;
    }
    if (!data || typeof data !== 'object' || !('contrato' in data)) {
      setErro('Contrato não encontrado ou link inválido.');
      setCarregando(false);
      return;
    }
    const resposta = data as unknown as DadosPublicos;
    if (resposta.contrato?.status === 'cancelado') {
      setDadosPublicos(null);
      setErro('Este contrato foi cancelado e não está mais disponível para assinatura. Fale com a produtora para receber um novo link.');
      setCarregando(false);
      return;
    }
    setDadosPublicos(resposta);
    setExtraCliente(extraDeCliente(resposta.cliente as Parameters<typeof extraDeCliente>[0]));
    const documentos = separarDocumentos(stringOuVazio(resposta.cliente?.cpf));
    setTipoDocumento(documentos.tipo);
    setDocCpf(documentos.cpf);
    setDocCnpj(documentos.cnpj);
    setCliente({
      nome: stringOuVazio(resposta.cliente?.nome),
      cpf: stringOuVazio(resposta.cliente?.cpf),
      rg: stringOuVazio(resposta.cliente?.rg),
      email: stringOuVazio(resposta.cliente?.email),
      whatsapp: mascararTelefone(stringOuVazio(resposta.cliente?.whatsapp)),
      instagram: stringOuVazio(resposta.cliente?.instagram),
      cep: stringOuVazio(resposta.cliente?.cep),
      rua: stringOuVazio(resposta.cliente?.rua || resposta.cliente?.endereco),
      bairro: stringOuVazio(resposta.cliente?.bairro),
      cidade: stringOuVazio(resposta.cliente?.cidade),
      estado: stringOuVazio(resposta.cliente?.estado),
      numero_endereco: stringOuVazio(resposta.cliente?.numero_endereco),
      complemento: stringOuVazio(resposta.cliente?.complemento),
    });
    if (resposta.contrato.status === 'assinado') setEtapa(3);
    setCarregando(false);
  }, [supabase, token]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void carregar(); }, 0);
    return () => window.clearTimeout(timer);
  }, [carregar]);

  useEffect(() => {
    if (!cliente.cep || somenteDigitos(cliente.cep).length !== 8) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setBuscandoCep(true);
      try {
        const response = await fetch(`https://viacep.com.br/ws/${somenteDigitos(cliente.cep)}/json/`, { signal: controller.signal });
        if (!response.ok) throw new Error('Não foi possível consultar o CEP.');
        const endereco = await response.json() as {
          erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string;
        };
        if (endereco.erro) {
          setErro('CEP não encontrado. Confira o número e preencha o endereço manualmente.');
          return;
        }
        setCliente((atual) => ({
          ...atual,
          rua: endereco.logradouro || atual.rua,
          bairro: endereco.bairro || atual.bairro,
          cidade: endereco.localidade || atual.cidade,
          estado: endereco.uf || atual.estado,
        }));
        setErro('');
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') {
          setErro('Não foi possível consultar o CEP agora. Preencha o endereço manualmente.');
        }
      } finally {
        if (!controller.signal.aborted) setBuscandoCep(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cliente.cep]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || etapa !== 2) return;
    larguraCanvas.current = 0;
    const ajustarCanvas = () => {
      const bounds = canvas.getBoundingClientRect();
      // No celular a barra de endereço some ao rolar e dispara "resize" sem mudar a largura:
      // nesse caso não mexe no campo, para não apagar a assinatura.
      if (Math.round(bounds.width) === larguraCanvas.current) return;
      larguraCanvas.current = Math.round(bounds.width);
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      canvas.width = bounds.width * ratio;
      canvas.height = bounds.height * ratio;
      const context = canvas.getContext('2d');
      if (context) {
        context.scale(ratio, ratio);
        context.lineWidth = 2.4;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.strokeStyle = '#1A1A1A';
        // Se já havia assinatura (ex.: girou o celular), desenha de novo para o que aparece ser o que será enviado.
        if (assinaturaAtual.current) {
          const imagem = new window.Image();
          imagem.onload = () => context.drawImage(imagem, 0, 0, bounds.width, bounds.height);
          imagem.src = assinaturaAtual.current;
        }
      }
    };
    ajustarCanvas();
    window.addEventListener('resize', ajustarCanvas);
    return () => window.removeEventListener('resize', ajustarCanvas);
  }, [etapa]);

  const documentosCliente = juntarDocumentos(tipoDocumento, docCpf, docCnpj);
  const erroDocumento = erroDocumentos(tipoDocumento, docCpf, docCnpj, true);
  const faltaNoLink = !cliente.nome.trim() ? 'o nome'
    : somenteDigitos(cliente.whatsapp).length < 10 ? 'o WhatsApp com DDD'
    : somenteDigitos(cliente.cep).length !== 8 ? 'o CEP'
    : !cliente.numero_endereco.trim() ? 'o número do endereço'
    : '';
  const dadosProntos = !faltaNoLink && !erroDocumento && aceiteLgpd;
  const MSG = 'Preencha este campo';
  const erroNome = tentou && !cliente.nome.trim() ? MSG : '';
  const erroZap = tentou && somenteDigitos(cliente.whatsapp).length < 10 ? 'Informe o WhatsApp com DDD' : '';
  const erroCep = tentou && somenteDigitos(cliente.cep).length !== 8 ? 'Informe o CEP com 8 números' : '';
  const erroNumero = tentou && !cliente.numero_endereco.trim() ? MSG : '';
  const erroLgpd = tentou && !aceiteLgpd;
  const faltamItens = [!cliente.nome.trim(), somenteDigitos(cliente.whatsapp).length < 10, Boolean(erroDocumento), somenteDigitos(cliente.cep).length !== 8, !cliente.numero_endereco.trim(), !aceiteLgpd].filter(Boolean).length;
  function tentarContinuar() {
    if (dadosProntos) { void continuarParaContrato(); return; }
    setTentou(true);
    setTimeout(() => document.querySelector('[data-erro="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }

  const textoContrato = useMemo(() => {
    if (!dadosPublicos) return '';
    return montarTextoContratoPublico({
      contrato: dadosPublicos.contrato,
      produtora: dadosPublicos.produtora,
      cliente,
      documentos: documentosCliente,
      extra: extraCliente,
      dataAtual: dataAtualBrasil(),
    });
  }, [cliente, dadosPublicos, documentosCliente, extraCliente]);

  function atualizarCliente<K extends keyof DadosCliente>(campo: K, valor: DadosCliente[K]) {
    setCliente((atual) => ({ ...atual, [campo]: valor }));
  }

  async function continuarParaContrato() {
    if (!dadosProntos) return;
    setSalvandoDadosCliente(true);
    setErro('');
    try {
      const { data, error } = await supabase.rpc('salvar_dados_cliente_fechamento', {
        p_token: token,
        p_cliente_dados: { ...cliente, ...extraParaRegistro(tipoDocumento, extraCliente), cpf: documentosCliente, endereco: juntarEndereco(cliente) },
      });
      if (error) throw new Error(error.message);
      if (data !== true) throw new Error('Não foi possível salvar seus dados no contrato.');
      setEtapa(2);
    } catch {
      setErro('Não foi possível salvar seus dados agora. Confira a conexão e tente novamente.');
    } finally {
      setSalvandoDadosCliente(false);
    }
  }

  function coordenadas(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function iniciarAssinatura(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const context = canvas.getContext('2d');
    if (!context) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const { x, y } = coordenadas(event);
    context.beginPath();
    context.moveTo(x, y);
    ultimoPonto.current = { x, y };
    desenhando.current = true;
  }

  function desenharAssinatura(event: PointerEvent<HTMLCanvasElement>) {
    if (!desenhando.current) return;
    event.preventDefault();
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    const { x, y } = coordenadas(event);
    if (ultimoPonto.current) tamanhoTraco.current += Math.hypot(x - ultimoPonto.current.x, y - ultimoPonto.current.y);
    ultimoPonto.current = { x, y };
    context.lineTo(x, y);
    context.stroke();
  }

  function terminarAssinatura(event: PointerEvent<HTMLCanvasElement>) {
    if (!desenhando.current) return;
    desenhando.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
    ultimoPonto.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const imagem = canvas.toDataURL('image/png');
    assinaturaAtual.current = imagem;
    // Um toque ou risquinho não vale como assinatura.
    const valida = tamanhoTraco.current >= TRACO_MINIMO_ASSINATURA;
    setTracoCurto(!valida);
    setAssinatura(valida ? imagem : '');
  }

  function limparAssinatura() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    tamanhoTraco.current = 0;
    assinaturaAtual.current = '';
    setTracoCurto(false);
    setAssinatura('');
  }

  async function concluirAssinatura() {
    if (!dadosPublicos || !assinatura || !aceiteContrato || !aceiteLgpd || (dadosPublicos.contrato.incluir_termo_imagem && !aceiteImagem)) return;
    setSalvando(true);
    setErro('');
    try {
      // A assinatura passa pelo servidor do CRM, que registra o IP e a localização aproximada.
      const resposta = await fetch('/api/contratos/assinar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          cliente_dados: { ...cliente, cpf: documentosCliente, endereco: juntarEndereco(cliente) },
          // Os dados complementares vão junto para o servidor montar e conferir o mesmo texto.
          dados_extra: extraCliente,
          texto_final: textoContrato,
          assinatura_base64: assinatura,
          aceitou_termo_imagem: aceiteImagem,
          aceitou_lgpd: aceiteLgpd,
        }),
      });
      const retorno = await resposta.json().catch(() => null) as { ok?: boolean; error?: string; codigo?: string } | null;
      if (resposta.status === 409 && retorno?.codigo === 'contrato_mudou') {
        // A produtora mudou o contrato depois que a página abriu: recarrega para o cliente ler a versão nova.
        await carregar();
        setAceiteContrato(false);
        limparAssinatura();
        setErro('A produtora atualizou este contrato enquanto você lia. Já carregamos a versão nova: leia de novo, marque o aceite e assine outra vez.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (!resposta.ok || !retorno?.ok) throw new Error(retorno?.error || 'O servidor não confirmou a assinatura.');
      await carregar();
      setEtapa(3);
    } catch (falha) {
      const mensagem = falha instanceof Error ? falha.message : '';
      setErro(/já foi assinado/i.test(mensagem)
        ? 'Este contrato já foi assinado. Atualize a página para ver o documento.'
        : /cancelado|não está disponível/i.test(mensagem)
          ? 'Este contrato não está mais disponível para assinatura. Fale com a produtora.'
          : 'Não foi possível concluir a assinatura agora. Confira a conexão e tente novamente.');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <CenteredState><LoaderCircle className="h-6 w-6 animate-spin text-sucesso" />Carregando contrato...</CenteredState>;
  if (!dadosPublicos) {
    return (
      <CenteredState>
        <div className="max-w-md text-center">
          <p role="alert" className="text-alerta">{erro || 'Contrato não encontrado ou link inválido.'}</p>
          <button type="button" disabled={carregando} onClick={() => void carregar()} className="mt-4 min-h-12 rounded-xl bg-primaria px-5 text-sm font-bold text-texto-sobre-primaria transition-colors hover:bg-primaria/90 disabled:opacity-50">
            Tentar novamente
          </button>
        </div>
      </CenteredState>
    );
  }

  const { contrato, produtora } = dadosPublicos;
  const assinaturaFinal = contrato.assinatura_base64 || assinatura;
  const steps = ['Seus Dados', 'Contrato & Assinatura', 'Concluído'];
  const faltamAssinatura = [
    contrato.incluir_termo_imagem === true && !aceiteImagem ? 'aceitar o termo de uso de imagem' : '',
    !aceiteContrato ? 'marcar que concorda com o contrato' : '',
    !aceiteLgpd ? 'marcar o aviso da LGPD' : '',
    !assinatura ? (tracoCurto ? 'fazer sua assinatura completa no campo acima (o traço ficou muito curto)' : 'assinar no campo acima') : '',
  ].filter(Boolean);

  return (
    <main data-theme="claro" className="public-paper min-h-dvh bg-fundo px-4 py-6 text-texto sm:py-10 print:bg-superficie print:p-0">
      <div className="obs-entrar mx-auto max-w-3xl">
        <header className="mb-6 text-center print:hidden">
          {/erick nascimento/i.test(produtora?.nome_produtora || '') ? (
            <Image src="/marca/assinatura-escura.png" alt={produtora?.nome_produtora || 'Erick Nascimento'} width={1307} height={318} priority className="mx-auto mb-3 h-10 w-auto object-contain" />
          ) : (
            <p className="text-sm font-bold uppercase text-primaria">{produtora?.nome_produtora || 'Contrato digital'}</p>
          )}
          <h1 className="mt-1 text-xl font-bold sm:text-2xl">Fechamento do contrato</h1>
          <div className="mx-auto mt-6 grid max-w-xl grid-cols-3">
            {steps.map((label, index) => {
              const atual = etapa === index + 1;
              const completo = etapa > index + 1;
              return (
                <div key={label} aria-current={atual ? 'step' : undefined} className="relative flex flex-col items-center gap-2 text-xs">
                  {index > 0 && <span className={`absolute right-1/2 top-4 h-px w-full ${completo || atual ? 'bg-primaria' : 'bg-linha'}`} />}
                  <span className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold ${atual || completo ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha bg-superficie text-texto-suave'}`}>
                    {completo ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                  </span>
                  <span className={atual || completo ? 'font-semibold text-texto' : 'text-texto-suave'}>{label}</span>
                </div>
              );
            })}
          </div>
        </header>

        {etapa === 1 && (
          <section className="space-y-5 rounded-3xl border border-linha bg-superficie p-5 shadow-cartao sm:p-8 print:hidden">
            <div className="rounded-2xl bg-verde-profundo p-5 text-off-white sm:p-6">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-bege">Resumo do serviço</p>
              {contrato.titulo_projeto && <h2 className="mt-2 text-lg font-bold uppercase tracking-[-0.02em] text-off-white">{contrato.titulo_projeto}</h2>}
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-off-white/15 pt-4 text-sm sm:grid-cols-3">
                <Summary escuro label="Produtora" value={produtora?.nome_produtora || '—'} />
                <Summary escuro label="Trabalho" value={contrato.tipo_trabalho || '—'} />
                <Summary escuro label="Data" value={contrato.data_evento ? formatarDataLocal(contrato.data_evento) : '—'} />
                <Summary escuro label="Local" value={contrato.local_evento || 'A combinar'} />
                <Summary escuro label="Valor total" value={formatarMoeda(contrato.valor_total)} />
                <Summary escuro label="Sinal" value={formatarMoeda(contrato.valor_sinal)} />
              </div>
            </div>
            <div>
              <h2 className="text-lg font-bold">Confirme seus dados</h2>
              <p className="mt-1 text-sm text-texto-suave">Essas informações serão usadas para preencher e formalizar seu contrato.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <span className="text-sm font-medium text-texto">O contrato será em nome de</span>
                <div role="radiogroup" aria-label="O contrato será em nome de" className="mt-1.5 grid grid-cols-2 gap-2">
                  {OPCOES_TIPO_DOCUMENTO.map((opcao) => {
                    const ativo = tipoDocumento === opcao.id;
                    return (
                      <button
                        key={opcao.id}
                        type="button"
                        role="radio"
                        aria-checked={ativo}
                        onClick={() => setTipoDocumento(opcao.id)}
                        className={`min-h-12 rounded-xl border px-2 py-2 text-center text-sm transition ${ativo ? 'border-primaria bg-primaria font-bold text-texto-sobre-primaria' : 'border-linha bg-superficie text-texto-suave hover:border-linha-forte'}`}
                      >
                        <span className="block">{opcao.rotulo}</span>
                        <span className={`block text-xs font-normal ${ativo ? 'text-bege' : 'text-texto-suave'}`}>{opcao.dica}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <Field label={tipoDocumento === 'cnpj' ? 'Nome da empresa (razão social) *' : 'Nome completo *'} className="sm:col-span-2" erro={erroNome}>
                <input autoComplete={tipoDocumento === 'cnpj' ? 'organization' : 'name'} required value={cliente.nome} onChange={(event) => atualizarCliente('nome', event.target.value)} className={inputClass} placeholder={tipoDocumento === 'cnpj' ? 'Nome da empresa' : 'Seu nome completo'} />
              </Field>
              {tipoDocumento !== 'cnpj' && (
                <Field label="CPF *" erro={tentou && somenteDigitos(docCpf).length !== 11 && !avisoCampoDocumento('cpf', docCpf) ? MSG : ''}>
                  <input required inputMode="numeric" autoComplete="off" value={docCpf} onChange={(event) => setDocCpf(mascararCpf(event.target.value))} className={inputClass} placeholder="000.000.000-00" aria-invalid={Boolean(avisoCampoDocumento('cpf', docCpf))} />
                  {avisoCampoDocumento('cpf', docCpf) && <span className="text-xs font-medium text-alerta">{avisoCampoDocumento('cpf', docCpf)}</span>}
                </Field>
              )}
              {tipoDocumento !== 'cpf' && (
                <Field label={tipoDocumento === 'ambos' ? 'CNPJ da empresa *' : 'CNPJ *'} erro={tentou && somenteDigitos(docCnpj).length !== 14 && !avisoCampoDocumento('cnpj', docCnpj) ? MSG : ''}>
                  <input required inputMode="numeric" autoComplete="off" value={docCnpj} onChange={(event) => setDocCnpj(mascararCnpj(event.target.value))} className={inputClass} placeholder="00.000.000/0000-00" aria-invalid={Boolean(avisoCampoDocumento('cnpj', docCnpj))} />
                  {avisoCampoDocumento('cnpj', docCnpj) && <span className="text-xs font-medium text-alerta">{avisoCampoDocumento('cnpj', docCnpj)}</span>}
                </Field>
              )}
              {tipoDocumento !== 'cnpj' && (
                <Field label="RG">
                  <input value={cliente.rg} onChange={(event) => atualizarCliente('rg', event.target.value)} className={inputClass} />
                </Field>
              )}
              <Field label="E-mail">
                <input type="email" autoComplete="email" value={cliente.email} onChange={(event) => atualizarCliente('email', event.target.value)} className={inputClass} placeholder="voce@email.com" />
              </Field>
              <Field label="WhatsApp *" erro={erroZap}>
                <input type="tel" autoComplete="tel" value={cliente.whatsapp} onChange={(event) => atualizarCliente('whatsapp', mascararTelefone(event.target.value))} className={inputClass} placeholder="(00) 00000-0000" />
              </Field>
              <Field label="Instagram">
                <input value={cliente.instagram} onChange={(event) => atualizarCliente('instagram', event.target.value)} className={inputClass} placeholder="@seuusuario" />
              </Field>
              <Field label="CEP *" erro={erroCep}>
                <input inputMode="numeric" autoComplete="postal-code" value={cliente.cep} onChange={(event) => atualizarCliente('cep', mascararCep(event.target.value))} className={inputClass} placeholder="00000-000" />
                {buscandoCep && <span className="text-xs text-texto-suave">Consultando CEP...</span>}
              </Field>
              <Field label="Rua / Avenida">
                <input autoComplete="address-line1" value={cliente.rua} onChange={(event) => atualizarCliente('rua', event.target.value)} className={inputClass} />
              </Field>
              <Field label="Número *" erro={erroNumero}>
                <input value={cliente.numero_endereco} onChange={(event) => atualizarCliente('numero_endereco', event.target.value)} className={inputClass} />
              </Field>
              <Field label="Complemento">
                <input value={cliente.complemento} onChange={(event) => atualizarCliente('complemento', event.target.value)} className={inputClass} />
              </Field>
              <Field label="Bairro">
                <input autoComplete="address-level3" value={cliente.bairro} onChange={(event) => atualizarCliente('bairro', event.target.value)} className={inputClass} />
              </Field>
              <Field label="Cidade">
                <input autoComplete="address-level2" value={cliente.cidade} onChange={(event) => atualizarCliente('cidade', event.target.value)} className={inputClass} />
              </Field>
              <Field label="Estado">
                <input autoComplete="address-level1" maxLength={2} value={cliente.estado} onChange={(event) => atualizarCliente('estado', event.target.value.toUpperCase())} className={inputClass} />
              </Field>
              <div className="sm:col-span-2">
                <p className="mb-2 text-sm font-semibold text-texto">{tipoDocumento === 'cnpj' ? 'Dados da empresa e do responsável' : 'Dados complementares'} <span className="font-normal text-texto-suave">(para constar no contrato)</span></p>
                <CamposExtraClienteForm
                  tipo={tipoDocumento === 'cnpj' ? 'cnpj' : 'cpf'}
                  valores={extraCliente}
                  onChange={(campo, valor) => setExtraCliente((atual) => ({ ...atual, [campo]: valor }))}
                  classeCampo={inputClass}
                  classeRotulo="text-xs font-semibold text-texto-suave"
                  mostrarEmergencia={false}
                  obrigatorios={[]}
                />
              </div>
            </div>
            <label data-erro={erroLgpd ? 'true' : undefined} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm leading-relaxed ${erroLgpd ? 'border-alerta bg-superficie text-alerta ring-2 ring-alerta/20' : 'border-linha bg-superficie-suave text-texto'}`}>
              <input type="checkbox" checked={aceiteLgpd} onChange={(event) => setAceiteLgpd(event.target.checked)} className="mt-1 h-4 w-4 accent-primaria" />
              <span>Estou ciente de que meus dados pessoais serão tratados para elaborar, formalizar e executar este contrato, conforme a legislação de proteção de dados (LGPD).</span>
            </label>
            <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
                        {erro && <p role="alert" className="rounded-xl border border-alerta/40 bg-superficie p-3 text-sm text-alerta">{erro}</p>}
            {!dadosProntos && cliente.nome.trim() && erroDocumento && (somenteDigitos(docCpf).length > 0 || somenteDigitos(docCnpj).length > 0) && (
              <p className="text-sm text-texto-suave">{erroDocumento}</p>
            )}
            <button type="button" disabled={salvandoDadosCliente} onClick={tentarContinuar} className={`min-h-12 w-full rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${!dadosProntos && tentou ? 'bg-alerta text-sobre-status hover:bg-alerta/90' : 'bg-primaria text-texto-sobre-primaria hover:bg-primaria/90'}`}>
              {salvandoDadosCliente ? 'Salvando seus dados...' : !dadosProntos && tentou ? `Faltam ${faltamItens} ${faltamItens === 1 ? 'item' : 'itens'} · toque para ver` : 'Continuar para o Contrato →'}
            </button>
          </section>
        )}

        {etapa === 2 && (
          <section className="space-y-5 rounded-3xl border border-linha bg-superficie p-5 shadow-cartao sm:p-8 print:border-0 print:p-0 print:shadow-none">
            <div className="print:hidden">
              <h2 className="text-lg font-bold">Leia seu contrato</h2>
              <p className="mt-1 text-sm text-texto-suave">Confira os dados e assine no campo abaixo.</p>
            </div>
            <article className="max-h-[52dvh] overflow-y-auto rounded-xl border border-linha bg-superficie p-5 text-sm leading-7 text-texto sm:p-8 print:max-h-none print:overflow-visible print:border-0 print:p-0">
              <pre className="whitespace-pre-wrap font-sans">{textoContrato}</pre>
            </article>
            {contrato.incluir_termo_imagem && (
              <div className="rounded-2xl border border-destaque bg-superficie-suave p-4">
                <h3 className="font-semibold text-texto-destaque">Termo de Autorização de Uso de Imagem</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-texto">{contrato.texto_termo_imagem}</p>
                <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm font-medium text-texto">
                  <input type="checkbox" checked={aceiteImagem} onChange={(event) => setAceiteImagem(event.target.checked)} className="mt-1 h-4 w-4 accent-primaria" />
                  <span>Li e aceito separadamente o Termo de Autorização de Uso de Imagem.</span>
                </label>
              </div>
            )}
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-linha bg-superficie p-4 text-sm leading-relaxed text-texto">
              <input type="checkbox" checked={aceiteContrato} onChange={(event) => setAceiteContrato(event.target.checked)} className="mt-1 h-4 w-4 accent-primaria" />
              <span>Li e concordo com todas as cláusulas do contrato acima.</span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-linha bg-superficie p-4 text-sm leading-relaxed text-texto">
              <input type="checkbox" checked={aceiteLgpd} onChange={(event) => setAceiteLgpd(event.target.checked)} className="mt-1 h-4 w-4 accent-primaria" />
              <span>Confirmo que estou ciente do tratamento dos meus dados pessoais para a formalização e execução deste contrato, conforme a LGPD.</span>
            </label>
            <div className="print:hidden">
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">Assinatura digital</h3>
                  <p className="text-xs text-texto-suave">Use o dedo ou o mouse para assinar.</p>
                </div>
                <button type="button" onClick={limparAssinatura} className="min-h-10 rounded-lg border border-linha px-3 text-xs font-semibold text-texto-suave hover:bg-superficie-suave">Limpar assinatura</button>
              </div>
              <canvas ref={canvasRef} aria-label="Campo de assinatura digital" onPointerDown={iniciarAssinatura} onPointerMove={desenharAssinatura} onPointerUp={terminarAssinatura} onPointerCancel={terminarAssinatura} className="h-40 w-full rounded-xl border border-dashed border-linha bg-superficie [touch-action:none]" />
            </div>
            {erro && <p role="alert" className="rounded-xl border border-alerta/40 bg-superficie p-3 text-sm text-alerta">{erro}</p>}
            {faltamAssinatura.length > 0 && !salvando && (
              <p className="text-sm text-texto-suave print:hidden"><span className="font-semibold text-alerta">Para assinar, falta:</span> {faltamAssinatura.join(', ')}.</p>
            )}
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <button type="button" onClick={() => setEtapa(1)} className="min-h-12 flex-1 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave print:hidden">Voltar aos dados</button>
              <button type="button" disabled={!aceiteContrato || !aceiteLgpd || (contrato.incluir_termo_imagem === true && !aceiteImagem) || !assinatura || salvando} onClick={() => void concluirAssinatura()} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:cursor-not-allowed disabled:opacity-50 print:hidden">
                {salvando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileSignature className="h-4 w-4" />}
                {salvando ? 'Registrando assinatura...' : 'Assinar e Concluir'}
              </button>
            </div>
          </section>
        )}

        {etapa === 3 && (
          <section className="contract-print-target rounded-3xl border border-linha bg-superficie p-6 text-center shadow-cartao sm:p-10 print:border-0 print:p-0 print:shadow-none">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primaria text-texto-sobre-primaria print:hidden"><CheckCircle2 className="h-8 w-8" /></div>
            <h2 className="mt-4 text-2xl font-bold uppercase tracking-[-0.02em] text-primaria print:text-texto">Contrato Assinado com Sucesso!</h2>
            <p className="mt-2 text-sm text-texto-suave">{contrato.titulo_projeto} · {formatarMoeda(contrato.valor_total)}</p>
            <div className="mt-6 rounded-xl border border-linha p-5 text-left">
              <h3 className="text-sm font-semibold">Resumo dos dados</h3>
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <Summary label="Nome" value={cliente.nome || '—'} />
                <Summary label={rotuloDocumentos(documentosCliente)} value={documentosCliente || '—'} />
                <Summary label="E-mail" value={cliente.email || '—'} />
                <Summary label="WhatsApp" value={cliente.whatsapp || '—'} />
              </div>
            </div>
            <article className="mt-6 text-left">
              <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-texto">{contrato.conteudo_final || textoContrato}</pre>
            </article>
            {contrato.incluir_termo_imagem && contrato.texto_termo_imagem && (
              <div className="mt-6 border-t border-linha pt-4 text-left">
                <h3 className="text-sm font-semibold">Termo de Autorização de Uso de Imagem</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-texto">{contrato.texto_termo_imagem}</p>
                <p className="mt-2 text-xs text-texto-suave">{contrato.termo_imagem_aceito ? 'Aceito separadamente pelo contratante no momento da assinatura.' : 'Termo não aceito.'}</p>
              </div>
            )}
            {assinaturaFinal && (
              <div className="mt-6 border-t border-linha pt-4 text-left">
                <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Assinatura registrada</p>
                <Image src={assinaturaFinal} alt="Assinatura digital do cliente" width={600} height={120} unoptimized className="mt-2 h-24 max-w-full object-contain object-left" />
                <p className="mt-2 text-xs text-texto-suave">
                  {contrato.assinado_em ? formatarDataHoraLocal(contrato.assinado_em) : 'Assinatura registrada'}
                  {contrato.assinado_ip ? ` · IP ${contrato.assinado_ip}` : ''}
                </p>
              </div>
            )}
            {produtora?.nome_produtora && (
              <div className="mt-6 border-t border-linha pt-4 text-left">
                <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Contratada</p>
                {/erick nascimento/i.test(produtora.nome_produtora) ? (
                  <Image src="/marca/assinatura-escura.png" alt={produtora.nome_produtora} width={1307} height={318} className="mt-2 h-12 w-auto object-contain object-left" />
                ) : (
                  <p className="mt-2 text-2xl font-bold text-texto">{produtora.nome_produtora}</p>
                )}
                <div className="mt-1 h-px w-64 max-w-full bg-linha" />
                <p className="mt-1 text-xs text-texto-suave">{produtora.nome_produtora}{produtora.documento_produtora ? ` · ${produtora.documento_produtora}` : ''}</p>
              </div>
            )}
            <LogAuditoriaAssinatura token={token} />
            <button type="button" onClick={() => window.print()} className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primaria px-5 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 print:hidden">
              <PenLine className="h-4 w-4" /> Imprimir / Salvar em PDF
            </button>
          </section>
        )}
      </div>
    </main>
  );
}

function CenteredState({ children }: { children: React.ReactNode }) {
  return <main data-theme="claro" role="status" aria-live="polite" className="public-paper flex min-h-dvh items-center justify-center gap-3 bg-fundo px-6 text-texto-suave">{children}</main>;
}

function Summary({ label, value, escuro = false }: { label: string; value: string; escuro?: boolean }) {
  if (escuro) {
    return <p className="min-w-0"><span className="block text-xs font-semibold uppercase tracking-[0.06em] text-bege">{label}</span><span className="mt-0.5 block break-words font-semibold text-off-white">{value}</span></p>;
  }
  return <p className="min-w-0"><span className="text-texto-suave">{label}: </span><span className="font-medium text-texto">{value}</span></p>;
}

function Field({ label, className = '', erro = '', children }: { label: string; className?: string; erro?: string; children: React.ReactNode }) {
  return <label data-erro={erro ? 'true' : undefined} className={`block space-y-1.5 ${className} ${erro ? '[&_input]:border-alerta [&_input]:ring-2 [&_input]:ring-alerta/20' : ''}`}><span className="text-xs font-semibold text-texto-suave">{label.endsWith(' *') ? label.slice(0, -2) : label}{label.endsWith(' *') && <span className="text-alerta"> *</span>}</span>{children}{erro && <span role="alert" className="block text-xs font-semibold text-alerta">{erro}</span>}</label>;
}
