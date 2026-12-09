import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EdgeTTS } from '@andresaya/edge-tts';
import { IPA_SYMBOLS } from '../shared/russian/ipaReference.js';
import { HVPT_GROUPS } from '../shared/russian/hvptPairs.js';
import { CURRICULUM_DAYS } from '../shared/russian/curriculum.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const STATIC_AUDIO_DIRS = [
  path.join(ROOT_DIR, 'dist', 'audio', 'russian'),
  path.join(ROOT_DIR, 'client', 'public', 'audio', 'russian'),
];
const CACHE_DIR = path.join(process.env.DATA_DIR || path.join(ROOT_DIR, 'data'), 'russian-audio-cache');

const VOICE_F = 'ru-RU-SvetlanaNeural';
const VOICE_M = 'ru-RU-DmitryNeural';
const MAX_MEM_AUDIO = 80; // Bounded RAM LRU (~1.6 MB max)

let jobMap = null;
const inflight = new Map();
const memCache = new Map(); // relId -> Buffer

function getJobMap() {
  if (jobMap) return jobMap;
  const map = new Map();
  const addedHvpt = new Set();

  for (const sym of IPA_SYMBOLS) {
    map.set(`ipa/${sym.audioId}.mp3`, { text: sym.exampleRu, voice: VOICE_F });
  }

  for (const day of CURRICULUM_DAYS) {
    const grp = HVPT_GROUPS.find((g) => g.id === day.hvptGroupId);
    if (grp && !addedHvpt.has(grp.id)) {
      addedHvpt.add(grp.id);
      for (const pair of grp.pairs) {
        map.set(`hvpt/${pair.id}_a_f.mp3`, { text: pair.a.ru, voice: VOICE_F });
        map.set(`hvpt/${pair.id}_a_m.mp3`, { text: pair.a.ru, voice: VOICE_M });
        map.set(`hvpt/${pair.id}_b_f.mp3`, { text: pair.b.ru, voice: VOICE_F });
        map.set(`hvpt/${pair.id}_b_m.mp3`, { text: pair.b.ru, voice: VOICE_M });
      }
    }

    for (const chunk of day.chunks) {
      map.set(`chunks/${chunk.id}_f.mp3`, { text: chunk.ru, voice: VOICE_F });
      map.set(`chunks/${chunk.id}_m.mp3`, { text: chunk.ru, voice: VOICE_M });
    }

    for (const dlg of day.dialogues) {
      dlg.lines.forEach((line, idx) => {
        const voice = line.speaker === 'A' ? VOICE_M : VOICE_F;
        map.set(`dialogues/${dlg.id}_${idx}.mp3`, { text: line.ru, voice });
      });
    }
  }

  jobMap = map;
  return map;
}

function putMemCache(key, buf) {
  if (memCache.has(key)) memCache.delete(key);
  memCache.set(key, buf);
  if (memCache.size > MAX_MEM_AUDIO) {
    const oldest = memCache.keys().next().value;
    memCache.delete(oldest);
  }
}

async function synthesizeMp3(text, voice) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const tts = new EdgeTTS();
      await tts.synthesize(text, voice);
      const buf = tts.toBuffer();
      if (!buf || buf.length < 400) {
        throw new Error('Empty TTS buffer');
      }
      return buf;
    } catch (err) {
      if (attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
}

function sendMp3(res, buf) {
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.end(buf);
}

// Serves pre-generated Russian MP3 tracks instantly and synthesizes missing Days 2-14 tracks
// on-demand via free Microsoft Edge Neural TTS (strictly allowlisted by curriculum jobMap!).
export function attachRussianAudioRoute(app) {
  app.get('/audio/russian/:folder/:file', async (req, res) => {
    const folder = String(req.params.folder || '');
    const file = String(req.params.file || '');
    if (!['ipa', 'hvpt', 'chunks', 'dialogues'].includes(folder) || !/^[a-z0-9_.-]+\.mp3$/i.test(file)) {
      return res.status(404).end();
    }

    const relId = `${folder}/${file}`;
    const map = getJobMap();
    const job = map.get(relId);
    if (!job) {
      return res.status(404).end();
    }

    // 1. Hot RAM LRU cache
    if (memCache.has(relId)) {
      return sendMp3(res, memCache.get(relId));
    }

    // 2. Pre-bundled static MP3 or runtime disk cache
    const candidates = [
      ...STATIC_AUDIO_DIRS.map((dir) => path.join(dir, folder, file)),
      path.join(CACHE_DIR, folder, file),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          const stat = fs.statSync(candidate);
          if (stat.size >= 400) {
            const buf = fs.readFileSync(candidate);
            putMemCache(relId, buf);
            return sendMp3(res, buf);
          }
        }
      } catch {}
    }

    // 3. Free on-demand Edge Neural TTS synthesis (deduplicated per track)
    try {
      if (!inflight.has(relId)) {
        inflight.set(
          relId,
          synthesizeMp3(job.text, job.voice)
            .then((buf) => {
              putMemCache(relId, buf);
              try {
                const outPath = path.join(CACHE_DIR, folder, file);
                fs.mkdirSync(path.dirname(outPath), { recursive: true });
                fs.writeFileSync(outPath, buf);
              } catch {}
              return buf;
            })
            .finally(() => inflight.delete(relId))
        );
      }
      const buf = await inflight.get(relId);
      return sendMp3(res, buf);
    } catch (err) {
      console.error('[RUSSIAN AUDIO] On-demand TTS unavailable for', relId, err?.message || err);
      return res.status(503).json({ error: 'Audio TTS temporaneamente non disponibile.' });
    }
  });
}
