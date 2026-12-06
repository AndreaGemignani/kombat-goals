import React, { useEffect, useState } from 'react';
import { ARCHETYPES } from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import FighterPreview from '../game/FighterPreview.jsx';

export default function Leaderboard({ currentUser, onChallengeRival }) {
  const { t } = useI18n();
  const [sortBy, setSortBy] = useState('kombatScore');
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(null);

  const loadLeaderboard = async (sort) => {
    setLoading(true);
    try {
      const res = await apiRequest(`/leaderboard?sort=${encodeURIComponent(sort)}`);
      setPlayers(res.players || []);
    } catch {
      setPlayers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeaderboard(sortBy);
  }, [sortBy]);

  const rankMedals = { 1: '🥇', 2: '🥈', 3: '🥉' };

  return (
    <div>
      <div className="arcade-panel arcade-panel-gold" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.88rem' }}>
              {t.leaderboardTitle}
            </div>
            <div style={{ fontSize: '0.73rem', color: '#94a3b8', marginTop: 4 }}>
              {t.leaderboardSubtitle}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              ['kombatScore', t.sortScore],
              ['powerLevel', t.sortPower],
              ['pvpWins', t.sortPvpWins],
              ['goalsCompleted', t.sortGoals],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`btn-arcade btn-sm ${sortBy === key ? 'btn-gold' : ''}`}
                onClick={() => {
                  sfx.click();
                  setSortBy(key);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 36, fontSize: '0.76rem' }}>
            {t.loadingHighScores}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table-arcade">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t.colFighter}</th>
                  <th>{t.colRank}</th>
                  <th>{t.colPower}</th>
                  <th>{t.colGoals}</th>
                  <th>{t.colPvp}</th>
                  <th>{t.colScore}</th>
                  <th>{t.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => {
                  const isMe = p.id === currentUser.id;
                  const arch = ARCHETYPES[p.archetype] || ARCHETYPES.scorch_wraith;
                  return (
                    <tr key={p.id} className={isMe ? 'is-me' : ''}>
                      <td className="font-arcade" style={{ fontSize: '0.78rem', color: p.position <= 3 ? '#ffd000' : '#94a3b8' }}>
                        {rankMedals[p.position] || `#${p.position}`}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 48, flexShrink: 0 }}>
                            <FighterPreview
                              archetype={p.archetype}
                              upgrades={p.upgrades}
                              stats={p.stats}
                              width={52}
                              height={54}
                              scale={1.15}
                              showPedestal={false}
                            />
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: isMe ? '#ff2a85' : '#fff', fontSize: '0.84rem' }}>
                              {p.displayName} {isMe && <span className="pixel-badge" style={{ color: '#ff2a85' }}>{t.youBadge}</span>}
                              {p.isBot && <span className="pixel-badge" style={{ color: '#94a3b8', marginLeft: 5 }}>CPU</span>}
                            </div>
                            <div style={{ fontSize: '0.66rem', color: arch.primaryColor }}>
                              {arch.name} (@{p.username})
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="pixel-badge" style={{ color: p.stats.rank.color }}>
                          {p.stats.rank.badge} {p.stats.rank.name}
                        </span>
                      </td>
                      <td className="font-arcade glow-cyan" style={{ fontSize: '0.72rem' }}>
                        {p.stats.powerLevel}
                      </td>
                      <td style={{ fontSize: '0.78rem' }}>
                        <span className="glow-green">{p.goalsCompleted}✓</span>
                        <span style={{ color: '#94a3b8', marginLeft: 6 }}>🔥{p.streak}</span>
                      </td>
                      <td style={{ fontSize: '0.78rem' }}>
                        <span className="glow-gold">{p.pvpWins}W</span> - <span style={{ color: '#fca5a5' }}>{p.pvpLosses}L</span>
                      </td>
                      <td className="font-arcade glow-gold" style={{ fontSize: '0.76rem' }}>
                        {p.kombatScore}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {!isMe && (
                            <>
                              <button
                                type="button"
                                className="btn-arcade btn-sm"
                                onClick={() => {
                                  sfx.click();
                                  setComparing(p);
                                }}
                              >
                                {t.vsCompareBtn}
                              </button>
                              <button
                                type="button"
                                className="btn-arcade btn-pink btn-sm"
                                onClick={() => {
                                  sfx.fightGong();
                                  onChallengeRival(p);
                                }}
                              >
                                {t.challengeBtn}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* VS Comparison Modal */}
      {comparing && (
        <div className="modal-backdrop" onClick={() => setComparing(null)}>
          <div className="modal-box arcade-panel arcade-panel-pink" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div className="font-arcade glow-gold" style={{ fontSize: '0.88rem' }}>
                {t.scoutingTitle}
              </div>
              <button type="button" className="btn-arcade btn-sm btn-red" onClick={() => setComparing(null)}>
                {t.close}
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center',
                gap: 14,
                marginBottom: 18,
              }}
            >
              {/* Me */}
              <div style={{ textAlign: 'center', background: '#090514', padding: 12, border: '2px solid var(--neon-cyan)' }}>
                <FighterPreview
                  archetype={currentUser.archetype}
                  upgrades={currentUser.upgrades}
                  stats={currentUser.stats}
                  width={150}
                  height={145}
                  scale={2.8}
                  facing={1}
                />
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.72rem', marginTop: 6 }}>
                  {currentUser.displayName}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                  {currentUser.stats.rank.name} • {currentUser.stats.powerLevel} PWR
                </div>
              </div>

              <div className="neon-title" style={{ fontSize: '1.8rem' }}>
                VS
              </div>

              {/* Rival */}
              <div style={{ textAlign: 'center', background: '#090514', padding: 12, border: '2px solid var(--neon-pink)' }}>
                <FighterPreview
                  archetype={comparing.archetype}
                  upgrades={comparing.upgrades}
                  stats={comparing.stats}
                  width={150}
                  height={145}
                  scale={2.8}
                  facing={-1}
                />
                <div className="font-arcade glow-pink" style={{ fontSize: '0.72rem', marginTop: 6 }}>
                  {comparing.displayName}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                  {comparing.stats.rank.name} • {comparing.stats.powerLevel} PWR
                </div>
              </div>
            </div>

            {/* Head-to-head stat bars */}
            {[
              ['POWER LEVEL', currentUser.stats.powerLevel, comparing.stats.powerLevel, 1300],
              ['HP MAX', currentUser.stats.hp, comparing.stats.hp, 460],
              [t.statAttack, currentUser.stats.atk, comparing.stats.atk, 72],
              [t.statDefense, currentUser.stats.def, comparing.stats.def, 52],
              [t.statSpeed, currentUser.stats.spd, comparing.stats.spd, 48],
              [t.statSpecialSpirit, currentUser.stats.spc, comparing.stats.spc, 66],
              [t.statGoalsCompleted, currentUser.goalsCompleted, comparing.goalsCompleted, 35],
            ].map(([label, v1, v2, max]) => (
              <div key={label} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginBottom: 3 }}>
                  <span className={v1 >= v2 ? 'glow-cyan' : ''}>{v1}</span>
                  <span style={{ color: '#cbd5e1' }}>{label}</span>
                  <span className={v2 >= v1 ? 'glow-pink' : ''}>{v2}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <div className="stat-bar-track" style={{ direction: 'rtl' }}>
                    <div
                      className="stat-bar-fill"
                      style={{ width: `${Math.min(100, (v1 / max) * 100)}%`, background: '#00f0ff' }}
                    />
                  </div>
                  <div className="stat-bar-track">
                    <div
                      className="stat-bar-fill"
                      style={{ width: `${Math.min(100, (v2 / max) * 100)}%`, background: '#ff2a85' }}
                    />
                  </div>
                </div>
              </div>
            ))}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 18 }}>
              <button
                type="button"
                className="btn-arcade btn-pink"
                onClick={() => {
                  sfx.fightGong();
                  const rival = comparing;
                  setComparing(null);
                  onChallengeRival(rival);
                }}
              >
                {t.challengeInArenaBtn(comparing.displayName)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
