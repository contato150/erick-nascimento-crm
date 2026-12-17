import { createClient } from '@/lib/supabase/client';

export interface MensagemWhatsApp {
  id: string;
  lead_id: string | null;
  provider_message_id?: string | null;
  cliente_nome?: string | null;
  cliente_telefone: string;
  mensagem: string;
  created_at: string;
  // Colunas da migration 20261130170000 (podem faltar antes de aplicá-la)
  direcao?: 'entrada' | 'saida' | null;
  status_envio?: string | null;
  erro_envio?: string | null;
  lida_em?: string | null;
  /** origem 'app-celular' = resposta mandada pelo celular, fora do CRM. */
  payload?: { provider?: string; origem?: string } | null;
}

export interface ConversaWhatsApp {
  chave: string; // telefone só com dígitos
  telefone: string;
  nome: string;
  leadId: string | null;
  mensagens: MensagemWhatsApp[]; // da mais antiga para a mais nova
  ultima: MensagemWhatsApp;
  naoLidas: number;
  /** Data da última mensagem do cliente sem resposta depois dela. */
  aguardandoDesde: string | null;
}

export function digitosTelefone(telefone: string) {
  let d = (telefone || '').replace(/\D/g, '');
  // Celular do Brasil: tira o 55 e recoloca o nono dígito, porque o WhatsApp
  // muitas vezes manda "558291441871" para quem está salvo como "82 99144-1871".
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`;
  // Compara pelos últimos 11 dígitos para casar "5582..." com "82...".
  return d.length > 11 ? d.slice(-11) : d;
}

export type PedidoConversa = { id: number; telefone: string; nome: string; leadId: string | null };

export function direcaoDe(m: MensagemWhatsApp): 'entrada' | 'saida' {
  return m.direcao === 'saida' ? 'saida' : 'entrada';
}

export async function listarMensagensWhatsApp(limite = 1500): Promise<MensagemWhatsApp[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sessão expirada. Entre novamente.');
  const { data, error } = await supabase
    .from('conversas_whatsapp')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limite);
  if (error) throw new Error(`Não foi possível carregar as mensagens: ${error.message}`);
  return (data || []) as MensagemWhatsApp[];
}

export function agruparConversas(mensagens: MensagemWhatsApp[]): ConversaWhatsApp[] {
  const mapa = new Map<string, MensagemWhatsApp[]>();
  for (const m of mensagens) {
    const chave = digitosTelefone(m.cliente_telefone);
    if (!chave) continue;
    const lista = mapa.get(chave);
    if (lista) lista.push(m);
    else mapa.set(chave, [m]);
  }
  const conversas: ConversaWhatsApp[] = [];
  for (const [chave, lista] of mapa) {
    lista.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    const ultima = lista[lista.length - 1];
    const nome = [...lista].reverse().find((m) => m.cliente_nome?.trim())?.cliente_nome?.trim() || '';
    const leadId = [...lista].reverse().find((m) => m.lead_id)?.lead_id || null;
    let aguardandoDesde: string | null = null;
    let naoLidas = 0;
    for (const m of lista) {
      if (direcaoDe(m) === 'entrada') {
        aguardandoDesde ??= m.created_at;
        if (!m.lida_em) naoLidas += 1;
      } else if (m.status_envio !== 'falhou') {
        // Já respondeu (pelo CRM ou pelo celular): o que veio antes conta como lido.
        aguardandoDesde = null;
        naoLidas = 0;
      }
    }
    conversas.push({
      chave,
      telefone: ultima.cliente_telefone,
      nome,
      leadId,
      mensagens: lista,
      ultima,
      naoLidas,
      aguardandoDesde,
    });
  }
  return conversas.sort((a, b) => Date.parse(b.ultima.created_at) - Date.parse(a.ultima.created_at));
}

export async function marcarMensagensLidas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const supabase = createClient();
  const { error } = await supabase
    .from('conversas_whatsapp')
    .update({ lida_em: new Date().toISOString() })
    .in('id', ids);
  // Antes da migration da fase 2 a coluna não existe: ignora sem quebrar a tela.
  if (error) console.warn('Não foi possível marcar as mensagens como lidas.', error.message);
}

export async function envioPeloCrmConfigurado(): Promise<boolean> {
  try {
    const resposta = await fetch('/api/whatsapp/enviar', { cache: 'no-store' });
    if (!resposta.ok) return false;
    const dados = (await resposta.json()) as { configurado?: boolean };
    return Boolean(dados.configurado);
  } catch {
    return false;
  }
}

export async function enviarMensagemWhatsApp(input: { telefone: string; mensagem: string; leadId?: string | null }) {
  const resposta = await fetch('/api/whatsapp/enviar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ telefone: input.telefone, mensagem: input.mensagem, lead_id: input.leadId || null }),
  });
  const dados = (await resposta.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    configurado?: boolean;
    mensagem?: MensagemWhatsApp | null;
  };
  return { ok: resposta.ok && dados.ok === true, ...dados };
}

// Roteiro de atendimento: responder rápido, descobrir data/local/tipo, confirmar a data,
// enviar a proposta e fazer dois follow-ups antes de liberar a agenda.
export const RESPOSTAS_PRONTAS = [
  {
    titulo: 'Primeira resposta',
    texto: 'Oi, {nome}! Tudo bem? Aqui é {meu_nome}. Que bom receber sua mensagem! Para eu te passar o valor certinho, me conta: qual a data, a cidade ou local e o que você quer registrar (casamento, aniversário, ensaio, evento da empresa)?',
  },
  {
    titulo: 'Pedir detalhes',
    texto: 'Perfeito, {nome}! Só mais três coisas para eu montar sua proposta: o horário de início, quantas horas de cobertura você imagina e se prefere só foto, só vídeo ou os dois.',
  },
  {
    titulo: 'Data livre',
    texto: 'Boa notícia, {nome}: tenho essa data livre! A agenda costuma fechar rápido, então consigo reservar para você assim que confirmar. Já te mando a proposta.',
  },
  {
    titulo: 'Proposta enviada',
    texto: '{nome}, te enviei a proposta com tudo o que está incluso e as formas de pagamento. Dá uma olhada com calma e me diz o que achou. Se precisar, eu ajusto o pacote para caber no seu orçamento.',
  },
  {
    titulo: 'Follow-up',
    texto: 'Oi, {nome}! Passando para saber se você conseguiu ver a proposta. Ficou alguma dúvida que eu possa responder?',
  },
  {
    titulo: 'Último follow-up',
    texto: '{nome}, vou precisar liberar a sua data na agenda nos próximos dias. Se ainda tiver interesse, me avisa que eu seguro para você. Se não for dessa vez, obrigado pelo contato!',
  },
  {
    titulo: 'Contrato para assinar',
    texto: '{nome}, seu contrato está pronto! É só abrir o link, conferir os dados e assinar pelo celular, leva uns 2 minutos. Assim que assinar, sua data fica garantida.',
  },
] as const;

export function preencherResposta(texto: string, nome: string, meuNome = '') {
  const primeiro = (nome || '').trim().split(/\s+/)[0] || '';
  const assinatura = meuNome.trim();
  const comAssinatura = assinatura
    ? texto.replace(/\{meu_nome\}/g, assinatura)
    : texto.replace(/\s*Aqui é \{meu_nome\}\./g, '').replace(/\{meu_nome\}/g, '');
  return comAssinatura.replace(/\{nome\}/g, primeiro).replace(/\s+([!?,.])/g, '$1').replace(/Oi, ?!/, 'Oi!');
}
