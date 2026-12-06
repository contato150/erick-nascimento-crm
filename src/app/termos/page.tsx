import Image from 'next/image';
import type { Metadata } from 'next';
import { TERMOS_SECOES } from '@/lib/termos-de-uso';

export const metadata: Metadata = {
  title: 'Termos de Uso · Erick Nascimento',
  description: 'Termos de uso do CRM Erick Nascimento.',
};

export default function TermosDeUso() {
  return (
    <main data-theme="claro" className="public-paper min-h-dvh bg-fundo px-4 py-10 text-texto">
      <article className="mx-auto max-w-2xl space-y-6 text-[15px] leading-relaxed">
        <header className="space-y-1">
          <Image src="/marca/assinatura-escura.png" alt="Erick Nascimento" width={1307} height={318} priority className="mb-6 h-10 w-auto object-contain" />
          <h1 className="text-2xl font-bold">Termos de Uso</h1>
          <p className="text-sm text-texto-suave">CRM Erick Nascimento · Maceió, AL</p>
        </header>
        {TERMOS_SECOES.map((secao) => (
          <section key={secao.titulo} className="space-y-2">
            <h2 className="text-lg font-semibold">{secao.titulo}</h2>
            {secao.itens.map((item) => (
              <p key={item}>{item}</p>
            ))}
          </section>
        ))}
        <p>
          Dúvidas: <a className="font-semibold underline" href="mailto:contato@ericknascimento.com.br">contato@ericknascimento.com.br</a>. Veja também a{' '}
          <a className="font-semibold underline" href="/privacidade">Política de Privacidade</a>.
        </p>
      </article>
    </main>
  );
}
