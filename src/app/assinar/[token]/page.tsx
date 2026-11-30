import { Suspense } from 'react';
import { redirect } from 'next/navigation';

export default function AssinarContratoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<main className="public-paper grid min-h-dvh place-items-center bg-[#FAF8F5] p-6 text-sm font-medium text-zinc-600">Abrindo o link de assinatura...</main>}>
      <RedirecionarParaFechar params={params} />
    </Suspense>
  );
}

async function RedirecionarParaFechar({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<never> {
  const { token } = await params;
  redirect(`/fechar/${encodeURIComponent(token)}`);
}
