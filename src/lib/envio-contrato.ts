import { normalizarTelefoneBr } from '@/lib/documento-cliente';

// Tudo que monta o envio do contrato para o cliente fica aqui, para que a aba
// Contratos Digitais e a aba Contratos Fechados mandem exatamente a mesma coisa.

export function linkAssinaturaContrato(token?: string | null) {
  if (!token || typeof window === 'undefined') return '';
  return `${window.location.origin}/fechar/${token}`;
}

// O wa.me só funciona com o código do país (55). Os telefones chegam de jeitos
// diferentes: "(82) 99144-1871", "82991441871" ou "5582991441871".
export function whatsappInternacional(telefone?: string | null) {
  const digitos = normalizarTelefoneBr(String(telefone || ''));
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return '';
}

export function mensagemEnvioContrato(nomeCliente: string | null | undefined, link: string, numeroContrato?: string | null) {
  const primeiroNome = String(nomeCliente || '').trim().split(/\s+/)[0] || '';
  const numero = numeroContrato ? ` (${numeroContrato})` : '';
  return `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! Segue o link seguro do seu contrato${numero}. Por ele você confere seus dados, lê o contrato e assina pelo celular mesmo: ${link}`;
}

export function linkWhatsAppContrato(
  telefone: string | null | undefined,
  nomeCliente: string | null | undefined,
  token: string | null | undefined,
  numeroContrato?: string | null,
) {
  const numero = whatsappInternacional(telefone);
  const link = linkAssinaturaContrato(token);
  if (!numero || !link) return '';
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagemEnvioContrato(nomeCliente, link, numeroContrato))}`;
}

// Lembretes automáticos (no máximo 2). Saudação varia para não ficar igual em todo cliente.
export function mensagemLembreteAssinatura(
  vez: number,
  nomeCliente: string | null | undefined,
  link: string,
  numeroContrato?: string | null,
) {
  const primeiroNome = String(nomeCliente || '').trim().split(/\s+/)[0] || '';
  const saudacoes = ['Oi', 'Olá', 'Oi, tudo bem'];
  const saudacao = saudacoes[Math.floor(Math.random() * saudacoes.length)];
  const abertura = `${saudacao}${primeiroNome ? `, ${primeiroNome}` : ''}${saudacao.endsWith('bem') ? '?' : '!'}`;
  const numero = numeroContrato ? ` (${numeroContrato})` : '';
  if (vez <= 1) {
    return `${abertura} Passando para lembrar do contrato${numero} que te enviei. Quando puder, é só abrir o link, conferir e assinar pelo celular: ${link}`;
  }
  return `${abertura} Último lembrete do contrato${numero}: para garantir a sua data, ele precisa estar assinado. É rapidinho pelo link: ${link}\n\nSe tiver alguma dúvida, me chama aqui.`;
}

/**
 * Acha o WhatsApp do cliente de um trabalho: primeiro pelo contrato ligado,
 * depois pelo nome igual na lista de clientes. Devolve já com o 55 ou '' se não achar.
 */
export function whatsappDoCliente(
  alvo: { contratoId?: string | null; nome?: string | null },
  contratos: { id: string; clientes?: { whatsapp?: string | null } | null }[],
  clientes: { nome: string; whatsapp?: string | null }[],
) {
  if (alvo.contratoId) {
    const contrato = contratos.find((c) => c.id === alvo.contratoId);
    const numero = whatsappInternacional(contrato?.clientes?.whatsapp);
    if (numero) return numero;
  }
  const nome = String(alvo.nome || '').trim().toLowerCase();
  if (!nome) return '';
  const iguais = clientes.filter((c) => c.nome.trim().toLowerCase() === nome && c.whatsapp);
  // Dois clientes com o mesmo nome: melhor não adivinhar.
  return iguais.length === 1 ? whatsappInternacional(iguais[0].whatsapp) : '';
}

/** Link do WhatsApp com a mensagem pronta; sem número, abre para escolher o contato. */
export function linkWhatsAppComTexto(numero: string, texto: string) {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
