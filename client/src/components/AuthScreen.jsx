import React, { useState } from 'react';
import { ARCHETYPES, ARCHETYPE_LIST } from '@shared/constants.js';
import { apiRequest, setStoredToken } from '../lib/api.js';
import { LangToggleButton, useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import FighterPreview from '../game/FighterPreview.jsx';
import RulesModal from './RulesModal.jsx';

export default function AuthScreen({ onAuthenticated }) {
  const { t, localizeArchetype, translateError } = useI18n();
  const [mode, setMode] = useState('register'); // register | login
  const [showRules, setShowRules] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [archetype, setArchetype] = useState('scorch_wraith');
  const [demoPose, setDemoPose] = useState('idle');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectedArch = localizeArchetype(ARCHETYPES[archetype]);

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
    <div className="app-container" style={{ maxWidth: 1080, paddingTop: 22 }}>
      {/* Top Language Switch Bar */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
        <LangToggleButton onSwitch={() => sfx.click()} />
      </div>

      {/* Arcade Marquee Title */}
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div
          className="font-arcade glow-cyan blink"
          style={{ fontSize: '0.68rem', letterSpacing: 3, marginBottom: 10 }}
        >
          {t.authMarquee}
        </div>
        <h1 className="neon-title" style={{ fontSize: 'clamp(1.8rem, 4.5vw, 3.1rem)', margin: '0 0 10px' }}>
          KOMBAT GOALS
        </h1>
        <div className="font-crt" style={{ color: '#c4b5fd', fontSize: '1.35rem', letterSpacing: 1 }}>
          {t.authSubtitle}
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
          {t.authBlurb}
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
          {t.authRegisterTab}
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
          {t.authLoginTab}
        </button>
        <button
          type="button"
          className="btn-arcade"
          onClick={() => {
            sfx.click();
            setShowRules(true);
          }}
        >
          {t.authRulesTab}
        </button>
      </div>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {mode === 'register' ? (
        <div className="arcade-panel arcade-panel-pink" style={{ padding: 22 }}>
          <div
            className="font-arcade glow-gold"
            style={{ fontSize: '0.82rem', marginBottom: 14, textAlign: 'center' }}
          >
            {t.chooseFighterTitle}
          </div>

          {/* Iconic MK-style 5-character selection grid */}
          <div className="char-select-grid" style={{ marginBottom: 20 }}>
            {ARCHETYPE_LIST.map((rawArch) => {
              const arch = localizeArchetype(rawArch);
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
                        {p === 'punch' ? t.posePunch : p === 'kick' ? t.poseKick : t.poseSpecial}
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
                      {t.specialMovePrefix}: {selectedArch.specialName}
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
                {t.createAccountTitle}
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.72rem', marginBottom: 5, color: '#cbd5e1' }}>
                  {t.usernameLoginLabel}
                </label>
                <input
                  className="arcade-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.usernamePlaceholder}
                  required
                  minLength={3}
                  maxLength={20}
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.72rem', marginBottom: 5, color: '#cbd5e1' }}>
                  {t.fighterNameLabel}
                </label>
                <input
                  className="arcade-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t.fighterNamePlaceholder}
                  maxLength={24}
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.72rem', marginBottom: 5, color: '#cbd5e1' }}>
                  {t.passwordPinLabel}
                </label>
                <input
                  type="password"
                  className="arcade-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordMinPlaceholder}
                  required
                  minLength={4}
                />
              </div>

              {error && (
                <div
                  className="arcade-panel-red shake-alert"
                  style={{ padding: 10, marginBottom: 12, fontSize: '0.74rem', color: '#fecdd3' }}
                >
                  ⚠ {translateError(error)}
                </div>
              )}

              <button
                type="submit"
                className="btn-arcade btn-gold"
                disabled={loading}
                style={{ width: '100%', padding: '14px 16px', fontSize: '0.8rem' }}
              >
                {loading ? t.loadingText : t.enterArenaBtn}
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
            {t.loginTitle}
          </div>

          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: '0.74rem', marginBottom: 6, color: '#cbd5e1' }}>
              {t.usernameLabel}
            </label>
            <input
              className="arcade-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t.yourUsernamePlaceholder}
              required
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.74rem', marginBottom: 6, color: '#cbd5e1' }}>
              {t.passwordLabel}
            </label>
            <input
              type="password"
              className="arcade-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.yourPasswordPlaceholder}
              required
            />
          </div>

          {error && (
            <div
              className="arcade-panel-red shake-alert"
              style={{ padding: 10, marginBottom: 14, fontSize: '0.74rem', color: '#fecdd3' }}
            >
              ⚠ {translateError(error)}
            </div>
          )}

          <button
            type="submit"
            className="btn-arcade btn-pink"
            disabled={loading}
            style={{ width: '100%', padding: '14px 16px' }}
          >
            {loading ? t.verifyingText : t.continueTournamentBtn}
          </button>
        </form>
      )}
    </div>
  );
}
