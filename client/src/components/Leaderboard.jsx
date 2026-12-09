import React, { useEffect, useState } from 'react';
import { ARCHETYPES, getCurrentSeasonInfo } from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';
import GlobalChat from './GlobalChat.jsx';
import FriendPactsPanel from './FriendPactsPanel.jsx';
import PlayerProfileModal from './PlayerProfileModal.jsx';

export default function Leaderboard({
  currentUser,
  initialViewMode = null,
  onClearInitialViewMode,
  onChallengeRival,
  onNotify,
  onRefreshUser,
}) {
  const { lang, t } = useI18n();
  const isMobile = useIsMobile();

  const [viewMode, setViewMode] = useState(initialViewMode && initialViewMode !== 'feed' ? initialViewMode : 'chat'); // chat | pacts | rankings
  const [sortBy, setSortBy] = useState('kombatScore');
  const [players, setPlayers] = useState([]);
  const [season, setSeason] = useState(() => getCurrentSeasonInfo());
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(null);
  const [inspecting, setInspecting] = useState(null); // { id, preview }

  const openProfile = (id, preview) => {
    setInspecting({ id, preview });
  };

  const loadLeaderboard = async (sort) => {
    setLoading(true);
    try {
      const res = await apiRequest(`/leaderboard?sort=${encodeURIComponent(sort)}`);
      setPlayers(res.players || []);
      if (res.season) setSeason(res.season);
    } catch {
      setPlayers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialViewMode && initialViewMode !== 'feed') {
      setViewMode(initialViewMode);
      onClearInitialViewMode?.();
    }
  }, [initialViewMode, onClearInitialViewMode]);

  useEffect(() => {
    if (viewMode === 'rankings') loadLeaderboard(sortBy);
  }, [viewMode, sortBy]);

  const rankMedals = { 1: '🥇', 2: '🥈', 3: '🥉' };

  const compareModal = comparing && (
    <div className="modal-backdrop" onClick={() => setComparing(null)}>
      <div className="modal-box arcade-panel arcade-panel-pink" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: isMobile ? '0.64rem' : '0.88rem' }}>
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
            gap: isMobile ? 8 : 14,
            marginBottom: 14,
          }}
        >
          <div style={{ textAlign: 'center', background: '#090514', padding: isMobile ? 8 : 12, border: '2px solid var(--neon-cyan)', minWidth: 0 }}>
            <FighterPreview
              archetype={currentUser.archetype}
              upgrades={currentUser.upgrades}
              stats={currentUser.stats}
              width={isMobile ? 96 : 150}
              height={isMobile ? 96 : 145}
              scale={isMobile ? 1.9 : 2.8}
              facing={1}
            />
            <div className="font-arcade glow-cyan" style={{ fontSize: isMobile ? '0.54rem' : '0.72rem', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentUser.displayName}
            </div>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>{currentUser.stats.powerLevel} PWR</div>
          </div>

          <div className="neon-title" style={{ fontSize: isMobile ? '1.2rem' : '1.8rem' }}>
            VS
          </div>

          <div style={{ textAlign: 'center', background: '#090514', padding: isMobile ? 8 : 12, border: '2px solid var(--neon-pink)', minWidth: 0 }}>
            <FighterPreview
              archetype={comparing.archetype}
              upgrades={comparing.upgrades}
              stats={comparing.stats}
              width={isMobile ? 96 : 150}
              height={isMobile ? 96 : 145}
              scale={isMobile ? 1.9 : 2.8}
              facing={-1}
            />
            <div className="font-arcade glow-pink" style={{ fontSize: isMobile ? '0.54rem' : '0.72rem', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {comparing.displayName}
            </div>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>{comparing.stats.powerLevel} PWR</div>
          </div>
        </div>

        {[
          ['POWER LEVEL', currentUser.stats.powerLevel, comparing.stats.powerLevel, 1300],
          ['HP MAX', currentUser.stats.hp, comparing.stats.hp, 460],
          [t.statAttack, currentUser.stats.atk, comparing.stats.atk, 72],
          [t.statDefense, currentUser.stats.def, comparing.stats.def, 52],
          [t.statSpeed, currentUser.stats.spd, comparing.stats.spd, 48],
          [t.statSpecialSpirit, currentUser.stats.spc, comparing.stats.spc, 66],
          [t.statGoalsCompleted, currentUser.goalsCompleted, comparing.goalsCompleted, 35],
        ].map(([label, v1, v2, max]) => (
          <div key={label} style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.66rem', marginBottom: 3 }}>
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

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
          <button
            type="button"
            className="btn-arcade btn-pink"
            style={{ width: isMobile ? '100%' : 'auto' }}
            onClick={() => {
              sfx.fightGong();
              triggerHaptic(20);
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
  );

  // =========================================================================
  // MOBILE CLAN HUB: GLOBAL CHAT + FRIEND PACTS + RANKINGS (NO PUBLIC FEED)
  // =========================================================================
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* Top 3-Tab Switcher: GLOBAL CHAT | FRIEND PACTS | RANKINGS */}
        <div className="m-seg-bar" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
          <button
            type="button"
            className={`m-seg-btn ${viewMode === 'chat' ? 'active-cyan' : ''}`}
            style={{ fontSize: '0.45rem', padding: '7px 3px' }}
            onClick={() => {
              sfx.click();
              setViewMode('chat');
            }}
          >
            {t.mClanTabChat}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${viewMode === 'pacts' ? 'active-gold' : ''}`}
            style={{ fontSize: '0.45rem', padding: '7px 3px' }}
            onClick={() => {
              sfx.click();
              setViewMode('pacts');
            }}
          >
            {t.mClanTabPacts}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${viewMode === 'rankings' ? 'active-gold' : ''}`}
            style={{ fontSize: '0.45rem', padding: '7px 3px' }}
            onClick={() => {
              sfx.click();
              setViewMode('rankings');
            }}
          >
            🏆 RANK
          </button>
        </div>

        {viewMode === 'chat' ? (
          <GlobalChat currentUser={currentUser} onNotify={onNotify} onInspectPlayer={openProfile} />
        ) : viewMode === 'pacts' ? (
          <div className="m-scroll-area">
            <FriendPactsPanel currentUser={currentUser} onNotify={onNotify} onRefreshUser={onRefreshUser} />
          </div>
        ) : (
          <>
            <div className="m-seg-bar" style={{ gridTemplateColumns: 'repeat(4, 1fr)', paddingTop: 4, paddingBottom: 5 }}>
              {[
                ['kombatScore', t.sortScore],
                ['powerLevel', t.sortPower],
                ['pvpWins', t.sortPvpWins],
                ['goalsCompleted', t.sortGoals],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`m-seg-btn ${sortBy === key ? 'active-cyan' : ''}`}
                  style={{ padding: '5px 3px', fontSize: '0.42rem' }}
                  onClick={() => {
                    sfx.click();
                    setSortBy(key);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="m-scroll-area" style={{ padding: '6px 8px' }}>
              {loading ? (
                <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 36, fontSize: '0.68rem' }}>
                  {t.loadingHighScores}
                </div>
              ) : (
                <div className="m-rank-slim-list">
                  <div
                    className="font-arcade glow-gold"
                    style={{
                      fontSize: '0.44rem',
                      textAlign: 'center',
                      background: 'rgba(255, 208, 0, 0.1)',
                      border: '1px solid rgba(255, 208, 0, 0.45)',
                      padding: '5px 8px',
                      marginBottom: 4,
                    }}
                  >
                    {t.mSeasonBanner(season.number, lang === 'en' ? season.monthEn : season.monthIt, season.daysLeft)}
                  </div>
                  <div className="m-rank-slim-head">
                    <span>{t.mGlobalRankHint}</span>
                    <span>SCORE</span>
                  </div>
                  {players.map((p) => {
                    const isMe = p.id === currentUser.id;
                    const arch = ARCHETYPES[p.archetype] || ARCHETYPES.scorch_wraith;
                    return (
                      <div
                        key={p.id}
                        className={`m-rank-slim-row ${isMe ? 'is-me' : ''}`}
                        onClick={() => {
                          sfx.click();
                          triggerHaptic(10);
                          openProfile(p.id, p);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && openProfile(p.id, p)}
                      >
                        <div
                          className="font-arcade"
                          style={{
                            width: 24,
                            textAlign: 'center',
                            fontSize: p.position <= 3 ? '0.78rem' : '0.5rem',
                            color: p.position <= 3 ? '#ffd000' : '#94a3b8',
                            flexShrink: 0,
                          }}
                        >
                          {rankMedals[p.position] || `#${p.position}`}
                        </div>

                        <div
                          style={{
                            width: 26,
                            height: 28,
                            background: '#070311',
                            border: `1px solid ${arch.primaryColor}`,
                            flexShrink: 0,
                            overflow: 'hidden',
                          }}
                        >
                          <FighterPreview
                            archetype={p.archetype}
                            skin={p.activeSkin || 'default'}
                            upgrades={p.upgrades}
                            stats={p.stats}
                            width={26}
                            height={28}
                            scale={0.62}
                            showPedestal={false}
                            minimalAura
                          />
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                color: isMe ? '#ff2a85' : '#f1f5f9',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {p.displayName}
                            </span>
                            {isMe && (
                              <span style={{ fontSize: '0.48rem', color: '#ff2a85', flexShrink: 0 }}>• {t.youBadge}</span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.52rem', color: '#94a3b8', display: 'flex', gap: 6 }}>
                            <span style={{ color: p.stats.rank.color }}>{p.stats.rank.badge}</span>
                            <span className="glow-cyan">⚡{p.stats.powerLevel}</span>
                            <span>{p.goalsCompleted}✓</span>
                            <span>{p.pvpWins}W-{p.pvpLosses}L</span>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div className="font-arcade glow-gold" style={{ fontSize: '0.56rem' }}>
                            {p.kombatScore}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {compareModal}
        {inspecting && (
          <PlayerProfileModal
            playerId={inspecting.id}
            previewPlayer={inspecting.preview}
            currentUser={currentUser}
            onClose={() => setInspecting(null)}
            onChallengeRival={onChallengeRival}
            onCompare={(rival) => setComparing(rival)}
            onNotify={onNotify}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // DESKTOP LEADERBOARD + CLAN FEED (> 860px)
  // =========================================================================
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
            <button
              type="button"
              className={`btn-arcade btn-sm ${viewMode === 'chat' ? 'btn-pink' : ''}`}
              onClick={() => {
                sfx.click();
                setViewMode('chat');
              }}
            >
              {t.mClanTabChat}
            </button>
            <button
              type="button"
              className={`btn-arcade btn-sm ${viewMode === 'pacts' ? 'btn-gold' : ''}`}
              onClick={() => {
                sfx.click();
                setViewMode('pacts');
              }}
            >
              {t.mClanTabPacts}
            </button>
            <button
              type="button"
              className={`btn-arcade btn-sm ${viewMode === 'rankings' ? 'btn-gold' : ''}`}
              onClick={() => {
                sfx.click();
                setViewMode('rankings');
              }}
            >
              {t.mClanTabRank}
            </button>
          </div>
        </div>

        {viewMode === 'chat' ? (
          <GlobalChat currentUser={currentUser} onNotify={onNotify} onInspectPlayer={openProfile} />
        ) : viewMode === 'pacts' ? (
          <FriendPactsPanel currentUser={currentUser} onNotify={onNotify} onRefreshUser={onRefreshUser} />
        ) : (
          <>
            <div
              className="font-arcade glow-gold"
              style={{
                fontSize: '0.58rem',
                background: 'rgba(255, 208, 0, 0.1)',
                border: '1px solid rgba(255, 208, 0, 0.45)',
                padding: '7px 12px',
                marginBottom: 12,
                display: 'inline-block',
              }}
            >
              {t.mSeasonBanner(season.number, lang === 'en' ? season.monthEn : season.monthIt, season.daysLeft)}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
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
                            <div
                              style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer' }}
                              onClick={() => {
                                sfx.click();
                                openProfile(p.id, p);
                              }}
                              title={t.mProfileTapHint}
                            >
                              <div style={{ width: 34, flexShrink: 0 }}>
                                <FighterPreview
                                  archetype={p.archetype}
                                  skin={p.activeSkin || 'default'}
                                  upgrades={p.upgrades}
                                  stats={p.stats}
                                  width={34}
                                  height={36}
                                  scale={0.78}
                                  showPedestal={false}
                                  minimalAura
                                />
                              </div>
                              <div>
                                <div style={{ fontWeight: 700, color: isMe ? '#ff2a85' : '#fff', fontSize: '0.76rem' }}>
                                  {p.displayName} {isMe && <span className="pixel-badge" style={{ color: '#ff2a85' }}>{t.youBadge}</span>}
                                </div>
                                <div style={{ fontSize: '0.6rem', color: arch.primaryColor }}>
                                  {arch.name}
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
          </>
        )}
      </div>

      {compareModal}
      {inspecting && (
        <PlayerProfileModal
          playerId={inspecting.id}
          previewPlayer={inspecting.preview}
          currentUser={currentUser}
          onClose={() => setInspecting(null)}
          onChallengeRival={onChallengeRival}
          onCompare={(rival) => setComparing(rival)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
