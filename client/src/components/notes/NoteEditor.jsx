import React, { useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import { FontSizeMark } from './FontSizeMark.js';

export function NoteEditor({ noteId, initialContent, onChange, onEditorReady }) {
  const lastNoteId = useRef(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2] } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Highlight,
      FontSizeMark,
      Placeholder.configure({ placeholder: 'Inizia a scrivere...' }),
    ],
    content: initialContent ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    editorProps: {
      attributes: {
        class: 'on-prosemirror',
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange?.(ed.getJSON(), ed.getHTML(), ed.getText());
    },
  });

  useEffect(() => {
    if (editor) onEditorReady?.(editor);
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (!editor) return;
    if (lastNoteId.current === noteId) return;
    lastNoteId.current = noteId;
    editor.commands.setContent(
      initialContent ?? { type: 'doc', content: [{ type: 'paragraph' }] },
      { emitUpdate: false }
    );
  }, [noteId, initialContent, editor]);

  return (
    <div className="on-notebook-paper">
      <div className="on-notebook-inner">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
