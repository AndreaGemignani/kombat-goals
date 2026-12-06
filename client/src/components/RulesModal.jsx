import React, { useEffect } from 'react';
import { sfx } from '../lib/sound.js';

export default function RulesModal({ onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rules = [
    {
      num: '01',
      color: '#00f0ff',
      icon: '🎯',
      title: 'IMPOSTA OBIETTIVI REALI',
      body: 'Crea la tua lista di traguardi (studio, lavoro, fitness, progetti personali) per oggi, domani, la settimana o il mese. Più è difficile o a lungo termine l\'obiettivo, più Kombat Points (KP) guadagni completandolo.',
    },
    {
      num: '02',
      color: '#ffd000',
      icon: '⚡',
      title: 'POTENZIA IL GUERRIERO CON LA DISCIPLINA',
      body: 'Spendi i KP nel Dojo Upgrade per aumentare HP, Attacco, Difesa, Velocità, Special e sbloccare evoluzioni visive (Arma al Plasma, Aura, Overdrive, Mantello). Le battaglie NON danno crediti: per diventare forte devi portare a termine obiettivi veri!',
    },
    {
      num: '03',
      color: '#ff1e3c',
      icon: '⚠',
      title: 'SE FALLISCI, RISCHI IL DOWNGRADE',
      body: 'Se manchi o lasci scadere un obiettivo perdi KP e azzeri la tua streak. Se la penalità supera i KP che hai da parte, il tuo guerriero subisce un downgrade automatico e perde i potenziamenti!',
    },
    {
      num: '04',
      color: '#ff2a85',
      icon: '⚔',
      title: 'CONFRONTATI & SFIDA GLI AMICI IN ARENA',
      body: 'Scala la Classifica per dare credibilità ai tuoi progressi, confronta le statistiche testa-a-testa e sfida gli amici in match live stile Mortal Kombat (online con codice stanza MK-XXXX, in 2 sulla stessa tastiera o contro l\'IA)!',
    },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box arcade-panel arcade-panel-cyan"
        style={{ maxWidth: 740 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.92rem' }}>
              📖 MANUALE ARCADE — COS&apos;È KOMBAT GOALS?
            </div>
            <div className="font-crt" style={{ color: '#c4b5fd', marginTop: 4 }}>
              La disciplina diventa un picchiaduro retro tra amici.
            </div>
          </div>
          <button
            type="button"
            className="btn-arcade btn-red btn-sm"
            onClick={() => {
              sfx.click();
              onClose();
            }}
          >
            ✕ CHIUDI
          </button>
        </div>

        {/* Hero Recap Box */}
        <div
          style={{
            background: '#080412',
            border: '2px solid var(--neon-pink)',
            padding: '12px 14px',
            marginBottom: 16,
            fontSize: '0.76rem',
            lineHeight: 1.55,
            color: '#f8fafc',
          }}
        >
          <strong className="glow-pink">KOMBAT GOALS</strong> è una sfida gamificata nata per aiutarci a{' '}
          <strong className="glow-green">completare davvero gli obiettivi che ci imponiamo</strong> ogni giorno, dando{' '}
          <strong className="glow-cyan">credibilità e confronto sano tra amici</strong>: più sei costante nella vita reale, più il
          tuo personaggio arcade diventa forte e spettacolare in Arena!
        </div>

        {/* 4 Golden Rules */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, marginBottom: 16 }}>
          {rules.map((r) => (
            <div
              key={r.num}
              style={{
                background: '#090514',
                border: `2px solid ${r.color}`,
                padding: 13,
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className="pixel-badge" style={{ color: r.color, flexShrink: 0 }}>
                  {r.num}
                </span>
                <span className="font-arcade" style={{ fontSize: '0.62rem', color: r.color, lineHeight: 1.45 }}>
                  {r.icon} {r.title}
                </span>
              </div>
              <div style={{ fontSize: '0.73rem', color: '#e2e8f0', lineHeight: 1.5 }}>{r.body}</div>
            </div>
          ))}
        </div>

        {/* Arena Controls Quick Reference */}
        <div
          style={{
            background: '#080412',
            border: '1px solid #36235e',
            padding: '10px 12px',
            marginBottom: 16,
            fontSize: '0.7rem',
            color: '#cbd5e1',
            lineHeight: 1.6,
          }}
        >
          <div className="font-arcade glow-gold" style={{ fontSize: '0.6rem', marginBottom: 4 }}>
            🎮 COMANDI RAPIDI ARENA PVP
          </div>
          <div>
            <strong className="glow-cyan">Player 1 / Online:</strong> [A/D] Muovi • [W] Salta • [S] Para • [F] Pugno • [G] Calcio •{' '}
            <strong className="glow-gold">[H] Mossa Speciale / Fatality</strong> (disponibile anche Pad su schermo)
          </div>
          <div>
            <strong className="glow-pink">Player 2 (Locale 2P):</strong> [←/→] Muovi • [↑] Salta • [↓] Para • [J] Pugno • [K] Calcio •{' '}
            <strong className="glow-gold">[L] Mossa Speciale</strong>
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <button
            type="button"
            className="btn-arcade btn-gold"
            onClick={() => {
              sfx.coin();
              onClose();
            }}
          >
            ⚔ HO CAPITO — LET&apos;S FIGHT!
          </button>
        </div>
      </div>
    </div>
  );
}
