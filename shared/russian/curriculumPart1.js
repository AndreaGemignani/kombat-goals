// Giorni 1–7 del piano intensivo Russo Conversativo (14 giorni, 1h/giorno)
// Basato su: parole ad altissima frequenza (top 800-1000 parlato), chunking, input comprensibile (i+1), shadowing e output guidato.

export const DAYS_PART_1 = [
  {
    day: 1,
    phase: "Fase 1 — Sopravvivenza & Calibrazione",
    title: "Saluti, frasi-ponte e identità base",
    goal: "Saper salutare, presentarti e tenere viva una conversazione usando le frasi di salvataggio.",
    hvptGroupId: "yery_vs_i",
    chunks: [
      {
        id: "d01_c01",
        ru: "Привет! Как дела?",
        ipa: "[prʲɪˈvʲet | kak dʲɪˈɫa]",
        itPhon: "pri-VYÈT! kak dye-LÀ?",
        it: "Ciao! Come va?",
        pattern: "Saluto informale + domanda standard",
        tip: "Usa 'привет' con amici/coetanei; 'дела' si legge 'dye-là' (la 'e' atona si accorcia verso 'i')."
      },
      {
        id: "d01_c02",
        ru: "Здравствуйте!",
        ipa: "[ˈzdrastvʊjtʲɪ]",
        itPhon: "ZDRÀST-vui-tye",
        it: "Salve / Buongiorno (formale)",
        pattern: "Saluto universale di cortesia",
        tip: "La prima 'в' è muta nel parlato naturale! Si dice 'zdràstvuitye'."
      },
      {
        id: "d01_c03",
        ru: "Всё хорошо, спасибо.",
        ipa: "[fsʲo xərɐˈʂo | spɐˈsʲibə]",
        itPhon: "fsyò kha-ra-SHÒ, spa-SÌ-ba",
        it: "Tutto bene, grazie.",
        pattern: "Всё [aggettivo/avverbio] = Tutto è [...]",
        tip: "'всё' inizia con [f] sorda davanti a 'с'; 'хорошо' ha una sola vera 'o' alla fine!"
      },
      {
        id: "d01_c04",
        ru: "Нормально, а у тебя?",
        ipa: "[nɐrˈmalʲnə | a ʊ tʲɪˈbʲa]",
        itPhon: "nar-MÀL'-na, a u tye-BYÀ?",
        it: "Tutto normale / bene, e tu?",
        pattern: "А у тебя? = E da te / e tu?",
        tip: "'Нормально' è la risposta russa più autentica e frequente a 'Как дела?'."
      },
      {
        id: "d01_c05",
        ru: "Меня зовут...",
        ipa: "[mʲɪˈnʲa zɐˈvut]",
        itPhon: "mye-NYÀ za-VÙT...",
        it: "Mi chiamo...",
        pattern: "Меня зовут [Nome]",
        tip: "Letteralmente 'mi chiamano...'. Dopo aggiungi semplicemente il tuo nome."
      },
      {
        id: "d01_c06",
        ru: "Очень приятно!",
        ipa: "[ˈotɕɪnʲ prʲɪˈjatnə]",
        itPhon: "Ò-cin' pri-YÀT-na!",
        it: "Molto piacere!",
        pattern: "Очень [aggettivo] = Molto [...]",
        tip: "'Очень' è una parola jolly che userai ovunque ('molto bene', 'molto interessante')."
      },
      {
        id: "d01_c07",
        ru: "Я из Италии.",
        ipa: "[ja iz ɪˈtalʲɪɪ]",
        itPhon: "ya iz i-TÀ-li-i",
        it: "Vengo dall'Italia / Sono italiano.",
        pattern: "Я из [Paese/Città]",
        tip: "In russo al presente il verbo 'essere' NON si dice: letteralmente 'Io dall'Italia'."
      },
      {
        id: "d01_c08",
        ru: "Я ещё плохо говорю по-русски.",
        ipa: "[ja jɪˈɕːo ˈpɫoxə ɡəvɐˈrʲu pɐˈruskʲɪ]",
        itPhon: "ya ye-SHCIÒ PLÒ-kha ga-va-RYÙ pa-RÙS-ki",
        it: "Parlo ancora poco/male il russo.",
        pattern: "Я говорю по-[lingua]",
        tip: "Frase-scudo essenziale: mette subito l'interlocutore in modalità paziente."
      },
      {
        id: "d01_c09",
        ru: "Я не понимаю.",
        ipa: "[ja nʲɪ pənʲɪˈmajʊ]",
        itPhon: "ya nye pa-ni-MÀ-yu",
        it: "Non capisco.",
        pattern: "Я не [verbo] = Io non [...]",
        tip: "Per negare qualsiasi verbo basta mettere 'не' [nʲɪ] davanti!"
      },
      {
        id: "d01_c10",
        ru: "Повторите, пожалуйста, медленнее.",
        ipa: "[pəftɐˈrʲitʲɪ pɐˈʐaɫəstə ˈmʲedlʲɪnʲɪjɪ]",
        itPhon: "paf-ta-RÌ-tye pa-ZHÀ-la-sta MYÈ-dlye-nye-ye",
        it: "Ripeta per favore, più lentamente.",
        pattern: "[Imperativo], пожалуйста",
        tip: "Frase-ponte n.1 per Gemini Live e per la vita reale."
      },
      {
        id: "d01_c11",
        ru: "Что это значит?",
        ipa: "[ʂto ˈɛtə ˈznatɕɪt]",
        itPhon: "sh-to È-ta ZNÀ-cit?",
        it: "Cosa significa questo?",
        pattern: "Что это [...]? = Che cos'è / cosa [...]?",
        tip: "Ricorda sempre: 'что' si pronuncia [ʂto] ('shto'), MAI 'chto'!"
      },
      {
        id: "d01_c12",
        ru: "Извините, пожалуйста.",
        ipa: "[ɪzvʲɪˈnʲitʲɪ pɐˈʐaɫəstə]",
        itPhon: "iz-vi-NÌ-tye pa-ZHÀ-la-sta",
        it: "Mi scusi, per favore.",
        pattern: "Attirare l'attenzione o scusarsi",
        tip: "Usala per fermare qualcuno, chiedere informazioni o scusarti."
      },
      {
        id: "d01_c13",
        ru: "Да, конечно!",
        ipa: "[da | kɐˈnʲeʂnə]",
        itPhon: "da, ka-NYÈSH-na!",
        it: "Sì, certo / ovviamente!",
        pattern: "Conferma naturale ad alta frequenza",
        tip: "'Конечно' si pronuncia con [ʂn] ('ka-nyèsh-na'), non 'ch-n'!"
      },
      {
        id: "d01_c14",
        ru: "Пока! Увидимся!",
        ipa: "[pɐˈka | ʊˈvʲidʲɪmsʲə]",
        itPhon: "pa-KÀ! u-VÌ-dim-sya!",
        it: "Ciao (a presto)! Ci vediamo!",
        pattern: "Congedo informale",
        tip: "'Пока' si usa solo per salutarsi quando ci si lascia, mai quando ci si incontra."
      }
    ],
    dialogues: [
      {
        id: "d01_dlg1",
        title: "Primo incontro informale",
        context: "Due persone si presentano a una festa.",
        lines: [
          { speaker: "A", ru: "Привет! Меня зовут Дима. А тебя?", ipa: "[prʲɪˈvʲet | mʲɪˈnʲa zɐˈvut ˈdʲimə | a tʲɪˈbʲa]", itPhon: "pri-VYÈT! mye-NYÀ za-VÙT DÌ-ma. a tye-BYÀ?", it: "Ciao! Mi chiamo Dima. E tu?" },
          { speaker: "B", ru: "Привет! Меня зовут Анна. Очень приятно!", ipa: "[prʲɪˈvʲet | mʲɪˈnʲa zɐˈvut ˈanːə | ˈotɕɪnʲ prʲɪˈjatnə]", itPhon: "pri-VYÈT! mye-NYÀ za-VÙT ÀN-na. Ò-cin' pri-YÀT-na!", it: "Ciao! Mi chiamo Anna. Molto piacere!" },
          { speaker: "A", ru: "Очень приятно! Ты из Италии?", ipa: "[ˈotɕɪnʲ prʲɪˈjatnə | tɨ iz ɪˈtalʲɪɪ]", itPhon: "Ò-cin' pri-YÀT-na! ty iz i-TÀ-li-i?", it: "Molto piacere! Vieni dall'Italia?" },
          { speaker: "B", ru: "Да, я из Италии. Я ещё плохо говорю по-русски.", ipa: "[da | ja iz ɪˈtalʲɪɪ | ja jɪˈɕːo ˈpɫoxə ɡəvɐˈrʲu pɐˈruskʲɪ]", itPhon: "da, ya iz i-TÀ-li-i. ya ye-SHCIÒ PLÒ-kha ga-va-RYÙ pa-RÙS-ki.", it: "Sì, sono italiana. Parlo ancora poco il russo." },
          { speaker: "A", ru: "Всё хорошо! Ты говоришь нормально!", ipa: "[fsʲo xərɐˈʂo | tɨ ɡəvɐˈrʲiʂ nɐrˈmalʲnə]", itPhon: "fsyò kha-ra-SHÒ! ty ga-va-RÌSH nar-MÀL'-na!", it: "Va tutto bene! Parli bene!" }
        ]
      },
      {
        id: "d01_dlg2",
        title: "Usare le frasi-ponte quando non capisci",
        context: "Qualcuno parla veloce e tu gestisci la conversazione in russo.",
        lines: [
          { speaker: "B", ru: "Здравствуйте! Как дела?", ipa: "[ˈzdrastvʊjtʲɪ | kak dʲɪˈɫa]", itPhon: "ZDRÀST-vui-tye! kak dye-LÀ?", it: "Salve! Come va?" },
          { speaker: "A", ru: "Здравствуйте! Всё хорошо, спасибо. Извините, я не понимаю.", ipa: "[ˈzdrastvʊjtʲɪ | fsʲo xərɐˈʂo spɐˈsʲibə | ɪzvʲɪˈnʲitʲɪ ja nʲɪ pənʲɪˈmajʊ]", itPhon: "ZDRÀST-vui-tye! fsyò kha-ra-SHÒ spa-SÌ-ba. iz-vi-NÌ-tye, ya nye pa-ni-MÀ-yu.", it: "Salve! Tutto bene, grazie. Mi scusi, non capisco." },
          { speaker: "B", ru: "А, понятно! Повторить медленнее?", ipa: "[a pɐˈnʲatnə | pəftɐˈrʲitʲ ˈmʲedlʲɪnʲɪjɪ]", itPhon: "a, pa-NYÀT-na! paf-ta-RÌT' MYÈ-dlye-nye-ye?", it: "Ah, capito! Ripeto più lentamente?" },
          { speaker: "A", ru: "Да, конечно! Повторите, пожалуйста, медленнее.", ipa: "[da kɐˈnʲeʂnə | pəftɐˈrʲitʲɪ pɐˈʐaɫəstə ˈmʲedlʲɪnʲɪjɪ]", itPhon: "da, ka-NYÈSH-na! paf-ta-RÌ-tye pa-ZHÀ-la-sta MYÈ-dlye-nye-ye.", it: "Sì, certo! Ripeta per favore più lentamente." },
          { speaker: "B", ru: "Хорошо! Пока, увидимся!", ipa: "[xərɐˈʂo | pɐˈka ʊˈvʲidʲɪmsʲə]", itPhon: "kha-ra-SHÒ! pa-KÀ, u-VÌ-dim-sya!", it: "Va bene! Ciao, ci vediamo!" }
        ]
      }
    ],
    fluencyPrompt: "Presentati ad alta voce in russo: saluta, di' come ti chiami, da dove vieni, come stai e spiega che stai imparando il russo.",
    geminiBrief: "Giorno 1 — Scenario: Primo incontro e frasi-ponte. Fai finta di conoscermi ora per la prima volta in un bar. Usa SOLO saluti (привет/здравствуйте), 'как дела', 'меня зовут', 'я из...', 'хорошо/нормально', 'спасибо'. Una volta parla apposta un po' veloce così mi costringi a dire 'Я не понимаю' e 'Повторите, пожалуйста, медленнее'."
  },

  {
    day: 2,
    phase: "Fase 1 — Sopravvivenza & Calibrazione",
    title: "Volere, potere, avere bisogno (I 4 motori del russo)",
    goal: "Esprimere bisogni, desideri e richieste cortesi usando le 4 strutture più potenti del russo parlato.",
    hvptGroupId: "akanye",
    chunks: [
      {
        id: "d02_c01",
        ru: "Я хочу кофе.",
        ipa: "[ja xɐˈtɕu ˈkofʲɪ]",
        itPhon: "ya kha-CIÙ KÒ-fye",
        it: "Voglio un caffè.",
        pattern: "Я хочу [nome / verbo infinito]",
        tip: "'Я хочу' è uno dei chunk più utili: funziona sia con oggetti sia con verbi ('voglio mangiare', 'voglio andare')."
      },
      {
        id: "d02_c02",
        ru: "Я не хочу сейчас.",
        ipa: "[ja nʲɪ xɐˈtɕu sʲɪˈtɕas]",
        itPhon: "ya nye kha-CIÙ syi-CIÀS",
        it: "Non voglio adesso.",
        pattern: "Я не хочу [cosa / quando]",
        tip: "'Сейчас' (adesso) nel parlato suona 'syi-ciàs'."
      },
      {
        id: "d02_c03",
        ru: "Можно воды, пожалуйста?",
        ipa: "[ˈmoʐnə vɐˈdɨ pɐˈʐaɫəstə]",
        itPhon: "MÒZH-na va-DỲ pa-ZHÀ-la-sta?",
        it: "Posso avere dell'acqua, per favore?",
        pattern: "Можно [cosa / verbo], пожалуйста?",
        tip: "'Можно' è magico: sostituisce 'posso avere...?' e 'si può...?' in bar, negozi e ovunque!"
      },
      {
        id: "d02_c04",
        ru: "Можно спросить?",
        ipa: "[ˈmoʐnə sprɐˈsʲitʲ]",
        itPhon: "MÒZH-na spra-SÌT'?",
        it: "Posso fare una domanda?",
        pattern: "Можно [verbo infinito]?",
        tip: "Cortesissimo per iniziare qualsiasi domanda a uno sconosciuto."
      },
      {
        id: "d02_c05",
        ru: "Мне нужно подумать.",
        ipa: "[mnʲe ˈnuʐnə pɐˈdumətʲ]",
        itPhon: "mnye NÙZH-na pa-DÙ-mat'",
        it: "Devo pensarci.",
        pattern: "Мне нужно [verbo] = Devo / ho bisogno di [...]",
        tip: "Perfetta per prendere tempo! Con un verbo infinito usa sempre 'Мне нужно + verbo'."
      },
      {
        id: "d02_c06",
        ru: "Мне нужна помощь.",
        ipa: "[mnʲe nʊʐˈna ˈpoməɕː]",
        itPhon: "mnye nuzh-NÀ PÒ-mashc'",
        it: "Ho bisogno di aiuto.",
        pattern: "Мне нужна [cosa femm.] / Мне нужен [cosa masch.]",
        tip: "Frase salvavita immediata. Senti bene [ɕː] alla fine di 'помощь'."
      },
      {
        id: "d02_c07",
        ru: "Ты можешь мне помочь?",
        ipa: "[tɨ ˈmoʐɨʂ mnʲe pɐˈmotɕ]",
        itPhon: "ty MÒ-zhesh mnye pa-MÒC'?",
        it: "Puoi aiutarmi?",
        pattern: "Ты можешь [verbo]? / Вы можете [verbo]?",
        tip: "Forma informale; con sconosciuti usa 'Вы можете мне помочь?'."
      },
      {
        id: "d02_c08",
        ru: "Я не могу сегодня.",
        ipa: "[ja nʲɪ mɐˈɡu sʲɪˈvodʲnʲə]",
        itPhon: "ya nye ma-GÙ sye-VÒ-dnya",
        it: "Non posso oggi.",
        pattern: "Я могу / Я не могу [verbo/quando]",
        tip: "Attenzione a 'сегодня': si pronuncia con la 'v' [sʲɪˈvodʲnʲə], MAI con la 'g'!"
      },
      {
        id: "d02_c09",
        ru: "Мне надо идти.",
        ipa: "[mnʲe ˈnadə ɪˈtʲːi]",
        itPhon: "mnye NÀ-da it-TÌ",
        it: "Devo andare.",
        pattern: "Мне надо [verbo] = Devo [...]",
        tip: "'Надо' è più colloquiale e immediato di 'нужно'."
      },
      {
        id: "d02_c10",
        ru: "Здесь нельзя курить.",
        ipa: "[zdʲesʲ nʲɪlʲˈzʲa kʊˈrʲitʲ]",
        itPhon: "zdyes' nyil'-ZYÀ ku-RÌT'",
        it: "Qui non si può / è vietato fumare.",
        pattern: "Нельзя [verbo] = Non si può / è vietato",
        tip: "Il contrario esatto di 'можно' è 'нельзя'."
      },
      {
        id: "d02_c11",
        ru: "У меня есть вопрос.",
        ipa: "[ʊ mʲɪˈnʲa jesʲtʲ vɐˈpros]",
        itPhon: "u mye-NYÀ yest' va-PRÒS",
        it: "Ho una domanda.",
        pattern: "У меня есть [cosa] = Io ho [...]",
        tip: "In russo 'avere' si dice 'presso di me c'è' → 'У меня есть...'. Memorizza questo blocco!"
      },
      {
        id: "d02_c12",
        ru: "У меня нет времени.",
        ipa: "[ʊ mʲɪˈnʲa nʲet ˈvrʲemʲɪnʲɪ]",
        itPhon: "u mye-NYÀ nyet VRYÈ-mye-ni",
        it: "Non ho tempo.",
        pattern: "У меня нет [cosa] = Non ho [...]",
        tip: "Il negativo di 'У меня есть' è sempre 'У меня нет'."
      },
      {
        id: "d02_c13",
        ru: "Как это сказать по-русски?",
        ipa: "[kak ˈɛtə skɐˈzatʲ pɐˈruskʲɪ]",
        itPhon: "kak È-ta ska-ZÀT' pa-RÙS-ki?",
        it: "Come si dice questo in russo?",
        pattern: "Как сказать [parola] по-русски?",
        tip: "Altra frase-ponte potentissima da usare ogni giorno su Gemini Live."
      },
      {
        id: "d02_c14",
        ru: "Ладно, без проблем!",
        ipa: "[ˈɫadnə | bʲɪs prɐˈblʲem]",
        itPhon: "LÀD-na, byes pra-BLYÈM!",
        it: "Va bene, nessun problema!",
        pattern: "Accordo rapido e naturale",
        tip: "'Ладно' è il 'va bene / ok' più usato nel parlato quotidiano russo."
      }
    ],
    dialogues: [
      {
        id: "d02_dlg1",
        title: "Chiedere qualcosa e gestire il tempo",
        context: "Un amico ti chiede aiuto e prendete un caffè.",
        lines: [
          { speaker: "A", ru: "Привет! Можно спросить? У меня есть вопрос.", ipa: "[prʲɪˈvʲet | ˈmoʐnə sprɐˈsʲitʲ | ʊ mʲɪˈnʲa jesʲtʲ vɐˈpros]", itPhon: "pri-VYÈT! MÒZH-na spra-SÌT'? u mye-NYÀ yest' va-PRÒS.", it: "Ciao! Posso chiederti una cosa? Ho una domanda." },
          { speaker: "B", ru: "Да, конечно! Ты хочешь кофе?", ipa: "[da kɐˈnʲeʂnə | tɨ ˈxotɕɪʂ ˈkofʲɪ]", itPhon: "da, ka-NYÈSH-na! ty KHÒ-cesh KÒ-fye?", it: "Sì, certo! Vuoi un caffè?" },
          { speaker: "A", ru: "Я не хочу кофе сейчас, можно воды, пожалуйста?", ipa: "[ja nʲɪ xɐˈtɕu ˈkofʲɪ sʲɪˈtɕas | ˈmoʐnə vɐˈdɨ pɐˈʐaɫəstə]", itPhon: "ya nye kha-CIÙ KÒ-fye syi-CIÀS, MÒZH-na va-DỲ pa-ZHÀ-la-sta?", it: "Non voglio caffè adesso, posso avere dell'acqua per favore?" },
          { speaker: "B", ru: "Ладно, без проблем! Тебе нужна помощь?", ipa: "[ˈɫadnə bʲɪs prɐˈblʲem | tʲɪˈbʲe nʊʐˈna ˈpoməɕː]", itPhon: "LÀD-na, byes pra-BLYÈM! tye-BYÈ nuzh-NÀ PÒ-mashc'?", it: "Va bene, nessun problema! Ti serve aiuto?" },
          { speaker: "A", ru: "Да, ты можешь мне помочь? Мне скоро надо идти.", ipa: "[da | tɨ ˈmoʐɨʂ mnʲe pɐˈmotɕ | mnʲe ˈskorə ˈnadə ɪˈtʲːi]", itPhon: "da, ty MÒ-zhesh mnye pa-MÒC'? mnye SKÒ-ra NÀ-da it-TÌ.", it: "Sì, puoi aiutarmi? Tra poco devo andare." }
        ]
      },
      {
        id: "d02_dlg2",
        title: "Dire che non puoi oggi",
        context: "Organizzare un incontro quando non hai tempo.",
        lines: [
          { speaker: "B", ru: "Привет! Ты можешь сегодня?", ipa: "[prʲɪˈvʲet | tɨ ˈmoʐɨʂ sʲɪˈvodʲnʲə]", itPhon: "pri-VYÈT! ty MÒ-zhesh sye-VÒ-dnya?", it: "Ciao! Puoi oggi?" },
          { speaker: "A", ru: "Извини, я не могу сегодня. У меня нет времени.", ipa: "[ɪzvʲɪˈnʲi | ja nʲɪ mɐˈɡu sʲɪˈvodʲnʲə | ʊ mʲɪˈnʲa nʲet ˈvrʲemʲɪnʲɪ]", itPhon: "iz-vi-NÌ, ya nye ma-GÙ sye-VÒ-dnya. u mye-NYÀ nyet VRYÈ-mye-ni.", it: "Scusa, non posso oggi. Non ho tempo." },
          { speaker: "B", ru: "Понятно, без проблем. А как это сказать по-русски?", ipa: "[pɐˈnʲatnə bʲɪs prɐˈblʲem | a kak ˈɛtə skɐˈzatʲ pɐˈruskʲɪ]", itPhon: "pa-NYÀT-na, byes pra-BLYÈM. a kak È-ta ska-ZÀT' pa-RÙS-ki?", it: "Capito, nessun problema. E come si dice questo in russo?" },
          { speaker: "A", ru: "Мне надо идти, пока!", ipa: "[mnʲe ˈnadə ɪˈtʲːi | pɐˈka]", itPhon: "mnye NÀ-da it-TÌ, pa-KÀ!", it: "Devo andare, ciao!" }
        ]
      }
    ],
    fluencyPrompt: "Spiega a un amico cosa vuoi fare oggi, cosa non puoi fare perché non hai tempo, e chiedigli se può aiutarti.",
    geminiBrief: "Giorno 2 — Scenario: Richieste e disponibilità. Pratica le 4 strutture chiave: 'Я хочу', 'Можно...?', 'Мне надо / нужна помощь', 'Я могу / не могу', 'У меня есть / нет'. Proponimi caffè, acqua o di vederci oggi così io uso sia sì sia no ('У меня нет времени', 'Я не могу сегодня')."
  },

  {
    day: 3,
    phase: "Fase 1 — Sopravvivenza & Calibrazione",
    title: "Le 7 domande chiave + Connettori base",
    goal: "Saper chiedere qualsiasi informazione essenziale (dove, cosa, chi, quando, perché, quanto, come) e collegare due frasi.",
    hvptGroupId: "hard_vs_soft",
    chunks: [
      {
        id: "d03_c01",
        ru: "Что это?",
        ipa: "[ʂto ˈɛtə]",
        itPhon: "sh-to È-ta?",
        it: "Che cos'è questo?",
        pattern: "Что это? / Кто это?",
        tip: "Domanda rapidissima: indichi un oggetto e chiedi 'Что это?'."
      },
      {
        id: "d03_c02",
        ru: "Кто это?",
        ipa: "[kto ˈɛtə]",
        itPhon: "kto È-ta?",
        it: "Chi è questo/a?",
        pattern: "Кто [verbo/persona]?",
        tip: "Pronuncia netta [kto], non 'shto'."
      },
      {
        id: "d03_c03",
        ru: "Где это находится?",
        ipa: "[ɡdʲe ˈɛtə nɐˈxodʲɪtsə]",
        itPhon: "gdye È-ta na-KHÒ-di-tza?",
        it: "Dove si trova questo?",
        pattern: "Где [luogo/oggetto]?",
        tip: "Per farla ancora più semplice e naturale puoi dire semplicemente 'Где метро?' ('Dov'è la metro?')."
      },
      {
        id: "d03_c04",
        ru: "Куда ты идёшь?",
        ipa: "[kʊˈda tɨ ɪˈdʲoʂ]",
        itPhon: "ku-DÀ ty i-DYÒSH?",
        it: "Dove stai andando?",
        pattern: "Куда [verbo di moto]?",
        tip: "In russo: 'Где' = dove sei fermo; 'Куда' = verso dove vai!"
      },
      {
        id: "d03_c05",
        ru: "Когда мы встретимся?",
        ipa: "[kɐɡˈda mɨ ˈfstrʲetʲɪmsʲə]",
        itPhon: "kag-DÀ my FSTRYÈ-tim-sya?",
        it: "Quando ci vediamo?",
        pattern: "Когда [azione]?",
        tip: "'Когда' si pronuncia 'kag-dà'."
      },
      {
        id: "d03_c06",
        ru: "Почему ты так думаешь?",
        ipa: "[pətɕɪˈmu tɨ tak ˈduməjɪʂ]",
        itPhon: "pa-ci-MÙ ty tak DÙ-ma-yesh?",
        it: "Perché la pensi così?",
        pattern: "Почему [frase]? → Потому что [...]",
        tip: "'Почему' = perché nella domanda; 'Потому что' = perché nella risposta."
      },
      {
        id: "d03_c07",
        ru: "Потому что это важно.",
        ipa: "[pətɐˈmu ʂtə ˈɛtə ˈvaʐnə]",
        itPhon: "pa-ta-MÙ sh-ta È-ta VÀZH-na",
        it: "Perché è importante.",
        pattern: "Потому что [motivo]",
        tip: "Nota 'что' atona in 'потому что': diventa [ʂtə] ('shta')."
      },
      {
        id: "d03_c08",
        ru: "Сколько это стоит?",
        ipa: "[ˈskolʲkə ˈɛtə ˈstoɪt]",
        itPhon: "SKÒL'-ka È-ta STÒ-it?",
        it: "Quanto costa questo?",
        pattern: "Сколько стоит [oggetto]?",
        tip: "Accento sulla 'o' di 'сто́ит' [ˈstoɪt]!"
      },
      {
        id: "d03_c09",
        ru: "Я не знаю точно.",
        ipa: "[ja nʲɪ ˈznajʊ ˈtotɕnə]",
        itPhon: "ya nye ZNÀ-yu TÒC'-na",
        it: "Non lo so esattamente.",
        pattern: "Я знаю / Я не знаю",
        tip: "'Я не знаю' è tra i 10 blocchi più frequenti in ogni conversazione."
      },
      {
        id: "d03_c10",
        ru: "Я думаю, что да.",
        ipa: "[ja ˈduməjʊ ʂtə da]",
        itPhon: "ya DÙ-ma-yu, sh-ta da",
        it: "Penso di sì.",
        pattern: "Я думаю, что [frase]",
        tip: "Ti permette subito di esprimere un'opinione su qualunque tema."
      },
      {
        id: "d03_c11",
        ru: "Может быть, потом.",
        ipa: "[ˈmoʐɨt bɨtʲ pɐˈtom]",
        itPhon: "MÒ-zhet byt', pa-TÒM",
        it: "Forse, più tardi / dopo.",
        pattern: "Может быть = Forse",
        tip: "'Потом' (dopo) + 'Сейчас' (adesso) + 'Уже' (già) = 3 parole temporali potentissime."
      },
      {
        id: "d03_c12",
        ru: "Я тоже так думаю.",
        ipa: "[ja ˈtoʐɨ tak ˈduməjʊ]",
        itPhon: "ya TÒ-zhe tak DÙ-ma-yu",
        it: "Anch'io la penso così.",
        pattern: "Я тоже = Anch'io",
        tip: "'Тоже' ('anche') crea subito empatia nella conversazione."
      },
      {
        id: "d03_c13",
        ru: "Здесь или там?",
        ipa: "[zdʲesʲ ˈilʲɪ tam]",
        itPhon: "zdyes' Ì-li tam?",
        it: "Qui o là?",
        pattern: "[A] или [B]? = A o B?",
        tip: "'Здесь' (qui), 'там' (là), 'или' (oppure)."
      },
      {
        id: "d03_c14",
        ru: "Понятно, спасибо!",
        ipa: "[pɐˈnʲatnə | spɐˈsʲibə]",
        itPhon: "pa-NYÀT-na, spa-SÌ-ba!",
        it: "Capito / chiaro, grazie!",
        pattern: "Feedback attivo di comprensione",
        tip: "In russo 'Понятно' è il modo naturale di dire 'Ah, ho capito!'."
      }
    ],
    dialogues: [
      {
        id: "d03_dlg1",
        title: "Chiedere informazioni su un posto",
        context: "Chiedi a un amico dove sta andando e dove si trova un posto.",
        lines: [
          { speaker: "A", ru: "Привет! Куда ты идёшь сейчас?", ipa: "[prʲɪˈvʲet | kʊˈda tɨ ɪˈdʲoʂ sʲɪˈtɕas]", itPhon: "pri-VYÈT! ku-DÀ ty i-DYÒSH syi-CIÀS?", it: "Ciao! Dove stai andando adesso?" },
          { speaker: "B", ru: "В кафе. Хочешь тоже?", ipa: "[f kɐˈfɛ | ˈxotɕɪʂ ˈtoʐɨ]", itPhon: "f ka-FÈ. KHÒ-cesh TÒ-zhe?", it: "Al bar. Vuoi venire anche tu?" },
          { speaker: "A", ru: "Где это кафе? Здесь или там?", ipa: "[ɡdʲe ˈɛtə kɐˈfɛ | zdʲesʲ ˈilʲɪ tam]", itPhon: "gdye È-ta ka-FÈ? zdyes' Ì-li tam?", it: "Dov'è questo bar? Qui o là?" },
          { speaker: "B", ru: "Там, рядом. Пойдём?", ipa: "[tam ˈrʲadəm | pɐjˈdʲom]", itPhon: "tam, RYÀ-dam. pai-DYÒM?", it: "Là, vicino. Andiamo?" },
          { speaker: "A", ru: "Я думаю, что да! У меня есть время.", ipa: "[ja ˈduməjʊ ʂtə da | ʊ mʲɪˈnʲa jesʲtʲ ˈvrʲemʲə]", itPhon: "ya DÙ-ma-yu, sh-ta da! u mye-NYÀ yest' VRYÈ-mya.", it: "Penso di sì! Ho tempo." }
        ]
      },
      {
        id: "d03_dlg2",
        title: "Opinioni e perché",
        context: "Breve scambio usando 'почему' e 'потому что'.",
        lines: [
          { speaker: "B", ru: "Ты знаешь, сколько это стоит?", ipa: "[tɨ ˈznajɪʂ ˈskolʲkə ˈɛtə ˈstoɪt]", itPhon: "ty ZNÀ-yesh SKÒL'-ka È-ta STÒ-it?", it: "Sai quanto costa questo?" },
          { speaker: "A", ru: "Я не знаю точно. Может быть, недорого.", ipa: "[ja nʲɪ ˈznajʊ ˈtotɕnə | ˈmoʐɨt bɨtʲ nʲɪˈdorəɡə]", itPhon: "ya nye ZNÀ-yu TÒC'-na. MÒ-zhet byt', nye-DÒ-ra-ga.", it: "Non lo so esattamente. Forse non è caro." },
          { speaker: "B", ru: "Почему ты так думаешь?", ipa: "[pətɕɪˈmu tɨ tak ˈduməjɪʂ]", itPhon: "pa-ci-MÙ ty tak DÙ-ma-yesh?", it: "Perché la pensi così?" },
          { speaker: "A", ru: "Потому что здесь всегда хорошие цены.", ipa: "[pətɐˈmu ʂtə zdʲesʲ fsʲɪɡˈda xɐˈroʂɨjɪ ˈtsɛnɨ]", itPhon: "pa-ta-MÙ sh-ta zdyes' fsyeg-DÀ kha-RÒ-shy-ye TZÈ-ny.", it: "Perché qui ci sono sempre buoni prezzi." },
          { speaker: "B", ru: "Понятно! Я тоже так думаю.", ipa: "[pɐˈnʲatnə | ja ˈtoʐɨ tak ˈduməjʊ]", itPhon: "pa-NYÀT-na! ya TÒ-zhe tak DÙ-ma-yu.", it: "Capito! Anch'io la penso così." }
        ]
      }
    ],
    fluencyPrompt: "Immagina di essere con un amico russo: fagli 5 domande diverse (cosa, chi, dove, quando, quanto costa) e rispondi spiegando un 'perché' con 'потому что'.",
    geminiBrief: "Giorno 3 — Scenario: Le 7 domande chiave e i 'perché'. Fai un gioco di botta e risposta con me: prima mi fai domande semplici con где, куда, когда, почему, сколько, e io rispondo con 'Я думаю, что...', 'Потому что...', 'Я не знаю точно', 'Может быть, потом'. Poi ci scambiamo i ruoli e faccio io le domande a te."
  },

  {
    day: 4,
    phase: "Fase 2 — Espansione Orale",
    title: "Bar, cibo, ordinare e pagare",
    goal: "Ordinare da bere e da mangiare, chiedere il conto, dire cosa ti piace o non vuoi.",
    hvptGroupId: "sibilants",
    chunks: [
      {
        id: "d04_c01",
        ru: "Я хочу есть и пить.",
        ipa: "[ja xɐˈtɕu jesʲtʲ i pʲitʲ]",
        itPhon: "ya kha-CIÙ yest' i pit'",
        it: "Ho fame e sete (lett. voglio mangiare e bere).",
        pattern: "Я хочу есть / пить",
        tip: "In russo non si dice 'ho fame', ma 'voglio mangiare' ('я хочу есть'). Semplicissimo!"
      },
      {
        id: "d04_c02",
        ru: "Можно меню, пожалуйста?",
        ipa: "[ˈmoʐnə mʲɪˈnʲu pɐˈʐaɫəstə]",
        itPhon: "MÒZH-na mye-NYÙ pa-ZHÀ-la-sta?",
        it: "Posso avere il menu, per favore?",
        pattern: "Можно [oggetto], пожалуйста?",
        tip: "'Меню' è indeclinabile, rimane sempre uguale."
      },
      {
        id: "d04_c03",
        ru: "Я буду кофе с молоком.",
        ipa: "[ja ˈbudʊ ˈkofʲɪ s məɫɐˈkom]",
        itPhon: "ya BÙ-du KÒ-fye s ma-la-KÒM",
        it: "Prendo un caffè con latte.",
        pattern: "Я буду [cibo/bevanda] = Prendo [...]",
        tip: "Al bar/ristorante i russi ordinano dicendo 'Я буду...' (letteralmente 'io sarò/prenderò...')."
      },
      {
        id: "d04_c04",
        ru: "Чай без сахара, пожалуйста.",
        ipa: "[tɕaj bʲɪs ˈsaxərə pɐˈʐaɫəstə]",
        itPhon: "ciai byes SÀ-kha-ra pa-ZHÀ-la-sta",
        it: "Tè senza zucchero, per favore.",
        pattern: "[Cosa] без [ingrediente] = senza [...]",
        tip: "'С' = con; 'без' = senza."
      },
      {
        id: "d04_c05",
        ru: "Принесите, пожалуйста, воду.",
        ipa: "[prʲɪnʲɪˈsʲitʲɪ pɐˈʐaɫəstə ˈvodʊ]",
        itPhon: "pri-nye-SÌ-tye pa-ZHÀ-la-sta VÒ-du",
        it: "Ci porti dell'acqua, per favore.",
        pattern: "Принесите, пожалуйста, [...]",
        tip: "Verbo da cameriere perfetto: 'portateci per favore...'."
      },
      {
        id: "d04_c06",
        ru: "Что вы посоветуете?",
        ipa: "[ʂto vɨ pəsɐˈvʲetʊjɪtʲɪ]",
        itPhon: "sh-to vy pa-sa-VYÈ-tu-ye-tye?",
        it: "Cosa ci consiglia?",
        pattern: "Chiedere un consiglio",
        tip: "Funziona al ristorante, in negozio e anche con gli amici."
      },
      {
        id: "d04_c07",
        ru: "Это очень вкусно!",
        ipa: "[ˈɛtə ˈotɕɪnʲ ˈfkusnə]",
        itPhon: "È-ta Ò-cin' FKÙS-na!",
        it: "Questo è buonissimo!",
        pattern: "Это очень [aggettivo]",
        tip: "In 'вкусно' la 'в' diventa [f] davanti a 'к': 'fkùsna'."
      },
      {
        id: "d04_c08",
        ru: "Я не ем мясо.",
        ipa: "[ja nʲɪ jem ˈmʲasə]",
        itPhon: "ya nye yem MYÀ-sa",
        it: "Non mangio carne.",
        pattern: "Я не ем [cibo] / Я не пью [bevanda]",
        tip: "Puoi sostituire 'мясо' con 'рыбу' (pesce) o 'алкоголь' (con 'не пью')."
      },
      {
        id: "d04_c09",
        ru: "Ещё один, пожалуйста.",
        ipa: "[jɪˈɕːo ɐˈdʲin pɐˈʐaɫəstə]",
        itPhon: "ye-SHCIÒ a-DÌN pa-ZHÀ-la-sta",
        it: "Un altro, per favore.",
        pattern: "Ещё [numero/cosa] = Ancora [...]",
        tip: "'Ещё' [jɪˈɕːo] è utilissimo: 'ancora uno', 'ancora un po'' ('ещё немного')."
      },
      {
        id: "d04_c10",
        ru: "Можно счёт, пожалуйста?",
        ipa: "[ˈmoʐnə ɕːot pɐˈʐaɫəstə]",
        itPhon: "MÒZH-na shciòt pa-ZHÀ-la-sta?",
        it: "Il conto, per favore?",
        pattern: "Chiedere il conto",
        tip: "'Счёт' si pronuncia esattamente come 'щёт': [ɕːot]!"
      },
      {
        id: "d04_c11",
        ru: "Можно оплатить картой?",
        ipa: "[ˈmoʐnə ɐpɫɐˈtʲitʲ ˈkartəj]",
        itPhon: "MÒZH-na a-pla-TÌT' KÀR-tai?",
        it: "Posso pagare con la carta?",
        pattern: "Можно оплатить картой / наличными?",
        tip: "Con 'картой' (carta) te la cavi ovunque."
      },
      {
        id: "d04_c12",
        ru: "Это слишком дорого.",
        ipa: "[ˈɛtə ˈslʲiʂkəm ˈdorəɡə]",
        itPhon: "È-ta SLÌSH-kam DÒ-ra-ga",
        it: "È troppo caro.",
        pattern: "Это слишком [aggettivo] = È troppo [...]",
        tip: "'Слишком' (troppo) + 'дорого' (caro) / 'дёшево' (economico) / 'быстро' (veloce)."
      },
      {
        id: "d04_c13",
        ru: "Спасибо, всё было отлично!",
        ipa: "[spɐˈsʲibə | fsʲo ˈbɨɫə ɐtˈlʲitɕnə]",
        itPhon: "spa-SÌ-ba, fsyò BỲ-la at-LÌC'-na!",
        it: "Grazie, era tutto ottimo!",
        pattern: "Всё было [avverbio] = Tutto era [...]",
        tip: "Impara 'было' (era) già da oggi: lo userai tantissimo al passato."
      }
    ],
    dialogues: [
      {
        id: "d04_dlg1",
        title: "Ordinare al caffè",
        context: "Sei in un caffè di Mosca e ordini da bere e mangiare.",
        lines: [
          { speaker: "B", ru: "Здравствуйте! Вот меню. Что вы будете?", ipa: "[ˈzdrastvʊjtʲɪ | vot mʲɪˈnʲu | ʂto vɨ ˈbudʲɪtʲɪ]", itPhon: "ZDRÀST-vui-tye! vot mye-NYÙ. sh-to vy BÙ-dye-tye?", it: "Salve! Ecco il menu. Cosa prende?" },
          { speaker: "A", ru: "Здравствуйте! Я хочу есть. Что вы посоветуете?", ipa: "[ˈzdrastvʊjtʲɪ | ja xɐˈtɕu jesʲtʲ | ʂto vɨ pəsɐˈvʲetʊjɪtʲɪ]", itPhon: "ZDRÀST-vui-tye! ya kha-CIÙ yest'. sh-to vy pa-sa-VYÈ-tu-ye-tye?", it: "Salve! Ho fame. Cosa mi consiglia?" },
          { speaker: "B", ru: "У нас очень вкусный суп и салат.", ipa: "[ʊ nas ˈotɕɪnʲ ˈfkusnɨj sup i sɐˈɫat]", itPhon: "u nas Ò-cin' FKÙS-nyi sup i sa-LÀT.", it: "Abbiamo una zuppa e un'insalata buonissime." },
          { speaker: "A", ru: "Хорошо, я буду салат и чай без сахара.", ipa: "[xərɐˈʂo | ja ˈbudʊ sɐˈɫat i tɕaj bʲɪs ˈsaxərə]", itPhon: "kha-ra-SHÒ, ya BÙ-du sa-LÀT i ciai byes SÀ-kha-ra.", it: "Bene, prendo l'insalata e un tè senza zucchero." },
          { speaker: "B", ru: "Отлично! Что-нибудь ещё?", ipa: "[ɐtˈlʲitɕnə | ˈʂtonʲɪbʊtʲ jɪˈɕːo]", itPhon: "at-LÌC'-na! sh-to-ni-but' ye-SHCIÒ?", it: "Ottimo! Qualcos'altro?" },
          { speaker: "A", ru: "Нет, спасибо, это всё.", ipa: "[nʲet spɐˈsʲibə | ˈɛtə fsʲo]", itPhon: "nyet spa-SÌ-ba, È-ta fsyò.", it: "No grazie, è tutto." }
        ]
      },
      {
        id: "d04_dlg2",
        title: "Chiedere il conto e pagare",
        context: "Fine pasto: chiedi il conto e paghi con la carta.",
        lines: [
          { speaker: "A", ru: "Извините, можно счёт, пожалуйста?", ipa: "[ɪzvʲɪˈnʲitʲɪ | ˈmoʐnə ɕːot pɐˈʐaɫəstə]", itPhon: "iz-vi-NÌ-tye, MÒZH-na shciòt pa-ZHÀ-la-sta?", it: "Scusi, il conto per favore?" },
          { speaker: "B", ru: "Да, конечно! Сейчас принесу. Всё было вкусно?", ipa: "[da kɐˈnʲeʂnə | sʲɪˈtɕas prʲɪnʲɪˈsu | fsʲo ˈbɨɫə ˈfkusnə]", itPhon: "da, ka-NYÈSH-na! syi-CIÀS pri-nye-SÙ. fsyò BỲ-la FKÙS-na?", it: "Sì, certo! Lo porto subito. Era tutto buono?" },
          { speaker: "A", ru: "Да, очень вкусно! Можно оплатить картой?", ipa: "[da ˈotɕɪnʲ ˈfkusnə | ˈmoʐnə ɐpɫɐˈtʲitʲ ˈkartəj]", itPhon: "da, Ò-cin' FKÙS-na! MÒZH-na a-pla-TÌT' KÀR-tai?", it: "Sì, buonissimo! Posso pagare con la carta?" },
          { speaker: "B", ru: "Конечно, без проблем!", ipa: "[kɐˈnʲeʂnə | bʲɪs prɐˈblʲem]", itPhon: "ka-NYÈSH-na, byes pra-BLYÈM!", it: "Certo, nessun problema!" },
          { speaker: "A", ru: "Спасибо, всё было отлично!", ipa: "[spɐˈsʲibə | fsʲo ˈbɨɫə ɐtˈlʲitɕnə]", itPhon: "spa-SÌ-ba, fsyò BỲ-la at-LÌC'-na!", it: "Grazie, era tutto ottimo!" }
        ]
      }
    ],
    fluencyPrompt: "Fai finta di essere al ristorante russo: descrivi cosa vuoi mangiare e bere, cosa non mangi, chiedi un consiglio e poi chiedi il conto.",
    geminiBrief: "Giorno 4 — Scenario: Al bar/ristorante. Fai il cameriere in un caffè di San Pietroburgo. Io entro, chiedo il menu, chiedo un consiglio, ordino cibo/bevande ('Я буду...', 'без сахара', 'Я не ем мясо'), dico che è buono e chiedo il conto con carta. Mantieni frasi brevi e naturali."
  },

  {
    day: 5,
    phase: "Fase 2 — Espansione Orale",
    title: "Muoversi in città, direzioni e trasporti",
    goal: "Chiedere dove sono i luoghi chiave, capire indicazioni base e prendere taxi o metro.",
    hvptGroupId: "velar_and_affricates",
    chunks: [
      {
        id: "d05_c01",
        ru: "Извините, где здесь метро?",
        ipa: "[ɪzvʲɪˈnʲitʲɪ | ɡdʲe zdʲesʲ mʲɪˈtro]",
        itPhon: "iz-vi-NÌ-tye, gdye zdyes' mye-TRÒ?",
        it: "Mi scusi, dov'è qui la metro?",
        pattern: "Где здесь [luogo]?",
        tip: "Sostituisci 'метро' con 'туалет' (bagno), 'аптека' (farmacia), 'магазин' (negozio), 'центр' (centro)."
      },
      {
        id: "d05_c02",
        ru: "Идите прямо, потом налево.",
        ipa: "[ɪˈdʲitʲɪ ˈprʲamə | pɐˈtom nɐˈlʲevə]",
        itPhon: "i-DÌ-tye PRYÀ-ma, pa-TÒM na-LYÈ-va",
        it: "Vada dritto, poi a sinistra.",
        pattern: "Прямо / налево / направо",
        tip: "Le 3 direzioni base: 'прямо' (dritto), 'налево' (sinistra), 'направо' (destra)."
      },
      {
        id: "d05_c03",
        ru: "Потом направо и ещё пять минут.",
        ipa: "[pɐˈtom nɐˈpravə i jɪˈɕːo pʲatʲ mʲɪˈnut]",
        itPhon: "pa-TÒM na-PRÀ-va i ye-SHCIÒ pyat' mi-NÙT",
        it: "Poi a destra e ancora cinque minuti.",
        pattern: "Ещё [numero] минут",
        tip: "Quando chiedi indicazioni in russo, quasi tutti ti rispondono in minuti a piedi!"
      },
      {
        id: "d05_c04",
        ru: "Это далеко отсюда?",
        ipa: "[ˈɛtə dəlʲɪˈko ɐtˈsʲudə]",
        itPhon: "È-ta da-lye-KÒ at-SYÙ-da?",
        it: "È lontano da qui?",
        pattern: "Далеко (lontano) vs Близко / рядом (vicino)",
        tip: "Domanda utilissima per capire se andare a piedi o in taxi."
      },
      {
        id: "d05_c05",
        ru: "Нет, совсем рядом!",
        ipa: "[nʲet | sɐfˈsʲem ˈrʲadəm]",
        itPhon: "nyet, saf-SYÈM RYÀ-dam!",
        it: "No, vicinissimo!",
        pattern: "Совсем [avverbio] = Davvero / del tutto",
        tip: "'Рядом' (accanto/vicino) è usatissimo nel parlato."
      },
      {
        id: "d05_c06",
        ru: "Я иду пешком.",
        ipa: "[ja ɪˈdu pʲɪʂˈkom]",
        itPhon: "ya i-DÙ pyesh-KÒM",
        it: "Vado a piedi.",
        pattern: "Я иду [a piedi] vs Я еду [con un mezzo]",
        tip: "Regola d'oro del russo: 'иду' = vado a piedi; 'еду' = vado in auto/treno/metro/bus!"
      },
      {
        id: "d05_c07",
        ru: "Я еду в центр на такси.",
        ipa: "[ja ˈjedʊ f tsɛntr nə tɐkˈsʲi]",
        itPhon: "ya YÈ-du f tzentr na tak-SÌ",
        it: "Vado in centro in taxi.",
        pattern: "Я еду в [luogo] на [mezzo]",
        tip: "Funziona con 'на метро', 'на автобусе', 'на поезде', 'на такси'."
      },
      {
        id: "d05_c08",
        ru: "Остановите здесь, пожалуйста.",
        ipa: "[əstənɐˈvʲitʲɪ zdʲesʲ pɐˈʐaɫəstə]",
        itPhon: "a-sta-na-VÌ-tye zdyes' pa-ZHÀ-la-sta",
        it: "Si fermi qui, per favore.",
        pattern: "Frase essenziale in taxi",
        tip: "Puoi dire anche solo 'Здесь, пожалуйста!' con tono cortese."
      },
      {
        id: "d05_c09",
        ru: "Я потерялся.",
        ipa: "[ja pətʲɪˈrʲaɫsʲə]",
        itPhon: "ya pa-tye-RYÀL-sya",
        it: "Mi sono perso (m.; f.: потерялась [pətʲɪˈrʲaɫəsʲ]).",
        pattern: "Chiedere soccorso orientativo",
        tip: "Nota il finale maschile '-ся' vs femminile '-ась' al passato."
      },
      {
        id: "d05_c10",
        ru: "Покажите на карте, пожалуйста.",
        ipa: "[pəkɐˈʐɨtʲɪ nɐ ˈkartʲɪ pɐˈʐaɫəstə]",
        itPhon: "pa-ka-ZHỲ-tye na KÀR-tye pa-ZHÀ-la-sta",
        it: "Me lo mostri sulla mappa, per favore.",
        pattern: "Покажите [cosa], пожалуйста",
        tip: "Perfetta se capisci poco le spiegazioni orali: tiri fuori il telefono e dici questo!"
      },
      {
        id: "d05_c11",
        ru: "Где вход и где выход?",
        ipa: "[ɡdʲe fxot i ɡdʲe ˈvɨxət]",
        itPhon: "gdye fkhot i gdye VỲ-khat?",
        it: "Dov'è l'entrata e dov'è l'uscita?",
        pattern: "Вход (entrata) / Выход (uscita)",
        tip: "In entrambi i casi la 'д' finale si desonorizza in [t]!"
      },
      {
        id: "d05_c12",
        ru: "Я уже почти на месте.",
        ipa: "[ja ʊˈʐɛ pɐtɕˈtʲi nɐ ˈmʲesʲtʲɪ]",
        itPhon: "ya u-ZHÈ pac'-TÌ na MYÈ-stye",
        it: "Sono quasi arrivato (lett. quasi sul posto).",
        pattern: "Я уже [stato] = Sono già [...]",
        tip: "Espressione russofona al 100% quando mandi un vocale a chi ti aspetta!"
      }
    ],
    dialogues: [
      {
        id: "d05_dlg1",
        title: "Chiedere strada per la metro",
        context: "Chiedi a un passante dov'è la stazione della metro.",
        lines: [
          { speaker: "A", ru: "Извините, пожалуйста! Где здесь метро?", ipa: "[ɪzvʲɪˈnʲitʲɪ pɐˈʐaɫəstə | ɡdʲe zdʲesʲ mʲɪˈtro]", itPhon: "iz-vi-NÌ-tye pa-ZHÀ-la-sta! gdye zdyes' mye-TRÒ?", it: "Mi scusi per favore! Dov'è qui la metro?" },
          { speaker: "B", ru: "Идите прямо, потом направо. Это совсем рядом.", ipa: "[ɪˈdʲitʲɪ ˈprʲamə | pɐˈtom nɐˈpravə | ˈɛtə sɐfˈsʲem ˈrʲadəm]", itPhon: "i-DÌ-tye PRYÀ-ma, pa-TÒM na-PRÀ-va. È-ta saf-SYÈM RYÀ-dam.", it: "Vada dritto, poi a destra. È vicinissimo." },
          { speaker: "A", ru: "Это далеко отсюда? Сколько минут пешком?", ipa: "[ˈɛtə dəlʲɪˈko ɐtˈsʲudə | ˈskolʲkə mʲɪˈnut pʲɪʂˈkom]", itPhon: "È-ta da-lye-KÒ at-SYÙ-da? SKÒL'-ka mi-NÙT pyesh-KÒM?", it: "È lontano da qui? Quanti minuti a piedi?" },
          { speaker: "B", ru: "Пять минут пешком! Вот вход там.", ipa: "[pʲatʲ mʲɪˈnut pʲɪʂˈkom | vot fxot tam]", itPhon: "pyat' mi-NÙT pyesh-KÒM! vot fkhot tam.", it: "Cinque minuti a piedi! Ecco, l'entrata è là." },
          { speaker: "A", ru: "Большое спасибо!", ipa: "[bɐlʲˈʂojɪ spɐˈsʲibə]", itPhon: "bal'-SHÒ-ye spa-SÌ-ba!", it: "Grazie mille!" }
        ]
      },
      {
        id: "d05_dlg2",
        title: "In taxi verso il centro",
        context: "Chiacchierata lampo con un tassista.",
        lines: [
          { speaker: "B", ru: "Здравствуйте! Куда мы едем?", ipa: "[ˈzdrastvʊjtʲɪ | kʊˈda mɨ ˈjedʲɪm]", itPhon: "ZDRÀST-vui-tye! ku-DÀ my YÈ-dyem?", it: "Salve! Dove andiamo?" },
          { speaker: "A", ru: "Здравствуйте! Я еду в центр, на улицу Арбат.", ipa: "[ˈzdrastvʊjtʲɪ | ja ˈjedʊ f tsɛntr nɐ ˈulʲɪtsʊ ɐrˈbat]", itPhon: "ZDRÀST-vui-tye! ya YÈ-du f tzentr, na Ù-li-tzu ar-BÀT.", it: "Salve! Vado in centro, in via Arbat." },
          { speaker: "B", ru: "Хорошо! Мы уже почти на месте.", ipa: "[xərɐˈʂo | mɨ ʊˈʐɛ pɐtɕˈtʲi nɐ ˈmʲesʲtʲɪ]", itPhon: "kha-ra-SHÒ! my u-ZHÈ pac'-TÌ na MYÈ-stye.", it: "Va bene! Siamo quasi arrivati." },
          { speaker: "A", ru: "Остановите здесь, пожалуйста. Можно картой?", ipa: "[əstənɐˈvʲitʲɪ zdʲesʲ pɐˈʐaɫəstə | ˈmoʐnə ˈkartəj]", itPhon: "a-sta-na-VÌ-tye zdyes' pa-ZHÀ-la-sta. MÒZH-na KÀR-tai?", it: "Si fermi qui, per favore. Posso con la carta?" },
          { speaker: "B", ru: "Да, конечно! Хорошего дня!", ipa: "[da kɐˈnʲeʂnə | xɐˈroʂɨvə dnʲa]", itPhon: "da, ka-NYÈSH-na! kha-RÒ-she-va dnya!", it: "Sì certo! Buona giornata!" }
        ]
      }
    ],
    fluencyPrompt: "Spiega a qualcuno come arrivare da casa tua al bar o alla stazione più vicina (usa: dritto, sinistra, destra, quanti minuti a piedi, vicino/lontano).",
    geminiBrief: "Giorno 5 — Scenario: Orientarsi in città e taxi. Prima fai un passante: io mi sono perso e ti chiedo dov'è la metro o un caffè; tu mi dai indicazioni semplici (прямо, налево, направо, рядом, пять минут). Poi fai il tassista e mi chiedi 'Куда мы едем?'."
  },

  {
    day: 6,
    phase: "Fase 2 — Espansione Orale",
    title: "Tempo, numeri essenziali e routine quotidiana",
    goal: "Parlare di oggi/domani/ieri, ore base, numeri 1–10 e cosa fai normalmente durante il giorno.",
    hvptGroupId: "final_devoicing",
    chunks: [
      {
        id: "d06_c01",
        ru: "Один, два, три, четыре, пять.",
        ipa: "[ɐˈdʲin | dva | trʲi | tɕɪˈtɨrʲɪ | pʲatʲ]",
        itPhon: "a-DÌN, dva, tri, ci-TỲ-rye, pyat'",
        it: "Uno, due, tre, quattro, cinque.",
        pattern: "Numeri 1–5",
        tip: "Ascolta bene 'четыре' [tɕɪˈtɨrʲɪ] con la 'ы' al centro!"
      },
      {
        id: "d06_c02",
        ru: "Шесть, семь, восемь, девять, десять.",
        ipa: "[ʂesʲtʲ | sʲemʲ | ˈvosʲɪmʲ | ˈdʲevʲɪtʲ | ˈdʲesʲɪtʲ]",
        itPhon: "shest', syem', VÒ-syem', DYÈ-vyat', DYÈ-syat'",
        it: "Sei, sette, otto, nove, dieci.",
        pattern: "Numeri 6–10",
        tip: "Finiscono quasi tutti con una consonante molle [tʲ] o [mʲ]."
      },
      {
        id: "d06_c03",
        ru: "Сколько сейчас времени?",
        ipa: "[ˈskolʲkə sʲɪˈtɕas ˈvrʲemʲɪnʲɪ]",
        itPhon: "SKÒL'-ka syi-CIÀS VRYÈ-mye-ni?",
        it: "Che ore sono adesso?",
        pattern: "Chiedere l'ora",
        tip: "Letteralmente 'Quanto tempo adesso?'."
      },
      {
        id: "d06_c04",
        ru: "Сегодня, завтра и вчера.",
        ipa: "[sʲɪˈvodʲnʲə | ˈzaftrə | i ftɕɪˈra]",
        itPhon: "sye-VÒ-dnya, ZÀF-tra i fce-RÀ",
        it: "Oggi, domani e ieri.",
        pattern: "I 3 assi del tempo",
        tip: "Nota 'завтра' [ˈzaftrə] ('v' diventa 'f') e 'вчера' [ftɕɪˈra] ('в' diventa 'f')."
      },
      {
        id: "d06_c05",
        ru: "Утром я пью кофе.",
        ipa: "[ˈutrəm ja pʲju ˈkofʲɪ]",
        itPhon: "Ù-tram ya p'yu KÒ-fye",
        it: "La mattina bevo il caffè.",
        pattern: "Утром (mattina) / Днём (pomeriggio) / Вечером (sera)",
        tip: "Impara questi 3 blocchi come parole singole: утром, днём, вечером!"
      },
      {
        id: "d06_c06",
        ru: "Днём я работаю.",
        ipa: "[dnʲom ja rɐˈbotəjʊ]",
        itPhon: "dnyom ya ra-BÒ-ta-yu",
        it: "Di giorno lavoro.",
        pattern: "Я работаю = Io lavoro",
        tip: "Per chiedere all'altro: 'Где ты работаешь?' ('Dove lavori?')."
      },
      {
        id: "d06_c07",
        ru: "Вечером я отдыхаю дома.",
        ipa: "[ˈvʲetɕɪrəm ja ətdɨˈxajʊ ˈdomə]",
        itPhon: "VYÈ-ce-ram ya at-dy-KHÀ-yu DÒ-ma",
        it: "La sera mi riposo a casa.",
        pattern: "Я отдыхаю = Mi riposo",
        tip: "Accento sulla prima sillaba in 'до́ма' [ˈdomə] = a casa!"
      },
      {
        id: "d06_c08",
        ru: "Обычно я встаю рано.",
        ipa: "[ɐˈbɨtɕnə ja fstɐˈju ˈranə]",
        itPhon: "a-BỲC'-na ya fsta-YÙ RÀ-na",
        it: "Di solito mi alzo presto.",
        pattern: "Обычно = Di solito | Рано (presto) / Поздно (tardi)",
        tip: "'Обычно' è un connettore d'oro per parlare della tua routine."
      },
      {
        id: "d06_c09",
        ru: "Каждый день я учу русский.",
        ipa: "[ˈkaʐdɨj dʲenʲ ja ʊˈtɕu ˈruskʲɪj]",
        itPhon: "KÀZH-dyi dyen' ya u-CIÙ RÙS-kii",
        it: "Ogni giorno studio il russo.",
        pattern: "Каждый день = Ogni giorno",
        tip: "Frase vera sulla tua vita: la dirai spesso!"
      },
      {
        id: "d06_c10",
        ru: "Встретимся завтра в семь?",
        ipa: "[ˈfstrʲetʲɪmsʲə ˈzaftrə f sʲemʲ]",
        itPhon: "FSTRYÈ-tim-sya ZÀF-tra f syem'?",
        it: "Ci vediamo domani alle sette?",
        pattern: "В [ora] = Alle [ora]",
        tip: "Basta dire 'в' + numero ('в пять', 'в семь', 'в десять') per fissare un orario!"
      },
      {
        id: "d06_c11",
        ru: "Я сейчас занят.",
        ipa: "[ja sʲɪˈtɕas ˈzanʲɪt]",
        itPhon: "ya syi-CIÀS ZÀ-nyat",
        it: "Adesso sono occupato (f.: занята [zənʲɪˈta]).",
        pattern: "Занят (occupato) vs Свободен (libero)",
        tip: "Fondamentale per gestire telefonate e appuntamenti."
      },
      {
        id: "d06_c12",
        ru: "Я свободен вечером.",
        ipa: "[ja svɐˈbodʲɪn ˈvʲetɕɪrəm]",
        itPhon: "ya sva-BÒ-dyen VYÈ-ce-ram",
        it: "Sono libero la sera (f.: свободна [svɐˈbodnə]).",
        pattern: "Я свободен [quando]",
        tip: "Coppia immediata con 'я занят'."
      }
    ],
    dialogues: [
      {
        id: "d06_dlg1",
        title: "Fissare un appuntamento",
        context: "Due amici cercano un orario libero per vedersi.",
        lines: [
          { speaker: "A", ru: "Привет! Ты свободен сегодня вечером?", ipa: "[prʲɪˈvʲet | tɨ svɐˈbodʲɪn sʲɪˈvodʲnʲə ˈvʲetɕɪrəm]", itPhon: "pri-VYÈT! ty sva-BÒ-dyen sye-VÒ-dnya VYÈ-ce-ram?", it: "Ciao! Sei libero stasera?" },
          { speaker: "B", ru: "Нет, сегодня вечером я занят. А завтра?", ipa: "[nʲet | sʲɪˈvodʲnʲə ˈvʲetɕɪrəm ja ˈzanʲɪt | a ˈzaftrə]", itPhon: "nyet, sye-VÒ-dnya VYÈ-ce-ram ya ZÀ-nyat. a ZÀF-tra?", it: "No, stasera sono occupato. E domani?" },
          { speaker: "A", ru: "Днём я работаю, но вечером я свободен.", ipa: "[dnʲom ja rɐˈbotəjʊ | no ˈvʲetɕɪrəm ja svɐˈbodʲɪn]", itPhon: "dnyom ya ra-BÒ-ta-yu, no VYÈ-ce-ram ya sva-BÒ-dyen.", it: "Di giorno lavoro, ma la sera sono libero." },
          { speaker: "B", ru: "Отлично! Встретимся завтра в семь?", ipa: "[ɐtˈlʲitɕnə | ˈfstrʲetʲɪmsʲə ˈzaftrə f sʲemʲ]", itPhon: "at-LÌC'-na! FSTRYÈ-tim-sya ZÀF-tra f syem'?", it: "Ottimo! Ci vediamo domani alle sette?" },
          { speaker: "A", ru: "Да, договорились! В семь в центре.", ipa: "[da dəɡəvɐˈrʲilʲɪsʲ | f sʲemʲ f ˈtsɛntrʲɪ]", itPhon: "da, da-ga-va-RÌ-lis'! f syem' f TZÈN-trye.", it: "Sì, d'accordo! Alle sette in centro." }
        ]
      },
      {
        id: "d06_dlg2",
        title: "La tua giornata tipo",
        context: "Racconti cosa fai di solito ogni giorno.",
        lines: [
          { speaker: "B", ru: "Что ты обычно делаешь утром?", ipa: "[ʂto tɨ ɐˈbɨtɕnə ˈdʲeɫəjɪʂ ˈutrəm]", itPhon: "sh-to ty a-BỲC'-na DYÈ-la-yesh Ù-tram?", it: "Cosa fai di solito la mattina?" },
          { speaker: "A", ru: "Утром я встаю рано, пью кофе и учу русский.", ipa: "[ˈutrəm ja fstɐˈju ˈranə | pʲju ˈkofʲɪ i ʊˈtɕu ˈruskʲɪj]", itPhon: "Ù-tram ya fsta-YÙ RÀ-na, p'yu KÒ-fye i u-CIÙ RÙS-kii.", it: "La mattina mi alzo presto, bevo caffè e studio russo." },
          { speaker: "B", ru: "Каждый день? Молодец!", ipa: "[ˈkaʐdɨj dʲenʲ | məɫɐˈdʲets]", itPhon: "KÀZH-dyi dyen'? ma-la-DYÈTZ!", it: "Ogni giorno? Bravo!" },
          { speaker: "A", ru: "Спасибо! А днём я работаю, вечером отдыхаю дома.", ipa: "[spɐˈsʲibə | a dnʲom ja rɐˈbotəjʊ | ˈvʲetɕɪrəm ətdɨˈxajʊ ˈdomə]", itPhon: "spa-SÌ-ba! a dnyom ya ra-BÒ-ta-yu, VYÈ-ce-ram at-dy-KHÀ-yu DÒ-ma.", it: "Grazie! Di giorno lavoro, la sera mi riposo a casa." }
        ]
      }
    ],
    fluencyPrompt: "Racconta ad alta voce la tua giornata tipo: cosa fai утром (mattina), днём (giorno), вечером (sera) e a che ora sei libero.",
    geminiBrief: "Giorno 6 — Scenario: Routine e appuntamenti. Chiedimi cosa faccio di solito утром, днём, вечером ('Что ты обычно делаешь...?'), poi proviamo a fissare un incontro per oggi o domani negoziando l'orario con занят / свободен e i numeri 1–10."
  },

  {
    day: 7,
    phase: "Fase 2 — Checkpoint Settimana 1",
    title: "Persone, famiglia, lavoro e revisione Settimana 1",
    goal: "Parlare di te, della tua famiglia, degli amici e del lavoro, integrando tutto ciò che hai imparato nella prima settimana.",
    hvptGroupId: "mobile_stress",
    chunks: [
      {
        id: "d07_c01",
        ru: "Я живу в Италии.",
        ipa: "[ja ʐɨˈvu v ɪˈtalʲɪɪ]",
        itPhon: "ya zhy-VÙ v i-TÀ-li-i",
        it: "Vivo in Italia.",
        pattern: "Я живу в [città/paese]",
        tip: "Ricorda la 'ж' dura seguita da 'ы': 'zhy-vù'!"
      },
      {
        id: "d07_c02",
        ru: "Где ты живёшь?",
        ipa: "[ɡdʲe tɨ ʐɨˈvʲoʂ]",
        itPhon: "gdye ty zhy-VYÒSH?",
        it: "Dove vivi?",
        pattern: "Domanda personale base",
        tip: "Una delle prime 3 domande quando conosci qualcuno."
      },
      {
        id: "d07_c03",
        ru: "Кем ты работаешь?",
        ipa: "[kʲem tɨ rɐˈbotəjɪʂ]",
        itPhon: "kyem ty ra-BÒ-ta-yesh?",
        it: "Che lavoro fai?",
        pattern: "Domanda sul lavoro",
        tip: "Letteralmente 'come chi lavori?'. Puoi rispondere 'Я работаю в офисе / дома / в IT'."
      },
      {
        id: "d07_c04",
        ru: "Я работаю дома.",
        ipa: "[ja rɐˈbotəjʊ ˈdomə]",
        itPhon: "ya ra-BÒ-ta-yu DÒ-ma",
        it: "Lavoro da casa.",
        pattern: "Я работаю [dove]",
        tip: "Alternativa facile: 'Я работаю в офисе' [ˈvofʲɪsʲɪ]."
      },
      {
        id: "d07_c05",
        ru: "У меня есть семья.",
        ipa: "[ʊ mʲɪˈnʲa jesʲtʲ sʲɪˈmʲja]",
        itPhon: "u mye-NYÀ yest' sye-MYÀ",
        it: "Ho una famiglia.",
        pattern: "У меня есть [persona]",
        tip: "Sostituisci 'семья' con 'друг' (amico), 'подруга' (amica), 'брат' (fratello), 'сестра' (sorella)."
      },
      {
        id: "d07_c06",
        ru: "Это мой друг.",
        ipa: "[ˈɛtə moj druk]",
        itPhon: "È-ta moi druk",
        it: "Questo è il mio amico.",
        pattern: "Это мой [m.] / моя [f.] [...]",
        tip: "'Друг' finisce con [k] per desonorizzazione finale!"
      },
      {
        id: "d07_c07",
        ru: "Это моя подруга.",
        ipa: "[ˈɛtə mɐˈja pɐˈdruɡə]",
        itPhon: "È-ta ma-YÀ pa-DRÙ-ga",
        it: "Questa è la mia amica.",
        pattern: "Моя [persona femminile]",
        tip: "'Подруга' ha la [ɡ] sonora perché seguita da vocale!"
      },
      {
        id: "d07_c08",
        ru: "Он хороший человек.",
        ipa: "[on xɐˈroʂɨj tɕɪɫɐˈvʲek]",
        itPhon: "on kha-RÒ-shyi ce-la-VYÈK",
        it: "Lui è una brava persona.",
        pattern: "Он / Она [aggettivo] человек",
        tip: "'Человек' (persona) è una delle parole più frequenti di tutta la lingua russa."
      },
      {
        id: "d07_c09",
        ru: "Мы давно знакомы.",
        ipa: "[mɨ dɐvˈno znɐˈkomɨ]",
        itPhon: "my dav-NÒ zna-KÒ-my",
        it: "Ci conosciamo da molto tempo.",
        pattern: "Давно (da molto) vs Недавно (da poco)",
        tip: "Molto naturale per parlare di amici o colleghi."
      },
      {
        id: "d07_c10",
        ru: "Сколько тебе лет?",
        ipa: "[ˈskolʲkə tʲɪˈbʲe lʲet]",
        itPhon: "SKÒL'-ka tye-BYÈ lyet?",
        it: "Quanti anni hai?",
        pattern: "Мне [numero] лет",
        tip: "Letteralmente 'quanti anni a te?'."
      },
      {
        id: "d07_c11",
        ru: "Мне очень интересно.",
        ipa: "[mnʲe ˈotɕɪnʲ ɪntʲɪˈrʲesnə]",
        itPhon: "mnye Ò-cin' in-tye-RYÈS-na",
        it: "Mi interessa molto / È molto interessante per me.",
        pattern: "Мне интересно / важно / трудно / легко",
        tip: "Usa 'Мне...' + avverbio per descrivere subito cosa provi: 'мне легко' (facile), 'мне трудно' (difficile)."
      },
      {
        id: "d07_c12",
        ru: "Давай поговорим по-русски!",
        ipa: "[dɐˈvaj pəɡəvɐˈrʲim pɐˈruskʲɪ]",
        itPhon: "da-VÀI pa-ga-va-RÌM pa-RÙS-ki!",
        it: "Dai, parliamo in russo!",
        pattern: "Давай [verbo]! = Dai, facciamo [...]!",
        tip: "'Давай' è il 'dai / andiamo / facciamo' più amato dai russi!"
      }
    ],
    dialogues: [
      {
        id: "d07_dlg1",
        title: "Chiacchierata su vita e lavoro",
        context: "Conosci meglio un nuovo amico russo.",
        lines: [
          { speaker: "B", ru: "Расскажи о себе! Где ты живёшь?", ipa: "[rəskɐˈʐɨ ɐ sʲɪˈbʲe | ɡdʲe tɨ ʐɨˈvʲoʂ]", itPhon: "ra-ska-ZHỲ a sye-BYÈ! gdye ty zhy-VYÒSH?", it: "Raccontami di te! Dove vivi?" },
          { speaker: "A", ru: "Я живу в Италии. А ты?", ipa: "[ja ʐɨˈvu v ɪˈtalʲɪɪ | a tɨ]", itPhon: "ya zhy-VÙ v i-TÀ-li-i. a ty?", it: "Vivo in Italia. E tu?" },
          { speaker: "B", ru: "Я живу в Москве. Кем ты работаешь?", ipa: "[ja ʐɨˈvu v mɐskˈvʲe | kʲem tɨ rɐˈbotəjɪʂ]", itPhon: "ya zhy-VÙ v mask-VYÈ. kyem ty ra-BÒ-ta-yesh?", it: "Vivo a Mosca. Che lavoro fai?" },
          { speaker: "A", ru: "Я работаю дома. И каждый день я учу русский!", ipa: "[ja rɐˈbotəjʊ ˈdomə | i ˈkaʐdɨj dʲenʲ ja ʊˈtɕu ˈruskʲɪj]", itPhon: "ya ra-BÒ-ta-yu DÒ-ma. i KÀZH-dyi dyen' ya u-CIÙ RÙS-kii!", it: "Lavoro da casa. E ogni giorno studio il russo!" },
          { speaker: "B", ru: "Круто! Давай поговорим по-русски!", ipa: "[ˈkrutə | dɐˈvaj pəɡəvɐˈrʲim pɐˈruskʲɪ]", itPhon: "KRÙ-ta! da-VÀI pa-ga-va-RÌM pa-RÙS-ki!", it: "Forte! Dai, parliamo in russo!" }
        ]
      },
      {
        id: "d07_dlg2",
        title: "Presentare un amico",
        context: "Incontri qualcuno per strada con un amico.",
        lines: [
          { speaker: "A", ru: "Привет! Знакомься, это мой друг Максим.", ipa: "[prʲɪˈvʲet | znɐˈkomʲsʲə ˈɛtə moj druk mɐkˈsʲim]", itPhon: "pri-VYÈT! zna-KÒM'-sya, È-ta moi druk mak-SÌM.", it: "Ciao! Ti presento, questo è il mio amico Maksim." },
          { speaker: "B", ru: "Очень приятно! Вы давно знакомы?", ipa: "[ˈotɕɪnʲ prʲɪˈjatnə | vɨ dɐvˈno znɐˈkomɨ]", itPhon: "Ò-cin' pri-YÀT-na! vy dav-NÒ zna-KÒ-my?", it: "Molto piacere! Vi conoscete da tanto?" },
          { speaker: "A", ru: "Да, давно. Он очень хороший человек.", ipa: "[da dɐvˈno | on ˈotɕɪnʲ xɐˈroʂɨj tɕɪɫɐˈvʲek]", itPhon: "da, dav-NÒ. on Ò-cin' kha-RÒ-shyi ce-la-VYÈK.", it: "Sì, da tanto. È una bravissima persona." },
          { speaker: "B", ru: "Здорово! Куда вы идёте сейчас?", ipa: "[ˈzdorəvə | kʊˈda vɨ ɪˈdʲotʲɪ sʲɪˈtɕas]", itPhon: "ZDÒ-ra-va! ku-DÀ vy i-DYÒ-tye syi-CIÀS?", it: "Bello! Dove state andando adesso?" },
          { speaker: "A", ru: "Мы идём в кафе, хочешь с нами?", ipa: "[mɨ ɪˈdʲom f kɐˈfɛ | ˈxotɕɪʂ s ˈnamʲɪ]", itPhon: "my i-DYÒM f ka-FÈ, KHÒ-cesh s NÀ-mi?", it: "Andiamo al caffè, vuoi venire con noi?" }
        ]
      }
    ],
    fluencyPrompt: "CHECKPOINT SETTIMANA 1 (4/3/2): Parla di te per intero — nome, Italia, dove vivi, lavoro, famiglia/amici, routine quotidiana e perché studi russo.",
    geminiBrief: "Giorno 7 — Checkpoint Settimana 1! Fai una conversazione libera ma lenta di 10 minuti che mescola TUTTO quello che ho studiato nei giorni 1–7: presentazioni, lavoro/dove vivo, routine quotidiana, prendere un caffè insieme e chiedersi dove si trova un posto. Correggi delicatamente solo se una parola non si capisce."
  }
];
