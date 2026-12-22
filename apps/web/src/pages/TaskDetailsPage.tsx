import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { taskApi } from '../api';
import { TaskCard } from '../components/TaskCard';
import { TaskEditSheet } from '../components/TaskEditSheet';
import { TaskSessions } from '../components/TaskSessions';
import { Button } from '../components/ui/button';
import { useGoalContext } from '../contexts/GoalContext';
import type { Task } from '../types';

export const TaskDetailsPage = () => {
  const { taskId } = useParams();
  const { goals, fetchGoals, refreshGoals } = useGoalContext();
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editorOpen, setEditorOpen] = useState(true);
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
        <TaskSessions taskId={task.id} />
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
