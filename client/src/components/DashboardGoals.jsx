import React, { useEffect, useMemo, useState } from 'react';
import {
  FAIR_PLAY_CONFIG,
  GOAL_CATEGORIES,
  GOAL_DIFFICULTIES,
  GOAL_RECURRENCES,
  GOAL_TIMEFRAMES,
  calculateGoalRewards,
  getGoalMinWaitMs,
} from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { shareStoryCard } from '../lib/shareCard.js';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import HoldFinishButton from './HoldFinishButton.jsx';

const DELETE_GRACE_MS = 15 * 60 * 1000;

function parseDbMs(raw) {
  if (!raw) return 0;
  const s = String(raw).trim();
  const ms = Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
  return Number.isNaN(ms) ? 0 : ms;
}

function getRemainingGraceMinutes(goal) {
  if (!goal || goal.status !== 'active' || !goal.created_at) return 0;
  const elapsed = Date.now() - parseDbMs(goal.created_at);
  if (!Number.isFinite(elapsed) || elapsed >= DELETE_GRACE_MS) return 0;
  return Math.max(1, Math.ceil((DELETE_GRACE_MS - elapsed) / 60000));
}

function getRemainingMaturationMinutes(goal, user) {
  if (!goal || goal.status !== 'active' || !goal.created_at) return 0;
  if (!user || Number(user.goalsCompleted || 0) === 0) return 0; // First-win welcome goal has no wait!
  const minMs = getGoalMinWaitMs(goal.difficulty);
  const elapsed = Date.now() - parseDbMs(goal.created_at);
  if (!Number.isFinite(elapsed) || elapsed >= minMs) return 0;
  return Math.max(1, Math.ceil((minMs - elapsed) / 60000));
}

function formatCountdown(isoDate, t) {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  if (diffMs <= 0) return t.expiredNow;
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return t.countdownDaysHours(days, hours);
  if (hours > 0) return t.countdownHoursMins(hours, mins);
  return t.countdownMins(mins);
}

export default function DashboardGoals({
  user,
  goals,
  dailyEconomy = null,
  onDailyEconomyUpdated,
  openCreateSignal = 0,
  onGoalsChanged,
  onUserUpdated,
  onNotify,
  onGoalActionFx,
  onStartFocus,
}) {
  const {
    lang,
    t,
    translateError,
    formatDowngrade,
    localizeCategory,
    localizeDifficulty,
    localizeTimeframe,
  } = useI18n();
  const isMobile = useIsMobile();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('studio');
  const [difficulty, setDifficulty] = useState('medium');
  const [timeframe, setTimeframe] = useState('today');
  const [recurrence, setRecurrence] = useState('none');
  const [customDueAt, setCustomDueAt] = useState('');
  const [filterStatus, setFilterStatus] = useState('active');
  const [filterTimeframe, setFilterTimeframe] = useState('all');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [showCreateSheet, setShowCreateSheet] = useState(false);

  useEffect(() => {
    if (openCreateSignal > 0 && isMobile) {
      setShowCreateSheet(true);
    }
  }, [openCreateSignal, isMobile]);

  const previewReward = useMemo(
    () => calculateGoalRewards(difficulty, timeframe),
    [difficulty, timeframe]
  );

  const filteredGoals = useMemo(() => {
    return goals.filter((g) => {
      if (filterStatus === 'active' && g.status !== 'active') return false;
      if (filterStatus === 'completed' && g.status !== 'completed') return false;
      if (filterStatus === 'failed' && g.status !== 'failed' && g.status !== 'expired') return false;
      if (filterTimeframe !== 'all' && g.timeframe !== filterTimeframe) return false;
      return true;
    });
  }, [goals, filterStatus, filterTimeframe]);

  const activeCount = goals.filter((g) => g.status === 'active').length;

  const applyPreset = (preset) => {
    sfx.click();
    triggerHaptic(12);
    setTitle(preset.title);
    setCategory(preset.category);
    setDifficulty(preset.difficulty);
    setTimeframe(preset.timeframe);
  };

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiRequest('/goals', {
        method: 'POST',
        body: {
          title,
          description,
          category,
          difficulty,
          timeframe,
          recurrence,
          customDueAt: timeframe === 'custom' ? customDueAt : null,
          tzOffsetMin: new Date().getTimezoneOffset(),
        },
      });
      sfx.coin();
      triggerHaptic(18);
      setTitle('');
      setDescription('');
      setRecurrence('none');
      setShowCreateSheet(false);
      onGoalsChanged([res.goal, ...goals]);
      onNotify({
        tone: 'cyan',
        title: t.goalAcceptedTitle,
        body: t.goalAcceptedBody(res.goal.title, res.goal.reward_points),
      });
    } catch (err) {
      sfx.downgrade();
      onNotify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRepeatToday = async (goal) => {
    setBusyId(goal.id);
    try {
      const res = await apiRequest('/goals', {
        method: 'POST',
        body: {
          title: goal.title,
          description: goal.description || '',
          category: goal.category,
          difficulty: goal.difficulty,
          timeframe: 'today',
          tzOffsetMin: new Date().getTimezoneOffset(),
        },
      });
      sfx.coin();
      triggerHaptic(16);
      setFilterStatus('active');
      onGoalsChanged([res.goal, ...goals]);
      onNotify({
        tone: 'cyan',
        title: t.goalAcceptedTitle,
        body: t.goalAcceptedBody(res.goal.title, res.goal.reward_points),
      });
    } catch (err) {
      onNotify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const handleComplete = async (goal) => {
    setBusyId(goal.id);
    try {
      const res = await apiRequest(`/goals/${goal.id}/complete`, {
        method: 'POST',
        body: { tzOffsetMin: new Date().getTimezoneOffset() },
      });
      sfx.goalComplete();
      triggerHaptic(28);
      onUserUpdated(res.user);
      onGoalsChanged(goals.map((g) => (g.id === goal.id ? res.goal : g)));
      if (res.dailyEconomy && onDailyEconomyUpdated) onDailyEconomyUpdated(res.dailyEconomy);
      const shieldTag = res.shieldEarned ? ` • ${t.mShieldEarnedNote}` : '';
      const fpTag = res.fairPlayCapped
        ? ` • ${t.mFairPlayCappedBadge}`
        : res.fairPlayFatigue
          ? ` • ${t.mFairPlayFatigueBadge}`
          : '';
      if (onGoalActionFx) {
        onGoalActionFx({
          kind: 'complete',
          banner: t.goalCompletedTitle,
          deltaText: `+${res.earnedPoints} KP • 🔥 STREAK ${res.user.streak}${shieldTag}${fpTag}`,
          subText: goal.title,
        });
      } else {
        onNotify({
          tone: 'green',
          title: t.goalCompletedTitle,
          body: `${t.goalCompletedBody(goal.title, res.earnedPoints, res.earnedXp, res.user.streak)}${fpTag}`,
        });
      }
    } catch (err) {
      onNotify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const handleFail = async (goal, reason = 'failed') => {
    setBusyId(goal.id);
    try {
      const res = await apiRequest(`/goals/${goal.id}/fail`, {
        method: 'POST',
        body: { reason },
      });
      sfx.downgrade();
      triggerHaptic(40);
      onUserUpdated(res.user);
      onGoalsChanged(goals.map((g) => (g.id === goal.id ? res.goal : g)));

      const rep = res.penaltyReport;
      if (onGoalActionFx) {
        onGoalActionFx({
          kind: 'fail',
          banner: rep.downgrades.length > 0 ? t.goalDowngradeTitle : t.goalFailedTitle,
          deltaText: `-${rep.penaltyPoints} KP`,
          subText:
            rep.downgrades.length > 0
              ? rep.downgrades.map((d) => formatDowngrade(d)).join(', ')
              : goal.title,
        });
      } else if (rep.downgrades.length > 0) {
        onNotify({
          tone: 'red',
          title: t.goalDowngradeTitle,
          body: t.goalDowngradeBody(
            rep.penaltyPoints,
            rep.downgrades.map((d) => formatDowngrade(d)).join(', ')
          ),
        });
      } else {
        onNotify({
          tone: 'red',
          title: reason === 'expired' ? t.goalExpiredTitle : t.goalFailedTitle,
          body: t.goalFailedBody(rep.penaltyPoints),
        });
      }
    } catch (err) {
      onNotify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteGoal = async (goal) => {
    setBusyId(goal.id);
    try {
      await apiRequest(`/goals/${goal.id}`, { method: 'DELETE' });
      sfx.click();
      triggerHaptic(12);
      onGoalsChanged(goals.filter((g) => g.id !== goal.id));
      onNotify({ tone: 'cyan', title: t.mGoalDeletedTitle, body: t.mGoalDeletedBody });
    } catch (err) {
      sfx.downgrade();
      onNotify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const handleShareGoalCard = async (goal) => {
    sfx.click();
    triggerHaptic(14);
    try {
      const res = await shareStoryCard({
        kind: 'goal',
        user,
        headline: '⚡ MISSION COMPLETE!',
        subheadline: goal.title,
        badges: [
          { label: 'REWARD', value: `+${goal.reward_points} KP`, color: '#39ff14' },
          { label: 'STREAK', value: `🔥 ${user.streak}`, color: '#ffd000' },
          { label: 'POWER', value: `⚡ ${user.stats.powerLevel}`, color: '#00f0ff' },
        ],
        lang,
      });
      if (res.method === 'download') {
        onNotify({ tone: 'cyan', title: t.mStorySavedTitle, body: t.mStorySavedBody });
      }
    } catch (err) {
      onNotify({ tone: 'red', title: t.errorTitle, body: err.message });
    }
  };

  const handleCheckExpired = async () => {
    try {
      const res = await apiRequest('/goals/check-expired', { method: 'POST', body: {} });
      onGoalsChanged(res.goals);
      onUserUpdated(res.user);
      if (res.expiredReports.length > 0) {
        sfx.downgrade();
        const totalLost = res.expiredReports.reduce((s, r) => s + r.penaltyPoints, 0);
        const allDowngrades = res.expiredReports.flatMap((r) => r.downgrades);
        onNotify({
          tone: 'red',
          title: t.checkExpiredFoundTitle(res.expiredReports.length),
          body:
            allDowngrades.length > 0
              ? t.checkExpiredDowngradeBody(
                  totalLost,
                  allDowngrades.map((d) => formatDowngrade(d)).join(', ')
                )
              : t.checkExpiredPenaltyBody(totalLost),
        });
      } else {
        sfx.click();
        onNotify({
          tone: 'cyan',
          title: t.checkExpiredOkTitle,
          body: t.checkExpiredOkBody,
        });
      }
    } catch (err) {
      onNotify({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    }
  };

  const renderCreateForm = (compact = false) => (
    <form onSubmit={handleCreateGoal}>
      {/* 1-Tap Quick Presets Strip */}
      <div style={{ marginBottom: compact ? 8 : 11 }}>
        <div style={{ fontSize: '0.6rem', color: 'var(--neon-gold)', marginBottom: 4 }} className="font-arcade">
          {t.mQuickPresetsLabel}
        </div>
        <div className="m-preset-strip">
          {(t.mQuickPresets || []).map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="m-preset-chip"
              onClick={() => applyPreset(preset)}
            >
              {preset.icon} {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: compact ? 7 : 11 }}>
        <label style={{ display: 'block', fontSize: '0.64rem', color: '#cbd5e1', marginBottom: 3 }}>
          {t.goalTitleLabel}
        </label>
        <input
          className="arcade-input"
          style={compact ? { padding: '7px 9px', fontSize: '0.78rem' } : undefined}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t.goalTitlePlaceholder}
          required
          maxLength={120}
        />
      </div>

      <div style={{ marginBottom: compact ? 7 : 11 }}>
        <label style={{ display: 'block', fontSize: '0.64rem', color: '#cbd5e1', marginBottom: 3 }}>
          {t.goalDescLabel}
        </label>
        {compact ? (
          <input
            className="arcade-input"
            style={{ padding: '7px 9px', fontSize: '0.76rem' }}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.goalDescPlaceholder}
            maxLength={400}
          />
        ) : (
          <textarea
            className="arcade-textarea"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.goalDescPlaceholder}
            maxLength={400}
          />
        )}
      </div>

      <div style={{ marginBottom: compact ? 7 : 11 }}>
        <label style={{ display: 'block', fontSize: '0.64rem', color: '#cbd5e1', marginBottom: 4 }}>
          {t.categoryLabel}
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {Object.values(GOAL_CATEGORIES).map((rawCat) => {
            const c = localizeCategory(rawCat);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  sfx.click();
                  setCategory(c.id);
                }}
                style={{
                  fontFamily: 'var(--font-pixel)',
                  fontSize: '0.64rem',
                  padding: '5px 8px',
                  cursor: 'pointer',
                  background: category === c.id ? `${c.color}28` : '#090514',
                  border: `2px solid ${category === c.id ? c.color : '#2f1f54'}`,
                  color: category === c.id ? c.color : '#94a3b8',
                }}
              >
                {c.icon} {c.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginBottom: compact ? 7 : 11 }}>
        <label style={{ display: 'block', fontSize: '0.64rem', color: '#cbd5e1', marginBottom: 4 }}>
          {t.timeframeLabel}
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(3, 1fr)' : '1fr 1fr', gap: 5 }}>
          {Object.values(GOAL_TIMEFRAMES).map((rawTf) => {
            const tf = localizeTimeframe(rawTf);
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => {
                  sfx.click();
                  setTimeframe(tf.id);
                }}
                style={{
                  fontFamily: 'var(--font-pixel)',
                  fontSize: '0.62rem',
                  padding: '5px 7px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: timeframe === tf.id ? 'rgba(0, 240, 255, 0.16)' : '#090514',
                  border: `2px solid ${timeframe === tf.id ? '#00f0ff' : '#2f1f54'}`,
                  color: timeframe === tf.id ? '#00f0ff' : '#94a3b8',
                }}
              >
                <div>{tf.label}</div>
                <div style={{ fontSize: '0.54rem', opacity: 0.8 }}>
                  {tf.multiplier > 1 ? `x${tf.multiplier} KP` : tf.short}
                </div>
              </button>
            );
          })}
        </div>
        {timeframe === 'custom' && (
          <input
            type="datetime-local"
            className="arcade-input"
            style={{ marginTop: 6 }}
            value={customDueAt}
            onChange={(e) => setCustomDueAt(e.target.value)}
            required
          />
        )}
      </div>

      <div style={{ marginBottom: compact ? 7 : 11 }}>
        <label style={{ display: 'block', fontSize: '0.64rem', color: '#cbd5e1', marginBottom: 4 }}>
          {t.mRecurrenceLabel}
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
          {Object.values(GOAL_RECURRENCES).map((rec) => (
            <button
              key={rec.id}
              type="button"
              onClick={() => {
                sfx.click();
                setRecurrence(rec.id);
              }}
              style={{
                fontFamily: 'var(--font-pixel)',
                fontSize: compact ? '0.5rem' : '0.58rem',
                padding: '5px 4px',
                cursor: 'pointer',
                background: recurrence === rec.id ? 'rgba(57, 255, 20, 0.16)' : '#090514',
                border: `2px solid ${recurrence === rec.id ? '#39ff14' : '#2f1f54'}`,
                color: recurrence === rec.id ? '#39ff14' : '#94a3b8',
              }}
            >
              {lang === 'en' ? rec.enLabel : rec.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: compact ? 8 : 14 }}>
        <label style={{ display: 'block', fontSize: '0.64rem', color: '#cbd5e1', marginBottom: 4 }}>
          {t.difficultyLabel}
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(4, 1fr)' : '1fr 1fr', gap: 5 }}>
          {Object.values(GOAL_DIFFICULTIES).map((rawDiff) => {
            const d = localizeDifficulty(rawDiff);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  sfx.click();
                  setDifficulty(d.id);
                }}
                style={{
                  fontFamily: 'var(--font-arcade)',
                  fontSize: compact ? '0.46rem' : '0.56rem',
                  padding: compact ? '7px 3px' : '8px 6px',
                  cursor: 'pointer',
                  background: difficulty === d.id ? `${d.color}2a` : '#090514',
                  border: `2px solid ${difficulty === d.id ? d.color : '#2f1f54'}`,
                  color: difficulty === d.id ? d.color : '#94a3b8',
                }}
              >
                {d.label}
                <div style={{ fontSize: compact ? '0.44rem' : '0.52rem', marginTop: 3, opacity: 0.85 }}>
                  +{d.basePoints}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          background: '#080412',
          border: '2px solid #36235e',
          padding: compact ? '6px 9px' : '8px 10px',
          marginBottom: compact ? 9 : 12,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          alignItems: 'center',
          gap: 6,
          fontSize: '0.66rem',
        }}
      >
        <div>
          <div className="glow-green">{t.rewardLabel(previewReward.points)}</div>
          <div style={{ color: '#94a3b8', fontSize: '0.58rem' }}>{t.xpStreakHint(previewReward.xp)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="glow-red">{t.ifFailLabel(previewReward.penalty)}</div>
          <div style={{ color: '#fca5a5', fontSize: '0.56rem' }}>
            {user.points < previewReward.penalty ? t.downgradeRiskWarn : t.coveredByReserve}
          </div>
        </div>
      </div>

      <button type="submit" className="btn-arcade btn-gold" disabled={submitting} style={{ width: '100%' }}>
        {submitting ? t.savingBtn : t.addGoalBtn}
      </button>
    </form>
  );

  const kpToday = Number(dailyEconomy?.kpEarnedToday || 0);
  const fullCap = Number(dailyEconomy?.fullCap || FAIR_PLAY_CONFIG.dailyFullKpCap);
  const capPct = Math.min(100, Math.round((kpToday / Math.max(1, fullCap)) * 100));
  const fpColor = dailyEconomy?.cappedOut ? '#ff1e3c' : dailyEconomy?.inFatigue ? '#ffd000' : '#39ff14';

  const renderFairPlayBar = (compact = false) => (
    <div
      style={{
        background: '#080412',
        border: `1px solid ${fpColor}66`,
        padding: compact ? '5px 8px' : '8px 11px',
        marginBottom: compact ? 0 : 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span className="font-arcade" style={{ fontSize: compact ? '0.42rem' : '0.52rem', color: fpColor }}>
          {t.mFairPlayEnergyLabel(kpToday, fullCap)}
        </span>
        {dailyEconomy?.cappedOut ? (
          <span className="pixel-badge" style={{ color: '#ff1e3c', fontSize: '0.4rem', padding: '1px 5px' }}>
            {t.mFairPlayCappedBadge}
          </span>
        ) : dailyEconomy?.inFatigue ? (
          <span className="pixel-badge" style={{ color: '#ffd000', fontSize: '0.4rem', padding: '1px 5px' }}>
            {t.mFairPlayFatigueBadge}
          </span>
        ) : (
          <span style={{ fontSize: compact ? '0.52rem' : '0.6rem', color: '#94a3b8' }}>
            {t.mHonorLabel(user.honorScore ?? 100)}
          </span>
        )}
      </div>
      <div className="stat-bar-track" style={{ height: compact ? 5 : 6, marginTop: 4 }}>
        <div className="stat-bar-fill" style={{ width: `${capPct}%`, background: fpColor }} />
      </div>
      {!compact && (
        <div style={{ fontSize: '0.58rem', color: '#94a3b8', marginTop: 4 }}>{t.mFairPlayHint}</div>
      )}
    </div>
  );

  // =========================================================================
  // MOBILE NATIVE QUEST DECK + HOLD-TO-FINISH + REPEAT TODAY + "+" SHEET
  // =========================================================================
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, position: 'relative' }}>
        <div className="m-seg-bar" style={{ gridTemplateColumns: '1fr', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: '0.64rem', color: '#cbd5e1' }}>
              <span className="font-arcade glow-gold" style={{ fontSize: '0.56rem' }}>
                QUESTS ({activeCount})
              </span>{' '}
              • <span className="glow-red">DOWNGRADE &lt; {user.points} KP</span>
            </div>
            <button
              type="button"
              className="btn-arcade btn-sm"
              style={{ padding: '4px 8px', fontSize: '0.48rem' }}
              onClick={handleCheckExpired}
            >
              ⏱ CHECK
            </button>
          </div>

          {renderFairPlayBar(true)}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
            {[
              ['active', t.filterActive],
              ['completed', t.filterCompleted],
              ['failed', t.badgeFailed],
              ['all', t.filterAll],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`m-seg-btn ${filterStatus === key ? 'active-pink' : ''}`}
                style={{ padding: '6px 3px', fontSize: '0.48rem' }}
                onClick={() => {
                  sfx.click();
                  setFilterStatus(key);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="m-scroll-area" style={{ paddingBottom: 74 }}>
          {filteredGoals.length === 0 ? (
            <div
              className="arcade-panel"
              style={{
                textAlign: 'center',
                padding: '30px 14px',
                borderStyle: 'dashed',
                marginTop: 12,
              }}
            >
              <div className="font-arcade glow-cyan" style={{ fontSize: '0.64rem', marginBottom: 8 }}>
                {t.noMissionsTitle}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 14 }}>
                {t.freeModeNote}
              </div>
              <button
                type="button"
                className="btn-arcade btn-gold btn-sm"
                onClick={() => {
                  sfx.click();
                  setShowCreateSheet(true);
                }}
              >
                {t.newGoalTitle}
              </button>
            </div>
          ) : (
            filteredGoals.map((goal) => {
              const cat = localizeCategory(GOAL_CATEGORIES[goal.category] || GOAL_CATEGORIES.personale);
              const diff = localizeDifficulty(GOAL_DIFFICULTIES[goal.difficulty] || GOAL_DIFFICULTIES.medium);
              const tf = localizeTimeframe(GOAL_TIMEFRAMES[goal.timeframe] || GOAL_TIMEFRAMES.today);
              const isBusy = busyId === goal.id;
              const risksDowngrade = goal.status === 'active' && user.points < goal.penalty_points;
              const graceMins = getRemainingGraceMinutes(goal);
              const waitMins = getRemainingMaturationMinutes(goal, user);

              return (
                <div key={goal.id} className={`goal-card ${goal.status}`} style={{ padding: 11, marginBottom: 9 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', marginBottom: 6 }}>
                    <span className="pixel-badge" style={{ color: cat.color, fontSize: '0.46rem', padding: '2px 6px' }}>
                      {cat.icon} {cat.label}
                    </span>
                    <span className="pixel-badge" style={{ color: diff.color, fontSize: '0.46rem', padding: '2px 6px' }}>
                      {diff.label}
                    </span>
                    <span className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.46rem', padding: '2px 6px' }}>
                      {tf.label}
                    </span>
                    {goal.recurrence && goal.recurrence !== 'none' && (
                      <span className="pixel-badge" style={{ color: '#39ff14', fontSize: '0.44rem', padding: '2px 5px' }}>
                        {GOAL_RECURRENCES[goal.recurrence]?.short || '🔁'}
                      </span>
                    )}
                    {goal.status === 'active' && graceMins === 0 && (
                      <span className="pixel-badge" style={{ color: '#c084fc', fontSize: '0.42rem', padding: '2px 5px' }}>
                        {t.mGoalLockBadge}
                      </span>
                    )}
                    {goal.status === 'active' && waitMins > 0 && (
                      <span className="pixel-badge" style={{ color: '#ffd000', fontSize: '0.42rem', padding: '2px 5px' }}>
                        {t.mFairPlayWaitBadge(waitMins)}
                      </span>
                    )}
                    {goal.status === 'completed' && goal.focus_verified > 0 && (
                      <span className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.42rem', padding: '2px 5px' }}>
                        {t.mFairPlayVerifiedBadge}
                      </span>
                    )}
                    {goal.status === 'active' && (
                      <span style={{ marginLeft: 'auto', fontSize: '0.62rem', color: '#ffd000' }}>
                        ⏱ {formatCountdown(goal.due_at, t)}
                      </span>
                    )}
                    {goal.status === 'completed' && (
                      <span className="pixel-badge" style={{ marginLeft: 'auto', color: '#39ff14', fontSize: '0.46rem' }}>
                        {t.badgeCompleted}
                      </span>
                    )}
                    {(goal.status === 'failed' || goal.status === 'expired') && (
                      <span className="pixel-badge" style={{ marginLeft: 'auto', color: '#ff1e3c', fontSize: '0.46rem' }}>
                        ✕ {goal.status === 'expired' ? t.badgeExpired : t.badgeFailed}
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#fff', marginBottom: 3 }}>
                    {goal.title}
                  </div>
                  {goal.description && (
                    <div style={{ fontSize: '0.7rem', color: '#c4b5fd', marginBottom: 6 }}>{goal.description}</div>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: '0.68rem', marginBottom: 8 }}>
                    <span className="glow-green">+{goal.reward_points} KP</span>
                    <span className="glow-red">-{goal.penalty_points} KP</span>
                    {risksDowngrade && (
                      <span className="glow-red blink" style={{ fontWeight: 700 }}>
                        {t.failEqualsDowngrade}
                      </span>
                    )}
                  </div>

                  {goal.status === 'active' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1.55fr 1fr', gap: 7 }}>
                        <HoldFinishButton
                          label={t.mHoldToFinish}
                          chargingLabel={t.mHoldCharging}
                          disabled={isBusy}
                          onComplete={() => handleComplete(goal)}
                          style={{ padding: '10px 6px', fontSize: '0.52rem' }}
                        />
                        <button
                          type="button"
                          className="btn-arcade btn-red btn-sm"
                          style={{ padding: '10px 6px', fontSize: '0.52rem' }}
                          disabled={isBusy}
                          onClick={() => handleFail(goal, 'failed')}
                        >
                          {t.failBtn(goal.penalty_points)}
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {onStartFocus && (
                          <button
                            type="button"
                            className="btn-arcade btn-sm"
                            style={{ flex: 1, padding: '7px 6px', fontSize: '0.48rem', borderColor: '#00f0ff', color: '#00f0ff' }}
                            disabled={isBusy}
                            onClick={() => {
                              sfx.click();
                              onStartFocus(goal);
                            }}
                          >
                            {t.mFocusBtn} (+20% KP)
                          </button>
                        )}
                        {graceMins > 0 && (
                          <button
                            type="button"
                            className="btn-arcade btn-sm"
                            style={{ padding: '7px 8px', fontSize: '0.46rem', color: '#94a3b8' }}
                            disabled={isBusy}
                            onClick={() => handleDeleteGoal(goal)}
                          >
                            {t.mGoalDeleteGraceBtn(graceMins)}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-arcade btn-sm"
                        style={{ flex: 1, padding: '7px 8px', fontSize: '0.5rem' }}
                        disabled={isBusy}
                        onClick={() => handleRepeatToday(goal)}
                      >
                        {t.mRepeatTodayBtn}
                      </button>
                      {goal.status === 'active' && waitMins > 0 && (
                        <span className="pixel-badge" style={{ color: '#ffd000' }}>
                          {t.mFairPlayWaitBadge(waitMins)}
                        </span>
                      )}
                      {goal.status === 'completed' && goal.focus_verified > 0 && (
                        <span className="pixel-badge" style={{ color: '#00f0ff' }}>
                          {t.mFairPlayVerifiedBadge}
                        </span>
                      )}
                      {goal.status === 'completed' && (
                        <button
                          type="button"
                          className="btn-arcade btn-gold btn-sm"
                          style={{ padding: '7px 10px', fontSize: '0.48rem' }}
                          onClick={() => handleShareGoalCard(goal)}
                        >
                          📤 {t.mStoryBtnShort}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <button
          type="button"
          className="m-fab"
          onClick={() => {
            sfx.click();
            triggerHaptic(14);
            setShowCreateSheet(true);
          }}
        >
          {t.mNewGoalFab}
        </button>

        {showCreateSheet && (
          <div className="modal-backdrop" onClick={() => setShowCreateSheet(false)}>
            <div className="modal-box arcade-panel arcade-panel-cyan" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.68rem' }}>
                  {t.newGoalTitle}
                </div>
                <button
                  type="button"
                  className="btn-arcade btn-red btn-sm"
                  onClick={() => setShowCreateSheet(false)}
                >
                  {t.close}
                </button>
              </div>
              {renderCreateForm(true)}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // DESKTOP GOALS DASHBOARD (> 860px) — 100% Preserved + Presets & Repeat
  // =========================================================================
  return (
    <div className="grid-sidebar">
      <div className="arcade-panel arcade-panel-cyan" style={{ padding: 18 }}>
        <div className="font-arcade glow-cyan" style={{ fontSize: '0.76rem', marginBottom: 6 }}>
          {t.newGoalTitle}
        </div>
        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 12 }}>
          {t.freeModeNote}
        </div>
        {renderCreateForm(false)}
      </div>

      <div className="arcade-panel" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.82rem' }}>
              {t.questLogHeader(activeCount)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
              {t.reserveLinePre} <span className="glow-gold">{user.points} KP</span> {t.reserveLineMid}{' '}
              <span className="glow-red">DOWNGRADE</span> {t.reserveLineEnd}
            </div>
          </div>
          <button type="button" className="btn-arcade btn-sm" onClick={handleCheckExpired}>
            {t.checkDeadlinesBtn}
          </button>
        </div>

        {renderFairPlayBar(false)}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {[
            ['active', t.filterActive],
            ['completed', t.filterCompleted],
            ['failed', t.filterFailed],
            ['all', t.filterAll],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn-arcade btn-sm ${filterStatus === key ? 'btn-pink' : ''}`}
              onClick={() => {
                sfx.click();
                setFilterStatus(key);
              }}
            >
              {label}
            </button>
          ))}

          <select
            className="arcade-select"
            style={{ width: 'auto', padding: '5px 10px', fontSize: '0.7rem', marginLeft: 'auto' }}
            value={filterTimeframe}
            onChange={(e) => setFilterTimeframe(e.target.value)}
          >
            <option value="all">{t.allTimeframes}</option>
            {Object.values(GOAL_TIMEFRAMES).map((rawTf) => {
              const tf = localizeTimeframe(rawTf);
              return (
                <option key={tf.id} value={tf.id}>
                  {tf.label}
                </option>
              );
            })}
          </select>
        </div>

        {filteredGoals.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '44px 20px',
              border: '2px dashed #36235e',
              color: '#94a3b8',
            }}
          >
            <div className="font-arcade" style={{ fontSize: '0.75rem', marginBottom: 8 }}>
              {t.noMissionsTitle}
            </div>
            <div className="font-crt">{t.noMissionsBody}</div>
          </div>
        ) : (
          filteredGoals.map((goal) => {
            const cat = localizeCategory(GOAL_CATEGORIES[goal.category] || GOAL_CATEGORIES.personale);
            const diff = localizeDifficulty(GOAL_DIFFICULTIES[goal.difficulty] || GOAL_DIFFICULTIES.medium);
            const tf = localizeTimeframe(GOAL_TIMEFRAMES[goal.timeframe] || GOAL_TIMEFRAMES.today);
            const isBusy = busyId === goal.id;
            const risksDowngrade = goal.status === 'active' && user.points < goal.penalty_points;
            const waitMins = getRemainingMaturationMinutes(goal, user);

            return (
              <div key={goal.id} className={`goal-card ${goal.status}`}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      <span className="pixel-badge" style={{ color: cat.color }}>
                        {cat.icon} {cat.label}
                      </span>
                      <span className="pixel-badge" style={{ color: diff.color }}>
                        {diff.label}
                      </span>
                      <span className="pixel-badge" style={{ color: '#00f0ff' }}>
                        {tf.label}
                      </span>
                      {goal.recurrence && goal.recurrence !== 'none' && (
                        <span className="pixel-badge" style={{ color: '#39ff14' }}>
                          {GOAL_RECURRENCES[goal.recurrence]?.short || '🔁'}
                        </span>
                      )}
                      {goal.status === 'active' && waitMins > 0 && (
                        <span className="pixel-badge" style={{ color: '#ffd000' }}>
                          {t.mFairPlayWaitBadge(waitMins)}
                        </span>
                      )}
                      {goal.status === 'completed' && goal.focus_verified > 0 && (
                        <span className="pixel-badge" style={{ color: '#00f0ff' }}>
                          {t.mFairPlayVerifiedBadge}
                        </span>
                      )}
                      {goal.status === 'completed' && (
                        <span className="pixel-badge" style={{ color: '#39ff14' }}>
                          {t.badgeCompleted}
                        </span>
                      )}
                      {(goal.status === 'failed' || goal.status === 'expired') && (
                        <span className="pixel-badge" style={{ color: '#ff1e3c' }}>
                          ✕ {goal.status === 'expired' ? t.badgeExpired : t.badgeFailed}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#fff', marginBottom: 4 }}>
                      {goal.title}
                    </div>
                    {goal.description && (
                      <div className="font-crt" style={{ color: '#c4b5fd', marginBottom: 6 }}>
                        {goal.description}
                      </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: '0.72rem', marginTop: 6 }}>
                      <span className="glow-green">+{goal.reward_points} KP</span>
                      <span style={{ color: '#c084fc' }}>+{goal.reward_xp} XP</span>
                      <span className="glow-red">{t.penaltyPrefix(goal.penalty_points)}</span>
                      {goal.status === 'active' && (
                        <span style={{ color: '#ffd000' }}>⏱ {formatCountdown(goal.due_at, t)}</span>
                      )}
                      {risksDowngrade && (
                        <span className="glow-red blink" style={{ fontWeight: 700 }}>
                          {t.failEqualsDowngrade}
                        </span>
                      )}
                    </div>
                  </div>

                  {goal.status === 'active' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 162 }}>
                      <button
                        type="button"
                        className="btn-arcade btn-green btn-sm"
                        disabled={isBusy}
                        onClick={() => handleComplete(goal)}
                      >
                        {t.completeBtn}
                      </button>
                      {onStartFocus && (
                        <button
                          type="button"
                          className="btn-arcade btn-sm"
                          style={{ borderColor: '#00f0ff', color: '#00f0ff' }}
                          disabled={isBusy}
                          onClick={() => {
                            sfx.click();
                            onStartFocus(goal);
                          }}
                        >
                          {t.mFocusBtn} (+20%)
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-arcade btn-red btn-sm"
                        disabled={isBusy}
                        onClick={() => handleFail(goal, 'failed')}
                        title={t.failBtnTitle}
                      >
                        {t.failBtn(goal.penalty_points)}
                      </button>
                      {getRemainingGraceMinutes(goal) > 0 ? (
                        <button
                          type="button"
                          className="btn-arcade btn-sm"
                          style={{ fontSize: '0.5rem', color: '#94a3b8' }}
                          disabled={isBusy}
                          onClick={() => handleDeleteGoal(goal)}
                        >
                          {t.mGoalDeleteGraceBtn(getRemainingGraceMinutes(goal))}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.56rem', color: '#c084fc', textAlign: 'center' }}>
                          {t.mGoalLockBadge}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-arcade btn-sm"
                        disabled={isBusy}
                        onClick={() => handleRepeatToday(goal)}
                      >
                        {t.mRepeatTodayBtn}
                      </button>
                      {goal.status === 'active' && waitMins > 0 && (
                        <span className="pixel-badge" style={{ color: '#ffd000' }}>
                          {t.mFairPlayWaitBadge(waitMins)}
                        </span>
                      )}
                      {goal.status === 'completed' && goal.focus_verified > 0 && (
                        <span className="pixel-badge" style={{ color: '#00f0ff' }}>
                          {t.mFairPlayVerifiedBadge}
                        </span>
                      )}
                      {goal.status === 'completed' && (
                        <button
                          type="button"
                          className="btn-arcade btn-gold btn-sm"
                          onClick={() => handleShareGoalCard(goal)}
                        >
                          📤 {t.mStoryBtnShort}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
