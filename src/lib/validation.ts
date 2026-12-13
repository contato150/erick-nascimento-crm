import { z } from 'zod';
import { NextResponse } from 'next/server';

export function parseJsonBody<TSchema extends z.ZodTypeAny>(
  raw: unknown,
  schema: TSchema
):
  | { ok: true; data: z.infer<TSchema> }
  | { ok: false; response: NextResponse } {
  const result = schema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: 'Dados de requisição inválidos.',
          issues: result.error.issues.map((i) => ({
            path: i.path.join('.') || 'body',
            message: i.message,
          })),
        },
        { status: 400 }
      ),
    };
  }
  return { ok: true, data: result.data };
}

export const telefoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v.length >= 10 && v.length <= 15, {
    message: 'Telefone deve conter entre 10 e 15 dígitos.',
  });

export const sendMetaSchema = z
  .object({
    telefone: telefoneSchema,
    mensagem: z.string().trim().min(1, 'Mensagem obrigatória.').max(4096, 'Mensagem excede 4096 caracteres.'),
  })
  .strict();

export const callbackMetaSchema = z
  .object({
    wabaId: z.string().trim().min(1).max(120),
    phoneNumberId: z.string().trim().min(1).max(120),
    displayPhone: z.string().trim().max(40).optional().nullable(),
    accessToken: z.string().trim().max(2000).optional().nullable(),
  })
  .strict();

export const assinarContratoSchema = z
  .object({
    token: z.string().trim().min(8).max(256),
  })
  .strict();

export const cadastroClienteSchema = z
  .object({
    token: z.string().trim().min(8).max(256),
    nome: z.string().trim().min(2).max(160),
    cpf_cnpj: z.string().trim().max(30).optional().nullable(),
    rg: z.string().trim().max(30).optional().nullable(),
    email: z.string().trim().email().max(180).optional().nullable(),
    whatsapp: z.string().trim().max(30).optional().nullable(),
    instagram: z.string().trim().max(100).optional().nullable(),
    cep: z.string().trim().max(15).optional().nullable(),
    logradouro: z.string().trim().max(200).optional().nullable(),
    numero: z.string().trim().max(30).optional().nullable(),
    complemento: z.string().trim().max(100).optional().nullable(),
    bairro: z.string().trim().max(120).optional().nullable(),
    cidade: z.string().trim().max(120).optional().nullable(),
    estado: z.string().trim().max(40).optional().nullable(),
  })
  .strict();

export const despesaSchema = z
  .object({
    descricao: z.string().trim().min(1).max(240),
    categoria: z.string().trim().min(1).max(80),
    valor: z.coerce.number().positive().max(100_000_000),
    dataVencimento: z.string().trim().min(8).max(30),
    contratoId: z.string().uuid().optional().nullable(),
  })
  .strict();
