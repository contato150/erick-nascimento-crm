import Image from 'next/image';
import Link from 'next/link';

export default function NaoEncontrada() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-fundo p-6">
      <div className="w-full max-w-sm rounded-2xl border border-linha bg-superficie p-8 text-center">
        <Image src="/marca/assinatura-escura.png" alt="Erick Nascimento" width={1307} height={318} priority className="mx-auto mb-6 h-10 w-auto object-contain" />
        <h1 className="text-xl font-bold text-texto">Página não encontrada</h1>
        <p className="mt-2 text-sm text-texto-suave">O link pode estar incompleto ou ter expirado. Confira o endereço ou volte para o início.</p>
        <Link href="/" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-primaria px-5 text-sm font-bold text-texto-sobre-primaria transition hover:bg-primaria/90">
          Voltar para o CRM
        </Link>
      </div>
    </main>
  );
}
