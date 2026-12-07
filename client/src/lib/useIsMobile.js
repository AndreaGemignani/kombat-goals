import { useEffect, useState } from 'react';
import { triggerTelegramHaptic } from './telegramMiniApp.js';

const MOBILE_QUERY = '(max-width: 860px), (max-height: 520px) and (max-width: 960px)';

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

// Locks --app-height & --app-width to the REAL visible viewport (fixes Safari/Chrome
// browser address-bar clipping & jumping so web browser feels 100% identical to native app!)
export function useSyncMobileViewport() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let raf = 0;
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const vv = window.visualViewport;
        const h = Math.round(vv?.height || window.innerHeight);
        const w = Math.round(vv?.width || window.innerWidth);
        document.documentElement.style.setProperty('--app-height', `${h}px`);
        document.documentElement.style.setProperty('--app-width', `${w}px`);
        if (window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
      });
    };

    const onOrientation = () => {
      sync();
      setTimeout(sync, 140);
      setTimeout(sync, 380);
    };

    const onFocusOut = () => {
      setTimeout(() => {
        window.scrollTo(0, 0);
        sync();
      }, 100);
    };

    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', onOrientation);
    window.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', onOrientation);
      window.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('scroll', sync);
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
      const vv = window.visualViewport;
      const w = vv?.width || window.innerWidth;
      const h = vv?.height || window.innerHeight;
      setIsPortrait(h > w);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    window.visualViewport?.addEventListener('resize', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      window.visualViewport?.removeEventListener('resize', check);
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
