import React, { useCallback, useState } from 'react';
import { NoteEditor } from './NoteEditor.jsx';
import { EditorToolbar } from './EditorToolbar.jsx';
import { downloadNoteFile } from './noteExport.js';
import { applyRemoteContent, useSharedSync } from './useSharedSync.js';
import '../../styles/notes.css';

const THEME_KEY = 'kg.onlinenote.theme';

export default function SharedNoteView({ token }) {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [editor, setEditor] = useState(null);
  const [title, setTitle] = useState('');
  const [initial, setInitial] = useState(null);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {}
      return next;
    });
  };

  const onRemote = useCallback(
    (doc) => {
      setTitle(doc.title);
      if (initial === null) setInitial(doc.content);
      else applyRemoteContent(editor, doc.content);
    },
    [editor, initial]
  );

  const { status, markDirty } = useSharedSync({ token, editor, title, onRemote });

  const statusLabel = {
    loading: 'Caricamento…',
    synced: 'Salvato',
    saving: 'Salvataggio…',
    error: 'Errore di connessione',
    missing: '',
  }[status];

  if (status === 'missing') {
    return (
      <div className={`on-root on-theme-${theme} on-fullscreen`}>
        <div className="on-missing-box">
          <h2>Nota non disponibile</h2>
          <p>Il link non è valido oppure la condivisione è stata disattivata.</p>
          <a href="/" className="on-accent-btn">
            Vai all&apos;app
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className={`on-root on-theme-${theme} on-fullscreen`}>
      <header className="on-header">
        <div className="on-header-row">
          <span className="on-shared-pill">👥 Condivisa</span>
          <button type="button" className="on-icon-btn" onClick={toggleTheme} title="Cambia tema">
            {theme === 'dark' ? '☀' : '🌙'}
          </button>
          <a
            href={`/?lab=notes&copy=${encodeURIComponent(token)}`}
            className="on-btn-outline"
            style={{ textDecoration: 'none' }}
          >
            Copia nelle mie note
          </a>
          <span className="on-sep" />
          {editor && (
            <EditorToolbar
              editor={editor}
              onDownload={() =>
                downloadNoteFile(
                  {
                    id: token,
                    title,
                    contentJSON: editor.getJSON(),
                    preview: '',
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  },
                  editor.getHTML()
                )
              }
              onClear={() => {
                if (!window.confirm('Cancellare il contenuto per tutti?')) return;
                editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] });
              }}
            />
          )}
        </div>
      </header>

      <div className="on-scroll">
        <div className="on-page">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titolo della nota..."
            className="on-title-input"
          />
          {initial !== null && (
            <NoteEditor
              noteId={token}
              initialContent={initial}
              onChange={markDirty}
              onEditorReady={setEditor}
            />
          )}
          <p className="on-footer-status">
            {statusLabel} · Chiunque abbia il link può modificare questa nota
          </p>
        </div>
      </div>
    </div>
  );
}
