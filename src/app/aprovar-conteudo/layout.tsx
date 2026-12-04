import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Aprovação de conteúdo',
  description: 'Veja os posts, comente e aprove.',
  robots: { index: false, follow: false },
};

export default function LayoutAprovarConteudo({ children }: { children: React.ReactNode }) {
  return children;
}
