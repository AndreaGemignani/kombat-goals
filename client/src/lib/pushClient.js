import { apiRequest } from './api.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function isIosSafariNotInstalled() {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
  return isIos && !standalone;
}

export function getPushCapabilities() {
  if (typeof window === 'undefined') {
    return { supported: false, permission: 'unsupported', needsIosInstall: false };
  }
  const needsIosInstall = isIosSafariNotInstalled();
  const hasApis =
    'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
  return {
    supported: hasApis,
    permission: hasApis ? Notification.permission : 'unsupported',
    needsIosInstall,
  };
}

export async function getCurrentPushSubscription() {
  if (!getPushCapabilities().supported) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToWebPush() {
  const caps = getPushCapabilities();
  if (!caps.supported) {
    throw new Error(
      caps.needsIosInstall
        ? 'Su iPhone installa prima l’app in Home (Condividi → Aggiungi a Home) per attivare le notifiche push!'
        : 'Il tuo browser non supporta le notifiche Web Push.'
    );
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error('Permesso notifiche negato dal browser.');
  }

  const { publicKey } = await apiRequest('/push/vapid-public-key');
  if (!publicKey) {
    throw new Error('Chiave push del server non disponibile.');
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  await apiRequest('/push/subscribe', {
    method: 'POST',
    body: {
      subscription: json,
      userAgent: navigator.userAgent || '',
    },
  });

  return sub;
}

export async function unsubscribeFromWebPush() {
  const sub = await getCurrentPushSubscription();
  if (sub) {
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => {});
    await apiRequest('/push/unsubscribe', {
      method: 'POST',
      body: { endpoint },
    }).catch(() => {});
  } else {
    await apiRequest('/push/unsubscribe', {
      method: 'POST',
      body: {},
    }).catch(() => {});
  }
  return true;
}

export async function sendTestWebPush() {
  return apiRequest('/push/test', { method: 'POST', body: {} });
}
