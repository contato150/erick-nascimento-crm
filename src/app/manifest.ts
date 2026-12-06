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
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
      },
      {
        src: '/marca/simbolo-claro.png',
        sizes: '517x416',
        type: 'image/png',
      },
    ],
  };
}
