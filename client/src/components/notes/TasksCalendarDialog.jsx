import React, { useMemo, useState } from 'react';
import { dateKey, longDate, monthGrid, hhmm } from './dateKey.js';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function TasksCalendarDialog({
  open,
  onClose,
  monthCursor,
  setMonthCursor,
  selectedDate,
  setSelectedDate,
  owner,
  tasks,
  createTask,
  setCompleted,
  deleteTask,
  sendRecap,
  refreshOwner,
  unlinkTelegram,
  onNotify,
}) {
  const [title, setTitle] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [busy, setBusy] = useState(false);

  const byDate = useMemo(() => {
    const map = new Map();
    for (const t of tasks) {
      const arr = map.get(t.task_date) ?? [];
      arr.push(t);
      map.set(t.task_date, arr);
    }
    return map;
  }, [tasks]);

  const days = useMemo(() => monthGrid(monthCursor), [monthCursor]);
  const dayTasks = byDate.get(selectedDate) ?? [];
  const todayKey = dateKey(new Date());

  if (!open) return null;

  const monthLabel = monthCursor.toLocaleDateString('it-IT', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta) =>
    setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + delta, 1));

  const handleAdd = async () => {
    const t = title.trim();
    if (!t) return;
    setBusy(true);
    try {
      await createTask(selectedDate, t, dueTime || null);
      setTitle('');
      setDueTime('');
    } catch (e) {
      onNotify?.({
        tone: 'red',
        title: 'Errore',
        body: e instanceof Error ? e.message : 'Impossibile aggiungere attività',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecap = async () => {
    setBusy(true);
    try {
      await sendRecap(selectedDate);
      onNotify?.({ tone: 'green', title: 'Riepilogo inviato', body: 'Controlla Kompai su Telegram!' });
    } catch (e) {
      onNotify?.({
        tone: 'red',
        title: 'Invio non riuscito',
        body: e instanceof Error ? e.message : 'Riprova',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="on-modal-backdrop" onClick={onClose}>
      <div className="on-modal on-modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="on-modal-header">
          <h3>📅 Attività giornaliere & Kompai</h3>
          <button type="button" className="on-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="on-cal-layout">
          {/* Monthly calendar */}
          <div className="on-cal-col">
            <div className="on-cal-nav">
              <button type="button" className="on-icon-btn" onClick={() => shiftMonth(-1)}>
                ‹
              </button>
              <span className="on-cal-month">{monthLabel}</span>
              <button type="button" className="on-icon-btn" onClick={() => shiftMonth(1)}>
                ›
              </button>
            </div>
            <div className="on-cal-weekdays">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="on-cal-grid">
              {days.map((d) => {
                const key = dateKey(d);
                const inMonth = d.getMonth() === monthCursor.getMonth();
                const list = byDate.get(key) ?? [];
                const done = list.filter((t) => t.completed).length;
                const allDone = list.length > 0 && done === list.length;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedDate(key)}
                    className={`on-cal-day ${inMonth ? '' : 'out'} ${key === todayKey ? 'today' : ''} ${
                      key === selectedDate ? 'selected' : ''
                    }`}
                  >
                    <span>{d.getDate()}</span>
                    {list.length > 0 && (
                      <span className={`on-cal-pill ${allDone ? 'done' : 'todo'}`}>
                        {done}/{list.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day tasks panel */}
          <div className="on-day-col">
            <div className="on-day-head">
              <h4 className="on-day-title">{longDate(selectedDate)}</h4>
              <button
                type="button"
                className="on-btn-outline"
                disabled={busy || !owner?.telegramLinked || dayTasks.length === 0}
                onClick={handleRecap}
                title={owner?.telegramLinked ? 'Invia il riepilogo su Telegram' : 'Collega prima Kompai'}
              >
                ✈ Riepilogo
              </button>
            </div>

            <div className="on-task-add-row">
              <input
                className="on-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAdd();
                }}
                placeholder="Nuova attività..."
              />
              <input
                type="time"
                className="on-input on-time-input"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
              />
              <button
                type="button"
                className="on-accent-btn"
                disabled={busy || !title.trim()}
                onClick={handleAdd}
                title="Aggiungi"
              >
                ＋
              </button>
            </div>

            <div className="on-task-list">
              {dayTasks.length === 0 ? (
                <div className="on-empty-tasks">Nessuna attività per questo giorno.</div>
              ) : (
                dayTasks.map((t) => (
                  <div key={t.id} className="on-task-row">
                    <input
                      type="checkbox"
                      checked={Boolean(t.completed)}
                      onChange={(e) => void setCompleted(t.id, e.target.checked)}
                    />
                    <span className={`on-task-title ${t.completed ? 'done' : ''}`}>{t.title}</span>
                    {t.due_time && <span className="on-time-badge">{hhmm(t.due_time)}</span>}
                    <button
                      type="button"
                      className="on-mini-action danger"
                      onClick={() => void deleteTask(t.id)}
                      title="Elimina"
                    >
                      🗑
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Kompai Telegram pairing */}
            <div className="on-tg-box">
              {owner?.telegramLinked ? (
                <div className="on-tg-linked">
                  <span className="on-tg-ok">
                    ✓ Kompai collegato{owner.telegramUsername ? ` (@${owner.telegramUsername})` : ''}
                  </span>
                  <button
                    type="button"
                    className="on-btn-ghost"
                    onClick={() => {
                      if (window.confirm('Scollegare Kompai da questo profilo?')) void unlinkTelegram();
                    }}
                  >
                    Scollega
                  </button>
                </div>
              ) : (
                <div className="on-tg-unlinked">
                  <p>
                    Collega il bot Telegram <strong>Kompai</strong> per creare promemoria in chat,
                    ricevere avvisi all'orario esatto e rispondere sì/no o rimandare.
                  </p>
                  <div className="on-tg-actions">
                    <button
                      type="button"
                      className="on-btn-outline"
                      disabled={!owner?.deepLink}
                      onClick={() => {
                        if (owner?.deepLink) window.open(owner.deepLink, '_blank', 'noopener,noreferrer');
                      }}
                    >
                      🔗 Collega Kompai
                    </button>
                    <button type="button" className="on-btn-ghost" onClick={() => void refreshOwner()}>
                      ↻ Aggiorna
                    </button>
                  </div>
                  {owner?.pairCode && (
                    <div className="on-tg-code">
                      Oppure invia al bot: <code>/start {owner.pairCode}</code>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
