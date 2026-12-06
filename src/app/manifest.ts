import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Erick Nascimento | CRM',
    short_name: 'Erick CRM',
    description: 'Gestão de clientes, contratos, financeiro e agenda audiovisual.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F2F2F2',
    theme_color: '#0D351D',
    icons: [
      { src: '/icones/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icones/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icones/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
