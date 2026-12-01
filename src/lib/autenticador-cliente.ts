'use client';

import { createClient } from '@/lib/supabase/client';

// Autenticador (código de 6 dígitos do celular) do administrador.
// Usa o MFA do próprio Supabase: o código nunca passa pelo nosso servidor.

function traduzirErro(mensagem: string) {
  if (/invalid|expired|code/i.test(mensagem)) return 'Código errado ou vencido. Confira o app e digite o código novo.';
  if (/rate|too many/i.test(mensagem)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  return 'Não foi possível confirmar o código agora.';
}

export function codigoValido(codigo: string) {
  return /^\d{6}$/.test(codigo.trim());
}

/** Confirma um código do autenticador já cadastrado (sobe a sessão para aal2). */
export async function confirmarCodigo(codigo: string) {
  if (!codigoValido(codigo)) throw new Error('O código tem 6 números.');
  const supabase = createClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error('Não consegui ler o seu autenticador. Entre de novo no CRM.');
  const fator = data.totp.find((item) => item.status === 'verified');
  if (!fator) throw new Error('Nenhum autenticador cadastrado.');
  const { error: erroVerificar } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo.trim() });
  if (erroVerificar) throw new Error(traduzirErro(erroVerificar.message));
}

export interface CadastroIniciado {
  factorId: string;
  qrCode: string;
  segredo: string;
}

/** Começa o cadastro: gera o QR code para ler no app autenticador. */
export async function iniciarCadastro(): Promise<CadastroIniciado> {
  const supabase = createClient();
  const { data: lista } = await supabase.auth.mfa.listFactors();
  // Tentativas antigas que não foram confirmadas atrapalham um cadastro novo.
  for (const fator of lista?.all || []) {
    if (fator.factor_type === 'totp' && fator.status !== 'verified') {
      await supabase.auth.mfa.unenroll({ factorId: fator.id });
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `Admin CRM ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) throw new Error('Não foi possível começar o cadastro do autenticador.');
  return { factorId: data.id, qrCode: data.totp.qr_code, segredo: data.totp.secret };
}

/** Termina o cadastro com o primeiro código que o app mostrar. */
export async function concluirCadastro(factorId: string, codigo: string) {
  if (!codigoValido(codigo)) throw new Error('O código tem 6 números.');
  const supabase = createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo.trim() });
  if (error) throw new Error(traduzirErro(error.message));
}
