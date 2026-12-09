import { apiRequest } from '../../lib/api.js';

// SM-2 / FSRS-style Spaced Repetition engine calibrated for the 14-day oral sprint
// Persists locally per Kombat Goals user AND syncs to the user's cloud account!

function storageKey(userId) {
  return `kg_ru14_state_u${userId || 'anon'}`;
}

export const DEFAULT_RUSSIAN_STATE = {
  selectedDay: 1,
  displayMode: 'ipa', // 'audio' | 'ipa' | 'it'
  voicePref: 'auto', // 'auto' | 'f' | 'm'
  playbackRate: 0.9, // 0.75 | 0.9 | 1.0
  srsStore: {},
  progress: {},
  notes: {},
};

export function loadLocalRussianState(userId) {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_RUSSIAN_STATE, ...(parsed || {}) };
    }
    // Migrate legacy standalone russian-audio-trainer keys if present on same origin
    const legacySrs = localStorage.getItem('ru14_srs_v1');
    const legacyProg = localStorage.getItem('ru14_progress_v1');
    const legacyNotes = localStorage.getItem('ru14_notes_v1');
    if (legacySrs || legacyProg || legacyNotes) {
      return {
        ...DEFAULT_RUSSIAN_STATE,
        srsStore: legacySrs ? JSON.parse(legacySrs) : {},
        progress: legacyProg ? JSON.parse(legacyProg) : {},
        notes: legacyNotes ? JSON.parse(legacyNotes) : {},
      };
    }
  } catch {}
  return { ...DEFAULT_RUSSIAN_STATE };
}

export function saveLocalRussianState(userId, nextState) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(nextState));
  } catch {}
}

export async function fetchCloudRussianState() {
  try {
    const res = await apiRequest('/russian/state');
    if (res && res.state && typeof res.state === 'object' && Object.keys(res.state).length > 0) {
      return { ...DEFAULT_RUSSIAN_STATE, ...res.state };
    }
  } catch {}
  return null;
}

export async function saveCloudRussianState(stateObj) {
  try {
    await apiRequest('/russian/state', {
      method: 'PUT',
      body: { state: stateObj },
    });
  } catch {}
}

// rating: 1 = Di nuovo, 2 = Difficile, 3 = Bene, 4 = Facile
export function reviewCard(store, cardId, rating) {
  const now = Date.now();
  const prev = store[cardId] || {
    reps: 0,
    ease: 2.3,
    intervalHours: 0,
    lapses: 0,
    lastReview: null,
    dueAt: 0,
  };

  let { reps, ease, intervalHours, lapses } = prev;

  if (rating === 1) {
    reps = 0;
    lapses += 1;
    intervalHours = 0.15;
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === 2) {
    reps += 1;
    intervalHours = reps === 1 ? 6 : Math.max(12, intervalHours * 1.25);
    ease = Math.max(1.4, ease - 0.1);
  } else if (rating === 3) {
    reps += 1;
    if (reps === 1) intervalHours = 20;
    else if (reps === 2) intervalHours = 48;
    else intervalHours = Math.min(240, intervalHours * ease);
  } else {
    reps += 1;
    if (reps === 1) intervalHours = 48;
    else intervalHours = Math.min(336, intervalHours * ease * 1.35);
    ease = Math.min(2.8, ease + 0.15);
  }

  return {
    ...store,
    [cardId]: {
      reps,
      ease,
      intervalHours,
      lapses,
      lastReview: now,
      dueAt: now + intervalHours * 3600 * 1000,
    },
  };
}

export function isCardDue(store, cardId) {
  const card = store?.[cardId];
  if (!card) return true;
  return Date.now() >= card.dueAt;
}
