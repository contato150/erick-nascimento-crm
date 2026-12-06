// Módulo Conteúdo (Marketing): tipos, regras e acesso ao banco.
// Tudo aqui roda no navegador com a sessão do usuário (RLS por user_id).
import { createClient } from '@/lib/supabase/client';

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export type RedeConteudo = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'linkedin' | 'outro';
export type FormatoConteudo = 'reels' | 'carrossel' | 'foto' | 'story' | 'video' | 'shorts';
export type EtapaConteudo = 'pauta' | 'producao' | 'pronto' | 'aprovacao' | 'aprovado' | 'agendado' | 'postado' | 'arquivado';
export type StatusAprovacao = 'pendente' | 'aprovado' | 'ajustes' | 'reprovado';
export type StatusCaptacao = 'agendada' | 'gravada' | 'cancelada';

export interface PerfilConteudo {
  id: string;
  nome: string;
  arroba: string;
  rede: RedeConteudo;
  cliente_id: string | null;
  cor: string;
  linha_editorial: string;
  meta_posts_mes: number;
  ativo: boolean;
  created_at?: string;
}

export interface ItemConteudo {
  id: string;
  perfil_id: string;
  titulo: string;
  roteiro: string;
  legenda: string;
  tema: string;
  formato: FormatoConteudo;
  etapa: EtapaConteudo;
  data_publicacao: string | null;
  hora: string | null;
  responsavel_id: string | null;
  data_comemorativa: string;
  link_publicado: string;
  aprovacao_status: StatusAprovacao;
  aprovacao_nome: string;
  aprovacao_respondida_em: string | null;
  resposta_vista: boolean;
  ordem: number;
  created_at: string;
  updated_at: string;
}

export interface ArquivoConteudo {
  id: string;
  item_id: string;
  storage_path: string;
  nome: string;
  tipo: string;
  ordem: number;
}

export interface ComentarioConteudo {
  id: string;
  item_id: string;
  arquivo_id: string | null;
  autor: 'equipe' | 'cliente';
  nome_autor: string;
  texto: string;
  criado_em: string;
}

export interface LinkAprovacao {
  id: string;
  token: string;
  perfil_id: string | null;
  item_ids: string[];
  expira_em: string;
  criado_em: string;
}

export interface ItemChecklistCaptacao { id: string; texto: string; feito: boolean }
export interface ParticipanteCaptacao { id: string; nome: string }

export interface CaptacaoConteudo {
  id: string;
  perfil_id: string | null;
  titulo: string;
  data: string;
  hora: string | null;
  local: string;
  roteiro: string;
  item_ids: string[];
  checklist: ItemChecklistCaptacao[];
  participantes: ParticipanteCaptacao[];
  status: StatusCaptacao;
  created_at?: string;
}

export interface DadosConteudo {
  perfis: PerfilConteudo[];
  itens: ItemConteudo[];
  arquivos: ArquivoConteudo[];
  captacoes: CaptacaoConteudo[];
}

/* -------------------------------------------------------------------------- */
/* Rótulos e cores                                                             */
/* -------------------------------------------------------------------------- */

export const REDES: Array<{ chave: RedeConteudo; rotulo: string }> = [
  { chave: 'instagram', rotulo: 'Instagram' },
  { chave: 'tiktok', rotulo: 'TikTok' },
  { chave: 'youtube', rotulo: 'YouTube' },
  { chave: 'facebook', rotulo: 'Facebook' },
  { chave: 'linkedin', rotulo: 'LinkedIn' },
  { chave: 'outro', rotulo: 'Outra rede' },
];

export const FORMATOS: Array<{ chave: FormatoConteudo; rotulo: string; dica: string }> = [
  { chave: 'reels', rotulo: 'Reels', dica: 'Vídeo vertical curto' },
  { chave: 'carrossel', rotulo: 'Carrossel', dica: 'Várias imagens no mesmo post' },
  { chave: 'foto', rotulo: 'Foto', dica: 'Uma imagem no feed' },
  { chave: 'story', rotulo: 'Story', dica: 'Some em 24 horas' },
  { chave: 'video', rotulo: 'Vídeo', dica: 'Vídeo longo ou horizontal' },
  { chave: 'shorts', rotulo: 'Shorts', dica: 'Vídeo curto do YouTube' },
];

export interface InfoEtapa { chave: EtapaConteudo; rotulo: string; cor: string; dica: string }

/** Ordem do quadro. "Arquivado" fica fora do quadro principal. */
export const ETAPAS_CONTEUDO: InfoEtapa[] = [
  { chave: 'pauta', rotulo: 'Pauta', cor: '#A1A1AA', dica: 'Ideia guardada' },
  { chave: 'producao', rotulo: 'Produção', cor: '#38BDF8', dica: 'Gravando, editando ou criando' },
  { chave: 'pronto', rotulo: 'Pronto', cor: '#A78BFA', dica: 'Feito, falta revisar ou mandar ao cliente' },
  { chave: 'aprovacao', rotulo: 'Em aprovação', cor: '#F59E0B', dica: 'Esperando o cliente responder' },
  { chave: 'aprovado', rotulo: 'Aprovado', cor: '#10B981', dica: 'Cliente aprovou' },
  { chave: 'agendado', rotulo: 'Agendado', cor: '#D4AF37', dica: 'Programado para sair' },
  { chave: 'postado', rotulo: 'Postado', cor: '#F472B6', dica: 'Já está no ar' },
];
export const ETAPA_ARQUIVADO: InfoEtapa = { chave: 'arquivado', rotulo: 'Arquivado', cor: '#52525B', dica: 'Fora do planejamento' };

export function infoEtapa(etapa: EtapaConteudo): InfoEtapa {
  return ETAPAS_CONTEUDO.find((e) => e.chave === etapa) || ETAPA_ARQUIVADO;
}

export const APROVACAO: Record<StatusAprovacao, { rotulo: string; tom: 'neutro' | 'positivo' | 'atencao' | 'perigo' }> = {
  pendente: { rotulo: 'Aguardando resposta', tom: 'neutro' },
  aprovado: { rotulo: 'Aprovado pelo cliente', tom: 'positivo' },
  ajustes: { rotulo: 'Cliente pediu ajustes', tom: 'atencao' },
  reprovado: { rotulo: 'Reprovado pelo cliente', tom: 'perigo' },
};

export const CORES_PERFIL = ['#10B981', '#D4AF37', '#38BDF8', '#F472B6', '#A78BFA', '#F59E0B', '#FB7185', '#22D3EE', '#84CC16', '#E879F9'];

const CORES_TEMA = ['#38BDF8', '#F472B6', '#A78BFA', '#F59E0B', '#10B981', '#FB7185', '#22D3EE', '#84CC16', '#E879F9', '#D4AF37'];

/** Cor de cada tema. Com a lista de todos os temas, cada um ganha uma cor diferente (até 10). */
export function corDoTema(tema: string, todosTemas?: string[]) {
  const texto = tema.trim().toLowerCase();
  if (!texto) return '#71717A';
  const posicao = todosTemas ? todosTemas.findIndex((t) => t.trim().toLowerCase() === texto) : -1;
  if (posicao >= 0) return CORES_TEMA[posicao % CORES_TEMA.length];
  let soma = 0;
  for (let i = 0; i < texto.length; i += 1) soma = (soma * 31 + texto.charCodeAt(i)) >>> 0;
  return CORES_TEMA[soma % CORES_TEMA.length];
}

export const CHECKLIST_CAPTACAO_PADRAO = [
  'Câmera', 'Lentes', 'Baterias carregadas', 'Cartões de memória vazios', 'Microfone', 'Tripé', 'Luz', 'Roteiro impresso ou no celular',
];

export function novoIdLocal() {
  return Math.random().toString(36).slice(2, 10);
}

export function checklistPadrao(): ItemChecklistCaptacao[] {
  return CHECKLIST_CAPTACAO_PADRAO.map((texto) => ({ id: novoIdLocal(), texto, feito: false }));
}

/* -------------------------------------------------------------------------- */
/* Datas                                                                       */
/* -------------------------------------------------------------------------- */

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const DIAS_SEMANA_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function chaveDia(ano: number, mes0: number, dia: number) {
  return `${ano}-${String(mes0 + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function somarDiasData(data: string, dias: number) {
  const base = new Date(`${data.slice(0, 10)}T12:00:00`);
  base.setDate(base.getDate() + dias);
  return chaveDia(base.getFullYear(), base.getMonth(), base.getDate());
}

export function diasEntre(de: string, ate: string) {
  const a = new Date(`${de.slice(0, 10)}T12:00:00`).getTime();
  const b = new Date(`${ate.slice(0, 10)}T12:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

export function dataCurta(valor?: string | null) {
  if (!valor) return '';
  const [, m, d] = valor.slice(0, 10).split('-');
  return m && d ? `${d}/${m}` : '';
}

export function diaDaSemana(valor: string) {
  return DIAS_SEMANA_CURTOS[new Date(`${valor.slice(0, 10)}T12:00:00`).getDay()];
}

export function horaCurta(valor?: string | null) {
  return valor ? valor.slice(0, 5) : '';
}

/** Etapas em que o post ainda precisa sair (conta para "atrasado"). */
const ETAPAS_EM_ABERTO: EtapaConteudo[] = ['pauta', 'producao', 'pronto', 'aprovacao', 'aprovado'];

export function estaAtrasado(item: Pick<ItemConteudo, 'etapa' | 'data_publicacao'>, hoje: string) {
  return Boolean(hoje && item.data_publicacao && ETAPAS_EM_ABERTO.includes(item.etapa) && item.data_publicacao.slice(0, 10) < hoje);
}

/** Posts que contam para a meta do mês (já no planejamento, não pauta solta nem arquivado). */
export function contaParaMeta(item: ItemConteudo) {
  return item.etapa !== 'arquivado' && item.etapa !== 'pauta';
}

/* -------------------------------------------------------------------------- */
/* Banco                                                                       */
/* -------------------------------------------------------------------------- */

export class ModuloConteudoInativo extends Error {
  constructor() {
    super('O módulo Conteúdo ainda não foi ativado no banco de dados.');
    this.name = 'ModuloConteudoInativo';
  }
}

type ErroSupabase = { code?: string; message: string } | null;

function tabelaFaltando(erro: ErroSupabase) {
  if (!erro) return false;
  const msg = erro.message.toLowerCase();
  return erro.code === '42P01' || erro.code === 'PGRST205' || erro.code === 'PGRST204' || msg.includes('does not exist') || msg.includes('schema cache');
}

function falhar(erro: ErroSupabase, contexto: string): never {
  if (tabelaFaltando(erro)) throw new ModuloConteudoInativo();
  throw new Error(`${contexto}${erro?.message ? ` (${erro.message})` : ''}`);
}

const supabase = () => createClient();

function lerLista<T>(valor: unknown): T[] {
  return Array.isArray(valor) ? (valor as T[]) : [];
}

function normalizarCaptacao(c: Record<string, unknown>): CaptacaoConteudo {
  return {
    ...(c as unknown as CaptacaoConteudo),
    item_ids: lerLista<string>(c.item_ids),
    checklist: lerLista<ItemChecklistCaptacao>(c.checklist).filter((i) => i && typeof i.texto === 'string'),
    participantes: lerLista<ParticipanteCaptacao>(c.participantes).filter((p) => p && typeof p.nome === 'string'),
  };
}

export async function carregarConteudo(): Promise<DadosConteudo> {
  const cliente = supabase();
  const [perfis, itens, arquivos, captacoes] = await Promise.all([
    cliente.from('conteudo_perfis').select('*').order('created_at', { ascending: true }),
    cliente.from('conteudo_itens').select('*').order('data_publicacao', { ascending: true, nullsFirst: false }).order('ordem', { ascending: true }).limit(3000),
    cliente.from('conteudo_arquivos').select('id, item_id, storage_path, nome, tipo, ordem').order('ordem', { ascending: true }).limit(6000),
    cliente.from('conteudo_captacoes').select('*').order('data', { ascending: true }).limit(500),
  ]);
  if (perfis.error) falhar(perfis.error, 'Não foi possível carregar os perfis');
  if (itens.error) falhar(itens.error, 'Não foi possível carregar os conteúdos');
  if (arquivos.error) falhar(arquivos.error, 'Não foi possível carregar os arquivos');
  if (captacoes.error) falhar(captacoes.error, 'Não foi possível carregar as captações');
  return {
    perfis: (perfis.data || []) as PerfilConteudo[],
    itens: (itens.data || []) as ItemConteudo[],
    arquivos: (arquivos.data || []) as ArquivoConteudo[],
    captacoes: ((captacoes.data || []) as Record<string, unknown>[]).map(normalizarCaptacao),
  };
}

/** Quantos conteúdos têm resposta nova do cliente (para o sino). Zero se o módulo não existe. */
export async function contarRespostasNovasConteudo() {
  const { count, error } = await supabase().from('conteudo_itens').select('id', { count: 'exact', head: true }).eq('resposta_vista', false);
  return error ? 0 : count || 0;
}

export const EVENTO_CONTEUDO_ATUALIZADO = 'crm:conteudo-atualizado';
export function avisarConteudoAtualizado() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_CONTEUDO_ATUALIZADO));
}

export type PerfilInput = Omit<PerfilConteudo, 'id' | 'created_at'>;

export async function salvarPerfil(dados: PerfilInput, id?: string): Promise<PerfilConteudo> {
  const consulta = id
    ? supabase().from('conteudo_perfis').update(dados).eq('id', id).select('*').single()
    : supabase().from('conteudo_perfis').insert(dados).select('*').single();
  const { data, error } = await consulta;
  if (error) falhar(error, 'Não foi possível salvar o perfil');
  return data as PerfilConteudo;
}

export async function excluirPerfil(id: string, caminhos: string[]) {
  if (caminhos.length) await supabase().storage.from('conteudo').remove(caminhos);
  const { error } = await supabase().from('conteudo_perfis').delete().eq('id', id);
  if (error) falhar(error, 'Não foi possível excluir o perfil');
}

export type ItemInput = Partial<Omit<ItemConteudo, 'id' | 'created_at' | 'updated_at'>> & { perfil_id: string; titulo: string };

export async function criarItem(dados: ItemInput): Promise<ItemConteudo> {
  const { data, error } = await supabase().from('conteudo_itens').insert(dados).select('*').single();
  if (error) falhar(error, 'Não foi possível criar o conteúdo');
  return data as ItemConteudo;
}

export async function atualizarItem(id: string, dados: Partial<ItemConteudo>): Promise<ItemConteudo> {
  const { id: _ignorado, created_at: _c, updated_at: _u, ...limpo } = dados;
  void _ignorado; void _c; void _u;
  const { data, error } = await supabase().from('conteudo_itens').update(limpo).eq('id', id).select('*').single();
  if (error) falhar(error, 'Não foi possível salvar o conteúdo');
  return data as ItemConteudo;
}

/** Ajustes automáticos ao trocar de etapa (ex.: entrar em aprovação zera a resposta). */
export function extrasAoMudarEtapa(item: ItemConteudo, para: EtapaConteudo): Partial<ItemConteudo> {
  const extras: Partial<ItemConteudo> = { etapa: para };
  if (para === 'aprovacao' && item.aprovacao_status !== 'pendente') {
    extras.aprovacao_status = 'pendente';
    extras.aprovacao_nome = '';
    extras.aprovacao_respondida_em = null;
  }
  if (para === 'aprovado' && item.aprovacao_status === 'pendente') extras.aprovacao_status = 'aprovado';
  return extras;
}

export async function excluirItem(item: ItemConteudo, arquivos: ArquivoConteudo[]) {
  const caminhos = arquivos.filter((a) => a.item_id === item.id).map((a) => a.storage_path);
  if (caminhos.length) await supabase().storage.from('conteudo').remove(caminhos);
  const { error } = await supabase().from('conteudo_itens').delete().eq('id', item.id);
  if (error) falhar(error, 'Não foi possível excluir o conteúdo');
}

export async function marcarRespostasVistas(ids: string[]) {
  if (!ids.length) return;
  await supabase().from('conteudo_itens').update({ resposta_vista: true }).in('id', ids);
  avisarConteudoAtualizado();
}

/* Arquivos ------------------------------------------------------------------ */

export const LIMITE_ARQUIVO_MB = 50;

function nomeSeguro(nome: string) {
  const base = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-');
  return base.slice(-80) || 'arquivo';
}

export function ehVideo(arquivo: Pick<ArquivoConteudo, 'tipo' | 'nome'>) {
  return arquivo.tipo.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(arquivo.nome);
}

export async function enviarArquivo(itemId: string, arquivo: File, ordem: number): Promise<ArquivoConteudo> {
  const cliente = supabase();
  const { data: { session } } = await cliente.auth.getSession();
  const uid = session?.user.id;
  if (!uid) throw new Error('Sua sessão expirou. Entre de novo.');
  if (arquivo.size > LIMITE_ARQUIVO_MB * 1024 * 1024) throw new Error(`"${arquivo.name}" passa de ${LIMITE_ARQUIVO_MB} MB.`);
  const caminho = `${uid}/${itemId}/${Date.now()}-${novoIdLocal()}-${nomeSeguro(arquivo.name)}`;
  const envio = await cliente.storage.from('conteudo').upload(caminho, arquivo, { contentType: arquivo.type || undefined, upsert: false });
  if (envio.error) {
    const msg = envio.error.message.toLowerCase();
    if (msg.includes('bucket') && msg.includes('not found')) throw new ModuloConteudoInativo();
    throw new Error(`Não foi possível enviar "${arquivo.name}" (${envio.error.message}).`);
  }
  const { data, error } = await cliente.from('conteudo_arquivos')
    .insert({ item_id: itemId, storage_path: caminho, nome: arquivo.name.slice(0, 200), tipo: arquivo.type || '', ordem })
    .select('id, item_id, storage_path, nome, tipo, ordem').single();
  if (error) {
    await cliente.storage.from('conteudo').remove([caminho]);
    falhar(error, 'Não foi possível registrar o arquivo');
  }
  return data as ArquivoConteudo;
}

export async function excluirArquivo(arquivo: ArquivoConteudo) {
  const cliente = supabase();
  await cliente.storage.from('conteudo').remove([arquivo.storage_path]);
  const { error } = await cliente.from('conteudo_arquivos').delete().eq('id', arquivo.id);
  if (error) falhar(error, 'Não foi possível remover o arquivo');
}

export async function reordenarArquivos(lista: ArquivoConteudo[]) {
  const cliente = supabase();
  await Promise.all(lista.map((a, indice) => cliente.from('conteudo_arquivos').update({ ordem: indice }).eq('id', a.id)));
}

// URLs assinadas ficam guardadas por 50 minutos (valem 1 hora).
const cacheUrls = new Map<string, { url: string; ate: number }>();

export async function urlsAssinadas(caminhos: string[]): Promise<Record<string, string>> {
  const agora = Date.now();
  const resultado: Record<string, string> = {};
  const faltam: string[] = [];
  for (const caminho of new Set(caminhos)) {
    const guardado = cacheUrls.get(caminho);
    if (guardado && guardado.ate > agora) resultado[caminho] = guardado.url;
    else faltam.push(caminho);
  }
  for (let i = 0; i < faltam.length; i += 100) {
    const lote = faltam.slice(i, i + 100);
    const { data } = await supabase().storage.from('conteudo').createSignedUrls(lote, 3600);
    for (const item of data || []) {
      if (item.path && item.signedUrl) {
        resultado[item.path] = item.signedUrl;
        cacheUrls.set(item.path, { url: item.signedUrl, ate: agora + 50 * 60 * 1000 });
      }
    }
  }
  return resultado;
}

/* Comentários --------------------------------------------------------------- */

export async function listarComentarios(itemIds: string[]): Promise<ComentarioConteudo[]> {
  if (!itemIds.length) return [];
  const { data, error } = await supabase().from('conteudo_comentarios').select('*').in('item_id', itemIds).order('criado_em', { ascending: true }).limit(2000);
  if (error) return [];
  return (data || []) as ComentarioConteudo[];
}

export async function comentarComoEquipe(itemId: string, texto: string, nome: string, arquivoId?: string | null): Promise<ComentarioConteudo> {
  const { data, error } = await supabase().from('conteudo_comentarios')
    .insert({ item_id: itemId, texto: texto.trim().slice(0, 2000), nome_autor: nome.slice(0, 80) || 'Equipe', autor: 'equipe', arquivo_id: arquivoId || null })
    .select('*').single();
  if (error) falhar(error, 'Não foi possível enviar o comentário');
  return data as ComentarioConteudo;
}

/* Aprovação ----------------------------------------------------------------- */

export async function criarLinkAprovacao(perfilId: string | null, itemIds: string[], dias = 30): Promise<LinkAprovacao> {
  const expira = new Date(Date.now() + dias * 86400000).toISOString();
  const { data, error } = await supabase().from('conteudo_aprovacao_links')
    .insert({ perfil_id: perfilId, item_ids: itemIds, expira_em: expira })
    .select('*').single();
  if (error) falhar(error, 'Não foi possível gerar o link');
  return data as LinkAprovacao;
}

export async function listarLinksAprovacao(): Promise<LinkAprovacao[]> {
  const { data, error } = await supabase().from('conteudo_aprovacao_links').select('*').order('criado_em', { ascending: false }).limit(30);
  if (error) return [];
  return (data || []) as LinkAprovacao[];
}

export async function excluirLinkAprovacao(id: string) {
  const { error } = await supabase().from('conteudo_aprovacao_links').delete().eq('id', id);
  if (error) falhar(error, 'Não foi possível desativar o link');
}

export function urlAprovacaoConteudo(token: string) {
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  return `${base}/aprovar-conteudo/${token}`;
}

export function mensagemAprovacao(nomeCliente: string, quantidade: number, url: string) {
  const primeiro = nomeCliente.trim().split(/\s+/)[0];
  const posts = quantidade === 1 ? 'o conteúdo' : `os ${quantidade} conteúdos`;
  return `Olá${primeiro ? `, ${primeiro}` : ''}! Separei ${posts} para você aprovar. É só abrir o link, ver cada post e marcar se aprova ou se quer algum ajuste:\n\n${url}\n\nQualquer dúvida, é só me chamar por aqui.`;
}

export function linkWhatsApp(texto: string, telefone?: string | null) {
  const digitos = String(telefone || '').replace(/\D/g, '');
  const numero = digitos ? (digitos.length <= 11 ? `55${digitos}` : digitos) : '';
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/* Captações ----------------------------------------------------------------- */

export type CaptacaoInput = Omit<CaptacaoConteudo, 'id' | 'created_at'>;

export async function salvarCaptacao(dados: CaptacaoInput, id?: string): Promise<CaptacaoConteudo> {
  const consulta = id
    ? supabase().from('conteudo_captacoes').update(dados).eq('id', id).select('*').single()
    : supabase().from('conteudo_captacoes').insert(dados).select('*').single();
  const { data, error } = await consulta;
  if (error) falhar(error, 'Não foi possível salvar a captação');
  return normalizarCaptacao(data as Record<string, unknown>);
}

export async function excluirCaptacao(id: string) {
  const { error } = await supabase().from('conteudo_captacoes').delete().eq('id', id);
  if (error) falhar(error, 'Não foi possível excluir a captação');
}

/* Captações na Agenda ------------------------------------------------------- */

export interface DadosCaptacoesAgenda {
  captacoes: CaptacaoConteudo[];
  perfis: Array<Pick<PerfilConteudo, 'id' | 'nome' | 'cor'>>;
}

/**
 * Captações que aparecem na Agenda (agendadas e gravadas; canceladas ficam de fora).
 * Se a tabela ainda não existe ou der qualquer erro, devolve listas vazias sem avisar:
 * a Agenda continua funcionando normalmente.
 */
export async function carregarCaptacoesAgenda(): Promise<DadosCaptacoesAgenda> {
  const vazio: DadosCaptacoesAgenda = { captacoes: [], perfis: [] };
  try {
    const cliente = supabase();
    const [captacoes, perfis] = await Promise.all([
      cliente.from('conteudo_captacoes').select('*').in('status', ['agendada', 'gravada']).order('data', { ascending: true }).limit(1000),
      cliente.from('conteudo_perfis').select('id, nome, cor'),
    ]);
    if (captacoes.error) return vazio;
    return {
      captacoes: ((captacoes.data || []) as Record<string, unknown>[]).map(normalizarCaptacao),
      perfis: perfis.error ? [] : ((perfis.data || []) as DadosCaptacoesAgenda['perfis']),
    };
  } catch {
    return vazio;
  }
}

/**
 * Marca a captação como gravada e, como na aba Captação do Conteúdo,
 * manda os posts ligados que estavam em pauta ou produção para "Pronto".
 */
export async function marcarCaptacaoComoGravada(captacao: CaptacaoConteudo): Promise<{ captacao: CaptacaoConteudo; postsProntos: number }> {
  const cliente = supabase();
  const { data, error } = await cliente.from('conteudo_captacoes').update({ status: 'gravada' }).eq('id', captacao.id).select('*').single();
  if (error) falhar(error, 'Não foi possível marcar como gravada');
  let postsProntos = 0;
  if (captacao.item_ids.length) {
    const posts = await cliente.from('conteudo_itens').update({ etapa: 'pronto' }).in('id', captacao.item_ids).in('etapa', ['pauta', 'producao']).select('id');
    if (!posts.error) postsProntos = posts.data?.length || 0;
  }
  avisarConteudoAtualizado();
  return { captacao: normalizarCaptacao(data as Record<string, unknown>), postsProntos };
}

/** Pedido da Agenda para abrir uma captação no Conteúdo (lido quando a tela do Conteúdo monta). */
export const CHAVE_ABRIR_CAPTACAO = 'crm:conteudo-abrir-captacao';
