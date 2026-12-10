import React, { useMemo, useState } from 'react';
import { ARCHETYPES, GEAR_UPGRADES, GOAL_CATEGORIES, GOAL_DIFFICULTIES, RANK_TIERS } from '@shared/constants.js';
import { useI18n } from '../lib/i18n.jsx';
import { shareStoryCard } from '../lib/shareCard.js';
import { sfx } from '../lib/sound.js';
import { triggerHaptic } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';
import HoldFinishButton from './HoldFinishButton.jsx';

// Brawl Stars / Mortal Kombat Mobile style Hero Lobby Hub (100dvh, zero page scroll)
export default function MobileHomeLobby({
  user,
  goals,
  busyGoalId,
  onCompleteGoal,
  onStartFocus,
  onOpenNewGoal,
  onOpenAllGoals,
  onOpenDojo,
  onOpenLabApp,
  onChallengeFriend,
  onNotify,
}) {
  const { lang, t, localizeArchetype, localizeCategory, localizeDifficulty, localizeGearUpgrade } = useI18n();
  const [pose, setPose] = useState('idle');

  const arch = localizeArchetype(ARCHETYPES[user.archetype] || ARCHETYPES.scorch_wraith);
  const stats = user.stats;

  // Next Rank calculation
  const nextRankInfo = useMemo(() => {
    const idx = RANK_TIERS.findIndex((r) => r.id === stats.rank.id);
    if (idx < 0 || idx >= RANK_TIERS.length - 1) {
      return { isMax: true, pct: 100 };
    }
    const curr = RANK_TIERS[idx];
    const next = RANK_TIERS[idx + 1];
    const span = Math.max(1, next.minPower - curr.minPower);
    const pct = Math.max(0, Math.min(100, Math.round(((stats.powerLevel - curr.minPower) / span) * 100)));
    return {
      isMax: false,
      nextName: `${next.badge} ${next.name}`,
      missing: Math.max(0, next.minPower - stats.powerLevel),
      pct,
      color: next.color,
    };
  }, [stats.rank, stats.powerLevel]);

  // Next unowned Legendary Gear unlock tracker
  const nextGear = useMemo(() => {
    const raw = GEAR_UPGRADES.find((g) => !(user.upgrades[g.id] > 0));
    if (!raw) return null;
    const g = localizeGearUpgrade(raw);
    const pct = Math.min(100, Math.round((user.points / g.cost) * 100));
    return { ...g, pct, missing: Math.max(0, g.cost - user.points) };
  }, [user.upgrades, user.points, localizeGearUpgrade]);

  const activeGoals = useMemo(() => goals.filter((g) => g.status === 'active'), [goals]);
  const topGoals = activeGoals.slice(0, 2);

  const strikeHero = () => {
    const poses = ['punch', 'kick', 'special', 'victory'];
    const next = poses[Math.floor(Math.random() * poses.length)];
    sfx.click();
    triggerHaptic(14);
    setPose(next);
    setTimeout(() => setPose('idle'), 680);
  };

  return (
    <div className="m-home-hub">
      {/* TOP RANK & NEXT UNLOCK PROGRESS BAR */}
      <div className="m-home-progress-strip">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.45rem',
            marginBottom: 4,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
          className="font-arcade"
        >
          <span style={{ color: stats.rank.color, flexShrink: 0 }}>
            {stats.rank.badge} {stats.rank.name}
          </span>
          <span style={{ color: nextRankInfo.isMax ? '#ff2a85' : '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {nextRankInfo.isMax
              ? t.mHomeMaxRank
              : t.mHomeNextRank(nextRankInfo.nextName, nextRankInfo.missing)}
          </span>
        </div>
        <div className="m-mini-track" style={{ height: 8 }}>
          <div
            className="stat-bar-fill"
            style={{
              width: `${nextRankInfo.pct}%`,
              background: `linear-gradient(90deg, ${stats.rank.color}, ${nextRankInfo.color || '#ff2a85'})`,
              boxShadow: `0 0 8px ${stats.rank.color}`,
            }}
          />
        </div>
      </div>

      {/* HERO FIGHTER CENTER STAGE (Interactive Animated Arcade Backdrop!) */}
      <div className="m-home-hero-stage" onClick={strikeHero}>
        {/* Synthwave pixel horizon lines behind hero */}
        <div className="m-home-grid-bg" aria-hidden="true" />

        <div
          style={{
            position: 'relative',
            zIndex: 2,
            textAlign: 'center',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '5px 0 4px',
            minHeight: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 10px', flexShrink: 0, gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span className="pixel-badge" style={{ color: arch.primaryColor, fontSize: '0.46rem' }}>
                {arch.name}
              </span>
              <button
                type="button"
                className="pixel-badge"
                style={{
                  color: '#00f0ff',
                  background: 'rgba(8,4,18,0.85)',
                  fontSize: '0.42rem',
                  cursor: 'pointer',
                }}
                onClick={async (e) => {
                  e.stopPropagation();
                  sfx.click();
                  triggerHaptic(14);
                  try {
                    const res = await shareStoryCard({
                      kind: 'profile',
                      user,
                      subheadline: `${arch.name} • ${user.pvpWins}W-${user.pvpLosses}L PvP`,
                      lang,
                    });
                    if (res.method === 'download') {
                      onNotify?.({ tone: 'cyan', title: t.mStorySavedTitle, body: t.mStorySavedBody });
                    }
                  } catch (err) {
                    onNotify?.({ tone: 'red', title: t.errorTitle, body: err.message });
                  }
                }}
              >
                📤 {t.mStoryBtnShort}
              </button>
            </div>
            {nextGear ? (
              <button
                type="button"
                className="pixel-badge"
                style={{
                  color: nextGear.missing === 0 ? '#39ff14' : '#ffd000',
                  background: 'rgba(8,4,18,0.85)',
                  fontSize: '0.44rem',
                  cursor: 'pointer',
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  sfx.click();
                  onOpenDojo();
                }}
              >
                <span style={{ fontFamily: 'system-ui, sans-serif', marginRight: 3 }}>{nextGear.icon}</span>
                {nextGear.missing === 0 ? 'UNLOCK READY!' : `${user.points}/${nextGear.cost} KP`}
              </button>
            ) : (
              <span className="pixel-badge" style={{ color: '#39ff14', fontSize: '0.44rem' }}>
                <span style={{ fontFamily: 'system-ui, sans-serif', marginRight: 3 }}>👑</span>MAX GEAR
              </span>
            )}
          </div>

          <div className="m-hero-canvas-wrap">
            <FighterPreview
              archetype={user.archetype}
              skin={user.activeSkin || 'default'}
              upgrades={user.upgrades}
              stats={stats}
              width={360}
              height={340}
              scale={6.4}
              pose={pose}
              heroAura
              className="m-hero-canvas"
            />
          </div>

          <div className="font-arcade" style={{ fontSize: '0.44rem', color: '#9c92c4', flexShrink: 0 }}>
            {t.mTapFighterHint} • ⚡ {arch.specialName}
          </div>
        </div>
      </div>

      {/* QUICK LAB LAUNCHER BAR RIGHT UNDER FIGHTER ANIMATION */}
      {onOpenLabApp && (
        <div className="m-home-lab-bar" role="navigation" aria-label="Lab">
          <button
            type="button"
            className="m-home-lab-hub-btn"
            onClick={() => onOpenLabApp(null)}
            title={t.labsSubtitle}
          >
            🧪 LAB
          </button>
          <div className="m-home-lab-pills">
            <button
              type="button"
              className="m-home-lab-pill accent-cyan"
              onClick={() => onOpenLabApp('russian')}
            >
              <span>🎧</span>
              <span>{lang === 'en' ? 'Russian' : 'Russo'}</span>
            </button>
            <button
              type="button"
              className="m-home-lab-pill accent-gold"
              onClick={() => onOpenLabApp('notes')}
            >
              <span>{user?.notesUnlocked ? '📓' : '🔒'}</span>
              <span>Note</span>
            </button>
            <button
              type="button"
              className="m-home-lab-pill accent-green"
              onClick={() => onOpenLabApp('bitchat')}
            >
              <span>📡</span>
              <span>BitChat</span>
            </button>
          </div>
        </div>
      )}

      {/* URGENT MISSIONS QUICK DECK */}
      <div className="m-home-quests-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span className="font-arcade glow-gold" style={{ fontSize: '0.56rem' }}>
            🎯 {t.mHomeUrgentTitle} ({activeGoals.length})
          </span>
          <button
            type="button"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--neon-cyan)',
              fontFamily: 'var(--font-arcade)',
              fontSize: '0.48rem',
              cursor: 'pointer',
              padding: 0,
            }}
            onClick={() => {
              sfx.click();
              onOpenAllGoals();
            }}
          >
            {t.mHomeSeeAll(activeGoals.length)}
          </button>
        </div>

        {topGoals.length === 0 ? (
          <div
            style={{
              background: '#090514',
              border: '1.5px dashed #36235e',
              padding: '12px 10px',
              textAlign: 'center',
              fontSize: '0.68rem',
              color: '#94a3b8',
            }}
          >
            {t.mHomeEmptyHint}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {topGoals.map((goal) => {
              const cat = localizeCategory(GOAL_CATEGORIES[goal.category] || GOAL_CATEGORIES.personale);
              const diff = localizeDifficulty(GOAL_DIFFICULTIES[goal.difficulty] || GOAL_DIFFICULTIES.medium);
              return (
                <div
                  key={goal.id}
                  style={{
                    background: '#090514',
                    border: `1.5px solid ${diff.color}`,
                    padding: '7px 9px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: '#fff',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {cat.icon} {goal.title}
                    </div>
                    <div style={{ fontSize: '0.6rem', display: 'flex', gap: 8, marginTop: 2 }}>
                      <span className="glow-green">+{goal.reward_points} KP</span>
                      <span style={{ color: diff.color }}>{diff.label}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                    {onStartFocus && (
                      <button
                        type="button"
                        className="btn-arcade btn-sm"
                        style={{ padding: '7px 7px', fontSize: '0.62rem', borderColor: '#00f0ff', color: '#00f0ff' }}
                        disabled={busyGoalId === goal.id}
                        onClick={() => {
                          sfx.click();
                          onStartFocus(goal);
                        }}
                        title={t.mFocusTitle}
                      >
                        📖
                      </button>
                    )}
                    <HoldFinishButton
                      label={`⚡ +${goal.reward_points}`}
                      chargingLabel="⚡..."
                      disabled={busyGoalId === goal.id}
                      onComplete={() => onCompleteGoal(goal)}
                      style={{ padding: '7px 9px', fontSize: '0.5rem', flexShrink: 0 }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BOTTOM 2 PRIMARY GAME ACTION BUTTONS */}
      <div className="m-home-cta-row">
        <button
          type="button"
          className="btn-arcade btn-gold"
          style={{ padding: '12px 8px', fontSize: '0.6rem' }}
          onClick={() => {
            sfx.click();
            triggerHaptic(14);
            onOpenNewGoal();
          }}
        >
          {t.mHomeAddGoalBtn}
        </button>
        <button
          type="button"
          className="btn-arcade btn-pink"
          style={{ padding: '12px 8px', fontSize: '0.6rem' }}
          onClick={() => {
            sfx.fightGong();
            triggerHaptic(18);
            onChallengeFriend();
          }}
        >
          {t.mHomeChallengeFriendBtn}
        </button>
      </div>
    </div>
  );
}
