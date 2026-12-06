import React, { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { usePwaInstall } from '../lib/pwaInstall.js';
import { sfx } from '../lib/sound.js';
import { triggerHaptic } from '../lib/useIsMobile.js';

const COACH_COOLDOWN_KEY = 'kg_install_coach_dismissed_until_v1';
const COOLDOWN_MS = 48 * 60 * 60 * 1000; // 48 hours

function isInCooldown() {
  try {
    const until = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

// Smart floating mobile App-Install Coach:
// - iPhone Safari: compact bottom card with bouncing arrow pointing straight at Safari's ⬆ Share button!
// - iPhone WhatsApp/IG webview: clear "Open in Safari" hint
// - Android Chrome: 1-Tap Native WebAPK App Card (triggers real OS install dialog in 1 tap!)
// - Android WhatsApp/IG webview: 1-Tap Chrome Intent Escape button to break out into Chrome & install!
// Automatically hidden when already running as a standalone installed Web App or during Arena combat.
export default function InstallAppCoach({ hidden = false }) {
  const { t } = useI18n();
  const {
    isStandalone,
    isTelegram,
    canTelegramAddHome,
    addTelegramHomeScreen,
    canPromptNative,
    isIOS,
    isIOSSafari,
    isIOSAltBrowser,
    isAndroid,
    isInAppBrowser,
    isLocalPreview,
    androidChromeIntentUrl,
    promptNativeInstall,
  } = usePwaInstall();

  const [dismissed, setDismissed] = useState(() => (isLocalPreview ? false : isInCooldown()));
  const [readyDelay, setReadyDelay] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setReadyDelay(true), 950);
    return () => clearTimeout(timer);
  }, []);

  if (hidden || isStandalone || dismissed || !readyDelay) return null;

  const showTelegramHome = isTelegram && canTelegramAddHome;
  const showAndroidNative = !isTelegram && canPromptNative;
  const showAndroidInApp = !isTelegram && !showAndroidNative && isAndroid && isInAppBrowser;
  const showIOS = !isTelegram && !showAndroidNative && isIOS;

  if (!showTelegramHome && !showAndroidNative && !showAndroidInApp && !showIOS) return null;

  const dismissCoach = () => {
    sfx.click();
    setDismissed(true);
    try {
      localStorage.setItem(COOLDOWN_KEY, String(Date.now() + COOLDOWN_MS));
    } catch {}
  };

  const handleAndroidInstall = async () => {
    sfx.coin();
    triggerHaptic(20);
    const res = await promptNativeInstall();
    if (res.outcome === 'accepted') {
      setDismissed(true);
    }
  };

  return (
    <div className="m-install-coach-wrap" role="dialog" aria-label={t.mInstallModalTitle}>
      <div className={`m-install-coach-card arcade-panel ${showAndroidNative || showTelegramHome ? 'arcade-panel-gold' : 'arcade-panel-cyan'}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src="/icon-192.png"
            alt="KOMBAT GOALS"
            width={42}
            height={42}
            style={{
              imageRendering: 'pixelated',
              border: '2px solid var(--neon-pink)',
              boxShadow: '0 0 12px rgba(255,42,133,0.45)',
              flexShrink: 0,
            }}
          />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.56rem', lineHeight: 1.35 }}>
              {showTelegramHome || showAndroidNative
                ? t.mCoachAndroidTitle
                : showAndroidInApp
                  ? t.mCoachAndroidInAppTitle
                  : isInAppBrowser
                    ? t.mCoachIosInAppTitle
                    : t.mCoachIosTitle}
            </div>

            {(showTelegramHome || showAndroidNative) && (
              <div style={{ fontSize: '0.64rem', color: '#cbd5e1', marginTop: 3, lineHeight: 1.35 }}>
                {t.mCoachAndroidSub}
              </div>
            )}

            {showAndroidInApp && (
              <div style={{ fontSize: '0.63rem', color: '#e2e8f0', marginTop: 3, lineHeight: 1.35 }}>
                {t.mCoachAndroidInAppDesc}
              </div>
            )}

            {showIOS && isInAppBrowser && (
              <div style={{ fontSize: '0.63rem', color: '#fde68a', marginTop: 3, lineHeight: 1.35 }}>
                {t.mCoachIosInAppDesc}
              </div>
            )}

            {showIOS && !isInAppBrowser && (
              <div className="m-coach-steps">
                <span className="m-coach-step-pill cyan">
                  {isIOSAltBrowser ? t.mCoachIosAltStep1 : t.mCoachIosStep1}
                </span>
                <span className="m-coach-step-pill gold">{t.mCoachIosStep2}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="m-install-dismiss"
            style={{ alignSelf: 'flex-start', width: 24, height: 24 }}
            onClick={dismissCoach}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Action Footer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 9 }}>
          {showTelegramHome && (
            <button
              type="button"
              className="btn-arcade btn-green"
              style={{ width: '100%', padding: '11px 10px', fontSize: '0.64rem' }}
              onClick={() => {
                sfx.coin();
                triggerHaptic(20);
                addTelegramHomeScreen();
                dismissCoach();
              }}
            >
              {t.mInstallNativeNowBtn}
            </button>
          )}

          {showAndroidNative && (
            <button
              type="button"
              className="btn-arcade btn-green"
              style={{ width: '100%', padding: '11px 10px', fontSize: '0.64rem' }}
              onClick={handleAndroidInstall}
            >
              {t.mInstallNativeNowBtn}
            </button>
          )}

          {showAndroidInApp && androidChromeIntentUrl && (
            <a
              href={androidChromeIntentUrl}
              className="btn-arcade btn-green"
              style={{ width: '100%', padding: '10px 10px', fontSize: '0.58rem', textDecoration: 'none' }}
              onClick={() => {
                sfx.coin();
                triggerHaptic(18);
              }}
            >
              {t.mInstallOpenChromeBtn}
            </a>
          )}

          <button
            type="button"
            className="m-coach-skip-btn"
            onClick={dismissCoach}
          >
            {t.mCoachSkipBrowser}
          </button>
        </div>
      </div>

      {/* Glowing Animated Pointer Arrow directly above iPhone Safari's bottom ⬆ Share button! */}
      {showIOS && isIOSSafari && (
        <div className="m-coach-arrow-down" aria-hidden="true">
          ▼
        </div>
      )}
    </div>
  );
}
