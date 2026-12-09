import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api.js';

export async function callShared(body, { authenticated = false } = {}) {
  return apiRequest('/shared-notes', {
    method: 'POST',
    body,
    ...(authenticated ? {} : { token: null }),
  });
}

/** Keeps a note in sync with its shared copy: debounced push + 3s polling (last write wins). */
export function useSharedSync({ token, editor, title, onRemote }) {
  const [status, setStatus] = useState('loading');
  const version = useRef(0);
  const dirty = useRef(false);
  const timer = useRef(null);
  const syncedTitle = useRef(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const onRemoteRef = useRef(onRemote);
  onRemoteRef.current = onRemote;
  const editorRef = useRef(editor);
  editorRef.current = editor;

  const push = useCallback(async () => {
    const ed = editorRef.current;
    if (!token || !ed) return;
    setStatus('saving');
    try {
      const t = titleRef.current;
      const res = await callShared({
        action: 'update',
        token,
        title: t,
        content: ed.getJSON(),
      });
      version.current = res.version;
      syncedTitle.current = t;
      dirty.current = false;
      setStatus('synced');
    } catch (e) {
      setStatus(String(e?.message || e).includes('non trovata') ? 'missing' : 'error');
    }
  }, [token]);

  const markDirty = useCallback(() => {
    if (!token) return;
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(push, 700);
  }, [token, push]);

  const pull = useCallback(async () => {
    if (!token || dirty.current) return;
    try {
      const doc = await callShared({ action: 'get', token });
      if (dirty.current) return;
      if (doc.version > version.current) {
        version.current = doc.version;
        syncedTitle.current = doc.title;
        onRemoteRef.current(doc);
      }
      setStatus((s) => (s === 'saving' ? s : 'synced'));
    } catch (e) {
      setStatus(String(e?.message || e).includes('non trovata') ? 'missing' : 'error');
    }
  }, [token]);

  useEffect(() => {
    version.current = 0;
    dirty.current = false;
    syncedTitle.current = null;
    if (!token) return;
    setStatus('loading');
    pull();
    const id = setInterval(pull, 3000);
    return () => {
      clearInterval(id);
      clearTimeout(timer.current);
    };
  }, [token, pull]);

  useEffect(() => {
    if (syncedTitle.current === null || title === syncedTitle.current) return;
    markDirty();
  }, [title, markDirty]);

  return { status, markDirty };
}

export function applyRemoteContent(editor, content) {
  if (!editor) return;
  const { from, to } = editor.state.selection;
  editor.commands.setContent(content, { emitUpdate: false });
  const max = editor.state.doc.content.size;
  try {
    editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
  } catch {
    /* ignore */
  }
}
