export type CodigoMoeda = 'BRL' | 'USD' | 'EUR';

export function formatarMoeda(valor: number | string | null | undefined, moeda: CodigoMoeda = 'BRL') {
  const numero = Number(valor);
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: moeda,
  }).format(Number.isFinite(numero) ? numero : 0);
}

/**
 * Lê um valor em reais digitado do jeito que a pessoa quiser:
 * "1500", "1.500", "1.500,50", "1500,50", "R$ 1.500" ou "1500.50".
 * Ponto seguido de exatamente 3 dígitos é separador de milhar ("1.500" = mil e quinhentos).
 * Devolve NaN quando não dá para entender.
 */
export function lerValorDigitado(valor: string | number | null | undefined): number {
  if (typeof valor === 'number') return valor;
  let texto = String(valor ?? '').replace(/[R$\s]/g, '').trim();
  if (!texto) return NaN;
  if (texto.includes(',')) {
    texto = texto.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(texto)) {
    texto = texto.replace(/\./g, '');
  }
  if (!/^-?\d+(\.\d+)?$/.test(texto)) return NaN;
  return Number(texto);
}

function dataValida(valor: string | Date) {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
  const data = /^\d{4}-\d{2}-\d{2}$/.test(valor)
    ? parseLocalDate(valor)
    : new Date(valor);
  return !data || Number.isNaN(data.getTime()) ? null : data;
}

export function parseLocalDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (year < 100) date.setFullYear(year);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

function chaveData(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

export function dataLocalHoje() {
  return chaveData(new Date());
}

export function chaveDataLocal(valor?: string | Date | null) {
  if (!valor) return '';
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  const data = dataValida(valor);
  return data ? chaveData(data) : '';
}

export function chaveMesLocal(valor?: string | Date | null) {
  return chaveDataLocal(valor).slice(0, 7);
}

export function formatarDataLocal(valor?: string | Date | null) {
  if (!valor) return 'Data não informada';
  const data = dataValida(valor);
  return data
    ? data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : 'Data inválida';
}

export function formatarDataHoraLocal(valor?: string | Date | null) {
  if (!valor) return 'Data não informada';
  const data = dataValida(valor);
  return data
    ? data.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    : 'Data inválida';
}

export function formatarHoraLocal(valor?: string | Date | null) {
  if (!valor) return '';
  const data = dataValida(valor);
  return data
    ? data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : '';
}

export function formatarMesLocal(chaveMes: string) {
  const [ano, mes] = chaveMes.split('-').map(Number);
  if (!ano || !mes || mes < 1 || mes > 12) return 'Período inválido';
  return new Date(ano, mes - 1, 1, 12).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
}
