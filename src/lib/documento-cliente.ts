/**
 * CPF e CNPJ do cliente.
 *
 * O banco guarda os documentos do cliente em um único campo (clientes.cpf).
 * Para aceitar pessoa física, empresa ou as duas coisas sem mudar o banco,
 * o campo recebe o CPF, o CNPJ ou os dois separados por " / ".
 * Estas funções montam, separam, validam e descrevem esse texto.
 */

export type TipoDocumento = 'cpf' | 'cnpj' | 'ambos';

export const OPCOES_TIPO_DOCUMENTO: Array<{ id: TipoDocumento; rotulo: string; dica: string }> = [
  { id: 'cpf', rotulo: 'Pessoa física', dica: 'CPF' },
  { id: 'cnpj', rotulo: 'Empresa', dica: 'CNPJ' },
];

export function somenteDigitos(valor: string | null | undefined) {
  return (valor || '').replace(/\D/g, '');
}

export function mascararCpf(valor: string) {
  return somenteDigitos(valor).slice(0, 11)
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function mascararCnpj(valor: string) {
  return somenteDigitos(valor).slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

// Números vindos do WhatsApp chegam com o código do país (55) na frente e,
// às vezes, sem o 9 do celular (ex.: 558299969729). Tiramos o 55 e
// devolvemos o 9 para o número ficar no formato brasileiro (DDD) 9xxxx-xxxx.
export function normalizarTelefoneBr(valor: string) {
  let digitos = somenteDigitos(valor);
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
    digitos = digitos.slice(2);
    if (digitos.length === 10 && /[6-9]/.test(digitos[2])) digitos = `${digitos.slice(0, 2)}9${digitos.slice(2)}`;
  }
  return digitos;
}

export function mascararTelefone(valor: string) {
  const digitos = normalizarTelefoneBr(valor).slice(0, 11);
  if (digitos.length <= 2) return digitos ? `(${digitos}` : '';
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  if (digitos.length <= 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}

export function mascararCep(valor: string) {
  return somenteDigitos(valor).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
}

export function cpfValido(valor: string) {
  const cpf = somenteDigitos(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digito = (base: string, pesoInicial: number) => {
    const soma = [...base].reduce((total, numero, indice) => total + Number(numero) * (pesoInicial - indice), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(cpf.slice(0, 9), 10) === Number(cpf[9]) && digito(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

export function cnpjValido(valor: string) {
  const cnpj = somenteDigitos(valor);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digito = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = [...base].reduce((total, numero, indice) => total + Number(numero) * pesos[indice], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(cnpj.slice(0, 12)) === Number(cnpj[12]) && digito(cnpj.slice(0, 13)) === Number(cnpj[13]);
}

/** Lê o texto guardado no banco e devolve o CPF e o CNPJ que estiverem nele. */
export function separarDocumentos(texto: string | null | undefined): { tipo: TipoDocumento; cpf: string; cnpj: string } {
  const grupos = (texto || '').match(/\d[\d.\-/]*\d/g) || [];
  let cpf = '';
  let cnpj = '';
  for (const grupo of grupos) {
    const digitos = somenteDigitos(grupo);
    if (digitos.length === 11 && !cpf) cpf = mascararCpf(digitos);
    else if (digitos.length === 14 && !cnpj) cnpj = mascararCnpj(digitos);
  }
  if (!cpf && !cnpj) {
    // Texto incompleto ou digitado de outro jeito: mantém como CPF para não perder nada.
    const digitos = somenteDigitos(texto);
    if (digitos.length > 11) cnpj = mascararCnpj(digitos);
    else if (digitos) cpf = mascararCpf(digitos);
  }
  const tipo: TipoDocumento = cpf && cnpj ? 'ambos' : cnpj ? 'cnpj' : 'cpf';
  return { tipo, cpf, cnpj };
}

/** Monta o texto que vai para o banco a partir do tipo escolhido. */
export function juntarDocumentos(tipo: TipoDocumento, cpf: string, cnpj: string) {
  const cpfFormatado = somenteDigitos(cpf) ? mascararCpf(cpf) : '';
  const cnpjFormatado = somenteDigitos(cnpj) ? mascararCnpj(cnpj) : '';
  if (tipo === 'cpf') return cpfFormatado;
  if (tipo === 'cnpj') return cnpjFormatado;
  return [cpfFormatado, cnpjFormatado].filter(Boolean).join(' / ');
}

/** Texto para o contrato: "CPF 000.000.000-00", "CNPJ 00.000.000/0000-00" ou os dois. */
export function descreverDocumentos(texto: string | null | undefined) {
  const { cpf, cnpj } = separarDocumentos(texto);
  if (cpf && cnpj) return `CPF ${cpf} e CNPJ ${cnpj}`;
  if (cnpj) return `CNPJ ${cnpj}`;
  if (cpf) return `CPF ${cpf}`;
  return '';
}

/** Rótulo curto para telas: "CPF", "CNPJ" ou "CPF / CNPJ". */
export function rotuloDocumentos(texto: string | null | undefined) {
  const { cpf, cnpj } = separarDocumentos(texto);
  if (cpf && cnpj) return 'CPF / CNPJ';
  if (cnpj) return 'CNPJ';
  return 'CPF';
}

/**
 * Confere os documentos exigidos pelo tipo escolhido.
 * Devolve uma mensagem simples quando algo está errado, ou null quando está tudo certo.
 * Com obrigatorio = false, campos vazios são aceitos (só valida o que foi digitado).
 */
export function erroDocumentos(tipo: TipoDocumento, cpf: string, cnpj: string, obrigatorio: boolean): string | null {
  const precisaCpf = tipo === 'cpf' || tipo === 'ambos';
  const precisaCnpj = tipo === 'cnpj' || tipo === 'ambos';
  if (precisaCpf) {
    if (!somenteDigitos(cpf)) { if (obrigatorio) return 'Informe o CPF.'; }
    else if (!cpfValido(cpf)) return 'O CPF não está certo. Confira os 11 números.';
  }
  if (precisaCnpj) {
    if (!somenteDigitos(cnpj)) { if (obrigatorio) return 'Informe o CNPJ.'; }
    else if (!cnpjValido(cnpj)) return 'O CNPJ não está certo. Confira os 14 números.';
  }
  return null;
}

/** Mensagem para mostrar embaixo de um campo só quando ele já foi todo digitado. */
export function avisoCampoDocumento(tipo: 'cpf' | 'cnpj', valor: string) {
  const digitos = somenteDigitos(valor);
  if (tipo === 'cpf') return digitos.length === 11 && !cpfValido(valor) ? 'CPF inválido. Confira os números.' : '';
  return digitos.length === 14 && !cnpjValido(valor) ? 'CNPJ inválido. Confira os números.' : '';
}
