import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api.js';
import { LangToggleButton, useI18n } from './lib/i18n.jsx';
import { sfx } from './lib/sound.js';
import { triggerHaptic, useIsMobile } from './lib/useIsMobile.js';
import AuthScreen from './components/AuthScreen.jsx';
import DashboardGoals from './components/DashboardGoals.jsx';
import DojoUpgrades from './components/DojoUpgrades.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import ArenaPvP from './components/ArenaPvP.jsx';
import RulesModal from './components/RulesModal.jsx';
import FighterPreview from './game/FighterPreview.jsx';

export default function App() {
  const { t, formatDowngrade } = useI18n();
  const isMobile = useIsMobile();

  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [goals, setGoals] = useState([]);
  const [events, setEvents] = useState([]);
  const [activeTab, setActiveTab] = useState('goals'); // goals | dojo | arena | leaderboard
  const [pendingRival, setPendingRival] = useState(null);
  const [scanlines, setScanlines] = useState(true);
  const [muted, setMuted] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const [inArenaMatch, setInArenaMatch] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((payload) => {
    setToast({ id: Date.now(), ...payload });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadSessionData = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    try {
      const [meRes, goalsRes] = await Promise.all([apiRequest('/me'), apiRequest('/goals')]);
      setUser(meRes.user);
      setEvents(meRes.events || []);
      setGoals(goalsRes.goals || []);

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
    try {
      const [meRes, goalsRes] = await Promise.all([apiRequest('/me'), apiRequest('/goals')]);
      setUser(meRes.user);
      setEvents(meRes.events || []);
      setGoals(goalsRes.goals || []);
    } catch {}

    if (expiredReports.length > 0) {
      notify({
        tone: 'red',
        title: t.expiredLoginTitle,
        body: t.expiredLoginBody(expiredReports.length),
      });
    } else {
      notify({
        tone: 'gold',
        title: t.welcomeTitle(loggedUser.displayName),
        body: t.welcomeBody,
      });
    }
  };

  const handleLogout = () => {
    sfx.click();
    setShowMobileSettings(false);
    setInArenaMatch(false);
    setStoredToken(null);
    setUser(null);
    setGoals([]);
    setEvents([]);
    setActiveTab('goals');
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

  const switchTab = (tab) => {
    sfx.click();
    triggerHaptic(10);
    setActiveTab(tab);
    if (tab === 'dojo') loadSessionData();
  };

  if (booting) {
    return (
      <div
        className={scanlines ? 'crt-scanlines' : ''}
        style={{ height: isMobile ? '100dvh' : '100vh', display: 'grid', placeItems: 'center', padding: 20, textAlign: 'center' }}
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
          fontSize: isMobile ? '0.58rem' : '0.68rem',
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
      <div style={{ fontSize: isMobile ? '0.7rem' : '0.76rem', color: '#f8fafc', lineHeight: 1.38 }}>{toast.body}</div>
    </div>
  );

  // =========================================================================
  // NATIVE MOBILE ARCADE SHELL (<= 860px) — 100dvh locked, zero page scroll
  // =========================================================================
  if (isMobile) {
    return (
      <div className={scanlines ? 'crt-scanlines' : ''} style={{ height: '100dvh', overflow: 'hidden' }}>
        {toastEl}

        {!user ? (
          <AuthScreen onAuthenticated={handleAuthenticated} />
        ) : (
          <div className="m-shell">
            {/* Compact 56px Arcade Top Status Bar (hidden during live full-screen Arena battle) */}
            {!inArenaMatch && (
              <header className="m-topbar">
                <div
                  className="m-topbar-left"
                  onClick={() => {
                    sfx.click();
                    switchTab('dojo');
                  }}
                >
                  <div
                    className="m-mini-avatar"
                    style={{ borderColor: user.archetypeInfo?.primaryColor || '#ffd000' }}
                  >
                    <FighterPreview
                      archetype={user.archetype}
                      upgrades={user.upgrades}
                      stats={user.stats}
                      width={38}
                      height={38}
                      scale={0.9}
                      showPedestal={false}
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
                    🔥{user.streak}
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
            )}

            {/* Locked Viewport for Active Game Screen */}
            <main className="m-viewport">
              {activeTab === 'goals' && (
                <DashboardGoals
                  user={user}
                  goals={goals}
                  onGoalsChanged={setGoals}
                  onUserUpdated={(u) => {
                    setUser(u);
                    loadSessionData();
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === 'dojo' && (
                <DojoUpgrades
                  user={user}
                  events={events}
                  onUserUpdated={setUser}
                  onRefreshAll={loadSessionData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'arena' && (
                <ArenaPvP
                  currentUser={user}
                  initialRival={pendingRival}
                  onClearInitialRival={() => setPendingRival(null)}
                  onMatchRecorded={loadSessionData}
                  onNotify={notify}
                  onMatchActiveChange={setInArenaMatch}
                />
              )}

              {activeTab === 'leaderboard' && (
                <Leaderboard currentUser={user} onChallengeRival={handleChallengeRival} />
              )}
            </main>

            {/* Bottom Native Thumb-Zone Arcade Dock */}
            {!inArenaMatch && (
              <nav className="m-bottom-dock">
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

        {/* Mobile Quick Settings Drawer */}
        {showMobileSettings && (
          <div className="modal-backdrop" onClick={() => setShowMobileSettings(false)}>
            <div className="modal-box arcade-panel arcade-panel-pink" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.72rem' }}>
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
                  <span style={{ fontSize: '0.72rem', color: '#e2e8f0' }}>{t.mCrtLabel}</span>
                  <button type="button" className="btn-arcade btn-sm" onClick={() => setScanlines((v) => !v)}>
                    📺 {scanlines ? 'ON' : 'OFF'}
                  </button>
                </div>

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

        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </div>
    );
  }

  // =========================================================================
  // DESKTOP ARCADE SHELL (> 860px) — 100% Preserved Classic Layout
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
                  upgrades={user.upgrades}
                  stats={user.stats}
                  width={54}
                  height={54}
                  scale={1.25}
                  showPedestal={false}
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
                  🔥 STREAK {user.streak}
                </span>
              </div>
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

          <main>
            {activeTab === 'goals' && (
              <DashboardGoals
                user={user}
                goals={goals}
                onGoalsChanged={setGoals}
                onUserUpdated={(u) => {
                  setUser(u);
                  loadSessionData();
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'dojo' && (
              <DojoUpgrades
                user={user}
                events={events}
                onUserUpdated={setUser}
                onRefreshAll={loadSessionData}
                onNotify={notify}
              />
            )}

            {activeTab === 'arena' && (
              <ArenaPvP
                currentUser={user}
                initialRival={pendingRival}
                onClearInitialRival={() => setPendingRival(null)}
                onMatchRecorded={loadSessionData}
                onNotify={notify}
                onMatchActiveChange={setInArenaMatch}
              />
            )}

            {activeTab === 'leaderboard' && (
              <Leaderboard currentUser={user} onChallengeRival={handleChallengeRival} />
            )}
          </main>
        </div>
      )}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </div>
  );
}
