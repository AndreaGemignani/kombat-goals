// ============================================================================
// KOMBAT GOALS — TELEGRAM MINI APP 2.0 INTEGRATION
// Auto-enables native fullscreen, dark neon header, swipe-down protection
// (so battle controls never accidentally dismiss the app), iPhone Taptic
// Engine haptics, safe-area HUD insets, and clean handoff via tg.openLink()
// to install the OFFICIAL neon Web App (avoiding Telegram's t.me shortcut loop!).
// ============================================================================

export function getTelegramWebApp() {
  if (typeof window === 'undefined') return null;
  const tg = window.Telegram?.WebApp;
  if (!tg) return null;
  // Detect genuine Telegram Mini App launch (initData present or real Telegram platform)
  const hasInitData = Boolean(tg.initData && tg.initData.length > 0);
  const validPlatform = Boolean(tg.platform && tg.platform !== 'unknown');
  if (!hasInitData && !validPlatform) return null;
  return tg;
}

export function isTelegramMiniApp() {
  return Boolean(getTelegramWebApp());
}

function syncTelegramSafeAreas(tg) {
  if (typeof document === 'undefined' || !tg) return;
  const root = document.documentElement;
  const safeTop = Math.max(0, Number(tg.safeAreaInset?.top || 0));
  const contentTop = Math.max(0, Number(tg.contentSafeAreaInset?.top || 0));
  const safeBottom = Math.max(0, Number(tg.safeAreaInset?.bottom || 0));
  const contentBottom = Math.max(0, Number(tg.contentSafeAreaInset?.bottom || 0));

  root.style.setProperty('--tg-safe-top', `${safeTop + contentTop}px`);
  root.style.setProperty('--tg-safe-bottom', `${Math.max(safeBottom, contentBottom)}px`);
  root.classList.add('is-telegram-miniapp');
  if (tg.isFullscreen) {
    root.classList.add('is-telegram-fullscreen');
  } else {
    root.classList.remove('is-telegram-fullscreen');
  }
}

export function initTelegramMiniApp() {
  const tg = getTelegramWebApp();
  if (!tg) return false;

  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#07040f');
    tg.setBackgroundColor?.('#07040f');
    tg.setBottomBarColor?.('#07040f');
    tg.disableVerticalSwipes?.();

    // Request native Telegram Mini Apps 2.0 fullscreen on mobile phones!
    const mobilePlatform = /ios|android/i.test(String(tg.platform || ''));
    if (mobilePlatform && typeof tg.requestFullscreen === 'function' && !tg.isFullscreen) {
      try {
        tg.requestFullscreen();
      } catch {}
    }

    syncTelegramSafeAreas(tg);

    tg.onEvent?.('safeAreaChanged', () => syncTelegramSafeAreas(tg));
    tg.onEvent?.('contentSafeAreaChanged', () => syncTelegramSafeAreas(tg));
    tg.onEvent?.('fullscreenChanged', () => syncTelegramSafeAreas(tg));
    tg.onEvent?.('viewportChanged', () => {
      syncTelegramSafeAreas(tg);
      if (tg.viewportStableHeight) {
        document.documentElement.style.setProperty('--app-height', `${Math.round(tg.viewportStableHeight)}px`);
      }
    });
  } catch {}

  return true;
}

export function triggerTelegramHaptic(intensity = 'light') {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return false;
  try {
    if (intensity === 'success' || intensity === 'error' || intensity === 'warning') {
      tg.HapticFeedback.notificationOccurred(intensity);
    } else {
      tg.HapticFeedback.impactOccurred(intensity);
    }
    return true;
  } catch {
    return false;
  }
}

// Opens the official public KOMBAT GOALS URL in external Safari (iOS) / Chrome (Android)
// with `?install=1` so users immediately install the real standalone neon Web App
// (with our neon K icon, zero Telegram "Close" topbar, and zero install loop!).
export function openOfficialInstallInBrowser() {
  if (typeof window === 'undefined') return false;
  const targetUrl = `${window.location.origin}/?install=1`;
  const tg = getTelegramWebApp();
  try {
    if (tg && typeof tg.openLink === 'function') {
      tg.openLink(targetUrl, { try_instant_view: false });
      return true;
    }
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    return true;
  } catch {
    try {
      window.location.href = targetUrl;
    } catch {}
    return false;
  }
}
