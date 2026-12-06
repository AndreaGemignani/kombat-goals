import { useEffect, useState } from 'react';

let deferredPrompt = null;
const listeners = new Set();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

export function detectMobilePlatform() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isInAppBrowser: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line|TikTok|Snapchat|MicroMessenger/i.test(ua);
  return { isIOS, isAndroid, isInAppBrowser };
}

export function initPwaInstallCapture() {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyListeners();
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

export async function triggerNativeInstallPrompt() {
  if (!deferredPrompt) return { outcome: 'unavailable' };
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notifyListeners();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    return { outcome: choice?.outcome || 'dismissed' };
  } catch {
    return { outcome: 'error' };
  }
}

export function usePwaInstall() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    const mq = typeof window !== 'undefined' ? window.matchMedia('(display-mode: standalone)') : null;
    if (mq?.addEventListener) mq.addEventListener('change', bump);
    return () => {
      listeners.delete(bump);
      if (mq?.removeEventListener) mq.removeEventListener('change', bump);
    };
  }, []);

  const standalone = isRunningStandalone();
  const { isIOS, isAndroid, isInAppBrowser } = detectMobilePlatform();

  return {
    isStandalone: standalone,
    canPromptNative: Boolean(deferredPrompt) && !standalone,
    isIOS,
    isAndroid,
    isInAppBrowser,
    promptNativeInstall: triggerNativeInstallPrompt,
  };
}
