// HTML5 Russian Audio manager with preserved pitch at reduced speed
// + automatic Web Speech ru-RU fallback if offline or Edge TTS is temporarily rate-limited!

let currentAudio = null;

export function stopRussianAudio() {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {}
    currentAudio = null;
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {}
}

function speakRussianFallback(text, rate = 0.9) {
  return new Promise((resolve) => {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ru-RU';
      utter.rate = Math.max(0.6, Math.min(1.15, Number(rate) || 0.9));
      const voices = window.speechSynthesis.getVoices?.() || [];
      const ruVoice = voices.find((v) => /^ru/i.test(v.lang));
      if (ruVoice) utter.voice = ruVoice;
      utter.onend = () => resolve(true);
      utter.onerror = () => resolve(false);
      window.speechSynthesis.speak(utter);
    } catch {
      resolve(false);
    }
  });
}

export function playRussianAudio(src, rate = 1.0, fallbackText = '') {
  return new Promise((resolve, reject) => {
    stopRussianAudio();
    const audio = new Audio(src);
    audio.preservesPitch = true;
    audio.mozPreservesPitch = true;
    audio.webkitPreservesPitch = true;
    audio.playbackRate = rate;
    currentAudio = audio;

    const handleFailure = (err) => {
      if (currentAudio === audio) currentAudio = null;
      if (fallbackText) {
        speakRussianFallback(fallbackText, rate).then((ok) => {
          if (ok) resolve(true);
          else reject(err);
        });
      } else {
        reject(err);
      }
    };

    audio.onended = () => {
      if (currentAudio === audio) currentAudio = null;
      resolve(true);
    };
    audio.onerror = handleFailure;
    audio.play().catch(handleFailure);
  });
}

export function chunkAudioPath(chunkId, voicePref = 'auto') {
  let v = voicePref;
  if (v === 'auto') {
    v = Math.random() < 0.5 ? 'f' : 'm';
  }
  return `/audio/russian/chunks/${chunkId}_${v}.mp3`;
}

export function hvptAudioPath(pairId, side, voice = 'f') {
  return `/audio/russian/hvpt/${pairId}_${side}_${voice}.mp3`;
}

export function dialogueLineAudioPath(dlgId, lineIdx) {
  return `/audio/russian/dialogues/${dlgId}_${lineIdx}.mp3`;
}

export function ipaAudioPath(audioId) {
  return `/audio/russian/ipa/${audioId}.mp3`;
}
