import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ARCHETYPES,
  ARCHETYPE_LIST,
  ARCHETYPE_SWITCH_COST,
  FIGHTER_SKIN_LIST,
  GEAR_UPGRADES,
  STAT_UPGRADES,
  computeFighterStats,
  getStatUpgradeCost,
} from '@shared/constants.js';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

export default function DojoUpgrades({ user, events = [], onUserUpdated, onRefreshAll, onNotify }) {
  const {
    lang,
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
  const [mobileSubTab, setMobileSubTab] = useState('stats'); // stats | gear | style | log
  const [previewUpgradeId, setPreviewUpgradeId] = useState(null);
  const [previewSkinId, setPreviewSkinId] = useState(null);
  const [showDesktopLog, setShowDesktopLog] = useState(false);
  const scrollAreaRef = useRef(null);

  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
    setPreviewUpgradeId(null);
    setPreviewSkinId(null);
  }, [mobileSubTab]);

  const arch = localizeArchetype(ARCHETYPES[user.archetype] || ARCHETYPES.scorch_wraith);
  const stats = user.stats;

  // Live Stat Delta Preview when user taps/hovers an upgrade card!
  const previewResult = useMemo(() => {
    if (!previewUpgradeId) return null;
    const simulated = { ...user.upgrades };
    const statCfg = STAT_UPGRADES.find((s) => s.id === previewUpgradeId);
    if (statCfg) {
      if ((simulated[previewUpgradeId] || 0) >= statCfg.maxLevel) return null;
      simulated[previewUpgradeId] = (simulated[previewUpgradeId] || 0) + 1;
    } else {
      if ((simulated[previewUpgradeId] || 0) > 0) return null;
      simulated[previewUpgradeId] = 1;
    }
    const nextStats = computeFighterStats(user.archetype, simulated);
    return {
      upgrades: simulated,
      stats: nextStats,
      delta: {
        hp: nextStats.hp - stats.hp,
        atk: Math.round((nextStats.atk - stats.atk) * 10) / 10,
        def: nextStats.def - stats.def,
        spd: Math.round((nextStats.spd - stats.spd) * 10) / 10,
        spc: Math.round((nextStats.spc - stats.spc) * 10) / 10,
        pwr: nextStats.powerLevel - stats.powerLevel,
      },
    };
  }, [previewUpgradeId, user.archetype, user.upgrades, stats]);

  // Next Legendary Gear Unlock progress tracker
  const nextGearUnlock = useMemo(() => {
    const raw = GEAR_UPGRADES.find((g) => !(user.upgrades[g.id] > 0));
    if (!raw) return null;
    const g = localizeGearUpgrade(raw);
    return {
      ...g,
      missing: Math.max(0, g.cost - user.points),
      pct: Math.min(100, Math.round((user.points / g.cost) * 100)),
    };
  }, [user.upgrades, user.points, localizeGearUpgrade]);

  const cyclePose = () => {
    const order = ['punch', 'kick', 'special', 'victory', 'idle'];
    const next = order[(order.indexOf(previewPose) + 1) % order.length];
    sfx.click();
    triggerHaptic(10);
    setPreviewPose(next);
  };

  const handleSelectSkin = async (skinId) => {
    setBuyingId(`skin_${skinId}`);
    try {
      const res = await apiRequest('/dojo/skin', {
        method: 'POST',
        body: { skinId },
      });
      if (res.purchased) sfx.upgradeBuy();
      else sfx.click();
      triggerHaptic(20);
      setPreviewSkinId(null);
      onUserUpdated(res.user);
      setPreviewPose('victory');
      setTimeout(() => setPreviewPose('idle'), 900);
      if (res.purchased) {
        onNotify({
          tone: 'gold',
          title: t.mSkinUnlockedTitle,
          body: `${res.skin.icon} ${lang === 'en' ? res.skin.enName : res.skin.name} (-${res.cost} KP)`,
        });
      }
      if (onRefreshAll) onRefreshAll();
    } catch (err) {
      sfx.downgrade();
      onNotify({ tone: 'red', title: t.insufficientKpTitle, body: translateError(err.message) });
    } finally {
      setBuyingId(null);
    }
  };

  const handleSwitchArchetype = async (nextArchId) => {
    setBuyingId(`arch_${nextArchId}`);
    try {
      const res = await apiRequest('/dojo/archetype', {
        method: 'POST',
        body: { archetype: nextArchId },
      });
      sfx.upgradeBuy();
      triggerHaptic(24);
      onUserUpdated(res.user);
      setPreviewPose('special');
      setTimeout(() => setPreviewPose('idle'), 950);
      onNotify({
        tone: 'cyan',
        title: t.mArchetypeSwitchedTitle,
        body: `${ARCHETYPES[nextArchId]?.name}${res.cost > 0 ? ` (-${res.cost} KP)` : ' (FREE!)'}`,
      });
      if (onRefreshAll) onRefreshAll();
    } catch (err) {
      sfx.downgrade();
      onNotify({ tone: 'red', title: t.insufficientKpTitle, body: translateError(err.message) });
    } finally {
      setBuyingId(null);
    }
  };

  const renderStyleSection = (compact = false) => {
    const ownedSkins = Array.isArray(user.unlockedSkins) ? user.unlockedSkins : ['default'];
    const canFreeSwitch = user.canFreeArchetypeSwitch !== false;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 12 : 16 }}>
        {/* CHROMATIC SKINS */}
        <div>
          <div className="font-arcade glow-pink" style={{ fontSize: compact ? '0.56rem' : '0.78rem', marginBottom: 4 }}>
            {t.mSkinsTitle}
          </div>
          <div style={{ fontSize: compact ? '0.62rem' : '0.72rem', color: '#94a3b8', marginBottom: 8 }}>
            {t.mSkinsSub}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(175px, 1fr))', gap: 8 }}>
            {FIGHTER_SKIN_LIST.map((skin) => {
              const owned = ownedSkins.includes(skin.id) || skin.cost === 0;
              const equipped = (user.activeSkin || 'default') === skin.id;
              const canAfford = owned || user.points >= skin.cost;
              return (
                <div
                  key={skin.id}
                  onMouseEnter={() => setPreviewSkinId(skin.id)}
                  onMouseLeave={() => setPreviewSkinId(null)}
                  onClick={() => setPreviewSkinId(skin.id)}
                  style={{
                    background: equipped ? `${skin.badgeColor}20` : '#090514',
                    border: `2px solid ${equipped ? '#39ff14' : skin.badgeColor}`,
                    padding: 9,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <FighterPreview
                    archetype={user.archetype}
                    skin={skin.id}
                    upgrades={user.upgrades}
                    stats={stats}
                    width={84}
                    height={86}
                    scale={1.8}
                    showPedestal={false}
                    minimalAura
                  />
                  <div className="font-arcade" style={{ fontSize: '0.48rem', color: skin.badgeColor, textAlign: 'center' }}>
                    {skin.icon} {lang === 'en' ? skin.enName : skin.name}
                  </div>
                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${equipped ? 'btn-green' : owned ? '' : canAfford ? 'btn-gold' : ''}`}
                    style={{ width: '100%', padding: '6px 4px', fontSize: '0.46rem' }}
                    disabled={equipped || !canAfford || buyingId === `skin_${skin.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectSkin(skin.id);
                    }}
                  >
                    {equipped
                      ? t.mSkinEquippedBtn
                      : buyingId === `skin_${skin.id}`
                        ? '...'
                        : owned
                          ? t.mSkinEquipBtn
                          : t.mSkinBuyBtn(skin.cost)}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* ARCHETYPE CLASS SWITCH */}
        <div>
          <div className="font-arcade glow-cyan" style={{ fontSize: compact ? '0.56rem' : '0.78rem', marginBottom: 4 }}>
            {t.mArchetypeSwitchTitle}
          </div>
          <div style={{ fontSize: compact ? '0.62rem' : '0.72rem', color: '#94a3b8', marginBottom: 8 }}>
            {t.mArchetypeSwitchSub}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(175px, 1fr))', gap: 8 }}>
            {ARCHETYPE_LIST.map((rawA) => {
              const a = localizeArchetype(rawA);
              const isCurrent = user.archetype === a.id;
              const cost = canFreeSwitch ? 0 : ARCHETYPE_SWITCH_COST;
              const canAfford = isCurrent || cost === 0 || user.points >= cost;
              return (
                <div
                  key={a.id}
                  style={{
                    background: isCurrent ? `${a.primaryColor}20` : '#090514',
                    border: `2px solid ${isCurrent ? '#39ff14' : '#2f1f54'}`,
                    padding: 9,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <FighterPreview
                    archetype={a.id}
                    skin={user.activeSkin || 'default'}
                    upgrades={user.upgrades}
                    width={78}
                    height={80}
                    scale={1.7}
                    showPedestal={false}
                    minimalAura
                  />
                  <div className="font-arcade" style={{ fontSize: '0.46rem', color: a.primaryColor, textAlign: 'center' }}>
                    {a.name}
                  </div>
                  <div style={{ fontSize: '0.56rem', color: '#94a3b8', textAlign: 'center' }}>⚡ {a.specialName}</div>
                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${isCurrent ? 'btn-green' : canFreeSwitch ? 'btn-gold' : ''}`}
                    style={{ width: '100%', padding: '6px 4px', fontSize: '0.44rem' }}
                    disabled={isCurrent || !canAfford || buyingId === `arch_${a.id}`}
                    onClick={() => handleSwitchArchetype(a.id)}
                  >
                    {isCurrent
                      ? t.mArchetypeCurrentBadge
                      : buyingId === `arch_${a.id}`
                        ? '...'
                        : canFreeSwitch
                          ? t.mArchetypeSwitchFreeBtn
                          : t.mArchetypeSwitchCostBtn(cost)}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const handleBuy = async (upgradeId) => {
    setBuyingId(upgradeId);
    try {
      const res = await apiRequest('/upgrades/buy', {
        method: 'POST',
        body: { upgradeId },
      });
      sfx.upgradeBuy();
      triggerHaptic(24);
      setPreviewUpgradeId(null);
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
  // MOBILE STICKY LIVE-EVOLVING FIGHTER STAGE + NEXT UNLOCK + DELTA PREVIEW
  // =========================================================================
  if (isMobile) {
    const d = previewResult?.delta || {};
    const shownUpgrades = previewResult?.upgrades || user.upgrades;
    const shownStats = previewResult?.stats || stats;

    const miniStats = [
      { code: 'HP', val: stats.hp, delta: d.hp || 0, max: 460, color: '#39ff14' },
      { code: 'ATK', val: stats.atk, delta: d.atk || 0, max: 72, color: '#ff2a55' },
      { code: 'DEF', val: stats.def, delta: d.def || 0, max: 52, color: '#00f0ff' },
      { code: 'SPD', val: stats.spd, delta: d.spd || 0, max: 48, color: '#ffd000' },
      { code: 'SPC', val: stats.spc, delta: d.spc || 0, max: 66, color: '#c026d3' },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* STICKY TOP LIVE FIGHTER STAGE */}
        <div className="m-dojo-stage">
          <div
            className="m-dojo-canvas-box"
            style={{ borderColor: previewResult ? '#39ff14' : arch.primaryColor }}
            onClick={cyclePose}
          >
            <FighterPreview
              archetype={user.archetype}
              skin={previewSkinId || user.activeSkin || 'default'}
              upgrades={shownUpgrades}
              stats={shownStats}
              width={136}
              height={146}
              scale={2.75}
              pose={previewResult ? 'victory' : previewPose}
              heroAura
            />
            <div style={{ fontSize: '0.44rem', color: previewResult ? '#39ff14' : '#94a3b8', marginTop: 1 }} className="font-arcade">
              {previewResult ? `PREVIEW +${d.pwr} PWR` : t.mTapFighterHint}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, marginBottom: 4 }}>
              <span className="font-arcade" style={{ fontSize: '0.58rem', color: arch.primaryColor, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {arch.name}
              </span>
              <span className="font-arcade glow-gold" style={{ fontSize: '0.56rem', flexShrink: 0 }}>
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
                      width: `${Math.min(100, Math.round(((row.val + row.delta) / row.max) * 100))}%`,
                      background: row.delta > 0 ? '#39ff14' : row.color,
                    }}
                  />
                </div>
                <span style={{ color: row.delta > 0 ? '#39ff14' : row.color, textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {row.delta > 0 ? `${row.val}+${row.delta}` : row.val}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* NEXT LEGENDARY GEAR UNLOCK BAR */}
        <div
          style={{
            padding: '5px 10px',
            background: '#090415',
            borderBottom: '1px solid #2b1a4f',
            flexShrink: 0,
            cursor: nextGearUnlock ? 'pointer' : 'default',
          }}
          onClick={() => nextGearUnlock && setMobileSubTab('gear')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.46rem', marginBottom: 3 }} className="font-arcade">
            <span style={{ color: nextGearUnlock ? (nextGearUnlock.missing === 0 ? '#39ff14' : '#ffd000') : '#39ff14' }}>
              {!nextGearUnlock
                ? t.mAllGearUnlocked
                : nextGearUnlock.missing === 0
                  ? t.mNextUnlockReady(nextGearUnlock.name)
                  : t.mNextUnlockLabel(nextGearUnlock.name, nextGearUnlock.missing)}
            </span>
            {nextGearUnlock && <span style={{ color: '#94a3b8' }}>{nextGearUnlock.pct}%</span>}
          </div>
          {nextGearUnlock && (
            <div className="m-mini-track" style={{ height: 5 }}>
              <div
                className="stat-bar-fill"
                style={{
                  width: `${nextGearUnlock.pct}%`,
                  background: nextGearUnlock.missing === 0 ? '#39ff14' : 'linear-gradient(90deg, #ff2a85, #ffd000)',
                }}
              />
            </div>
          )}
        </div>

        {/* 4-Tab Sub-Switcher: STATS | ARMERIA | STILE | LOG */}
        <div className="m-seg-bar" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
          <button
            type="button"
            className={`m-seg-btn ${mobileSubTab === 'stats' ? 'active-cyan' : ''}`}
            style={{ fontSize: '0.44rem', padding: '7px 2px' }}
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
            style={{ fontSize: '0.44rem', padding: '7px 2px' }}
            onClick={() => {
              sfx.click();
              setMobileSubTab('gear');
            }}
          >
            {t.mDojoTabGear}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${mobileSubTab === 'style' ? 'active-pink' : ''}`}
            style={{ fontSize: '0.44rem', padding: '7px 2px' }}
            onClick={() => {
              sfx.click();
              setMobileSubTab('style');
            }}
          >
            {t.mDojoTabStyle}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${mobileSubTab === 'log' ? 'active-gold' : ''}`}
            style={{ fontSize: '0.44rem', padding: '7px 2px' }}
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.62rem', color: '#94a3b8', textAlign: 'center' }}>{t.mPreviewDeltaHint}</div>
              {STAT_UPGRADES.map((rawU) => {
                const u = localizeStatUpgrade(rawU);
                const lvl = user.upgrades[u.id] || 0;
                const cost = getStatUpgradeCost(u.id, lvl);
                const isMax = cost === null;
                const canAfford = !isMax && user.points >= cost;
                const isPreviewing = previewUpgradeId === u.id;

                return (
                  <div
                    key={u.id}
                    onClick={() => {
                      if (!isMax) setPreviewUpgradeId(isPreviewing ? null : u.id);
                    }}
                    style={{
                      background: isPreviewing ? `${u.color}18` : '#090514',
                      border: `2px solid ${isPreviewing ? '#39ff14' : canAfford ? u.color : '#2f1f54'}`,
                      padding: '10px 11px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="font-arcade" style={{ fontSize: '0.58rem', color: u.color }}>
                          {u.icon} {u.name}
                        </div>
                        <div style={{ fontSize: '0.64rem', color: '#cbd5e1', marginTop: 2 }}>{u.bonusPerLevel}</div>
                      </div>
                      <button
                        type="button"
                        className={`btn-arcade btn-sm ${canAfford ? 'btn-gold' : ''}`}
                        style={{ flexShrink: 0, padding: '8px 10px', fontSize: '0.52rem' }}
                        disabled={isMax || !canAfford || buyingId === u.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBuy(u.id);
                        }}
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
                              background: i < lvl ? u.color : isPreviewing && i === lvl ? '#39ff14' : '#1f133b',
                              boxShadow: i < lvl ? `0 0 5px ${u.color}` : 'none',
                            }}
                          />
                        ))}
                      </div>
                      <span className="font-arcade" style={{ fontSize: '0.48rem', color: '#94a3b8' }}>
                        {lvl}/{u.maxLevel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {mobileSubTab === 'gear' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.62rem', color: '#94a3b8', textAlign: 'center' }}>{t.mPreviewDeltaHint}</div>
              {GEAR_UPGRADES.map((rawG) => {
                const g = localizeGearUpgrade(rawG);
                const owned = (user.upgrades[g.id] || 0) > 0;
                const canAfford = !owned && user.points >= g.cost;
                const isPreviewing = previewUpgradeId === g.id;

                return (
                  <div
                    key={g.id}
                    onClick={() => {
                      if (!owned) setPreviewUpgradeId(isPreviewing ? null : g.id);
                    }}
                    style={{
                      background: owned || isPreviewing ? `${g.color}1c` : '#090514',
                      border: `2px solid ${isPreviewing ? '#39ff14' : owned ? g.color : canAfford ? '#ffd000' : '#2f1f54'}`,
                      padding: 11,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className="font-arcade" style={{ fontSize: '0.58rem', color: g.color }}>
                        {g.icon} {g.name}
                      </span>
                      <span className="pixel-badge" style={{ color: owned ? '#39ff14' : '#ffd000', fontSize: '0.46rem' }}>
                        {owned ? t.gearActiveBadge : `TIER ${g.tier}`}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.68rem', color: '#e2e8f0', lineHeight: 1.4 }}>{g.desc}</div>
                    <button
                      type="button"
                      className={`btn-arcade btn-sm ${owned ? 'btn-green' : canAfford ? 'btn-pink' : ''}`}
                      disabled={owned || !canAfford || buyingId === g.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBuy(g.id);
                      }}
                      style={{ width: '100%' }}
                    >
                      {owned ? t.gearEquippedBtn : buyingId === g.id ? t.gearUnlockingBtn : t.gearUnlockBtn(g.cost)}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {mobileSubTab === 'style' && renderStyleSection(true)}

          {mobileSubTab === 'log' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {events.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 18, fontSize: '0.68rem', color: '#94a3b8' }}>
                  {t.chronicleEmpty}
                </div>
              ) : (
                events.slice(0, 15).map((rawEv) => {
                  const ev = localizeEvent(rawEv);
                  const isBad = ev.type === 'downgrade' || ev.type === 'goal_failed';
                  const isGood = ev.type === 'goal_completed' || ev.type === 'pvp_win' || ev.type === 'upgrade_bought';
                  const icon = isBad ? '💀' : ev.type === 'upgrade_bought' ? '⚡' : ev.type === 'pvp_win' ? '⚔' : '✓';
                  return (
                    <div
                      key={ev.id}
                      style={{
                        background: '#080412',
                        borderLeft: `2px solid ${isBad ? '#ff1e3c' : isGood ? '#39ff14' : '#00f0ff'}`,
                        padding: '4px 7px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        fontSize: '0.62rem',
                      }}
                    >
                      <span
                        style={{
                          color: isBad ? '#fda4af' : '#e2e8f0',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {icon} {ev.title}
                      </span>
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          fontSize: '0.58rem',
                          color: ev.points_delta > 0 ? '#39ff14' : ev.points_delta < 0 ? '#ff1e3c' : '#94a3b8',
                        }}
                      >
                        {ev.points_delta > 0 ? `+${ev.points_delta}` : ev.points_delta < 0 ? `${ev.points_delta}` : '⚔'}
                      </span>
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
  // DESKTOP DOJO (> 860px) — 100% Preserved + Live Hover Stat Preview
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
            border: `2px solid ${previewResult ? '#39ff14' : arch.primaryColor}`,
            padding: '10px 8px',
            marginBottom: 14,
          }}
        >
          <FighterPreview
            archetype={user.archetype}
            skin={previewSkinId || user.activeSkin || 'default'}
            upgrades={previewResult?.upgrades || user.upgrades}
            stats={previewResult?.stats || stats}
            width={290}
            height={260}
            scale={4.95}
            pose={previewResult ? 'victory' : previewPose}
            heroAura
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
          { label: 'POWER LEVEL', val: stats.powerLevel, delta: previewResult?.delta.pwr || 0, max: 1300, color: '#ffd000', text: `${stats.powerLevel} PWR` },
          { label: 'HP MAX', val: stats.hp, delta: previewResult?.delta.hp || 0, max: 460, color: '#39ff14', text: `${stats.hp} HP` },
          { label: t.statAttack, val: stats.atk, delta: previewResult?.delta.atk || 0, max: 72, color: '#ff2a55', text: `${stats.atk} ATK` },
          { label: t.statDefense, val: stats.def, delta: previewResult?.delta.def || 0, max: 52, color: '#00f0ff', text: `${stats.def} (${Math.round(stats.damageReduction * 100)}% DR)` },
          { label: t.statSpeedCrit, val: stats.spd, delta: previewResult?.delta.spd || 0, max: 48, color: '#ffd000', text: `${stats.spd} (${Math.round(stats.critChance * 100)}% CRIT)` },
          { label: t.statSpecialSpirit, val: stats.spc, delta: previewResult?.delta.spc || 0, max: 66, color: '#c026d3', text: `${stats.spc} (x${stats.specialPower.toFixed(2)})` },
        ].map((row) => (
          <div key={row.label} style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: '0.68rem', marginBottom: 3 }}>
              <span style={{ color: '#cbd5e1' }}>{row.label}</span>
              <span style={{ color: row.delta > 0 ? '#39ff14' : row.color }}>
                {row.text} {row.delta > 0 ? `(+${row.delta})` : ''}
              </span>
            </div>
            <div className="stat-bar-track">
              <div
                className="stat-bar-fill"
                style={{
                  width: `${Math.min(100, Math.round(((row.val + row.delta) / row.max) * 100))}%`,
                  background: row.delta > 0 ? '#39ff14' : row.color,
                  boxShadow: `0 0 8px ${row.delta > 0 ? '#39ff14' : row.color}`,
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
                  onMouseEnter={() => !isMax && setPreviewUpgradeId(u.id)}
                  onMouseLeave={() => setPreviewUpgradeId(null)}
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
                  onMouseEnter={() => !owned && setPreviewUpgradeId(g.id)}
                  onMouseLeave={() => setPreviewUpgradeId(null)}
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

        <div className="arcade-panel arcade-panel-gold" style={{ padding: 18 }}>
          {renderStyleSection(false)}
        </div>

        <div className="arcade-panel" style={{ padding: '10px 14px' }}>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              setShowDesktopLog((v) => !v);
            }}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span className="font-arcade glow-gold" style={{ fontSize: '0.6rem' }}>
              🔒 {t.chronicleTitle} ({events.length})
            </span>
            <span style={{ fontSize: '0.64rem', color: '#94a3b8' }}>
              {showDesktopLog ? '▲' : '▼'}
            </span>
          </button>
          {showDesktopLog && (
            events.length === 0 ? (
              <div style={{ fontSize: '0.66rem', color: '#94a3b8', marginTop: 8 }}>{t.chronicleEmpty}</div>
            ) : (
              <div style={{ maxHeight: 145, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3, marginTop: 8 }}>
                {events.slice(0, 15).map((rawEv) => {
                  const ev = localizeEvent(rawEv);
                  const isBad = ev.type === 'downgrade' || ev.type === 'goal_failed';
                  const isGood = ev.type === 'goal_completed' || ev.type === 'pvp_win' || ev.type === 'upgrade_bought';
                  const icon = isBad ? '💀' : ev.type === 'upgrade_bought' ? '⚡' : ev.type === 'pvp_win' ? '⚔' : '✓';
                  return (
                    <div
                      key={ev.id}
                      style={{
                        background: '#080412',
                        borderLeft: `2px solid ${isBad ? '#ff1e3c' : isGood ? '#39ff14' : '#00f0ff'}`,
                        padding: '4px 8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: '0.64rem',
                      }}
                    >
                      <span
                        style={{
                          color: isBad ? '#fda4af' : '#e2e8f0',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {icon} {ev.title}
                      </span>
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          fontSize: '0.6rem',
                          color: ev.points_delta > 0 ? '#39ff14' : ev.points_delta < 0 ? '#ff1e3c' : '#94a3b8',
                        }}
                      >
                        {ev.points_delta > 0 ? `+${ev.points_delta} KP` : ev.points_delta < 0 ? `${ev.points_delta} KP` : '⚔'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
