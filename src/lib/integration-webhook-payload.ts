export type PayloadField = { key: string; value: string };

export class WebhookPayloadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function flatten(value: unknown, key = '', fields: PayloadField[] = []): PayloadField[] {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (key) fields.push({ key, value: String(value) });
    return fields;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isRecord(item) && 'value' in item) {
        const label = item.name ?? item.label ?? item.title ?? item.id ?? item.key;
        if (typeof label === 'string' && label) {
          flatten(item.value, label, fields);
          continue;
        }
      }
      flatten(item, key, fields);
    }
    return fields;
  }
  if (!isRecord(value)) return fields;
  for (const [childKey, childValue] of Object.entries(value)) {
    if (['fields', 'form_fields', 'data', 'answers'].includes(childKey.toLowerCase())) {
      flatten(childValue, key, fields);
    } else {
      flatten(childValue, key ? `${key}.${childKey}` : childKey, fields);
    }
  }
  return fields;
}

async function readBoundedBytes(request: Request, maximumBytes: number): Promise<Uint8Array> {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > maximumBytes) {
    throw new WebhookPayloadError('O formulário excedeu o tamanho máximo permitido.', 413);
  }
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        throw new WebhookPayloadError('O formulário excedeu o tamanho máximo permitido.', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readIntegrationPayload(
  request: Request,
  maximumBytes = 128 * 1024,
): Promise<{ payload: unknown; fields: PayloadField[] }> {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  const bytes = await readBoundedBytes(request, maximumBytes);
  if (!bytes.byteLength) throw new WebhookPayloadError('O corpo do formulário está vazio.', 400);

  if (contentType.includes('application/json')) {
    let payload: unknown;
    try {
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new WebhookPayloadError('O JSON enviado pelo formulário é inválido.', 400);
    }
    if (!isRecord(payload) && !Array.isArray(payload)) {
      throw new WebhookPayloadError('O corpo JSON precisa ser um objeto ou uma lista de campos.', 400);
    }
    return { payload, fields: flatten(payload) };
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const form = new URLSearchParams(new TextDecoder().decode(bytes));
    const fields = [...form.entries()].map(([key, value]) => ({ key, value }));
    return { payload: Object.fromEntries(form.entries()), fields };
  }

  if (contentType.includes('multipart/form-data')) {
    let form: FormData;
    try {
      const replayBody = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(replayBody).set(bytes);
      const replay = new Request(request.url, {
        method: 'POST',
        headers: { 'content-type': contentType },
        body: replayBody,
      });
      form = await replay.formData();
    } catch {
      throw new WebhookPayloadError('Não foi possível interpretar os campos multipart enviados.', 400);
    }
    const fields: PayloadField[] = [];
    for (const [key, value] of form.entries()) {
      if (typeof value === 'string') fields.push({ key, value });
    }
    return { payload: Object.fromEntries(fields.map(({ key, value }) => [key, value])), fields };
  }

  throw new WebhookPayloadError(
    'Formato não suportado. Envie application/json, application/x-www-form-urlencoded ou multipart/form-data.',
    415,
  );
}

function normalizeKey(value: string) {
  return value.toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function getPayloadField(fields: PayloadField[], aliases: string[]): string {
  const normalizedAliases = aliases.map(normalizeKey);
  const exact = fields.find(({ key }) => normalizedAliases.includes(normalizeKey(key)));
  if (exact) return exact.value.trim();
  const suffix = fields.find(({ key }) => {
    const normalized = normalizeKey(key);
    return normalizedAliases.some((alias) => normalized.endsWith(alias));
  });
  return suffix?.value.trim() || '';
}

export function parseWebhookDate(value: string): string | null {
  const text = value.trim();
  let parts: number[] | null = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    parts = text.split('-').map(Number);
  } else {
    const match = text.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
    if (match) parts = [Number(match[3]), Number(match[2]), Number(match[1])];
  }
  if (!parts) return null;
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
}

export function parseWebhookAmount(value: string): number | null {
  const text = value.trim().replace(/[^\d,.-]/g, '');
  if (!text) return null;
  const normalized = text.includes(',')
    ? text.replace(/\./g, '').replace(',', '.')
    : text;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function boundedText(value: string, maximumLength: number): string {
  return value.trim().slice(0, maximumLength);
}

