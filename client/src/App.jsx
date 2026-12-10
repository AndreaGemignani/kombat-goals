import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api.js';
import {
  connectLiveSocket,
  disconnectLiveSocket,
  sendLiveMessage,
  subscribeLiveMessages,
  useLiveSocket,
} from './lib/liveSocket.js';
import { LangToggleButton, useI18n } from './lib/i18n.jsx';
import {
  getCurrentPushSubscription,
  sendTestWebPush,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from './lib/pushClient.js';
import { shareStoryCard } from './lib/shareCard.js';
import { sfx } from './lib/sound.js';
import { triggerHaptic, useIsMobile, useSyncMobileViewport } from './lib/useIsMobile.js';
import AuthScreen from './components/AuthScreen.jsx';
import MobileHomeLobby from './components/MobileHomeLobby.jsx';
import DashboardGoals from './components/DashboardGoals.jsx';
import { PactInviteModal } from './components/FriendPactsPanel.jsx';
import GoalActionOverlay from './components/GoalActionOverlay.jsx';
import InstallAppBanner from './components/InstallAppBanner.jsx';
import InstallAppCoach from './components/InstallAppCoach.jsx';
import FighterPreview from './game/FighterPreview.jsx';
import { clearLocalNotesCache } from './components/notes/useNotesCloud.js';

// Lazy-loaded heavy tabs & modals so initial bundle is tiny and startup is instant!
const DojoUpgrades = lazy(() => import('./components/DojoUpgrades.jsx'));
const Leaderboard = lazy(() => import('./components/Leaderboard.jsx'));
const ArenaPvP = lazy(() => import('./components/ArenaPvP.jsx'));
const LabsHub = lazy(() => import('./components/LabsHub.jsx'));
const SharedNoteView = lazy(() => import('./components/notes/SharedNoteView.jsx'));
const FocusModeModal = lazy(() => import('./components/FocusModeModal.jsx'));
const FirstWinWizard = lazy(() => import('./components/FirstWinWizard.jsx'));
const RulesModal = lazy(() => import('./components/RulesModal.jsx'));

function readSharedNoteToken() {
  try {
    const m = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]{32,80})\/?$/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function readInitialRoomParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('room') || '').trim().toUpperCase();
    return code || null;
  } catch {
    return null;
  }
}

function readInitialPactParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = (params.get('pact') || '').trim().toUpperCase();
    return code || null;
  } catch {
    return null;
  }
}

function readInitialArenaModeParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const mode = (params.get('mode') || '').trim().toLowerCase();
    return mode === 'pvp' || mode === 'pvp_online' ? 'pvp_online' : null;
  } catch {
    return null;
  }
}

function readInitialLabParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const lab = (params.get('lab') || '').trim().toLowerCase();
    if (lab) return lab;
    if (params.get('copy')) return 'notes';
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const sharedNoteToken = readSharedNoteToken();
  if (sharedNoteToken) {
    return (
      <Suspense
        fallback={
          <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#101727', color: '#e6eefb' }}>
            Caricamento nota condivisa…
          </div>
        }
      >
        <SharedNoteView token={sharedNoteToken} />
      </Suspense>
    );
  }
  return <KombatGoalsApp />;
}

function KombatGoalsApp() {
  const { lang, t, formatDowngrade, translateError } = useI18n();
  const isMobile = useIsMobile();
  useSyncMobileViewport();

  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const updateUserPreservingPrivate = useCallback((nextUser) => {
    setUser((prev) => {
      if (!nextUser) return null;
      return {
        ...nextUser,
        notesUnlocked: nextUser.notesUnlocked !== undefined ? nextUser.notesUnlocked : Boolean(prev?.notesUnlocked),
      };
    });
  }, []);
  const [goals, setGoals] = useState([]);
  const [dailyEconomy, setDailyEconomy] = useState(null);
  const [events, setEvents] = useState([]);
  const [activeTab, setActiveTab] = useState(() => (isMobile ? 'home' : 'goals'));
  const [pendingRival, setPendingRival] = useState(null);
  const [pendingRoomCode, setPendingRoomCode] = useState(readInitialRoomParam);
  const [pendingPactCode, setPendingPactCode] = useState(readInitialPactParam);
  const [pendingClanView, setPendingClanView] = useState(null);
  const [pendingArenaMode, setPendingArenaMode] = useState(readInitialArenaModeParam);
  const [pendingLabApp, setPendingLabApp] = useState(readInitialLabParam);
  const [openCreateSignal, setOpenCreateSignal] = useState(0);
  const [busyHomeGoalId, setBusyHomeGoalId] = useState(null);
  const [focusGoal, setFocusGoal] = useState(null);
  const [firstWinDismissed, setFirstWinDismissed] = useState(false);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [claimUser, setClaimUser] = useState('');
  const [claimDisplay, setClaimDisplay] = useState('');
  const [claimPass, setClaimPass] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimErr, setClaimErr] = useState('');
  const [goalActionFx, setGoalActionFx] = useState(null);
  const [scanlines, setScanlines] = useState(true);
  const [muted, setMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(() => sfx.isMusicMuted());
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const [inArenaMatch, setInArenaMatch] = useState(false);
  const [toast, setToast] = useState(null);
  // SELECTIVE subscription: App NEVER re-renders on chat messages, presence ticks, or lobby updates!
  const openChatChallenge = useLiveSocket((s) =>
    s.activeRoom && s.activeRoom.fromChat && s.activeRoom.status === 'waiting' ? s.activeRoom : null
  );

  const notify = useCallback((payload) => {
    setToast({ id: Date.now(), ...payload });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // If user switches from mobile to desktop while on 'home', gracefully show 'goals'
  useEffect(() => {
    if (!isMobile && activeTab === 'home') {
      setActiveTab('goals');
    }
  }, [isMobile, activeTab]);

  // Deep-link ?room=MK-XXXX or ?mode=pvp or ?pact=PT-XXXX or ?lab=russian
  useEffect(() => {
    if (user && (pendingRoomCode || pendingArenaMode === 'pvp_online')) {
      setActiveTab('arena');
      if (pendingRoomCode) {
        notify({ tone: 'cyan', title: '🌐 PVP LIVE', body: t.mAutoJoinRoomToast(pendingRoomCode) });
      }
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {}
    } else if (user && pendingPactCode) {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {}
    } else if (user && pendingLabApp) {
      setActiveTab('labs');
      try {
        const u = new URL(window.location.href);
        u.searchParams.delete('lab');
        window.history.replaceState({}, '', u.pathname + u.search);
      } catch {}
    }
  }, [user, pendingRoomCode, pendingArenaMode, pendingPactCode, pendingLabApp, notify, t]);

  // Check current browser Web Push subscription status once authenticated
  useEffect(() => {
    if (!user) {
      setPushSubscribed(false);
      return;
    }
    getCurrentPushSubscription()
      .then((sub) => setPushSubscribed(Boolean(sub)))
      .catch(() => setPushSubscribed(false));
  }, [user]);

  const loadSessionData = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    try {
      const tz = new Date().getTimezoneOffset();
      const [meRes, goalsRes] = await Promise.all([
        apiRequest('/me'),
        apiRequest(`/goals?tzOffsetMin=${encodeURIComponent(tz)}`),
      ]);
      setUser(meRes.user);
      setEvents(meRes.events || []);
      setGoals(goalsRes.goals || []);
      if (goalsRes.dailyEconomy) setDailyEconomy(goalsRes.dailyEconomy);

      const expired = [...(meRes.expiredReports || []), ...(goalsRes.expiredReports || [])];
      if (expired.length > 0) {
        sfx.downgrade();
        const downgrades = expired.flatMap((r) => r.downgrades || []);
        notify({
          tone: 'red',
          title: t.expiredAwayTitle(expired.length),
          body:
            downgrades.length > 0
              ? t.expiredAwayDowngrade(downgrades.map((d) => formatDowngrade(d)).join(', '))
              : t.expiredAwayNoDowngrade,
        });
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, [notify, t, formatDowngrade]);

  useEffect(() => {
    loadSessionData();
  }, [loadSessionData]);

  const handleAuthenticated = async (loggedUser, expiredReports = []) => {
    setUser(loggedUser);
    if (isMobile && !pendingRoomCode && !pendingLabApp) {
      setActiveTab('home');
    }
    try {
      const tz = new Date().getTimezoneOffset();
      const [meRes, goalsRes] = await Promise.all([
        apiRequest('/me'),
        apiRequest(`/goals?tzOffsetMin=${encodeURIComponent(tz)}`),
      ]);
      setUser(meRes.user);
      setEvents(meRes.events || []);
      setGoals(goalsRes.goals || []);
      if (goalsRes.dailyEconomy) setDailyEconomy(goalsRes.dailyEconomy);
    } catch {}

    if (expiredReports.length > 0) {
      notify({
        tone: 'red',
        title: t.expiredLoginTitle,
        body: t.expiredLoginBody(expiredReports.length),
      });
    } else if (!pendingRoomCode) {
      notify({
        tone: 'gold',
        title: t.welcomeTitle(loggedUser.displayName),
        body: t.welcomeBody,
      });
    }
  };

  const handleCompleteFromHome = async (goal, extraBody = {}) => {
    setBusyHomeGoalId(goal.id);
    try {
      const res = await apiRequest(`/goals/${goal.id}/complete`, {
        method: 'POST',
        body: { ...extraBody, tzOffsetMin: new Date().getTimezoneOffset() },
      });
      sfx.goalComplete();
      triggerHaptic(28);
      setUser((prev) => ({
        ...res.user,
        notesUnlocked: res.user.notesUnlocked !== undefined ? res.user.notesUnlocked : Boolean(prev?.notesUnlocked),
      }));
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.goal : g)));
      if (res.dailyEconomy) setDailyEconomy(res.dailyEconomy);
      const focusTag = res.focusBonus > 0 ? ` • 📖 +${res.focusBonus} FOCUS!` : '';
      const shieldTag = res.shieldEarned ? ` • ${t.mShieldEarnedNote}` : '';
      setGoalActionFx({
        kind: 'complete',
        banner: t.goalCompletedTitle,
        deltaText: `+${res.earnedPoints} KP${focusTag}${shieldTag} • 🔥 STREAK ${res.user.streak}`,
        subText: goal.title,
      });
    } catch (err) {
      notify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyHomeGoalId(null);
    }
  };

  const handleClaimGuest = async (e) => {
    e.preventDefault();
    setClaimErr('');
    setClaimBusy(true);
    try {
      const res = await apiRequest('/auth/claim', {
        method: 'POST',
        body: { username: claimUser, displayName: claimDisplay || user?.displayName, password: claimPass },
      });
      sfx.goalComplete();
      setStoredToken(res.token);
      setUser((prev) => ({
        ...res.user,
        notesUnlocked: res.user.notesUnlocked !== undefined ? res.user.notesUnlocked : Boolean(prev?.notesUnlocked),
      }));
      setShowClaimModal(false);
      setClaimUser('');
      setClaimPass('');
      notify({ tone: 'green', title: t.mGuestClaimDoneTitle, body: t.mGuestClaimDoneBody });
    } catch (err) {
      sfx.downgrade();
      setClaimErr(translateError(err.message));
    } finally {
      setClaimBusy(false);
    }
  };

  const toggleMusicMute = () => {
    const next = !musicMuted;
    setMusicMuted(next);
    sfx.setMusicMuted(next);
    sfx.click();
  };

  const handleTogglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        await unsubscribeFromWebPush();
        setPushSubscribed(false);
        sfx.click();
        notify({ tone: 'cyan', title: t.mPushDisabledTitle, body: t.mPushDisabledBody });
      } else {
        await subscribeToWebPush();
        setPushSubscribed(true);
        sfx.coin();
        triggerHaptic(18);
        notify({ tone: 'green', title: t.mPushEnabledTitle, body: t.mPushEnabledBody });
      }
    } catch (err) {
      sfx.downgrade();
      notify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    try {
      await sendTestWebPush();
      sfx.coin();
      notify({ tone: 'cyan', title: t.mPushTestSentTitle, body: t.mPushTestSentBody });
    } catch (err) {
      notify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    }
  };

  const handleShareProfileCard = async () => {
    if (!user) return;
    sfx.click();
    triggerHaptic(14);
    try {
      const res = await shareStoryCard({
        kind: 'profile',
        user,
        subheadline: `${user.pvpWins}W-${user.pvpLosses}L PvP • ${user.goalsCompleted} Goals`,
        lang,
      });
      if (res.method === 'download') {
        notify({ tone: 'cyan', title: t.mStorySavedTitle, body: t.mStorySavedBody });
      }
    } catch (err) {
      notify({ tone: 'red', title: t.errorTitle, body: err.message });
    }
  };

  // Maintain one persistent authenticated WebSocket for Global Chat + Instant Challenges + Live PvP
  useEffect(() => {
    if (user) {
      connectLiveSocket(getStoredToken());
    } else {
      disconnectLiveSocket();
    }
  }, [user]);

  // If ANY live PvP match starts (e.g. someone accepted our Clash-of-Clans challenge in Global Chat!),
  // immediately switch to Arena so BOTH fighters jump straight into 60fps combat!
  useEffect(() => {
    if (!user) return undefined;
    return subscribeLiveMessages((msg) => {
      if (msg.type === 'match_start') {
        setActiveTab('arena');
      } else if (msg.type === 'error' && activeTab !== 'arena') {
        sfx.downgrade();
        notify({ tone: 'red', title: t.errorTitle, body: translateError(msg.message) });
      }
    });
  }, [user, activeTab, notify, t, translateError]);

  const handleLogout = () => {
    sfx.click();
    disconnectLiveSocket();
    clearLocalNotesCache(user?.id);
    setShowMobileSettings(false);
    setInArenaMatch(false);
    setStoredToken(null);
    setUser(null);
    setGoals([]);
    setEvents([]);
    setActiveTab(isMobile ? 'home' : 'goals');
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sfx.setMuted(next);
    if (!next) sfx.click();
  };

  const handleChallengeRival = (rival) => {
    setPendingRival(rival);
    setActiveTab('arena');
  };

  const activeGoalCount = goals.filter((g) => g.status === 'active').length;

  const tabFallback = (
    <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 38, fontSize: '0.62rem' }}>
      {t.loadingText}
    </div>
  );

  const openChallengeBar = openChatChallenge && activeTab !== 'leaderboard' && !inArenaMatch && (
    <div className="m-challenge-wait-bar">
      <span className="font-arcade glow-gold" style={{ fontSize: '0.48rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        ⏳ {t.mChatWaitingBanner(openChatChallenge.code)}
      </span>
      <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
        <button
          type="button"
          className="btn-arcade btn-sm"
          style={{ padding: '4px 7px', fontSize: '0.44rem' }}
          onClick={() => switchTab('leaderboard')}
        >
          💬 CHAT
        </button>
        <button
          type="button"
          className="btn-arcade btn-red btn-sm"
          style={{ padding: '4px 7px', fontSize: '0.44rem' }}
          onClick={() => {
            sfx.click();
            sendLiveMessage({ type: 'chat_challenge_cancel' });
          }}
        >
          ✕
        </button>
      </div>
    </div>
  );

  const switchTab = (tab) => {
    sfx.click();
    triggerHaptic(10);
    setActiveTab(tab);
    if (tab === 'dojo' || tab === 'goals' || tab === 'home') loadSessionData();
  };

  const openLabApp = (appId = null) => {
    sfx.click();
    triggerHaptic(12);
    setPendingLabApp(appId || null);
    setActiveTab('labs');
  };

  if (booting) {
    return (
      <div
        className={scanlines ? 'crt-scanlines' : ''}
        style={{ height: isMobile ? 'var(--app-height, 100dvh)' : '100vh', display: 'grid', placeItems: 'center', padding: 20, textAlign: 'center' }}
      >
        <div className="font-arcade glow-cyan blink" style={{ fontSize: isMobile ? '0.72rem' : '0.9rem' }}>
          {t.booting}
        </div>
      </div>
    );
  }

  const toastEl = toast && (
    <div
      className={`arcade-toast arcade-panel ${
        toast.tone === 'red'
          ? 'arcade-panel-red shake-alert'
          : toast.tone === 'gold'
            ? 'arcade-panel-gold'
            : toast.tone === 'green'
              ? 'arcade-panel-cyan'
              : 'arcade-panel-pink'
      }`}
      onClick={() => setToast(null)}
    >
      <div
        className="font-arcade"
        style={{
          fontSize: isMobile ? '0.56rem' : '0.68rem',
          marginBottom: 4,
          color:
            toast.tone === 'red'
              ? '#ff1e3c'
              : toast.tone === 'green'
                ? '#39ff14'
                : toast.tone === 'gold'
                  ? '#ffd000'
                  : '#00f0ff',
        }}
      >
        {toast.title}
      </div>
      <div style={{ fontSize: isMobile ? '0.68rem' : '0.76rem', color: '#f8fafc', lineHeight: 1.38 }}>{toast.body}</div>
    </div>
  );

  const firstWinEl =
    !firstWinDismissed &&
    user &&
    !booting &&
    goals.length === 0 &&
    user.goalsCompleted === 0 &&
    !pendingRoomCode &&
    !pendingPactCode &&
    !pendingLabApp &&
    activeTab !== 'labs' ? (
      <FirstWinWizard
        user={user}
        onGoalCreated={(g) => {
          setGoals([g]);
          setFirstWinDismissed(true);
          notify({ tone: 'cyan', title: t.goalAcceptedTitle, body: t.goalAcceptedBody(g.title, g.reward_points) });
        }}
        onDismiss={() => setFirstWinDismissed(true)}
      />
    ) : null;

  const claimModalEl = showClaimModal ? (
    <div className="modal-backdrop" style={{ zIndex: 3350 }} onClick={() => setShowClaimModal(false)}>
      <form
        onSubmit={handleClaimGuest}
        className="modal-box arcade-panel arcade-panel-gold"
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.68rem' }}>
            {t.mGuestClaimTitle}
          </div>
          <button type="button" className="btn-arcade btn-red btn-sm" onClick={() => setShowClaimModal(false)}>
            {t.close}
          </button>
        </div>
        <div style={{ fontSize: '0.7rem', color: '#cbd5e1', marginBottom: 10 }}>{t.mGuestClaimSub}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            className="arcade-input"
            value={claimUser}
            onChange={(e) => setClaimUser(e.target.value)}
            placeholder={t.usernamePlaceholder}
            required
            minLength={3}
            maxLength={20}
          />
          <input
            className="arcade-input"
            value={claimDisplay}
            onChange={(e) => setClaimDisplay(e.target.value)}
            placeholder={t.fighterNamePlaceholder}
            maxLength={24}
          />
          <input
            type="password"
            className="arcade-input"
            value={claimPass}
            onChange={(e) => setClaimPass(e.target.value)}
            placeholder={t.passwordMinPlaceholder}
            required
            minLength={4}
          />
          {claimErr && (
            <div className="arcade-panel-red" style={{ padding: 7, fontSize: '0.66rem', color: '#fecdd3' }}>
              ⚠ {claimErr}
            </div>
          )}
          <button type="submit" className="btn-arcade btn-green" disabled={claimBusy}>
            {claimBusy ? t.savingBtn : t.mGuestSaveBtn}
          </button>
        </div>
      </form>
    </div>
  ) : null;

  // =========================================================================
  // NATIVE MOBILE GAME SHELL (<= 860px) — 100dvh locked, 5-tab Hero Dock
  // =========================================================================
  if (isMobile) {
    return (
      <div className={scanlines ? 'crt-scanlines' : ''} style={{ height: 'var(--app-height, 100dvh)', width: '100%', overflow: 'hidden' }}>
        {toastEl}
        <GoalActionOverlay fx={goalActionFx} user={user} onDone={() => setGoalActionFx(null)} />

        {!user ? (
          <AuthScreen onAuthenticated={handleAuthenticated} />
        ) : (
          <div className="m-shell">
            {!inArenaMatch && (
              <>
                <header className="m-topbar">
                <div className="m-topbar-left" onClick={() => switchTab('home')}>
                  <div
                    className="m-mini-avatar"
                    style={{ borderColor: user.archetypeInfo?.primaryColor || '#ffd000' }}
                  >
                    <FighterPreview
                      archetype={user.archetype}
                      skin={user.activeSkin || 'default'}
                      upgrades={user.upgrades}
                      stats={user.stats}
                      width={36}
                      height={36}
                      scale={0.85}
                      showPedestal={false}
                      minimalAura
                    />
                  </div>
                  <div className="m-topbar-identity">
                    <div className="m-topbar-name">{user.displayName}</div>
                    <div className="m-topbar-rank" style={{ color: user.stats.rank.color }}>
                      {user.stats.rank.badge} {user.stats.rank.name}
                    </div>
                  </div>
                </div>

                <div className="m-topbar-right">
                  <div className="m-hud-chip glow-gold" style={{ borderColor: 'var(--neon-gold)' }}>
                    💰{user.points}
                  </div>
                  <div className="m-hud-chip glow-cyan" style={{ borderColor: 'var(--neon-cyan)' }}>
                    ⚡{user.stats.powerLevel}
                  </div>
                  <div className="m-hud-chip glow-green" style={{ borderColor: 'var(--neon-green)' }}>
                    🔥{user.streak}{user.streakShields > 0 ? ` 🛡${user.streakShields}` : ''}
                  </div>
                  <button
                    type="button"
                    className="m-icon-btn"
                    onClick={() => {
                      sfx.click();
                      setShowRules(true);
                    }}
                    aria-label="Rules"
                    title={t.rulesBtnTitle}
                  >
                    📖
                  </button>
                  <button
                    type="button"
                    className="m-icon-btn"
                    style={{ borderColor: 'var(--neon-pink)', color: '#fff' }}
                    onClick={() => {
                      sfx.click();
                      setShowMobileSettings(true);
                    }}
                    aria-label="Settings"
                  >
                    ⚙
                  </button>
                </div>
              </header>
              <InstallAppBanner variant="bar" />
              {user.isGuest && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 10px',
                    background: 'rgba(255, 208, 0, 0.12)',
                    borderBottom: '1px solid rgba(255, 208, 0, 0.4)',
                  }}
                >
                  <span className="font-arcade glow-gold" style={{ fontSize: '0.42rem' }}>
                    {t.mGuestBannerTitle}
                  </span>
                  <button
                    type="button"
                    className="btn-arcade btn-gold btn-sm"
                    style={{ padding: '3px 7px', fontSize: '0.42rem' }}
                    onClick={() => {
                      sfx.click();
                      setClaimDisplay(user.displayName || '');
                      setShowClaimModal(true);
                    }}
                  >
                    {t.mGuestSaveBtn}
                  </button>
                </div>
              )}
              {openChallengeBar}
              </>
            )}

            <main className="m-viewport">
              {activeTab === 'home' && (
                <MobileHomeLobby
                  user={user}
                  goals={goals}
                  busyGoalId={busyHomeGoalId}
                  onCompleteGoal={handleCompleteFromHome}
                  onStartFocus={(g) => setFocusGoal(g)}
                  onOpenNewGoal={() => {
                    setActiveTab('goals');
                    setOpenCreateSignal((n) => n + 1);
                  }}
                  onOpenAllGoals={() => switchTab('goals')}
                  onOpenDojo={() => switchTab('dojo')}
                  onOpenLabApp={openLabApp}
                  onChallengeFriend={() => {
                    setPendingArenaMode('pvp_online');
                    setActiveTab('arena');
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'goals' && (
                <DashboardGoals
                  user={user}
                  goals={goals}
                  dailyEconomy={dailyEconomy}
                  onDailyEconomyUpdated={setDailyEconomy}
                  openCreateSignal={openCreateSignal}
                  onGoalsChanged={setGoals}
                  onUserUpdated={updateUserPreservingPrivate}
                  onNotify={notify}
                  onGoalActionFx={setGoalActionFx}
                  onStartFocus={(g) => setFocusGoal(g)}
                />
              )}

              <Suspense fallback={tabFallback}>
                {activeTab === 'dojo' && (
                  <DojoUpgrades
                    user={user}
                    events={events}
                    onUserUpdated={updateUserPreservingPrivate}
                    onRefreshAll={loadSessionData}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'arena' && (
                  <ArenaPvP
                    currentUser={user}
                    initialRival={pendingRival}
                    initialRoomCode={pendingRoomCode}
                    initialMode={pendingArenaMode}
                    onClearInitialRival={() => setPendingRival(null)}
                    onClearInitialRoom={() => {
                      setPendingRoomCode(null);
                      setPendingArenaMode(null);
                    }}
                    onMatchRecorded={loadSessionData}
                    onNotify={notify}
                    onMatchActiveChange={setInArenaMatch}
                  />
                )}

                {activeTab === 'labs' && (
                  <LabsHub
                    currentUser={user}
                    goals={goals}
                    initialAppId={pendingLabApp && pendingLabApp !== '1' && pendingLabApp !== 'true' ? pendingLabApp : null}
                    onClearInitialApp={() => setPendingLabApp(null)}
                    onGoalCreated={(g) => setGoals((prev) => [g, ...prev])}
                    onNotesUnlocked={() => setUser((prev) => (prev ? { ...prev, notesUnlocked: true } : prev))}
                    onNotify={notify}
                    onExitLabs={() => switchTab('home')}
                  />
                )}

                {activeTab === 'leaderboard' && (
                  <Leaderboard
                    currentUser={user}
                    initialViewMode={pendingClanView}
                    onClearInitialViewMode={() => setPendingClanView(null)}
                    onChallengeRival={handleChallengeRival}
                    onNotify={notify}
                    onRefreshUser={loadSessionData}
                  />
                )}
              </Suspense>
            </main>

            {/* 5-Tab Native Game Bottom Dock (100% Core Kombat Goals!) */}
            {!inArenaMatch && (
              <nav className="m-bottom-dock m-dock-5">
                <button
                  type="button"
                  className={`m-dock-btn ${activeTab === 'home' ? 'active' : ''}`}
                  onClick={() => switchTab('home')}
                >
                  <span className="m-dock-icon">🏠</span>
                  <span className="m-dock-label">{t.mDockHome}</span>
                </button>
                <button
                  type="button"
                  className={`m-dock-btn ${activeTab === 'goals' ? 'active' : ''}`}
                  onClick={() => switchTab('goals')}
                >
                  {activeGoalCount > 0 && <span className="m-dock-badge">{activeGoalCount}</span>}
                  <span className="m-dock-icon">🎯</span>
                  <span className="m-dock-label">{t.mDockGoals}</span>
                </button>
                <button
                  type="button"
                  className={`m-dock-btn ${activeTab === 'dojo' ? 'active' : ''}`}
                  onClick={() => switchTab('dojo')}
                >
                  <span className="m-dock-icon">⚡</span>
                  <span className="m-dock-label">{t.mDockDojo}</span>
                </button>
                <button
                  type="button"
                  className={`m-dock-btn arena-accent ${activeTab === 'arena' ? 'active' : ''}`}
                  onClick={() => switchTab('arena')}
                >
                  <span className="m-dock-icon">⚔</span>
                  <span className="m-dock-label">{t.mDockArena}</span>
                </button>
                <button
                  type="button"
                  className={`m-dock-btn ${activeTab === 'leaderboard' ? 'active' : ''}`}
                  onClick={() => switchTab('leaderboard')}
                >
                  <span className="m-dock-icon">🏆</span>
                  <span className="m-dock-label">{t.mDockRank}</span>
                </button>
              </nav>
            )}
          </div>
        )}

        {showMobileSettings && (
          <div className="modal-backdrop" onClick={() => setShowMobileSettings(false)}>
            <div className="modal-box arcade-panel arcade-panel-pink" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.7rem' }}>
                  {t.mSettingsTitle}
                </div>
                <button
                  type="button"
                  className="btn-arcade btn-red btn-sm"
                  onClick={() => setShowMobileSettings(false)}
                >
                  {t.close}
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    background: '#080412',
                    border: '1.5px solid var(--neon-cyan)',
                    padding: '9px 11px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="font-arcade" style={{ fontSize: '0.56rem', color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {user.displayName}
                    </div>
                    <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginTop: 2 }}>@{user.username}</div>
                  </div>
                  <button
                    type="button"
                    className="m-player-tag-pill"
                    onClick={async () => {
                      sfx.click();
                      triggerHaptic(12);
                      try {
                        await navigator.clipboard.writeText(user.playerTag || '');
                        notify({ tone: 'cyan', title: t.mProfileTagCopied, body: `${user.displayName} (${user.playerTag})` });
                      } catch {}
                    }}
                  >
                    <span>{user.playerTag}</span>
                    <span>📋</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="btn-arcade btn-sm"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    padding: '10px 12px',
                  }}
                  onClick={() => {
                    sfx.click();
                    triggerHaptic(12);
                    setShowMobileSettings(false);
                    setActiveTab('labs');
                  }}
                >
                  <span>🧪 {t.labsMenuBtn}</span>
                  <span style={{ fontSize: '0.46rem', opacity: 0.92 }}>EXTRA →</span>
                </button>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#080412',
                    border: '1px solid #36235e',
                    padding: '10px 12px',
                  }}
                >
                  <span style={{ fontSize: '0.72rem', color: '#e2e8f0' }}>{t.mLanguageLabel}</span>
                  <LangToggleButton onSwitch={() => sfx.click()} />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#080412',
                    border: '1px solid #36235e',
                    padding: '10px 12px',
                  }}
                >
                  <span style={{ fontSize: '0.72rem', color: '#e2e8f0' }}>{t.mAudioLabel}</span>
                  <button type="button" className="btn-arcade btn-sm" onClick={toggleMute}>
                    {muted ? t.muteLabel : t.sfxLabel}
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#080412',
                    border: '1px solid #36235e',
                    padding: '10px 12px',
                  }}
                >
                  <span style={{ fontSize: '0.72rem', color: '#e2e8f0' }}>{t.mMusicLabel}</span>
                  <button type="button" className="btn-arcade btn-sm" onClick={toggleMusicMute}>
                    {musicMuted ? t.mMusicOff : t.mMusicOn}
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                    background: '#080412',
                    border: '1px solid #36235e',
                    padding: '10px 12px',
                  }}
                >
                  <span style={{ fontSize: '0.72rem', color: '#e2e8f0' }}>{t.mPushLabel}</span>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button
                      type="button"
                      className={`btn-arcade btn-sm ${pushSubscribed ? 'btn-green' : 'btn-gold'}`}
                      disabled={pushBusy}
                      onClick={handleTogglePush}
                    >
                      {pushSubscribed ? t.mPushOnBtn : t.mPushOffBtn}
                    </button>
                    {pushSubscribed && (
                      <button type="button" className="btn-arcade btn-sm" onClick={handleTestPush}>
                        {t.mPushTestBtn}
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-arcade btn-pink btn-sm"
                  onClick={handleShareProfileCard}
                >
                  {t.mStoryCardSettingsBtn}
                </button>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#080412',
                    border: '1px solid #36235e',
                    padding: '10px 12px',
                  }}
                >
                  <span style={{ fontSize: '0.72rem', color: '#e2e8f0' }}>{t.mCrtLabel}</span>
                  <button type="button" className="btn-arcade btn-sm" onClick={() => setScanlines((v) => !v)}>
                    📺 {scanlines ? 'ON' : 'OFF'}
                  </button>
                </div>

                <InstallAppBanner variant="button" onAfterAction={() => setShowMobileSettings(false)} />

                <button
                  type="button"
                  className="btn-arcade btn-sm"
                  onClick={() => {
                    sfx.click();
                    setShowMobileSettings(false);
                    setShowRules(true);
                  }}
                >
                  {t.rulesBtn}
                </button>

                <button type="button" className="btn-arcade btn-red" onClick={handleLogout} style={{ marginTop: 4 }}>
                  {t.logout}
                </button>
              </div>
            </div>
          </div>
        )}

        <Suspense fallback={null}>
          {firstWinEl}
          {claimModalEl}
          {focusGoal && user && (
            <FocusModeModal
              user={user}
              goal={focusGoal}
              onCompleteGoal={handleCompleteFromHome}
              onClose={() => setFocusGoal(null)}
            />
          )}
          {pendingPactCode && user && (
            <PactInviteModal
              code={pendingPactCode}
              currentUser={user}
              onAccepted={() => {
                setPendingClanView('pacts');
                setActiveTab('leaderboard');
                loadSessionData();
              }}
              onClose={() => setPendingPactCode(null)}
              onNotify={notify}
            />
          )}
          {showRules && <RulesModal onClose={() => setShowRules(false)} />}
        </Suspense>
        <InstallAppCoach hidden={inArenaMatch || showRules || showMobileSettings || Boolean(focusGoal) || Boolean(firstWinEl)} />
      </div>
    );
  }

  // =========================================================================
  // DESKTOP ARCADE SHELL (> 860px) — 100% Preserved
  // =========================================================================
  return (
    <div className={scanlines ? 'crt-scanlines' : ''} style={{ minHeight: '100vh' }}>
      {toastEl}

      {!user ? (
        <AuthScreen onAuthenticated={handleAuthenticated} />
      ) : (
        <div className="app-container">
          <header className="arcade-header arcade-panel arcade-panel-pink">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  background: '#080412',
                  border: `2px solid ${user.archetypeInfo?.primaryColor || '#ff2a85'}`,
                  padding: 3,
                  width: 58,
                  height: 58,
                  overflow: 'hidden',
                }}
              >
                <FighterPreview
                  archetype={user.archetype}
                  skin={user.activeSkin || 'default'}
                  upgrades={user.upgrades}
                  stats={user.stats}
                  width={54}
                  height={54}
                  scale={1.25}
                  showPedestal={false}
                  minimalAura
                />
              </div>
              <div>
                <div className="neon-title" style={{ fontSize: '1.15rem', marginBottom: 4 }}>
                  KOMBAT GOALS
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: '0.72rem' }}>
                  <strong style={{ color: '#fff' }}>{user.displayName}</strong>
                  <span className="pixel-badge" style={{ color: user.stats.rank.color }}>
                    {user.stats.rank.badge} {user.stats.rank.name}
                  </span>
                </div>
              </div>
            </div>

            <div className="hud-pills">
              <div className="hud-pill" style={{ borderColor: 'var(--neon-gold)' }}>
                <span className="font-arcade glow-gold" style={{ fontSize: '0.72rem' }}>
                  💰 {user.points} KP
                </span>
              </div>
              <div className="hud-pill" style={{ borderColor: 'var(--neon-cyan)' }}>
                <span className="font-arcade glow-cyan" style={{ fontSize: '0.7rem' }}>
                  ⚡ PWR {user.stats.powerLevel}
                </span>
              </div>
              <div className="hud-pill" style={{ borderColor: 'var(--neon-green)' }}>
                <span className="glow-green" style={{ fontSize: '0.74rem' }}>
                  🔥 STREAK {user.streak}{user.streakShields > 0 ? ` • 🛡×${user.streakShields}` : ''}
                </span>
              </div>
              {user.isGuest && (
                <button
                  type="button"
                  className="btn-arcade btn-gold btn-sm"
                  onClick={() => {
                    sfx.click();
                    setClaimDisplay(user.displayName || '');
                    setShowClaimModal(true);
                  }}
                >
                  {t.mGuestSaveBtn}
                </button>
              )}
              <LangToggleButton onSwitch={() => sfx.click()} />
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={() => {
                  sfx.click();
                  setShowRules(true);
                }}
                title={t.rulesBtnTitle}
              >
                {t.rulesBtn}
              </button>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={toggleMute}
                title={t.sfxTitle}
              >
                {muted ? t.muteLabel : t.sfxLabel}
              </button>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={toggleMusicMute}
                title={t.mMusicLabel}
              >
                {musicMuted ? t.mMusicOff : t.mMusicOn}
              </button>
              <button
                type="button"
                className={`btn-arcade btn-sm ${pushSubscribed ? 'btn-green' : ''}`}
                disabled={pushBusy}
                onClick={handleTogglePush}
                title={t.mPushLabel}
              >
                {pushSubscribed ? t.mPushOnBtn : t.mPushOffBtn}
              </button>
              <button
                type="button"
                className="btn-arcade btn-pink btn-sm"
                onClick={handleShareProfileCard}
                title={t.mStoryCardSettingsBtn}
              >
                📤 {t.mStoryBtnShort}
              </button>
              <button
                type="button"
                className={`btn-arcade btn-sm ${activeTab === 'labs' ? 'btn-gold' : ''}`}
                onClick={() => switchTab('labs')}
                title={t.labsSubtitle}
              >
                🧪 LAB
              </button>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={() => setScanlines((v) => !v)}
                title={t.crtTitle}
              >
                📺 {scanlines ? 'CRT ON' : 'CRT OFF'}
              </button>
              <button type="button" className="btn-arcade btn-red btn-sm" onClick={handleLogout}>
                {t.logout}
              </button>
            </div>
          </header>

          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'goals' ? 'active' : ''}`}
              onClick={() => switchTab('goals')}
            >
              {t.tabGoals(activeGoalCount)}
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'dojo' ? 'active' : ''}`}
              onClick={() => switchTab('dojo')}
            >
              {t.tabDojo}
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'arena' ? 'active' : ''}`}
              onClick={() => switchTab('arena')}
            >
              {t.tabArena}
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'leaderboard' ? 'active' : ''}`}
              onClick={() => switchTab('leaderboard')}
            >
              {t.tabLeaderboard}
            </button>
          </nav>

          {openChallengeBar && <div style={{ marginBottom: 12 }}>{openChallengeBar}</div>}

          {activeTab === 'goals' && (
            <div className="desktop-lab-bar" role="navigation" aria-label="Lab">
              <button
                type="button"
                className="desktop-lab-label"
                onClick={() => openLabApp(null)}
                title={t.labsSubtitle}
              >
                🧪 LAB
              </button>
              <div className="desktop-lab-pills">
                <button
                  type="button"
                  className="desktop-lab-pill accent-cyan"
                  onClick={() => openLabApp('russian')}
                >
                  🎧 {lang === 'en' ? 'Oral Russian 14D' : 'Russo Orale 14G'}
                </button>
                <button
                  type="button"
                  className="desktop-lab-pill accent-gold"
                  onClick={() => openLabApp('notes')}
                >
                  {user?.notesUnlocked ? '📓' : '🔒'} OnlineNote + Kompai
                </button>
                <button
                  type="button"
                  className="desktop-lab-pill accent-green"
                  onClick={() => openLabApp('bitchat')}
                >
                  📡 BitChat E2EE
                </button>
              </div>
              <button
                type="button"
                className="desktop-lab-all"
                onClick={() => openLabApp(null)}
              >
                {lang === 'en' ? 'All Labs →' : 'Tutti i Lab →'}
              </button>
            </div>
          )}

          <main>
            {activeTab === 'goals' && (
              <DashboardGoals
                user={user}
                goals={goals}
                dailyEconomy={dailyEconomy}
                onDailyEconomyUpdated={setDailyEconomy}
                onGoalsChanged={setGoals}
                onUserUpdated={updateUserPreservingPrivate}
                onNotify={notify}
                onStartFocus={(g) => setFocusGoal(g)}
              />
            )}

            <Suspense fallback={tabFallback}>
              {activeTab === 'dojo' && (
                <DojoUpgrades
                  user={user}
                  events={events}
                  onUserUpdated={updateUserPreservingPrivate}
                  onRefreshAll={loadSessionData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'arena' && (
                <ArenaPvP
                  currentUser={user}
                  initialRival={pendingRival}
                  initialRoomCode={pendingRoomCode}
                  initialMode={pendingArenaMode}
                  onClearInitialRival={() => setPendingRival(null)}
                  onClearInitialRoom={() => {
                    setPendingRoomCode(null);
                    setPendingArenaMode(null);
                  }}
                  onMatchRecorded={loadSessionData}
                  onNotify={notify}
                  onMatchActiveChange={setInArenaMatch}
                />
              )}

              {activeTab === 'labs' && (
                <LabsHub
                  currentUser={user}
                  goals={goals}
                  initialAppId={pendingLabApp && pendingLabApp !== '1' && pendingLabApp !== 'true' ? pendingLabApp : null}
                  onClearInitialApp={() => setPendingLabApp(null)}
                  onGoalCreated={(g) => setGoals((prev) => [g, ...prev])}
                  onNotesUnlocked={() => setUser((prev) => (prev ? { ...prev, notesUnlocked: true } : prev))}
                  onNotify={notify}
                  onExitLabs={() => switchTab('goals')}
                />
              )}

              {activeTab === 'leaderboard' && (
                <Leaderboard
                  currentUser={user}
                  initialViewMode={pendingClanView}
                  onClearInitialViewMode={() => setPendingClanView(null)}
                  onChallengeRival={handleChallengeRival}
                  onNotify={notify}
                  onRefreshUser={loadSessionData}
                />
              )}
            </Suspense>
          </main>
        </div>
      )}
      <Suspense fallback={null}>
        {firstWinEl}
        {claimModalEl}
        {focusGoal && user && (
          <FocusModeModal
            user={user}
            goal={focusGoal}
            onCompleteGoal={handleCompleteFromHome}
            onClose={() => setFocusGoal(null)}
          />
        )}
        {pendingPactCode && user && (
          <PactInviteModal
            code={pendingPactCode}
            currentUser={user}
            onAccepted={() => {
              setPendingClanView('pacts');
              setActiveTab('leaderboard');
              loadSessionData();
            }}
            onClose={() => setPendingPactCode(null)}
            onNotify={notify}
          />
        )}
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </Suspense>
    </div>
  );
}
