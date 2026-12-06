# KOMBAT GOALS — Neon Arcade Discipline Edition

Un arcade game retro al neon ispirato ai picchiaduro anni '90 (*Mortal Kombat*, *Street Fighter*) pensato per trasformare il completamento dei tuoi obiettivi reali nel potenziamento del tuo guerriero pixel-art — con sfide PvP live tra amici!

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/AndreaGemignani/kombat-goals)

## Caratteristiche Principali
- **5 Filoni di Personaggio Pixel-Art**: `SCORCH-WRAITH`, `ZERO-FROST`, `RAID-VOLT`, `RYU-DRAGON`, `CYBER-BLADE`, ciascuno con mossa speciale e Fatality unica.
- **Obiettivi Multi-Orizzonte**: `OGGI`, `DOMANI`, `SETTIMANA` (+25% KP), `MESE` (+50% KP) o `DATA CUSTOM`, con difficoltà `FACILE`, `MEDIA`, `DIFFICILE`, `EPICA`.
- **Progressione 100% basata sugli Obiettivi**: i Kombat Points (KP) e gli XP si ottengono **solo** completando i tuoi obiettivi. Le battaglie sono puro divertimento tra amici e non assegnano crediti!
- **Penalità & Downgrade Automatico**: fallire o far scadere un obiettivo sottrae KP, azzera la streak e — se i KP non bastano — downgrada automaticamente gli upgrade del personaggio.
- **Dojo Upgrade & Evoluzione Visiva**: 5 statistiche potenziabili (Lv. 0→10) + 4 equipaggiamenti leggendari che evolvono visivamente lo sprite pixel-art (Arma al Plasma, Aura di Combattimento, Mossa Speciale MK-II, Mantello & Corona Elder God).
- **Classifica & Confronto Testa-a-Testa**: high-score arcade con modale `VS CONFRONTA`.
- **Arena 2D stile Mortal Kombat (3 Modalità)**:
  - 🌐 **PvP Online Live** via WebSocket con stanze a codice (`MK-XXXX`)
  - 🎮 **Versus Locale 2P** sulla stessa tastiera (`WASD+F/G/H` vs `Frecce+J/K/L`)
  - 🤖 **Arcade vs Rival** contro il Ghost IA di qualsiasi giocatore in classifica

## Avvio Locale
In locale utilizza automaticamente SQLite (`data/kombat-goals.db`). In produzione su Render (o con qualsiasi PostgreSQL esterno tipo Neon/Supabase) imposta `DATABASE_URL` per la persistenza cloud automatica.

```bash
npm install
npm run build
npm start
```
Apri `http://localhost:3000`.

## Test Automatizzati
```bash
npm test
```
