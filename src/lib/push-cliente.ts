'use client';

// Liga o aviso do CRM neste aparelho (Web Push), para tocar mesmo com o CRM fechado.
// No iPhone só funciona com o CRM adicionado à Tela de Início e aberto por lá.

export function pushSuportado() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function iphoneForaDaTelaInicial() {
  if (typeof window === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const instalado = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  return ios && !instalado;
}

/** Pede permissão (se precisar) e registra este aparelho. */
export async function ativarPush(): Promise<boolean> {
  try {
    const chave = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!chave || !pushSuportado()) return false;
    if (Notification.permission === 'default') {
      const resposta = await Notification.requestPermission();
      if (resposta !== 'granted') return false;
    }
    if (Notification.permission !== 'granted') return false;
    const registro = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    let inscricao = await registro.pushManager.getSubscription();
    if (!inscricao) {
      const bytes = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      inscricao = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
    }
    const resposta = await fetch('/api/push/inscrever', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inscricao.toJSON()),
    });
    return resposta.ok;
  } catch {
    return false;
  }
}

/** Este aparelho já está inscrito? */
export async function pushAtivoNesteAparelho(): Promise<boolean> {
  try {
    if (!pushSuportado() || Notification.permission !== 'granted') return false;
    const registro = await navigator.serviceWorker.getRegistration('/sw.js');
    return Boolean(await registro?.pushManager.getSubscription());
  } catch {
    return false;
  }
}
