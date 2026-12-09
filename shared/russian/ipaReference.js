// Guida interattiva ai simboli IPA usati nel corso di russo (pronuncia standard di Mosca)
// Ogni simbolo ha una spiegazione articolatoria chiara in italiano e una parola esempio con audio pre-generato.

export const IPA_SYMBOLS = [
  // Segni prosodici e modificatori
  {
    symbol: "ˈ",
    name: "Accento tonico",
    category: "prosodia",
    shortIt: "La sillaba che segue è forte e lunga",
    tip: "In russo l'accento è fondamentale: la sillaba dopo ˈ va pronunciata più forte e più lunga, mentre le vocali non accentate si indeboliscono.",
    exampleRu: "хорошо",
    exampleIpa: "[xərɐˈʂo]",
    exampleIt: "bene (accento sull'ultima sillaba)",
    audioId: "ipa_stress"
  },
  {
    symbol: "ʲ",
    name: "Palatalizzazione (consonante molle)",
    category: "prosodia",
    shortIt: "Consonante 'dolce', lingua alta verso il palato",
    tip: "Mentre pronunci la consonante, solleva la parte centrale della lingua verso il palato duro come se stessi per dire una 'i' brevissima contemporaneamente.",
    exampleRu: "мать",
    exampleIpa: "[matʲ]",
    exampleIt: "madre (t dolce finale)",
    audioId: "ipa_palatal"
  },
  {
    symbol: "ː",
    name: "Suono lungo",
    category: "prosodia",
    shortIt: "Tieni il suono leggermente più a lungo",
    tip: "Indica che la consonante o vocale va prolungata (simile a una doppia italiana).",
    exampleRu: "ещё",
    exampleIpa: "[jɪˈɕːo]",
    exampleIt: "ancora ('sh' morbida e lunga)",
    audioId: "ipa_long"
  },

  // Vocali toniche
  {
    symbol: "a",
    name: "A aperta tonica",
    category: "vocale_tonica",
    shortIt: "Come 'a' italiana in 'casa'",
    tip: "Bocca ben aperta, suono limpido e pieno quando è sotto accento.",
    exampleRu: "да",
    exampleIpa: "[da]",
    exampleIt: "sì",
    audioId: "ipa_a"
  },
  {
    symbol: "o",
    name: "O tonica arrotondata",
    category: "vocale_tonica",
    shortIt: "Come 'o' chiusa italiana (solo se accentata!)",
    tip: "Labbra ben arrotondate. In russo si sente una vera 'o' SOLO sotto accento; fuori accento diventa [ɐ] o [ə].",
    exampleRu: "дом",
    exampleIpa: "[dom]",
    exampleIt: "casa",
    audioId: "ipa_o"
  },
  {
    symbol: "u",
    name: "U tonica",
    category: "vocale_tonica",
    shortIt: "Come 'u' italiana in 'luna'",
    tip: "Labbra sporgenti e arrotondate.",
    exampleRu: "тут",
    exampleIpa: "[tut]",
    exampleIt: "qui",
    audioId: "ipa_u"
  },
  {
    symbol: "e",
    name: "E aperta/media tonica",
    category: "vocale_tonica",
    shortIt: "Come 'e' italiana in 'bene'",
    tip: "Chiara sotto accento; dopo una consonante molle ha una transizione dolce.",
    exampleRu: "нет",
    exampleIpa: "[nʲet]",
    exampleIt: "no",
    audioId: "ipa_e"
  },
  {
    symbol: "ɛ",
    name: "E aperta dura",
    category: "vocale_tonica",
    shortIt: "Come 'è' aperta italiana in 'caffè'",
    tip: "Usata soprattutto a inizio parola o dopo consonanti sempre dure (ж, ш, ц).",
    exampleRu: "это",
    exampleIpa: "[ˈɛtə]",
    exampleIt: "questo",
    audioId: "ipa_eh"
  },
  {
    symbol: "i",
    name: "I tonica",
    category: "vocale_tonica",
    shortIt: "Come 'i' italiana in 'vini'",
    tip: "Lingua in avanti e in alto, labbra distese come in un sorriso.",
    exampleRu: "три",
    exampleIpa: "[trʲi]",
    exampleIt: "tre",
    audioId: "ipa_i"
  },
  {
    symbol: "ɨ",
    name: "I arretrata (ы)",
    category: "vocale_tonica",
    shortIt: "Suono chiave del russo! 'i' pronunciata in fondo alla bocca",
    tip: "Tieni le labbra rilassate/distese come per 'i', ma ritira la lingua indietro come se dicessi 'u'. Non arrotondare le labbra!",
    exampleRu: "ты",
    exampleIpa: "[tɨ]",
    exampleIt: "tu",
    audioId: "ipa_yery"
  },

  // Vocali ridotte (atone)
  {
    symbol: "ɐ",
    name: "A breve ridotta (akan'e)",
    category: "vocale_ridotta",
    shortIt: "Una 'a' corta e rilassata (spesso scritta 'о')",
    tip: "Compare nella sillaba subito prima dell'accento: in russo 'о' e 'а' prima dell'accento suonano entrambe come una breve 'a'.",
    exampleRu: "вода",
    exampleIpa: "[vɐˈda]",
    exampleIt: "acqua (si dice 'va-dà')",
    audioId: "ipa_turned_a"
  },
  {
    symbol: "ə",
    name: "Schwa (vocale neutra)",
    category: "vocale_ridotta",
    shortIt: "Suono brevissimo e rilassato, tra 'a' ed 'e' muta",
    tip: "Compare lontano dall'accento o a fine parola. Bocca completamente rilassata, pochissimo sforzo.",
    exampleRu: "это",
    exampleIpa: "[ˈɛtə]",
    exampleIt: "questo ('è-ta' molto leggero)",
    audioId: "ipa_schwa"
  },
  {
    symbol: "ɪ",
    name: "I breve ridotta (ikan'e)",
    category: "vocale_ridotta",
    shortIt: "Una 'i' rapida e rilassata (spesso scritta 'е' o 'я')",
    tip: "Quando 'е' o 'я' non sono accentate dopo consonante molle, si riducono a una 'i' molto breve.",
    exampleRu: "привет",
    exampleIpa: "[prʲɪˈvʲet]",
    exampleIt: "ciao ('pri-vyèt')",
    audioId: "ipa_small_i"
  },
  {
    symbol: "ʊ",
    name: "U breve ridotta",
    category: "vocale_ridotta",
    shortIt: "Una 'u' breve e meno tesa",
    tip: "Versione rilassata della 'u' fuori accento.",
    exampleRu: "потому",
    exampleIpa: "[pətɐˈmu]",
    exampleIt: "perché",
    audioId: "ipa_small_u"
  },

  // Consonanti caratteristiche del russo
  {
    symbol: "x",
    name: "Fricativa velare (х)",
    category: "consonante_speciale",
    shortIt: "Come la 'j' spagnola o la 'h' forte tedesca in 'Bach'",
    tip: "Avvicina il dorso della lingua al palato molle e fai passare aria con un leggero fruscio di gola. Non è una 'k'!",
    exampleRu: "хорошо",
    exampleIpa: "[xərɐˈʂo]",
    exampleIt: "bene",
    audioId: "ipa_x"
  },
  {
    symbol: "ʂ",
    name: "SH dura retroflessa (ш)",
    category: "consonante_speciale",
    shortIt: "'sc' di 'scena', ma più scura e pesante",
    tip: "Piega leggermente la punta della lingua all'indietro verso il palato (suono cupo, 'duro').",
    exampleRu: "что",
    exampleIpa: "[ʂto]",
    exampleIt: "che cosa",
    audioId: "ipa_sh_hard"
  },
  {
    symbol: "ʐ",
    name: "ZH dura sonora (ж)",
    category: "consonante_speciale",
    shortIt: "Come la 'j' francese in 'jour', ma più scura",
    tip: "Stessa posizione della 'ш' [ʂ], ma facendo vibrare le corde vocali.",
    exampleRu: "можно",
    exampleIpa: "[ˈmoʐnə]",
    exampleIt: "si può / è permesso",
    audioId: "ipa_zh_hard"
  },
  {
    symbol: "ɕ",
    name: "SH molle palatale (щ)",
    category: "consonante_speciale",
    shortIt: "'sc' molto dolce, acuta e sibilante (di solito lunga ɕː)",
    tip: "Spingi la lingua avanti e in alto verso il palato duro come per dire 'sci', con suono chiaro e prolungato.",
    exampleRu: "ещё",
    exampleIpa: "[jɪˈɕːo]",
    exampleIt: "ancora",
    audioId: "ipa_sh_soft"
  },
  {
    symbol: "tɕ",
    name: "C dolce (ч)",
    category: "consonante_speciale",
    shortIt: "Come 'c' italiana in 'ciao', sempre molto morbida",
    tip: "In russo 'ч' è SEMPRE molle, anche davanti ad 'a', 'o', 'u'.",
    exampleRu: "чай",
    exampleIpa: "[tɕaj]",
    exampleIt: "tè",
    audioId: "ipa_ch"
  },
  {
    symbol: "ts",
    name: "Z sorda (ц)",
    category: "consonante_speciale",
    shortIt: "Come 'z' italiana in 'pizza', sempre dura",
    tip: "Suono netto e duro, mai morbido.",
    exampleRu: "улица",
    exampleIpa: "[ˈulʲɪtsə]",
    exampleIt: "strada",
    audioId: "ipa_ts"
  },
  {
    symbol: "ɫ",
    name: "L dura velarizzata (л)",
    category: "consonante_speciale",
    shortIt: "Una 'L' scura (come in inglese 'ball')",
    tip: "Punta della lingua contro i denti superiori, ma parte posteriore della lingua sollevata verso la gola.",
    exampleRu: "ладно",
    exampleIpa: "[ˈɫadnə]",
    exampleIt: "va bene / d'accordo",
    audioId: "ipa_dark_l"
  },
  {
    symbol: "lʲ",
    name: "L molle (ль)",
    category: "consonante_speciale",
    shortIt: "Simile alla 'L' italiana chiara, ancora più morbida",
    tip: "Appoggia bene la parte anteriore della lingua al palato, come in 'famiglia' ma più leggera.",
    exampleRu: "люблю",
    exampleIpa: "[lʲʊˈblʲu]",
    exampleIt: "amo / mi piace molto",
    audioId: "ipa_soft_l"
  },
  {
    symbol: "r",
    name: "R vibrante (р)",
    category: "consonante_speciale",
    shortIt: "Come la 'r' italiana!",
    tip: "Un grande vantaggio per noi italiani: la 'r' russa vibra con la punta della lingua proprio come in italiano.",
    exampleRu: "работа",
    exampleIpa: "[rɐˈbotə]",
    exampleIt: "lavoro",
    audioId: "ipa_r"
  },
  {
    symbol: "j",
    name: "Y semivocalica (й / я / е / ё / ю)",
    category: "consonante_speciale",
    shortIt: "Come la 'i' in 'ieri' o 'mai'",
    tip: "Scivola rapidamente verso la vocale successiva o chiude un dittongo.",
    exampleRu: "я",
    exampleIpa: "[ja]",
    exampleIt: "io",
    audioId: "ipa_j"
  },

  // Consonanti comuni (identiche o quasi all'italiano)
  { symbol: "p", name: "P", category: "consonante_base", shortIt: "Come 'p' italiana", tip: "Senza aspirazione, identica all'italiano.", exampleRu: "папа", exampleIpa: "[ˈpapə]", exampleIt: "papà", audioId: "ipa_p" },
  { symbol: "b", name: "B", category: "consonante_base", shortIt: "Come 'b' italiana", tip: "Identica all'italiano; a fine parola diventa [p].", exampleRu: "быть", exampleIpa: "[bɨtʲ]", exampleIt: "essere", audioId: "ipa_b" },
  { symbol: "t", name: "T dentale", category: "consonante_base", shortIt: "Come 't' italiana", tip: "Punta della lingua sui denti superiori.", exampleRu: "там", exampleIpa: "[tam]", exampleIt: "là", audioId: "ipa_t" },
  { symbol: "d", name: "D dentale", category: "consonante_base", shortIt: "Come 'd' italiana", tip: "Identica all'italiano; a fine parola diventa [t].", exampleRu: "да", exampleIpa: "[da]", exampleIt: "sì", audioId: "ipa_d" },
  { symbol: "k", name: "K", category: "consonante_base", shortIt: "Come 'c' di 'casa'", tip: "Identica all'italiano.", exampleRu: "как", exampleIpa: "[kak]", exampleIt: "come", audioId: "ipa_k" },
  { symbol: "ɡ", name: "G dura", category: "consonante_base", shortIt: "Come 'g' di 'gatto'", tip: "Sempre dura; a fine parola diventa [k].", exampleRu: "где", exampleIpa: "[ɡdʲe]", exampleIt: "dove", audioId: "ipa_g" },
  { symbol: "f", name: "F", category: "consonante_base", shortIt: "Come 'f' italiana", tip: "Identica all'italiano.", exampleRu: "кофе", exampleIpa: "[ˈkofʲɪ]", exampleIt: "caffè", audioId: "ipa_f" },
  { symbol: "v", name: "V", category: "consonante_base", shortIt: "Come 'v' italiana", tip: "Identica all'italiano; a fine parola o davanti a sorda diventa [f].", exampleRu: "вот", exampleIpa: "[vot]", exampleIt: "ecco", audioId: "ipa_v" },
  { symbol: "s", name: "S sorda", category: "consonante_base", shortIt: "Come 's' di 'sole'", tip: "Sempre sibilante sorda.", exampleRu: "спасибо", exampleIpa: "[spɐˈsʲibə]", exampleIt: "grazie", audioId: "ipa_s" },
  { symbol: "z", name: "S sonora", category: "consonante_base", shortIt: "Come 's' di 'rosa'", tip: "Corde vocali vibranti; a fine parola diventa [s].", exampleRu: "здесь", exampleIpa: "[zdʲesʲ]", exampleIt: "qui", audioId: "ipa_z" },
  { symbol: "m", name: "M", category: "consonante_base", shortIt: "Come 'm' italiana", tip: "Identica all'italiano.", exampleRu: "мама", exampleIpa: "[ˈmamə]", exampleIt: "mamma", audioId: "ipa_m" },
  { symbol: "n", name: "N", category: "consonante_base", shortIt: "Come 'n' italiana", tip: "Identica all'italiano.", exampleRu: "надо", exampleIpa: "[ˈnadə]", exampleIt: "bisogna", audioId: "ipa_n" }
];

// Mappa rapida simbolo -> oggetto (ordinata per lunghezza decrescente per il parser IPA)
export const IPA_LOOKUP = Object.fromEntries(IPA_SYMBOLS.map(s => [s.symbol, s]));

// Tokenizza una stringa IPA in segmenti cliccabili (gestendo digrammi come tɕ, ts, lʲ, ɕː, e consonante+ʲ)
export function tokenizeIpa(ipaStr) {
  const multiTokens = ["ɕː", "tɕ", "ts", "lʲ", "tʲ", "dʲ", "nʲ", "rʲ", "sʲ", "zʲ", "pʲ", "bʲ", "mʲ", "fʲ", "vʲ", "kʲ", "ɡʲ", "xʲ"];
  const tokens = [];
  let i = 0;
  while (i < ipaStr.length) {
    let matched = null;
    for (const mt of multiTokens) {
      if (ipaStr.startsWith(mt, i)) {
        matched = mt;
        break;
      }
    }
    if (matched) {
      if (IPA_LOOKUP[matched]) {
        tokens.push({ text: matched, info: IPA_LOOKUP[matched] });
      } else if (matched.endsWith("ʲ")) {
        const base = matched[0];
        const baseInfo = IPA_LOOKUP[base];
        tokens.push({
          text: matched,
          info: {
            symbol: matched,
            name: `${baseInfo ? baseInfo.name : base} molle (palatalizzata)`,
            category: "prosodia",
            shortIt: `Come '${base}', ma con la lingua sollevata verso il palato (suono dolce)`,
            tip: `Pronuncia '${base}' alzando contemporaneamente il dorso della lingua verso il palato, come per una 'i' nascosta dentro la consonante.`,
            exampleRu: IPA_LOOKUP["ʲ"].exampleRu,
            exampleIpa: IPA_LOOKUP["ʲ"].exampleIpa,
            exampleIt: IPA_LOOKUP["ʲ"].exampleIt,
            audioId: "ipa_palatal"
          }
        });
      } else if (matched === "ɕː") {
        tokens.push({
          text: matched,
          info: {
            ...IPA_LOOKUP["ɕ"],
            symbol: "ɕː",
            name: "SH molle lunga (щ)"
          }
        });
      }
      i += matched.length;
    } else {
      const ch = ipaStr[i];
      tokens.push({ text: ch, info: IPA_LOOKUP[ch] || null });
      i += 1;
    }
  }
  return tokens;
}
