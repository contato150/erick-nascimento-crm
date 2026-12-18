'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { AlertTriangle, CalendarDays, Check, ChevronDown, Link2, MessageCircle, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { ObsidianModal } from '@/components/ui/MotionPrimitives';
import { dataLocalHoje } from '@/lib/crm-format';
import {
  adicionarComentarioProducao, atualizarTrabalhoEdicao, criarTrabalhoEdicao, excluirTrabalhoEdicao, listarComentariosProducao,
  listarEquipe, listarHistoricoProducao, moverTrabalhoEdicao,
  type ComentarioProducaoCRM, type EquipeMembroCRM, type EtapaTrabalhoEdicao, type HistoricoProducaoCRM, type TrabalhoEdicaoCRM,
} from '@/lib/crm-service';
import { ETAPAS_PRODUCAO, checklistAoEntrar, iniciais, lerChecklist, rotuloEtapa, situacaoPrazo, somarDias, prazoPadraoDias, type ItemChecklist } from '@/lib/producao';
import { linkWhatsAppComTexto, whatsappDoCliente } from '@/lib/envio-contrato';
import type { ContratoCRM } from '@/components/crm-types';

interface Props {
  trabalhos: TrabalhoEdicaoCRM[];
  onTrabalhosChange: (atualizar: (atuais: TrabalhoEdicaoCRM[]) => TrabalhoEdicaoCRM[]) => void;
  nomeUsuario: string;
  onNotificar: (mensagem: string, erro?: boolean) => void;
  /** Para achar o WhatsApp do cliente e abrir a conversa certa. */
  contratos?: ContratoCRM[];
  clientes?: { nome: string; whatsapp?: string | null }[];
}

const campo = 'min-h-11 w-full rounded-xl border border-linha bg-superficie px-3 text-sm text-texto outline-none focus:border-primaria/60';

function progresso(t: TrabalhoEdicaoCRM) {
  const itens = lerChecklist(t).filter((i) => i.etapa === t.etapa);
  return { feitos: itens.filter((i) => i.feito).length, total: itens.length };
}

function dataCurta(valor?: string | null) {
  if (!valor) return '';
  const [a, m, d] = valor.slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}` : '';
}

export default function ProducaoView({ trabalhos, onTrabalhosChange, nomeUsuario, onNotificar, contratos = [], clientes = [] }: Props) {
  const hoje = dataLocalHoje();
  const [equipe, setEquipe] = useState<EquipeMembroCRM[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroResp, setFiltroResp] = useState('todos');
  const [soAtrasados, setSoAtrasados] = useState(false);
  const [colunaCelular, setColunaCelular] = useState<EtapaTrabalhoEdicao>('backup');
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [entregando, setEntregando] = useState<TrabalhoEdicaoCRM | null>(null);
  const [novo, setNovo] = useState(false);
  const [arquivoAberto, setArquivoAberto] = useState(false);
  const [arrastando, setArrastando] = useState<TrabalhoEdicaoCRM | null>(null);
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  useEffect(() => {
    let ativo = true;
    void listarEquipe().then((lista) => { if (ativo) setEquipe(lista.filter((m) => m.ativo)); }).catch(() => undefined);
    return () => { ativo = false; };
  }, []);

  const nomeResp = (id?: string | null) => equipe.find((m) => m.id === id)?.nome || '';
  const meuMembro = equipe.find((m) => m.nome.trim().toLowerCase() === nomeUsuario.trim().toLowerCase());

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return trabalhos.filter((t) => {
      if (t.arquivado) return false;
      if (termo && ![t.nome, t.cliente_nome, t.tipo].some((v) => String(v || '').toLowerCase().includes(termo))) return false;
      if (filtroResp === 'sem' && t.responsavel_id) return false;
      if (filtroResp !== 'todos' && filtroResp !== 'sem' && t.responsavel_id !== filtroResp) return false;
      if (soAtrasados && (t.etapa === 'entregue' || situacaoPrazo(t.prazo_entrega, hoje).nivel !== 'atrasado')) return false;
      return true;
    });
  }, [trabalhos, busca, filtroResp, soAtrasados, hoje]);

  const entreguesRecentes = filtrados.filter((t) => t.etapa === 'entregue' && (t.entregue_em || t.created_at || '').slice(0, 10) >= (somarDias(hoje, -7) || ''));
  const entreguesAntigos = filtrados.filter((t) => t.etapa === 'entregue' && !entreguesRecentes.includes(t));
  const porEtapa = (e: EtapaTrabalhoEdicao) => e === 'entregue' ? entreguesRecentes : filtrados.filter((t) => t.etapa === e);

  const abertos = trabalhos.filter((t) => !t.arquivado && t.etapa !== 'entregue');
  const atrasados = abertos.filter((t) => situacaoPrazo(t.prazo_entrega, hoje).nivel === 'atrasado').length;

  function substituir(t: TrabalhoEdicaoCRM) {
    onTrabalhosChange((atuais) => atuais.map((i) => (i.id === t.id ? t : i)));
  }

  async function mover(t: TrabalhoEdicaoCRM, para: EtapaTrabalhoEdicao, extras: Parameters<typeof moverTrabalhoEdicao>[4] = {}, entregaConfirmada = false) {
    if (t.etapa === para) return;
    if (para === 'entregue' && !entregaConfirmada && !extras.link_material && !t.link_material) { setEntregando(t); return; }
    try {
      const checklist = checklistAoEntrar(lerChecklist(t), t.tipo, para);
      const atualizado = await moverTrabalhoEdicao(t.id, t.etapa, para, nomeUsuario || 'Você', { checklist, ...extras });
      substituir(atualizado);
      onNotificar(`Movido para ${rotuloEtapa(para)}.`);
    } catch (e) {
      onNotificar(e instanceof Error ? e.message : 'Não foi possível mover. Rode o SQL da Produção no Supabase.', true);
    }
  }

  function aoSoltar(evento: DragEndEvent) {
    setArrastando(null);
    const alvo = evento.over?.id ? String(evento.over.id) : '';
    const t = trabalhos.find((i) => i.id === String(evento.active.id));
    if (t && ETAPAS_PRODUCAO.some((e) => e.chave === alvo)) void mover(t, alvo as EtapaTrabalhoEdicao);
  }

  const detalhe = trabalhos.find((t) => t.id === detalheId) || null;
  const semana = Array.from({ length: 7 }, (_, i) => {
    const dia = somarDias(hoje, i) || hoje;
    return { dia, itens: abertos.filter((t) => t.prazo_entrega?.slice(0, 10) === dia) };
  });

  return (
    <div className="space-y-5">
      <header className="obs-hero relative overflow-hidden rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.02em] text-sucesso">Pós-produção</p>
            <h1 className="mt-1 text-2xl font-bold text-texto">Produção</h1>
            <p className="mt-1 text-sm text-texto-suave">Do backup até a entrega, com responsável e prazo em cada trabalho.</p>
          </div>
          <button type="button" onClick={() => setNovo(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90"><Plus className="h-4 w-4" /> Novo trabalho</button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Resumo rotulo="Em andamento" valor={abertos.length} />
          <Resumo rotulo="Atrasados" valor={atrasados} alerta={atrasados > 0} />
          <Resumo rotulo="Entregues" valor={trabalhos.filter((t) => t.etapa === 'entregue').length} />
        </div>
      </header>

      <section className="obs-card rounded-2xl p-3 sm:p-4">
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave"><CalendarDays className="h-3.5 w-3.5" /> Entregas dos próximos 7 dias</p>
        <div className="grid grid-cols-7 gap-1.5">
          {semana.map(({ dia, itens }) => (
            <div key={dia} className={`min-h-16 rounded-lg border px-0.5 py-1.5 text-center sm:p-1.5 ${itens.length ? 'border-aviso/40 bg-superficie' : 'border-linha'}`}>
              <p className="text-xs text-texto-suave">{dataCurta(dia)}</p>
              <p className={`text-lg font-bold ${itens.length ? 'text-aviso' : 'text-texto-suave'}`}>{itens.length || '·'}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por cliente ou trabalho..." className={`${campo} pl-9`} />
        </div>
        <select value={filtroResp} onChange={(e) => setFiltroResp(e.target.value)} className="min-h-11 rounded-xl border border-linha bg-superficie px-3 text-sm text-texto outline-none focus:border-primaria/60">
          <option value="todos">Toda a equipe</option>
          <option value="sem">Sem responsável</option>
          {equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
        {meuMembro && <button type="button" onClick={() => setFiltroResp(filtroResp === meuMembro.id ? 'todos' : meuMembro.id)} className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${filtroResp === meuMembro.id ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha text-texto'}`}>Minha fila</button>}
        <button type="button" onClick={() => setSoAtrasados((v) => !v)} className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${soAtrasados ? 'border-alerta bg-superficie text-alerta' : 'border-linha text-texto'}`}>Só atrasados</button>
      </div>

      {/* Celular: uma coluna por vez */}
      <div className="lg:hidden">
        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          {ETAPAS_PRODUCAO.map((e) => (
            <button key={e.chave} type="button" onClick={() => setColunaCelular(e.chave)} className={`min-h-11 shrink-0 rounded-full border px-3 py-2 text-xs font-bold ${colunaCelular === e.chave ? 'border-primaria bg-primaria text-texto-sobre-primaria' : 'border-linha text-texto'}`}>
              {e.rotulo} <span className="opacity-70">{porEtapa(e.chave).length}</span>
            </button>
          ))}
        </div>
        <div className="space-y-2.5">
          {porEtapa(colunaCelular).length === 0 && <p className="rounded-xl border border-dashed border-linha p-6 text-center text-sm text-texto-suave">Nenhum trabalho nesta etapa.</p>}
          {porEtapa(colunaCelular).map((t) => <CardTrabalho key={t.id} t={t} hoje={hoje} resp={nomeResp(t.responsavel_id)} onAbrir={() => setDetalheId(t.id)} onMover={(e) => void mover(t, e)} />)}
        </div>
      </div>

      {/* Computador: quadro com arrastar */}
      <DndContext sensors={sensores} onDragStart={(e: DragStartEvent) => setArrastando(trabalhos.find((t) => t.id === String(e.active.id)) || null)} onDragEnd={aoSoltar} onDragCancel={() => setArrastando(null)}>
        <div className="hidden grid-cols-5 gap-3 lg:grid">
          {ETAPAS_PRODUCAO.map((e) => (
            <Coluna key={e.chave} etapa={e.chave} rotulo={e.rotulo} cor={e.cor} quantidade={porEtapa(e.chave).length}>
              {porEtapa(e.chave).map((t) => <Arrastavel key={t.id} id={t.id}><CardTrabalho t={t} hoje={hoje} resp={nomeResp(t.responsavel_id)} onAbrir={() => setDetalheId(t.id)} onMover={(et) => void mover(t, et)} /></Arrastavel>)}
            </Coluna>
          ))}
        </div>
        <DragOverlay>{arrastando && <div className="w-64 opacity-90"><CardTrabalho t={arrastando} hoje={hoje} resp={nomeResp(arrastando.responsavel_id)} onAbrir={() => undefined} onMover={() => undefined} /></div>}</DragOverlay>
      </DndContext>

      {entreguesAntigos.length > 0 && (
        <section className="obs-card rounded-2xl">
          <button type="button" onClick={() => setArquivoAberto((v) => !v)} className="flex min-h-12 w-full items-center justify-between px-4 text-sm font-semibold text-texto">
            Entregues há mais de 7 dias ({entreguesAntigos.length})
            <ChevronDown className={`h-4 w-4 transition ${arquivoAberto ? 'rotate-180' : ''}`} />
          </button>
          {arquivoAberto && <div className="grid gap-2 p-3 pt-0 sm:grid-cols-2 lg:grid-cols-3">{entreguesAntigos.map((t) => <CardTrabalho key={t.id} t={t} hoje={hoje} resp={nomeResp(t.responsavel_id)} onAbrir={() => setDetalheId(t.id)} onMover={(e) => void mover(t, e)} />)}</div>}
        </section>
      )}

      {novo && <NovoTrabalho equipe={equipe} hoje={hoje} onFechar={() => setNovo(false)} onCriado={(t) => { onTrabalhosChange((a) => [t, ...a]); setNovo(false); onNotificar('Trabalho criado em Backup.'); }} onErro={(m) => onNotificar(m, true)} />}
      {detalhe && <DetalheTrabalho key={detalhe.id} t={detalhe} equipe={equipe} hoje={hoje} nomeUsuario={nomeUsuario} onFechar={() => setDetalheId(null)} onSalvo={substituir} onMover={(e) => void mover(detalhe, e)} onExcluir={async () => { try { await excluirTrabalhoEdicao(detalhe.id); onTrabalhosChange((a) => a.filter((i) => i.id !== detalhe.id)); setDetalheId(null); onNotificar('Trabalho removido.'); } catch (e) { onNotificar(e instanceof Error ? e.message : 'Não foi possível remover.', true); } }} onNotificar={onNotificar} />}
      {entregando && <Entrega t={entregando} whatsapp={whatsappDoCliente({ contratoId: entregando.contrato_id, nome: entregando.cliente_nome }, contratos, clientes)} onFechar={() => setEntregando(null)} onConfirmar={(link) => { const t = entregando; setEntregando(null); void mover(t, 'entregue', { link_material: link }, true); }} />}
    </div>
  );
}

function Resumo({ rotulo, valor, alerta }: { rotulo: string; valor: number; alerta?: boolean }) {
  return (
    <div className={`rounded-xl border px-2 py-2.5 ${alerta ? 'border-alerta/40 bg-superficie' : 'border-linha bg-superficie-suave'}`}>
      <p className={`text-xl font-bold ${alerta ? 'text-alerta' : 'text-texto'}`}>{valor}</p>
      <p className="text-xs text-texto-suave">{rotulo}</p>
    </div>
  );
}

function Coluna({ etapa, rotulo, cor, quantidade, children }: { etapa: string; rotulo: string; cor: string; quantidade: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: etapa });
  return (
    <div ref={setNodeRef} className={`min-h-[260px] rounded-2xl border p-2.5 transition ${isOver ? 'border-linha-forte bg-superficie-suave' : 'border-linha bg-superficie-suave'}`}>
      <div className="mb-2.5 flex items-center justify-between px-1">
        <span className="flex items-center gap-2 text-sm font-bold text-texto"><span className="h-2.5 w-2.5 rounded-full" style={{ background: cor }} />{rotulo}</span>
        <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-xs font-semibold text-texto">{quantidade}</span>
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function Arrastavel({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return <div ref={setNodeRef} {...listeners} {...attributes} className={isDragging ? 'opacity-30' : ''}>{children}</div>;
}

function CardTrabalho({ t, hoje, resp, onAbrir, onMover }: { t: TrabalhoEdicaoCRM; hoje: string; resp: string; onAbrir: () => void; onMover: (e: EtapaTrabalhoEdicao) => void }) {
  const prazo = situacaoPrazo(t.prazo_entrega, hoje, t.etapa === 'entregue');
  const { feitos, total } = progresso(t);
  return (
    <div className="obs-card rounded-xl p-3">
      <button type="button" onClick={onAbrir} className="block w-full text-left">
        <p className="text-sm font-semibold leading-snug text-texto">{t.nome}</p>
        <p className="mt-0.5 text-xs text-texto-suave">{[t.cliente_nome, t.tipo].filter(Boolean).join(' · ')}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${prazo.classe}`}>{prazo.rotulo}{t.prazo_entrega ? ` · ${dataCurta(t.prazo_entrega)}` : ''}</span>
          {total > 0 && <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-xs text-texto">{feitos}/{total}</span>}
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-texto-suave">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-superficie-suave text-xs font-bold text-texto">{resp ? iniciais(resp) : <UserRound className="h-3 w-3" />}</span>
          </span>
        </div>
      </button>
      <label className="mt-2 block lg:hidden">
        <span className="sr-only">Mover para</span>
        <select value="" onChange={(e) => e.target.value && onMover(e.target.value as EtapaTrabalhoEdicao)} className="min-h-10 w-full rounded-lg border border-linha bg-superficie px-2 text-xs text-texto">
          <option value="">Mover para...</option>
          {ETAPAS_PRODUCAO.filter((e) => e.chave !== t.etapa).map((e) => <option key={e.chave} value={e.chave}>{e.rotulo}</option>)}
        </select>
      </label>
    </div>
  );
}

function NovoTrabalho({ equipe, hoje, onFechar, onCriado, onErro }: { equipe: EquipeMembroCRM[]; hoje: string; onFechar: () => void; onCriado: (t: TrabalhoEdicaoCRM) => void; onErro: (m: string) => void }) {
  const [nome, setNome] = useState('');
  const [cliente, setCliente] = useState('');
  const [tipo, setTipo] = useState('Casamento');
  const [dataTrabalho, setDataTrabalho] = useState(hoje);
  const [prazo, setPrazo] = useState(somarDias(hoje, 30) || '');
  const [resp, setResp] = useState('');
  const [salvando, setSalvando] = useState(false);
  const falta = !nome.trim() ? 'Falta o nome do trabalho' : '';
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (falta) return;
    setSalvando(true);
    try {
      onCriado(await criarTrabalhoEdicao({ nome: nome.trim(), tipo, etapa: 'backup', prazo_entrega: prazo || null, responsavel_id: resp || null, cliente_nome: cliente.trim() || null, data_trabalho: dataTrabalho || null }));
    } catch (erro) { onErro(erro instanceof Error ? erro.message : 'Não foi possível criar.'); setSalvando(false); }
  }
  return (
    <ObsidianModal open onClose={onFechar} title="Novo trabalho" description="Entra na coluna Backup.">
      <form onSubmit={enviar} className="space-y-3">
        <label className="block text-sm text-texto">Nome do trabalho <span className="text-alerta">*</span><input value={nome} onChange={(e) => setNome(e.target.value)} className={`${campo} mt-1`} placeholder="Ex.: Casamento Ana e João" /></label>
        <label className="block text-sm text-texto">Cliente<input value={cliente} onChange={(e) => setCliente(e.target.value)} className={`${campo} mt-1`} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm text-texto">Tipo<select value={tipo} onChange={(e) => { setTipo(e.target.value); setPrazo(somarDias(dataTrabalho, prazoPadraoDias(e.target.value)) || ''); }} className={`${campo} mt-1`}>{['Casamento', 'Ensaio', 'Aniversário', 'Corporativo', 'Vídeo institucional', 'Formatura', 'Outro'].map((o) => <option key={o}>{o}</option>)}</select></label>
          <label className="block text-sm text-texto">Responsável<select value={resp} onChange={(e) => setResp(e.target.value)} className={`${campo} mt-1`}><option value="">Sem responsável</option>{equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></label>
          <label className="block text-sm text-texto">Data do trabalho<input type="date" value={dataTrabalho} onChange={(e) => { setDataTrabalho(e.target.value); setPrazo(somarDias(e.target.value, prazoPadraoDias(tipo)) || ''); }} className={`${campo} mt-1`} /></label>
          <label className="block text-sm text-texto">Prazo de entrega<input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} className={`${campo} mt-1`} /></label>
        </div>
        <p className="text-xs text-texto-suave"><span className="text-alerta">*</span> obrigatório</p>
        <button type="submit" disabled={Boolean(falta) || salvando} className="min-h-12 w-full rounded-xl bg-primaria text-sm font-bold text-texto-sobre-primaria disabled:bg-superficie-suave disabled:text-texto-suave">{falta || (salvando ? 'Criando...' : 'Criar trabalho')}</button>
      </form>
    </ObsidianModal>
  );
}

function Entrega({ t, whatsapp, onFechar, onConfirmar }: { t: TrabalhoEdicaoCRM; whatsapp: string; onFechar: () => void; onConfirmar: (link: string) => void }) {
  const [link, setLink] = useState(t.link_material || '');
  const mensagem = `Olá${t.cliente_nome ? `, ${t.cliente_nome.split(' ')[0]}` : ''}! Seu material (${t.nome}) está pronto. Acesse aqui: ${link.trim()}`;
  const falta = !link.trim() ? 'Cole o link da galeria' : '';
  return (
    <ObsidianModal open onClose={onFechar} title="Entregar ao cliente" description={t.nome}>
      <div className="space-y-3">
        <label className="block text-sm text-texto">Link da galeria ou pasta <span className="text-texto-suave">(opcional)</span><input value={link} onChange={(e) => setLink(e.target.value)} className={`${campo} mt-1`} placeholder="https://..." /></label>
        <p className="text-xs text-texto-suave">Já entregou por outro meio (por exemplo, a galeria é do cliente)? Pode marcar como entregue sem link.</p>
        {link.trim() && <p className="rounded-xl bg-superficie-suave p-3 text-xs text-texto">{mensagem}</p>}
        {link.trim() && <p className="text-xs text-texto-suave">{whatsapp ? `Vai abrir a conversa com ${t.cliente_nome || 'o cliente'} já com a mensagem.` : 'Não achei o WhatsApp deste cliente: o WhatsApp vai pedir para você escolher o contato.'}</p>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <a href={link.trim() ? linkWhatsAppComTexto(whatsapp, mensagem) : undefined} target="_blank" rel="noreferrer" aria-disabled={Boolean(falta)} className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-sucesso/50 text-sm font-semibold text-sucesso ${falta ? 'pointer-events-none opacity-40' : ''}`}><MessageCircle className="h-4 w-4" /> Abrir no WhatsApp</a>
          <button type="button" onClick={() => onConfirmar(link.trim())} className="min-h-12 flex-1 rounded-xl bg-primaria text-sm font-bold text-texto-sobre-primaria">{falta ? 'Marcar como entregue (sem link)' : 'Marcar como entregue'}</button>
        </div>
      </div>
    </ObsidianModal>
  );
}

function DetalheTrabalho({ t, equipe, hoje, nomeUsuario, onFechar, onSalvo, onMover, onExcluir, onNotificar }: {
  t: TrabalhoEdicaoCRM; equipe: EquipeMembroCRM[]; hoje: string; nomeUsuario: string; onFechar: () => void;
  onSalvo: (t: TrabalhoEdicaoCRM) => void; onMover: (e: EtapaTrabalhoEdicao) => void; onExcluir: () => void; onNotificar: (m: string, erro?: boolean) => void;
}) {
  const [nome, setNome] = useState(t.nome);
  const [prazo, setPrazo] = useState(t.prazo_entrega?.slice(0, 10) || '');
  const [resp, setResp] = useState(t.responsavel_id || '');
  const [link, setLink] = useState(t.link_material || '');
  const [obs, setObs] = useState(t.observacoes || '');
  const [tags, setTags] = useState((t.tags || []).join(', '));
  const [novoItem, setNovoItem] = useState('');
  const [comentario, setComentario] = useState('');
  const [comentarios, setComentarios] = useState<ComentarioProducaoCRM[]>([]);
  const [historico, setHistorico] = useState<HistoricoProducaoCRM[]>([]);
  const [confirmaExcluir, setConfirmaExcluir] = useState(false);
  const checklist = lerChecklist(t);
  const prazoInfo = situacaoPrazo(t.prazo_entrega, hoje, t.etapa === 'entregue');

  useEffect(() => {
    let ativo = true;
    void listarComentariosProducao(t.id).then((l) => { if (ativo) setComentarios(l); });
    void listarHistoricoProducao(t.id).then((l) => { if (ativo) setHistorico(l); });
    return () => { ativo = false; };
  }, [t.id]);

  async function salvar(dados: Parameters<typeof atualizarTrabalhoEdicao>[1], aviso = true) {
    try {
      onSalvo(await atualizarTrabalhoEdicao(t.id, dados));
      if (aviso) onNotificar('Salvo.');
    } catch (e) { onNotificar(e instanceof Error ? e.message : 'Não foi possível salvar. Rode o SQL da Produção no Supabase.', true); }
  }
  const salvarChecklist = (lista: ItemChecklist[]) => void salvar({ checklist: lista }, false);

  async function comentar(e: FormEvent) {
    e.preventDefault();
    if (!comentario.trim()) return;
    try {
      const c = await adicionarComentarioProducao(t.id, nomeUsuario || 'Você', comentario);
      setComentarios((a) => [c, ...a]);
      setComentario('');
    } catch (erro) { onNotificar(erro instanceof Error ? erro.message : 'Não foi possível comentar.', true); }
  }

  return (
    <ObsidianModal open onClose={onFechar} title={t.nome} description={[t.cliente_nome, t.tipo].filter(Boolean).join(' · ')} widthClassName="sm:max-w-2xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${prazoInfo.classe}`}>{prazoInfo.rotulo}</span>
          <label className="ml-auto flex items-center gap-2 text-xs text-texto-suave">Etapa
            <select value={t.etapa} onChange={(e) => onMover(e.target.value as EtapaTrabalhoEdicao)} className="min-h-10 rounded-lg border border-linha bg-superficie px-2 text-sm text-texto">
              {ETAPAS_PRODUCAO.map((e) => <option key={e.chave} value={e.chave}>{e.rotulo}</option>)}
            </select>
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-texto sm:col-span-2">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} onBlur={() => nome.trim() && nome !== t.nome && void salvar({ nome })} className={`${campo} mt-1`} /></label>
          <label className="block text-sm text-texto">Responsável
            <select value={resp} onChange={(e) => { setResp(e.target.value); void salvar({ responsavel_id: e.target.value || null }); }} className={`${campo} mt-1`}><option value="">Sem responsável</option>{equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>
          </label>
          <label className="block text-sm text-texto">Prazo de entrega<input type="date" value={prazo} onChange={(e) => { setPrazo(e.target.value); void salvar({ prazo_entrega: e.target.value || null }); }} className={`${campo} mt-1`} /></label>
          <label className="block text-sm text-texto sm:col-span-2">Link do material
            <div className="mt-1 flex gap-2"><input value={link} onChange={(e) => setLink(e.target.value)} onBlur={() => link !== (t.link_material || '') && void salvar({ link_material: link.trim() || null })} className={campo} placeholder="Pasta, Drive, galeria..." />{t.link_material && <a href={t.link_material} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-linha px-3 text-sm text-texto"><Link2 className="h-4 w-4" /> Abrir</a>}</div>
          </label>
          <label className="block text-sm text-texto sm:col-span-2">Etiquetas (separe por vírgula)<input value={tags} onChange={(e) => setTags(e.target.value)} onBlur={() => void salvar({ tags: tags.split(',').map((x) => x.trim()).filter(Boolean) }, false)} className={`${campo} mt-1`} placeholder="Urgente, Álbum, Vídeo" /></label>
          <label className="block text-sm text-texto sm:col-span-2">Observações<textarea value={obs} onChange={(e) => setObs(e.target.value)} onBlur={() => obs !== (t.observacoes || '') && void salvar({ observacoes: obs })} rows={2} className={`${campo} mt-1 py-2`} /></label>
        </div>

        <section>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Checklist</p>
          <div className="space-y-1.5">
            {checklist.length === 0 && <p className="text-sm text-texto-suave">Sem itens ainda.</p>}
            {checklist.map((item) => (
              <label key={item.id} className="flex min-h-11 items-center gap-3 rounded-lg bg-superficie-suave px-3 text-sm text-texto">
                <input type="checkbox" checked={item.feito} onChange={() => salvarChecklist(checklist.map((i) => (i.id === item.id ? { ...i, feito: !i.feito } : i)))} className="h-5 w-5 accent-primaria" />
                <span className={`flex-1 ${item.feito ? 'text-texto-suave line-through' : ''}`}>{item.texto}</span>
                <span className="text-xs text-texto-suave">{rotuloEtapa(item.etapa)}</span>
              </label>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (!novoItem.trim()) return; salvarChecklist([...checklist, { id: Math.random().toString(36).slice(2, 10), texto: novoItem.trim(), feito: false, etapa: t.etapa }]); setNovoItem(''); }} className="mt-2 flex gap-2">
            <input value={novoItem} onChange={(e) => setNovoItem(e.target.value)} placeholder="Adicionar item..." className={campo} />
            <button type="submit" className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-linha px-3 text-sm text-texto"><Check className="h-4 w-4" /> Incluir</button>
          </form>
        </section>

        <section>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Comentários</p>
          <form onSubmit={comentar} className="flex gap-2"><input value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Escreva um recado para a equipe..." className={campo} /><button type="submit" disabled={!comentario.trim()} className="min-h-11 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria disabled:bg-superficie-suave disabled:text-texto-suave">Enviar</button></form>
          <div className="mt-2 space-y-1.5">{comentarios.map((c) => <p key={c.id} className="rounded-lg bg-superficie-suave px-3 py-2 text-sm text-texto"><span className="font-semibold text-texto">{c.autor || 'Equipe'}</span> <span className="text-xs text-texto-suave">{new Date(c.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><br />{c.texto}</p>)}</div>
        </section>

        {historico.length > 0 && (
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.02em] text-texto-suave">Histórico</p>
            <ul className="space-y-1 text-xs text-texto-suave">{historico.map((h) => <li key={h.id}>{new Date(h.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {h.quem || 'Alguém'} moveu {h.de ? `de ${rotuloEtapa(h.de)} ` : ''}para {rotuloEtapa(h.para)}</li>)}</ul>
          </section>
        )}

        <div className="border-t border-linha pt-3">
          {confirmaExcluir ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-alerta"><AlertTriangle className="h-4 w-4" /> Remover este trabalho? Ele fica 30 dias na Lixeira.
              <button type="button" onClick={onExcluir} className="min-h-10 rounded-lg bg-alerta px-3 font-bold text-sobre-status">Sim, remover</button>
              <button type="button" onClick={() => setConfirmaExcluir(false)} className="min-h-10 rounded-lg border border-linha px-3 text-texto">Cancelar</button></div>
          ) : (
            <button type="button" onClick={() => setConfirmaExcluir(true)} className="inline-flex min-h-10 items-center gap-2 text-sm text-alerta"><Trash2 className="h-4 w-4" /> Remover trabalho</button>
          )}
        </div>
      </div>
    </ObsidianModal>
  );
}
