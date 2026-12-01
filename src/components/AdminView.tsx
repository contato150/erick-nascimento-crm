'use client';

import { ShieldCheck } from 'lucide-react';
import ContasClientes from '@/components/integracoes/ContasClientes';

// Administração geral do CRM: só o administrador (dono do CRM) vê esta aba.
export default function AdminView() {
  return (
    <div className="space-y-6">
      <section className="obs-hero rounded-3xl p-5 sm:p-7">
        <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-text">
          <ShieldCheck className="h-4 w-4" /> Só você vê esta área
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Administração geral</h1>
        <p className="mt-2 text-sm text-zinc-300">Crie e acompanhe as contas dos estúdios que usam o seu CRM.</p>
      </section>
      <ContasClientes />
    </div>
  );
}
