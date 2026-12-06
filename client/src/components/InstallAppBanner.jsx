import React, { useState } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { usePwaInstall } from '../lib/pwaInstall.js';
import { sfx } from '../lib/sound.js';
import { triggerHaptic } from '../lib/useIsMobile.js';

const DISMISS_KEY = 'kg_install_banner_dismissed_v1';

export default function InstallAppBanner({ variant = 'bar', onAfterAction }) {
  const { t } = useI18n();
  const {
    isStandalone,
    isTelegram,
    openOfficialFromTelegram,
    canPromptNative,
    isIOS,
    isIOSAltBrowser,
    isAndroid,
    isInAppBrowser,
    androidChromeIntentUrl,
    promptNativeInstall,
  } = usePwaInstall();

  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showGuide, setShowGuide] = useState(false);

  // Never show when already launched as an installed standalone App!
  if (isStandalone) return null;
  if (variant === 'bar' && dismissed) return null;

  const handleInstallClick = async () => {
    sfx.coin();
    triggerHaptic(18);
    // Inside Telegram Mini App: open the OFFICIAL site in external Safari/Chrome
    // so users save our real neon K Web App without Telegram's "Close" top bar!
    if (isTelegram) {
      openOfficialFromTelegram();
      onAfterAction?.();
      return;
    }
    if (canPromptNative) {
      const res = await promptNativeInstall();
      if (res.outcome === 'accepted') {
        onAfterAction?.();
        return;
      }
    }
    setShowGuide(true);
  };

  const handleDismiss = () => {
    sfx.click();
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {}
  };

  const guideModal = showGuide && (
    <div className="modal-backdrop" style={{ zIndex: 3200 }} onClick={() => setShowGuide(false)}>
      <div className="modal-box arcade-panel arcade-panel-cyan" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.68rem' }}>
            {t.mInstallModalTitle}
          </div>
          <button type="button" className="btn-arcade btn-red btn-sm" onClick={() => setShowGuide(false)}>
            {t.close}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, background: '#080412', border: '1.5px solid #36235e', padding: '8px 10px' }}>
          <img
            src="/icon-192.png"
            alt="KOMBAT GOALS Icon"
            width={46}
            height={46}
            style={{ imageRendering: 'pixelated', border: '2px solid var(--neon-pink)', flexShrink: 0 }}
          />
          <div style={{ fontSize: '0.7rem', color: '#e2e8f0', lineHeight: 1.4 }}>{t.mInstallModalSub}</div>
        </div>

        {isInAppBrowser && (
          <div
            className="arcade-panel-red"
            style={{ padding: '8px 10px', marginBottom: 10, fontSize: '0.68rem', color: '#fecdd3', lineHeight: 1.4 }}
          >
            {t.mInstallInAppWarn}
            {isAndroid && androidChromeIntentUrl && (
              <a
                href={androidChromeIntentUrl}
                className="btn-arcade btn-green btn-sm"
                style={{ width: '100%', marginTop: 8, textDecoration: 'none' }}
              >
                {t.mInstallOpenChromeBtn}
              </a>
            )}
          </div>
        )}

        {canPromptNative ? (
          <button
            type="button"
            className="btn-arcade btn-green"
            style={{ width: '100%', padding: '13px 12px', marginBottom: 10 }}
            onClick={async () => {
              const res = await promptNativeInstall();
              if (res.outcome === 'accepted') {
                setShowGuide(false);
                onAfterAction?.();
              }
            }}
          >
            {t.mInstallNativeNowBtn}
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            <div style={{ background: '#090514', border: '2px solid var(--neon-cyan)', padding: '9px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  background: '#130b29',
                  border: '2px solid var(--neon-cyan)',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '1.15rem',
                  flexShrink: 0,
                  color: '#00f0ff',
                }}
              >
                {isIOS ? '⬆' : '⋮'}
              </div>
              <div>
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.54rem', marginBottom: 3 }}>
                  {isIOS ? t.mInstallIosStep1Title : t.mInstallAndroidStep1Title}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#e2e8f0', lineHeight: 1.38 }}>
                  {isIOS
                    ? isIOSAltBrowser
                      ? t.mCoachIosAltStep1
                      : t.mInstallIosStep1Desc
                    : t.mInstallAndroidStep1Desc}
                </div>
              </div>
            </div>

            <div style={{ background: '#090514', border: '2px solid var(--neon-gold)', padding: '9px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  background: '#1c1204',
                  border: '2px solid var(--neon-gold)',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '1.1rem',
                  flexShrink: 0,
                  color: '#ffd000',
                }}
              >
                {isIOS ? '＋' : '📲'}
              </div>
              <div>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.54rem', marginBottom: 3 }}>
                  {isIOS ? t.mInstallIosStep2Title : t.mInstallAndroidStep2Title}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#e2e8f0', lineHeight: 1.38 }}>
                  {isIOS ? t.mInstallIosStep2Desc : t.mInstallAndroidStep2Desc}
                </div>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          className="btn-arcade btn-gold"
          style={{ width: '100%', padding: '11px 10px', fontSize: '0.62rem' }}
          onClick={() => {
            sfx.click();
            setShowGuide(false);
          }}
        >
          {t.mInstallGotItBtn}
        </button>
      </div>
    </div>
  );

  if (variant === 'button') {
    return (
      <>
        <button type="button" className="btn-arcade btn-green btn-sm" onClick={handleInstallClick} style={{ width: '100%', padding: '10px 8px' }}>
          {t.mInstallSettingsBtn}
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <div className="m-install-bar">
        <div className="m-install-bar-left" onClick={handleInstallClick}>
          <img
            src="/icon-192.png"
            alt=""
            width={22}
            height={22}
            style={{ imageRendering: 'pixelated', border: '1px solid var(--neon-pink)', flexShrink: 0 }}
          />
          <span className="font-arcade glow-cyan" style={{ fontSize: '0.41rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t.mInstallBannerLabel}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
          <button
            type="button"
            className="btn-arcade btn-green btn-sm"
            style={{ padding: '4px 8px', fontSize: '0.46rem' }}
            onClick={handleInstallClick}
          >
            {isTelegram ? t.mInstallTelegramBarBtn : canPromptNative ? '⚡ 1-TAP' : t.mInstallBannerBtn}
          </button>
          <button
            type="button"
            className="m-install-dismiss"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
          >
            ✕
          </button>
        </div>
      </div>
      {guideModal}
    </>
  );
}
