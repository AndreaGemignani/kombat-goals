import React, { useEffect, useRef, useState } from 'react';

function formatDate(ts) {
  const d = new Date(ts || Date.now());
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { day: '2-digit', month: 'short' });
}

export function NotesMenu({
  notes,
  activeId,
  onSelect,
  onCreate,
  onDelete,
  onTogglePin,
  onOpenBackupImport,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const active = notes.find((n) => n.id === activeId);
  const activeTitle = active?.title?.trim() || 'Senza titolo';

  return (
    <div className="on-dropdown-wrap" ref={wrapRef}>
      <button
        type="button"
        className="on-notes-trigger"
        onClick={() => setOpen((v) => !v)}
        title="Le tue note"
      >
        <span className="on-accent-icon">📓</span>
        <span className="on-notes-trigger-title">{activeTitle}</span>
        <span className="on-caret">▾</span>
      </button>

      {open && (
        <div className="on-dropdown on-notes-dropdown">
          <button
            type="button"
            className="on-dropdown-item strong"
            onClick={() => {
              setOpen(false);
              onCreate();
            }}
          >
            ＋ Nuova nota
          </button>
          {onOpenBackupImport && (
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                setOpen(false);
                onOpenBackupImport();
              }}
            >
              📥 Importa backup da OnlineNote
            </button>
          )}
          <div className="on-dropdown-sep" />
          <div className="on-dropdown-label">Le tue note ({notes.length})</div>
          <div className="on-notes-list">
            {notes.map((note) => {
              const title = note.title?.trim() || 'Senza titolo';
              return (
                <div
                  key={note.id}
                  className={`on-note-row ${note.id === activeId ? 'active' : ''}`}
                  onClick={() => {
                    onSelect(note.id);
                    setOpen(false);
                  }}
                >
                  <div className="on-note-row-main">
                    <div className="on-note-row-top">
                      {note.pinned && <span title="Fissata">📌</span>}
                      <span className="on-note-row-title">{title}</span>
                      <span className="on-note-row-date">{formatDate(note.updatedAt)}</span>
                    </div>
                    <div className="on-note-row-preview">{note.preview?.trim() || 'Vuota'}</div>
                  </div>
                  <button
                    type="button"
                    className="on-mini-action"
                    title={note.pinned ? 'Rimuovi dai fissati' : 'Fissa in alto'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin(note.id);
                    }}
                  >
                    {note.pinned ? '📍' : '📌'}
                  </button>
                  {notes.length > 1 && (
                    <button
                      type="button"
                      className="on-mini-action danger"
                      title="Elimina nota"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`Eliminare "${title}"?`)) onDelete(note.id);
                      }}
                    >
                      🗑
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
