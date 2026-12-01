import 'server-only';

// Envio de e-mail pelo Resend (https://resend.com), sem pacote extra.
// Sem a variável RESEND_API_KEY na Vercel, nada é enviado e o CRM segue normal.
// Remetente: EMAIL_REMETENTE (ex.: "CRM Erick Nascimento <avisos@ericknascimento.com.br>").

const REMETENTE_PADRAO = 'CRM Erick Nascimento <avisos@ericknascimento.com.br>';
const URL_CRM = 'https://erick-nascimento-crm.vercel.app';

export interface Email {
  para: string;
  assunto: string;
  titulo: string;
  paragrafos: string[];
  botao?: { texto: string; link: string };
}

export function emailLigado() {
  return Boolean(process.env.RESEND_API_KEY);
}

function escapar(texto: string) {
  return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

function montarHtml(email: Email) {
  const paragrafos = email.paragrafos.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#3f3f46">${escapar(p).replace(/\n/g, '<br>')}</p>`).join('');
  const botao = email.botao
    ? `<p style="margin:22px 0 4px"><a href="${escapar(email.botao.link)}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:10px">${escapar(email.botao.texto)}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:28px 16px">
<div style="background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e4e4e7">
<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#a16207">CRM Erick Nascimento</p>
<h1 style="margin:0 0 18px;font-size:20px;color:#18181b">${escapar(email.titulo)}</h1>
${paragrafos}${botao}
</div>
<p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;text-align:center">E-mail automático do CRM. Não precisa responder.</p>
</div></body></html>`;
}

function montarTexto(email: Email) {
  return [email.titulo, '', ...email.paragrafos, email.botao ? `${email.botao.texto}: ${email.botao.link}` : ''].join('\n\n').trim();
}

function corpo(email: Email) {
  return {
    from: process.env.EMAIL_REMETENTE || REMETENTE_PADRAO,
    to: [email.para],
    subject: email.assunto,
    html: montarHtml(email),
    text: montarTexto(email),
  };
}

async function chamarResend(caminho: string, dados: unknown) {
  const resposta = await fetch(`https://api.resend.com${caminho}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(dados),
    signal: AbortSignal.timeout(10_000),
  });
  if (!resposta.ok) throw new Error(`Resend ${resposta.status}`);
}

/** Envia um e-mail. Nunca derruba a ação que chamou: devolve true/false. */
export async function enviarEmail(email: Email) {
  if (!emailLigado() || !email.para) return false;
  try {
    await chamarResend('/emails', corpo(email));
    return true;
  } catch (falha) {
    console.error('[email] falhou:', falha instanceof Error ? falha.message : falha);
    return false;
  }
}

/** Envia vários e-mails (um por pessoa), em lotes de 100. Devolve quantos saíram. */
export async function enviarEmails(emails: Email[]) {
  if (!emailLigado()) return 0;
  let enviados = 0;
  for (let i = 0; i < emails.length; i += 100) {
    const lote = emails.slice(i, i + 100).filter((email) => email.para);
    if (lote.length === 0) continue;
    try {
      await chamarResend('/emails/batch', lote.map(corpo));
      enviados += lote.length;
    } catch (falha) {
      console.error('[email] lote falhou:', falha instanceof Error ? falha.message : falha);
    }
  }
  return enviados;
}

// ---------- Modelos ----------

function dataBr(valor: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Maceio' }).format(new Date(valor));
}

export function emailAparelhoNovo(para: string, navegador: string, ip: string) {
  const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Maceio' }).format(new Date());
  return {
    para,
    assunto: 'Alerta: entrada na administração por um aparelho novo',
    titulo: 'Entrada por um aparelho novo',
    paragrafos: [
      `Alguém entrou na Administração do CRM com a sua conta, por um aparelho que ainda não tinha sido usado, em ${quando}.`,
      `Aparelho: ${navegador || 'desconhecido'}\nEndereço (IP): ${ip || 'desconhecido'}`,
      'Se foi você, pode ignorar este e-mail. Se não foi, troque sua senha agora e confira o Registro de ações.',
    ],
    botao: { texto: 'Abrir o CRM', link: URL_CRM },
  } satisfies Email;
}

export function emailMudancaConta(para: string, nomeEstudio: string, acao: 'suspender' | 'somente_leitura' | 'encerrar' | 'reativar', apagarApos?: string) {
  const nome = nomeEstudio || 'sua conta';
  const modelos = {
    suspender: {
      assunto: 'Seu acesso ao CRM foi pausado',
      titulo: 'Acesso pausado',
      paragrafos: [`O acesso de ${nome} ao CRM foi pausado. Todos os seus dados continuam guardados.`, 'Para voltar a usar, fale com o suporte.'],
    },
    somente_leitura: {
      assunto: 'Sua conta do CRM está em modo somente leitura',
      titulo: 'Modo somente leitura',
      paragrafos: [`A conta de ${nome} está em modo somente leitura: você continua vendo tudo, mas não consegue criar nem alterar nada por enquanto.`, 'Fale com o suporte para regularizar.'],
    },
    encerrar: {
      assunto: 'Sua conta do CRM foi encerrada',
      titulo: 'Conta encerrada',
      paragrafos: [
        `A conta de ${nome} no CRM foi encerrada.`,
        apagarApos
          ? `Seus dados ficam guardados até ${dataBr(apagarApos)}. Até lá, se quiser voltar ou receber uma cópia dos seus dados, fale com o suporte. Depois dessa data, eles serão apagados de vez.`
          : 'Se quiser uma cópia dos seus dados, fale com o suporte.',
      ],
    },
    reativar: {
      assunto: 'Seu acesso ao CRM foi reativado',
      titulo: 'Conta reativada',
      paragrafos: [`Boa notícia: a conta de ${nome} está ativa de novo. Tudo está como você deixou.`],
    },
  } as const;
  const modelo = modelos[acao];
  return {
    para,
    assunto: modelo.assunto,
    titulo: modelo.titulo,
    paragrafos: [...modelo.paragrafos],
    botao: acao === 'reativar' || acao === 'somente_leitura' ? { texto: 'Abrir o CRM', link: URL_CRM } : undefined,
  } satisfies Email;
}

export function emailApagarEmBreve(para: string, nomeEstudio: string, apagarApos: string) {
  return {
    para,
    assunto: 'Seus dados do CRM serão apagados em 7 dias',
    titulo: 'Seus dados serão apagados em breve',
    paragrafos: [
      `A conta de ${nomeEstudio || 'você'} no CRM está encerrada, e os dados serão apagados de vez a partir de ${dataBr(apagarApos)}.`,
      'Se quiser voltar ou receber uma cópia dos seus dados antes disso, fale com o suporte.',
    ],
  } satisfies Email;
}

export function emailAvisoGeral(para: string, mensagem: string) {
  return {
    para,
    assunto: 'Aviso do CRM',
    titulo: 'Aviso importante',
    paragrafos: [mensagem],
    botao: { texto: 'Abrir o CRM', link: URL_CRM },
  } satisfies Email;
}
