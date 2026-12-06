import React, { useEffect } from 'react';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';

export default function RulesModal({ onClose }) {
  const { t } = useI18n();

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rules = t.rulesList;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box arcade-panel arcade-panel-cyan"
        style={{ maxWidth: 740 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.92rem' }}>
              {t.rulesModalTitle}
            </div>
            <div className="font-crt" style={{ color: '#c4b5fd', marginTop: 4 }}>
              {t.rulesModalSubtitle}
            </div>
          </div>
          <button
            type="button"
            className="btn-arcade btn-red btn-sm"
            onClick={() => {
              sfx.click();
              onClose();
            }}
          >
            {t.close}
          </button>
        </div>

        {/* Hero Recap Box */}
        <div
          style={{
            background: '#080412',
            border: '2px solid var(--neon-pink)',
            padding: '12px 14px',
            marginBottom: 16,
            fontSize: '0.76rem',
            lineHeight: 1.55,
            color: '#f8fafc',
          }}
        >
          <strong className="glow-pink">KOMBAT GOALS</strong> {t.rulesHeroPre}{' '}
          <strong className="glow-green">{t.rulesHeroHighlight1}</strong> {t.rulesHeroMid}{' '}
          <strong className="glow-cyan">{t.rulesHeroHighlight2}</strong>
          {t.rulesHeroEnd}
        </div>

        {/* 4 Golden Rules */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 14 }}>
          {rules.map((r) => (
            <div
              key={r.num}
              style={{
                background: '#090514',
                border: `2px solid ${r.color}`,
                padding: 13,
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className="pixel-badge" style={{ color: r.color, flexShrink: 0 }}>
                  {r.num}
                </span>
                <span className="font-arcade" style={{ fontSize: '0.62rem', color: r.color, lineHeight: 1.45 }}>
                  {r.icon} {r.title}
                </span>
              </div>
              <div style={{ fontSize: '0.73rem', color: '#e2e8f0', lineHeight: 1.5 }}>{r.body}</div>
            </div>
          ))}
        </div>

        {/* Arena Controls Quick Reference */}
        <div
          style={{
            background: '#080412',
            border: '1px solid #36235e',
            padding: '10px 12px',
            marginBottom: 16,
            fontSize: '0.7rem',
            color: '#cbd5e1',
            lineHeight: 1.6,
          }}
        >
          <div className="font-arcade glow-gold" style={{ fontSize: '0.6rem', marginBottom: 4 }}>
            {t.rulesControlsTitle}
          </div>
          <div>
            <strong className="glow-cyan">{t.rulesP1Label}</strong> {t.rulesP1Controls}{' '}
            <strong className="glow-gold">{t.rulesP1Special}</strong> {t.rulesP1PadNote}
          </div>
          <div>
            <strong className="glow-pink">{t.rulesP2Label}</strong> {t.rulesP2Controls}{' '}
            <strong className="glow-gold">{t.rulesP2Special}</strong>
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <button
            type="button"
            className="btn-arcade btn-gold"
            onClick={() => {
              sfx.coin();
              onClose();
            }}
          >
            {t.rulesCtaBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
