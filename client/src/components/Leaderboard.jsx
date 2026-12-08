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
  const { lang, t, localizeEvent } = useI18n();
  const isMobile = useIsMobile();

  const [viewMode, setViewMode] = useState(initialViewMode || 'chat'); // chat | pacts | rankings | feed
  const [sortBy, setSortBy] = useState('kombatScore');
  const [players, setPlayers] = useState([]);
  const [season, setSeason] = useState(() => getCurrentSeasonInfo());
  const [feed, setFeed] = useState([]);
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

  const loadFeed = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/feed');
      setFeed(res.feed || []);
    } catch {
      setFeed([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialViewMode) {
      setViewMode(initialViewMode);
      onClearInitialViewMode?.();
    }
  }, [initialViewMode, onClearInitialViewMode]);

  useEffect(() => {
    if (viewMode === 'rankings') loadLeaderboard(sortBy);
    else if (viewMode === 'feed') loadFeed();
  }, [viewMode, sortBy]);

  const handleReact = async (eventId, reaction) => {
    sfx.click();
    triggerHaptic(14);
    try {
      const res = await apiRequest(`/feed/${eventId}/react`, {
        method: 'POST',
        body: { reaction },
      });
      setFeed((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                respectCount: res.respectCount,
                shameCount: res.shameCount,
                myReaction: res.myReaction,
              }
            : ev
        )
      );
    } catch {}
  };

  const handleFlagFake = async (eventId) => {
    sfx.click();
    triggerHaptic(18);
    try {
      const res = await apiRequest(`/feed/${eventId}/flag-fake`, {
        method: 'POST',
        body: {},
      });
      setFeed((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                fakeCount: res.fakeCount,
                myFakeFlag: res.myFakeFlag,
                revoked: res.revoked ? true : ev.revoked,
              }
            : ev
        )
      );
      if (res.revoked) {
        sfx.downgrade();
        onNotify?.({
          tone: 'red',
          title: t.mFairPlayRevokedTitle,
          body: t.mFairPlayRevokedBody(res.clawbackKp || 0),
        });
      } else if (res.myFakeFlag) {
        onNotify?.({
          tone: 'gold',
          title: t.mFairPlayFlaggedTitle,
          body: t.mFairPlayFlaggedBody(res.fakeCount, res.threshold || 3),
        });
      }
    } catch (err) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: err.message });
    }
  };

  const rankMedals = { 1: '🥇', 2: '🥈', 3: '🥉' };

  const renderFeedList = () => {
    if (loading) {
      return (
        <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 34, fontSize: '0.68rem' }}>
          {t.loadingHighScores}
        </div>
      );
    }
    if (feed.length === 0) {
      return (
        <div style={{ textAlign: 'center', padding: 34, color: '#94a3b8', fontSize: '0.76rem' }}>
          {t.mFeedEmpty}
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        {feed.map((rawEv) => {
          const ev = localizeEvent(rawEv);
          const arch = ARCHETYPES[rawEv.archetype] || ARCHETYPES.scorch_wraith;
          const isBad = rawEv.type === 'downgrade' || rawEv.type === 'goal_failed';
          const isGood = rawEv.type === 'goal_completed' || rawEv.type === 'upgrade_bought';

          return (
            <div
              key={rawEv.id}
              style={{
                background: 'rgba(11, 6, 24, 0.94)',
                border: `2px solid ${isBad ? 'rgba(255,30,60,0.6)' : isGood ? 'rgba(57,255,20,0.4)' : '#2f1f54'}`,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <div
                  onClick={() => {
                    sfx.click();
                    openProfile(rawEv.userId, rawEv);
                  }}
                  style={{
                    width: 40,
                    height: 42,
                    background: '#070311',
                    border: `1.5px solid ${arch.primaryColor}`,
                    flexShrink: 0,
                    overflow: 'hidden',
                    cursor: 'pointer',
                  }}
                >
                  <FighterPreview
                    archetype={rawEv.archetype}
                    upgrades={rawEv.upgrades}
                    width={40}
                    height={42}
                    scale={0.92}
                    showPedestal={false}
                    minimalAura
                  />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="m-chat-name-btn font-arcade"
                      style={{ fontSize: '0.56rem', color: arch.primaryColor }}
                      onClick={() => {
                        sfx.click();
                        openProfile(rawEv.userId, rawEv);
                      }}
                    >
                      {rawEv.displayName} {rawEv.streak > 0 && `🔥${rawEv.streak}`}
                    </button>
                    <span
                      className="font-arcade"
                      style={{
                        fontSize: '0.52rem',
                        color: rawEv.points_delta > 0 ? '#39ff14' : rawEv.points_delta < 0 ? '#ff1e3c' : '#00f0ff',
                        flexShrink: 0,
                      }}
                    >
                      {rawEv.points_delta > 0 ? `+${rawEv.points_delta} KP` : rawEv.points_delta < 0 ? `${rawEv.points_delta} KP` : 'ARENA'}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      color: rawEv.revoked ? '#f87171' : isBad ? '#fda4af' : '#fff',
                      textDecoration: rawEv.revoked ? 'line-through' : 'none',
                      marginTop: 2,
                    }}
                  >
                    {ev.title}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', marginTop: 2 }}>
                    <span style={{ fontSize: '0.66rem', color: '#94a3b8' }}>{ev.details}</span>
                    {rawEv.verified && !rawEv.revoked && (
                      <span className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.4rem', padding: '1px 5px' }}>
                        {t.mFairPlayVerifiedBadge}
                      </span>
                    )}
                    {rawEv.honorScore !== undefined && rawEv.honorScore < 100 && (
                      <span className="pixel-badge" style={{ color: '#ff1e3c', fontSize: '0.4rem', padding: '1px 5px' }}>
                        ⚠ {t.mHonorLabel(rawEv.honorScore)}
                      </span>
                    )}
                  </div>
                  {rawEv.revoked && (
                    <div
                      className="font-arcade"
                      style={{
                        marginTop: 5,
                        padding: '4px 6px',
                        fontSize: '0.42rem',
                        color: '#ff1e3c',
                        background: 'rgba(255,30,60,0.14)',
                        border: '1px solid #ff1e3c',
                      }}
                    >
                      {t.mFairPlayRevokedBanner}
                    </div>
                  )}
                </div>
              </div>

              {/* 1-Tap Clan Accountability Reactions + Fair Play Anti-Porchettamento Tribunal! */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn-arcade btn-sm ${rawEv.myReaction === 'respect' ? 'btn-green' : ''}`}
                  style={{ flex: 1, padding: '6px 6px', fontSize: '0.48rem' }}
                  onClick={() => handleReact(rawEv.id, 'respect')}
                >
                  {t.mRespectBtn} {rawEv.respectCount > 0 ? `(${rawEv.respectCount})` : ''}
                </button>
                <button
                  type="button"
                  className={`btn-arcade btn-sm ${rawEv.myReaction === 'shame' ? 'btn-red' : ''}`}
                  style={{ flex: 1, padding: '6px 6px', fontSize: '0.48rem' }}
                  onClick={() => handleReact(rawEv.id, 'shame')}
                >
                  {t.mShameBtn} {rawEv.shameCount > 0 ? `(${rawEv.shameCount})` : ''}
                </button>
                {rawEv.type === 'goal_completed' && !rawEv.revoked && rawEv.userId !== currentUser.id && (
                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${rawEv.myFakeFlag ? 'btn-red' : ''}`}
                    style={{
                      padding: '6px 7px',
                      fontSize: '0.46rem',
                      borderColor: rawEv.myFakeFlag || rawEv.fakeCount > 0 ? '#ff1e3c' : '#ffd000',
                      color: rawEv.myFakeFlag ? '#fff' : '#ffd000',
                    }}
                    onClick={() => handleFlagFake(rawEv.id)}
                  >
                    {t.mFairPlayFakeBtn} ({rawEv.fakeCount || 0}/{rawEv.fakeThreshold || 3})
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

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
  // MOBILE CLAN HUB: GLOBAL CHAT (CLASH OF CLANS) + RANKINGS + CLAN FEED
  // =========================================================================
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* Top 4-Tab Switcher: GLOBAL CHAT | FRIEND PACTS | RANKINGS | FEED */}
        <div className="m-seg-bar" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
          <button
            type="button"
            className={`m-seg-btn ${viewMode === 'chat' ? 'active-cyan' : ''}`}
            style={{ fontSize: '0.43rem', padding: '7px 2px' }}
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
            style={{ fontSize: '0.43rem', padding: '7px 2px' }}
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
            style={{ fontSize: '0.43rem', padding: '7px 2px' }}
            onClick={() => {
              sfx.click();
              setViewMode('rankings');
            }}
          >
            🏆 RANK
          </button>
          <button
            type="button"
            className={`m-seg-btn ${viewMode === 'feed' ? 'active-pink' : ''}`}
            style={{ fontSize: '0.43rem', padding: '7px 2px' }}
            onClick={() => {
              sfx.click();
              setViewMode('feed');
            }}
          >
            📢 FEED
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
            {viewMode === 'rankings' && (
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
            )}

            <div className="m-scroll-area" style={viewMode === 'rankings' ? { padding: '6px 8px' } : undefined}>
              {viewMode === 'feed' ? (
                renderFeedList()
              ) : loading ? (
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
            <button
              type="button"
              className={`btn-arcade btn-sm ${viewMode === 'feed' ? 'btn-green' : ''}`}
              onClick={() => {
                sfx.click();
                setViewMode('feed');
              }}
            >
              {t.mClanTabFeed}
            </button>
          </div>
        </div>

        {viewMode === 'chat' ? (
          <GlobalChat currentUser={currentUser} onNotify={onNotify} onInspectPlayer={openProfile} />
        ) : viewMode === 'pacts' ? (
          <FriendPactsPanel currentUser={currentUser} onNotify={onNotify} onRefreshUser={onRefreshUser} />
        ) : viewMode === 'feed' ? (
          renderFeedList()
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
