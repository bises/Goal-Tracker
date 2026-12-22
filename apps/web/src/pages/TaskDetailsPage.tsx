import { format } from 'date-fns';
import { ArrowLeft, CalendarDays, Clock3, Flag, Folder, Target, Timer } from 'lucide-react';
import { parseLocalDate, taskActorLabel } from '@goal-tracker/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { taskApi } from '../api';
import { TaskCard, formatTaskTime, formatDuration } from '../components/TaskCard';

import { Button } from '../components/ui/button';
import { useGoalContext } from '../contexts/GoalContext';
import type { Task } from '../types';

function TaskHistory({ history = [], expanded }: Pick<Task, 'history'> & { expanded: boolean }) {
  const creator = history.find((change) => change.operation === 'Created');
  const latest = history[history.length - 1];
  return (
    <section id="history" aria-label="Task attribution" className="surface p-4 space-y-2 text-sm">
      <p>
        <strong>Created by</strong> {creator ? taskActorLabel(creator) : 'Unknown (legacy task)'}
      </p>
      <p>
        <strong>Last updated by</strong>{' '}
        {latest && latest !== creator
          ? taskActorLabel(latest)
          : creator
            ? 'No updates yet'
            : 'Unknown'}
      </p>
      {history.length > 0 && (
        <details open={expanded}>
          <summary className="cursor-pointer font-medium">
            Change history ({history.length})
          </summary>
          <ol className="divide-y max-h-72 overflow-auto">
            {history
              .slice()
              .reverse()
              .map((change) => (
                <li key={change.id} className="py-2">
                  {change.operation} · {taskActorLabel(change)}
                  <time className="block text-muted-foreground" dateTime={change.occurredAt}>
                    {new Date(change.occurredAt).toLocaleString()}
                  </time>
                </li>
              ))}
          </ol>
        </details>
      )}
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
    taskApi
      .getTask(taskId)
      .then(
        (result) => {
          if (active) setTask(result);
        },
        (reason: unknown) => {
          if (active) setError(reason instanceof Error ? reason.message : 'Unable to load task.');
        }
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskId, refresh]);

  useEffect(() => {
    if (showHistory && task)
      document.getElementById('history')?.scrollIntoView?.({ block: 'nearest' });
  }, [task, showHistory]);

  return (
    <main className="max-w-4xl mx-auto space-y-6">
      <Link
        to="/tasks"
        className="inline-flex items-center gap-2 min-h-11 text-sm font-semibold hover:underline"
      >
        <ArrowLeft size={16} />
        Back to tasks
      </Link>
      {loading && <p role="status">Loading task…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <Button variant="outline" onClick={reload}>
            Retry
          </Button>
        </div>
      )}
      {task && (
        <>
          <TaskCard
            details
            task={task}
            availableGoals={goals}
            onTaskUpdated={() => {
              reload();
              void refreshGoals();
            }}
          />
          <section className="surface task-details" aria-label="Task details">
            {task.description && <p className="whitespace-pre-wrap">{task.description}</p>}
            <dl>
              <div>
                <dt>
                  <CalendarDays />
                  Scheduled
                </dt>
                <dd>
                  {task.scheduledDate
                    ? format(parseLocalDate(task.scheduledDate.split('T')[0]), 'MMM d, yyyy')
                    : 'Unscheduled'}
                </dd>
              </div>
              {task.scheduledTime && (
                <div>
                  <dt>
                    <Clock3 />
                    Time
                  </dt>
                  <dd>{formatTaskTime(task.scheduledTime)}</dd>
                </div>
              )}
              {!!task.estimatedDurationMinutes && (
                <div>
                  <dt>
                    <Timer />
                    Duration
                  </dt>
                  <dd>{formatDuration(task.estimatedDurationMinutes)}</dd>
                </div>
              )}
              {task.priority && (
                <div>
                  <dt>
                    <Flag />
                    Priority
                  </dt>
                  <dd className="capitalize">{task.priority.toLowerCase()}</dd>
                </div>
              )}
              {task.category && (
                <div>
                  <dt>
                    <Folder />
                    Category
                  </dt>
                  <dd className="capitalize">{task.category.toLowerCase()}</dd>
                </div>
              )}
              {task.estimatedCompletionDate && (
                <div>
                  <dt>
                    <CalendarDays />
                    Due date
                  </dt>
                  <dd>
                    {format(
                      parseLocalDate(task.estimatedCompletionDate.split('T')[0]),
                      'MMM d, yyyy'
                    )}
                  </dd>
                </div>
              )}
              {task.completedAt && (
                <div>
                  <dt>
                    <CalendarDays />
                    Completed
                  </dt>
                  <dd>{new Date(task.completedAt).toLocaleDateString()}</dd>
                </div>
              )}
              <div>
                <dt>
                  <Target />
                  Weight
                </dt>
                <dd>{task.size}</dd>
              </div>
            </dl>
            {task.customData && <p className="whitespace-pre-wrap">{task.customData}</p>}
            {task.parentTask?.id && (
              <Link to={'/tasks/' + task.parentTask.id}>Parent task · {task.parentTask.title}</Link>
            )}
            {!!task.goalTasks?.length && (
              <div>
                <h2>Linked goals</h2>
                {task.goalTasks.map(
                  ({ goal }) =>
                    goal?.id && (
                      <Link key={goal.id} to={'/goals/' + goal.id}>
                        {goal.title}
                      </Link>
                    )
                )}
              </div>
            )}
            {!!task.subTasks?.length && (
              <div>
                <h2>Subtasks</h2>
                {task.subTasks.map((child) => (
                  <Link key={child.id} to={'/tasks/' + child.id}>
                    {child.title} · {child.isCompleted ? 'Completed' : 'Open'}
                  </Link>
                ))}
              </div>
            )}
          </section>
          <TaskHistory history={task.history} expanded={showHistory} />
        </>
      )}
    </main>
  );
};
