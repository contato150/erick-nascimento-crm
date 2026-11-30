import 'server-only';

import { createClient } from '@supabase/supabase-js';

export class SupabaseAdminConfigurationError extends Error {
  constructor() {
    super('Integrações públicas indisponíveis: configure NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no servidor.');
    this.name = 'SupabaseAdminConfigurationError';
  }
}

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new SupabaseAdminConfigurationError();
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
