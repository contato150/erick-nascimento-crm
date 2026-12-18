'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, FileText, MessageCircle, Receipt, Send, Trash2 } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { dataLocalHoje, formatarDataLocal, formatarMoeda } from '@/lib/crm-format';
import { avisarNotasAtualizadas, cancelarNotaFiscal, excluirNotaFiscal, listarNotasFiscais, avisoEnvioNotaAtivo, definirAvisoEnvioNota, marcarNotaEnviada, registrarNotaFiscal, type NotaFiscalCRM } from '@/lib/notas-fiscais';
import { linkWhatsApp } from '@/lib/funil-orcamentos';
import DadosFiscaisModal from '@/components/DadosFiscaisModal';
import { LIMITE_MEI_ANUAL, linkDoEmissor, obterDadosFiscais, type DadosFiscais } from '@/lib/dados-fiscais';
import type { ContratoCRM } from '@/components/crm-types';
import { useConfirmar } from '@/components/ui/Confirmar';

const campo = 'min-h-11 w-full rounded-xl border border-linha bg-superficie px-3 text-sm text-texto outline-none focus:border-primaria/60';

type Filtro = 'sem' | 'naoenviadas' | 'emitidas' | 'todas';

function mensagemNota(nome: string | null | undefined, nota: NotaFiscalCRM) {
  const primeiro = (nome || '').split(' ')[0];
  return `Olá${primeiro ? `, ${primeiro}` : ''}! Segue a sua nota fiscal${nota.numero ? ` nº ${nota.numero}` : ''}.${nota.link_pdf ? ` Acesse aqui: ${nota.link_pdf}` : ''} Qualquer dúvida, é só chamar!`;
}

function textoParaContador(contrato: ContratoCRM, descricao: string) {
  const cli = contrato.clientes;
  return ['Olá! Preciso emitir uma nota fiscal:', `Cliente: ${cli?.nome || ''}`, `CPF/CNPJ: ${cli?.cpf || ''}`, `E-mail: ${cli?.email || ''}`, `Endereço: ${[cli?.endereco, cli?.cep && `CEP ${cli.cep}`].filter(Boolean).join(' · ')}`, `Valor: ${formatarMoeda(contrato.valor_total)}`, `Descrição: ${descricao}`].join('\n');
}

function cancelado(status: string) {
  return /cancel|exclu/i.test(status);
}

export default function NotasFiscaisView({ contratos, onNotificar }: { contratos: ContratoCRM[]; onNotificar: (mensagem: string, erro?: boolean) => void }) {
  const confirmar = useConfirmar();
  const [notas, setNotas] = useState<NotaFiscalCRM[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>('sem');
  const [busca, setBusca] = useState('');
  const [emitindo, setEmitindo] = useState<ContratoCRM | null>(null);
  const [fiscal, setFiscal] = useState<DadosFiscais | null>(null);
  const [fiscalCarregado, setFiscalCarregado] = useState(false);
  const [avisarEnvio, setAvisarEnvio] = useState(true);
  useEffect(() => { const t = setTimeout(() => setAvisarEnvio(avisoEnvioNotaAtivo()), 0); return () => clearTimeout(t); }, []);
  const [editandoFiscal, setEditandoFiscal] = useState(false);

  useEffect(() => {
    let ativo = true;
    void listarNotasFiscais()
      .then((lista) => { if (ativo) { setNotas(lista); setCarregado(true); } })
      .catch(() => { if (ativo) setCarregado(true); });
    void obterDadosFiscais().then((d) => { if (ativo) { setFiscal(d); setFiscalCarregado(true); } });
    return () => { ativo = false; };
  }, []);

  const ativos = useMemo(() => contratos.filter((c) => !cancelado(c.status)), [contratos]);
  const notaDoContrato = (id: string) => notas.find((n) => n.contrato_id === id && n.status === 'emitida');
  const semNota = ativos.filter((c) => !notaDoContrato(c.id));
  const valorSemNota = semNota.reduce((s, c) => s + (Number(c.valor_total) || 0), 0);
  const emitidas = ativos.filter((c) => notaDoContrato(c.id));
  const naoEnviadas = emitidas.filter((c) => !notaDoContrato(c.id)?.enviada_ao_cliente_em);

  const alterarEnvio = async (nota: NotaFiscalCRM, enviada: boolean) => {
    try {
      const n = await marcarNotaEnviada(nota.id, enviada);
      setNotas((a) => a.map((i) => (i.id === n.id ? n : i)));
      avisarNotasAtualizadas();
      onNotificar(enviada ? 'Nota marcada como enviada ao cliente.' : 'Nota marcada como não enviada.');
    } catch (e) { onNotificar(e instanceof Error ? e.message : 'Erro ao atualizar.', true); }
  };

  const lista = (() => {
    const base = filtro === 'sem' ? semNota : filtro === 'naoenviadas' ? naoEnviadas : filtro === 'emitidas' ? emitidas : ativos;
    const termo = busca.trim().toLowerCase();
    return base.filter((c) => !termo || [c.clientes?.nome, c.titulo_projeto, c.numero_contrato].some((v) => String(v || '').toLowerCase().includes(termo)));
  })();

  return (
    <div className="space-y-5">
      <header className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">Fiscal</p>
        <h1 className="mt-1 text-2xl font-bold text-texto">Notas Fiscais</h1>
        <p className="mt-1 text-sm text-texto-suave">Veja quais contratos ainda estão sem nota e guarde número e PDF de cada uma.</p>
        <div className={`mt-4 grid gap-2 text-center ${naoEnviadas.length ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          {naoEnviadas.length > 0 && (
            <button type="button" onClick={() => setFiltro('naoenviadas')} className={`rounded-xl border p-3 text-center transition ${avisarEnvio ? 'border-alerta/40 bg-superficie hover:bg-superficie-suave' : 'border-linha bg-superficie-suave hover:bg-linha/50'}`}><p className={`text-xl font-bold ${avisarEnvio ? 'text-alerta' : 'text-texto'}`}>{naoEnviadas.length}</p><p className={`text-xs ${avisarEnvio ? 'text-alerta' : 'text-texto-suave'}`}>Não enviadas ao cliente</p></button>
          )}
          <div className={`rounded-xl border p-3 ${semNota.length ? 'border-aviso/40 bg-superficie' : 'border-linha bg-superficie-suave'}`}><p className={`text-xl font-bold ${semNota.length ? 'text-aviso' : 'text-texto'}`}>{semNota.length}</p><p className="text-xs text-texto-suave">Sem nota</p></div>
          <div className="rounded-xl border border-linha bg-superficie p-3"><p className="text-xl font-bold text-texto">{emitidas.length}</p><p className="text-xs text-texto-suave">Com nota</p></div>
          <div className="rounded-xl border border-linha bg-superficie p-3"><p className="text-base font-bold text-texto sm:text-xl">{formatarMoeda(valorSemNota)}</p><p className="text-xs text-texto-suave">Falta emitir</p></div>
        </div>
      </header>

      {fiscalCarregado && !fiscal ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aviso/40 bg-superficie p-4">
          <p className="text-sm text-aviso"><span className="font-bold">Antes de começar:</span> diga como você emite suas notas (MEI, Simples Nacional ou contador). Leva 20 segundos.</p>
          <button type="button" onClick={() => setEditandoFiscal(true)} className="min-h-11 rounded-xl bg-aviso px-4 text-sm font-bold text-sobre-status">Configurar agora</button>
        </div>
      ) : fiscal ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-linha bg-superficie px-4 py-2.5 text-sm text-texto">
          <span>Você emite como <b className="text-texto">{fiscal.regime === 'mei' ? 'MEI' : fiscal.regime === 'simples' ? 'Simples Nacional (ME/EPP)' : 'cliente do seu contador'}</b>{fiscal.cidade ? ` · ${fiscal.cidade}` : ''}</span>
          <button type="button" onClick={() => setEditandoFiscal(true)} className="text-xs font-semibold text-sucesso hover:text-sucesso">Alterar</button>
        </div>
      ) : null}
      {fiscal?.regime === 'mei' && (() => {
        const ano = dataLocalHoje().slice(0, 4);
        const total = notas.filter((n) => n.status === 'emitida' && (n.data_emissao || n.created_at || '').slice(0, 4) === ano).reduce((s, n) => s + (Number(n.valor) || 0), 0);
        const pct = Math.min(100, Math.round((total / LIMITE_MEI_ANUAL) * 100));
        return (
          <div className={`rounded-xl border p-3 text-sm ${pct >= 80 ? 'border-alerta/40 bg-superficie' : 'border-linha bg-superficie-suave'}`}>
            <p className="text-texto">Notas emitidas em {ano}: <b>{formatarMoeda(total)}</b> de {formatarMoeda(LIMITE_MEI_ANUAL)} (limite anual do MEI)</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-suave"><div className={`h-full rounded-full ${pct >= 80 ? 'bg-alerta' : 'bg-primaria'}`} style={{ width: `${pct}%` }} /></div>
            {pct >= 80 && <p className="mt-1.5 text-xs text-alerta">Você está perto do limite. Fale com seu contador.</p>}
          </div>
        );
      })()}

      <ol className="grid gap-2 sm:grid-cols-3" aria-label="Como funciona">
        {[
          ['1', 'Emitir', 'Toque em Emitir nota. Os dados do cliente já estão prontos para copiar no portal onde você emite.'],
          ['2', 'Registrar', 'Depois de emitir, volte aqui e guarde o número e o link do PDF. Assim você vê quais contratos já têm nota.'],
          ['3', 'Enviar ao cliente (opcional)', 'Se quiser, envie pelo WhatsApp. O CRM só registra se foi enviada ou não. Você decide se quer ser avisado.'],
        ].map(([n, titulo, texto]) => (
          <li key={n} className="flex items-start gap-3 rounded-xl border border-linha bg-superficie p-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-superficie-suave text-sm font-bold text-sucesso">{n}</span>
            <span className="text-xs text-texto-suave"><span className="block text-sm font-semibold text-texto">{titulo}</span>{texto}</span>
          </li>
        ))}
      </ol>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-linha bg-superficie p-3 text-sm text-texto">
        <input type="checkbox" checked={avisarEnvio} onChange={(e) => { setAvisarEnvio(e.target.checked); definirAvisoEnvioNota(e.target.checked); }} className="mt-0.5 h-4 w-4 accent-primaria" />
        <span>Me avisar quando uma nota ainda não foi enviada ao cliente. <span className="text-texto-suave">Desligue se você não costuma enviar. O registro de enviada ou não continua nos contratos.</span></span>
      </label>

      <details className="group rounded-xl border border-linha bg-superficie p-3 text-sm text-texto">
        <summary className="cursor-pointer list-none font-semibold text-texto">Quais códigos usar na nota? <span className="font-normal text-texto-suave">(CNAE e código do serviço)</span></summary>
        <div className="mt-3 space-y-3 text-xs leading-relaxed text-texto-suave">
          <p><b className="text-texto">CNAE</b> é a atividade registrada no seu CNPJ. O <b className="text-texto">código do serviço</b> é o que você escolhe na hora de emitir a nota. São duas coisas diferentes.</p>
          <div>
            <p className="font-semibold text-texto">CNAEs mais comuns de fotografia e vídeo</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li><b>7420-0/01</b> Fotografia (produção de fotografias, exceto aérea e submarina)</li>
              <li><b>7420-0/04</b> Filmagem de festas e eventos</li>
              <li><b>7420-0/02</b> Fotografia aérea e submarina (drone, por exemplo)</li>
              <li><b>5911-1/99</b> Produção de vídeos e conteúdo audiovisual</li>
              <li><b>5912-0/99</b> Edição e pós-produção de vídeo</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-texto">Código do serviço</p>
            <p className="mt-1">Fotografia, filmagem e edição costumam usar o item <b>13.02</b> da lista nacional de serviços (Fotografia e cinematografia). No portal nacional ele aparece com mais dígitos, como <b>13.02.01</b>. Anote o que a sua prefeitura pedir em Dados fiscais e use sempre o mesmo.</p>
          </div>
          <p className="rounded-lg bg-superficie p-2 text-aviso border border-aviso/40">Atenção: essa lista é um guia geral. Cada prefeitura pode ter nomes e alíquotas próprios, e o MEI só pode emitir para as atividades que constam no seu cadastro. Confirme com seu contador antes de emitir.</p>
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-2">
        {([['sem', `Sem nota (${semNota.length})`], ...(naoEnviadas.length ? [['naoenviadas', `Não enviadas (${naoEnviadas.length})`] as const] : []), ['emitidas', `Com nota (${emitidas.length})`], ['todas', `Todos (${ativos.length})`]] as const).map(([id, rotulo]) => (
          <button key={id} type="button" onClick={() => setFiltro(id)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${filtro === id ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha text-texto'}`}>{rotulo}</button>
        ))}
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente ou contrato..." className={`${campo} min-w-[200px] flex-1`} />
      </div>

      {!carregado && <p className="text-sm text-texto-suave">Carregando...</p>}
      <div className="space-y-2.5">
        {carregado && lista.length === 0 && <p className="rounded-xl border border-dashed border-linha p-8 text-center text-sm text-texto-suave">{filtro === 'sem' ? 'Todos os contratos já têm nota.' : filtro === 'naoenviadas' ? 'Todas as notas já foram enviadas aos clientes.' : 'Nenhum contrato aqui.'}</p>}
        {lista.map((c) => {
          const nota = notaDoContrato(c.id);
          return (
            <div key={c.id} className="obs-card flex flex-wrap items-center gap-3 rounded-xl p-3 sm:p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-texto">{c.clientes?.nome || c.titulo_projeto}</p>
                <p className="text-xs text-texto-suave">{[c.numero_contrato, c.titulo_projeto, formatarMoeda(c.valor_total)].filter(Boolean).join(' · ')}</p>
              </div>
              {nota ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-superficie px-2.5 py-1 text-xs font-semibold text-sucesso border-sucesso/50 border">Nota {nota.numero || ''} · {formatarDataLocal(nota.data_emissao)}</span>
                  {nota.enviada_ao_cliente_em ? (
                    <button type="button" title="Desfazer: marcar como não enviada" onClick={() => void alterarEnvio(nota, false)} className="inline-flex items-center gap-1 rounded-full bg-superficie px-2.5 py-1 text-xs font-semibold text-sucesso border-sucesso/50 border"><Check className="h-3.5 w-3.5" /> Enviada em {formatarDataLocal(nota.enviada_ao_cliente_em)}</button>
                  ) : (
                    <>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${avisarEnvio ? 'bg-superficie text-alerta border-alerta/40 border' : 'bg-superficie-suave text-texto'}`}>{avisarEnvio && <AlertTriangle className="h-3.5 w-3.5" />} Não enviada ao cliente</span>
                      {c.clientes?.whatsapp && (
                        <a href={linkWhatsApp(c.clientes.whatsapp, mensagemNota(c.clientes.nome, nota)) || '#'} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-sucesso/40 px-3 text-xs font-semibold text-sucesso"><MessageCircle className="h-3.5 w-3.5" /> Enviar pelo WhatsApp</a>
                      )}
                      <button type="button" onClick={() => void alterarEnvio(nota, true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-linha px-3 text-xs font-semibold text-texto"><Send className="h-3.5 w-3.5" /> Já enviei</button>
                    </>
                  )}
                  {nota.link_pdf && <a href={nota.link_pdf} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-linha px-3 text-xs font-semibold text-texto"><FileText className="h-3.5 w-3.5" /> PDF</a>}
                  <button type="button" onClick={async () => { try { const n = await cancelarNotaFiscal(nota.id); setNotas((a) => a.map((i) => (i.id === n.id ? n : i))); onNotificar('Nota marcada como cancelada.'); } catch (e) { onNotificar(e instanceof Error ? e.message : 'Erro ao cancelar.', true); } }} className="min-h-10 rounded-lg px-3 text-xs text-texto-suave hover:text-alerta">Cancelar nota</button>
                </div>
              ) : (
                <button type="button" onClick={() => setEmitindo(c)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90"><Receipt className="h-4 w-4" /> Emitir nota</button>
              )}
            </div>
          );
        })}
      </div>

      {editandoFiscal && <DadosFiscaisModal inicial={fiscal} onFechar={() => setEditandoFiscal(false)} onSalvo={(d) => { setFiscal(d); setEditandoFiscal(false); onNotificar('Dados fiscais salvos.'); }} onErro={(m) => onNotificar(m, true)} />}
      {emitindo && <EmitirNota fiscal={fiscal} contrato={emitindo} onFechar={() => setEmitindo(null)} onRegistrada={(n) => { setNotas((a) => [n, ...a]); setEmitindo(null); avisarNotasAtualizadas(); onNotificar(n.enviada_ao_cliente_em ? 'Nota registrada.' : 'Nota registrada. Falta enviar ao cliente.'); }} onErro={(m) => onNotificar(m, true)} />}
      {notas.some((n) => n.status === 'cancelada') && (
        <section className="obs-card rounded-2xl p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Notas canceladas</p>
          {notas.filter((n) => n.status === 'cancelada').map((n) => (
            <div key={n.id} className="flex items-center justify-between gap-2 py-1.5 text-sm text-texto">
              <span>Nota {n.numero || '—'} · {formatarMoeda(n.valor)}</span>
              <button type="button" aria-label="Remover registro" onClick={async () => { if (!(await confirmar({ titulo: 'Remover este registro de nota?', texto: 'A nota emitida na prefeitura NÃO é cancelada. Só o registro some daqui do CRM.', botao: 'Remover' }))) return; try { await excluirNotaFiscal(n.id); setNotas((a) => a.filter((i) => i.id !== n.id)); } catch (e) { onNotificar(e instanceof Error ? e.message : 'Erro ao remover.', true); } }} className="text-texto-suave hover:text-alerta"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function Copiavel({ rotulo, valor }: { rotulo: string; valor: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg bg-superficie-suave px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs uppercase tracking-[0.02em] text-texto-suave">{rotulo}</p>
        <p className="break-words text-sm text-texto">{valor || '—'}</p>
      </div>
      <button type="button" disabled={!valor} aria-label={`Copiar ${rotulo}`} onClick={() => { void navigator.clipboard?.writeText(valor).then(() => { setOk(true); window.setTimeout(() => setOk(false), 1500); }).catch(() => undefined); }} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-linha text-texto disabled:opacity-30">
        {ok ? <Check className="h-4 w-4 text-sucesso" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

function EmitirNota({ fiscal, contrato, onFechar, onRegistrada, onErro }: { fiscal: DadosFiscais | null; contrato: ContratoCRM; onFechar: () => void; onRegistrada: (n: NotaFiscalCRM) => void; onErro: (m: string) => void }) {
  const cli = contrato.clientes;
  const descricao = `Prestação de serviços de ${contrato.tipo_trabalho || 'fotografia e filmagem'}${contrato.titulo_projeto ? ` — ${contrato.titulo_projeto}` : ''}${contrato.data_evento ? `, evento em ${formatarDataLocal(contrato.data_evento)}` : ''}${contrato.numero_contrato ? `, conforme contrato ${contrato.numero_contrato}` : ''}.`;
  const [numero, setNumero] = useState('');
  const [data, setData] = useState(dataLocalHoje());
  const [link, setLink] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [jaEnviada, setJaEnviada] = useState(false);
  const falta = !numero.trim() ? 'Falta o número da nota' : '';

  async function registrar(e: FormEvent) {
    e.preventDefault();
    if (falta) return;
    setSalvando(true);
    try {
      onRegistrada(await registrarNotaFiscal({ contrato_id: contrato.id, numero, data_emissao: data, valor: Number(contrato.valor_total) || 0, link_pdf: link, jaEnviada }));
    } catch (erro) { onErro(erro instanceof Error ? erro.message : 'Não foi possível registrar.'); setSalvando(false); }
  }

  return (
    <ObsidianModal open onClose={onFechar} title="Emitir nota fiscal" description={`${cli?.nome || contrato.titulo_projeto} · ${formatarMoeda(contrato.valor_total)}`} widthClassName="sm:max-w-xl">
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">{fiscal?.regime === 'contador' ? '1. Envie os dados para o contador emitir' : '1. Copie os dados e emita no portal'}</p>
          <div className="space-y-1.5">
            <Copiavel rotulo="Nome do cliente" valor={cli?.nome || ''} />
            <Copiavel rotulo="CPF ou CNPJ" valor={cli?.cpf || ''} />
            <Copiavel rotulo="E-mail" valor={cli?.email || ''} />
            <Copiavel rotulo="Endereço" valor={[cli?.endereco, cli?.cep && `CEP ${cli.cep}`].filter(Boolean).join(' · ')} />
            <Copiavel rotulo="Valor" valor={String(Number(contrato.valor_total) || 0).replace('.', ',')} />
            <Copiavel rotulo="Descrição do serviço" valor={descricao} />
          </div>
          {fiscal?.regime === 'simples' && (
            <div className="mt-1.5 space-y-1.5">
              <Copiavel rotulo="Código do serviço" valor={fiscal.codigo_servico} />
              <Copiavel rotulo="Alíquota (%)" valor={fiscal.aliquota} />
            </div>
          )}
          {fiscal?.regime === 'contador' ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              {fiscal.contador_whatsapp && <a href={linkWhatsApp(fiscal.contador_whatsapp, textoParaContador(contrato, descricao)) || '#'} target="_blank" rel="noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-sucesso/50 text-sm font-semibold text-sucesso"><MessageCircle className="h-4 w-4" /> Enviar para {fiscal.contador_nome || 'o contador'} (WhatsApp)</a>}
              {fiscal.contador_email && <a href={`mailto:${fiscal.contador_email}?subject=${encodeURIComponent('Emitir nota fiscal')}&body=${encodeURIComponent(textoParaContador(contrato, descricao))}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-linha-forte text-sm font-semibold text-texto">Enviar por e-mail</a>}
            </div>
          ) : (
            <a href={linkDoEmissor(fiscal)} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-sucesso/50 text-sm font-semibold text-sucesso"><ExternalLink className="h-4 w-4" /> {fiscal?.regime === 'simples' && fiscal.link_emissor.trim() ? 'Abrir o emissor da prefeitura' : 'Abrir o emissor nacional (gov.br)'}</a>
          )}
        </div>
        <form onSubmit={registrar} className="space-y-3 border-t border-linha pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">2. Depois de emitir, registre aqui · 3. Marque se já enviou</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm text-texto">Número da nota <span className="text-alerta">*</span><input value={numero} onChange={(e) => setNumero(e.target.value)} className={`${campo} mt-1`} /></label>
            <label className="block text-sm text-texto">Data de emissão<input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${campo} mt-1`} /></label>
          </div>
          <label className="block text-sm text-texto">Link do PDF (opcional)<input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link no Drive ou na pasta do cliente" className={`${campo} mt-1`} /></label>
 <label className="flex items-start gap-3 rounded-xl bg-superficie-suave p-3 text-sm text-texto"><input type="checkbox" checked={jaEnviada} onChange={(e) => setJaEnviada(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primaria" /><span>Esta nota já foi enviada ao cliente<span className="block text-xs text-texto-suave">Se não marcar, ela fica em vermelho como Não enviada até você enviar.</span></span></label>
          <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
          <button type="submit" disabled={Boolean(falta) || salvando} className="min-h-12 w-full rounded-xl bg-primaria text-sm font-bold text-texto-sobre-primaria disabled:bg-superficie-suave disabled:text-texto-suave">{falta || (salvando ? 'Salvando...' : 'Registrar nota emitida')}</button>
        </form>
      </div>
    </ObsidianModal>
  );
}
