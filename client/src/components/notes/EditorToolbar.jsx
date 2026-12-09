import React, { useEffect, useRef, useState } from 'react';

/** Sets every checklist item in the document to checked/unchecked in one undoable step. */
export function setAllChecks(editor, checked) {
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    if (node.type.name === 'taskItem' && node.attrs.checked !== checked) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked });
    }
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

export function EditorToolbar({ editor, onOpen, onDownload, onClear, extra }) {
  const [openMenu, setOpenMenu] = useState(null); // 'size' | 'list' | null
  const [, setTick] = useState(0);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!editor) return undefined;
    const rerender = () => setTick((n) => n + 1);
    editor.on('selectionUpdate', rerender);
    editor.on('transaction', rerender);
    return () => {
      editor.off('selectionUpdate', rerender);
      editor.off('transaction', rerender);
    };
  }, [editor]);

  useEffect(() => {
    if (!openMenu) return undefined;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [openMenu]);

  if (!editor) return null;

  const listActive =
    editor.isActive('bulletList') || editor.isActive('orderedList') || editor.isActive('taskList');

  return (
    <div className="on-toolbar" ref={wrapRef}>
      <div className="on-tb-group">
        <button
          type="button"
          className="on-icon-btn"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          title="Annulla (Ctrl+Z)"
        >
          ↶
        </button>
        <button
          type="button"
          className="on-icon-btn"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          title="Ripeti (Ctrl+Shift+Z)"
        >
          ↷
        </button>
      </div>

      <span className="on-sep" />

      <div className="on-dropdown-wrap">
        <button
          type="button"
          className={`on-icon-btn ${openMenu === 'size' ? 'active' : ''}`}
          onClick={() => setOpenMenu((m) => (m === 'size' ? null : 'size'))}
          title="Dimensione testo"
        >
          T▾
        </button>
        {openMenu === 'size' && (
          <div className="on-dropdown">
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                editor.chain().focus().setFontSize('small').run();
                setOpenMenu(null);
              }}
            >
              <span style={{ fontSize: 13 }}>Piccolo</span>
            </button>
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                editor.chain().focus().setFontSize('medium').run();
                setOpenMenu(null);
              }}
            >
              <span style={{ fontSize: 15 }}>Medio</span>
            </button>
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                editor.chain().focus().setFontSize('large').run();
                setOpenMenu(null);
              }}
            >
              <span style={{ fontSize: 18 }}>Grande</span>
            </button>
            <button
              type="button"
              className="on-dropdown-item muted"
              onClick={() => {
                editor.chain().focus().unsetFontSize().run();
                setOpenMenu(null);
              }}
            >
              Default
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        className={`on-icon-btn ${editor.isActive('heading', { level: 1 }) ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        title="Titolo grande"
      >
        H1
      </button>
      <button
        type="button"
        className={`on-icon-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        title="Sottotitolo"
      >
        H2
      </button>

      <span className="on-sep" />

      <button
        type="button"
        className={`on-icon-btn ${editor.isActive('bold') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="Grassetto (Ctrl+B)"
      >
        <strong>B</strong>
      </button>
      <button
        type="button"
        className={`on-icon-btn ${editor.isActive('italic') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="Corsivo (Ctrl+I)"
      >
        <em>I</em>
      </button>
      <button
        type="button"
        className={`on-icon-btn ${editor.isActive('highlight') ? 'active' : ''}`}
        onClick={() => editor.chain().focus().toggleHighlight().run()}
        title="Evidenzia"
      >
        🖍
      </button>

      <span className="on-sep" />

      <div className="on-dropdown-wrap">
        <button
          type="button"
          className={`on-icon-btn ${listActive || openMenu === 'list' ? 'active' : ''}`}
          onClick={() => setOpenMenu((m) => (m === 'list' ? null : 'list'))}
          title="Elenchi e Checklist"
        >
          ☑▾
        </button>
        {openMenu === 'list' && (
          <div className="on-dropdown" style={{ minWidth: 185 }}>
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                editor.chain().focus().toggleBulletList().run();
                setOpenMenu(null);
              }}
            >
              • Elenco puntato
            </button>
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                editor.chain().focus().toggleOrderedList().run();
                setOpenMenu(null);
              }}
            >
              1. Elenco numerato
            </button>
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                editor.chain().focus().toggleTaskList().run();
                setOpenMenu(null);
              }}
            >
              ☑ Checklist
            </button>
            <div className="on-dropdown-sep" />
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                setAllChecks(editor, true);
                setOpenMenu(null);
              }}
            >
              ✅ Spunta tutte
            </button>
            <button
              type="button"
              className="on-dropdown-item"
              onClick={() => {
                setAllChecks(editor, false);
                setOpenMenu(null);
              }}
            >
              ☐ Togli tutte le spunte
            </button>
          </div>
        )}
      </div>

      <div className="on-spacer" />

      {extra}
      {onOpen && (
        <button type="button" className="on-icon-btn" onClick={onOpen} title="Importa file (.html / .json)">
          📂
        </button>
      )}
      <button type="button" className="on-icon-btn danger" onClick={onClear} title="Pulisci nota">
        🗑
      </button>
      <button type="button" className="on-accent-btn" onClick={onDownload} title="Scarica nota (.html)">
        ⬇ <span className="on-hide-xs">Scarica</span>
      </button>
    </div>
  );
}
