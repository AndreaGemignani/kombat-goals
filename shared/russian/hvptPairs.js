// HVPT (High Variability Phonetic Training) — Coppie minime del russo
// Ogni coppia viene pre-generata con DUE voci diverse (Svetlana e Dmitry) per allenare l'orecchio alla variabilità reale.

export const HVPT_GROUPS = [
  {
    id: "yery_vs_i",
    title: "Vocale ы [ɨ] vs и [i]",
    days: [1, 8],
    goal: "Distinguere la 'i' arretrata russa [ɨ] dalla 'i' normale [i] (il contrasto più ostico per gli italiani).",
    pairs: [
      {
        id: "hvpt_01",
        a: { ru: "ты", ipa: "[tɨ]", itPhon: "ty (lingua indietro)", meaning: "tu" },
        b: { ru: "тихо", ipa: "[ˈtʲixə]", itPhon: "TÌ-kha", meaning: "piano / silenzio" },
        note: "In 'ты' la lingua va indietro e la 't' resta dura; in 'тихо' la 't' è dolce e la 'i' è nitida."
      },
      {
        id: "hvpt_02",
        a: { ru: "был", ipa: "[bɨɫ]", itPhon: "byl", meaning: "ero / era (m.)" },
        b: { ru: "бил", ipa: "[bʲiɫ]", itPhon: "byil", meaning: "colpiva" },
        note: "Ascolta la differenza tra [bɨɫ] cupo/arretrato e [bʲiɫ] chiaro/morbido."
      },
      {
        id: "hvpt_03",
        a: { ru: "мы", ipa: "[mɨ]", itPhon: "my", meaning: "noi" },
        b: { ru: "мир", ipa: "[mʲir]", itPhon: "myir", meaning: "mondo / pace" },
        note: "'мы' (noi) è una delle parole più usate in russo: mai pronunciarla come 'mi'!"
      },
      {
        id: "hvpt_04",
        a: { ru: "сыр", ipa: "[sɨr]", itPhon: "syr", meaning: "formaggio" },
        b: { ru: "сир", ipa: "[sʲir]", itPhon: "syir", meaning: "sire" },
        note: "Confronto puro [sɨr] vs [sʲir]."
      }
    ]
  },
  {
    id: "akanye",
    title: "Riduzione vocalica (Akan'e: o → a)",
    days: [2, 9],
    goal: "Allenare l'orecchio a sentire come la 'o' diventa [ɐ]/[ə] quando non ha l'accento.",
    pairs: [
      {
        id: "hvpt_05",
        a: { ru: "дом", ipa: "[dom]", itPhon: "dom", meaning: "casa" },
        b: { ru: "дома", ipa: "[dɐˈma]", itPhon: "da-MÀ", meaning: "case (plurale)" },
        note: "Quando l'accento si sposta alla fine, la prima 'o' diventa una breve 'a'."
      },
      {
        id: "hvpt_06",
        a: { ru: "он", ipa: "[on]", itPhon: "on", meaning: "lui" },
        b: { ru: "она", ipa: "[ɐˈna]", itPhon: "a-NÀ", meaning: "lei" },
        note: "'он' ha una vera [o]; 'она' si pronuncia 'a-nà'!"
      },
      {
        id: "hvpt_07",
        a: { ru: "хорошо", ipa: "[xərɐˈʂo]", itPhon: "kha-ra-SHÒ", meaning: "bene / ok" },
        b: { ru: "плохо", ipa: "[ˈpɫoxə]", itPhon: "PLÒ-kha", meaning: "male" },
        note: "In 'хорошо' solo l'ultima è 'o'; in 'плохо' solo la prima è 'o'!"
      },
      {
        id: "hvpt_08",
        a: { ru: "молоко", ipa: "[məɫɐˈko]", itPhon: "ma-la-KÒ", meaning: "latte" },
        b: { ru: "окно", ipa: "[ɐkˈno]", itPhon: "ak-NÒ", meaning: "finestra" },
        note: "Senti come le sillabe non accentate scivolano velocissime verso l'accento finale."
      }
    ]
  },
  {
    id: "hard_vs_soft",
    title: "Consonanti dure vs molli (palatalizzate ʲ)",
    days: [3, 10],
    goal: "Riconoscere la palatalizzazione finale e interna che cambia il significato delle parole.",
    pairs: [
      {
        id: "hvpt_09",
        a: { ru: "брат", ipa: "[brat]", itPhon: "brat (t secca)", meaning: "fratello" },
        b: { ru: "брать", ipa: "[bratʲ]", itPhon: "brat' (t dolce)", meaning: "prendere" },
        note: "La 't' finale di 'брать' ha la lingua alta sul palato, quasi un piccolo sibilo dolce."
      },
      {
        id: "hvpt_10",
        a: { ru: "мат", ipa: "[mat]", itPhon: "mat", meaning: "scacco matto" },
        b: { ru: "мать", ipa: "[matʲ]", itPhon: "mat'", meaning: "madre" },
        note: "Stesso contrasto [t] vs [tʲ] a fine parola."
      },
      {
        id: "hvpt_11",
        a: { ru: "дал", ipa: "[daɫ]", itPhon: "dal (L scura)", meaning: "ha dato" },
        b: { ru: "даль", ipa: "[dalʲ]", itPhon: "dal' (L dolce)", meaning: "lontananza" },
        note: "Ascolta la L scura [ɫ] contro la L morbida [lʲ]."
      },
      {
        id: "hvpt_12",
        a: { ru: "нет", ipa: "[nʲet]", itPhon: "nyet", meaning: "no / non c'è" },
        b: { ru: "нос", ipa: "[nos]", itPhon: "nos", meaning: "naso" },
        note: "'n' molle [nʲ] in 'нет' contro 'n' dura [n] in 'нос'."
      }
    ]
  },
  {
    id: "sibilants",
    title: "Sibilanti ш [ʂ] vs щ [ɕː] e ж [ʐ] vs з [z]",
    days: [4, 11],
    goal: "Separare i suoni 'sc' duro/scuro [ʂ] da quello morbido/lungo [ɕː], e 'zh' [ʐ] da 'z' [z].",
    pairs: [
      {
        id: "hvpt_13",
        a: { ru: "шар", ipa: "[ʂar]", itPhon: "shar (scuro)", meaning: "sfera / palloncino" },
        b: { ru: "щи", ipa: "[ɕːi]", itPhon: "shci (acuto/lungo)", meaning: "zuppa di cavolo" },
        note: "[ʂ] suona più basso/scuro; [ɕː] suona acuto, dolce e prolungato."
      },
      {
        id: "hvpt_14",
        a: { ru: "ещё", ipa: "[jɪˈɕːo]", itPhon: "ye-SHCIÒ", meaning: "ancora" },
        b: { ru: "хорошо", ipa: "[xərɐˈʂo]", itPhon: "kha-ra-SHÒ", meaning: "bene" },
        note: "Due parole che userai ogni minuto: nota la differenza tra [ɕːo] e [ʂo]!"
      },
      {
        id: "hvpt_15",
        a: { ru: "жить", ipa: "[ʐɨtʲ]", itPhon: "zhyt'", meaning: "vivere" },
        b: { ru: "здесь", ipa: "[zdʲesʲ]", itPhon: "zdyes'", meaning: "qui" },
        note: "[ʐ] è cupa e vibrante ('jour' francese), [z] è una 's' sonora come in 'rosa'."
      },
      {
        id: "hvpt_16",
        a: { ru: "можно", ipa: "[ˈmoʐnə]", itPhon: "MÒZH-na", meaning: "si può" },
        b: { ru: "поздно", ipa: "[ˈpoznə]", itPhon: "PÒZ-na", meaning: "tardi" },
        note: "Due parole utilissime nella vita quotidiana: [ʐn] contro [zn]."
      }
    ]
  },
  {
    id: "velar_and_affricates",
    title: "х [x] vs к [k] e ч [tɕ] vs ц [ts]",
    days: [5, 12],
    goal: "Non confondere la 'h' aspirata di gola [x] con la 'k', né 'ci' [tɕ] con 'tz' [ts].",
    pairs: [
      {
        id: "hvpt_17",
        a: { ru: "хочу", ipa: "[xɐˈtɕu]", itPhon: "kha-CIÙ", meaning: "voglio" },
        b: { ru: "кафе", ipa: "[kɐˈfɛ]", itPhon: "ka-FÈ", meaning: "caffè / bar" },
        note: "In 'хочу' fai passare aria nella gola [x], non chiudere come in [k]."
      },
      {
        id: "hvpt_18",
        a: { ru: "хлеб", ipa: "[xlʲep]", itPhon: "khlyep", meaning: "pane" },
        b: { ru: "клуб", ipa: "[kɫup]", itPhon: "klup", meaning: "club" },
        note: "Ascolta [x] frusciato vs [k] secco."
      },
      {
        id: "hvpt_19",
        a: { ru: "чай", ipa: "[tɕaj]", itPhon: "ciai", meaning: "tè" },
        b: { ru: "цена", ipa: "[tsɨˈna]", itPhon: "tze-NÀ", meaning: "prezzo" },
        note: "[tɕ] è sempre morbida ('ciai'), [ts] è sempre dura ('tzena')."
      },
      {
        id: "hvpt_20",
        a: { ru: "сейчас", ipa: "[sʲɪˈtɕas]", itPhon: "syi-CIÀS", meaning: "adesso" },
        b: { ru: "улица", ipa: "[ˈulʲɪtsə]", itPhon: "Ù-li-tza", meaning: "strada" },
        note: "Nota anche come 'сейчас' nel parlato reale si accorcia in [sʲɪˈtɕas]."
      }
    ]
  },
  {
    id: "final_devoicing",
    title: "Desonorizzazione finale (б→p, д→t, г→k, в→f)",
    days: [6, 13],
    goal: "Capire perché in russo le consonanti sonore a fine parola diventano sorde.",
    pairs: [
      {
        id: "hvpt_21",
        a: { ru: "город", ipa: "[ˈɡorət]", itPhon: "GÒ-rat", meaning: "città" },
        b: { ru: "города", ipa: "[ɡərɐˈda]", itPhon: "ga-ra-DÀ", meaning: "città (pl.)" },
        note: "In 'город' la 'д' finale si pronuncia [t]; davanti a vocale torna [d]."
      },
      {
        id: "hvpt_22",
        a: { ru: "друг", ipa: "[druk]", itPhon: "druk", meaning: "amico" },
        b: { ru: "друга", ipa: "[ˈdruɡə]", itPhon: "DRÙ-ga", meaning: "dell'amico" },
        note: "'друг' finisce con [k], non [g]!"
      },
      {
        id: "hvpt_23",
        a: { ru: "готов", ipa: "[ɡɐˈtof]", itPhon: "ga-TÒF", meaning: "pronto (m.)" },
        b: { ru: "готова", ipa: "[ɡɐˈtovə]", itPhon: "ga-TÒ-va", meaning: "pronta (f.)" },
        note: "'в' finale suona [f]; seguito da 'a' torna [v]."
      },
      {
        id: "hvpt_24",
        a: { ru: "хлеб", ipa: "[xlʲep]", itPhon: "khlyep", meaning: "pane" },
        b: { ru: "хлеба", ipa: "[ˈxlʲebə]", itPhon: "KHLYÈ-ba", meaning: "del pane" },
        note: "'б' finale si pronuncia [p]."
      }
    ]
  },
  {
    id: "mobile_stress",
    title: "Accento mobile che cambia significato",
    days: [7, 14],
    goal: "Allenare l'attenzione sull'accento tonico: una sillaba spostata cambia l'intera parola.",
    pairs: [
      {
        id: "hvpt_25",
        a: { ru: "я дома", ipa: "[ja ˈdomə]", itPhon: "ya DÒ-ma", meaning: "sono a casa" },
        b: { ru: "новые дома", ipa: "[ˈnovɨjɪ dɐˈma]", itPhon: "NÒ-vy-ye da-MÀ", meaning: "case nuove" },
        note: "Attenzione: 'DÒ-ma' = a casa; 'da-MÀ' = edifici/case."
      },
      {
        id: "hvpt_26",
        a: { ru: "сколько стоит", ipa: "[ˈskolʲkə ˈstoɪt]", itPhon: "SKÒL'-ka STÒ-it", meaning: "quanto costa" },
        b: { ru: "он стоит здесь", ipa: "[on stɐˈit zdʲesʲ]", itPhon: "on sta-ÌT zdyes'", meaning: "lui sta (in piedi) qui" },
        note: "Fondamentale per chiedere prezzi: 'Сколько сто́ит?' = [ˈskolʲkə ˈstoɪt]!"
      },
      {
        id: "hvpt_27",
        a: { ru: "я плачу от боли", ipa: "[ja ˈpɫatɕʊ ɐt ˈbolʲɪ]", itPhon: "ya PLÀ-ciu at BÒ-li", meaning: "piango dal dolore" },
        b: { ru: "я плачу картой", ipa: "[ja pɫɐˈtɕu ˈkartəj]", itPhon: "ya pla-CIÙ KÀR-tai", meaning: "pago con la carta" },
        note: "Meglio non confondere 'pago' [pɫɐˈtɕu] con 'piango' [ˈpɫatɕʊ] al ristorante!"
      },
      {
        id: "hvpt_28",
        a: { ru: "уже поздно", ipa: "[ʊˈʐɛ ˈpoznə]", itPhon: "u-ZHÈ PÒZ-na", meaning: "è già tardi" },
        b: { ru: "эта улица уже", ipa: "[ˈɛtə ˈulʲɪtsə ˈuʐɨ]", itPhon: "È-ta Ù-li-tza Ù-zhe", meaning: "questa strada è più stretta" },
        note: "'уже́' [ʊˈʐɛ] (già) è una delle 50 parole più frequenti del russo parlato."
      }
    ]
  }
];
