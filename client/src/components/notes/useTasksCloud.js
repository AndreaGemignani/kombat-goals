import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api.js';
import { monthRange } from './dateKey.js';

export function useTasksCloud(monthCursor, enabled) {
  const [owner, setOwner] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const refreshOwner = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await apiRequest('/tasks/profile');
      setOwner(res.owner || null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore di connessione');
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) void refreshOwner();
  }, [enabled, refreshOwner]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const { from, to } = monthRange(monthCursor);
    setLoading(true);
    try {
      const res = await apiRequest(
        `/tasks?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setTasks(res.tasks ?? []);
      setGoals(res.goals ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore di caricamento');
    } finally {
      setLoading(false);
    }
  }, [enabled, monthCursor]);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  // Keep in sync with replies coming from Telegram Kompai every 20s
  useEffect(() => {
    if (!enabled) return undefined;
    const t = setInterval(() => void refresh(), 20000);
    return () => clearInterval(t);
  }, [enabled, refresh]);

  const createTask = useCallback(async (date, title, dueTime) => {
    const res = await apiRequest('/tasks', {
      method: 'POST',
      body: { date, title, dueTime: dueTime || null },
    });
    setTasks((prev) => [...prev, res.task]);
  }, []);

  const setCompleted = useCallback(
    async (id, completed) => {
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, completed } : t)));
      try {
        await apiRequest(`/tasks/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { completed },
        });
      } catch {
        void refresh();
      }
    },
    [refresh]
  );

  const deleteTask = useCallback(
    async (id) => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      try {
        await apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        void refresh();
      }
    },
    [refresh]
  );

  const sendRecap = useCallback(async (date) => {
    await apiRequest('/tasks/recap', {
      method: 'POST',
      body: { date },
    });
  }, []);

  const unlinkTelegram = useCallback(async () => {
    const res = await apiRequest('/tasks/profile/unlink', {
      method: 'POST',
      body: {},
    });
    if (res?.owner) setOwner(res.owner);
    else await refreshOwner();
  }, [refreshOwner]);

  return {
    owner,
    tasks,
    goals,
    loading,
    error,
    refresh,
    refreshOwner,
    createTask,
    setCompleted,
    deleteTask,
    sendRecap,
    unlinkTelegram,
  };
}
