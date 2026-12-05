import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { emailLigado, enviarEmail } from '@/lib/email';
import { passouDoLimite } from '@/lib/admin-seguranca';

// "Esqueci minha senha" do login.
// O e-mail padrão do Supabase leva um link que se gasta na primeira abertura.
// O Gmail (e antivírus) abrem o link sozinhos para checar segurança, e a pessoa
// via "link expirado". Aqui o link leva para /definir-senha com o código guardado,
// e ele só é gasto quando a pessoa toca em "Continuar".

const RESPOSTA_OK = { ok: true };

function enderecoDoSite(request: NextRequest) {
  const configurado = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  return configurado || request.nextUrl.origin;
}

function ipDe(request: NextRequest) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip')?.trim() || 'sem-ip';
}

async function captchaValido(token: string, ip: string) {
  const segredo = process.env.TURNSTILE_SECRET_KEY;
  if (!segredo) return true;
  if (!token) return false;
  try {
    const dados = new URLSearchParams({ secret: segredo, response: token, remoteip: ip });
    const resposta = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: dados, signal: AbortSignal.timeout(8_000) });
    const json = (await resposta.json()) as { success?: boolean };
    return Boolean(json.success);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  // Sem e-mail configurado: a tela usa o envio padrão do Supabase.
  if (!emailLigado()) return NextResponse.json({ ok: false, usarPadrao: true });

  let corpo: { email?: unknown; captcha?: unknown };
  try { corpo = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'Pedido inválido.' }, { status: 400 }); }
  const email = typeof corpo.email === 'string' ? corpo.email.trim().toLowerCase().slice(0, 200) : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ ok: false, error: 'Digite um e-mail válido.' }, { status: 400 });

  const ip = ipDe(request);
  if (passouDoLimite(`recuperar-ip:${ip}`, 5, 10 * 60_000) || passouDoLimite(`recuperar-email:${email}`, 3, 10 * 60_000)) {
    return NextResponse.json({ ok: false, error: 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.' }, { status: 429 });
  }
  if (!(await captchaValido(typeof corpo.captcha === 'string' ? corpo.captcha : '', ip))) {
    return NextResponse.json({ ok: false, error: 'Marque a verificação "não sou robô" de novo.' }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const site = enderecoDoSite(request);
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo: `${site}/definir-senha` } });
    const hash = data?.properties?.hashed_token;
    // E-mail sem conta: responde igual, para ninguém descobrir quem tem conta.
    if (error || !hash) return NextResponse.json(RESPOSTA_OK);
    const link = `${site}/definir-senha?token_hash=${encodeURIComponent(hash)}&type=recovery`;
    const enviado = await enviarEmail({
      para: email,
      assunto: 'Criar uma senha nova no CRM',
      titulo: 'Vamos criar sua senha nova',
      paragrafos: [
        'Recebemos um pedido para trocar a senha da sua conta no CRM.',
        'Toque no botão abaixo e depois em "Continuar" para criar a senha nova. Use logo: o link vale por pouco tempo e só uma vez.',
        'Se não foi você que pediu, pode ignorar este e-mail. Sua senha atual continua a mesma.',
      ],
      botao: { texto: 'Criar senha nova', link },
    });
    if (!enviado) return NextResponse.json({ ok: false, usarPadrao: true });
    return NextResponse.json(RESPOSTA_OK);
  } catch (falha) {
    console.error('[recuperar-senha] falhou:', falha instanceof Error ? falha.message : falha);
    return NextResponse.json({ ok: false, usarPadrao: true });
  }
}
