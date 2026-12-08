import React, { useEffect, useRef, useState } from 'react';
import { ARCHETYPES, ARENA_STAGES } from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import {
  seedChatMessagesFromRest,
  sendLiveMessage,
  useLiveSocket,
} from '../lib/liveSocket.js';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

function formatClock(isoStr) {
  if (!isoStr) return '';
  try {
    const normalized = isoStr.includes('T') ? isoStr : `${isoStr.replace(' ', 'T')}Z`;
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function GlobalChat({ currentUser, onNotify, onInspectPlayer }) {
  const { t, localizeStage } = useI18n();
  const isMobile = useIsMobile();
  const live = useLiveSocket((s) => ({
    connected: s.connected,
    authed: s.authed,
    onlineCount: s.onlineCount,
    chatMessages: s.chatMessages,
    activeRoom: s.activeRoom,
  }));

  const [draft, setDraft] = useState('');
  const [showChallengeComposer, setShowChallengeComposer] = useState(false);
  const [challengeStage, setChallengeStage] = useState('neon_pit');
  const [challengeTaunt, setChallengeTaunt] = useState('');
  const [acceptingCode, setAcceptingCode] = useState(null);

  const listRef = useRef(null);
  const prevCountRef = useRef(0);

  // Only fetch REST /api/chat if WebSocket `authed` hasn't already populated chatMessages!
  useEffect(() => {
    if ((live.chatMessages || []).length > 0) return;
    apiRequest('/chat')
      .then((res) => {
        if (res?.messages) {
          seedChatMessagesFromRest(res.messages, res.onlineCount);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Smooth auto-scroll when new messages arrive
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const count = live.chatMessages.length;
    if (count !== prevCountRef.current) {
      prevCountRef.current = count;
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
  }, [live.chatMessages.length]);

  const myOpenChallenge =
    live.activeRoom && live.activeRoom.fromChat && live.activeRoom.status === 'waiting'
      ? live.activeRoom
      : null;

  const handleSendText = (e) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    if (!live.connected || !live.authed) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: t.mChatOfflineErr });
      return;
    }
    sfx.click();
    triggerHaptic(10);
    sendLiveMessage({ type: 'chat_send', message: clean });
    setDraft('');
  };

  const handleLaunchChallenge = (e) => {
    e.preventDefault();
    if (!live.connected || !live.authed) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: t.mChatOfflineErr });
      return;
    }
    sfx.fightGong();
    triggerHaptic(22);
    sendLiveMessage({
      type: 'chat_challenge_create',
      stage: challengeStage,
      message: challengeTaunt.trim() || t.mChatDefaultTaunt,
    });
    setShowChallengeComposer(false);
    setChallengeTaunt('');
    onNotify?.({
      tone: 'gold',
      title: t.mChatChallengePostedTitle,
      body: t.mChatChallengePostedBody,
    });
  };

  const handleCancelChallenge = () => {
    sfx.click();
    triggerHaptic(12);
    sendLiveMessage({ type: 'chat_challenge_cancel' });
  };

  const handleAcceptChallenge = (roomCode) => {
    if (!live.connected || !live.authed) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: t.mChatOfflineErr });
      return;
    }
    sfx.fightGong();
    triggerHaptic(26);
    setAcceptingCode(roomCode);
    sendLiveMessage({ type: 'chat_challenge_accept', roomCode });
    setTimeout(() => setAcceptingCode(null), 2000);
  };

  const messages = live.chatMessages || [];
  const onlineCount = Math.max(1, live.onlineCount || (live.connected ? 1 : 0));

  return (
    <div className={isMobile ? 'm-chat-shell' : 'd-chat-shell'}>
      {/* TOP STATUS & CLASH-OF-CLANS CHALLENGE ACTION BAR */}
      <div className="m-chat-header-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            className="m-online-dot"
            style={{ background: live.connected ? '#39ff14' : '#ff1e3c' }}
          />
          <span className="font-arcade" style={{ fontSize: '0.48rem', color: live.connected ? '#39ff14' : '#fca5a5' }}>
            {live.connected ? t.mChatOnlineCount(onlineCount) : t.wsConnecting}
          </span>
        </div>

        {myOpenChallenge ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="font-arcade glow-gold blink" style={{ fontSize: '0.46rem' }}>
              ⏳ {myOpenChallenge.code}
            </span>
            <button
              type="button"
              className="btn-arcade btn-red btn-sm"
              style={{ padding: '4px 8px', fontSize: '0.46rem' }}
              onClick={handleCancelChallenge}
            >
              {t.mChatCancelChallengeBtn}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`btn-arcade btn-sm ${showChallengeComposer ? 'btn-red' : 'btn-pink'}`}
            style={{ padding: '5px 9px', fontSize: '0.48rem' }}
            onClick={() => {
              sfx.click();
              triggerHaptic(12);
              setShowChallengeComposer((v) => !v);
            }}
          >
            {showChallengeComposer ? t.close : t.mChatLaunchChallengeBtn}
          </button>
        )}
      </div>

      {/* INLINE 1-TAP CLASH-OF-CLANS CHALLENGE DRAWER */}
      {showChallengeComposer && !myOpenChallenge && (
        <form onSubmit={handleLaunchChallenge} className="m-chat-challenge-drawer">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="font-arcade glow-gold" style={{ fontSize: '0.54rem' }}>
              {t.mChatChallengeDrawerTitle}
            </span>
          </div>

          <div className="m-preset-strip" style={{ marginBottom: 7 }}>
            {t.mChatQuickTaunts.map((taunt) => (
              <button
                key={taunt}
                type="button"
                className="m-preset-chip"
                onClick={() => {
                  sfx.click();
                  setChallengeTaunt(taunt);
                }}
              >
                {taunt}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 180px', gap: 6, marginBottom: 7 }}>
            <input
              className="arcade-input"
              style={{ padding: '7px 9px', fontSize: '0.74rem' }}
              value={challengeTaunt}
              onChange={(e) => setChallengeTaunt(e.target.value)}
              placeholder={t.mChatTauntPlaceholder}
              maxLength={120}
            />
            <select
              className="arcade-select"
              style={{ padding: '7px 8px', fontSize: '0.7rem' }}
              value={challengeStage}
              onChange={(e) => setChallengeStage(e.target.value)}
            >
              {ARENA_STAGES.map((rawS) => {
                const s = localizeStage(rawS);
                return (
                  <option key={s.id} value={s.id}>
                    🏟 {s.name}
                  </option>
                );
              })}
            </select>
          </div>

          <button
            type="submit"
            className="btn-arcade btn-gold"
            style={{ width: '100%', padding: '9px 10px', fontSize: '0.58rem' }}
          >
            {t.mChatPostChallengeSubmit}
          </button>
        </form>
      )}

      {/* LIVE SCROLLING GLOBAL CHAT STREAM */}
      <div ref={listRef} className="m-chat-stream">
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 30, color: '#94a3b8', fontSize: '0.74rem' }}>
            {t.mChatEmpty}
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.userId === currentUser.id;
            const arch = ARCHETYPES[m.archetype] || ARCHETYPES.scorch_wraith;
            const timeLabel = formatClock(m.createdAt);

            // =================================================================
            // CLASH-OF-CLANS LIVE CHALLENGE REQUEST CARD
            // =================================================================
            if (m.kind === 'challenge') {
              const stageObj = localizeStage(ARENA_STAGES.find((s) => s.id === m.stage) || ARENA_STAGES[0]);
              const isOpen = m.challengeStatus === 'open';
              const isActive = m.challengeStatus === 'active';
              const isFinished = m.challengeStatus === 'finished';

              return (
                <div
                  key={m.id}
                  className={`m-chat-challenge-card ${
                    isOpen ? 'state-open' : isActive ? 'state-active' : isFinished ? 'state-finished' : 'state-expired'
                  }`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span
                      className="font-arcade"
                      style={{
                        fontSize: '0.5rem',
                        color: isOpen ? '#ffd000' : isActive ? '#ff2a85' : isFinished ? '#39ff14' : '#94a3b8',
                      }}
                    >
                      {isOpen
                        ? t.mChatCardOpen
                        : isActive
                          ? t.mChatCardActive
                          : isFinished
                            ? t.mChatCardFinished
                            : t.mChatCardExpired}
                    </span>
                    <span style={{ fontSize: '0.58rem', color: '#94a3b8' }}>
                      {m.roomCode} {timeLabel && `• ${timeLabel}`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <div
                      onClick={() => {
                        sfx.click();
                        onInspectPlayer?.(m.userId, m);
                      }}
                      style={{
                        width: 46,
                        height: 48,
                        background: '#070311',
                        border: `2px solid ${arch.primaryColor}`,
                        flexShrink: 0,
                        overflow: 'hidden',
                        cursor: 'pointer',
                      }}
                      title={t.mProfileTapHint}
                    >
                      <FighterPreview
                        archetype={m.archetype}
                        skin={m.activeSkin || 'default'}
                        upgrades={m.upgrades}
                        stats={m.stats}
                        width={46}
                        height={48}
                        scale={1.04}
                        showPedestal={false}
                        minimalAura
                      />
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="m-chat-name-btn font-arcade"
                          style={{ fontSize: '0.58rem', color: arch.primaryColor }}
                          onClick={() => {
                            sfx.click();
                            onInspectPlayer?.(m.userId, m);
                          }}
                        >
                          {m.displayName}
                        </button>
                        <span className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.42rem', padding: '1px 5px' }}>
                          ⚡{m.stats?.powerLevel || 100}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#fff', fontWeight: 700, marginTop: 3, lineHeight: 1.3 }}>
                        "{m.message}"
                      </div>
                      <div style={{ fontSize: '0.6rem', color: '#cbd5e1', marginTop: 2 }}>
                        🏟 {stageObj.name}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Clash-of-Clans Accept / Cancel / Result Bar */}
                  <div style={{ marginTop: 8 }}>
                    {isOpen && !isMe && (
                      <button
                        type="button"
                        className="btn-arcade btn-green"
                        disabled={acceptingCode === m.roomCode}
                        style={{ width: '100%', padding: '9px 10px', fontSize: '0.58rem' }}
                        onClick={() => handleAcceptChallenge(m.roomCode)}
                      >
                        {acceptingCode === m.roomCode ? t.mChatJoiningBtn : t.mChatAcceptFightBtn}
                      </button>
                    )}

                    {isOpen && isMe && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span className="font-arcade glow-gold blink" style={{ fontSize: '0.48rem' }}>
                          ⏳ {t.mChatWaitingRival}
                        </span>
                        <button
                          type="button"
                          className="btn-arcade btn-red btn-sm"
                          style={{ padding: '5px 8px', fontSize: '0.46rem' }}
                          onClick={handleCancelChallenge}
                        >
                          {t.mChatCancelChallengeBtn}
                        </button>
                      </div>
                    )}

                    {isActive && (
                      <div
                        className="font-arcade glow-pink"
                        style={{ fontSize: '0.5rem', textAlign: 'center', padding: '5px 6px', background: 'rgba(255,42,133,0.14)' }}
                      >
                        🔥 {m.displayName} VS {m.acceptedByName || 'P2'}!
                      </div>
                    )}

                    {isFinished && (
                      <div
                        className="font-arcade glow-green"
                        style={{ fontSize: '0.5rem', textAlign: 'center', padding: '5px 6px', background: 'rgba(57,255,20,0.12)' }}
                      >
                        🏆 {t.mChatWinnerBadge(m.acceptedByName || m.displayName)}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            // =================================================================
            // NORMAL GLOBAL CHAT BUBBLE
            // =================================================================
            return (
              <div key={m.id} className={`m-chat-bubble ${isMe ? 'is-me' : ''}`}>
                <div
                  onClick={() => {
                    sfx.click();
                    onInspectPlayer?.(m.userId, m);
                  }}
                  style={{
                    width: 34,
                    height: 36,
                    background: '#070311',
                    border: `1.5px solid ${arch.primaryColor}`,
                    flexShrink: 0,
                    overflow: 'hidden',
                    cursor: 'pointer',
                  }}
                  title={t.mProfileTapHint}
                >
                  <FighterPreview
                    archetype={m.archetype}
                    skin={m.activeSkin || 'default'}
                    upgrades={m.upgrades}
                    stats={m.stats}
                    width={34}
                    height={36}
                    scale={0.8}
                    showPedestal={false}
                    minimalAura
                  />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="m-chat-name-btn font-arcade"
                        style={{ fontSize: '0.5rem', color: isMe ? '#ff2a85' : arch.primaryColor }}
                        onClick={() => {
                          sfx.click();
                          onInspectPlayer?.(m.userId, m);
                        }}
                      >
                        {m.displayName}
                      </button>
                      <span style={{ fontSize: '0.54rem', color: '#00f0ff' }}>⚡{m.stats?.powerLevel || 100}</span>
                      {m.isBot && (
                        <span className="pixel-badge" style={{ color: '#94a3b8', fontSize: '0.38rem', padding: '1px 4px' }}>
                          CPU
                        </span>
                      )}
                    </div>
                    {timeLabel && <span style={{ fontSize: '0.54rem', color: '#64748b', flexShrink: 0 }}>{timeLabel}</span>}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#f1f5f9', marginTop: 3, lineHeight: 1.38, wordBreak: 'break-word' }}>
                    {m.message}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* STICKY BOTTOM COMPOSER BAR */}
      <form onSubmit={handleSendText} className="m-chat-composer">
        <button
          type="button"
          className={`btn-arcade btn-sm ${showChallengeComposer ? 'btn-red' : 'btn-gold'}`}
          style={{ padding: '8px 9px', fontSize: '0.7rem', flexShrink: 0 }}
          onClick={() => {
            sfx.click();
            triggerHaptic(12);
            setShowChallengeComposer((v) => !v);
          }}
          title={t.mChatLaunchChallengeBtn}
          aria-label={t.mChatLaunchChallengeBtn}
        >
          ⚔
        </button>

        <input
          className="arcade-input"
          style={{ flex: 1, minWidth: 0, padding: '8px 10px', fontSize: '0.78rem' }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t.mChatInputPlaceholder}
          maxLength={220}
        />

        <button
          type="submit"
          className="btn-arcade btn-pink btn-sm"
          disabled={!draft.trim() || !live.connected}
          style={{ padding: '8px 11px', fontSize: '0.56rem', flexShrink: 0 }}
        >
          {t.mChatSendBtn}
        </button>
      </form>
    </div>
  );
}
