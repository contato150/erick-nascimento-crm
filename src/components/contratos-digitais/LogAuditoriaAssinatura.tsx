'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface DadosAuditoria {
  contrato_id: string;
  numero_contrato?: string | null;
  titulo_projeto?: string | null;
  criado_em?: string | null;
  assinado_em?: string | null;
  assinado_ip?: string | null;
  assinado_localizacao?: string | null;
  assinado_nome?: string | null;
  assinado_documento?: string | null;
  hash_documento?: string | null;
  contratada_nome?: string | null;
  contratada_responsavel?: string | null;
  contratada_documento?: string | null;
}

const FUSO = 'America/Sao_Paulo';

function dataHora(valor?: string | null) {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(data);
}

function dataPorExtenso(data: Date) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: 'long', year: 'numeric' }).format(data);
}

function rotuloDocumento(documento: string) {
  const digitos = documento.replace(/\D/g, '');
  if (documento.includes(' / ')) return 'CPF/CNPJ';
  if (digitos.length === 14) return 'CNPJ';
  if (digitos.length === 11) return 'CPF';
  return 'CPF/CNPJ';
}

function nomeContratada(dados: DadosAuditoria) {
  const nome = (dados.contratada_nome || '').trim();
  const responsavel = (dados.contratada_responsavel || '').trim();
  if (nome && responsavel && nome.toLowerCase() !== responsavel.toLowerCase()) return `${nome} — ${responsavel}`;
  return nome || responsavel || 'Parte contratada';
}

/**
 * Página de auditoria da assinatura (documento, hash SHA-256, assinaturas e log com IP e localização).
 * Fica no fim do contrato assinado e sai junto ao imprimir / salvar em PDF.
 */
export default function LogAuditoriaAssinatura({ token }: { token: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [dados, setDados] = useState<DadosAuditoria | null>(null);
  const [geradoEm, setGeradoEm] = useState<Date | null>(null);

  useEffect(() => {
    let ativo = true;
    if (!token) return;
    void supabase.rpc('obter_auditoria_assinatura', { p_token: token }).then(({ data, error }) => {
      if (!ativo || error || !data) return;
      setGeradoEm(new Date());
      setDados(data as DadosAuditoria);
    });
    return () => { ativo = false; };
  }, [supabase, token]);

  if (!dados || !geradoEm) return null;

  const contratada = nomeContratada(dados);
  const contratante = (dados.assinado_nome || 'Contratante').trim();
  const documento = (dados.assinado_documento || '').trim();
  const criadoEm = dados.criado_em || dados.assinado_em;
  const conexao = [
    dados.assinado_ip ? `IP: ${dados.assinado_ip}.` : '',
    dados.assinado_localizacao ? `Localização aproximada por IP: ${dados.assinado_localizacao}.` : '',
  ].filter(Boolean).join(' ');

  const log = [
    { quando: criadoEm, texto: 'Documento gerado pelo titular da conta.' },
    { quando: criadoEm, texto: `Assinado por ${contratada} como parte contratada.` },
    { quando: criadoEm, texto: 'Documento enviado para assinatura.' },
    { quando: dados.assinado_em, texto: `Assinado por ${contratante} como parte contratante${documento ? ` (CPF/CNPJ: ${documento})` : ''}.${conexao ? ` ${conexao}` : ''}` },
    { quando: dados.assinado_em, texto: `Processo de assinatura concluído.${conexao ? ` ${conexao}` : ''}` },
  ];

  return (
    <section aria-label="Log de auditoria da assinatura" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 text-left text-slate-800 sm:p-8 print:mt-0 print:break-before-page print:rounded-none print:border-0 print:p-0">
      <p className="text-right text-xs leading-5 text-slate-500">
        Datas e horários em GMT -03:00 Brasília<br />
        Log gerado em {dataPorExtenso(geradoEm)}.
      </p>

      <h3 className="mt-4 text-xl font-bold text-slate-900">{dados.titulo_projeto || dados.numero_contrato || 'Contrato'}</h3>
      <p className="mt-2 break-all text-xs text-slate-500">Documento número #{dados.contrato_id}</p>
      {dados.hash_documento && (
        <p className="mt-1 break-all text-xs text-slate-500"><strong className="text-slate-600">Hash do documento original (SHA256):</strong> {dados.hash_documento}</p>
      )}

      <div className="my-6 h-px bg-slate-200" />

      <h4 className="text-lg font-bold text-slate-900">Assinaturas</h4>
      <ul className="mt-4 space-y-4">
        <li className="flex gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p className="font-bold uppercase text-slate-900">{contratada}</p>
            {dados.contratada_documento && <p className="text-slate-500">{rotuloDocumento(dados.contratada_documento)}: {dados.contratada_documento}</p>}
            <p className="text-slate-500">Assinou como parte contratada em {dataHora(criadoEm)}</p>
          </div>
        </li>
        <li className="flex gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p className="font-bold uppercase text-slate-900">{contratante}</p>
            {documento && <p className="text-slate-500">{rotuloDocumento(documento)}: {documento}</p>}
            <p className="text-slate-500">Assinou como parte contratante em {dataHora(dados.assinado_em)}</p>
          </div>
        </li>
      </ul>

      <h4 className="mt-8 text-lg font-bold text-slate-900">Log</h4>
      <ol className="mt-3 divide-y divide-slate-100">
        {log.map((item, indice) => (
          <li key={indice} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[11rem_1fr] sm:gap-4 print:grid-cols-[11rem_1fr] print:gap-4">
            <span className="text-xs text-slate-500 sm:text-sm">{dataHora(item.quando)}</span>
            <span className="text-slate-800">{item.texto}</span>
          </li>
        ))}
      </ol>

      <div className="my-6 h-px bg-slate-200" />
      <p className="text-xs leading-5 text-slate-500">
        Localização indicada é aproximada, derivada do endereço de IP. As assinaturas eletrônicas têm validade jurídica prevista na Medida Provisória nº 2.200-2/2001. Este Log é parte integrante do documento nº {dados.contrato_id}.
      </p>
    </section>
  );
}
