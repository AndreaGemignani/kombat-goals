import React, { useEffect, useState } from 'react';
import { ARCHETYPES, computeUserBadges, getEffectiveArchetypePalette } from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

// Clash-of-Clans style Fighter Profile Modal:
// Keeps displayName clean everywhere in Chat & Ranking, revealing @username + unique #KGXXXX tag on tap!
export default function PlayerProfileModal({
  playerId,
  previewPlayer = null,
  currentUser,
  onClose,
  onChallengeRival,
  onCompare,
  onNotify,
}) {
  const { lang, t, localizeArchetype } = useI18n();
  const [fullPlayer, setFullPlayer] = useState(previewPlayer);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setFullPlayer(previewPlayer);
    if (!playerId) return;
    let alive = true;
    apiRequest(`/players/${playerId}`)
      .then((res) => {
        if (alive && res?.player) setFullPlayer(res.player);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [playerId, previewPlayer]);

  if (!fullPlayer) return null;

  const isMe = currentUser && Number(fullPlayer.id || fullPlayer.userId) === Number(currentUser.id);
  const arch = localizeArchetype(getEffectiveArchetypePalette(fullPlayer.archetype, fullPlayer.activeSkin));
  const badges = Array.isArray(fullPlayer.badges) ? fullPlayer.badges : computeUserBadges(fullPlayer);
  const tag = fullPlayer.playerTag || `#KG${String(fullPlayer.id || fullPlayer.userId || 0).padStart(4, '0')}`;
  const stats = fullPlayer.stats || { powerLevel: 100, rank: { badge: 'I', name: 'INITIATE', color: '#94a3b8' } };

  const copyTag = async () => {
    sfx.click();
    triggerHaptic(12);
    try {
      await navigator.clipboard.writeText(tag);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onNotify?.({ tone: 'cyan', title: t.mProfileTagCopied, body: `${fullPlayer.displayName} (${tag})` });
    } catch {}
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 3100 }} onClick={onClose}>
      <div
        className="modal-box arcade-panel arcade-panel-cyan"
        style={{ maxWidth: 400 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.62rem' }}>
            {t.mProfileTitle}
          </div>
          <button type="button" className="btn-arcade btn-red btn-sm" onClick={onClose}>
            {t.close}
          </button>
        </div>

        {/* Hero Identity Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: '#080412',
            border: `2px solid ${arch.primaryColor}`,
            padding: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ width: 92, flexShrink: 0, textAlign: 'center' }}>
            <FighterPreview
              archetype={fullPlayer.archetype}
              skin={fullPlayer.activeSkin || 'default'}
              upgrades={fullPlayer.upgrades}
              stats={stats}
              width={92}
              height={96}
              scale={2.05}
              heroAura
            />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <span className="font-arcade" style={{ fontSize: '0.72rem', color: '#fff', wordBreak: 'break-word' }}>
                {fullPlayer.displayName}
              </span>
              {isMe && (
                <span className="pixel-badge" style={{ color: '#ff2a85', fontSize: '0.42rem', padding: '1px 5px' }}>
                  {t.youBadge}
                </span>
              )}
              {fullPlayer.isBot && (
                <span className="pixel-badge" style={{ color: '#94a3b8', fontSize: '0.42rem', padding: '1px 5px' }}>
                  CPU
                </span>
              )}
            </div>

            {/* Subtle Clash-of-Clans @username + Unique #KGXXXX Tag */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
              <span style={{ fontSize: '0.66rem', color: '#94a3b8' }}>@{fullPlayer.username}</span>
              <button
                type="button"
                className="m-player-tag-pill"
                onClick={copyTag}
                title={t.mProfileCopyTagHint}
              >
                <span>{tag}</span>
                <span style={{ fontSize: '0.58rem' }}>{copied ? '✓' : '📋'}</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <span className="pixel-badge" style={{ color: stats.rank?.color || '#ffd000', fontSize: '0.42rem', padding: '2px 5px' }}>
                {stats.rank?.badge} {stats.rank?.name}
              </span>
              <span style={{ fontSize: '0.6rem', color: arch.primaryColor }}>{arch.name}</span>
              {!fullPlayer.isBot && (
                <span
                  className="pixel-badge"
                  style={{
                    color: (fullPlayer.honorScore ?? 100) >= 80 ? '#39ff14' : (fullPlayer.honorScore ?? 100) >= 50 ? '#ffd000' : '#ff1e3c',
                    fontSize: '0.4rem',
                    padding: '2px 5px',
                  }}
                >
                  {t.mHonorLabel(fullPlayer.honorScore ?? 100)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Compact 4-Stat Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginBottom: 12 }}>
          <div className="m-profile-stat-box">
            <span style={{ fontSize: '0.54rem', color: '#94a3b8' }}>POWER LEVEL</span>
            <span className="font-arcade glow-cyan" style={{ fontSize: '0.68rem' }}>
              ⚡ {stats.powerLevel || 100}
            </span>
          </div>
          <div className="m-profile-stat-box">
            <span style={{ fontSize: '0.54rem', color: '#94a3b8' }}>KOMBAT SCORE</span>
            <span className="font-arcade glow-gold" style={{ fontSize: '0.68rem' }}>
              🏆 {fullPlayer.kombatScore ?? '—'}
            </span>
          </div>
          <div className="m-profile-stat-box">
            <span style={{ fontSize: '0.54rem', color: '#94a3b8' }}>{t.mProfileGoalsLabel}</span>
            <span className="font-arcade glow-green" style={{ fontSize: '0.62rem' }}>
              {fullPlayer.goalsCompleted ?? 0}✓ • 🔥{fullPlayer.streak ?? 0}
            </span>
          </div>
          <div className="m-profile-stat-box">
            <span style={{ fontSize: '0.54rem', color: '#94a3b8' }}>ARENA PVP</span>
            <span className="font-arcade" style={{ fontSize: '0.62rem', color: '#e2e8f0' }}>
              {fullPlayer.pvpWins ?? 0}W - {fullPlayer.pvpLosses ?? 0}L
            </span>
          </div>
        </div>

        {/* Collection Badges */}
        {badges.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div className="font-arcade" style={{ fontSize: '0.48rem', color: '#ffd000', marginBottom: 5 }}>
              {t.mBadgesTitle}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {badges.map((b) => (
                <span key={b.id} className="pixel-badge" style={{ color: b.color, fontSize: '0.42rem', padding: '3px 6px' }}>
                  {b.icon} {lang === 'en' ? b.labelEn : b.labelIt}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Actions for Rival Profiles */}
        {!isMe && fullPlayer.stats && (
          <div style={{ display: 'grid', gridTemplateColumns: onCompare ? '1fr 1.35fr' : '1fr', gap: 8 }}>
            {onCompare && (
              <button
                type="button"
                className="btn-arcade btn-sm"
                style={{ padding: '10px 8px', fontSize: '0.54rem' }}
                onClick={() => {
                  sfx.click();
                  onClose();
                  onCompare(fullPlayer);
                }}
              >
                {t.vsCompareBtn}
              </button>
            )}
            {onChallengeRival && (
              <button
                type="button"
                className="btn-arcade btn-pink btn-sm"
                style={{ padding: '10px 8px', fontSize: '0.54rem' }}
                onClick={() => {
                  sfx.fightGong();
                  triggerHaptic(20);
                  onClose();
                  onChallengeRival(fullPlayer);
                }}
              >
                {t.challengeBtn}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
