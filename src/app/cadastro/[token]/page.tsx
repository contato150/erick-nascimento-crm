'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, LoaderCircle, MapPin, ShieldCheck, UserRound, Building2, Home, Users } from 'lucide-react';
import CamposExtraClienteForm from '@/components/CamposExtraClienteForm';
import { extraVazio, type CamposExtraCliente } from '@/lib/dados-cliente-extra';
import {
  OPCOES_TIPO_DOCUMENTO, avisoCampoDocumento, erroDocumentos, mascararCep, mascararCnpj, mascararCpf, mascararTelefone,
  somenteDigitos, type TipoDocumento,
} from '@/lib/documento-cliente';

const inputClass = 'min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-[#18181B] outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 sm:text-sm';

const inputErro = `${inputClass} !border-rose-500 !ring-2 !ring-rose-500/20`;

function Campo({ rotulo, obrigatorio, erro, dica, className = '', children }: { rotulo: string; obrigatorio?: boolean; erro?: boolean; dica?: string; className?: string; children: ReactNode }) {
  return (
    <label data-erro={erro ? 'true' : undefined} className={`grid content-start gap-1.5 text-sm font-medium text-slate-700 ${className}`}>
      <span>{rotulo}{obrigatorio && <span className="text-rose-600"> *</span>}</span>
      {children}
      {erro ? <span className="text-xs font-semibold text-rose-600">{dica || 'Preencha este campo'}</span> : null}
    </label>
  );
}

function Bloco({ numero, icone, titulo, subtitulo, children }: { numero: number; icone: ReactNode; titulo: string; subtitulo?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.12)] sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">{icone}</span>
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-tight text-slate-900"><span className="mr-1.5 text-emerald-700">{numero}.</span>{titulo}</h2>
          {subtitulo && <p className="text-xs text-slate-500">{subtitulo}</p>}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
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
  const [tentou, setTentou] = useState(false);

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

  const pj = tipo === 'cnpj';
  const nomeOk = Boolean(nome.trim());
  const zapOk = somenteDigitos(whatsapp).length >= 10;
  const docOk = !erroDocumentos(tipo, cpf, cnpj, true);
  const cepOk = somenteDigitos(cep).length === 8;
  const numeroOk = Boolean(numero.trim());
  const respNomeOk = !pj || Boolean(extra.responsavel_nome.trim());
  const respCpfOk = !pj || !erroDocumentos('cpf', extra.responsavel_cpf, '', true);
  const testemunhaOk = !temTestemunha || Boolean(testemunhaNome.trim());
  const checks = [nomeOk, zapOk, docOk, cepOk, numeroOk, respNomeOk, respCpfOk, testemunhaOk, lgpd];
  const faltam = checks.filter((ok) => !ok).length;
  const feitos = checks.length - faltam;
  const erroExtra: Array<keyof CamposExtraCliente> = [];
  if (tentou && !respNomeOk) erroExtra.push('responsavel_nome');
  if (tentou && !respCpfOk) erroExtra.push('responsavel_cpf');
  const ruim = (ok: boolean) => tentou && !ok;

  async function enviar() {
    if (enviando) return;
    if (faltam > 0) {
      setTentou(true);
      window.setTimeout(() => {
        document.querySelector('[data-erro="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
      return;
    }
    setEnviando(true); setErro('');
    try {
      const resp = await fetch('/api/cadastro-cliente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token, aceitou_lgpd: lgpd,
          dados: {
            tipo_documento: tipo, nome, email, whatsapp, cpf, cnpj, rg, instagram, cep, rua, numero, complemento, bairro, cidade, uf,
            local_evento: localEvento, extra: pj ? { ...extra, razao_social: nome } : extra,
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
        <div className="obs-entrar max-w-md rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-4 text-xl font-bold">Dados enviados!</h1>
          <p className="mt-2 text-sm text-slate-600">Recebi tudo certinho. Agora é só aguardar meu retorno pelo WhatsApp. Se precisar corrigir algo, abra este mesmo link de novo.</p>
        </div>
      </main>
    );
  }

  const primeiroNome = nome.trim().split(' ')[0];
  const pct = Math.round((feitos / checks.length) * 100);

  return (
    <main className={`${base} pb-28`}>
      <div className="obs-entrar mx-auto max-w-2xl space-y-4">
        <header className="rounded-3xl bg-slate-900 p-5 text-white shadow-lg sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Cadastro rápido</p>
          <h1 className="mt-1 text-xl font-bold sm:text-2xl">{primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!'} Vamos deixar tudo pronto?</h1>
          <p className="mt-1 text-sm text-slate-300">Preencha seus dados uma única vez. Leva cerca de 2 minutos e o contrato já sai completo.</p>
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>{faltam === 0 ? 'Tudo preenchido, pode enviar' : `${feitos} de ${checks.length} itens obrigatórios`}</span>
              <span className="font-semibold text-emerald-300">{pct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-emerald-400 transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400"><span className="font-bold text-rose-400">*</span> campo obrigatório</p>
        </header>

        <Bloco numero={1} icone={pj ? <Building2 className="h-5 w-5" /> : <UserRound className="h-5 w-5" />} titulo="Quem vai contratar?" subtitulo="Escolha uma opção">
          <div role="radiogroup" aria-label="Tipo de cliente" className="grid grid-cols-2 gap-2">
            {OPCOES_TIPO_DOCUMENTO.map((o) => {
              const ativo = tipo === o.id;
              return (
                <button key={o.id} type="button" role="radio" aria-checked={ativo} onClick={() => setTipo(o.id)}
                  className={`min-h-16 rounded-2xl border px-2 py-2 text-center text-sm transition ${ativo ? 'border-[#15803D] bg-emerald-50 font-bold text-[#15803D] ring-2 ring-emerald-500/20' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
                  <span className="block">{o.id === 'cnpj' ? 'Sou empresa' : 'Sou pessoa física'}</span>
                  <span className="block text-xs font-normal text-slate-500">uso {o.dica}</span>
                </button>
              );
            })}
          </div>
        </Bloco>

        <Bloco numero={2} icone={pj ? <Building2 className="h-5 w-5" /> : <UserRound className="h-5 w-5" />} titulo={pj ? 'Dados da empresa' : 'Seus dados'} subtitulo={pj ? 'Como aparecem no CNPJ' : 'Como estão nos seus documentos'}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo={pj ? 'Nome da empresa (razão social)' : 'Nome completo'} obrigatorio erro={ruim(nomeOk)} className="sm:col-span-2">
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete={pj ? 'organization' : 'name'} className={ruim(nomeOk) ? inputErro : inputClass} />
            </Campo>
            <Campo rotulo="WhatsApp (com DDD)" obrigatorio erro={ruim(zapOk)} dica="Informe com DDD">
              <input value={whatsapp} inputMode="tel" onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))} placeholder="(82) 90000-0000" className={ruim(zapOk) ? inputErro : inputClass} />
            </Campo>
            <Campo rotulo="E-mail">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </Campo>
            {pj ? (
              <Campo rotulo="CNPJ" obrigatorio erro={ruim(docOk)} dica={avisoCampoDocumento('cnpj', cnpj) || 'Informe um CNPJ válido'}>
                <input value={cnpj} inputMode="numeric" onChange={(e) => setCnpj(mascararCnpj(e.target.value))} placeholder="00.000.000/0000-00" className={ruim(docOk) ? inputErro : inputClass} />
              </Campo>
            ) : (
              <Campo rotulo="CPF" obrigatorio erro={ruim(docOk)} dica={avisoCampoDocumento('cpf', cpf) || 'Informe um CPF válido'}>
                <input value={cpf} inputMode="numeric" onChange={(e) => setCpf(mascararCpf(e.target.value))} placeholder="000.000.000-00" className={ruim(docOk) ? inputErro : inputClass} />
              </Campo>
            )}
            {!pj && (
              <Campo rotulo="RG">
                <input value={rg} onChange={(e) => setRg(e.target.value)} className={inputClass} />
              </Campo>
            )}
            <Campo rotulo="Instagram">
              <input value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@seuperfil" className={inputClass} />
            </Campo>
          </div>
          <div className="border-t border-slate-100 pt-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{pj ? 'Quem assina pela empresa' : 'Mais informações para o contrato'}</p>
            <CamposExtraClienteForm
              tipo={tipo}
              valores={extra}
              onChange={(c, v) => setExtra((a) => ({ ...a, [c]: v }))}
              classeCampo={inputClass}
              classeRotulo="text-sm font-medium text-slate-700"
              mostrarEmergencia={false}
              obrigatorios={pj ? ['responsavel_nome', 'responsavel_cpf'] : []}
              erros={erroExtra}
              ocultar={['razao_social']}
            />
          </div>
        </Bloco>

        <Bloco numero={3} icone={<Home className="h-5 w-5" />} titulo="Endereço" subtitulo="Digite o CEP e o resto se completa sozinho">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="CEP" obrigatorio erro={ruim(cepOk)} dica="Informe os 8 números do CEP">
              <input value={cep} inputMode="numeric" onChange={(e) => setCep(mascararCep(e.target.value))} placeholder="00000-000" className={ruim(cepOk) ? inputErro : inputClass} />
              {buscandoCep && <span className="text-xs text-slate-500">Buscando endereço...</span>}
            </Campo>
            <Campo rotulo="Número" obrigatorio erro={ruim(numeroOk)} dica="Informe o número (ou S/N)"><input value={numero} onChange={(e) => setNumero(e.target.value)} className={ruim(numeroOk) ? inputErro : inputClass} /></Campo>
            <Campo rotulo="Rua" className="sm:col-span-2"><input value={rua} onChange={(e) => setRua(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Complemento"><input value={complemento} onChange={(e) => setComplemento(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Bairro"><input value={bairro} onChange={(e) => setBairro(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Cidade"><input value={cidade} onChange={(e) => setCidade(e.target.value)} className={inputClass} /></Campo>
            <Campo rotulo="Estado (UF)"><input value={uf} maxLength={2} onChange={(e) => setUf(e.target.value.toUpperCase())} className={inputClass} /></Campo>
          </div>
        </Bloco>

        <Bloco numero={4} icone={<MapPin className="h-5 w-5" />} titulo="Onde vai ser o evento ou a sessão?" subtitulo="Se ainda não souber, pode deixar em branco">
          <Campo rotulo="Local (nome e endereço)">
            <input value={localEvento} onChange={(e) => setLocalEvento(e.target.value)} placeholder="Ex.: Espaço Jardins, Rua X, 123 - Maceió" className={inputClass} />
          </Campo>
        </Bloco>

        <Bloco numero={5} icone={<Users className="h-5 w-5" />} titulo="Testemunha" subtitulo="Opcional">
          <label className="flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" checked={temTestemunha} onChange={(e) => setTemTestemunha(e.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-600" />
            Quero incluir uma testemunha no contrato
          </label>
          {temTestemunha && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Nome da testemunha" obrigatorio erro={ruim(testemunhaOk)}><input value={testemunhaNome} onChange={(e) => setTestemunhaNome(e.target.value)} className={ruim(testemunhaOk) ? inputErro : inputClass} /></Campo>
              <Campo rotulo="CPF da testemunha"><input value={testemunhaCpf} inputMode="numeric" onChange={(e) => setTestemunhaCpf(mascararCpf(e.target.value))} className={inputClass} /></Campo>
            </div>
          )}
        </Bloco>

        <label data-erro={ruim(lgpd) ? 'true' : undefined} className={`flex items-start gap-3 rounded-2xl border bg-white p-4 text-sm text-slate-700 ${ruim(lgpd) ? 'border-rose-500 ring-2 ring-rose-500/20' : 'border-slate-200'}`}>
          <input type="checkbox" checked={lgpd} onChange={(e) => setLgpd(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600" />
          <span><ShieldCheck className="mr-1 inline h-4 w-4 text-emerald-700" /><span className="text-rose-600">* </span>Autorizo o uso destes dados apenas para elaborar o orçamento, o contrato e o atendimento, conforme a LGPD.{ruim(lgpd) && <span className="mt-1 block text-xs font-semibold text-rose-600">Marque para poder enviar</span>}</span>
        </label>

        {erro && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{erro}</p>}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-2xl">
          {tentou && faltam > 0 && <p role="alert" className="mb-2 text-center text-xs font-semibold text-rose-600">Faltam {faltam} {faltam === 1 ? 'item obrigatório' : 'itens obrigatórios'}. Os campos em vermelho precisam ser preenchidos.</p>}
          <button type="button" onClick={() => void enviar()} disabled={enviando}
            className={`min-h-14 w-full rounded-2xl px-5 text-base font-bold transition ${faltam === 0 ? 'bg-[#15803D] text-white hover:bg-[#166534]' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}>
            {enviando ? 'Enviando...' : faltam === 0 ? 'Enviar meus dados' : `Faltam ${faltam} ${faltam === 1 ? 'item' : 'itens'} · toque para ver`}
          </button>
        </div>
      </div>
    </main>
  );
}
