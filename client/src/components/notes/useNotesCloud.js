import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api.js';

function emptyDoc() {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

function storageKey(userId) {
  return `kg.onlinenote.u_${userId}.notes`;
}

function activeStorageKey(userId) {
  return `kg.onlinenote.u_${userId}.activeId`;
}

export function clearLocalNotesCache(userId) {
  try {
    if (userId) {
      localStorage.removeItem(storageKey(userId));
      localStorage.removeItem(activeStorageKey(userId));
    }
  } catch {
    /* ignore */
  }
}

function loadCached(userId) {
  if (!userId) return { notes: [], activeId: null };
  try {
    const raw = localStorage.getItem(storageKey(userId));
    const notes = raw ? JSON.parse(raw) : [];
    const activeId = localStorage.getItem(activeStorageKey(userId));
    return { notes: Array.isArray(notes) ? notes : [], activeId };
  } catch {
    return { notes: [], activeId: null };
  }
}

export function useNotesCloud(userId, enabled) {
  const [notes, setNotes] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [syncState, setSyncState] = useState('idle'); // idle | loading | saving | synced | error
  const saveTimers = useRef(new Map());
  const pendingPatches = useRef(new Map());
  const notesRef = useRef(notes);
  notesRef.current = notes;

  // Initial load: instant local cache + authoritative cloud pull
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let alive = true;

    const cached = loadCached(userId);
    if (cached.notes.length > 0) {
      setNotes(cached.notes);
      setActiveId(
        cached.activeId && cached.notes.some((n) => n.id === cached.activeId)
          ? cached.activeId
          : cached.notes[0].id
      );
    }

    setSyncState('loading');
    apiRequest('/notes')
      .then(async (res) => {
        if (!alive) return;
        const list = Array.isArray(res?.notes) ? res.notes : [];
        if (list.length === 0) {
          // Bootstrap one fresh empty note on cloud for this user
          const createdRes = await apiRequest('/notes', {
            method: 'POST',
            body: { title: '', contentJSON: emptyDoc(), preview: '' },
          });
          if (!alive) return;
          const first = createdRes.note;
          setNotes([first]);
          setActiveId(first.id);
        } else {
          setNotes(list);
          setActiveId((prev) => {
            const pick = prev || cached.activeId;
            return pick && list.some((n) => n.id === pick) ? pick : list[0].id;
          });
        }
        setSyncState('synced');
      })
      .catch(() => {
        if (alive) setSyncState('error');
      });

    return () => {
      alive = false;
      for (const timer of saveTimers.current.values()) clearTimeout(timer);
      saveTimers.current.clear();
    };
  }, [userId, enabled]);

  // Persist user-scoped local cache
  useEffect(() => {
    if (!enabled || !userId || notes.length === 0) return;
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(notes));
    } catch {
      /* ignore quota */
    }
  }, [notes, userId, enabled]);

  useEffect(() => {
    if (!enabled || !userId || !activeId) return;
    try {
      localStorage.setItem(activeStorageKey(userId), activeId);
    } catch {
      /* ignore */
    }
  }, [activeId, userId, enabled]);

  const flushNoteSave = useCallback(async (id) => {
    const patch = pendingPatches.current.get(id);
    pendingPatches.current.delete(id);
    if (!patch) return;
    setSyncState('saving');
    try {
      await apiRequest(`/notes/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: patch,
      });
      setSyncState('synced');
    } catch {
      setSyncState('error');
    }
  }, []);

  const scheduleCloudSave = useCallback(
    (id, patch, immediate = false) => {
      const prev = pendingPatches.current.get(id) || {};
      pendingPatches.current.set(id, { ...prev, ...patch });
      const oldTimer = saveTimers.current.get(id);
      if (oldTimer) clearTimeout(oldTimer);
      if (immediate) {
        saveTimers.current.delete(id);
        void flushNoteSave(id);
      } else {
        saveTimers.current.set(
          id,
          setTimeout(() => {
            saveTimers.current.delete(id);
            void flushNoteSave(id);
          }, 550)
        );
      }
    },
    [flushNoteSave]
  );

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeId) ?? null,
    [notes, activeId]
  );

  const createNote = useCallback(async (seed = {}) => {
    setSyncState('saving');
    const res = await apiRequest('/notes', {
      method: 'POST',
      body: {
        title: seed.title ?? '',
        contentJSON: seed.contentJSON ?? emptyDoc(),
        preview: seed.preview ?? '',
        pinned: Boolean(seed.pinned),
        createdAt: seed.createdAt,
        updatedAt: seed.updatedAt,
        share: seed.share,
      },
    });
    const created = res.note;
    setNotes((arr) => [created, ...arr]);
    setActiveId(created.id);
    setSyncState('synced');
    return created;
  }, []);

  const importBatchNotes = useCallback(async (batch) => {
    setSyncState('saving');
    const res = await apiRequest('/notes/import-batch', {
      method: 'POST',
      body: { notes: batch },
    });
    const imported = Array.isArray(res?.notes) ? res.notes : [];
    if (imported.length > 0) {
      setNotes((arr) => [...imported, ...arr]);
      setActiveId(imported[0].id);
    }
    setSyncState('synced');
    return imported;
  }, []);

  const updateNote = useCallback(
    (id, patch, opts = {}) => {
      const now = Date.now();
      setNotes((arr) =>
        arr.map((n) => {
          if (n.id !== id) return n;
          const next = { ...n, ...patch, updatedAt: now };
          if ('share' in patch && patch.share === undefined) {
            delete next.share;
          }
          return next;
        })
      );
      const apiPatch = { ...patch };
      if ('share' in patch && patch.share === undefined) {
        apiPatch.share = null;
      }
      scheduleCloudSave(id, apiPatch, Boolean(opts.immediate));
    },
    [scheduleCloudSave]
  );

  const deleteNote = useCallback(
    async (id) => {
      const oldTimer = saveTimers.current.get(id);
      if (oldTimer) clearTimeout(oldTimer);
      saveTimers.current.delete(id);
      pendingPatches.current.delete(id);

      setSyncState('saving');
      try {
        await apiRequest(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        setSyncState('error');
        return;
      }

      const remaining = notesRef.current.filter((n) => n.id !== id);
      if (remaining.length === 0) {
        const freshRes = await apiRequest('/notes', {
          method: 'POST',
          body: { title: '', contentJSON: emptyDoc(), preview: '' },
        });
        setNotes([freshRes.note]);
        setActiveId(freshRes.note.id);
      } else {
        setNotes(remaining);
        if (id === activeId) setActiveId(remaining[0].id);
      }
      setSyncState('synced');
    },
    [activeId]
  );

  const clearActive = useCallback(() => {
    if (!activeId) return;
    updateNote(activeId, { title: '', contentJSON: emptyDoc(), preview: '' }, { immediate: true });
  }, [activeId, updateNote]);

  const togglePin = useCallback(
    (id) => {
      const target = notesRef.current.find((n) => n.id === id);
      if (!target) return;
      updateNote(id, { pinned: !target.pinned }, { immediate: true });
    },
    [updateNote]
  );

  const sortedNotes = useMemo(
    () =>
      [...notes].sort((a, b) => {
        const p = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (p !== 0) return p;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      }),
    [notes]
  );

  return {
    notes: sortedNotes,
    activeNote,
    activeId,
    setActiveId,
    syncState,
    createNote,
    importBatchNotes,
    updateNote,
    deleteNote,
    clearActive,
    togglePin,
  };
}
