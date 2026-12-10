import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import '../styles/labs.css';

// Each integrated personal web-app is lazy-loaded on demand so Kombat Goals stays ultra-light!
const RussianBootcamp = lazy(() => import('./russian/RussianBootcamp.jsx'));
const OnlineNoteApp = lazy(() => import('./notes/OnlineNoteApp.jsx'));
const BitChatApp = lazy(() => import('./bitchat/BitChatApp.jsx'));

/**
 * Modular Mini-Apps Registry.
 * To add any future personal tool / trainer / utility online inside this app,
 * simply register a new entry here with its lazy-loaded component.
 */
export const LAB_APPS = [
  {
    id: 'russian',
    icon: '🎧',
    categoryIt: 'LINGUE • 14 GIORNI',
    categoryEn: 'LANGUAGES • 14 DAYS',
    titleIt: 'Russo Orale 14G',
    titleEn: 'Oral Russian 14D',
    descIt: 'Bootcamp parlato: HVPT suoni, 140 chunk SRS, Shadowing M/F, Gemini Live 4/3/2 e IPA.',
    descEn: 'Spoken bootcamp: HVPT ear training, 140 SRS chunks, M/F Shadowing, Gemini Live 4/3/2 & IPA.',
    tags: ['🔊 Audio Nativo', '☁ Cloud Sync', '🎯 +120 KP'],
    accent: 'cyan',
    render: ({ currentUser, goals, onGoalCreated, onNotify }) => (
      <RussianBootcamp
        currentUser={currentUser}
        goals={goals}
        onGoalCreated={onGoalCreated}
        onNotify={onNotify}
      />
    ),
  },
  {
    id: 'notes',
    icon: '📓',
    categoryIt: 'PRODUTTIVITÀ • KOMPAI',
    categoryEn: 'PRODUCTIVITY • KOMPAI',
    titleIt: 'OnlineNote + Kompai',
    titleEn: 'OnlineNote + Kompai',
    descIt: 'Quaderno digitale a quadretti, checklist, link condivisi, calendario mensile e promemoria Telegram con Kompai.',
    descEn: 'Grid notebook, checklists, link sharing, monthly calendar & Telegram reminders via Kompai.',
    tags: ['🔒 Sblocco Codice', '📅 Calendario', '✈ Bot Kompai'],
    accent: 'gold',
    requiresUnlock: true,
    render: ({ currentUser, onNotesUnlocked, onNotify }) => (
      <OnlineNoteApp
        currentUser={currentUser}
        onNotesUnlocked={onNotesUnlocked}
        onNotify={onNotify}
      />
    ),
  },
  {
    id: 'bitchat',
    icon: '📡',
    categoryIt: 'PRIVACY • NOSTR + TOR',
    categoryEn: 'PRIVACY • NOSTR + TOR',
    titleIt: 'BitChat E2EE',
    titleEn: 'BitChat E2EE',
    descIt: 'Messaggistica cifrata client-side (NIP-17/59 -48h, Daily HKDF Ratchet, stanze Geohash Kind 20000, Auto-Wipe 23:59) via Blind Proxy Tor.',
    descEn: 'Client-side E2EE messaging (NIP-17/59 -48h, Daily HKDF Ratchet, Kind 20000 Geohash rooms, 23:59 Auto-Wipe) over Tor Blind Proxy.',
    tags: ['🧅 Tor Proxy', '🛡️ Daily Ratchet', '🔥 Panic Wipe'],
    accent: 'green',
    render: ({ onNotify }) => <BitChatApp onNotify={onNotify} />,
  },
];

export default function LabsHub({
  currentUser,
  goals = [],
  initialAppId = null,
  onClearInitialApp,
  onGoalCreated,
  onNotesUnlocked,
  onNotify,
  onExitLabs,
}) {
  const { lang, t } = useI18n();
  const isMobile = useIsMobile();
  const [activeAppId, setActiveAppId] = useState(() => {
    if (initialAppId && LAB_APPS.some((a) => a.id === initialAppId)) {
      return initialAppId;
    }
    return null;
  });

  useEffect(() => {
    if (initialAppId && LAB_APPS.some((a) => a.id === initialAppId)) {
      setActiveAppId(initialAppId);
      onClearInitialApp?.();
    }
  }, [initialAppId, onClearInitialApp]);

  const activeApp = LAB_APPS.find((a) => a.id === activeAppId) || null;

  const openApp = (id) => {
    sfx.click();
    triggerHaptic(12);
    setActiveAppId(id);
  };

  const backToHub = () => {
    sfx.click();
    triggerHaptic(8);
    setActiveAppId(null);
  };

  const exitLabs = () => {
    sfx.click();
    triggerHaptic(8);
    setActiveAppId(null);
    onExitLabs?.();
  };

  const appLoadingFallback = (
    <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 36, fontSize: '0.6rem' }}>
      {t.loadingText}
    </div>
  );

  // =========================================================================
  // ACTIVE MINI-APP VIEW (Slim 32px breadcrumb bar + full-height mini-app)
  // =========================================================================
  if (activeApp) {
    const appTitle = lang === 'en' ? activeApp.titleEn : activeApp.titleIt;
    const breadcrumbBar = (
      <div className={`labs-app-bar ${!isMobile ? 'labs-desktop-app-bar' : ''}`}>
        <button type="button" className="labs-bar-btn" onClick={backToHub}>
          ← LAB
        </button>
        <div className="labs-bar-crumb">
          <span>{activeApp.icon}</span>
          <strong style={{ color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis' }}>{appTitle}</strong>
        </div>
        <button type="button" className="labs-bar-btn exit" onClick={exitLabs} title={t.labsBackToGame}>
          ✕ {isMobile ? 'GIOCO' : t.labsBackToGameShort}
        </button>
      </div>
    );

    const renderedApp = (
      <Suspense fallback={appLoadingFallback}>
        {activeApp.render({ currentUser, goals, onGoalCreated, onNotesUnlocked, onNotify })}
      </Suspense>
    );

    if (isMobile) {
      return (
        <div className="labs-mobile-root">
          {breadcrumbBar}
          <div className="labs-app-stage">{renderedApp}</div>
        </div>
      );
    }

    return (
      <div className="labs-root">
        {breadcrumbBar}
        <div className="labs-desktop-stage">{renderedApp}</div>
      </div>
    );
  }

  // =========================================================================
  // LABS HUB DIRECTORY (Clean isolated space for personal extra apps)
  // =========================================================================
  const hubContent = (
    <>
      <div className="labs-hero">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="labs-hero-title">
            <span>🧪 {t.labsTitle}</span>
            <span className="labs-count-pill">
              {LAB_APPS.length} {LAB_APPS.length === 1 ? 'APP' : 'APPS'}
            </span>
          </div>
          <div className="labs-hero-sub">{t.labsSubtitle}</div>
        </div>
        <button
          type="button"
          className="btn-arcade btn-sm"
          style={{ flexShrink: 0, padding: isMobile ? '6px 8px' : '7px 11px', fontSize: isMobile ? '0.44rem' : '0.5rem' }}
          onClick={exitLabs}
        >
          ← {t.labsBackToGameShort}
        </button>
      </div>

      <div className="labs-grid">
        {LAB_APPS.map((app) => {
          const cat = lang === 'en' ? app.categoryEn : app.categoryIt;
          const title = lang === 'en' ? app.titleEn : app.titleIt;
          const desc = lang === 'en' ? app.descEn : app.descIt;
          return (
            <div
              key={app.id}
              role="button"
              tabIndex={0}
              className={`labs-card accent-${app.accent}`}
              onClick={() => openApp(app.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openApp(app.id);
                }
              }}
            >
              <div>
                <div className="labs-card-top">
                  <div className="labs-card-icon">{app.icon}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="labs-card-cat">{cat}</div>
                    <div className="labs-card-title">{title}</div>
                    <div className="labs-card-desc">{desc}</div>
                  </div>
                </div>
                {app.tags?.length > 0 && (
                  <div className="labs-card-tags" style={{ marginTop: 9 }}>
                    {app.tags.map((tag) => (
                      <span key={tag} className="labs-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="labs-card-foot">
                <span className="labs-status-dot">
                  {app.requiresUnlock && !currentUser?.notesUnlocked ? '🔒 ATTIVAZIONE' : `● ${t.labsStatusLive}`}
                </span>
                <span className="btn-arcade btn-sm" style={{ padding: '5px 10px', fontSize: '0.44rem' }}>
                  {app.requiresUnlock && !currentUser?.notesUnlocked ? '🔓 SBLOCCA' : `▶ ${t.labsOpenAppBtn}`}
                </span>
              </div>
            </div>
          );
        })}

        {/* Extensible Future Slot Card */}
        <div className="labs-slot-card">
          <div className="labs-slot-title">➕ {t.labsFutureTitle}</div>
          <div className="labs-slot-desc">{t.labsFutureDesc}</div>
          <div style={{ fontSize: '0.58rem', color: '#64748b', marginTop: 2 }}>
            🔗 Direct link: <code style={{ color: '#94a3b8' }}>/?lab=russian</code>
          </div>
        </div>
      </div>
    </>
  );

  if (isMobile) {
    return (
      <div className="labs-mobile-root">
        <div className="m-scroll-area labs-mobile-scroll">{hubContent}</div>
      </div>
    );
  }

  return <div className="labs-root">{hubContent}</div>;
}
