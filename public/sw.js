// Service worker do CRM: mostra o aviso de mensagem nova do WhatsApp mesmo com o CRM fechado.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let titulo = 'WhatsApp · nova mensagem';
    let corpo = 'Abra o CRM para responder.';
    let tag = 'whatsapp';
    try {
      const resposta = await fetch('/api/push/ultima', { credentials: 'include', cache: 'no-store' });
      if (resposta.ok) {
        const dados = await resposta.json();
        if (dados && dados.titulo) { titulo = dados.titulo; corpo = dados.corpo || corpo; tag = dados.tag || tag; }
      }
    } catch (e) { /* sem rede: usa o texto padrão */ }
    await self.registration.showNotification(titulo, { body: corpo, tag, icon: '/favicon.ico', badge: '/favicon.ico', renotify: true });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const aba of abas) { if ('focus' in aba) return aba.focus(); }
    return self.clients.openWindow('/');
  })());
});
