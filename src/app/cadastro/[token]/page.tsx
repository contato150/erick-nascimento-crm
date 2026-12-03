'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, LoaderCircle } from 'lucide-react';
import CamposExtraClienteForm from '@/components/CamposExtraClienteForm';
import { extraVazio, type CamposExtraCliente } from '@/lib/dados-cliente-extra';
import {
  OPCOES_TIPO_DOCUMENTO, avisoCampoDocumento, erroDocumentos, mascararCep, mascararCnpj, mascararCpf, mascararTelefone,
  somenteDigitos, type TipoDocumento,
} from '@/lib/documento-cliente';

const inputClass = 'min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-[#18181B] outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 sm:text-sm';

function Campo({ rotulo, obrigatorio, className = '', children }: { rotulo: string; obrigatorio?: boolean; className?: string; children: ReactNode }) {
  return (
    <label className={`grid gap-1.5 text-sm font-medium text-slate-700 ${className}`}>
      <span>{rotulo}{obrigatorio && <span className="text-rose-600"> *</span>}</span>
      {children}
    </label>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-base font-bold text-slate-900">{titulo}</h2>
      {children}
    </section>
  );
}

export default function CadastroClientePage() {
  return (
    <Suspense fallback={<main className="public-paper flex min-h-dvh items-center justify-center bg-[#FAF8F5] text-slate-600">Abrindo formulário...</main>}>
      <CadastroClienteComToken />
    </Suspense>
  );
}

function CadastroClienteComToken() {
  const { token } = useParams<{ token: string }>();
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [tipo, setTipo] = useState<TipoDocumento>('cpf');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [cpf, setCpf] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [rg, setRg] = useState('');
  const [instagram, setInstagram] = useState('');
  const [cep, setCep] = useState('');
  const [rua, setRua] = useState('');
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [localEvento, setLocalEvento] = useState('');
  const [extra, setExtra] = useState<CamposExtraCliente>(extraVazio());
  const [temTestemunha, setTemTestemunha] = useState(false);
  const [testemunhaNome, setTestemunhaNome] = useState('');
  const [testemunhaCpf, setTestemunhaCpf] = useState('');
  const [lgpd, setLgpd] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const resp = await fetch(`/api/cadastro-cliente?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
        const corpo = await resp.json().catch(() => ({}));
        if (!ativo) return;
        if (!resp.ok) { setErroCarga(corpo.error || 'Não foi possível abrir este formulário.'); return; }
        const d = (corpo.dados || {}) as Record<string, unknown>;
        const t = (k: string, padrao = '') => (typeof d[k] === 'string' ? (d[k] as string) : padrao);
        setTipo(d.tipo_documento === 'cnpj' ? 'cnpj' : 'cpf');
        setNome(t('nome', corpo.nome || ''));
        setEmail(t('email', corpo.email || ''));
        setWhatsapp(t('whatsapp', corpo.telefone ? mascararTelefone(corpo.telefone) : ''));
        setCpf(t('cpf')); setCnpj(t('cnpj')); setRg(t('rg')); setInstagram(t('instagram'));
        setCep(t('cep')); setRua(t('rua')); setNumero(t('numero')); setComplemento(t('complemento'));
        setBairro(t('bairro')); setCidade(t('cidade')); setUf(t('uf')); setLocalEvento(t('local_evento'));
        if (d.extra && typeof d.extra === 'object') setExtra({ ...extraVazio(), ...(d.extra as Partial<CamposExtraCliente>) });
        if (t('testemunha_nome')) { setTemTestemunha(true); setTestemunhaNome(t('testemunha_nome')); setTestemunhaCpf(t('testemunha_cpf')); }
      } catch {
        if (ativo) setErroCarga('Sem conexão. Confira a internet e abra o link de novo.');
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => { ativo = false; };
  }, [token]);

  useEffect(() => {
    if (somenteDigitos(cep).length !== 8) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setBuscandoCep(true);
      try {
        const r = await fetch(`https://viacep.com.br/ws/${somenteDigitos(cep)}/json/`, { signal: controller.signal });
        const e = await r.json() as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
        if (!e.erro) {
          setRua((a) => e.logradouro || a); setBairro((a) => e.bairro || a);
          setCidade((a) => e.localidade || a); setUf((a) => e.uf || a);
        }
      } catch { /* o cliente preenche à mão */ } finally {
        if (!controller.signal.aborted) setBuscandoCep(false);
      }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [cep]);

  const erroDoc = erroDocumentos(tipo, cpf, cnpj, true);
  const falta = !nome.trim() ? (tipo === 'cnpj' ? 'o nome da empresa' : 'o nome completo')
    : somenteDigitos(whatsapp).length < 10 ? 'o WhatsApp com DDD'
    : erroDoc ? (tipo === 'cnpj' ? 'o CNPJ correto' : 'o CPF correto')
    : somenteDigitos(cep).length !== 8 ? 'o CEP'
    : !numero.trim() ? 'o número do endereço'
    : (temTestemunha && !testemunhaNome.trim()) ? 'o nome da testemunha'
    : !lgpd ? 'a confirmação de privacidade'
    : '';

  async function enviar() {
    if (falta || enviando) return;
    setEnviando(true); setErro('');
    try {
      const resp = await fetch('/api/cadastro-cliente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token, aceitou_lgpd: lgpd,
          dados: {
            tipo_documento: tipo, nome, email, whatsapp, cpf, cnpj, rg, instagram, cep, rua, numero, complemento, bairro, cidade, uf,
            local_evento: localEvento, extra,
            testemunha_nome: temTestemunha ? testemunhaNome : '', testemunha_cpf: temTestemunha ? testemunhaCpf : '',
          },
        }),
      });
      const corpo = await resp.json().catch(() => ({}));
      if (!resp.ok) { setErro(corpo.error || 'Não foi possível enviar agora. Tente de novo.'); return; }
      setEnviado(true);
      window.scrollTo({ top: 0 });
    } catch {
      setErro('Sem conexão. Seus dados continuam na tela, tente enviar de novo.');
    } finally {
      setEnviando(false);
    }
  }

  const base = 'public-paper min-h-dvh bg-[#FAF8F5] px-4 py-6 text-[#18181B] sm:py-10';
  if (carregando) return <main className={`${base} flex items-center justify-center gap-2 text-slate-600`}><LoaderCircle className="h-5 w-5 animate-spin text-emerald-600" />Abrindo formulário...</main>;
  if (erroCarga) return <main className={`${base} flex items-center justify-center`}><p role="alert" className="max-w-md text-center text-rose-700">{erroCarga}</p></main>;
  if (enviado) {
    return (
      <main className={`${base} flex items-center justify-center`}>
        <div className="max-w-md rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-4 text-xl font-bold">Dados enviados!</h1>
          <p className="mt-2 text-sm text-slate-600">Recebi tudo certinho. Agora é só aguardar meu retorno pelo WhatsApp. Se precisar corrigir algo, abra este mesmo link de novo.</p>
        </div>
      </main>
    );
  }

  return (
    <main className={base}>
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="text-center">
          <h1 className="text-xl font-bold sm:text-2xl">Seus dados para o atendimento</h1>
          <p className="mt-1 text-sm text-slate-600">Leva 2 minutos. Assim já deixo tudo pronto para o seu contrato.</p>
          <p className="mt-1 text-xs text-slate-500"><span className="text-rose-600">*</span> obrigatório</p>
        </header>

        <Bloco titulo="Quem vai contratar?">
          <div role="radiogroup" aria-label="Tipo de cliente" className="grid grid-cols-2 gap-2">
            {OPCOES_TIPO_DOCUMENTO.map((o) => {
              const ativo = tipo === o.id;
              return (
                <button key={o.id} type="button" role="radio" aria-checked={ativo} onClick={() => setTipo(o.id)}
                  className={`min-h-14 rounded-xl border px-2 py-2 text-center text-sm transition ${ativo ? 'border-[#15803D] bg-emerald-50 font-bold text-[#15803D]' : 'border-slate-200 bg-white text-slate-600'}`}>
                  <span className="block">{o.id === 'cnpj' ? 'Sou empresa' : 'Sou pessoa física'}</span>
                  <span className="block text-xs font-normal text-slate-500">usarei {o.dica}</span>
                </button>
              );
            })}
          </div>
        </Bloco>

        <Bloco titulo={tipo === 'cnpj' ? 'Dados da empresa' : 'Dados pessoais'}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo={tipo === 'cnpj' ? 'Nome da empresa (razão social)' : 'Nome completo'} obrigatorio className="sm:col-span-2">
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete={tipo === 'cnpj' ? 'organization' : 'name'} className={inputClass} />
            </Campo>
            <Campo rotulo="WhatsApp (com DDD)" obrigatorio>
              <input value={whatsapp} inputMode="tel" onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))} placeholder="(82) 90000-0000" className={inputClass} />
            </Campo>
            <Campo rotulo="E-mail">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </Campo>
            {tipo === 'cnpj' ? (
              <Campo rotulo="CNPJ" obrigatorio>
                <input value={cnpj} inputMode="numeric" onChange={(e) => setCnpj(mascararCnpj(e.target.value))} placeholder="00.000.000/0000-00" className={inputClass} />
                {avisoCampoDocumento('cnpj', cnpj) && <span className="text-xs font-medium text-rose-600">{avisoCampoDocumento('cnpj', cnpj)}</span>}
              </Campo>
            ) : (
              <>
                <Campo rotulo="CPF" obrigatorio>
                  <input value={cpf} inputMode="numeric" onChange={(e) => setCpf(mascararCpf(e.target.value))} placeholder="000.000.000-00" className={inputClass} />
                  {avisoCampoDocumento('cpf', cpf) && <span className="text-xs font-medium text-rose-600">{avisoCampoDocumento('cpf', cpf)}</span>}
                </Campo>
                <Campo rotulo="RG">
                  <input value={rg} onChange={(e) => setRg(e.target.value)} className={inputClass} />
                </Campo>
              </>
            )}
            <Campo rotulo="Instagram">
              <input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@seuperfil" className={inputClass} />
            </Campo>
          </div>
          <CamposExtraClienteForm
            tipo={tipo}
            valores={extra}
            onChange={(c, v) => setExtra((a) => ({ ...a, [c]: v }))}
            classeCampo={inputClass}
            classeRotulo="text-sm font-medium text-slate-700"
            mostrarEmergencia={false}
          />
        </Bloco>

        <Bloco titulo="Endereço">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="CEP" obrigatorio>
              <input value={cep} inputMode="numeric" onChange={(e) => setCep(mascararCep(e.target.value))} placeholder="00000-000" className={inputClass} />
              {buscandoCep && <span className="text-xs text-slate-500">Buscando endereço...</span>}
            </Campo>
            <Campo rotulo="Número" obrigatorio><input value={numero} onChange={(e) => setNumero(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Rua" className="sm:col-span-2"><input value={rua} onChange={(e) => setRua(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Complemento"><input value={complemento} onChange={(e) => setComplemento(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Bairro"><input value={bairro} onChange={(e) => setBairro(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Cidade"><input value={cidade} onChange={(e) => setCidade(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Estado (UF)"><input value={uf} maxLength={2} onChange={(e) => setUf(e.target.value.toUpperCase())} className={inputClass} /></Campo>
          </div>
        </Bloco>

        <Bloco titulo="Onde vai ser o evento ou a sessão?">
          <Campo rotulo="Local (nome e endereço, se já souber)">
            <input value={localEvento} onChange={(e) => setLocalEvento(e.target.value)} placeholder="Ex.: Espaço Jardins, Rua X, 123 - Maceió" className={inputClass} />
          </Campo>
        </Bloco>

        <Bloco titulo="Testemunha (opcional)">
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" checked={temTestemunha} onChange={(e) => setTemTestemunha(e.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-600" />
            Quero incluir uma testemunha no contrato
          </label>
          {temTestemunha && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Nome da testemunha" obrigatorio><input value={testemunhaNome} onChange={(e) => setTestemunhaNome(e.target.value)} className={inputClass} /></Campo>
              <Campo rotulo="CPF da testemunha"><input value={testemunhaCpf} inputMode="numeric" onChange={(e) => setTestemunhaCpf(mascararCpf(e.target.value))} className={inputClass} /></Campo>
            </div>
          )}
        </Bloco>

        <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <input type="checkbox" checked={lgpd} onChange={(e) => setLgpd(e.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-600" />
          <span><span className="text-rose-600">* </span>Autorizo o uso destes dados apenas para elaborar o orçamento, o contrato e o atendimento, conforme a LGPD.</span>
        </label>

        {erro && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{erro}</p>}
        <button type="button" onClick={() => void enviar()} disabled={Boolean(falta) || enviando}
          className="min-h-14 w-full rounded-2xl bg-[#15803D] px-5 text-base font-bold text-white transition hover:bg-[#166534] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500">
          {enviando ? 'Enviando...' : falta ? `Falta preencher ${falta}` : 'Enviar meus dados'}
        </button>
      </div>
    </main>
  );
}
