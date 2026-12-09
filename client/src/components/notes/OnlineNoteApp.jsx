import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api.js';
import { dateKey } from './dateKey.js';
import { downloadNoteFile } from './noteExport.js';
import { importNotesFromFile, parseGeminoteBackupJson } from './noteImport.js';
import { NoteEditor } from './NoteEditor.jsx';
import { EditorToolbar } from './EditorToolbar.jsx';
import { NotesMenu } from './NotesMenu.jsx';
import { ShareDialog } from './ShareDialog.jsx';
import { TasksCalendarDialog } from './TasksCalendarDialog.jsx';
import { useNotesCloud } from './useNotesCloud.js';
import { useTasksCloud } from './useTasksCloud.js';
import { applyRemoteContent, callShared, useSharedSync } from './useSharedSync.js';
import '../../styles/notes.css';

const THEME_KEY = 'kg.onlinenote.theme';

export default function OnlineNoteApp({
  currentUser,
  onNotesUnlocked,
  onNotify,
}) {
  const [unlocked, setUnlocked] = useState(() => Boolean(currentUser?.notesUnlocked));
  const [checkingUnlock, setCheckingUnlock] = useState(!currentUser?.notesUnlocked);
  const [passwordInput, setPasswordInput] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Authoritative unlock check on mount
  useEffect(() => {
    let alive = true;
    apiRequest('/notes/status')
      .then((res) => {
        if (!alive) return;
        const isUnlocked = Boolean(res?.unlocked);
        setUnlocked(isUnlocked);
        if (isUnlocked && !currentUser?.notesUnlocked) {
          onNotesUnlocked?.();
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setCheckingUnlock(false);
      });
    return () => {
      alive = false;
    };
  }, [currentUser?.id]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {}
      return next;
    });
  };

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    if (!passwordInput.trim() || unlockBusy) return;
    setUnlockBusy(true);
    setUnlockError('');
    try {
      const res = await apiRequest('/notes/unlock', {
        method: 'POST',
        body: { password: passwordInput.trim() },
      });
      if (res?.unlocked) {
        setUnlocked(true);
        setPasswordInput('');
        onNotesUnlocked?.();
        onNotify?.({
          tone: 'green',
          title: '📓 ONLINENOTE ATTIVATO',
          body: 'Spazio personale creato! Ora puoi scrivere note e collegare il tuo Kompai su Telegram.',
        });
      }
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Parola di attivazione non corretta.');
    } finally {
      setUnlockBusy(false);
    }
  };

  // Notes & tasks hooks (strictly disabled until unlocked!)
  const {
    notes,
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
  } = useNotesCloud(currentUser?.id, unlocked);

  const [monthCursor, setMonthCursor] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const tasksApi = useTasksCloud(monthCursor, unlocked);

  const [editor, setEditor] = useState(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [tasksOpen, setTasksOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupText, setBackupText] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const fileInputRef = useRef(null);

  const todayKey = dateKey(new Date());
  const pendingToday =
    tasksApi.tasks.filter((t) => t.task_date === todayKey && !t.completed).length +
    (tasksApi.goals || []).filter((g) => g.task_date === todayKey && g.status === 'active').length;

  useEffect(() => {
    setTitleDraft(activeNote?.title ?? '');
  }, [activeNote?.id]);

  // Debounced title save
  useEffect(() => {
    if (!activeNote) return undefined;
    if (titleDraft === activeNote.title) return undefined;
    const t = setTimeout(() => {
      updateNote(activeNote.id, { title: titleDraft });
    }, 400);
    return () => clearTimeout(t);
  }, [titleDraft, activeNote, updateNote]);

  // Live link sharing sync
  const shareToken = activeNote?.share?.token ?? null;
  const onRemote = useCallback(
    (doc) => {
      if (!activeId) return;
      applyRemoteContent(editor, doc.content);
      setTitleDraft(doc.title);
      updateNote(activeId, {
        title: doc.title,
        contentJSON: doc.content,
        preview: (editor?.getText() ?? '').slice(0, 120),
      });
    },
    [activeId, editor, updateNote]
  );

  const { status: shareStatus, markDirty } = useSharedSync({
    token: shareToken,
    editor,
    title: titleDraft,
    onRemote,
  });

  const createShare = useCallback(async () => {
    if (!activeNote || !editor) return;
    const res = await callShared(
      { action: 'create', title: titleDraft, content: editor.getJSON() },
      { authenticated: true }
    );
    updateNote(
      activeNote.id,
      { share: { token: res.token, ownerSecret: res.ownerSecret } },
      { immediate: true }
    );
  }, [activeNote, editor, titleDraft, updateNote]);

  const createCopyLink = useCallback(async () => {
    if (!editor) throw new Error('Editor non pronto');
    const res = await callShared(
      { action: 'create', title: titleDraft, content: editor.getJSON(), snapshot: true },
      { authenticated: true }
    );
    return res.token;
  }, [editor, titleDraft]);

  const revokeShare = useCallback(async () => {
    if (!activeNote?.share) return;
    try {
      await callShared({ action: 'revoke', ...activeNote.share });
    } catch (e) {
      if (!String(e?.message || e).includes('non trovata')) throw e;
    }
    updateNote(activeNote.id, { share: undefined }, { immediate: true });
    onNotify?.({
      tone: 'cyan',
      title: 'Condivisione disattivata',
      body: 'La nota è di nuovo solo privata sul tuo profilo.',
    });
  }, [activeNote, updateNote, onNotify]);

  // Import a copy when opened via /?lab=notes&copy=<token> or /?copy=<token>
  const importedCopy = useRef(false);
  useEffect(() => {
    if (!unlocked || importedCopy.current) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('copy');
    if (!token) return;
    importedCopy.current = true;
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('copy');
      window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search);
    } catch {}
    callShared({ action: 'get', token })
      .then((doc) => createNote({ title: doc.title, contentJSON: doc.content, preview: '' }))
      .then(() =>
        onNotify?.({
          tone: 'green',
          title: 'Copia importata',
          body: 'Nota aggiunta al tuo spazio privato OnlineNote.',
        })
      )
      .catch(() =>
        onNotify?.({
          tone: 'red',
          title: 'Copia non disponibile',
          body: 'Il link non è più valido.',
        })
      );
  }, [unlocked, createNote, onNotify]);

  const handleEditorChange = useCallback(
    (json, _html, text) => {
      if (!activeId) return;
      updateNote(activeId, {
        contentJSON: json,
        preview: text.slice(0, 120),
      });
      markDirty();
    },
    [activeId, updateNote, markDirty]
  );

  const handleDownload = useCallback(() => {
    if (!activeNote || !editor) return;
    downloadNoteFile({ ...activeNote, title: titleDraft }, editor.getHTML());
    onNotify?.({ tone: 'cyan', title: 'Nota scaricata', body: 'File .html salvato sul dispositivo.' });
  }, [activeNote, editor, titleDraft, onNotify]);

  const handleFileChange = useCallback(
    async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      try {
        const allParsed = [];
        for (const file of files) {
          const list = await importNotesFromFile(file);
          allParsed.push(...list);
        }
        if (allParsed.length === 1) {
          const created = await createNote(allParsed[0]);
          onNotify?.({ tone: 'green', title: 'Nota importata', body: created.title || 'Senza titolo' });
        } else if (allParsed.length > 1) {
          const imported = await importBatchNotes(allParsed);
          onNotify?.({
            tone: 'green',
            title: 'Backup importato',
            body: `${imported.length} note salvate sul tuo profilo!`,
          });
        }
      } catch (err) {
        onNotify?.({
          tone: 'red',
          title: 'Errore importazione',
          body: err instanceof Error ? err.message : 'Impossibile leggere il file',
        });
      }
    },
    [createNote, importBatchNotes, onNotify]
  );

  const handleImportBackupJson = async () => {
    if (!backupText.trim() || backupBusy) return;
    setBackupBusy(true);
    try {
      const parsed = parseGeminoteBackupJson(backupText);
      if (parsed.length === 0) throw new Error('Nessuna nota valida trovata nel JSON.');
      const imported = await importBatchNotes(parsed);
      setBackupText('');
      setBackupOpen(false);
      onNotify?.({
        tone: 'green',
        title: 'Backup OnlineNote migrato!',
        body: `${imported.length} note importate nel tuo profilo cloud privato.`,
      });
    } catch (err) {
      onNotify?.({
        tone: 'red',
        title: 'JSON non valido',
        body: err instanceof Error ? err.message : 'Controlla il testo incollato.',
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleClear = useCallback(() => {
    if (!activeNote) return;
    if (!window.confirm('Vuoi davvero cancellare il contenuto di questa nota?')) return;
    clearActive();
    setTitleDraft('');
    editor?.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] });
  }, [activeNote, clearActive, editor]);

  // Ctrl/Cmd+S => download .html
  useEffect(() => {
    if (!unlocked) return undefined;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleDownload();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [unlocked, handleDownload]);

  // =========================================================================
  // LOCKED GATE (Controlled activation via NOTES_UNLOCK_PASSWORD on server)
  // =========================================================================
  if (checkingUnlock) {
    return (
      <div className="on-gate-wrap">
        <div className="font-arcade glow-cyan" style={{ fontSize: '0.62rem' }}>
          CARICAMENTO ONLINENOTE...
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="on-gate-wrap">
        <form className="on-gate-card arcade-panel arcade-panel-cyan" onSubmit={handleUnlockSubmit}>
          <div className="on-gate-icon">📓🔒</div>
          <h2 className="font-arcade glow-cyan" style={{ fontSize: '0.78rem', margin: '0 0 8px' }}>
            ATTIVA ONLINENOTE + KOMPAI
          </h2>
          <p className="on-gate-desc">
            Inserisci la parola di attivazione per creare il tuo quaderno privato multi-dispositivo,
            il calendario attività e il tuo collegamento personale al bot Telegram <strong>Kompai</strong>.
          </p>
          <input
            type="password"
            className="arcade-input"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="Parola di attivazione..."
            autoComplete="off"
            required
          />
          {unlockError && <div className="on-gate-err">⚠ {unlockError}</div>}
          <button type="submit" className="btn-arcade btn-green" disabled={unlockBusy || !passwordInput.trim()}>
            {unlockBusy ? 'VERIFICA...' : '🔓 ATTIVA SEZIONE'}
          </button>
        </form>
      </div>
    );
  }

  // =========================================================================
  // UNLOCKED FULL ONLINENOTE WORKSPACE
  // =========================================================================
  return (
    <div className={`on-root on-theme-${theme}`}>
      <header className="on-header">
        <div className="on-header-row">
          <NotesMenu
            notes={notes}
            activeId={activeId}
            onSelect={setActiveId}
            onCreate={() => void createNote()}
            onDelete={(id) => void deleteNote(id)}
            onTogglePin={togglePin}
            onOpenBackupImport={() => setBackupOpen(true)}
          />

          <button
            type="button"
            className="on-icon-btn on-cal-btn"
            onClick={() => setTasksOpen(true)}
            title="Attività giornaliere & Kompai"
          >
            <span>📅</span>
            {pendingToday > 0 && <span className="on-badge">{pendingToday}</span>}
          </button>

          <button
            type="button"
            className="on-icon-btn"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Passa a carta chiara' : 'Passa a blueprint scuro'}
          >
            {theme === 'dark' ? '☀' : '🌙'}
          </button>

          <span className="on-sep" />

          {activeNote && editor && (
            <EditorToolbar
              editor={editor}
              onOpen={() => fileInputRef.current?.click()}
              onDownload={handleDownload}
              onClear={handleClear}
              extra={
                <button
                  type="button"
                  className={`on-icon-btn ${shareToken ? 'active' : ''}`}
                  onClick={() => setShareOpen(true)}
                  title="Condividi tramite link"
                >
                  🔗
                </button>
              }
            />
          )}
        </div>
      </header>

      <div className="on-scroll">
        <div className="on-page">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder="Titolo della nota..."
            className="on-title-input"
          />
          {activeNote && (
            <NoteEditor
              noteId={activeNote.id}
              initialContent={activeNote.contentJSON}
              onChange={handleEditorChange}
              onEditorReady={setEditor}
            />
          )}
          <p className="on-footer-status">
            {shareToken
              ? `🔗 Nota condivisa tramite link · ${
                  shareStatus === 'saving'
                    ? 'Salvataggio…'
                    : shareStatus === 'error'
                      ? 'Errore di connessione'
                      : shareStatus === 'missing'
                        ? 'Link disattivato'
                        : 'Sincronizzata'
                }`
              : `🔒 Privata sul tuo profilo (@${currentUser?.username || 'account'}) · ${
                  syncState === 'saving'
                    ? 'Salvataggio cloud…'
                    : syncState === 'error'
                      ? 'Salvata in cache locale'
                      : 'Sincronizzata'
                }`}
          </p>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".html,.json"
        multiple
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        shareToken={shareToken}
        onCreate={createShare}
        onRevoke={revokeShare}
        onCreateCopy={createCopyLink}
        onNotify={onNotify}
      />

      <TasksCalendarDialog
        open={tasksOpen}
        onClose={() => setTasksOpen(false)}
        monthCursor={monthCursor}
        setMonthCursor={setMonthCursor}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
        owner={tasksApi.owner}
        tasks={tasksApi.tasks}
        goals={tasksApi.goals}
        createTask={tasksApi.createTask}
        setCompleted={tasksApi.setCompleted}
        deleteTask={tasksApi.deleteTask}
        sendRecap={tasksApi.sendRecap}
        refreshOwner={tasksApi.refreshOwner}
        unlinkTelegram={tasksApi.unlinkTelegram}
        onNotify={onNotify}
      />

      {backupOpen && (
        <div className="on-modal-backdrop" onClick={() => setBackupOpen(false)}>
          <div className="on-modal on-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="on-modal-header">
              <h3>📥 Importa backup da OnlineNote</h3>
              <button type="button" className="on-icon-btn" onClick={() => setBackupOpen(false)}>
                ✕
              </button>
            </div>
            <p className="on-modal-desc">
              Puoi importare più file <code>.html</code> / <code>.json</code> oppure incollare qui sotto
              il backup copiato dal vecchio OnlineNote con:
              <br />
              <code>copy(localStorage.getItem(&apos;geminote.notes&apos;))</code>
            </p>
            <div className="on-stack">
              <button
                type="button"
                className="on-btn-outline full"
                onClick={() => {
                  setBackupOpen(false);
                  fileInputRef.current?.click();
                }}
              >
                📂 Seleziona file .html / .json (anche multipli)
              </button>
              <textarea
                className="on-textarea"
                rows={5}
                value={backupText}
                onChange={(e) => setBackupText(e.target.value)}
                placeholder='Incolla qui il JSON di geminote.notes (es. [{"title":"...","contentJSON":{...}}])'
              />
              <button
                type="button"
                className="on-accent-btn full"
                disabled={backupBusy || !backupText.trim()}
                onClick={handleImportBackupJson}
              >
                {backupBusy ? 'Importazione…' : '☁ Importa nel mio profilo privato'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
