import type { NextRequest } from 'next/server';

const ESTADOS_BR: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará',
  DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná',
  PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina',
  SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
};

function decodificar(valor: string | null) {
  if (!valor) return '';
  try {
    return decodeURIComponent(valor).trim();
  } catch {
    return valor.trim();
  }
}

/** IP público de quem fez a requisição (a Vercel preenche esse cabeçalho). */
export function ipDaRequisicao(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')?.trim()
    || '';
  return ip.slice(0, 100);
}

/** Localização aproximada pelo IP, a partir dos cabeçalhos de geolocalização da Vercel. */
export function localizacaoDaRequisicao(req: NextRequest) {
  const cidade = decodificar(req.headers.get('x-vercel-ip-city'));
  const pais = decodificar(req.headers.get('x-vercel-ip-country')).toUpperCase();
  const regiao = decodificar(req.headers.get('x-vercel-ip-country-region')).toUpperCase();
  const estado = pais === 'BR' ? (ESTADOS_BR[regiao] || regiao) : regiao;
  let nomePais = pais;
  if (pais) {
    try {
      nomePais = new Intl.DisplayNames(['pt-BR'], { type: 'region' }).of(pais) || pais;
    } catch {
      nomePais = pais;
    }
  }
  return [cidade, estado, nomePais].filter(Boolean).join(', ').slice(0, 200);
}
