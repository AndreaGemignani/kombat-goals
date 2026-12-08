import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

// 60-Second "First-Win" Guided Onboarding Modal
// Appears once for brand-new warriors with 0 goals so they instantly pick their 1st mission & see the KP reward!
export default function FirstWinWizard({ user, onGoalCreated, onDismiss }) {
  const { t, translateError } = useI18n();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const starters = (t.mFirstWinCards || []).slice(0, 4);

  const pickStarter = async (card) => {
    if (busyId) return;
    setBusyId(card.id);
    setError('');
    try {
      const res = await apiRequest('/goals', {
        method: 'POST',
        body: {
          title: card.title,
          description: card.desc || '',
          category: card.category,
          difficulty: 'medium',
          timeframe: 'today',
          recurrence: card.recurrence || 'daily',
          tzOffsetMin: new Date().getTimezoneOffset(),
        },
      });
      sfx.coin();
      triggerHaptic(22);
      onGoalCreated(res.goal);
    } catch (err) {
      sfx.downgrade();
      setError(translateError(err.message));
    } finally {
      setBusyId(null);
    }
  };

  const modal = (
    <div className="modal-backdrop" style={{ zIndex: 3300 }}>
      <div className="modal-box arcade-panel arcade-panel-gold" style={{ maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: 10 }}>
          <div className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.46rem', marginBottom: 6 }}>
            ⚡ FIRST-WIN • 60 SEC
          </div>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.72rem', lineHeight: 1.4 }}>
            {t.mFirstWinTitle}
          </div>
          <div style={{ fontSize: '0.7rem', color: '#cbd5e1', marginTop: 4, lineHeight: 1.4 }}>
            {t.mFirstWinSub}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
          <FighterPreview
            archetype={user.archetype}
            skin={user.activeSkin}
            upgrades={user.upgrades}
            stats={user.stats}
            pose="victory"
            width={118}
            height={110}
            scale={2.25}
            heroAura
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          {starters.map((card) => (
            <button
              key={card.id}
              type="button"
              className="arcade-panel"
              disabled={Boolean(busyId)}
              onClick={() => pickStarter(card)}
              style={{
                padding: '10px 8px',
                cursor: 'pointer',
                textAlign: 'center',
                borderColor: card.color,
                background: '#080412',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span style={{ fontSize: '1.35rem' }}>{card.icon}</span>
              <span className="font-arcade" style={{ fontSize: '0.5rem', color: card.color, lineHeight: 1.35 }}>
                {busyId === card.id ? '...' : card.label}
              </span>
              <span style={{ fontSize: '0.6rem', color: '#e2e8f0' }}>{card.short}</span>
              <span className="glow-green font-arcade" style={{ fontSize: '0.44rem', marginTop: 2 }}>
                +120 KP • 🔁
              </span>
            </button>
          ))}
        </div>

        <div
          style={{
            background: '#080412',
            border: '1px solid #36235e',
            padding: '7px 10px',
            fontSize: '0.62rem',
            color: '#94a3b8',
            textAlign: 'center',
            marginBottom: 10,
          }}
        >
          {t.mFirstWinWeaponHint}
        </div>

        {error && (
          <div className="arcade-panel-red" style={{ padding: 7, fontSize: '0.66rem', color: '#fecdd3', marginBottom: 8 }}>
            ⚠ {error}
          </div>
        )}

        <button
          type="button"
          className="btn-arcade btn-sm"
          style={{ width: '100%', opacity: 0.8 }}
          onClick={() => {
            sfx.click();
            onDismiss();
          }}
        >
          {t.mFirstWinSkipBtn}
        </button>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
