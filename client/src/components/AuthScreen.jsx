import React, { useState } from 'react';
import { ARCHETYPES, ARCHETYPE_LIST } from '@shared/constants.js';
import { apiRequest, setStoredToken } from '../lib/api.js';
import { sfx } from '../lib/sound.js';
import FighterPreview from '../game/FighterPreview.jsx';
import RulesModal from './RulesModal.jsx';

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('register'); // register | login
  const [showRules, setShowRules] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [archetype, setArchetype] = useState('scorch_wraith');
  const [demoPose, setDemoPose] = useState('idle');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectedArch = ARCHETYPES[archetype];

  const handleSelectArchetype = (id) => {
    sfx.click();
    setArchetype(id);
    setDemoPose('special');
    setTimeout(() => setDemoPose('idle'), 650);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await apiRequest('/auth/register', {
          method: 'POST',
          token: null,
          body: {
            username,
            displayName: displayName || username,
            password,
            archetype,
          },
        });
        sfx.coin();
        setStoredToken(res.token);
        onAuthenticated(res.user, []);
      } else {
        const res = await apiRequest('/auth/login', {
          method: 'POST',
          token: null,
          body: { username, password },
        });
        sfx.coin();
        setStoredToken(res.token);
        onAuthenticated(res.user, res.expiredReports || []);
      }
    } catch (err) {
      sfx.downgrade();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-container" style={{ maxWidth: 1080, paddingTop: 26 }}>
      {/* Arcade Marquee Title */}
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div
          className="font-arcade glow-cyan blink"
          style={{ fontSize: '0.68rem', letterSpacing: 3, marginBottom: 10 }}
        >
          ★ INSERT COIN • 1P OR 2P PVP LIVE ★
        </div>
        <h1 className="neon-title" style={{ fontSize: 'clamp(1.8rem, 4.5vw, 3.1rem)', margin: '0 0 10px' }}>
          KOMBAT GOALS
        </h1>
        <div className="font-crt" style={{ color: '#c4b5fd', fontSize: '1.35rem', letterSpacing: 1 }}>
          COMPLETA I TUOI OBIETTIVI • POTENZIA IL TUO GUERRIERO • SFIDA GLI AMICI IN ARENA
        </div>
        <div
          style={{
            maxWidth: 740,
            margin: '10px auto 0',
            fontSize: '0.75rem',
            color: '#cbd5e1',
            lineHeight: 1.5,
          }}
        >
          Trasforma i tuoi traguardi reali in un gioco arcade tra amici: ogni obiettivo completato ti dà punti per potenziare
          il personaggio e dimostrare la tua costanza in Classifica e in Arena PvP!
        </div>
      </div>

      {/* Mode Switch + Rules */}
      <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <button
          type="button"
          className={`btn-arcade ${mode === 'register' ? 'btn-pink' : ''}`}
          onClick={() => {
            sfx.click();
            setMode('register');
            setError('');
          }}
        >
          ⚡ NUOVO GUERRIERO (REGISTRATI)
        </button>
        <button
          type="button"
          className={`btn-arcade ${mode === 'login' ? 'btn-gold' : ''}`}
          onClick={() => {
            sfx.click();
            setMode('login');
            setError('');
          }}
        >
          🔑 ACCEDI (CONTINUA PARTITA)
        </button>
        <button
          type="button"
          className="btn-arcade"
          onClick={() => {
            sfx.click();
            setShowRules(true);
          }}
        >
          📖 REGOLE &amp; COS&apos;È
        </button>
      </div>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {mode === 'register' ? (
        <div className="arcade-panel arcade-panel-pink" style={{ padding: 22 }}>
          <div
            className="font-arcade glow-gold"
            style={{ fontSize: '0.82rem', marginBottom: 14, textAlign: 'center' }}
          >
            CHOOSE YOUR FIGHTER — SCEGLI IL FILONE DEL TUO PERSONAGGIO
          </div>

          {/* Iconic MK-style 5-character selection grid */}
          <div className="char-select-grid" style={{ marginBottom: 20 }}>
            {ARCHETYPE_LIST.map((arch) => {
              const isSel = archetype === arch.id;
              return (
                <div
                  key={arch.id}
                  className={`char-card ${isSel ? 'selected' : ''}`}
                  onClick={() => handleSelectArchetype(arch.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleSelectArchetype(arch.id)}
                >
                  <FighterPreview
                    archetype={arch.id}
                    width={118}
                    height={122}
                    scale={2.45}
                    pose={isSel ? demoPose : 'idle'}
                  />
                  <div
                    className="font-arcade"
                    style={{ fontSize: '0.62rem', color: arch.primaryColor, lineHeight: 1.4 }}
                  >
                    {arch.name}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>{arch.title}</div>
                  <div
                    className="pixel-badge"
                    style={{ color: arch.accentColor, fontSize: '0.5rem', marginTop: 2 }}
                  >
                    {arch.inspiredBy}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid-2" style={{ alignItems: 'center' }}>
            {/* Fighter spotlight */}
            <div className="arcade-panel arcade-panel-cyan" style={{ padding: 16 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '0 0 150px' }}>
                  <FighterPreview
                    archetype={selectedArch.id}
                    width={150}
                    height={165}
                    scale={3.1}
                    pose={demoPose}
                  />
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 8 }}>
                    {['punch', 'kick', 'special'].map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="btn-arcade btn-sm"
                        onClick={() => {
                          sfx.click();
                          setDemoPose(p);
                          setTimeout(() => setDemoPose('idle'), 650);
                        }}
                      >
                        {p === 'punch' ? 'PUGNO' : p === 'kick' ? 'CALCIO' : 'SPECIAL'}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ flex: 1, minWidth: 200 }}>
                  <div
                    className="font-arcade"
                    style={{ fontSize: '0.95rem', color: selectedArch.primaryColor, marginBottom: 4 }}
                  >
                    {selectedArch.name}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 8 }}>
                    {selectedArch.clan} • {selectedArch.inspiredBy}
                  </div>
                  <div className="font-crt" style={{ color: '#f8fafc', marginBottom: 10 }}>
                    "{selectedArch.tagline}"
                  </div>
                  <div
                    style={{
                      background: '#080412',
                      border: `1px solid ${selectedArch.primaryColor}`,
                      padding: '8px 10px',
                      marginBottom: 10,
                    }}
                  >
                    <div
                      className="font-arcade"
                      style={{ fontSize: '0.58rem', color: selectedArch.primaryColor, marginBottom: 4 }}
                    >
                      MOSSA SPECIALE: {selectedArch.specialName}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#e2e8f0' }}>{selectedArch.specialDesc}</div>
                  </div>
                  <div className="glow-green" style={{ fontSize: '0.74rem' }}>
                    ★ {selectedArch.innateBonus}
                  </div>
                </div>
              </div>
            </div>

            {/* Registration Form */}
            <form onSubmit={handleSubmit} className="arcade-panel" style={{ padding: 18 }}>
              <div className="font-arcade glow-cyan" style={{ fontSize: '0.74rem', marginBottom: 14 }}>
                CREA IL TUO ACCOUNT ARCADE
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.72rem', marginBottom: 5, color: '#cbd5e1' }}>
                  USERNAME (PER LOGIN) *
                </label>
                <input
                  className="arcade-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="es. neo_ninja99"
                  required
                  minLength={3}
                  maxLength={20}
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.72rem', marginBottom: 5, color: '#cbd5e1' }}>
                  NOME COMBATTENTE IN ARENA
                </label>
                <input
                  className="arcade-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="es. CYBER-MARCO (opzionale)"
                  maxLength={24}
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.72rem', marginBottom: 5, color: '#cbd5e1' }}>
                  PASSWORD / PIN SEGRETO *
                </label>
                <input
                  type="password"
                  className="arcade-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimo 4 caratteri"
                  required
                  minLength={4}
                />
              </div>

              {error && (
                <div
                  className="arcade-panel-red shake-alert"
                  style={{ padding: 10, marginBottom: 12, fontSize: '0.74rem', color: '#fecdd3' }}
                >
                  ⚠ {error}
                </div>
              )}

              <button
                type="submit"
                className="btn-arcade btn-gold"
                disabled={loading}
                style={{ width: '100%', padding: '14px 16px', fontSize: '0.8rem' }}
              >
                {loading ? 'CARICAMENTO...' : '▶ ENTRA NELL\'ARENA (+100 KP BONUS)'}
              </button>
            </form>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="arcade-panel arcade-panel-gold"
          style={{ maxWidth: 460, margin: '0 auto', padding: 24 }}
        >
          <div className="font-arcade glow-gold" style={{ fontSize: '0.82rem', marginBottom: 16, textAlign: 'center' }}>
            PRESS START — ACCEDI AL TUO PROFILO
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: '0.74rem', marginBottom: 6, color: '#cbd5e1' }}>
              USERNAME
            </label>
            <input
              className="arcade-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Il tuo username"
              required
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.74rem', marginBottom: 6, color: '#cbd5e1' }}>
              PASSWORD
            </label>
            <input
              type="password"
              className="arcade-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="La tua password"
              required
            />
          </div>

          {error && (
            <div
              className="arcade-panel-red shake-alert"
              style={{ padding: 10, marginBottom: 14, fontSize: '0.74rem', color: '#fecdd3' }}
            >
              ⚠ {error}
            </div>
          )}

          <button
            type="submit"
            className="btn-arcade btn-pink"
            disabled={loading}
            style={{ width: '100%', padding: '14px 16px' }}
          >
            {loading ? 'VERIFICA...' : '▶ CONTINUA IL TORNEO'}
          </button>
        </form>
      )}
    </div>
  );
}
