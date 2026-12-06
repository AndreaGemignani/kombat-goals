import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api.js';
import { sfx } from './lib/sound.js';
import AuthScreen from './components/AuthScreen.jsx';
import DashboardGoals from './components/DashboardGoals.jsx';
import DojoUpgrades from './components/DojoUpgrades.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import ArenaPvP from './components/ArenaPvP.jsx';
import RulesModal from './components/RulesModal.jsx';
import FighterPreview from './game/FighterPreview.jsx';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [goals, setGoals] = useState([]);
  const [events, setEvents] = useState([]);
  const [activeTab, setActiveTab] = useState('goals'); // goals | dojo | arena | leaderboard
  const [pendingRival, setPendingRival] = useState(null);
  const [scanlines, setScanlines] = useState(true);
  const [muted, setMuted] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((payload) => {
    setToast({ id: Date.now(), ...payload });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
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
          title: `⚠ ${expired.length} OBIETTIVI SCADUTI MENTRE ERI VIA!`,
          body:
            downgrades.length > 0
              ? `DOWNGRADE APPLICATO: ${downgrades.map((d) => d.label).join(', ')}`
              : 'Penalità KP applicata per obiettivi non completati in tempo.',
        });
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, [notify]);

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
        title: 'OBIETTIVI SCADUTI!',
        body: `${expiredReports.length} obiettivi sono scaduti e hanno comportato penalità.`,
      });
    } else {
      notify({
        tone: 'gold',
        title: `BENVENUTO, ${loggedUser.displayName}!`,
        body: 'Crea i tuoi obiettivi, guadagna KP e domina l\'Arena!',
      });
    }
  };

  const handleLogout = () => {
    sfx.click();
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

  if (booting) {
    return (
      <div className={scanlines ? 'crt-scanlines' : ''} style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div className="font-arcade glow-cyan blink" style={{ fontSize: '0.9rem' }}>
          BOOTING KOMBAT GOALS ARCADE ROM...
        </div>
      </div>
    );
  }

  return (
    <div className={scanlines ? 'crt-scanlines' : ''} style={{ minHeight: '100vh' }}>
      {/* Toast Notification */}
      {toast && (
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
        >
          <div
            className="font-arcade"
            style={{
              fontSize: '0.68rem',
              marginBottom: 6,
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
          <div style={{ fontSize: '0.76rem', color: '#f8fafc', lineHeight: 1.4 }}>{toast.body}</div>
        </div>
      )}

      {!user ? (
        <AuthScreen onAuthenticated={handleAuthenticated} />
      ) : (
        <div className="app-container">
          {/* Top Arcade Cabinet HUD Header */}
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
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={() => {
                  sfx.click();
                  setShowRules(true);
                }}
                title="Come funziona KOMBAT GOALS"
              >
                📖 REGOLE
              </button>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={toggleMute}
                title="Attiva/disattiva effetti sonori retro"
              >
                {muted ? '🔇 MUTO' : '🔊 SFX'}
              </button>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={() => setScanlines((v) => !v)}
                title="Attiva/disattiva filtro CRT"
              >
                📺 {scanlines ? 'CRT ON' : 'CRT OFF'}
              </button>
              <button type="button" className="btn-arcade btn-red btn-sm" onClick={handleLogout}>
                LOGOUT
              </button>
            </div>
          </header>

          {/* Main Navigation Tabs */}
          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'goals' ? 'active' : ''}`}
              onClick={() => {
                sfx.click();
                setActiveTab('goals');
              }}
            >
              🎯 OBIETTIVI ({goals.filter((g) => g.status === 'active').length})
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'dojo' ? 'active' : ''}`}
              onClick={() => {
                sfx.click();
                setActiveTab('dojo');
                loadSessionData();
              }}
            >
              ⚡ DOJO UPGRADE
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'arena' ? 'active' : ''}`}
              onClick={() => {
                sfx.click();
                setActiveTab('arena');
              }}
            >
              ⚔ ARENA PVP LIVE
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'leaderboard' ? 'active' : ''}`}
              onClick={() => {
                sfx.click();
                setActiveTab('leaderboard');
              }}
            >
              🏆 CLASSIFICA
            </button>
          </nav>

          {/* Active Screen */}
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
