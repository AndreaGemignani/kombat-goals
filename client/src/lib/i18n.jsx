import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const LANG_KEY = 'kombat_goals_lang';

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'it' || saved === 'en') return saved;
  } catch {}
  try {
    const nav = (navigator.language || navigator.userLanguage || 'it').toLowerCase();
    return nav.startsWith('it') ? 'it' : 'en';
  } catch {
    return 'it';
  }
}

export const TRANSLATIONS = {
  it: {
    // Common
    langToggleTitle: 'Cambia lingua (Italiano / English)',
    langSwitchLabel: 'EN',
    langCurrentName: 'ITALIANO',
    close: '✕ CHIUDI',
    errorTitle: 'ERRORE',
    booting: 'AVVIO KOMBAT GOALS ARCADE ROM...',

    // App Header & Nav
    rulesBtn: '📖 REGOLE',
    rulesBtnTitle: 'Come funziona KOMBAT GOALS',
    muteLabel: '🔇 MUTO',
    sfxLabel: '🔊 SFX',
    sfxTitle: 'Attiva/disattiva effetti sonori retro',
    crtTitle: 'Attiva/disattiva filtro CRT',
    logout: 'LOGOUT',
    tabGoals: (count) => `🎯 OBIETTIVI (${count})`,
    tabDojo: '⚡ DOJO UPGRADE',
    tabArena: '⚔ ARENA PVP LIVE',
    tabLeaderboard: '🏆 CLASSIFICA',

    // Arcade Lab (Separate Extra Mini-Apps Hub)
    labsTitle: 'ARCADE LAB • EXTRA APPS',
    labsSubtitle: 'Spazio separato per utility, trainer e web-app personali integrate su questo server.',
    labsMenuBtn: 'LAB & EXTRA APPS',
    labsBackToGame: 'Torna a Kombat Goals',
    labsBackToGameShort: 'GIOCO',
    labsStatusLive: 'ATTIVO',
    labsOpenAppBtn: 'APRI APP',
    labsFutureTitle: 'SLOT APERTO PER FUTURE APP',
    labsFutureDesc: 'Qui puoi aggiungere nuove web-app, tool o progetti personali senza appesantire la barra principale di Kombat Goals.',

    // App Toasts
    expiredAwayTitle: (n) => `⚠ ${n} OBIETTIVI SCADUTI MENTRE ERI VIA!`,
    expiredAwayDowngrade: (list) => `DOWNGRADE APPLICATO: ${list}`,
    expiredAwayNoDowngrade: 'Penalità KP applicata per obiettivi non completati in tempo.',
    expiredLoginTitle: 'OBIETTIVI SCADUTI!',
    expiredLoginBody: (n) => `${n} obiettivi sono scaduti e hanno comportato penalità.`,
    welcomeTitle: (name) => `BENVENUTO, ${name}!`,
    welcomeBody: "Crea i tuoi obiettivi, guadagna KP e domina l'Arena!",

    // AuthScreen
    authMarquee: '★ INSERT COIN • 1P OR 2P PVP LIVE ★',
    authSubtitle: 'COMPLETA I TUOI OBIETTIVI • POTENZIA IL TUO GUERRIERO • SFIDA GLI AMICI IN ARENA',
    authBlurb:
      'Trasforma i tuoi traguardi reali in un gioco arcade tra amici: ogni obiettivo completato ti dà punti per potenziare il personaggio e dimostrare la tua costanza in Classifica e in Arena PvP!',
    authRegisterTab: '⚡ NUOVO GUERRIERO (REGISTRATI)',
    authLoginTab: '🔑 ACCEDI (CONTINUA PARTITA)',
    authRulesTab: "📖 REGOLE & COS'È",
    chooseFighterTitle: 'CHOOSE YOUR FIGHTER — SCEGLI IL FILONE DEL TUO PERSONAGGIO',
    posePunch: 'PUGNO',
    poseKick: 'CALCIO',
    poseSpecial: 'SPECIAL',
    specialMovePrefix: 'MOSSA SPECIALE',
    createAccountTitle: 'CREA IL TUO ACCOUNT ARCADE',
    usernameLoginLabel: 'USERNAME (PER LOGIN) *',
    usernamePlaceholder: 'es. neo_ninja99',
    fighterNameLabel: 'NOME COMBATTENTE IN ARENA',
    fighterNamePlaceholder: 'es. CYBER-MARCO (opzionale)',
    passwordPinLabel: 'PASSWORD / PIN SEGRETO *',
    passwordMinPlaceholder: 'Minimo 4 caratteri',
    loadingText: 'CARICAMENTO...',
    enterArenaBtn: "▶ ENTRA NELL'ARENA (+100 KP BONUS)",
    loginTitle: 'PRESS START — ACCEDI AL TUO PROFILO',
    usernameLabel: 'USERNAME',
    yourUsernamePlaceholder: 'Il tuo username',
    passwordLabel: 'PASSWORD',
    yourPasswordPlaceholder: 'La tua password',
    verifyingText: 'VERIFICA...',
    continueTournamentBtn: '▶ CONTINUA IL TORNEO',

    // RulesModal
    rulesModalTitle: "📖 MANUALE ARCADE — COS'È KOMBAT GOALS?",
    rulesModalSubtitle: 'La disciplina diventa un picchiaduro retro tra amici.',
    rulesHeroPre: 'è una sfida gamificata nata per aiutarci a',
    rulesHeroHighlight1: 'completare davvero gli obiettivi che ci imponiamo',
    rulesHeroMid: 'ogni giorno, dando',
    rulesHeroHighlight2: 'credibilità e confronto sano tra amici',
    rulesHeroEnd:
      ': più sei costante nella vita reale, più il tuo personaggio arcade diventa forte e spettacolare in Arena!',
    rulesList: [
      {
        num: '01',
        color: '#00f0ff',
        icon: '🎯',
        title: 'IMPOSTA OBIETTIVI REALI',
        body: "Crea la tua lista di traguardi (studio, lavoro, fitness, progetti personali) per oggi, domani, la settimana o il mese. Più è difficile o a lungo termine l'obiettivo, più Kombat Points (KP) guadagni completandolo.",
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
        body: "Scala la Classifica per dare credibilità ai tuoi progressi, confronta le statistiche testa-a-testa e sfida gli amici in match live stile Mortal Kombat (online con codice stanza MK-XXXX, in 2 sulla stessa tastiera o contro l'IA)!",
      },
    ],
    rulesControlsTitle: '🎮 COMANDI RAPIDI ARENA PVP',
    rulesP1Label: 'Player 1 / Online:',
    rulesP1Controls: '[A/D] Muovi • [W] Salta • [S] Para • [F] Pugno • [G] Calcio •',
    rulesP1Special: '[H] Mossa Speciale / Fatality',
    rulesP1PadNote: '(disponibile anche Pad su schermo)',
    rulesP2Label: 'Player 2 (Locale 2P):',
    rulesP2Controls: '[←/→] Muovi • [↑] Salta • [↓] Para • [J] Pugno • [K] Calcio •',
    rulesP2Special: '[L] Mossa Speciale',
    rulesCtaBtn: "⚔ HO CAPITO — LET'S FIGHT!",

    // DashboardGoals
    expiredNow: 'SCADUTO!',
    countdownDaysHours: (d, h) => `${d}g ${h}h rimasti`,
    countdownHoursMins: (h, m) => `${h}h ${m}m rimasti`,
    countdownMins: (m) => `${m}m rimasti`,
    goalAcceptedTitle: 'NUOVA MISSIONE ACCETTATA!',
    goalAcceptedBody: (title, kp) => `"${title}" (+${kp} KP al completamento)`,
    goalCompletedTitle: 'FLAWLESS DISCIPLINE!',
    goalCompletedBody: (title, kp, xp, streak) =>
      `Completato "${title}" → +${kp} KP, +${xp} XP! Streak: ${streak}🔥`,
    goalDowngradeTitle: '⚠ DISCIPLINE BROKEN — DOWNGRADE!',
    goalDowngradeBody: (pen, list) => `-${pen} KP! Il tuo guerriero ha subito un downgrade: ${list}`,
    goalExpiredTitle: 'TEMPO SCADUTO!',
    goalFailedTitle: 'MISSIONE FALLITA!',
    goalFailedBody: (pen) => `-${pen} KP e streak azzerata. Tieni alta la guardia!`,
    checkExpiredFoundTitle: (n) => `${n} OBIETTIVI SCADUTI!`,
    checkExpiredDowngradeBody: (lost, list) => `-${lost} KP • DOWNGRADE: ${list}`,
    checkExpiredPenaltyBody: (lost) => `-${lost} KP applicati per obiettivi non completati in tempo.`,
    checkExpiredOkTitle: 'TUTTO IN REGOLA',
    checkExpiredOkBody: 'Nessun obiettivo scaduto! Continua a spingere!',
    newGoalTitle: '+ NUOVO OBIETTIVO',
    freeModeNote: 'Modalità Libera: scegli tu qualsiasi traguardo reale da completare',
    goalTitleLabel: 'TITOLO OBIETTIVO *',
    goalTitlePlaceholder: 'es. Studiare 2h Algoritmi',
    goalDescLabel: 'DETTAGLI / NOTE (OPZIONALE)',
    goalDescPlaceholder: 'Cosa conta come obiettivo completato?',
    categoryLabel: 'CATEGORIA',
    timeframeLabel: 'ORIZZONTE TEMPORALE',
    difficultyLabel: 'DIFFICOLTÀ (DETERMINA I PUNTI!)',
    rewardLabel: (pts) => `RICOMPENSA: +${pts} KP`,
    xpStreakHint: (xp) => `+${xp} XP (+Streak bonus)`,
    ifFailLabel: (pen) => `SE FALLISCI: -${pen} KP`,
    downgradeRiskWarn: '⚠ RISCHIO DOWNGRADE!',
    coveredByReserve: 'Coperta da riserva KP',
    savingBtn: 'SALVATAGGIO...',
    addGoalBtn: '⚔ AGGIUNGI ALLA LISTA',
    questLogHeader: (count) => `QUEST LOG — I TUOI OBIETTIVI (${count} ATTIVI)`,
    reserveLinePre: 'Riserva KP attuale:',
    reserveLineMid: '• Se la penalità supera i KP, subisci un',
    reserveLineEnd: 'del personaggio!',
    checkDeadlinesBtn: '⏱ CONTROLLA SCADENZE',
    filterActive: 'ATTIVI',
    filterCompleted: 'COMPLETATI',
    filterFailed: 'FALLITI / SCADUTI',
    filterAll: 'TUTTI',
    allTimeframes: 'TUTTI GLI ORIZZONTI',
    noMissionsTitle: 'NESSUNA MISSIONE IN QUESTA SEZIONE',
    noMissionsBody: 'Aggiungi un obiettivo a sinistra per guadagnare Kombat Points e potenziare il tuo personaggio!',
    badgeCompleted: '✓ COMPLETATO',
    badgeExpired: 'SCADUTO',
    badgeFailed: 'FALLITO',
    penaltyPrefix: (pen) => `Penalità: -${pen} KP`,
    failEqualsDowngrade: '⚠ FALLIMENTO = DOWNGRADE!',
    completeBtn: '✓ COMPLETA!',
    failBtn: (pen) => `✕ FALLITO (-${pen})`,
    failBtnTitle: 'Segna come non completato (applica penalità KP ed eventuale downgrade)',

    // DojoUpgrades
    powerUpBoughtTitle: 'POWER UP ACQUISTATO!',
    powerUpBoughtBody: (name, cost, pwr) => `${name} potenziato (-${cost} KP)! Power Level ora: ${pwr}`,
    insufficientKpTitle: 'KP INSUFFICIENTI',
    combatStatsTitle: 'STATISTICHE DI COMBATTIMENTO',
    statAttack: 'ATTACCO',
    statDefense: 'DIFESA',
    statSpeedCrit: 'VELOCITÀ/CRIT',
    statSpecialSpirit: 'SPIRITO SPECIAL',
    activeGearTitle: 'ASPETTO & EQUIPAGGIAMENTO ATTIVO:',
    downgradesNoticePre: '⚠ Downgrade subiti finora:',
    downgradesNoticeEnd: '(per obiettivi mancati). Completa le missioni per riconquistare i tuoi gradi!',
    dojoStatsTitle: 'DOJO — POTENZIAMENTO STATISTICHE',
    dojoStatsSubtitle: 'Ogni livello aumenta la tua forza reale nei combattimenti PvP e scala il tuo grado!',
    maxLevelBtn: '★ LIVELLO MASSIMO',
    upgradingBtn: 'POTENZIAMENTO...',
    buyLevelBtn: (lvl, cost) => `COMPRA LV.${lvl} — ${cost} KP`,
    armoryTitle: 'ARMERIA LEGGENDARIA — EVOLUZIONE VISIVA & SPECIAL',
    armorySubtitle: "Questi potenziamenti trasformano fisicamente il tuo sprite pixel-art e sbloccano l'Overdrive in Arena!",
    gearActiveBadge: 'ATTIVO ✓',
    gearEquippedBtn: 'EQUIPAGGIATO ✓',
    gearUnlockingBtn: 'SBLOCCO...',
    gearUnlockBtn: (cost) => `SBLOCCA — ${cost} KP`,
    chronicleTitle: 'REGISTRO DEL GUERRIERO (UPGRADE, MISSIONI & DOWNGRADE)',
    chronicleEmpty: 'Nessun evento registrato ancora.',
    lostTag: 'PERSO!',

    // Leaderboard
    leaderboardTitle: '🏆 HALL OF KOMBAT — CLASSIFICA GLOBALE',
    leaderboardSubtitle: 'Confronta le statistiche con gli altri giocatori e sfidali in Arena!',
    sortScore: 'PUNTEGGIO',
    sortPower: 'POWER LV',
    sortPvpWins: 'VITTORIE PVP',
    sortGoals: 'OBIETTIVI',
    loadingHighScores: 'CARICAMENTO HIGH SCORES...',
    colFighter: 'GUERRIERO',
    colRank: 'RANK',
    colPower: 'POWER',
    colGoals: 'OBIETTIVI',
    colPvp: 'PVP (W-L)',
    colScore: 'KOMBAT SCORE',
    colActions: 'AZIONI',
    youBadge: 'TU',
    vsCompareBtn: 'VS CONFRONTA',
    challengeBtn: '⚔ SFIDA',
    scoutingTitle: '⚡ CONFRONTO GUERRIERI — PRE-MATCH SCOUTING',
    statSpeed: 'VELOCITÀ',
    statGoalsCompleted: 'OBIETTIVI COMPLETATI',
    challengeInArenaBtn: (name) => `⚔ SFIDA ${name} IN ARENA!`,

    // ArenaPvP
    opponentLeftTitle: 'AVVERSARIO DISCONNESSO',
    opponentLeftBody: 'Il rivale ha lasciato la stanza.',
    arenaChooseMode: '⚔ KOMBAT ARENA — SCEGLI MODALITÀ DI SFIDA',
    arenaFunNote:
      'Sfide per puro divertimento con gli amici (nessun credito KP assegnato: il guerriero cresce solo completando i tuoi obiettivi!)',
    modeVsAi: '🤖 ARCADE VS RIVAL',
    modeLocal2p: '🎮 LOCALE 2P (TASTIERA)',
    modePvpOnline: '🌐 PVP ONLINE LIVE',
    liveRoomBanner: (code, side) => `🌐 LIVE PVP STANZA ${code} • TU SEI PLAYER ${side}`,
    local2pBanner: '🎮 VERSUS LOCALE 2P',
    arcadeAiBanner: (diff) => `🤖 ARCADE KOMBAT • IA ${diff}`,
    hidePad: 'NASCONDI PAD',
    showPad: 'PAD SU SCHERMO',
    exitArena: "✕ ESCI DALL'ARENA",
    padLeft: '◀ SX',
    padRight: 'DX ▶',
    padJump: '▲ SALTA',
    padBlock: '🛡 PARA',
    padPunch: '👊 PUGNO',
    padKick: '🦵 CALCIO',
    padSpecial: '⚡ SPECIALE / FATALITY',
    legendP1Move: '[A/D] Muovi • [W] Salta • [S] Para • [F] Pugno • [G] Calcio •',
    legendP1Special: '[H] Mossa Speciale / Fatality',
    legendP1Alt: ' (anche Frecce + J/K/L)',
    legendP2Move: '[←/→] Muovi • [↑] Salta • [↓] Para • [J] Pugno • [K] Calcio •',
    legendP2Special: '[L] Mossa Speciale',
    winsMatch: (name, fatality) => `🏆 ${name} VINCE IL MATCH!${fatality ? ' — FATALITY!' : ''}`,
    matchRecordedNote: 'Risultato registrato nel record PvP! Completa i tuoi obiettivi per guadagnare KP e potenziarti.',
    instantRematchBtn: '🔄 RIVINCITA IMMEDIATA',
    backToRoomBtn: '🔄 TORNA IN STANZA PER REMATCH',
    changeOpponentBtn: 'CAMBIA AVVERSARIO / STAGE',
    onlineLobbyTitle: '🌐 PVP ONLINE LIVE — SFIDA UN AMICO IN TEMPO REALE',
    onlineLobbyDesc:
      'Crea una stanza, condividi il codice col tuo amico (o apri una seconda scheda browser!) e combattete live coi vostri personaggi potenziati!',
    wsOnline: '● SERVER PVP ONLINE',
    wsConnecting: '○ CONNESSIONE...',
    createRoomTitle: 'CREA UNA NUOVA STANZA',
    stageLabel: 'STAGE ARENA',
    createRoomBtn: '⚡ CREA STANZA PVP LIVE',
    joinCodeTitle: 'ENTRA CON CODICE STANZA',
    joinCodePlaceholder: 'es. MK-4821',
    joinBtn: 'ENTRA',
    openRoomsLabel: (n) => `STANZE APERTE ORA (${n}):`,
    noOpenRooms: 'Nessuna stanza aperta. Creane una e invita un amico!',
    challengeRoomBtn: 'SFIDA!',
    shareCodeLabel: 'CODICE STANZA DA CONDIVIDERE: ',
    codeCopiedTitle: 'CODICE COPIATO!',
    codeCopiedBody: (code) => `Invia ${code} al tuo amico.`,
    copyCodeBtn: '📋 COPIA CODICE',
    leaveBtn: 'ESCI',
    slotWaiting: 'IN ATTESA...',
    waitingP2: 'IN ATTESA DEL PLAYER 2...',
    shareCodePromptPre: 'Condividi il codice',
    waitOpponentBtn: 'ATTENDI CHE ENTRI UN AVVERSARIO',
    cancelReadyBtn: 'ANNULLA READY',
    readyFightBtn: '⚡ SONO PRONTO — FIGHT!',
    p1YouBadge: 'PLAYER 1 (TU)',
    p2Badge: 'PLAYER 2',
    rivalAiBadge: 'RIVALE (IA GHOST)',
    loadingRivals: 'Caricamento sfidanti...',
    chooseOpponentLabel: 'SCEGLI AVVERSARIO DALLA CLASSIFICA',
    arenaStageLabel: 'ARENA / STAGE',
    cpuDiffLabel: 'DIFFICOLTÀ CPU',
    cpuRookie: 'ROOKIE (ALLENAMENTO)',
    cpuWarrior: 'WARRIOR (BILANCIATO)',
    cpuMaster: 'KOMBAT MASTER (TOSTO)',
    startFightBtn: '🔥 FIGHT! INIZIA IL COMBATTIMENTO',
    fatalityPromptCanvas: 'PREMI SPECIALE PER FATALITY!',

    // Mobile Edition compact labels
    mDockGoals: 'QUEST',
    mDockHome: 'HOME',
    mDockDojo: 'DOJO',
    mDockArena: 'ARENA',
    mDockRank: 'CLAN',
    mHomeNextRank: (rankName, missing) => `PROSSIMO RANK: ${rankName} (-${missing} PWR)`,
    mHomeMaxRank: '★ RANK MASSIMO — ELDER GOD ★',
    mHomeUrgentTitle: 'MISSIONI IN CORSO',
    mHomeSeeAll: (n) => `TUTTE (${n}) →`,
    mHomeEmptyHint: 'Aggiungi un obiettivo in 3 secondi per potenziare il guerriero!',
    mHomeAddGoalBtn: '+ OBIETTIVO',
    mHomeChallengeFriendBtn: '⚔ SFIDA AMICO',
    mHoldToFinish: '⚡ TIENI — FINISH!',
    mHoldCharging: 'COLPO IN CARICA...',
    mQuickPresetsLabel: '⚡ PRESET RAPIDI (1-TAP)',
    mQuickPresets: [
      { id: 'study', icon: '📚', label: '1h Studio', title: 'Studiare 1 ora senza distrazioni', category: 'studio', difficulty: 'medium', timeframe: 'today' },
      { id: 'workout', icon: '💪', label: 'Allenamento', title: 'Allenamento completo 45 min', category: 'fitness', difficulty: 'medium', timeframe: 'today' },
      { id: 'read', icon: '📖', label: '20 pag. Libro', title: 'Leggere 20 pagine di un libro', category: 'personale', difficulty: 'easy', timeframe: 'today' },
      { id: 'deepwork', icon: '💻', label: '2h Deep Work', title: 'Sessione Deep Work 2 ore', category: 'lavoro', difficulty: 'hard', timeframe: 'today' },
      { id: 'weekly', icon: '🔥', label: 'Sfida 7gg', title: 'Completare la sfida della settimana', category: 'personale', difficulty: 'epic', timeframe: 'week' },
    ],
    mRepeatTodayBtn: '↻ RIPETI OGGI',
    mNextUnlockLabel: (name, missing) => `PROSSIMO GEAR: ${name} (-${missing} KP)`,
    mNextUnlockReady: (name) => `★ PRONTO DA SBLOCCARE: ${name}!`,
    mAllGearUnlocked: '👑 TUTTA L\'ARMERIA LEGGENDARIA SBLOCCATA!',
    mPreviewDeltaHint: 'Tocca una card per l\'anteprima stats',
    mClanTabRank: '🏆 CLASSIFICA',
    mClanTabFeed: '📢 FEED AMICI',
    mFeedEmpty: 'Ancora nessuna attività nel Clan. Completa un obiettivo per aprire le danze!',
    mRespectBtn: '🔥 RESPECT',
    mShameBtn: '💀 SHAME',
    mShareWhatsappBtn: '📲 INVITA AMICO (LINK)',
    mShareMessage: (name, code, url) => `⚔ ${name} ti sfida su KOMBAT GOALS! Entra subito nella stanza ${code}: ${url}`,
    mInviteCopiedTitle: 'LINK SFIDA COPIATO!',
    mInviteCopiedBody: 'Incollalo su WhatsApp o Telegram: il tuo amico entrerà direttamente nella stanza!',
    mAutoJoinRoomToast: (code) => `Accesso diretto alla stanza ${code}...`,
    mSpecialCharging: (pct) => `SPECIAL ${pct}%`,
    mSpecialReady: '⚡ SPECIAL READY!',
    mOverdriveReady: '🔥 OVERDRIVE MAX!',
    mFatalityReady: '💀 FATALITY!',
    mRotateTip: '↻ RUOTA IN ORIZZONTALE PER FULL-SCREEN',
    mFullscreenBtn: '⛶ FULL',
    mPadSlideHint: 'STRISCIA',
    mSettingsTitle: '⚙ IMPOSTAZIONI ARCADE',
    mLanguageLabel: 'LINGUA / LANGUAGE',
    mAudioLabel: 'AUDIO RETRO SFX',
    mCrtLabel: 'FILTRO SCHERMO CRT',
    mAuthNewShort: '⚡ NUOVO',
    mAuthLoginShort: '🔑 ACCEDI',
    mChooseAndNext: (name) => `▶ SCEGLI ${name} →`,
    mChangeFighter: '← CAMBIA',
    mTapFighterHint: 'TOCCA IL GUERRIERO!',
    mNewGoalFab: '+ NUOVA',
    mDojoTabStats: '💪 STATS',
    mDojoTabGear: '🗡 ARMERIA',
    mDojoTabLog: '📜 LOG',
    mModeAiShort: '🤖 VS IA',
    mModeLiveShort: '🌐 PVP LIVE',
    mMode2pShort: '🎮 2P',
    mFightBtnShort: '🔥 FIGHT!',
    mJumpShort: 'SALTA',
    mBlockShort: 'PARA',
    mPunchShort: 'PUGNO',
    mKickShort: 'CALCIO',
    mSpecialShort: '⚡ SPECIAL',
    mLocal2pPhoneHint: 'Modalità tastiera PC (su telefono usa 🌐 PVP LIVE per sfidare gli amici!)',
    mInstallBannerLabel: '📲 GIOCA A TUTTO SCHERMO',
    mInstallBannerBtn: 'INSTALLA APP',
    mInstallSettingsBtn: '📲 INSTALLA COME APP SU TELEFONO',
    mInstallModalTitle: '📲 INSTALLA KOMBAT GOALS',
    mInstallModalSub: 'Zero barra del browser, icona in Home e schermo intero fluido come un vero gioco mobile!',
    mInstallInAppWarn: '⚠ Sei nel browser interno (WhatsApp/Instagram): tocca il menu ⋯ / ⋮ in alto e scegli "Apri in Safari" o "Apri in Chrome" per installarla!',
    mInstallIosStep1Title: '1. TOCCA CONDIVIDI',
    mInstallIosStep1Desc: 'Tocca il tasto ⬆ (Condividi) nella barra in basso di Safari.',
    mInstallIosStep2Title: '2. AGGIUNGI A HOME',
    mInstallIosStep2Desc: 'Scorri e tocca "＋ Aggiungi alla schermata Home", poi "Aggiungi"!',
    mInstallAndroidStep1Title: '1. APRI MENU CHROME',
    mInstallAndroidStep1Desc: 'Tocca i tre puntini ⋮ in alto a destra nel browser.',
    mInstallAndroidStep2Title: '2. INSTALLA APP',
    mInstallAndroidStep2Desc: 'Tocca "📲 Installa app" (o "Aggiungi a schermata Home") per avere l\'icona ufficiale!',
    mInstallNativeNowBtn: '⚡ INSTALLA ORA (1-TAP)',
    mInstallGotItBtn: '✓ CAPITO, TORNA AL GIOCO',
    mInstallOpenChromeBtn: '🚀 APRI IN CHROME E INSTALLA',
    mCoachIosTitle: 'INSTALLA COME APP (2 SEC)',
    mCoachIosStep1: '1. Tocca ⬆ qui sotto',
    mCoachIosStep2: '2. ＋ Aggiungi a Home',
    mCoachIosAltStep1: '1. Tocca ⬆ in alto a destra',
    mCoachIosInAppTitle: 'APRI IN SAFARI PER INSTALLARLA',
    mCoachIosInAppDesc: 'Tocca 🧭 (Safari) o ⋯ in basso → "Apri in Safari", poi ⬆ → Aggiungi a Home!',
    mCoachAndroidTitle: 'INSTALLA KOMBAT GOALS',
    mCoachAndroidSub: 'App ufficiale • 0 MB • Schermo intero senza barre browser',
    mCoachAndroidInAppTitle: 'INSTALLA IN 1 TAP DA CHROME',
    mCoachAndroidInAppDesc: 'Sei nel browser interno (WhatsApp/Instagram): apri in Chrome per installarla subito come vera app!',
    mCoachSkipBrowser: 'Continua nel browser',
    mInstallTelegramBarBtn: '📲 APP UFFICIALE',
    mCoachTelegramTitle: 'SALVA LA VERA APP IN HOME',
    mCoachTelegramSub: 'Apre il link ufficiale fuori da Telegram: icona neon K, zero barra "Chiudi" e schermo intero reale!',
    mCoachTelegramBtn: '🚀 APRI E INSTALLA APP UFFICIALE',
    mCoachTelegramSkip: 'Continua qui su Telegram',
    mClanTabChat: '💬 CHAT',
    mChatOnlineCount: (n) => `${n} ONLINE IN CHAT`,
    mChatLaunchChallengeBtn: '⚔ LANCIA SFIDA',
    mChatCancelChallengeBtn: '✕ ANNULLA',
    mChatChallengeDrawerTitle: '⚔ INVIA SFIDA LIVE IN CHAT GLOBALE',
    mChatQuickTaunts: ['Chi ha coraggio? 🔥', '1v1 subito! ⚔', 'Chi accetta? 💀', 'Testiamo gli upgrade ⚡'],
    mChatTauntPlaceholder: 'Scrivi una provocazione (opzionale)...',
    mChatDefaultTaunt: 'Chi accetta la mia sfida? ⚔',
    mChatPostChallengeSubmit: '⚔ PUBBLICA SFIDA IN CHAT!',
    mChatChallengePostedTitle: '⚔ SFIDA IN CHAT GLOBALE!',
    mChatChallengePostedBody: 'Appena un guerriero accetta, parte subito il match live!',
    mChatWaitingBanner: (code) => `SFIDA ${code} APERTA IN CHAT — in attesa...`,
    mChatCardOpen: '⚔ SFIDA LIVE APERTA!',
    mChatCardActive: '🔥 SFIDA IN CORSO!',
    mChatCardFinished: '🏆 MATCH CONCLUSO',
    mChatCardExpired: '⏳ SFIDA CHIUSA',
    mChatAcceptFightBtn: '⚔ ACCETTA E COMBATTI!',
    mChatJoiningBtn: '⚡ AVVIO ARENA...',
    mChatWaitingRival: 'IN ATTESA DI SFIDANTE...',
    mChatWinnerBadge: (name) => `HA VINTO ${name}!`,
    mChatInputPlaceholder: 'Scrivi in Chat Globale...',
    mChatSendBtn: '➤ INVIA',
    mChatEmpty: 'Nessun messaggio ancora. Scrivi o lancia la prima sfida!',
    mChatOfflineErr: 'Connessione Chat in corso... riprova tra 1 secondo.',
    mProfileTitle: '🪪 PROFILO GUERRIERO',
    mProfileTagCopied: 'CODICE TAG COPIATO!',
    mProfileCopyTagHint: 'Tocca per copiare il codice univoco',
    mProfileTapHint: 'Tocca per vedere profilo e codice #TAG',
    mProfileGoalsLabel: 'OBIETTIVI',
    mGlobalRankHint: 'CLASSIFICA GLOBALE — SOLO GUERRIERI REALI',
    mRotateLandBtn: '↻ ORIZZ.',
    mRotateVertBtn: '📱 VERT.',
    mClanTabPacts: '🤝 PATTI',
    mRankEmptyReal: 'Nessun altro guerriero ancora in classifica. Invita un amico per sfidarvi!',
    mMusicLabel: 'MUSICA ARENA (BGM)',
    mMusicOn: '🎵 BGM ON',
    mMusicOff: '🎵 BGM OFF',
    mPushLabel: 'NOTIFICHE PUSH',
    mPushOnBtn: '🔔 ATTIVE',
    mPushOffBtn: '🔕 ATTIVA',
    mPushTestBtn: '🔔 TEST',
    mPushEnabledTitle: '🔔 NOTIFICHE ATTIVE!',
    mPushEnabledBody: 'Riceverai avvisi per scadenze a 2h, sfide PvP live, reazioni e Patti tra amici!',
    mPushDisabledTitle: '🔕 NOTIFICHE DISATTIVATE',
    mPushDisabledBody: 'Puoi riattivarle quando vuoi dalle Impostazioni.',
    mPushTestSentTitle: '🔔 PUSH INVIATA!',
    mPushTestSentBody: 'Controlla la barra notifiche del tuo dispositivo.',
    mGoalLockBadge: '🔒 LOCK',
    mGoalDeleteGraceBtn: (m) => `🗑 ANNULLA (${m}m)`,
    mGoalDeletedTitle: 'OBIETTIVO ANNULLATO',
    mGoalDeletedBody: 'Rimosso entro i 15 minuti di grazia.',
    mFocusBtn: '📖 FOCUS',
    mFocusTitle: '🧘 DOJO FOCUS MODE',
    mFocusStudyingTag: (name) => `${name} STA STUDIANDO...`,
    mFocusBonusHint: (bonus) => `Focus ≥5m = +${bonus} KP Bonus!`,
    mFocusBonusUnlocked: (bonus) => `✨ BONUS FOCUS SBLOCCATO (+${bonus} KP)!`,
    mFocusBonusNeed5m: (minsLeft) => `Resta in Focus altri ${minsLeft} min per +20% KP Bonus`,
    mFocusPauseBtn: '⏸ PAUSA',
    mFocusResumeBtn: '▶ RIPRENDI',
    mFocusCompleteBonusBtn: (bonus) => `✓ COMPLETA (+${bonus} BONUS!)`,
    mFocusCompleteNowBtn: '✓ COMPLETA ORA',
    mStoryBtn: '📤 CONDIVIDI STORY (9:16)',
    mStoryBtnShort: 'STORY',
    mStoryCardSettingsBtn: '📤 GENERA CARD GUERRIERO (9:16)',
    mStorySavedTitle: '📤 CARD STORY PRONTA!',
    mStorySavedBody: 'Immagine 9:16 salvata: pronta per TikTok, Instagram Stories o WhatsApp!',
    mCombat2Hint: '↓+👊 UPPERCUT • ↓+🦵 SWEEP • 🤼 GRAB/BREAKER • ↓+⚡ SUPER2',
    mPactHeaderTitle: '🤝 PATTI TRA AMICI (1v1)',
    mPactHeaderSub: 'Segna i punti direttamente qui sulla sfida (separati dalle missioni normali!): vi tenete responsabili a vicenda!',
    mPactCreateBtn: '+ CREA PATTO',
    mPactJoinPlaceholder: 'Codice patto amico (es. PT-4821)',
    mPactJoinBtn: 'ACCETTA',
    mPactTitlePlaceholder: 'es. 5 sessioni di studio questa settimana',
    mPactTargetLabel: 'TRAGUARDO',
    mPactDurationLabel: 'DURATA',
    mPactStakeLabel: 'POSTA KP',
    mPactRulesSummary: (stake, honor) =>
      `🔥 Ogni amico segna i propri punti direttamente qui sulla sfida (non dalle missioni normali!). Entrambi riuscite: +${honor} KP Bonus Onore! ⚔ Chi molla paga ${stake} KP al vincitore!`,
    mPactSubmitBtn: '🤝 CREA PATTO & OTTIENI LINK',
    mPactCreatedTitle: '🤝 PATTO CREATO!',
    mPactCreatedBody: (code) => `Codice ${code} pronto! Condividi il link col tuo amico per avviare il patto.`,
    mPactAcceptedTitle: '🔥 PATTO ATTIVO!',
    mPactAcceptedBody: (title) => `Patto "${title}" avviato! Segna i tuoi progressi direttamente sulla card della sfida.`,
    mPactCheckinBtn: '✓ SEGNA +1',
    mPactCheckinDone: '🏆 TRAGUARDO!',
    mPactCheckinCooldown: (m) => `⏳ ${m}m`,
    mPactCheckinNotePlaceholder: 'Nota rapida opzionale (es. 1h fatta!)...',
    mPactCheckinToastTitle: '🔥 PUNTO SEGNATO!',
    mPactCheckinToastBody: (prog, target) => `Ora sei a ${prog}/${target} sulla sfida! Il tuo amico è stato avvisato.`,
    mPactUndoBtn: '↩ -1',
    mPactUndoToast: 'Ultimo punto annullato.',
    mPactLogTitle: 'CRONOLOGIA SFIDA:',
    mPactEmptyTitle: 'NESSUN PATTO ATTIVO',
    mPactEmptyBody: 'Crea un Patto 1v1 con un amico o inserisci il codice PT-XXXX per iniziare la sfida di disciplina!',
    mPactWaitingFriend: 'In attesa amico...',
    mPactStatusActive: '🔥 ATTIVO',
    mPactStatusPending: '⏳ IN ATTESA AMICO',
    mPactStatusSettled: '🏁 CONCLUSO',
    mPactShareLinkBtn: '📲 INVITA AMICO (LINK)',
    mPactLinkCopiedTitle: 'LINK PATTO COPIATO!',
    mPactLinkCopiedBody: 'Mandalo su WhatsApp o Telegram al tuo amico per sigillare il Patto!',
    mPactShareMessage: (name, title, stake, url) =>
      `🤝 ${name} ti propone un Patto su KOMBAT GOALS: "${title}" (Posta: ${stake} KP)! Accetta qui: ${url}`,
    mPactOutcomeBothWon: '🏆 PATTO ONORATO DA ENTRAMBI! (+50% Bonus Onore!)',
    mPactOutcomeBothFailed: '💀 ENTRAMBI HANNO FALLITO IL PATTO!',
    mPactOutcomeYouWon: (stake) => `🏆 HAI VINTO IL PATTO! (+${stake} KP)`,
    mPactOutcomeYouLost: (stake) => `💀 PATTO PERSO (-${stake} KP)`,
    mPactInviteTitle: 'INVITO PATTO 1v1',
    mPactAcceptBtn: '🤝 ACCETTA E SIGILLA IL PATTO!',
    mPactOwnNotice: 'Questo è il tuo patto: invia il link al tuo amico per farlo accettare!',
    mPactAlreadyStarted: 'Questo patto è già stato accettato o concluso.',
    mPactPresets: [
      { id: 'study5', icon: '📚', label: '5 Studio (7g)', title: '5 sessioni di studio questa settimana', targetGoals: 5, durationDays: 7, stakeKp: 100 },
      { id: 'gym4', icon: '💪', label: '4 Palestra (7g)', title: '4 allenamenti in 7 giorni', targetGoals: 4, durationDays: 7, stakeKp: 100 },
      { id: 'sprint3', icon: '🔥', label: 'Sprint 3 (3g)', title: 'Sprint 3 obiettivi in 3 giorni', targetGoals: 3, durationDays: 3, stakeKp: 50 },
      { id: 'hard10', icon: '⚡', label: '10 Hardcore (14g)', title: '10 obiettivi senza scuse in 2 settimane', targetGoals: 10, durationDays: 14, stakeKp: 250 },
    ],
    mAuthHeroPitch: 'La To-Do List competitiva: mantieni i tuoi obiettivi reali o i tuoi amici ti asfaltano in 1v1!',
    mGuestPlayBtn: '⚡ GIOCA SUBITO (OSPITE 1-TAP)',
    mTelegramAutoLogging: '⚡ ACCESSO AUTOMATICO TELEGRAM...',
    mGuestBannerTitle: '👤 ACCOUNT OSPITE',
    mGuestSaveBtn: '💾 SALVA ACCOUNT',
    mGuestClaimTitle: '💾 SALVA IL TUO GUERRIERO',
    mGuestClaimSub: 'Scegli username e password per non perdere KP, upgrade e obiettivi su nessun dispositivo.',
    mGuestClaimDoneTitle: '✅ ACCOUNT SALVATO!',
    mGuestClaimDoneBody: 'I tuoi progressi sono ora al sicuro per sempre.',
    mFirstWinTitle: 'SCEGLI LA TUA 1ª MISSIONE DI OGGI',
    mFirstWinSub: 'Completa obiettivi reali per guadagnare KP, potenziare il guerriero e sfidare gli amici!',
    mFirstWinWeaponHint: '🗡 Hai già 100 KP: completa 1 missione (+120 KP) e sblocchi subito l’ARMA AL PLASMA (180 KP) nel Dojo!',
    mFirstWinSkipBtn: 'Scrivo io un obiettivo personalizzato →',
    mFirstWinCards: [
      { id: 'fw_study', icon: '📚', color: '#00f0ff', label: 'STUDIO 1H', short: '1 ora di studio focus', title: 'Studiare 1 ora senza distrazioni', category: 'studio', recurrence: 'daily' },
      { id: 'fw_gym', icon: '💪', color: '#39ff14', label: 'PALESTRA', short: 'Allenamento 45 min', title: 'Allenamento completo 45 min', category: 'fitness', recurrence: 'daily' },
      { id: 'fw_work', icon: '💻', color: '#a855f7', label: 'DEEP WORK', short: '1h progetto/lavoro', title: '1 ora di Deep Work sul mio progetto', category: 'lavoro', recurrence: 'weekdays' },
      { id: 'fw_read', icon: '⚡', color: '#ffd000', label: 'ROUTINE', short: 'Leggi 20 pag / abitudine', title: 'Leggere 20 pagine o routine quotidiana', category: 'personale', recurrence: 'daily' },
    ],
    mRecurrenceLabel: '🔁 ABITUDINE RICORRENTE',
    mShieldSavedNote: '🛡 Scudo usato: Streak protetta!',
    mShieldEarnedNote: '🛡 +1 SCUDO SALVA-STREAK!',
    mDojoTabStyle: '🎨 STILE',
    mSkinsTitle: '🎨 SKIN CROMATICHE SBLOCCABILI',
    mSkinsSub: 'Personalizza i colori del tuo guerriero in Home, Dojo, Arena PvP e Card Story!',
    mSkinEquippedBtn: 'EQUIPAGGIATA ✓',
    mSkinEquipBtn: 'EQUIPAGGIA',
    mSkinBuyBtn: (cost) => `SBLOCCA — ${cost} KP`,
    mSkinUnlockedTitle: '🎨 NUOVA SKIN EQUIPAGGIATA!',
    mArchetypeSwitchTitle: '🔄 CAMBIA CLASSE GUERRIERO',
    mArchetypeSwitchSub: 'Conservi tutte le statistiche, Armeria, Skin e Streak! Gratis ogni 7 giorni (o 100 KP).',
    mArchetypeCurrentBadge: 'ATTUALE ✓',
    mArchetypeSwitchFreeBtn: 'CAMBIA (GRATIS)',
    mArchetypeSwitchCostBtn: (cost) => `CAMBIA — ${cost} KP`,
    mArchetypeSwitchedTitle: '🔄 CLASSE CAMBIATA!',
    mBadgesTitle: '🏅 BADGE COLLEZIONE',
    mSeasonBanner: (num, month, days) => `🏆 STAGIONE ${num} • ${month} (${days}g rimasti)`,
    mBattleModeUnleashed: '🔥 UNLEASHED (STATS REALI)',
    mBattleModeSkill: '⚖ SKILL MATCH (BILANCIATO)',
    mQuickMatchBtn: '⚡ QUICK MATCH 1-TAP',
    mQuickMatchSearching: '🔎 CERCO SFIDANTE ONLINE (5s)...',
    mQuickMatchCancel: '✕ ANNULLA RICERCA',
    mQuickMatchGhostToast: 'Nessun umano libero in questo istante: avviato scontro vs Ghost Rival reale!',
    mFairPlayEnergyLabel: (earned, cap) => `🛡 FAIR PLAY KP OGGI: ${earned}/${cap}`,
    mFairPlayFatigueBadge: '⚡ FATICA 25% KP',
    mFairPlayCappedBadge: '🔒 CAP KP OGGI (800)',
    mFairPlayHint: 'Anti-Porchettamento: attesa minima per difficoltà (o 📖 Focus ≥5m), cap 650 KP/g + controllo Clan.',
    mFairPlayWaitBadge: (m) => `⏳ ${m}m / 📖 FOCUS`,
    mFairPlayVerifiedBadge: '🛡 VERIFICATO FOCUS',
    mFairPlayRevokedBanner: '⚖ ANNULLATO DAL CLAN (PORCHETTATA — KP STORNATI)',
    mFairPlayFakeBtn: '🚨 FAKE',
    mFairPlayFlaggedTitle: '🚨 SEGNALAZIONE REGISTRATA',
    mFairPlayFlaggedBody: (c, n) => `Voti Porchettata: ${c}/${n}. Al raggiungimento scatta storno KP + Downgrade!`,
    mFairPlayRevokedTitle: '⚖ PORCHETTATA ANNULLATA!',
    mFairPlayRevokedBody: (kp) => `Tribunale del Clan applicato: -${kp} KP stornati al giocatore!`,
    mHonorLabel: (pct) => `🛡 ONORE ${pct}%`,
    mGrabBtn: '🤼 PRESA',
    mBreakerBtn: '💥 BREAK',
  },

  en: {
    // Common
    langToggleTitle: 'Switch language (English / Italiano)',
    langSwitchLabel: 'IT',
    langCurrentName: 'ENGLISH',
    close: '✕ CLOSE',
    errorTitle: 'ERROR',
    booting: 'BOOTING KOMBAT GOALS ARCADE ROM...',

    // App Header & Nav
    rulesBtn: '📖 RULES',
    rulesBtnTitle: 'How KOMBAT GOALS works',
    muteLabel: '🔇 MUTE',
    sfxLabel: '🔊 SFX',
    sfxTitle: 'Toggle retro sound effects',
    crtTitle: 'Toggle CRT scanlines filter',
    logout: 'LOGOUT',
    tabGoals: (count) => `🎯 GOALS (${count})`,
    tabDojo: '⚡ DOJO UPGRADES',
    tabArena: '⚔ LIVE PVP ARENA',
    tabLeaderboard: '🏆 LEADERBOARD',

    // Arcade Lab (Separate Extra Mini-Apps Hub)
    labsTitle: 'ARCADE LAB • EXTRA APPS',
    labsSubtitle: 'Dedicated space for personal utilities, trainers, and extra web-apps hosted on this server.',
    labsMenuBtn: 'LAB & EXTRA APPS',
    labsBackToGame: 'Back to Kombat Goals',
    labsBackToGameShort: 'GAME',
    labsStatusLive: 'LIVE',
    labsOpenAppBtn: 'OPEN APP',
    labsFutureTitle: 'OPEN SLOT FOR FUTURE APPS',
    labsFutureDesc: 'Drop in future personal tools and mini-apps here without cluttering the main Kombat Goals navigation.',

    // App Toasts
    expiredAwayTitle: (n) => `⚠ ${n} GOAL${n === 1 ? '' : 'S'} EXPIRED WHILE YOU WERE AWAY!`,
    expiredAwayDowngrade: (list) => `DOWNGRADE APPLIED: ${list}`,
    expiredAwayNoDowngrade: 'KP penalty applied for missed deadlines.',
    expiredLoginTitle: 'GOALS EXPIRED!',
    expiredLoginBody: (n) => `${n} goal${n === 1 ? '' : 's'} expired and triggered a penalty.`,
    welcomeTitle: (name) => `WELCOME, ${name}!`,
    welcomeBody: 'Create your goals, earn KP, and dominate the Arena!',

    // AuthScreen
    authMarquee: '★ INSERT COIN • 1P OR 2P PVP LIVE ★',
    authSubtitle: 'COMPLETE YOUR GOALS • UPGRADE YOUR FIGHTER • BATTLE FRIENDS IN ARENA',
    authBlurb:
      'Turn your real-life goals into a 90s arcade battle with friends: every completed goal earns points to upgrade your pixel warrior and prove your discipline on the Leaderboard and Live PvP Arena!',
    authRegisterTab: '⚡ NEW FIGHTER (SIGN UP)',
    authLoginTab: '🔑 LOGIN (CONTINUE)',
    authRulesTab: '📖 RULES & HOW IT WORKS',
    chooseFighterTitle: 'CHOOSE YOUR FIGHTER — PICK YOUR CHARACTER ARCHETYPE',
    posePunch: 'PUNCH',
    poseKick: 'KICK',
    poseSpecial: 'SPECIAL',
    specialMovePrefix: 'SPECIAL MOVE',
    createAccountTitle: 'CREATE YOUR ARCADE ACCOUNT',
    usernameLoginLabel: 'USERNAME (FOR LOGIN) *',
    usernamePlaceholder: 'e.g. neo_ninja99',
    fighterNameLabel: 'ARENA FIGHTER NAME',
    fighterNamePlaceholder: 'e.g. CYBER-MAX (optional)',
    passwordPinLabel: 'PASSWORD / SECRET PIN *',
    passwordMinPlaceholder: 'At least 4 characters',
    loadingText: 'LOADING...',
    enterArenaBtn: '▶ ENTER THE ARENA (+100 KP BONUS)',
    loginTitle: 'PRESS START — SIGN IN TO YOUR PROFILE',
    usernameLabel: 'USERNAME',
    yourUsernamePlaceholder: 'Your username',
    passwordLabel: 'PASSWORD',
    yourPasswordPlaceholder: 'Your password',
    verifyingText: 'VERIFYING...',
    continueTournamentBtn: '▶ CONTINUE TOURNAMENT',

    // RulesModal
    rulesModalTitle: '📖 ARCADE MANUAL — WHAT IS KOMBAT GOALS?',
    rulesModalSubtitle: 'Real-life discipline turned into a retro arcade fighter with friends.',
    rulesHeroPre: 'is a gamified challenge built to help you',
    rulesHeroHighlight1: 'actually follow through on the goals you set',
    rulesHeroMid: 'every day, adding',
    rulesHeroHighlight2: 'accountability and healthy rivalry with friends',
    rulesHeroEnd:
      ': the more consistent you are in real life, the stronger and flashier your arcade fighter becomes in the Arena!',
    rulesList: [
      {
        num: '01',
        color: '#00f0ff',
        icon: '🎯',
        title: 'SET REAL-LIFE GOALS',
        body: 'Build your quest list (study, work, fitness, personal projects) for today, tomorrow, this week, or this month. Harder or longer-horizon goals award more Kombat Points (KP) when completed.',
      },
      {
        num: '02',
        color: '#ffd000',
        icon: '⚡',
        title: 'UPGRADE THROUGH DISCIPLINE',
        body: 'Spend KP in the Dojo to boost HP, Attack, Defense, Speed, Special, and unlock visual evolutions (Plasma Weapon, Aura, Overdrive, Elder Mantle). Battles award ZERO credits — real goals are the only way to power up!',
      },
      {
        num: '03',
        color: '#ff1e3c',
        icon: '⚠',
        title: 'MISS A GOAL, RISK A DOWNGRADE',
        body: 'Failing or letting a goal expire deducts KP and resets your streak. If the penalty exceeds your KP reserve, your fighter is automatically downgraded and loses unlocked upgrades!',
      },
      {
        num: '04',
        color: '#ff2a85',
        icon: '⚔',
        title: 'COMPARE & FIGHT FRIENDS LIVE',
        body: 'Climb the Leaderboard to prove your consistency, scout head-to-head stats, and battle friends in Mortal Kombat-style 2D matches (online via room code MK-XXXX, 2P on one keyboard, or vs AI)!',
      },
    ],
    rulesControlsTitle: '🎮 QUICK PVP ARENA CONTROLS',
    rulesP1Label: 'Player 1 / Online:',
    rulesP1Controls: '[A/D] Move • [W] Jump • [S] Block • [F] Punch • [G] Kick •',
    rulesP1Special: '[H] Special Move / Fatality',
    rulesP1PadNote: '(on-screen Touch Pad also available)',
    rulesP2Label: 'Player 2 (Local 2P):',
    rulesP2Controls: '[←/→] Move • [↑] Jump • [↓] Block • [J] Punch • [K] Kick •',
    rulesP2Special: '[L] Special Move',
    rulesCtaBtn: "⚔ GOT IT — LET'S FIGHT!",

    // DashboardGoals
    expiredNow: 'EXPIRED!',
    countdownDaysHours: (d, h) => `${d}d ${h}h left`,
    countdownHoursMins: (h, m) => `${h}h ${m}m left`,
    countdownMins: (m) => `${m}m left`,
    goalAcceptedTitle: 'NEW MISSION ACCEPTED!',
    goalAcceptedBody: (title, kp) => `"${title}" (+${kp} KP on completion)`,
    goalCompletedTitle: 'FLAWLESS DISCIPLINE!',
    goalCompletedBody: (title, kp, xp, streak) =>
      `Completed "${title}" → +${kp} KP, +${xp} XP! Streak: ${streak}🔥`,
    goalDowngradeTitle: '⚠ DISCIPLINE BROKEN — DOWNGRADE!',
    goalDowngradeBody: (pen, list) => `-${pen} KP! Your fighter suffered a downgrade: ${list}`,
    goalExpiredTitle: 'TIME EXPIRED!',
    goalFailedTitle: 'MISSION FAILED!',
    goalFailedBody: (pen) => `-${pen} KP and streak reset. Stay sharp!`,
    checkExpiredFoundTitle: (n) => `${n} GOAL${n === 1 ? '' : 'S'} EXPIRED!`,
    checkExpiredDowngradeBody: (lost, list) => `-${lost} KP • DOWNGRADE: ${list}`,
    checkExpiredPenaltyBody: (lost) => `-${lost} KP deducted for missed deadlines.`,
    checkExpiredOkTitle: 'ALL CLEAR',
    checkExpiredOkBody: 'No expired goals! Keep pushing!',
    newGoalTitle: '+ NEW GOAL',
    freeModeNote: 'Free Mode: add any real-life goal you want to conquer',
    goalTitleLabel: 'GOAL TITLE *',
    goalTitlePlaceholder: 'e.g. Study Algorithms for 2h',
    goalDescLabel: 'DETAILS / NOTES (OPTIONAL)',
    goalDescPlaceholder: 'What counts as completing this goal?',
    categoryLabel: 'CATEGORY',
    timeframeLabel: 'TIME HORIZON',
    difficultyLabel: 'DIFFICULTY (SETS REWARD!)',
    rewardLabel: (pts) => `REWARD: +${pts} KP`,
    xpStreakHint: (xp) => `+${xp} XP (+Streak bonus)`,
    ifFailLabel: (pen) => `IF FAILED: -${pen} KP`,
    downgradeRiskWarn: '⚠ DOWNGRADE RISK!',
    coveredByReserve: 'Covered by KP reserve',
    savingBtn: 'SAVING...',
    addGoalBtn: '⚔ ADD TO QUEST LOG',
    questLogHeader: (count) => `QUEST LOG — YOUR GOALS (${count} ACTIVE)`,
    reserveLinePre: 'Current KP reserve:',
    reserveLineMid: '• If a penalty exceeds your KP, your fighter suffers a',
    reserveLineEnd: '!',
    checkDeadlinesBtn: '⏱ CHECK DEADLINES',
    filterActive: 'ACTIVE',
    filterCompleted: 'COMPLETED',
    filterFailed: 'FAILED / EXPIRED',
    filterAll: 'ALL',
    allTimeframes: 'ALL TIMEFRAMES',
    noMissionsTitle: 'NO MISSIONS IN THIS SECTION',
    noMissionsBody: 'Add a goal on the left to earn Kombat Points and upgrade your fighter!',
    badgeCompleted: '✓ COMPLETED',
    badgeExpired: 'EXPIRED',
    badgeFailed: 'FAILED',
    penaltyPrefix: (pen) => `Penalty: -${pen} KP`,
    failEqualsDowngrade: '⚠ FAILURE = DOWNGRADE!',
    completeBtn: '✓ COMPLETE!',
    failBtn: (pen) => `✕ FAILED (-${pen})`,
    failBtnTitle: 'Mark as failed (applies KP penalty and possible downgrade)',

    // DojoUpgrades
    powerUpBoughtTitle: 'POWER UP PURCHASED!',
    powerUpBoughtBody: (name, cost, pwr) => `${name} upgraded (-${cost} KP)! Power Level is now: ${pwr}`,
    insufficientKpTitle: 'NOT ENOUGH KP',
    combatStatsTitle: 'COMBAT STATISTICS',
    statAttack: 'ATTACK',
    statDefense: 'DEFENSE',
    statSpeedCrit: 'SPEED/CRIT',
    statSpecialSpirit: 'SPECIAL SPIRIT',
    activeGearTitle: 'ACTIVE LOOK & GEAR:',
    downgradesNoticePre: '⚠ Downgrades suffered so far:',
    downgradesNoticeEnd: '(from missed goals). Complete missions to reclaim your rank!',
    dojoStatsTitle: 'DOJO — STAT UPGRADES',
    dojoStatsSubtitle: 'Every level boosts your actual strength in PvP battles and raises your rank!',
    maxLevelBtn: '★ MAX LEVEL',
    upgradingBtn: 'UPGRADING...',
    buyLevelBtn: (lvl, cost) => `BUY LV.${lvl} — ${cost} KP`,
    armoryTitle: 'LEGENDARY ARMORY — VISUAL EVOLUTION & SPECIAL',
    armorySubtitle: 'These upgrades visually transform your pixel-art sprite and unlock Overdrive in the Arena!',
    gearActiveBadge: 'ACTIVE ✓',
    gearEquippedBtn: 'EQUIPPED ✓',
    gearUnlockingBtn: 'UNLOCKING...',
    gearUnlockBtn: (cost) => `UNLOCK — ${cost} KP`,
    chronicleTitle: 'WARRIOR CHRONICLE (UPGRADES, GOALS & DOWNGRADES)',
    chronicleEmpty: 'No events recorded yet.',
    lostTag: 'LOST!',

    // Leaderboard
    leaderboardTitle: '🏆 HALL OF KOMBAT — GLOBAL LEADERBOARD',
    leaderboardSubtitle: 'Compare stats with other fighters and challenge them in the Arena!',
    sortScore: 'SCORE',
    sortPower: 'POWER LV',
    sortPvpWins: 'PVP WINS',
    sortGoals: 'GOALS',
    loadingHighScores: 'LOADING HIGH SCORES...',
    colFighter: 'FIGHTER',
    colRank: 'RANK',
    colPower: 'POWER',
    colGoals: 'GOALS',
    colPvp: 'PVP (W-L)',
    colScore: 'KOMBAT SCORE',
    colActions: 'ACTIONS',
    youBadge: 'YOU',
    vsCompareBtn: 'VS COMPARE',
    challengeBtn: '⚔ FIGHT',
    scoutingTitle: '⚡ FIGHTER COMPARISON — PRE-MATCH SCOUTING',
    statSpeed: 'SPEED',
    statGoalsCompleted: 'GOALS COMPLETED',
    challengeInArenaBtn: (name) => `⚔ CHALLENGE ${name} IN ARENA!`,

    // ArenaPvP
    opponentLeftTitle: 'OPPONENT DISCONNECTED',
    opponentLeftBody: 'Your rival left the room.',
    arenaChooseMode: '⚔ KOMBAT ARENA — CHOOSE BATTLE MODE',
    arenaFunNote:
      'Pure fun & bragging rights with friends (zero KP awarded: your fighter only grows by completing real goals!)',
    modeVsAi: '🤖 ARCADE VS RIVAL',
    modeLocal2p: '🎮 LOCAL 2P (KEYBOARD)',
    modePvpOnline: '🌐 LIVE ONLINE PVP',
    liveRoomBanner: (code, side) => `🌐 LIVE PVP ROOM ${code} • YOU ARE PLAYER ${side}`,
    local2pBanner: '🎮 LOCAL 2P VERSUS',
    arcadeAiBanner: (diff) => `🤖 ARCADE KOMBAT • AI ${diff}`,
    hidePad: 'HIDE PAD',
    showPad: 'ON-SCREEN PAD',
    exitArena: '✕ EXIT ARENA',
    padLeft: '◀ LEFT',
    padRight: 'RIGHT ▶',
    padJump: '▲ JUMP',
    padBlock: '🛡 BLOCK',
    padPunch: '👊 PUNCH',
    padKick: '🦵 KICK',
    padSpecial: '⚡ SPECIAL / FATALITY',
    legendP1Move: '[A/D] Move • [W] Jump • [S] Block • [F] Punch • [G] Kick •',
    legendP1Special: '[H] Special Move / Fatality',
    legendP1Alt: ' (or Arrows + J/K/L)',
    legendP2Move: '[←/→] Move • [↑] Jump • [↓] Block • [J] Punch • [K] Kick •',
    legendP2Special: '[L] Special Move',
    winsMatch: (name, fatality) => `🏆 ${name} WINS THE MATCH!${fatality ? ' — FATALITY!' : ''}`,
    matchRecordedNote: 'Result recorded on your PvP record! Complete real goals to earn KP and power up.',
    instantRematchBtn: '🔄 INSTANT REMATCH',
    backToRoomBtn: '🔄 BACK TO ROOM FOR REMATCH',
    changeOpponentBtn: 'CHANGE OPPONENT / STAGE',
    onlineLobbyTitle: '🌐 LIVE ONLINE PVP — BATTLE A FRIEND IN REAL TIME',
    onlineLobbyDesc:
      'Create a room, share the code with a friend (or open a second browser tab!) and fight live with your upgraded fighters!',
    wsOnline: '● PVP SERVER ONLINE',
    wsConnecting: '○ CONNECTING...',
    createRoomTitle: 'CREATE A NEW ROOM',
    stageLabel: 'ARENA STAGE',
    createRoomBtn: '⚡ CREATE LIVE PVP ROOM',
    joinCodeTitle: 'JOIN BY ROOM CODE',
    joinCodePlaceholder: 'e.g. MK-4821',
    joinBtn: 'JOIN',
    openRoomsLabel: (n) => `OPEN ROOMS NOW (${n}):`,
    noOpenRooms: 'No open rooms right now. Create one and invite a friend!',
    challengeRoomBtn: 'FIGHT!',
    shareCodeLabel: 'ROOM CODE TO SHARE: ',
    codeCopiedTitle: 'CODE COPIED!',
    codeCopiedBody: (code) => `Send ${code} to your friend.`,
    copyCodeBtn: '📋 COPY CODE',
    leaveBtn: 'LEAVE',
    slotWaiting: 'WAITING...',
    waitingP2: 'WAITING FOR PLAYER 2...',
    shareCodePromptPre: 'Share room code',
    waitOpponentBtn: 'WAIT FOR AN OPPONENT TO JOIN',
    cancelReadyBtn: 'CANCEL READY',
    readyFightBtn: "⚡ I'M READY — FIGHT!",
    p1YouBadge: 'PLAYER 1 (YOU)',
    p2Badge: 'PLAYER 2',
    rivalAiBadge: 'RIVAL (AI GHOST)',
    loadingRivals: 'Loading challengers...',
    chooseOpponentLabel: 'PICK OPPONENT FROM LEADERBOARD',
    arenaStageLabel: 'ARENA / STAGE',
    cpuDiffLabel: 'CPU DIFFICULTY',
    cpuRookie: 'ROOKIE (TRAINING)',
    cpuWarrior: 'WARRIOR (BALANCED)',
    cpuMaster: 'KOMBAT MASTER (HARD)',
    startFightBtn: '🔥 FIGHT! START BATTLE',
    fatalityPromptCanvas: 'PRESS SPECIAL FOR FATALITY!',

    // Mobile Edition compact labels
    mDockGoals: 'QUESTS',
    mDockHome: 'HOME',
    mDockDojo: 'DOJO',
    mDockArena: 'ARENA',
    mDockRank: 'CLAN',
    mHomeNextRank: (rankName, missing) => `NEXT RANK: ${rankName} (-${missing} PWR)`,
    mHomeMaxRank: '★ MAX RANK — ELDER GOD ★',
    mHomeUrgentTitle: 'ACTIVE MISSIONS',
    mHomeSeeAll: (n) => `ALL (${n}) →`,
    mHomeEmptyHint: 'Add a real-life goal in 3 seconds to upgrade your warrior!',
    mHomeAddGoalBtn: '+ NEW GOAL',
    mHomeChallengeFriendBtn: '⚔ FIGHT FRIEND',
    mHoldToFinish: '⚡ HOLD — FINISH!',
    mHoldCharging: 'CHARGING STRIKE...',
    mQuickPresetsLabel: '⚡ QUICK PRESETS (1-TAP)',
    mQuickPresets: [
      { id: 'study', icon: '📚', label: '1h Study', title: '1 hour focused study session', category: 'studio', difficulty: 'medium', timeframe: 'today' },
      { id: 'workout', icon: '💪', label: 'Workout', title: 'Full 45 min workout', category: 'fitness', difficulty: 'medium', timeframe: 'today' },
      { id: 'read', icon: '📖', label: 'Read 20p', title: 'Read 20 pages of a book', category: 'personale', difficulty: 'easy', timeframe: 'today' },
      { id: 'deepwork', icon: '💻', label: '2h Deep Work', title: '2 hour deep work sprint', category: 'lavoro', difficulty: 'hard', timeframe: 'today' },
      { id: 'weekly', icon: '🔥', label: '7-Day Boss', title: 'Conquer this week’s boss goal', category: 'personale', difficulty: 'epic', timeframe: 'week' },
    ],
    mRepeatTodayBtn: '↻ REPEAT TODAY',
    mNextUnlockLabel: (name, missing) => `NEXT GEAR: ${name} (-${missing} KP)`,
    mNextUnlockReady: (name) => `★ READY TO UNLOCK: ${name}!`,
    mAllGearUnlocked: '👑 ALL LEGENDARY ARMORY UNLOCKED!',
    mPreviewDeltaHint: 'Tap a card to preview stat boost',
    mClanTabRank: '🏆 RANKINGS',
    mClanTabFeed: '📢 CLAN FEED',
    mFeedEmpty: 'No clan activity yet. Complete a goal to kick things off!',
    mRespectBtn: '🔥 RESPECT',
    mShameBtn: '💀 SHAME',
    mShareWhatsappBtn: '📲 INVITE FRIEND (LINK)',
    mShareMessage: (name, code, url) => `⚔ ${name} challenges you on KOMBAT GOALS! Join room ${code} live: ${url}`,
    mInviteCopiedTitle: 'CHALLENGE LINK COPIED!',
    mInviteCopiedBody: 'Paste it on WhatsApp or Telegram — your friend jumps straight into your room!',
    mAutoJoinRoomToast: (code) => `Joining live room ${code}...`,
    mSpecialCharging: (pct) => `SPECIAL ${pct}%`,
    mSpecialReady: '⚡ SPECIAL READY!',
    mOverdriveReady: '🔥 OVERDRIVE MAX!',
    mFatalityReady: '💀 FATALITY!',
    mRotateTip: '↻ ROTATE LANDSCAPE FOR FULL-SCREEN',
    mFullscreenBtn: '⛶ FULL',
    mPadSlideHint: 'SLIDE',
    mSettingsTitle: '⚙ ARCADE SETTINGS',
    mLanguageLabel: 'LANGUAGE / LINGUA',
    mAudioLabel: 'RETRO SFX AUDIO',
    mCrtLabel: 'CRT SCANLINES',
    mAuthNewShort: '⚡ NEW',
    mAuthLoginShort: '🔑 LOGIN',
    mChooseAndNext: (name) => `▶ PICK ${name} →`,
    mChangeFighter: '← CHANGE',
    mTapFighterHint: 'TAP FIGHTER!',
    mNewGoalFab: '+ NEW GOAL',
    mDojoTabStats: '💪 STATS',
    mDojoTabGear: '🗡 ARMORY',
    mDojoTabLog: '📜 LOG',
    mModeAiShort: '🤖 VS AI',
    mModeLiveShort: '🌐 LIVE PVP',
    mMode2pShort: '🎮 2P',
    mFightBtnShort: '🔥 FIGHT!',
    mJumpShort: 'JUMP',
    mBlockShort: 'BLOCK',
    mPunchShort: 'PUNCH',
    mKickShort: 'KICK',
    mSpecialShort: '⚡ SPECIAL',
    mLocal2pPhoneHint: 'PC keyboard mode (on phone use 🌐 LIVE PVP to fight friends!)',
    mInstallBannerLabel: '📲 PLAY FULL-SCREEN APP',
    mInstallBannerBtn: 'INSTALL APP',
    mInstallSettingsBtn: '📲 INSTALL AS PHONE APP',
    mInstallModalTitle: '📲 INSTALL KOMBAT GOALS',
    mInstallModalSub: 'No browser bars, real Home Screen icon, and full-screen gameplay like a native mobile game!',
    mInstallInAppWarn: '⚠ You are inside an in-app browser (WhatsApp/Instagram): tap ⋯ / ⋮ and choose "Open in Safari" or "Open in Chrome" to install!',
    mInstallIosStep1Title: '1. TAP SHARE',
    mInstallIosStep1Desc: 'Tap the ⬆ (Share) button at the bottom of Safari.',
    mInstallIosStep2Title: '2. ADD TO HOME SCREEN',
    mInstallIosStep2Desc: 'Scroll down and tap "＋ Add to Home Screen", then "Add"!',
    mInstallAndroidStep1Title: '1. OPEN CHROME MENU',
    mInstallAndroidStep1Desc: 'Tap the three dots ⋮ in the top-right corner of your browser.',
    mInstallAndroidStep2Title: '2. INSTALL APP',
    mInstallAndroidStep2Desc: 'Tap "📲 Install app" (or "Add to Home screen") to get the official icon!',
    mInstallNativeNowBtn: '⚡ INSTALL NOW (1-TAP)',
    mInstallGotItBtn: '✓ GOT IT, BACK TO GAME',
    mInstallOpenChromeBtn: '🚀 OPEN IN CHROME & INSTALL',
    mCoachIosTitle: 'INSTALL AS APP (2 SEC)',
    mCoachIosStep1: '1. Tap ⬆ below',
    mCoachIosStep2: '2. ＋ Add to Home',
    mCoachIosAltStep1: '1. Tap ⬆ top-right',
    mCoachIosInAppTitle: 'OPEN IN SAFARI TO INSTALL',
    mCoachIosInAppDesc: 'Tap 🧭 (Safari) or ⋯ below → "Open in Safari", then ⬆ → Add to Home Screen!',
    mCoachAndroidTitle: 'INSTALL KOMBAT GOALS',
    mCoachAndroidSub: 'Official App • 0 MB • Full-screen with zero browser bars',
    mCoachAndroidInAppTitle: '1-TAP INSTALL IN CHROME',
    mCoachAndroidInAppDesc: 'You are in an in-app browser (WhatsApp/Instagram): open in Chrome to install instantly as a real app!',
    mCoachSkipBrowser: 'Continue in browser',
    mInstallTelegramBarBtn: '📲 OFFICIAL APP',
    mCoachTelegramTitle: 'SAVE OFFICIAL APP TO HOME',
    mCoachTelegramSub: 'Opens the official link outside Telegram: neon K icon, zero "Close" bar & true fullscreen!',
    mCoachTelegramBtn: '🚀 OPEN & INSTALL OFFICIAL APP',
    mCoachTelegramSkip: 'Continue here in Telegram',
    mClanTabChat: '💬 CHAT',
    mChatOnlineCount: (n) => `${n} ONLINE IN CHAT`,
    mChatLaunchChallengeBtn: '⚔ CHALLENGE',
    mChatCancelChallengeBtn: '✕ CANCEL',
    mChatChallengeDrawerTitle: '⚔ POST LIVE CHALLENGE IN GLOBAL CHAT',
    mChatQuickTaunts: ['Who dares fight me? 🔥', '1v1 right now! ⚔', 'Step up! 💀', 'Testing my upgrades ⚡'],
    mChatTauntPlaceholder: 'Add a battle taunt (optional)...',
    mChatDefaultTaunt: 'Who accepts my challenge? ⚔',
    mChatPostChallengeSubmit: '⚔ POST CHALLENGE IN CHAT!',
    mChatChallengePostedTitle: '⚔ CHALLENGE LIVE IN CHAT!',
    mChatChallengePostedBody: 'The moment anyone accepts, the live match starts immediately!',
    mChatWaitingBanner: (code) => `CHALLENGE ${code} OPEN IN CHAT — waiting...`,
    mChatCardOpen: '⚔ LIVE CHALLENGE OPEN!',
    mChatCardActive: '🔥 BATTLE IN PROGRESS!',
    mChatCardFinished: '🏆 MATCH FINISHED',
    mChatCardExpired: '⏳ CHALLENGE CLOSED',
    mChatAcceptFightBtn: '⚔ ACCEPT & FIGHT!',
    mChatJoiningBtn: '⚡ LAUNCHING ARENA...',
    mChatWaitingRival: 'WAITING FOR CHALLENGER...',
    mChatWinnerBadge: (name) => `${name} WON!`,
    mChatInputPlaceholder: 'Message Global Chat...',
    mChatSendBtn: '➤ SEND',
    mChatEmpty: 'No messages yet. Say hi or drop the first challenge!',
    mChatOfflineErr: 'Connecting to Global Chat... try again in a second.',
    mProfileTitle: '🪪 FIGHTER PROFILE',
    mProfileTagCopied: 'PLAYER TAG COPIED!',
    mProfileCopyTagHint: 'Tap to copy unique tag',
    mProfileTapHint: 'Tap to inspect profile & #TAG',
    mProfileGoalsLabel: 'GOALS',
    mGlobalRankHint: 'GLOBAL RANKING — REAL WARRIORS ONLY',
    mRotateLandBtn: '↻ LAND.',
    mRotateVertBtn: '📱 VERT.',
    mClanTabPacts: '🤝 PACTS',
    mRankEmptyReal: 'No other fighters on the leaderboard yet. Invite a friend to compete!',
    mMusicLabel: 'ARENA MUSIC (BGM)',
    mMusicOn: '🎵 BGM ON',
    mMusicOff: '🎵 BGM OFF',
    mPushLabel: 'PUSH NOTIFICATIONS',
    mPushOnBtn: '🔔 ACTIVE',
    mPushOffBtn: '🔕 ENABLE',
    mPushTestBtn: '🔔 TEST',
    mPushEnabledTitle: '🔔 PUSH ACTIVE!',
    mPushEnabledBody: 'You will get 2h deadline alerts, live PvP challenges, reactions, and Friend Pact updates!',
    mPushDisabledTitle: '🔕 PUSH DISABLED',
    mPushDisabledBody: 'You can re-enable notifications anytime in Settings.',
    mPushTestSentTitle: '🔔 TEST PUSH SENT!',
    mPushTestSentBody: 'Check your device notification bar.',
    mGoalLockBadge: '🔒 LOCKED',
    mGoalDeleteGraceBtn: (m) => `🗑 UNDO (${m}m)`,
    mGoalDeletedTitle: 'GOAL REMOVED',
    mGoalDeletedBody: 'Removed within the 15-minute grace window.',
    mFocusBtn: '📖 FOCUS',
    mFocusTitle: '🧘 DOJO FOCUS MODE',
    mFocusStudyingTag: (name) => `${name} IS STUDYING...`,
    mFocusBonusHint: (bonus) => `Focus ≥5m = +${bonus} KP Bonus!`,
    mFocusBonusUnlocked: (bonus) => `✨ FOCUS BONUS UNLOCKED (+${bonus} KP)!`,
    mFocusBonusNeed5m: (minsLeft) => `Stay in Focus ${minsLeft} more min for +20% KP Bonus`,
    mFocusPauseBtn: '⏸ PAUSE',
    mFocusResumeBtn: '▶ RESUME',
    mFocusCompleteBonusBtn: (bonus) => `✓ COMPLETE (+${bonus} BONUS!)`,
    mFocusCompleteNowBtn: '✓ COMPLETE NOW',
    mStoryBtn: '📤 SHARE STORY CARD (9:16)',
    mStoryBtnShort: 'STORY',
    mStoryCardSettingsBtn: '📤 GENERATE WARRIOR CARD (9:16)',
    mStorySavedTitle: '📤 STORY CARD READY!',
    mStorySavedBody: '9:16 PNG saved: ready for TikTok, Instagram Stories, or WhatsApp!',
    mCombat2Hint: '↓+👊 UPPERCUT • ↓+🦵 SWEEP • 🤼 GRAB/BREAKER • ↓+⚡ SUPER2',
    mPactHeaderTitle: '🤝 FRIEND PACTS (1v1)',
    mPactHeaderSub: 'Mark check-ins directly on the challenge (separate from normal goals!): hold each other accountable!',
    mPactCreateBtn: '+ NEW PACT',
    mPactJoinPlaceholder: 'Friend pact code (e.g. PT-4821)',
    mPactJoinBtn: 'ACCEPT',
    mPactTitlePlaceholder: 'e.g. 5 study sessions this week',
    mPactTargetLabel: 'TARGET',
    mPactDurationLabel: 'DURATION',
    mPactStakeLabel: 'KP STAKE',
    mPactRulesSummary: (stake, honor) =>
      `🔥 Each friend marks points directly on this challenge (not from regular quests!). Both hit target: +${honor} KP Honor Bonus! ⚔ Loser pays ${stake} KP to winner!`,
    mPactSubmitBtn: '🤝 CREATE PACT & GET LINK',
    mPactCreatedTitle: '🤝 PACT CREATED!',
    mPactCreatedBody: (code) => `Code ${code} ready! Share the link with your friend to seal the pact.`,
    mPactAcceptedTitle: '🔥 PACT ACTIVE!',
    mPactAcceptedBody: (title) => `Pact "${title}" started! Mark your check-ins directly on this challenge card.`,
    mPactCheckinBtn: '✓ MARK +1',
    mPactCheckinDone: '🏆 GOAL HIT!',
    mPactCheckinCooldown: (m) => `⏳ ${m}m`,
    mPactCheckinNotePlaceholder: 'Optional short note (e.g. 1h done!)...',
    mPactCheckinToastTitle: '🔥 POINT MARKED!',
    mPactCheckinToastBody: (prog, target) => `You are now at ${prog}/${target} on this pact! Your friend was notified.`,
    mPactUndoBtn: '↩ -1',
    mPactUndoToast: 'Last check-in undone.',
    mPactLogTitle: 'CHALLENGE LOG:',
    mPactEmptyTitle: 'NO ACTIVE PACTS',
    mPactEmptyBody: 'Create a 1v1 Friend Pact or enter a PT-XXXX code to kick off an accountability battle!',
    mPactWaitingFriend: 'Waiting for friend...',
    mPactStatusActive: '🔥 ACTIVE',
    mPactStatusPending: '⏳ WAITING FRIEND',
    mPactStatusSettled: '🏁 SETTLED',
    mPactShareLinkBtn: '📲 INVITE FRIEND (LINK)',
    mPactLinkCopiedTitle: 'PACT LINK COPIED!',
    mPactLinkCopiedBody: 'Send it on WhatsApp or Telegram so your friend can accept the Pact!',
    mPactShareMessage: (name, title, stake, url) =>
      `🤝 ${name} challenges you to a Friend Pact on KOMBAT GOALS: "${title}" (Stake: ${stake} KP)! Accept here: ${url}`,
    mPactOutcomeBothWon: '🏆 HONORED BY BOTH WARRIORS! (+50% Honor Bonus!)',
    mPactOutcomeBothFailed: '💀 BOTH WARRIORS FAILED THE PACT!',
    mPactOutcomeYouWon: (stake) => `🏆 YOU WON THE PACT! (+${stake} KP)`,
    mPactOutcomeYouLost: (stake) => `💀 PACT LOST (-${stake} KP)`,
    mPactInviteTitle: '1v1 FRIEND PACT INVITE',
    mPactAcceptBtn: '🤝 ACCEPT & SEAL THE PACT!',
    mPactOwnNotice: 'This is your own pact: send the link to your friend so they can accept!',
    mPactAlreadyStarted: 'This pact has already been accepted or settled.',
    mPactPresets: [
      { id: 'study5', icon: '📚', label: '5 Study (7d)', title: '5 focused study sessions this week', targetGoals: 5, durationDays: 7, stakeKp: 100 },
      { id: 'gym4', icon: '💪', label: '4 Workouts (7d)', title: '4 full workouts in 7 days', targetGoals: 4, durationDays: 7, stakeKp: 100 },
      { id: 'sprint3', icon: '🔥', label: '3-Day Sprint', title: '3 goals in 3 days sprint', targetGoals: 3, durationDays: 3, stakeKp: 50 },
      { id: 'hard10', icon: '⚡', label: '10 Hardcore (14d)', title: '10 goals no excuses in 2 weeks', targetGoals: 10, durationDays: 14, stakeKp: 250 },
    ],
    mAuthHeroPitch: 'The competitive To-Do List: hit your real-life goals or your friends crush you in 1v1!',
    mGuestPlayBtn: '⚡ PLAY INSTANTLY (1-TAP GUEST)',
    mTelegramAutoLogging: '⚡ TELEGRAM AUTO-LOGIN...',
    mGuestBannerTitle: '👤 GUEST ACCOUNT',
    mGuestSaveBtn: '💾 SAVE ACCOUNT',
    mGuestClaimTitle: '💾 SAVE YOUR WARRIOR',
    mGuestClaimSub: 'Pick a permanent username & password to keep all KP, upgrades, and goals forever.',
    mGuestClaimDoneTitle: '✅ ACCOUNT SAVED!',
    mGuestClaimDoneBody: 'Your progress is now permanently protected.',
    mFirstWinTitle: 'PICK YOUR 1ST MISSION FOR TODAY',
    mFirstWinSub: 'Complete real-life goals to earn KP, upgrade your fighter, and beat your friends!',
    mFirstWinWeaponHint: '🗡 You start with 100 KP: complete 1 goal (+120 KP) to unlock the PLASMA WEAPON (180 KP) in Dojo!',
    mFirstWinSkipBtn: 'I’ll write my own custom goal →',
    mFirstWinCards: [
      { id: 'fw_study', icon: '📚', color: '#00f0ff', label: '1H STUDY', short: '1h focused study', title: '1 hour focused study session', category: 'studio', recurrence: 'daily' },
      { id: 'fw_gym', icon: '💪', color: '#39ff14', label: 'WORKOUT', short: '45 min workout', title: 'Full 45 min workout', category: 'fitness', recurrence: 'daily' },
      { id: 'fw_work', icon: '💻', color: '#a855f7', label: 'DEEP WORK', short: '1h project sprint', title: '1 hour deep work sprint', category: 'lavoro', recurrence: 'weekdays' },
      { id: 'fw_read', icon: '⚡', color: '#ffd000', label: 'ROUTINE', short: 'Read 20 pages / habit', title: 'Read 20 pages or daily routine', category: 'personale', recurrence: 'daily' },
    ],
    mRecurrenceLabel: '🔁 RECURRING HABIT',
    mShieldSavedNote: '🛡 Shield used: Streak protected!',
    mShieldEarnedNote: '🛡 +1 STREAK SHIELD EARNED!',
    mDojoTabStyle: '🎨 STYLE',
    mSkinsTitle: '🎨 UNLOCKABLE CHROMATIC SKINS',
    mSkinsSub: 'Customize your fighter colors across Home, Dojo, PvP Arena, and Story Cards!',
    mSkinEquippedBtn: 'EQUIPPED ✓',
    mSkinEquipBtn: 'EQUIP',
    mSkinBuyBtn: (cost) => `UNLOCK — ${cost} KP`,
    mSkinUnlockedTitle: '🎨 NEW SKIN EQUIPPED!',
    mArchetypeSwitchTitle: '🔄 SWITCH FIGHTER CLASS',
    mArchetypeSwitchSub: 'Keep ALL stats, Armory gear, Skins, and Streak! Free once every 7 days (or 100 KP).',
    mArchetypeCurrentBadge: 'ACTIVE ✓',
    mArchetypeSwitchFreeBtn: 'SWITCH (FREE)',
    mArchetypeSwitchCostBtn: (cost) => `SWITCH — ${cost} KP`,
    mArchetypeSwitchedTitle: '🔄 CLASS SWITCHED!',
    mBadgesTitle: '🏅 COLLECTION BADGES',
    mSeasonBanner: (num, month, days) => `🏆 SEASON ${num} • ${month} (${days}d left)`,
    mBattleModeUnleashed: '🔥 UNLEASHED (REAL STATS)',
    mBattleModeSkill: '⚖ SKILL MATCH (BALANCED)',
    mQuickMatchBtn: '⚡ 1-TAP QUICK MATCH',
    mQuickMatchSearching: '🔎 FINDING LIVE OPPONENT (5s)...',
    mQuickMatchCancel: '✕ CANCEL SEARCH',
    mQuickMatchGhostToast: 'No live human free right now — launched an instant Ghost Rival battle!',
    mFairPlayEnergyLabel: (earned, cap) => `🛡 FAIR PLAY KP TODAY: ${earned}/${cap}`,
    mFairPlayFatigueBadge: '⚡ FATIGUE 25% KP',
    mFairPlayCappedBadge: '🔒 DAILY KP CAP (800)',
    mFairPlayHint: 'Anti-Farming: min wait per difficulty (or 📖 Focus ≥5m), 650 KP/day cap + Clan Fake Tribunal.',
    mFairPlayWaitBadge: (m) => `⏳ ${m}m / 📖 FOCUS`,
    mFairPlayVerifiedBadge: '🛡 FOCUS VERIFIED',
    mFairPlayRevokedBanner: '⚖ REVOKED BY CLAN (FAKE GOAL — KP CLAWED BACK)',
    mFairPlayFakeBtn: '🚨 FAKE',
    mFairPlayFlaggedTitle: '🚨 FAIR PLAY REPORT LOGGED',
    mFairPlayFlaggedBody: (c, n) => `Fake votes: ${c}/${n}. Reaching threshold revokes KP & downgrades cheater!`,
    mFairPlayRevokedTitle: '⚖ FAKE GOAL REVOKED!',
    mFairPlayRevokedBody: (kp) => `Clan Tribunal applied: -${kp} KP clawed back from player!`,
    mHonorLabel: (pct) => `🛡 HONOR ${pct}%`,
    mGrabBtn: '🤼 THROW',
    mBreakerBtn: '💥 BREAK',
  },
};

const EN_ARCHETYPES = {
  scorch_wraith: {
    title: 'Hellfire Ninja',
    clan: 'Shirai Neon Clan',
    inspiredBy: 'Scorpion Style (MK)',
    tagline: 'GET OVER HERE! Burn procrastination to ashes.',
    specialDesc: 'Launches a blazing chain spear that deals damage + burn!',
    innateBonus: '+3 ATTACK • Burn Effect',
  },
  zero_frost: {
    title: 'Cryo Shinobi',
    clan: 'Lin Cryo Clan',
    inspiredBy: 'Sub-Zero Style (MK)',
    tagline: 'Ice-cold discipline. Zero distractions.',
    specialDesc: 'Fires an ice orb that freezes your rival solid!',
    innateBonus: '+4 DEFENSE • Enemy Freeze',
  },
  raid_volt: {
    title: 'Thunder Shogun',
    clan: 'Order of Lightning',
    inspiredBy: 'Raiden Style (MK)',
    tagline: 'Strike your goals at lightning speed.',
    specialDesc: 'Calls down a sky lightning bolt directly onto the enemy!',
    innateBonus: '+4 SPIRIT • Long-Range Lightning',
  },
  ryu_dragon: {
    title: 'Dragon Monk',
    clan: 'Shaolin Neon Temple',
    inspiredBy: 'Liu Kang / Ryu Style',
    tagline: 'Daily training. Unstoppable combos.',
    specialDesc: 'Fires a blazing fast dragon wave with high crit chance!',
    innateBonus: '+4 SPEED • High Critical Chance',
  },
  cyber_blade: {
    title: 'Synthetic Assassin',
    clan: 'Neon Syndicate',
    inspiredBy: 'Kitana / Cyrax Style',
    tagline: 'Surgical precision on every milestone.',
    specialDesc: 'Throws devastating multi-hit neon boomerang blades!',
    innateBonus: '+HP & CRIT • Twin Multi-Hit Blades',
  },
};

const EN_CATEGORIES = {
  studio: 'STUDY',
  lavoro: 'WORK',
  fitness: 'FITNESS',
  personale: 'PERSONAL',
  creativita: 'CREATIVITY',
};

const EN_DIFFICULTIES = {
  easy: 'EASY',
  medium: 'MEDIUM',
  hard: 'HARD',
  epic: 'EPIC',
};

const EN_TIMEFRAMES = {
  today: { label: 'TODAY', short: '24H', desc: 'By 23:59 today' },
  tomorrow: { label: 'TOMORROW', short: '48H', desc: 'By 23:59 tomorrow' },
  week: { label: 'THIS WEEK', short: '7 DAYS', desc: 'Weekly goal (+25% KP)' },
  month: { label: 'THIS MONTH', short: '30 DAYS', desc: 'Monthly goal (+50% KP)' },
  custom: { label: 'CUSTOM DATE', short: 'CUSTOM', desc: 'Pick an exact deadline' },
};

const EN_STAT_UPGRADES = {
  vitality: {
    name: 'NEON VITALITY',
    statLabel: 'HP MAX',
    bonusPerLevel: '+24 Max HP',
    desc: 'Increases your fighter’s maximum health in the Arena.',
  },
  strength: {
    name: 'KOMBAT STRENGTH',
    statLabel: 'ATTACK',
    bonusPerLevel: '+3.5 Base Damage',
    desc: 'Punches, kicks, and combos hit much harder.',
  },
  armor: {
    name: 'CYBER ARMOR',
    statLabel: 'DEFENSE',
    bonusPerLevel: '+3% Damage Reduction',
    desc: 'Absorbs incoming hits and strengthens your guard.',
  },
  agility: {
    name: 'ARCADE REFLEXES',
    statLabel: 'SPEED & CRIT',
    bonusPerLevel: '+4% Speed & +3% Crit',
    desc: 'Faster movement and lethal critical strikes.',
  },
  spirit: {
    name: 'SPECIAL SPIRIT',
    statLabel: 'SPECIAL POWER',
    bonusPerLevel: '+10% Special & Charge',
    desc: 'Fills your Super bar faster and powers up your clan special.',
  },
};

const EN_GEAR_UPGRADES = {
  neon_weapon: {
    name: 'PLASMA WEAPON',
    visualTag: 'Visible Neon Weapon',
    desc: '+6 ATTACK and unlocks a glowing energy weapon on your fighter sprite.',
  },
  kombat_aura: {
    name: 'KOMBAT AURA',
    visualTag: 'Particle Aura',
    desc: '+25 HP, +5 SPIRIT and wraps your fighter in an animated neon aura.',
  },
  overdrive_mk2: {
    name: 'SPECIAL MOVE MK-II',
    visualTag: 'Enhanced Overdrive',
    desc: '+10 SPIRIT, +4 ATTACK and supercharges your special move (double power & FX!).',
  },
  elder_mantle: {
    name: 'ELDER GOD MANTLE',
    visualTag: 'Crown & Mantle',
    desc: '+60 HP, +8 ATTACK, +5 DEFENSE, +5 SPEED + Legendary Crown & Cape!',
  },
};

const EN_STAGE_SUBTITLES = {
  neon_pit: 'Suspended Bridge — Sector 9',
  cyber_dojo: 'Temple of Discipline',
  nether_forge: 'Forge of Goals',
};

const UPGRADE_NAME_IT_TO_EN = {
  'VITALITÀ NEON': 'NEON VITALITY',
  'FORZA KOMBAT': 'KOMBAT STRENGTH',
  'ARMATURA CYBER': 'CYBER ARMOR',
  'RIFLESSI ARCADE': 'ARCADE REFLEXES',
  'SPIRITO SPECIALE': 'SPECIAL SPIRIT',
  'ARMA AL PLASMA': 'PLASMA WEAPON',
  'AURA DI COMBATTIMENTO': 'KOMBAT AURA',
  'MOSSA SPECIALE MK-II': 'SPECIAL MOVE MK-II',
  'MANTELLO ELDER GOD': 'ELDER GOD MANTLE',
};

function translateUpgradeNamesInText(text) {
  let out = String(text || '');
  for (const [itName, enName] of Object.entries(UPGRADE_NAME_IT_TO_EN)) {
    out = out.replaceAll(itName, enName);
  }
  return out;
}

export function translateServerError(message, lang) {
  if (lang !== 'en' || !message) return message;
  const msg = String(message);

  const exactMap = {
    'Sessione non valida. Effettua il login.': 'Invalid session. Please log in again.',
    'Account non trovato.': 'Account not found.',
    'Errore autenticazione.': 'Authentication error.',
    'Username deve avere tra 3 e 20 caratteri (lettere, numeri, _ o -).':
      'Username must be 3 to 20 characters (letters, numbers, _ or -).',
    'Password deve avere almeno 4 caratteri.': 'Password must be at least 4 characters.',
    'Scegli un filone di personaggio valido.': 'Please choose a valid fighter archetype.',
    "Questo username è già occupato nell'Arena!": 'This username is already taken in the Arena!',
    'Errore durante la registrazione.': 'Error during registration.',
    'Credenziali errate! Controlla username e password.': 'Wrong credentials! Check your username and password.',
    'Errore durante il login.': 'Error during login.',
    "Inserisci un titolo valido per l'obiettivo (almeno 2 caratteri).":
      'Enter a valid goal title (at least 2 characters).',
    'Obiettivo non trovato.': 'Goal not found.',
    'Questo obiettivo è già stato chiuso.': 'This goal is already closed.',
    'Utente non trovato.': 'User not found.',
    'Combattente non trovato.': 'Fighter not found.',
    'Upgrade non riconosciuto.': 'Unknown upgrade.',
    'Token PvP non valido.': 'Invalid PvP token.',
    'Autenticazione richiesta prima di entrare in Arena.': 'Authentication required before entering the Arena.',
    'Errore server PvP.': 'PvP server error.',
    'Sfida già accettata o scaduta!': 'Challenge already accepted or expired!',
    'Non puoi accettare la tua stessa sfida!': 'You cannot accept your own challenge!',
    'Lock Anti-Fuga attivo: non puoi cancellare un obiettivo dopo 15 minuti dalla creazione! Completalo o dichiara il fallimento.':
      'Anti-Escape Lock active: you cannot delete an active goal after 15 minutes! Complete it or mark it failed.',
    'Patto non trovato! Controlla il codice (es. PT-4821).': 'Pact not found! Check the code (e.g. PT-4821).',
    'Questo patto è già stato accettato o concluso.': 'This pact has already been accepted or settled.',
    'Non puoi accettare il tuo stesso patto! Condividi il link con un amico.':
      'You cannot accept your own pact! Share the link with a friend.',
    'Inserisci un titolo per il patto (almeno 3 caratteri).': 'Enter a pact title (at least 3 characters).',
  };

  if (exactMap[msg]) return exactMap[msg];

  let m = msg.match(/^Stanza "(.+)" non trovata!$/);
  if (m) return `Room "${m[1]}" not found!`;

  m = msg.match(/^La stanza "(.+)" è già piena!$/);
  if (m) return `Room "${m[1]}" is already full!`;

  m = msg.match(/^(.+) è già al livello massimo \(LV\.(\d+)\)!$/);
  if (m) return `${translateUpgradeNamesInText(m[1])} is already at max level (LV.${m[2]})!`;

  m = msg.match(/^Servono (\d+) KP \(hai solo (\d+) KP\)\. Completa altri obiettivi!$/);
  if (m) return `You need ${m[1]} KP (you only have ${m[2]} KP). Complete more goals!`;

  m = msg.match(/^Servono (\d+) KP \(hai solo (\d+) KP\)\.$/);
  if (m) return `You need ${m[1]} KP (you only have ${m[2]} KP).`;

  m = msg.match(/^Hai già sbloccato (.+)!$/);
  if (m) return `You already unlocked ${translateUpgradeNamesInText(m[1])}!`;

  m = msg.match(/^Errore server \((\d+)\)$/);
  if (m) return `Server error (${m[1]})`;

  return msg;
}

export function formatDowngradeLabel(downgrade, lang) {
  if (!downgrade) return '';
  if (lang !== 'en') return downgrade.label;
  const name =
    EN_STAT_UPGRADES[downgrade.upgradeId]?.name ||
    EN_GEAR_UPGRADES[downgrade.upgradeId]?.name ||
    translateUpgradeNamesInText(downgrade.name || downgrade.label);
  if (downgrade.oldLevel > 1 || EN_STAT_UPGRADES[downgrade.upgradeId]) {
    return `${name} (LV.${downgrade.oldLevel} → LV.${downgrade.newLevel})`;
  }
  return `${name} (LOST!)`;
}

export function localizeEventItem(ev, lang) {
  if (lang !== 'en' || !ev) return ev;
  let title = String(ev.title || '');
  let details = String(ev.details || '');

  if (title.startsWith('NUOVO GUERRIERO:')) {
    title = title.replace('NUOVO GUERRIERO:', 'NEW FIGHTER:');
  } else if (title.startsWith('OBIETTIVO COMPLETATO:')) {
    title = title.replace('OBIETTIVO COMPLETATO:', 'GOAL COMPLETED:');
  } else if (title.startsWith('OBIETTIVO SCADUTO:')) {
    title = title.replace('OBIETTIVO SCADUTO:', 'GOAL EXPIRED:');
  } else if (title.startsWith('OBIETTIVO FALLITO:')) {
    title = title.replace('OBIETTIVO FALLITO:', 'GOAL FAILED:');
  } else if (title.startsWith('UPGRADE:')) {
    title = translateUpgradeNamesInText(title);
  } else if (title.startsWith('GEAR SBLOCCATO:')) {
    title = translateUpgradeNamesInText(title.replace('GEAR SBLOCCATO:', 'GEAR UNLOCKED:'));
  } else if (title.startsWith('VITTORIA IN ARENA vs')) {
    title = title.replace('VITTORIA IN ARENA vs', 'ARENA VICTORY vs');
  } else if (title.startsWith('SCONFITTA IN ARENA vs')) {
    title = title.replace('SCONFITTA IN ARENA vs', 'ARENA DEFEAT vs');
  }

  if (details === 'Bonus di benvenuto +100 KP per iniziare il tuo addestramento!') {
    details = 'Welcome bonus +100 KP to kick off your training!';
  } else if (details === 'Gloria in Arena (0 KP — i crediti si guadagnano solo dagli obiettivi)') {
    details = 'Arena glory (0 KP — credits are earned strictly from goals)';
  } else if (details === 'Sfida registrata in classifica (0 KP)') {
    details = 'Match recorded on the leaderboard (0 KP)';
  } else {
    details = translateUpgradeNamesInText(details)
      .replace('Streak azzerata', 'Streak reset')
      .replace('(PERSO!)', '(LOST!)')
      .replace(/^Spesi (\d+) KP/, 'Spent $1 KP')
      .replace('Danno Base', 'Base Damage')
      .replace('Riduzione Danno', 'Damage Reduction')
      .replace('Special & Carica', 'Special & Charge')
      .replace('Arma Neon Visibile', 'Visible Neon Weapon')
      .replace('Aura Particellare', 'Particle Aura')
      .replace('Overdrive Potenziato', 'Enhanced Overdrive')
      .replace('Corona & Mantello', 'Crown & Mantle');
  }

  return { ...ev, title, details };
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(detectInitialLang);

  const setLang = useCallback((nextLang) => {
    const normalized = nextLang === 'en' ? 'en' : 'it';
    setLangState(normalized);
    try {
      localStorage.setItem(LANG_KEY, normalized);
    } catch {}
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'it' ? 'en' : 'it');
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo(() => {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.it;

    const localizeArchetype = (arch) => {
      if (!arch || lang !== 'en') return arch;
      const en = EN_ARCHETYPES[arch.id];
      return en ? { ...arch, ...en } : arch;
    };

    const localizeCategory = (cat) => {
      if (!cat || lang !== 'en') return cat;
      return EN_CATEGORIES[cat.id] ? { ...cat, label: EN_CATEGORIES[cat.id] } : cat;
    };

    const localizeDifficulty = (diff) => {
      if (!diff || lang !== 'en') return diff;
      return EN_DIFFICULTIES[diff.id] ? { ...diff, label: EN_DIFFICULTIES[diff.id] } : diff;
    };

    const localizeTimeframe = (tf) => {
      if (!tf || lang !== 'en') return tf;
      const en = EN_TIMEFRAMES[tf.id];
      return en ? { ...tf, ...en } : tf;
    };

    const localizeStatUpgrade = (u) => {
      if (!u || lang !== 'en') return u;
      const en = EN_STAT_UPGRADES[u.id];
      return en ? { ...u, ...en } : u;
    };

    const localizeGearUpgrade = (g) => {
      if (!g || lang !== 'en') return g;
      const en = EN_GEAR_UPGRADES[g.id];
      return en ? { ...g, ...en } : g;
    };

    const localizeStage = (s) => {
      if (!s || lang !== 'en') return s;
      return EN_STAGE_SUBTITLES[s.id] ? { ...s, subtitle: EN_STAGE_SUBTITLES[s.id] } : s;
    };

    const localizeUpgradeName = (upgradeId, fallbackName) => {
      if (lang !== 'en') return fallbackName;
      return (
        EN_STAT_UPGRADES[upgradeId]?.name ||
        EN_GEAR_UPGRADES[upgradeId]?.name ||
        translateUpgradeNamesInText(fallbackName)
      );
    };

    return {
      lang,
      setLang,
      toggleLang,
      t: dict,
      translateError: (msg) => translateServerError(msg, lang),
      formatDowngrade: (d) => formatDowngradeLabel(d, lang),
      localizeArchetype,
      localizeCategory,
      localizeDifficulty,
      localizeTimeframe,
      localizeStatUpgrade,
      localizeGearUpgrade,
      localizeStage,
      localizeUpgradeName,
      localizeEvent: (ev) => localizeEventItem(ev, lang),
    };
  }, [lang, setLang, toggleLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}

export function LangToggleButton({ onSwitch }) {
  const { lang, toggleLang, t } = useI18n();
  return (
    <button
      type="button"
      className="btn-arcade btn-sm"
      onClick={() => {
        if (onSwitch) onSwitch();
        toggleLang();
      }}
      title={t.langToggleTitle}
      aria-label={t.langToggleTitle}
      style={{ gap: 5 }}
    >
      <span>🌐</span>
      <span style={{ color: lang === 'it' ? '#ffd000' : '#64748b' }}>IT</span>
      <span style={{ color: '#4c357d' }}>/</span>
      <span style={{ color: lang === 'en' ? '#ffd000' : '#64748b' }}>EN</span>
    </button>
  );
}
