import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { taskApi, type TaskSession } from '../api';

export function TaskSessions({ taskId }: { taskId: string }) {
  const [sessions, setSessions] = useState<TaskSession[]>([]);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [before, setBefore] = useState('');
  const requestNumber = useRef(0);
  const load = useCallback(async () => {
    const request = ++requestNumber.current;
    try {
      const result = await taskApi.sessions(taskId, page, status);
      if (request !== requestNumber.current) return;
      setSessions(result.sessions); setMore(result.hasMore); setError('');
    } catch (e) {
      if (request === requestNumber.current) setError(e instanceof Error ? e.message : 'Unable to load sessions');
    }
  }, [taskId, page, status]);
  const currentLoad = useRef(load);
  currentLoad.current = load;
  useEffect(() => { setSessions([]); setMore(false); void load(); return () => { requestNumber.current++; }; }, [load]);
  const act = async (suffix: string, method: string, body?: object) => {
    try { await taskApi.sessionAction(taskId, suffix, method, body); await currentLoad.current(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'Session operation failed'); return false; }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await act('', 'POST', { title, platform, sessionId })) { setTitle(''); setPlatform(''); setSessionId(''); setPage(1); }
  };
  return <section className="space-y-3" aria-label="Associated sessions">
    <h2 className="text-xl font-semibold">Associated sessions</h2>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={add} className="flex flex-wrap gap-2">
      <input aria-label="Session title" placeholder="Title" value={title} onChange={e => setTitle(e.target.value)} required maxLength={255} />
      <input aria-label="Session platform" placeholder="Platform" value={platform} onChange={e => setPlatform(e.target.value)} required maxLength={100} />
      <input aria-label="Session ID" placeholder="Session ID" value={sessionId} onChange={e => setSessionId(e.target.value)} required maxLength={500} />
      <button type="submit">Save session</button>
    </form>
    <label>Status <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All</option>{['UNKNOWN', 'ACTIVE', 'ARCHIVED', 'DELETED'].map(s => <option key={s}>{s}</option>)}</select></label>
    <ul>{sessions.map(s => <li key={s.id} className="py-2 border-b">
      <strong>{s.title}</strong> — {s.platform} — {s.sessionId} — {s.status} {s.checkedAt ? `(checked ${new Date(s.checkedAt).toLocaleString()})` : '(not checked)'} — linked {new Date(s.linkedAt).toLocaleDateString()}
      <button onClick={() => void act(`/${s.id}`, 'PATCH', { pinned: !s.pinned })}>{s.pinned ? 'Unpin' : 'Pin'}</button>{' '}
      <button onClick={() => { if (window.confirm('Remove this session association?')) void act(`/${s.id}`, 'DELETE'); }}>Remove</button>
    </li>)}</ul>
    <div><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button> Page {page} <button disabled={!more} onClick={() => setPage(page + 1)}>Next</button></div>
    <label>Remove unpinned links before <input type="date" value={before} onChange={e => setBefore(e.target.value)} /></label>{' '}
    <button disabled={!before} onClick={() => { if (window.confirm('Permanently remove unpinned links before this date?')) void act('/cleanup', 'POST', { before: new Date(`${before}T00:00:00Z`).toISOString(), confirm: true }); }}>Clean up</button>
  </section>;
}
