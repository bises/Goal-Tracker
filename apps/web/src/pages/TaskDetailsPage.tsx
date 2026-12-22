import { taskActorLabel } from '@goal-tracker/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { taskApi } from '../api';
import { TaskCard } from '../components/TaskCard';
import { TaskEditSheet } from '../components/TaskEditSheet';
import { Button } from '../components/ui/button';
import { useGoalContext } from '../contexts/GoalContext';
import type { Task } from '../types';

function TaskHistory({ history = [], expanded }: Pick<Task, 'history'> & { expanded: boolean }) {
  const creator = history.find(change => change.operation === 'Created');
  const latest = history[history.length - 1];
  return (
    <section id="history" aria-label="Task attribution" className="rounded-lg border p-4 space-y-2 text-sm">
      <p><strong>Created by</strong> {creator ? taskActorLabel(creator) : 'Unknown (legacy task)'}</p>
      <p><strong>Last updated by</strong> {latest && latest !== creator ? taskActorLabel(latest) :
        creator ? 'No updates yet' : 'Unknown'}</p>
      {history.length > 0 && <details open={expanded}>
        <summary className="cursor-pointer font-medium">Change history ({history.length})</summary>
        <ol className="divide-y max-h-72 overflow-auto">
          {history.slice().reverse().map(change => (
            <li key={change.id} className="py-2">
              {change.operation} · {taskActorLabel(change)}
              <time className="block text-muted-foreground" dateTime={change.occurredAt}>
                {new Date(change.occurredAt).toLocaleString()}
              </time>
            </li>
          ))}
        </ol>
      </details>}
    </section>
  );
}

export const TaskDetailsPage = () => {
  const { taskId } = useParams();
  const { goals, fetchGoals, refreshGoals } = useGoalContext();
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const showHistory = useLocation().hash === '#history';
  const [editorOpen, setEditorOpen] = useState(!showHistory);
  const [refresh, setRefresh] = useState(0);
  const reload = useCallback(() => setRefresh((value) => value + 1), []);

  useEffect(() => {
    void fetchGoals();
  }, [fetchGoals]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setTask(null);
    if (!taskId) {
      setLoading(false);
      setError('Task not found.');
      return;
    }
    taskApi.getTask(taskId).then(
      (result) => { if (active) setTask(result); },
      (reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load task.'); }
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [taskId, refresh]);

  return (
    <main className="max-w-4xl mx-auto space-y-6 pt-6">
      <Link to="/tasks" className="font-medium text-primary underline">Back to tasks</Link>
      {loading && <p role="status">Loading task…</p>}
      {error && <div role="alert"><p>{error}</p><Button variant="outline" onClick={reload}>Retry</Button></div>}
      {task && <>
        <h1 className="text-3xl font-bold font-display">Task details</h1>
        <TaskCard task={task} availableGoals={goals} onTaskUpdated={reload} />
        <TaskHistory history={task.history} expanded={showHistory} />
        <TaskEditSheet
          isOpen={editorOpen}
          onClose={() => setEditorOpen(false)}
          task={task}
          availableGoals={goals}
          onSave={() => { reload(); void refreshGoals(); }}
        />
      </>}
    </main>
  );
};
