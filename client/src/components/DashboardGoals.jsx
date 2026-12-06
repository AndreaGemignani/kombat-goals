import React, { useMemo, useState } from 'react';
import {
  GOAL_CATEGORIES,
  GOAL_DIFFICULTIES,
  GOAL_TIMEFRAMES,
  calculateGoalRewards,
} from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { sfx } from '../lib/sound.js';

function formatCountdown(isoDate) {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  if (diffMs <= 0) return 'SCADUTO!';
  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}g ${hours}h rimasti`;
  if (hours > 0) return `${hours}h ${mins}m rimasti`;
  return `${mins}m rimasti`;
}

export default function DashboardGoals({ user, goals, onGoalsChanged, onUserUpdated, onNotify }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('studio');
  const [difficulty, setDifficulty] = useState('medium');
  const [timeframe, setTimeframe] = useState('today');
  const [customDueAt, setCustomDueAt] = useState('');
  const [filterStatus, setFilterStatus] = useState('active'); // active | completed | failed | all
  const [filterTimeframe, setFilterTimeframe] = useState('all');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);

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
          customDueAt: timeframe === 'custom' ? customDueAt : null,
        },
      });
      sfx.coin();
      setTitle('');
      setDescription('');
      onGoalsChanged([res.goal, ...goals]);
      onNotify({
        tone: 'cyan',
        title: 'NUOVA MISSIONE ACCETTATA!',
        body: `"${res.goal.title}" (+${res.goal.reward_points} KP al completamento)`,
      });
    } catch (err) {
      sfx.downgrade();
      onNotify({ tone: 'red', title: 'ERRORE', body: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleComplete = async (goal) => {
    setBusyId(goal.id);
    try {
      const res = await apiRequest(`/goals/${goal.id}/complete`, { method: 'POST' });
      sfx.goalComplete();
      onUserUpdated(res.user);
      onGoalsChanged(goals.map((g) => (g.id === goal.id ? res.goal : g)));
      onNotify({
        tone: 'green',
        title: 'FLAWLESS DISCIPLINE!',
        body: `Completato "${goal.title}" → +${res.earnedPoints} KP, +${res.earnedXp} XP! Streak: ${res.user.streak}🔥`,
      });
    } catch (err) {
      onNotify({ tone: 'red', title: 'ERRORE', body: err.message });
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
      onUserUpdated(res.user);
      onGoalsChanged(goals.map((g) => (g.id === goal.id ? res.goal : g)));

      const rep = res.penaltyReport;
      if (rep.downgrades.length > 0) {
        onNotify({
          tone: 'red',
          title: '⚠ DISCIPLINE BROKEN — DOWNGRADE!',
          body: `-${rep.penaltyPoints} KP! Il tuo guerriero ha subito un downgrade: ${rep.downgrades
            .map((d) => d.label)
            .join(', ')}`,
        });
      } else {
        onNotify({
          tone: 'red',
          title: reason === 'expired' ? 'TEMPO SCADUTO!' : 'MISSIONE FALLITA!',
          body: `-${rep.penaltyPoints} KP e streak azzerata. Tieni alta la guardia!`,
        });
      }
    } catch (err) {
      onNotify({ tone: 'red', title: 'ERRORE', body: err.message });
    } finally {
      setBusyId(null);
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
          title: `${res.expiredReports.length} OBIETTIVI SCADUTI!`,
          body:
            allDowngrades.length > 0
              ? `-${totalLost} KP • DOWNGRADE: ${allDowngrades.map((d) => d.label).join(', ')}`
              : `-${totalLost} KP applicati per obiettivi non completati in tempo.`,
        });
      } else {
        sfx.click();
        onNotify({
          tone: 'cyan',
          title: 'TUTTO IN REGOLA',
          body: 'Nessun obiettivo scaduto! Continua a spingere!',
        });
      }
    } catch (err) {
      onNotify({ tone: 'red', title: 'ERRORE', body: err.message });
    }
  };

  return (
    <div className="grid-sidebar">
      {/* Left: Create Goal Form */}
      <div className="arcade-panel arcade-panel-cyan" style={{ padding: 18 }}>
        <div className="font-arcade glow-cyan" style={{ fontSize: '0.76rem', marginBottom: 6 }}>
          + NUOVO OBIETTIVO
        </div>
        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 14 }}>
          Modalità Prototipo Libera (nessun filtro su obiettivi brevi/semplici)
        </div>

        <form onSubmit={handleCreateGoal}>
          <div style={{ marginBottom: 11 }}>
            <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 4 }}>
              TITOLO OBIETTIVO *
            </label>
            <input
              className="arcade-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="es. Studiare 2h Algoritmi"
              required
              maxLength={120}
            />
          </div>

          <div style={{ marginBottom: 11 }}>
            <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 4 }}>
              DETTAGLI / NOTE (OPZIONALE)
            </label>
            <textarea
              className="arcade-textarea"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cosa conta come obiettivo completato?"
              maxLength={400}
            />
          </div>

          {/* Category selector */}
          <div style={{ marginBottom: 11 }}>
            <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
              CATEGORIA
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {Object.values(GOAL_CATEGORIES).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setCategory(c.id);
                  }}
                  style={{
                    fontFamily: 'var(--font-pixel)',
                    fontSize: '0.68rem',
                    padding: '6px 9px',
                    cursor: 'pointer',
                    background: category === c.id ? `${c.color}28` : '#090514',
                    border: `2px solid ${category === c.id ? c.color : '#2f1f54'}`,
                    color: category === c.id ? c.color : '#94a3b8',
                  }}
                >
                  {c.icon} {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Timeframe selector */}
          <div style={{ marginBottom: 11 }}>
            <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
              ORIZZONTE TEMPORALE
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {Object.values(GOAL_TIMEFRAMES).map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setTimeframe(tf.id);
                  }}
                  style={{
                    fontFamily: 'var(--font-pixel)',
                    fontSize: '0.68rem',
                    padding: '7px 8px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    background: timeframe === tf.id ? 'rgba(0, 240, 255, 0.16)' : '#090514',
                    border: `2px solid ${timeframe === tf.id ? '#00f0ff' : '#2f1f54'}`,
                    color: timeframe === tf.id ? '#00f0ff' : '#94a3b8',
                  }}
                >
                  <div>{tf.label}</div>
                  <div style={{ fontSize: '0.6rem', opacity: 0.8 }}>
                    {tf.multiplier > 1 ? `x${tf.multiplier} KP` : tf.short}
                  </div>
                </button>
              ))}
            </div>
            {timeframe === 'custom' && (
              <input
                type="datetime-local"
                className="arcade-input"
                style={{ marginTop: 8 }}
                value={customDueAt}
                onChange={(e) => setCustomDueAt(e.target.value)}
                required
              />
            )}
          </div>

          {/* Difficulty selector */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
              DIFFICOLTÀ (DETERMINA I PUNTI!)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {Object.values(GOAL_DIFFICULTIES).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    sfx.click();
                    setDifficulty(d.id);
                  }}
                  style={{
                    fontFamily: 'var(--font-arcade)',
                    fontSize: '0.58rem',
                    padding: '9px 6px',
                    cursor: 'pointer',
                    background: difficulty === d.id ? `${d.color}2a` : '#090514',
                    border: `2px solid ${difficulty === d.id ? d.color : '#2f1f54'}`,
                    color: difficulty === d.id ? d.color : '#94a3b8',
                  }}
                >
                  {d.label}
                  <div style={{ fontSize: '0.54rem', marginTop: 4, opacity: 0.85 }}>+{d.basePoints} KP</div>
                </button>
              ))}
            </div>
          </div>

          {/* Reward & Penalty Preview Box */}
          <div
            style={{
              background: '#080412',
              border: '2px solid #36235e',
              padding: 10,
              marginBottom: 14,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              fontSize: '0.72rem',
            }}
          >
            <div>
              <div className="glow-green">RICOMPENSA: +{previewReward.points} KP</div>
              <div style={{ color: '#94a3b8', fontSize: '0.66rem' }}>+{previewReward.xp} XP (+Streak bonus)</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="glow-red">SE FALLISCI: -{previewReward.penalty} KP</div>
              <div style={{ color: '#fca5a5', fontSize: '0.62rem' }}>
                {user.points < previewReward.penalty ? '⚠ RISCHIO DOWNGRADE!' : 'Coperta da riserva KP'}
              </div>
            </div>
          </div>

          <button type="submit" className="btn-arcade btn-gold" disabled={submitting} style={{ width: '100%' }}>
            {submitting ? 'SALVATAGGIO...' : '⚔ AGGIUNGI ALLA LISTA'}
          </button>
        </form>
      </div>

      {/* Right: Goals List */}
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
              QUEST LOG — I TUOI OBIETTIVI ({activeCount} ATTIVI)
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
              Riserva KP attuale: <span className="glow-gold">{user.points} KP</span> • Se la penalità supera i KP, subisci un{' '}
              <span className="glow-red">DOWNGRADE</span> del personaggio!
            </div>
          </div>
          <button type="button" className="btn-arcade btn-sm" onClick={handleCheckExpired}>
            ⏱ CONTROLLA SCADENZE
          </button>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {[
            ['active', 'ATTIVI'],
            ['completed', 'COMPLETATI'],
            ['failed', 'FALLITI / SCADUTI'],
            ['all', 'TUTTI'],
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
            <option value="all">TUTTI GLI ORIZZONTI</option>
            {Object.values(GOAL_TIMEFRAMES).map((tf) => (
              <option key={tf.id} value={tf.id}>
                {tf.label}
              </option>
            ))}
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
              NESSUNA MISSIONE IN QUESTA SEZIONE
            </div>
            <div className="font-crt">
              Aggiungi un obiettivo a sinistra per guadagnare Kombat Points e potenziare il tuo personaggio!
            </div>
          </div>
        ) : (
          filteredGoals.map((goal) => {
            const cat = GOAL_CATEGORIES[goal.category] || GOAL_CATEGORIES.personale;
            const diff = GOAL_DIFFICULTIES[goal.difficulty] || GOAL_DIFFICULTIES.medium;
            const tf = GOAL_TIMEFRAMES[goal.timeframe] || GOAL_TIMEFRAMES.today;
            const isBusy = busyId === goal.id;
            const risksDowngrade = goal.status === 'active' && user.points < goal.penalty_points;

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
                      {goal.status === 'completed' && (
                        <span className="pixel-badge" style={{ color: '#39ff14' }}>
                          ✓ COMPLETATO
                        </span>
                      )}
                      {(goal.status === 'failed' || goal.status === 'expired') && (
                        <span className="pixel-badge" style={{ color: '#ff1e3c' }}>
                          ✕ {goal.status === 'expired' ? 'SCADUTO' : 'FALLITO'}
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
                      <span className="glow-red">Penalità: -{goal.penalty_points} KP</span>
                      {goal.status === 'active' && (
                        <span style={{ color: '#ffd000' }}>⏱ {formatCountdown(goal.due_at)}</span>
                      )}
                      {risksDowngrade && (
                        <span className="glow-red blink" style={{ fontWeight: 700 }}>
                          ⚠ FALLIMENTO = DOWNGRADE!
                        </span>
                      )}
                    </div>
                  </div>

                  {goal.status === 'active' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 148 }}>
                      <button
                        type="button"
                        className="btn-arcade btn-green btn-sm"
                        disabled={isBusy}
                        onClick={() => handleComplete(goal)}
                      >
                        ✓ COMPLETA!
                      </button>
                      <button
                        type="button"
                        className="btn-arcade btn-red btn-sm"
                        disabled={isBusy}
                        onClick={() => handleFail(goal, 'failed')}
                        title="Segna come non completato (applica penalità KP ed eventuale downgrade)"
                      >
                        ✕ FALLITO (-{goal.penalty_points})
                      </button>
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
