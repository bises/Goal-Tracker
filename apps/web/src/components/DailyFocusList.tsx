import { ArrowRight, CalendarCheck, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useGoalContext } from '../contexts/GoalContext';
import { useTaskContext } from '../contexts/TaskContext';
import { TaskCard } from './TaskCard';

const filters = ['All', 'Open', 'Done'] as const;

export const DailyFocusList = () => {
  const { tasks, loading, error, refreshTasks } = useTaskContext();
  const { goals, refreshGoals } = useGoalContext();
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const visible = tasks
    .filter((t) => filter === 'All' || !!t.isCompleted === (filter === 'Done'))
    .sort(
      (a, b) =>
        Number(!!a.isCompleted) - Number(!!b.isCompleted) ||
        Number(!!b.isInProgress) - Number(!!a.isInProgress) ||
        (a.scheduledTime || '24:00').localeCompare(b.scheduledTime || '24:00')
    );

  return (
    <section className="surface">
      <div className="panel-heading">
        <h2>Today’s tasks</h2>
        <div className="segments" role="group" aria-label="Filter today’s tasks">
          {filters.map((option) => (
            <button key={option} aria-pressed={filter === option} onClick={() => setFilter(option)}>
              {option}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <div className="empty" role="alert">
          Couldn’t load tasks.
          <button className="text-primary" onClick={refreshTasks}>
            Retry
          </button>
        </div>
      ) : loading && !tasks.length ? (
        <p className="empty" role="status">
          Loading tasks…
        </p>
      ) : visible.length ? (
        visible.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            today
            availableGoals={goals}
            onTaskUpdated={() => {
              void refreshTasks();
              void refreshGoals();
            }}
          />
        ))
      ) : (
        <div className="empty">
          {tasks.length ? (
            <>
              <ListChecks />
              {filter === 'Done' ? 'No completed tasks yet.' : 'All caught up.'}
            </>
          ) : (
            <>
              <CalendarCheck />
              Your schedule is clear.<Link to="/planner">Open planner</Link>
            </>
          )}
        </div>
      )}
      <Link className="panel-footer" to="/tasks">
        View all tasks <ArrowRight size={16} />
      </Link>
    </section>
  );
};
