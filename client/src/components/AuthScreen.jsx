import React, { useEffect, useState } from 'react';
import { ARCHETYPES, ARCHETYPE_LIST } from '@shared/constants.js';
import { apiRequest, setStoredToken } from '../lib/api.js';
import { LangToggleButton, useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';
import RulesModal from './RulesModal.jsx';
import InstallAppBanner from './InstallAppBanner.jsx';

export default function AuthScreen({ onAuthenticated }) {
  const { t, localizeArchetype, translateError } = useI18n();
  const isMobile = useIsMobile();

  const [mode, setMode] = useState('register'); // register | login
  const [mobileStep, setMobileStep] = useState(1); // 1 = fighter select, 2 = account form
  const [showRules, setShowRules] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [archetype, setArchetype] = useState('scorch_wraith');
  const [demoPose, setDemoPose] = useState('idle');
  const [loading, setLoading] = useState(false);
  const [tgAutoLogin, setTgAutoLogin] = useState(false);
  const [error, setError] = useState('');

  // Official Telegram Mini App 1-Tap Auto-Login when opened inside Telegram!
  useEffect(() => {
    const tgInitData = window.Telegram?.WebApp?.initData;
    if (!tgInitData) return;
    let alive = true;
    setTgAutoLogin(true);
    apiRequest('/auth/telegram', {
      method: 'POST',
      token: null,
      body: { initData: tgInitData, archetype: 'scorch_wraith' },
    })
      .then((res) => {
        if (!alive) return;
        sfx.coin();
        setStoredToken(res.token);
        onAuthenticated(res.user, res.expiredReports || []);
      })
      .catch(() => {
        if (alive) setTgAutoLogin(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGuestPlay = async () => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/guest', {
        method: 'POST',
        token: null,
        body: { archetype, displayName: displayName || undefined },
      });
      sfx.coin();
      triggerHaptic(24);
      setStoredToken(res.token);
      onAuthenticated(res.user, []);
    } catch (err) {
      sfx.downgrade();
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const selectedArch = localizeArchetype(ARCHETYPES[archetype]);

  const triggerPose = (pose) => {
    sfx.click();
    triggerHaptic(12);
    setDemoPose(pose);
    setTimeout(() => setDemoPose('idle'), 620);
  };

  const handleSelectArchetype = (id) => {
    sfx.click();
    triggerHaptic(12);
    setArchetype(id);
    setDemoPose('special');
    setTimeout(() => setDemoPose('idle'), 620);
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
        triggerHaptic(22);
        setStoredToken(res.token);
        onAuthenticated(res.user, []);
      } else {
        const res = await apiRequest('/auth/login', {
          method: 'POST',
          token: null,
          body: { username, password },
        });
        sfx.coin();
        triggerHaptic(22);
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

  // =========================================================================
  // MOBILE ZERO-SCROLL 100dvh ARCADE CHARACTER SELECT & LOGIN
  // =========================================================================
  if (isMobile) {
    return (
      <div className="m-auth-shell">
        {/* Top Compact Marquee Row */}
        <div className="m-auth-header">
          <button
            type="button"
            className="m-icon-btn"
            onClick={() => {
              sfx.click();
              setShowRules(true);
            }}
            title={t.authRulesTab}
          >
            📖
          </button>
          <div style={{ textAlign: 'center', minWidth: 0 }}>
            <div className="neon-title" style={{ fontSize: '1.15rem', lineHeight: 1.15 }}>
              KOMBAT GOALS
            </div>
            <div className="font-arcade glow-cyan" style={{ fontSize: '0.38rem', marginTop: 2, whiteSpace: 'nowrap' }}>
              {t.authMarquee}
            </div>
          </div>
          <LangToggleButton onSwitch={() => sfx.click()} />
        </div>

        <InstallAppBanner variant="bar" />

        {/* Instant Hero Pitch so TikTok visitors know immediately this is a competitive Goal Accountability App! */}
        <div
          style={{
            background: 'rgba(8, 4, 20, 0.92)',
            border: '1px solid rgba(0, 240, 255, 0.45)',
            padding: '5px 8px',
            textAlign: 'center',
            fontSize: '0.62rem',
            color: '#e2e8f0',
            lineHeight: 1.35,
            flexShrink: 0,
          }}
        >
          🎯 {tgAutoLogin ? t.mTelegramAutoLogging : t.mAuthHeroPitch}
        </div>

        {/* Mode Segmented Bar */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className={`m-seg-btn ${mode === 'register' ? 'active-pink' : ''}`}
            onClick={() => {
              sfx.click();
              setMode('register');
              setError('');
            }}
          >
            {t.mAuthNewShort}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${mode === 'login' ? 'active-gold' : ''}`}
            onClick={() => {
              sfx.click();
              setMode('login');
              setError('');
            }}
          >
            {t.mAuthLoginShort}
          </button>
        </div>

        {mode === 'register' ? (
          mobileStep === 1 ? (
            /* STEP 1: INTERACTIVE CENTER-STAGE FIGHTER SELECT (ZERO SCROLL) */
            <div className="m-auth-stage arcade-panel arcade-panel-pink">
              <div style={{ textAlign: 'center' }}>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.62rem' }}>
                  CHOOSE YOUR FIGHTER
                </div>
                <div style={{ fontSize: '0.66rem', color: '#cbd5e1', marginTop: 3 }}>
                  {selectedArch.clan} • {selectedArch.inspiredBy}
                </div>
              </div>

              {/* Center Interactive Fighter Pedestal */}
              <div
                style={{
                  flex: '1 1 0',
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 4,
                  overflow: 'hidden',
                }}
              >
                <div
                  className="m-hero-canvas-wrap"
                  onClick={() => triggerPose(demoPose === 'punch' ? 'kick' : demoPose === 'kick' ? 'special' : 'punch')}
                  style={{ cursor: 'pointer' }}
                >
                  <FighterPreview
                    archetype={selectedArch.id}
                    width={300}
                    height={260}
                    scale={5.1}
                    pose={demoPose}
                    heroAura
                    className="m-hero-canvas"
                  />
                </div>

                <div
                  className="font-arcade"
                  style={{ fontSize: '0.84rem', color: selectedArch.primaryColor, textAlign: 'center', flexShrink: 0 }}
                >
                  {selectedArch.name}
                </div>

                {/* Compact Pose Demo Buttons */}
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {[
                    ['punch', t.posePunch],
                    ['kick', t.poseKick],
                    ['special', t.poseSpecial],
                  ].map(([p, label]) => (
                    <button
                      key={p}
                      type="button"
                      className="btn-arcade btn-sm"
                      style={{ padding: '4px 8px', fontSize: '0.48rem' }}
                      onClick={() => triggerPose(p)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Compact Special Move & Innate Bonus Card */}
                <div
                  style={{
                    width: '100%',
                    background: '#080412',
                    border: `1.5px solid ${selectedArch.primaryColor}`,
                    padding: '6px 9px',
                    textAlign: 'center',
                    flexShrink: 0,
                  }}
                >
                  <div className="font-arcade" style={{ fontSize: '0.5rem', color: selectedArch.primaryColor }}>
                    ⚡ {selectedArch.specialName}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#e2e8f0', marginTop: 2 }}>{selectedArch.specialDesc}</div>
                  <div className="glow-green" style={{ fontSize: '0.58rem', marginTop: 2 }}>
                    ★ {selectedArch.innateBonus}
                  </div>
                </div>
              </div>

              {/* 5-Portrait MK Strip */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                <div className="m-char-strip">
                  {ARCHETYPE_LIST.map((rawArch) => {
                    const arch = localizeArchetype(rawArch);
                    const isSel = archetype === arch.id;
                    return (
                      <div
                        key={arch.id}
                        className={`m-char-tile ${isSel ? 'selected' : ''}`}
                        onClick={() => handleSelectArchetype(arch.id)}
                      >
                        <FighterPreview
                          archetype={arch.id}
                          width={54}
                          height={54}
                          scale={1.2}
                          showPedestal={false}
                          minimalAura
                        />
                        <div className="m-char-tile-name" style={{ color: arch.primaryColor }}>
                          {arch.name.split('-')[0]}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-arcade btn-green"
                    disabled={loading}
                    style={{ width: '100%', padding: '11px 10px', fontSize: '0.6rem' }}
                    onClick={handleGuestPlay}
                  >
                    {loading ? t.loadingText : t.mGuestPlayBtn}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-gold btn-sm"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '0.52rem' }}
                    onClick={() => {
                      sfx.coin();
                      triggerHaptic(16);
                      setMobileStep(2);
                    }}
                  >
                    {t.mChooseAndNext(selectedArch.name)}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* STEP 2: ACCOUNT FORM (ZERO SCROLL) */
            <form onSubmit={handleSubmit} className="m-auth-stage arcade-panel arcade-panel-cyan">
              {/* Selected Fighter Mini Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  background: '#080412',
                  border: `2px solid ${selectedArch.primaryColor}`,
                  padding: '6px 10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FighterPreview
                    archetype={selectedArch.id}
                    width={46}
                    height={46}
                    scale={1.08}
                    showPedestal={false}
                    minimalAura
                  />
                  <div>
                    <div className="font-arcade" style={{ fontSize: '0.62rem', color: selectedArch.primaryColor }}>
                      {selectedArch.name}
                    </div>
                    <div style={{ fontSize: '0.64rem', color: '#94a3b8' }}>{selectedArch.title}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-arcade btn-sm"
                  style={{ padding: '6px 8px', fontSize: '0.52rem' }}
                  onClick={() => {
                    sfx.click();
                    setMobileStep(1);
                  }}
                >
                  {t.mChangeFighter}
                </button>
              </div>

              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.66rem', textAlign: 'center' }}>
                  {t.createAccountTitle}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', marginBottom: 4, color: '#cbd5e1' }}>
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

                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', marginBottom: 4, color: '#cbd5e1' }}>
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

                <div>
                  <label style={{ display: 'block', fontSize: '0.64rem', marginBottom: 4, color: '#cbd5e1' }}>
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
                  <div className="arcade-panel-red shake-alert" style={{ padding: 8, fontSize: '0.68rem', color: '#fecdd3' }}>
                    ⚠ {translateError(error)}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn-arcade btn-gold"
                disabled={loading}
                style={{ width: '100%', padding: '13px 12px', fontSize: '0.66rem' }}
              >
                {loading ? t.loadingText : t.enterArenaBtn}
              </button>
            </form>
          )
        ) : (
          /* MOBILE LOGIN SCREEN (ZERO SCROLL) */
          <form onSubmit={handleSubmit} className="m-auth-stage arcade-panel arcade-panel-gold">
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
              <div style={{ textAlign: 'center' }}>
                <FighterPreview archetype="scorch_wraith" width={110} height={105} scale={2.1} pose="idle" />
                <div className="font-arcade glow-gold" style={{ fontSize: '0.7rem', marginTop: 8 }}>
                  {t.loginTitle}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.66rem', marginBottom: 5, color: '#cbd5e1' }}>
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

              <div>
                <label style={{ display: 'block', fontSize: '0.66rem', marginBottom: 5, color: '#cbd5e1' }}>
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
                <div className="arcade-panel-red shake-alert" style={{ padding: 8, fontSize: '0.68rem', color: '#fecdd3' }}>
                  ⚠ {translateError(error)}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn-arcade btn-pink"
              disabled={loading}
              style={{ width: '100%', padding: '13px 12px', fontSize: '0.68rem' }}
            >
              {loading ? t.verifyingText : t.continueTournamentBtn}
            </button>
          </form>
        )}

        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </div>
    );
  }

  // =========================================================================
  // DESKTOP AUTH SCREEN (> 860px) — 100% Preserved
  // =========================================================================
  return (
    <div className="app-container" style={{ maxWidth: 1080, paddingTop: 22 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
        <LangToggleButton onSwitch={() => sfx.click()} />
      </div>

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

      <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <button
          type="button"
          className="btn-arcade btn-green"
          disabled={loading}
          onClick={handleGuestPlay}
        >
          {loading ? t.loadingText : t.mGuestPlayBtn}
        </button>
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
            <div className="arcade-panel arcade-panel-cyan" style={{ padding: 16 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '0 0 210px' }}>
                  <FighterPreview
                    archetype={selectedArch.id}
                    width={220}
                    height={220}
                    scale={4.3}
                    pose={demoPose}
                    heroAura
                  />
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 8 }}>
                    {['punch', 'kick', 'special'].map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="btn-arcade btn-sm"
                        onClick={() => triggerPose(p)}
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
