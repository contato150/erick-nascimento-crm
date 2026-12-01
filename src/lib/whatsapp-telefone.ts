export function normalizarTelefone(tel: string) {
  let digitos = tel.replace(/\D/g, '');
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) {
    digitos = digitos.slice(2);
  }
  if (digitos.length === 10 && /^[6-9]/.test(digitos.slice(2, 3))) {
    digitos = `${digitos.slice(0, 2)}9${digitos.slice(2)}`;
  }
  if (digitos.length > 11) digitos = digitos.slice(-11);
  return digitos;
}
