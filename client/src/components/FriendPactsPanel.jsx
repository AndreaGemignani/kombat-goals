import React, { useEffect, useState } from 'react';
import { ARCHETYPES } from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { shareStoryCard } from '../lib/shareCard.js';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

function formatTimeLeft(iso, lang) {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return lang === 'en' ? 'Settling...' : 'Chiusura...';
  const hours = Math.floor(diffMs / 3600000);
  const days = Math.floor(hours / 24);
  if (days > 0) return lang === 'en' ? `${days}d ${hours % 24}h left` : `${days}g ${hours % 24}h`;
  return lang === 'en' ? `${Math.max(1, hours)}h left` : `${Math.max(1, hours)}h`;
}

function parseIsoMs(raw) {
  if (!raw) return 0;
  const s = String(raw).trim();
  const ms = Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
  return Number.isNaN(ms) ? 0 : ms;
}

function formatCheckinTime(raw, lang) {
  const ms = parseIsoMs(raw);
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleTimeString(lang === 'en' ? 'en-US' : 'it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function FriendPactsPanel({ currentUser, onNotify, onRefreshUser }) {
  const { lang, t, translateError } = useI18n();
  const isMobile = useIsMobile();

  const [pacts, setPacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [targetGoals, setTargetGoals] = useState(5);
  const [stakeKp, setStakeKp] = useState(100);
  const [durationDays, setDurationDays] = useState(7);
  const [joinCode, setJoinCode] = useState('');
  const [noteByPact, setNoteByPact] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadPacts = async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/pacts');
      setPacts(res.pacts || []);
    } catch {
      setPacts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPacts();
  }, []);

  const sharePactLink = async (pact) => {
    const url = `${window.location.origin}/?pact=${encodeURIComponent(pact.code)}`;
    const text = t.mPactShareMessage(currentUser.displayName, pact.title, pact.stakeKp, url);
    sfx.coin();
    triggerHaptic(14);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'KOMBAT GOALS — Patto tra Amici', text, url });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(url);
      onNotify?.({ tone: 'gold', title: t.mPactLinkCopiedTitle, body: t.mPactLinkCopiedBody });
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSharePactCard = async (pact) => {
    sfx.click();
    triggerHaptic(14);
    try {
      const res = await shareStoryCard({
        kind: 'pact',
        user: currentUser,
        headline: `🤝 ${pact.title}`,
        subheadline:
          lang === 'en'
            ? `Pact Code: ${pact.code} • ${pact.targetGoals} goals in ${pact.durationDays}d`
            : `Codice Patto: ${pact.code} • ${pact.targetGoals} obiettivi in ${pact.durationDays}g`,
        badges: [
          { label: lang === 'en' ? 'TARGET' : 'TARGET', value: `${pact.targetGoals} ✓`, color: '#39ff14' },
          { label: lang === 'en' ? 'STAKE' : 'POSTA', value: `${pact.stakeKp} KP`, color: '#ffd000' },
          { label: lang === 'en' ? 'DAYS' : 'GIORNI', value: `${pact.durationDays}G`, color: '#00f0ff' },
        ],
        lang,
      });
      if (res.method === 'download') {
        onNotify?.({ tone: 'cyan', title: t.mStorySavedTitle, body: t.mStorySavedBody });
      }
    } catch (err) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: err.message });
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await apiRequest('/pacts', {
        method: 'POST',
        body: { title: title.trim(), targetGoals, stakeKp, durationDays },
      });
      sfx.coin();
      triggerHaptic(22);
      setTitle('');
      setShowCreate(false);
      setPacts((prev) => [res.pact, ...prev]);
      onNotify?.({
        tone: 'gold',
        title: t.mPactCreatedTitle,
        body: t.mPactCreatedBody(res.pact.code),
      });
    } catch (err) {
      sfx.downgrade();
      onNotify?.({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinByCode = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code || submitting) return;
    setSubmitting(true);
    try {
      const res = await apiRequest(`/pacts/${encodeURIComponent(code)}/accept`, {
        method: 'POST',
        body: {},
      });
      sfx.fightGong();
      triggerHaptic(26);
      setJoinCode('');
      await loadPacts();
      onRefreshUser?.();
      onNotify?.({
        tone: 'green',
        title: t.mPactAcceptedTitle,
        body: t.mPactAcceptedBody(res.pact.title),
      });
    } catch (err) {
      sfx.downgrade();
      onNotify?.({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelPact = async (pact) => {
    setBusyId(pact.id);
    try {
      await apiRequest(`/pacts/${pact.id}`, { method: 'DELETE' });
      sfx.click();
      setPacts((prev) => prev.filter((p) => p.id !== pact.id));
    } catch (err) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckin = async (pact) => {
    setBusyId(pact.id);
    try {
      const note = String(noteByPact[pact.id] || '').trim();
      const res = await apiRequest(`/pacts/${pact.id}/checkin`, {
        method: 'POST',
        body: { note },
      });
      sfx.goalComplete();
      triggerHaptic(24);
      setNoteByPact((prev) => ({ ...prev, [pact.id]: '' }));
      setPacts((prev) => prev.map((p) => (p.id === pact.id ? res.pact : p)));
      if (res.settled) {
        onRefreshUser?.();
      }
      const myProg =
        res.pact.creatorId === currentUser.id ? res.pact.creatorProgress : res.pact.challengerProgress;
      onNotify?.({
        tone: res.settled ? 'gold' : 'green',
        title: res.settled ? t.mPactOutcomeBothWon : t.mPactCheckinToastTitle,
        body: t.mPactCheckinToastBody(myProg, res.pact.targetGoals),
      });
    } catch (err) {
      sfx.downgrade();
      onNotify?.({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const handleUndoCheckin = async (pact) => {
    setBusyId(pact.id);
    try {
      const res = await apiRequest(`/pacts/${pact.id}/undo-checkin`, {
        method: 'POST',
        body: {},
      });
      sfx.click();
      triggerHaptic(12);
      setPacts((prev) => prev.map((p) => (p.id === pact.id ? res.pact : p)));
      onNotify?.({ tone: 'cyan', title: t.mPactUndoBtn, body: t.mPactUndoToast });
    } catch (err) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: translateError(err.message) });
    } finally {
      setBusyId(null);
    }
  };

  const presets = t.mPactPresets || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Top Action Bar: Create Pact + Join by Code */}
      <div
        className="arcade-panel arcade-panel-gold"
        style={{ padding: isMobile ? 10 : 14, display: 'flex', flexDirection: 'column', gap: 9 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <div className="font-arcade glow-gold" style={{ fontSize: isMobile ? '0.58rem' : '0.76rem' }}>
              {t.mPactHeaderTitle}
            </div>
            <div style={{ fontSize: '0.66rem', color: '#cbd5e1', marginTop: 3 }}>
              {t.mPactHeaderSub}
            </div>
          </div>
          <button
            type="button"
            className={`btn-arcade btn-sm ${showCreate ? 'btn-red' : 'btn-gold'}`}
            style={{ padding: '7px 10px', fontSize: '0.5rem' }}
            onClick={() => {
              sfx.click();
              setShowCreate((v) => !v);
            }}
          >
            {showCreate ? t.close : t.mPactCreateBtn}
          </button>
        </div>

        {/* Join existing pact by code */}
        {!showCreate && (
          <form onSubmit={handleJoinByCode} style={{ display: 'flex', gap: 6 }}>
            <input
              className="arcade-input"
              style={{ flex: 1, padding: '7px 9px', fontSize: '0.72rem' }}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder={t.mPactJoinPlaceholder}
              maxLength={14}
            />
            <button
              type="submit"
              className="btn-arcade btn-green btn-sm"
              style={{ padding: '7px 11px', fontSize: '0.5rem', flexShrink: 0 }}
              disabled={submitting || !joinCode.trim()}
            >
              {t.mPactJoinBtn}
            </button>
          </form>
        )}

        {/* Create Pact Form */}
        {showCreate && (
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
            <div className="m-preset-strip">
              {presets.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  className="m-preset-chip"
                  onClick={() => {
                    sfx.click();
                    setTitle(pr.title);
                    setTargetGoals(pr.targetGoals);
                    setDurationDays(pr.durationDays);
                    setStakeKp(pr.stakeKp);
                  }}
                >
                  {pr.icon} {pr.label}
                </button>
              ))}
            </div>

            <input
              className="arcade-input"
              style={{ padding: '8px 10px', fontSize: '0.76rem' }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.mPactTitlePlaceholder}
              required
              maxLength={100}
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              <div>
                <div style={{ fontSize: '0.56rem', color: '#94a3b8', marginBottom: 3 }}>{t.mPactTargetLabel}</div>
                <select
                  className="arcade-select"
                  style={{ padding: '6px 8px', fontSize: '0.7rem' }}
                  value={targetGoals}
                  onChange={(e) => setTargetGoals(Number(e.target.value))}
                >
                  {[3, 4, 5, 7, 10, 15].map((n) => (
                    <option key={n} value={n}>
                      {n} {lang === 'en' ? 'points' : 'punti'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div style={{ fontSize: '0.56rem', color: '#94a3b8', marginBottom: 3 }}>{t.mPactDurationLabel}</div>
                <select
                  className="arcade-select"
                  style={{ padding: '6px 8px', fontSize: '0.7rem' }}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                >
                  {[3, 7, 14, 30].map((d) => (
                    <option key={d} value={d}>
                      {d} {lang === 'en' ? 'days' : 'giorni'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div style={{ fontSize: '0.56rem', color: '#94a3b8', marginBottom: 3 }}>{t.mPactStakeLabel}</div>
                <select
                  className="arcade-select"
                  style={{ padding: '6px 8px', fontSize: '0.7rem' }}
                  value={stakeKp}
                  onChange={(e) => setStakeKp(Number(e.target.value))}
                >
                  {[50, 100, 150, 250].map((kp) => (
                    <option key={kp} value={kp}>
                      {kp} KP
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              style={{
                background: '#080412',
                border: '1px solid #36235e',
                padding: '7px 9px',
                fontSize: '0.62rem',
                color: '#cbd5e1',
                lineHeight: 1.4,
              }}
            >
              {t.mPactRulesSummary(stakeKp, Math.max(20, Math.round(stakeKp * 0.5)))}
            </div>

            <button
              type="submit"
              className="btn-arcade btn-gold"
              style={{ width: '100%', padding: '10px', fontSize: '0.56rem' }}
              disabled={submitting}
            >
              {submitting ? t.savingBtn : t.mPactSubmitBtn}
            </button>
          </form>
        )}
      </div>

      {/* Pacts List */}
      {loading ? (
        <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 30, fontSize: '0.6rem' }}>
          {t.loadingText}
        </div>
      ) : pacts.length === 0 ? (
        <div
          className="arcade-panel"
          style={{ textAlign: 'center', padding: '26px 14px', borderStyle: 'dashed', color: '#94a3b8', fontSize: '0.72rem' }}
        >
          <div className="font-arcade glow-gold" style={{ fontSize: '0.6rem', marginBottom: 8 }}>
            {t.mPactEmptyTitle}
          </div>
          {t.mPactEmptyBody}
        </div>
      ) : (
        pacts.map((pact) => {
          const isCreator = pact.creatorId === currentUser.id;
          const isCompleted = pact.status === 'completed' || pact.status === 'settled';
          const statusColor =
            pact.status === 'active'
              ? '#39ff14'
              : pact.status === 'pending'
                ? '#ffd000'
                : isCompleted
                  ? '#00f0ff'
                  : '#94a3b8';
          const cPct = Math.min(100, Math.round((pact.creatorProgress / Math.max(1, pact.targetGoals)) * 100));
          const partnerProg = pact.challengerProgress ?? pact.partnerProgress ?? 0;
          const pPct = Math.min(100, Math.round((partnerProg / Math.max(1, pact.targetGoals)) * 100));

          const renderMemberMini = (member, progress, pct, highlight, lastCheckinAt) => {
            const arch = ARCHETYPES[member?.archetype] || ARCHETYPES.scorch_wraith;
            const lastMs = parseIsoMs(lastCheckinAt);
            const cooldownMins =
              lastMs > 0 && Date.now() - lastMs < 5 * 60 * 1000
                ? Math.max(1, Math.ceil((5 * 60 * 1000 - (Date.now() - lastMs)) / 60000))
                : 0;
            const canUndo =
              highlight &&
              pact.status === 'active' &&
              progress > 0 &&
              lastMs > 0 &&
              Date.now() - lastMs < 10 * 60 * 1000;
            const showPips = pact.targetGoals <= 10;

            return (
              <div
                style={{
                  background: '#080412',
                  border: `1.5px solid ${highlight ? '#00f0ff' : '#2f1f54'}`,
                  padding: 7,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  minWidth: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {member ? (
                    <div
                      style={{
                        width: 28,
                        height: 30,
                        background: '#05020d',
                        border: `1px solid ${arch.primaryColor}`,
                        flexShrink: 0,
                        overflow: 'hidden',
                      }}
                    >
                      <FighterPreview
                        archetype={member.archetype}
                        skin={member.activeSkin || 'default'}
                        upgrades={member.upgrades}
                        width={28}
                        height={30}
                        scale={0.64}
                        showPedestal={false}
                        minimalAura
                      />
                    </div>
                  ) : (
                    <div
                      style={{
                        width: 28,
                        height: 30,
                        display: 'grid',
                        placeItems: 'center',
                        background: '#05020d',
                        border: '1px dashed #ffd000',
                        fontSize: '0.8rem',
                      }}
                    >
                      ?
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        color: member ? '#fff' : '#ffd000',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {member ? member.displayName : t.mPactWaitingFriend}
                    </div>
                    <div className="font-arcade" style={{ fontSize: '0.46rem', color: pct >= 100 ? '#39ff14' : '#00f0ff' }}>
                      {progress}/{pact.targetGoals} ✓
                    </div>
                  </div>
                </div>
                <div className="stat-bar-track" style={{ height: 7 }}>
                  <div
                    className="stat-bar-fill"
                    style={{
                      width: `${pct}%`,
                      background: pct >= 100 ? '#39ff14' : highlight ? '#00f0ff' : '#ff2a85',
                    }}
                  />
                </div>
                {showPips && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                    {Array.from({ length: pact.targetGoals }).map((_, idx) => {
                      const done = idx < progress;
                      return (
                        <span
                          key={idx}
                          style={{
                            width: 12,
                            height: 12,
                            display: 'grid',
                            placeItems: 'center',
                            fontSize: '0.48rem',
                            border: `1px solid ${done ? '#39ff14' : '#36235e'}`,
                            background: done ? 'rgba(57,255,20,0.22)' : '#05020d',
                            color: done ? '#39ff14' : '#475569',
                          }}
                        >
                          {done ? '✓' : ''}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Direct per-person check-in control right inside YOUR column on active pacts! */}
                {highlight && pact.status === 'active' && (
                  <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                    {progress >= pact.targetGoals ? (
                      <div
                        className="font-arcade glow-green"
                        style={{
                          flex: 1,
                          textAlign: 'center',
                          fontSize: '0.44rem',
                          padding: '5px 4px',
                          background: 'rgba(57,255,20,0.12)',
                          border: '1px solid #39ff14',
                        }}
                      >
                        {t.mPactCheckinDone}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-arcade btn-green btn-sm"
                        style={{ flex: 1, padding: '6px 4px', fontSize: '0.46rem' }}
                        disabled={busyId === pact.id}
                        onClick={() => handleCheckin(pact)}
                      >
                        {cooldownMins > 0 ? t.mPactCheckinCooldown(cooldownMins) : t.mPactCheckinBtn}
                      </button>
                    )}
                    {canUndo && (
                      <button
                        type="button"
                        className="btn-arcade btn-sm"
                        style={{ padding: '6px 6px', fontSize: '0.42rem', color: '#94a3b8' }}
                        disabled={busyId === pact.id}
                        onClick={() => handleUndoCheckin(pact)}
                      >
                        {t.mPactUndoBtn}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          };

          return (
            <div
              key={pact.id}
              className="arcade-panel"
              style={{
                padding: isMobile ? 10 : 14,
                borderColor: statusColor,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="pixel-badge" style={{ color: statusColor, fontSize: '0.46rem' }}>
                    {pact.status === 'active'
                      ? t.mPactStatusActive
                      : pact.status === 'pending'
                        ? t.mPactStatusPending
                        : t.mPactStatusSettled}
                  </span>
                  <span className="pixel-badge" style={{ color: '#ffd000', fontSize: '0.46rem' }}>
                    💰 {pact.stakeKp} KP
                  </span>
                  <span style={{ fontSize: '0.58rem', color: '#94a3b8' }}>#{pact.code}</span>
                </div>
                {pact.status === 'active' && (
                  <span style={{ fontSize: '0.62rem', color: '#ffd000' }}>⏱ {formatTimeLeft(pact.endsAt, lang)}</span>
                )}
              </div>

              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#fff' }}>🤝 {pact.title}</div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                {renderMemberMini(
                  pact.creator,
                  pact.creatorProgress,
                  cPct,
                  pact.creatorId === currentUser.id,
                  pact.creatorLastCheckinAt
                )}
                {renderMemberMini(
                  pact.challenger || pact.partner,
                  partnerProg,
                  pPct,
                  (pact.challengerId || pact.partnerId) === currentUser.id,
                  pact.challengerLastCheckinAt
                )}
              </div>

              {pact.status === 'active' && (
                <input
                  className="arcade-input"
                  style={{ padding: '5px 8px', fontSize: '0.64rem' }}
                  value={noteByPact[pact.id] || ''}
                  onChange={(e) => setNoteByPact((prev) => ({ ...prev, [pact.id]: e.target.value }))}
                  placeholder={t.mPactCheckinNotePlaceholder}
                  maxLength={100}
                />
              )}

              {Array.isArray(pact.checkins) && pact.checkins.length > 0 && (
                <div
                  style={{
                    background: '#06030f',
                    border: '1px solid #241744',
                    padding: '6px 8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div className="font-arcade" style={{ fontSize: '0.4rem', color: '#94a3b8', marginBottom: 1 }}>
                    {t.mPactLogTitle}
                  </div>
                  {pact.checkins.slice(0, 5).map((ck) => (
                    <div
                      key={ck.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 6,
                        fontSize: '0.6rem',
                        color: '#cbd5e1',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <strong style={{ color: ck.userId === currentUser.id ? '#00f0ff' : '#ff2a85' }}>
                          {ck.displayName}
                        </strong>{' '}
                        <span style={{ color: '#39ff14' }}>✓ +1</span>
                        {ck.note ? ` — "${ck.note}"` : ''}
                      </span>
                      <span style={{ color: '#64748b', flexShrink: 0 }}>{formatCheckinTime(ck.createdAt, lang)}</span>
                    </div>
                  ))}
                </div>
              )}

              {isCompleted && pact.outcome && (
                <div
                  style={{
                    background: '#080412',
                    border: '1px solid #00f0ff',
                    padding: '6px 9px',
                    fontSize: '0.64rem',
                    color: '#00f0ff',
                    textAlign: 'center',
                  }}
                >
                  {pact.outcome === 'both_won'
                    ? t.mPactOutcomeBothWon
                    : pact.outcome === 'both_failed'
                      ? t.mPactOutcomeBothFailed
                      : pact.winnerId === currentUser.id
                        ? t.mPactOutcomeYouWon(pact.stakeKp)
                        : t.mPactOutcomeYouLost(pact.stakeKp)}
                </div>
              )}

              {pact.status === 'pending' && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-arcade btn-gold btn-sm"
                    style={{ flex: 1, padding: '7px 8px', fontSize: '0.48rem' }}
                    onClick={() => sharePactLink(pact)}
                  >
                    {t.mPactShareLinkBtn}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    style={{ padding: '7px 9px', fontSize: '0.48rem' }}
                    onClick={() => handleSharePactCard(pact)}
                  >
                    📤 STORY
                  </button>
                  {isCreator && (
                    <button
                      type="button"
                      className="btn-arcade btn-red btn-sm"
                      style={{ padding: '7px 9px', fontSize: '0.48rem' }}
                      disabled={busyId === pact.id}
                      onClick={() => handleCancelPact(pact)}
                    >
                      ✕
                    </button>
                  )}
                </div>
              )}

              {pact.status === 'active' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    style={{ padding: '5px 9px', fontSize: '0.46rem' }}
                    onClick={() => handleSharePactCard(pact)}
                  >
                    📤 {t.mStoryBtnShort}
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

export function PactInviteModal({ code, currentUser, onAccepted, onClose, onNotify }) {
  const { lang, t, translateError } = useI18n();
  const [pact, setPact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/pacts/${encodeURIComponent(code)}`)
      .then((res) => {
        setPact(res.pact);
        setError('');
      })
      .catch((err) => setError(translateError(err.message)))
      .finally(() => setLoading(false));
  }, [code, translateError]);

  const handleAccept = async () => {
    setAccepting(true);
    try {
      const res = await apiRequest(`/pacts/${encodeURIComponent(code)}/accept`, {
        method: 'POST',
        body: {},
      });
      sfx.fightGong();
      triggerHaptic(30);
      onNotify?.({
        tone: 'green',
        title: t.mPactAcceptedTitle,
        body: t.mPactAcceptedBody(res.pact.title),
      });
      onAccepted?.(res.pact);
      onClose();
    } catch (err) {
      sfx.downgrade();
      setError(translateError(err.message));
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box arcade-panel arcade-panel-gold" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.68rem' }}>
            🤝 {t.mPactInviteTitle}
          </div>
          <button type="button" className="btn-arcade btn-red btn-sm" onClick={onClose}>
            {t.close}
          </button>
        </div>

        {loading ? (
          <div className="font-arcade glow-cyan" style={{ textAlign: 'center', padding: 28, fontSize: '0.62rem' }}>
            {t.loadingText}
          </div>
        ) : error ? (
          <div className="arcade-panel-red" style={{ padding: 12, fontSize: '0.72rem', color: '#fecdd3' }}>
            ⚠ {error}
          </div>
        ) : pact ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'center' }}>
            {pact.creator && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <FighterPreview
                  archetype={pact.creator.archetype}
                  upgrades={pact.creator.upgrades}
                  width={130}
                  height={130}
                  scale={2.7}
                  showPedestal
                />
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.64rem', marginTop: 4 }}>
                  {pact.creator.displayName} {pact.creator.playerTag}
                </div>
              </div>
            )}

            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>{pact.title}</div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              <div style={{ background: '#080412', border: '1px solid #39ff14', padding: 7 }}>
                <div style={{ fontSize: '0.52rem', color: '#94a3b8' }}>{t.mPactTargetLabel}</div>
                <div className="font-arcade glow-green" style={{ fontSize: '0.66rem', marginTop: 3 }}>
                  {pact.targetGoals} ✓
                </div>
              </div>
              <div style={{ background: '#080412', border: '1px solid #ffd000', padding: 7 }}>
                <div style={{ fontSize: '0.52rem', color: '#94a3b8' }}>{t.mPactStakeLabel}</div>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.66rem', marginTop: 3 }}>
                  {pact.stakeKp} KP
                </div>
              </div>
              <div style={{ background: '#080412', border: '1px solid #00f0ff', padding: 7 }}>
                <div style={{ fontSize: '0.52rem', color: '#94a3b8' }}>{t.mPactDurationLabel}</div>
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.66rem', marginTop: 3 }}>
                  {pact.durationDays}{lang === 'en' ? 'D' : 'G'}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '0.66rem', color: '#cbd5e1', lineHeight: 1.45 }}>
              {t.mPactRulesSummary(pact.stakeKp, Math.max(20, Math.round(pact.stakeKp * 0.5)))}
            </div>

            {pact.status === 'pending' && pact.creatorId !== currentUser?.id ? (
              <button
                type="button"
                className="btn-arcade btn-green"
                style={{ width: '100%', padding: 12 }}
                disabled={accepting}
                onClick={handleAccept}
              >
                {accepting ? t.loadingText : t.mPactAcceptBtn}
              </button>
            ) : (
              <div style={{ fontSize: '0.68rem', color: '#ffd000' }}>
                {pact.creatorId === currentUser?.id ? t.mPactOwnNotice : t.mPactAlreadyStarted}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
