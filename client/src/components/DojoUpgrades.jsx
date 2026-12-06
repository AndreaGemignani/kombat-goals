import React, { useEffect, useRef, useState } from 'react';
import {
  ARCHETYPES,
  GEAR_UPGRADES,
  STAT_UPGRADES,
  getStatUpgradeCost,
} from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

export default function DojoUpgrades({ user, events = [], onUserUpdated, onRefreshAll, onNotify }) {
  const {
    t,
    translateError,
    localizeArchetype,
    localizeStatUpgrade,
    localizeGearUpgrade,
    localizeUpgradeName,
    localizeEvent,
  } = useI18n();
  const isMobile = useIsMobile();

  const [buyingId, setBuyingId] = useState(null);
  const [previewPose, setPreviewPose] = useState('idle');
  const [mobileSubTab, setMobileSubTab] = useState('stats'); // stats | gear | log
  const scrollAreaRef = useRef(null);

  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
  }, [mobileSubTab]);

  const arch = localizeArchetype(ARCHETYPES[user.archetype] || ARCHETYPES.scorch_wraith);
  const stats = user.stats;

  const cyclePose = () => {
    const order = ['punch', 'kick', 'special', 'victory', 'idle'];
    const next = order[(order.indexOf(previewPose) + 1) % order.length];
    sfx.click();
    triggerHaptic(10);
    setPreviewPose(next);
  };

  const handleBuy = async (upgradeId) => {
    setBuyingId(upgradeId);
    try {
      const res = await apiRequest('/upgrades/buy', {
        method: 'POST',
        body: { upgradeId },
      });
      sfx.upgradeBuy();
      triggerHaptic(22);
      onUserUpdated(res.user);
      setPreviewPose('victory');
      setTimeout(() => setPreviewPose('idle'), 950);
      onNotify({
        tone: 'gold',
        title: t.powerUpBoughtTitle,
        body: t.powerUpBoughtBody(
          localizeUpgradeName(upgradeId, res.name),
          res.cost,
          res.user.stats.powerLevel
        ),
      });
      if (onRefreshAll) onRefreshAll();
    } catch (err) {
      sfx.downgrade();
      onNotify({ tone: 'red', title: t.insufficientKpTitle, body: translateError(err.message) });
    } finally {
      setBuyingId(null);
    }
  };

  // =========================================================================
  // MOBILE STICKY LIVE-EVOLVING FIGHTER STAGE + SUB-TABBED ARMORY
  // =========================================================================
  if (isMobile) {
    const miniStats = [
      { code: 'HP', val: stats.hp, max: 460, color: '#39ff14', text: `${stats.hp}` },
      { code: 'ATK', val: stats.atk, max: 72, color: '#ff2a55', text: `${stats.atk}` },
      { code: 'DEF', val: stats.def, max: 52, color: '#00f0ff', text: `${stats.def}` },
      { code: 'SPD', val: stats.spd, max: 48, color: '#ffd000', text: `${stats.spd}` },
      { code: 'SPC', val: stats.spc, max: 66, color: '#c026d3', text: `${stats.spc}` },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* STICKY TOP LIVE FIGHTER STAGE (Always visible while buying upgrades!) */}
        <div className="m-dojo-stage">
          <div
            className="m-dojo-canvas-box"
            style={{ borderColor: arch.primaryColor }}
            onClick={cyclePose}
          >
            <FighterPreview
              archetype={user.archetype}
              upgrades={user.upgrades}
              stats={stats}
              width={116}
              height={112}
              scale={2.2}
              pose={previewPose}
            />
            <div style={{ fontSize: '0.46rem', color: '#94a3b8', marginTop: 2 }} className="font-arcade">
              {t.mTapFighterHint}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, marginBottom: 4 }}>
              <span className="font-arcade" style={{ fontSize: '0.6rem', color: arch.primaryColor, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {arch.name}
              </span>
              <span className="font-arcade glow-gold" style={{ fontSize: '0.58rem', flexShrink: 0 }}>
                💰{user.points}
              </span>
            </div>

            {miniStats.map((row) => (
              <div key={row.code} className="m-mini-stat-row">
                <span style={{ color: '#cbd5e1', fontWeight: 700 }}>{row.code}</span>
                <div className="m-mini-track">
                  <div
                    className="stat-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.round((row.val / row.max) * 100))}%`,
                      background: row.color,
                    }}
                  />
                </div>
                <span style={{ color: row.color, textAlign: 'right', fontWeight: 700 }}>{row.text}</span>
              </div>
            ))}

            {user.downgradeCount > 0 && (
              <div style={{ fontSize: '0.58rem', color: '#fda4af', marginTop: 3 }}>
                ⚠ Downgrades: <strong>{user.downgradeCount}</strong>
              </div>
            )}
          </div>
        </div>

        {/* 3-Tab Sub-Switcher */}
        <div className="m-seg-bar" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <button
            type="button"
            className={`m-seg-btn ${mobileSubTab === 'stats' ? 'active-cyan' : ''}`}
            onClick={() => {
              sfx.click();
              setMobileSubTab('stats');
            }}
          >
            {t.mDojoTabStats}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${mobileSubTab === 'gear' ? 'active-pink' : ''}`}
            onClick={() => {
              sfx.click();
              setMobileSubTab('gear');
            }}
          >
            {t.mDojoTabGear}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${mobileSubTab === 'log' ? 'active-gold' : ''}`}
            onClick={() => {
              sfx.click();
              setMobileSubTab('log');
            }}
          >
            {t.mDojoTabLog}
          </button>
        </div>

        {/* Internal Scrollable Upgrade Tray */}
        <div ref={scrollAreaRef} className="m-scroll-area">
          {mobileSubTab === 'stats' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {STAT_UPGRADES.map((rawU) => {
                const u = localizeStatUpgrade(rawU);
                const lvl = user.upgrades[u.id] || 0;
                const cost = getStatUpgradeCost(u.id, lvl);
                const isMax = cost === null;
                const canAfford = !isMax && user.points >= cost;

                return (
                  <div
                    key={u.id}
                    style={{
                      background: '#090514',
                      border: `2px solid ${canAfford ? u.color : '#2f1f54'}`,
                      padding: '10px 11px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="font-arcade" style={{ fontSize: '0.6rem', color: u.color }}>
                          {u.icon} {u.name}
                        </div>
                        <div style={{ fontSize: '0.66rem', color: '#cbd5e1', marginTop: 2 }}>
                          {u.bonusPerLevel}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`btn-arcade btn-sm ${canAfford ? 'btn-gold' : ''}`}
                        style={{ flexShrink: 0, padding: '8px 10px', fontSize: '0.54rem' }}
                        disabled={isMax || !canAfford || buyingId === u.id}
                        onClick={() => handleBuy(u.id)}
                      >
                        {isMax ? 'MAX' : buyingId === u.id ? '...' : `${cost} KP`}
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ display: 'flex', gap: 3, flex: 1 }}>
                        {Array.from({ length: u.maxLevel }).map((_, i) => (
                          <div
                            key={i}
                            style={{
                              flex: 1,
                              height: 6,
                              background: i < lvl ? u.color : '#1f133b',
                              boxShadow: i < lvl ? `0 0 5px ${u.color}` : 'none',
                            }}
                          />
                        ))}
                      </div>
                      <span className="font-arcade" style={{ fontSize: '0.5rem', color: '#94a3b8' }}>
                        {lvl}/{u.maxLevel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {mobileSubTab === 'gear' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {GEAR_UPGRADES.map((rawG) => {
                const g = localizeGearUpgrade(rawG);
                const owned = (user.upgrades[g.id] || 0) > 0;
                const canAfford = !owned && user.points >= g.cost;

                return (
                  <div
                    key={g.id}
                    style={{
                      background: owned ? `${g.color}18` : '#090514',
                      border: `2px solid ${owned ? g.color : canAfford ? '#ffd000' : '#2f1f54'}`,
                      padding: 11,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className="font-arcade" style={{ fontSize: '0.6rem', color: g.color }}>
                        {g.icon} {g.name}
                      </span>
                      <span className="pixel-badge" style={{ color: owned ? '#39ff14' : '#ffd000', fontSize: '0.48rem' }}>
                        {owned ? t.gearActiveBadge : `TIER ${g.tier}`}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#e2e8f0', lineHeight: 1.4 }}>{g.desc}</div>
                    <button
                      type="button"
                      className={`btn-arcade btn-sm ${owned ? 'btn-green' : canAfford ? 'btn-pink' : ''}`}
                      disabled={owned || !canAfford || buyingId === g.id}
                      onClick={() => handleBuy(g.id)}
                      style={{ width: '100%' }}
                    >
                      {owned ? t.gearEquippedBtn : buyingId === g.id ? t.gearUnlockingBtn : t.gearUnlockBtn(g.cost)}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {mobileSubTab === 'log' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {events.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 28, fontSize: '0.74rem', color: '#94a3b8' }}>
                  {t.chronicleEmpty}
                </div>
              ) : (
                events.map((rawEv) => {
                  const ev = localizeEvent(rawEv);
                  const isBad = ev.type === 'downgrade' || ev.type === 'goal_failed';
                  const isGood = ev.type === 'goal_completed' || ev.type === 'pvp_win' || ev.type === 'upgrade_bought';
                  return (
                    <div
                      key={ev.id}
                      style={{
                        background: '#080412',
                        borderLeft: `3px solid ${isBad ? '#ff1e3c' : isGood ? '#39ff14' : '#00f0ff'}`,
                        padding: '8px 10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: '0.68rem',
                      }}
                    >
                      <div style={{ minWidth: 0, overflowWrap: 'break-word' }}>
                        <div style={{ color: isBad ? '#fda4af' : '#f8fafc', fontWeight: 700 }}>{ev.title}</div>
                        <div style={{ color: '#94a3b8', fontSize: '0.62rem' }}>{ev.details}</div>
                      </div>
                      <div
                        style={{
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          color: ev.points_delta > 0 ? '#39ff14' : ev.points_delta < 0 ? '#ff1e3c' : '#94a3b8',
                        }}
                      >
                        {ev.points_delta > 0 ? `+${ev.points_delta}` : ev.points_delta < 0 ? `${ev.points_delta}` : 'ARENA'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP DOJO (> 860px) — 100% Preserved
  // =========================================================================
  return (
    <div className="grid-dojo">
      <div className="arcade-panel arcade-panel-gold" style={{ padding: 18 }}>
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          <div className="pixel-badge" style={{ color: stats.rank.color, marginBottom: 6 }}>
            RANK {stats.rank.badge} • {stats.rank.name}
          </div>
          <div className="font-arcade" style={{ fontSize: '0.92rem', color: arch.primaryColor }}>
            {user.displayName}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
            {arch.name} — {arch.clan}
          </div>
        </div>

        <div
          style={{
            background: '#080412',
            border: `2px solid ${arch.primaryColor}`,
            padding: '10px 8px',
            marginBottom: 14,
          }}
        >
          <FighterPreview
            archetype={user.archetype}
            upgrades={user.upgrades}
            stats={stats}
            width={220}
            height={200}
            scale={3.7}
            pose={previewPose}
          />
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {['idle', 'punch', 'kick', 'special', 'victory'].map((p) => (
              <button
                key={p}
                type="button"
                className="btn-arcade btn-sm"
                style={{ padding: '4px 7px', fontSize: '0.5rem' }}
                onClick={() => {
                  sfx.click();
                  setPreviewPose(p);
                }}
              >
                {p.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="font-arcade glow-cyan" style={{ fontSize: '0.68rem', marginBottom: 10 }}>
          {t.combatStatsTitle}
        </div>

        {[
          { label: 'POWER LEVEL', val: stats.powerLevel, max: 1300, color: '#ffd000', text: `${stats.powerLevel} PWR` },
          { label: 'HP MAX', val: stats.hp, max: 460, color: '#39ff14', text: `${stats.hp} HP` },
          { label: t.statAttack, val: stats.atk, max: 72, color: '#ff2a55', text: `${stats.atk} ATK` },
          { label: t.statDefense, val: stats.def, max: 52, color: '#00f0ff', text: `${stats.def} (${Math.round(stats.damageReduction * 100)}% DR)` },
          { label: t.statSpeedCrit, val: stats.spd, max: 48, color: '#ffd000', text: `${stats.spd} (${Math.round(stats.critChance * 100)}% CRIT)` },
          { label: t.statSpecialSpirit, val: stats.spc, max: 66, color: '#c026d3', text: `${stats.spc} (x${stats.specialPower.toFixed(2)})` },
        ].map((row) => (
          <div key={row.label} style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: '0.68rem', marginBottom: 3 }}>
              <span style={{ color: '#cbd5e1' }}>{row.label}</span>
              <span style={{ color: row.color }}>{row.text}</span>
            </div>
            <div className="stat-bar-track">
              <div
                className="stat-bar-fill"
                style={{
                  width: `${Math.min(100, Math.round((row.val / row.max) * 100))}%`,
                  background: row.color,
                  boxShadow: `0 0 8px ${row.color}`,
                }}
              />
            </div>
          </div>
        ))}

        <div
          style={{
            marginTop: 14,
            padding: 10,
            background: '#080412',
            border: '1px solid #36235e',
            fontSize: '0.68rem',
          }}
        >
          <div style={{ color: '#94a3b8', marginBottom: 6 }}>{t.activeGearTitle}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {GEAR_UPGRADES.map((rawG) => {
              const g = localizeGearUpgrade(rawG);
              const owned = (user.upgrades[g.id] || 0) > 0;
              return (
                <span
                  key={g.id}
                  className="pixel-badge"
                  style={{
                    color: owned ? g.color : '#475569',
                    opacity: owned ? 1 : 0.45,
                  }}
                >
                  {g.icon} {g.visualTag}
                </span>
              );
            })}
          </div>
        </div>

        {user.downgradeCount > 0 && (
          <div
            className="arcade-panel-red"
            style={{ marginTop: 12, padding: 10, fontSize: '0.68rem', color: '#fecdd3' }}
          >
            {t.downgradesNoticePre} <strong>{user.downgradeCount}</strong> {t.downgradesNoticeEnd}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="arcade-panel arcade-panel-cyan" style={{ padding: 18 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 14,
            }}
          >
            <div>
              <div className="font-arcade glow-cyan" style={{ fontSize: '0.82rem' }}>
                {t.dojoStatsTitle}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
                {t.dojoStatsSubtitle}
              </div>
            </div>
            <div
              className="font-arcade glow-gold"
              style={{
                background: '#080412',
                border: '2px solid var(--neon-gold)',
                padding: '8px 14px',
                fontSize: '0.8rem',
              }}
            >
              💰 {user.points} KP
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {STAT_UPGRADES.map((rawU) => {
              const u = localizeStatUpgrade(rawU);
              const lvl = user.upgrades[u.id] || 0;
              const cost = getStatUpgradeCost(u.id, lvl);
              const isMax = cost === null;
              const canAfford = !isMax && user.points >= cost;

              return (
                <div
                  key={u.id}
                  style={{
                    background: '#090514',
                    border: `2px solid ${canAfford ? u.color : '#2f1f54'}`,
                    padding: 13,
                    minWidth: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: 6,
                        marginBottom: 8,
                      }}
                    >
                      <span
                        className="font-arcade"
                        style={{ fontSize: '0.64rem', lineHeight: 1.5, color: u.color, minWidth: 0 }}
                      >
                        {u.icon} {u.name}
                      </span>
                      <span className="pixel-badge" style={{ color: '#fff', flexShrink: 0 }}>
                        LV.{lvl}/{u.maxLevel}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#cbd5e1', marginBottom: 6 }}>{u.desc}</div>
                    <div style={{ fontSize: '0.7rem', color: u.color }}>{u.bonusPerLevel}</div>

                    <div style={{ display: 'flex', gap: 3, marginTop: 8 }}>
                      {Array.from({ length: u.maxLevel }).map((_, i) => (
                        <div
                          key={i}
                          style={{
                            flex: 1,
                            height: 6,
                            background: i < lvl ? u.color : '#1f133b',
                            boxShadow: i < lvl ? `0 0 6px ${u.color}` : 'none',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${canAfford ? 'btn-gold' : ''}`}
                    disabled={isMax || !canAfford || buyingId === u.id}
                    onClick={() => handleBuy(u.id)}
                    style={{ width: '100%' }}
                  >
                    {isMax
                      ? t.maxLevelBtn
                      : buyingId === u.id
                        ? t.upgradingBtn
                        : t.buyLevelBtn(lvl + 1, cost)}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="arcade-panel arcade-panel-pink" style={{ padding: 18 }}>
          <div className="font-arcade glow-pink" style={{ fontSize: '0.82rem', marginBottom: 6 }}>
            {t.armoryTitle}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: 14 }}>
            {t.armorySubtitle}
          </div>

          <div className="grid-2" style={{ gap: 12 }}>
            {GEAR_UPGRADES.map((rawG) => {
              const g = localizeGearUpgrade(rawG);
              const owned = (user.upgrades[g.id] || 0) > 0;
              const canAfford = !owned && user.points >= g.cost;

              return (
                <div
                  key={g.id}
                  style={{
                    background: owned ? `${g.color}16` : '#090514',
                    border: `2px solid ${owned ? g.color : canAfford ? '#ffd000' : '#2f1f54'}`,
                    padding: 14,
                    minWidth: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: 6,
                        marginBottom: 8,
                      }}
                    >
                      <span
                        className="font-arcade"
                        style={{ fontSize: '0.64rem', lineHeight: 1.5, color: g.color, minWidth: 0 }}
                      >
                        {g.icon} {g.name}
                      </span>
                      <span className="pixel-badge" style={{ color: owned ? '#39ff14' : '#ffd000', flexShrink: 0 }}>
                        {owned ? t.gearActiveBadge : `TIER ${g.tier}`}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.73rem', color: '#e2e8f0', marginBottom: 6 }}>{g.desc}</div>
                    <div style={{ fontSize: '0.68rem', color: g.color }}>★ {g.visualTag}</div>
                  </div>

                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${owned ? 'btn-green' : canAfford ? 'btn-pink' : ''}`}
                    disabled={owned || !canAfford || buyingId === g.id}
                    onClick={() => handleBuy(g.id)}
                    style={{ width: '100%' }}
                  >
                    {owned
                      ? t.gearEquippedBtn
                      : buyingId === g.id
                        ? t.gearUnlockingBtn
                        : t.gearUnlockBtn(g.cost)}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="arcade-panel" style={{ padding: 16 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.72rem', marginBottom: 10 }}>
            {t.chronicleTitle}
          </div>
          {events.length === 0 ? (
            <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{t.chronicleEmpty}</div>
          ) : (
            <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {events.map((rawEv) => {
                const ev = localizeEvent(rawEv);
                const isBad = ev.type === 'downgrade' || ev.type === 'goal_failed';
                const isGood = ev.type === 'goal_completed' || ev.type === 'pvp_win' || ev.type === 'upgrade_bought';
                return (
                  <div
                    key={ev.id}
                    style={{
                      background: '#080412',
                      borderLeft: `3px solid ${isBad ? '#ff1e3c' : isGood ? '#39ff14' : '#00f0ff'}`,
                      padding: '7px 10px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontSize: '0.72rem',
                    }}
                  >
                    <div style={{ minWidth: 0, overflowWrap: 'break-word' }}>
                      <div style={{ color: isBad ? '#fda4af' : '#f8fafc', fontWeight: 700 }}>{ev.title}</div>
                      <div style={{ color: '#94a3b8', fontSize: '0.66rem' }}>{ev.details}</div>
                    </div>
                    <div
                      style={{
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        color: ev.points_delta > 0 ? '#39ff14' : ev.points_delta < 0 ? '#ff1e3c' : '#94a3b8',
                      }}
                    >
                      {ev.points_delta > 0 ? `+${ev.points_delta} KP` : ev.points_delta < 0 ? `${ev.points_delta} KP` : 'ARENA'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
