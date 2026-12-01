import type { Metadata } from 'next';
import VitrineDesign from './VitrineDesign';

export const metadata: Metadata = {
  title: 'Peças do design | CRM',
  robots: { index: false, follow: false },
};

// Vitrine das peças base do CRM (fase 1 do redesign). Não mostra dado nenhum.
export default function PaginaDesign() {
  return <VitrineDesign />;
}
