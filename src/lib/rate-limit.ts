import { NextRequest, NextResponse } from 'next/server';

interface BucketEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, BucketEntry>();

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown-ip';
}

export function enforceRateLimit(
  req: NextRequest,
  options: {
    scope: string;
    limit: number;
    windowMs: number;
    keySuffix?: string;
  }
): NextResponse | null {
  const now = Date.now();
  const ip = getClientIp(req);
  const key = `${options.scope}:${ip}:${options.keySuffix || 'default'}`;

  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + options.windowMs });
    return null;
  }

  if (current.count >= options.limit) {
    const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return NextResponse.json(
      {
        ok: false,
        error: 'Muitas requisições em pouco tempo. Tente novamente em instantes.',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSec),
        },
      }
    );
  }

  current.count += 1;
  buckets.set(key, current);
  return null;
}
