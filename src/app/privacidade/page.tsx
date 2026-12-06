import Image from 'next/image';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de Privacidade · Erick Nascimento',
  description: 'Como a Erick Nascimento Produções trata os dados de clientes e contatos.',
};

const ATUALIZADA_EM = '1 de dezembro de 2026';

export default function PoliticaDePrivacidade() {
  return (
    <main data-theme="claro" className="public-paper min-h-dvh bg-fundo px-4 py-10 text-texto">
      <article className="mx-auto max-w-2xl space-y-6 text-[15px] leading-relaxed">
        <header className="space-y-1">
          <Image src="/marca/assinatura-escura.png" alt="Erick Nascimento" width={1307} height={318} priority className="mb-6 h-10 w-auto object-contain" />
          <h1 className="text-2xl font-bold">Política de Privacidade</h1>
          <p className="text-sm text-texto-suave">Erick Nascimento · fotografia e vídeo · Maceió, AL · atualizada em {ATUALIZADA_EM}</p>
        </header>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Quais dados coletamos</h2>
          <p>Quando você entra em contato pelo WhatsApp, Instagram, site ou formulário, guardamos seu nome, telefone, e-mail (se informado), as mensagens trocadas e os detalhes do trabalho que você pediu, como data, local e tipo de evento.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Para que usamos</h2>
          <p>Usamos esses dados só para responder seu contato, enviar orçamentos e propostas, preparar contratos, organizar a agenda e prestar o serviço contratado. Não vendemos nem compartilhamos seus dados para fins de publicidade de terceiros.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">WhatsApp</h2>
          <p>As conversas pelo WhatsApp usam a plataforma oficial WhatsApp Business da Meta. As mensagens ficam guardadas no nosso sistema de atendimento para que possamos acompanhar seu orçamento.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Integração com o Google Agenda</h2>
          <p>Se você usa o CRM e escolhe conectar sua conta Google, pedimos acesso apenas para criar e atualizar eventos na sua agenda (calendar.events) e listar suas agendas para você escolher qual usar (calendar.calendarlist.readonly). Usamos esses dados somente para mostrar e sincronizar seus compromissos dentro do CRM.</p>
          <p>Os dados do Google não são vendidos, não são usados para publicidade e não são compartilhados com terceiros. Os tokens de acesso ficam guardados em servidor, protegidos, e nunca no seu navegador. O uso e a transferência das informações recebidas das APIs do Google seguem a{' '}
            <a className="font-semibold underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Política de Dados de Usuário dos Serviços de API do Google</a>, incluindo os requisitos de Uso Limitado.</p>
          <p>Você pode desconectar o Google a qualquer momento na própria aba Agenda do CRM ou em <a className="font-semibold underline" href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>. Ao desconectar, apagamos os tokens guardados.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Onde os dados ficam</h2>
          <p>Os dados são armazenados em serviços de nuvem com acesso protegido por senha, usados apenas pela equipe da Erick Nascimento.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Seus direitos</h2>
          <p>Conforme a Lei Geral de Proteção de Dados (LGPD), você pode pedir a qualquer momento para ver, corrigir ou apagar seus dados. Basta escrever para <a className="font-semibold underline" href="mailto:contato@ericknascimento.com.br">contato@ericknascimento.com.br</a> ou mandar uma mensagem no nosso WhatsApp.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Exclusão de dados</h2>
          <p>Para pedir a exclusão dos seus dados, envie um e-mail para <a className="font-semibold underline" href="mailto:contato@ericknascimento.com.br">contato@ericknascimento.com.br</a> com o assunto &quot;Excluir meus dados&quot;. Respondemos em até 15 dias.</p>
        </section>
      </article>
    </main>
  );
}
