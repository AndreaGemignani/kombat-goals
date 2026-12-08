import { useEffect, useState } from 'react';
import { triggerTelegramHaptic } from './telegramMiniApp.js';

const MOBILE_QUERY = '(max-width: 860px), (max-height: 560px) and (max-width: 1024px)';

export function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(MOBILE_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia(MOBILE_QUERY);
    const update = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return isMobile;
}

const lastViewportMetrics = { w: 0, h: 0, top: -1, left: -1 };

function readExactViewport() {
  const vv = window.visualViewport;
  const isStandalone =
    window.navigator?.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches;
  const activeTag = document.activeElement?.tagName;
  const keyboardOpen = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

  // In iOS Standalone Home Screen Web App with keyboard closed, innerWidth/innerHeight
  // match the exact full physical screen (avoiding iOS visualViewport safe-area drift!).
  const w = Math.round(isStandalone && !keyboardOpen ? window.innerWidth : vv?.width || window.innerWidth);
  const h = Math.round(isStandalone && !keyboardOpen ? window.innerHeight : vv?.height || window.innerHeight);
  const top = Math.round(isStandalone && !keyboardOpen ? 0 : vv?.offsetTop || 0);
  const left = Math.round(isStandalone && !keyboardOpen ? 0 : vv?.offsetLeft || 0);
  return { w, h, top, left };
}

export function syncMobileViewportNow(force = false) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const { w, h, top, left } = readExactViewport();
  const rootStyle = document.documentElement.style;

  // Only mutate CSS custom properties when metrics actually change — prevents iOS Safari
  // from invalidating scroll-container layout and swallowing button taps right after scrolling!
  if (force || h !== lastViewportMetrics.h) {
    lastViewportMetrics.h = h;
    rootStyle.setProperty('--app-height', `${h}px`);
  }
  if (force || w !== lastViewportMetrics.w) {
    lastViewportMetrics.w = w;
    rootStyle.setProperty('--app-width', `${w}px`);
  }
  if (force || top !== lastViewportMetrics.top) {
    lastViewportMetrics.top = top;
    rootStyle.setProperty('--app-offset-top', `${top}px`);
  }
  if (force || left !== lastViewportMetrics.left) {
    lastViewportMetrics.left = left;
    rootStyle.setProperty('--app-offset-left', `${left}px`);
  }
}

// Locks --app-height / --app-width / --app-offset-* to the REAL visible viewport without
// triggering scroll-reset jumps or swallowed button taps on iOS Safari / Standalone PWA!
export function useSyncMobileViewport() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let raf = 0;
    const scheduleSync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => syncMobileViewportNow(false));
    };

    const onOrientation = () => {
      syncMobileViewportNow(true);
      setTimeout(() => syncMobileViewportNow(true), 120);
      setTimeout(() => syncMobileViewportNow(true), 360);
    };

    // Only reset document scroll when an actual keyboard input blurs (never when tapping buttons!)
    const onFocusOut = (e) => {
      const tag = e?.target?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
      setTimeout(() => {
        if (window.scrollY !== 0 || window.scrollX !== 0) {
          window.scrollTo(0, 0);
        }
        syncMobileViewportNow(false);
      }, 120);
    };

    syncMobileViewportNow(true);
    const onVvScroll = () => {
      if (document.body.classList.contains('in-battle-mode')) {
        scheduleSync();
      }
    };
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('orientationchange', onOrientation);
    window.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', scheduleSync);
    window.visualViewport?.addEventListener('scroll', onVvScroll);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', onOrientation);
      window.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', scheduleSync);
      window.visualViewport?.removeEventListener('scroll', onVvScroll);
    };
  }, []);
}

export function useIsPortraitViewport() {
  const [isPortrait, setIsPortrait] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.innerHeight > window.innerWidth;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const check = () => {
      const { w, h } = readExactViewport();
      setIsPortrait(h > w);
    };
    const onOrientation = () => {
      check();
      setTimeout(check, 120);
      setTimeout(check, 360);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', onOrientation);
    window.visualViewport?.addEventListener('resize', check);
    window.screen?.orientation?.addEventListener?.('change', onOrientation);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', onOrientation);
      window.visualViewport?.removeEventListener('resize', check);
      window.screen?.orientation?.removeEventListener?.('change', onOrientation);
    };
  }, []);

  return isPortrait;
}

export async function enterBattleLandscape() {
  if (typeof window === 'undefined') return;
  try {
    const isTg = Boolean(window.Telegram?.WebApp?.initData);
    if (!isTg && !document.fullscreenElement && document.documentElement?.requestFullscreen) {
      await document.documentElement.requestFullscreen().catch(() => {});
    }
  } catch {}
  try {
    if (window.screen?.orientation?.lock) {
      await window.screen.orientation.lock('landscape').catch(() => {});
    }
  } catch {}
}

export async function exitBattleLandscape() {
  if (typeof window === 'undefined') return;
  try {
    if (window.screen?.orientation?.lock) {
      await window.screen.orientation.lock('portrait').catch(() => {});
    }
  } catch {}
  try {
    window.screen?.orientation?.unlock?.();
  } catch {}
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen().catch(() => {});
    }
  } catch {}
}

export function triggerHaptic(ms = 14) {
  // Real iPhone Taptic Engine & Android haptics when running inside Telegram Mini App!
  if (triggerTelegramHaptic(ms >= 24 ? 'heavy' : ms >= 15 ? 'medium' : 'light')) {
    return;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {}
}
