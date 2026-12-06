import { useEffect, useState } from 'react';
import { isTelegramMiniApp, openOfficialInstallInBrowser } from './telegramMiniApp.js';

let deferredPrompt = null;
let forcedInstallFlag = false;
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
    return {
      isIOS: false,
      isIOSSafari: false,
      isIOSAltBrowser: false,
      isAndroid: false,
      isInAppBrowser: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser =
    /FBAN|FBAV|Instagram|WhatsApp|Line|TikTok|Snapchat|MicroMessenger/i.test(ua) ||
    (isAndroid && /; wv\)/i.test(ua));
  const isIOSAltBrowser = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  const isIOSSafari = isIOS && !isInAppBrowser && !isIOSAltBrowser;
  return { isIOS, isIOSSafari, isIOSAltBrowser, isAndroid, isInAppBrowser };
}

export function getAndroidChromeIntentUrl() {
  if (typeof window === 'undefined') return '';
  try {
    const loc = window.location;
    const scheme = (loc.protocol || 'https:').replace(':', '');
    const hostAndPath = `${loc.host}${loc.pathname}${loc.search}${loc.hash}`;
    const fallback = encodeURIComponent(loc.href);
    return `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end;`;
  } catch {
    return '';
  }
}

export function initPwaInstallCapture() {
  if (typeof window === 'undefined') return;

  // Detect `?install=1` handoff (e.g. from Telegram Mini App -> external Safari/Chrome),
  // remember it in memory, and immediately strip `?install=1` from the URL bar so
  // "Add to Home Screen" saves the clean root URL (zero loop on future launches!).
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('install') === '1') {
      forcedInstallFlag = true;
      url.searchParams.delete('install');
      const clean = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', clean || '/');
    }
  } catch {}

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    forcedInstallFlag = false;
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

function getLocalPreviewMode() {
  if (typeof window === 'undefined') return null;
  if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') return null;
  try {
    return new URLSearchParams(window.location.search).get('preview_install');
  } catch {
    return null;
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

  const preview = getLocalPreviewMode();
  const isTelegram = preview === 'telegram' ? true : isTelegramMiniApp();
  const standalone = preview ? false : isRunningStandalone();
  const detected = detectMobilePlatform();

  const isIOS = preview === 'ios' || preview === 'ios_inapp' ? true : preview ? false : detected.isIOS;
  const isIOSSafari = preview === 'ios' ? true : preview ? false : detected.isIOSSafari;
  const isIOSAltBrowser = preview ? false : detected.isIOSAltBrowser;
  const isAndroid = preview === 'android' || preview === 'android_inapp' ? true : preview ? false : detected.isAndroid;
  const isInAppBrowser =
    preview === 'android_inapp' || preview === 'ios_inapp' ? true : preview ? false : detected.isInAppBrowser;
  const canPromptNative = preview === 'android' ? true : Boolean(deferredPrompt) && !standalone && !isTelegram;

  return {
    isStandalone: standalone,
    isTelegram,
    forcedInstall: forcedInstallFlag && !standalone && !isTelegram,
    openOfficialFromTelegram: openOfficialInstallInBrowser,
    canPromptNative,
    isIOS,
    isIOSSafari,
    isIOSAltBrowser,
    isAndroid,
    isInAppBrowser,
    isLocalPreview: Boolean(preview),
    androidChromeIntentUrl: isAndroid ? getAndroidChromeIntentUrl() : '',
    promptNativeInstall: triggerNativeInstallPrompt,
  };
}
