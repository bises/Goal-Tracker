import { useAuth0 } from '@auth0/auth0-react';
import { format } from 'date-fns';
import { CalendarDays } from 'lucide-react';
import { useTaskContext } from '../contexts/TaskContext';

export const TodayProgressCard = () => {
  const { tasks, loading, error } = useTaskContext();
  const { user } = useAuth0();
  const name = user?.given_name || user?.name?.trim().split(/\s+/)[0];
  const now = new Date();
  const period = now.getHours() < 12 ? 'morning' : now.getHours() < 18 ? 'afternoon' : 'evening';
  const done = tasks.filter((task) => task.isCompleted).length;
  const started = tasks.filter((task) => task.isInProgress && !task.isCompleted).length;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <section className="day-banner">
      <time dateTime={format(now, 'yyyy-MM-dd')}>
        <CalendarDays size={16} />
        {format(now, 'EEEE, MMMM d, yyyy')}
      </time>
      <h1>
        Good {period}
        {name && !name.includes('@') ? ', ' + name : ''}
      </h1>
      <div className="day-progress" aria-live="polite">
        {error ? (
          'Progress unavailable'
        ) : loading && !tasks.length ? (
          'Loading your day…'
        ) : (
          <>
            <div className="day-ring">
              <svg viewBox="0 0 72 72" aria-hidden>
                <circle cx="36" cy="36" r="32" stroke="var(--ring-track)" />
                <circle
                  cx="36"
                  cy="36"
                  r="32"
                  pathLength="100"
                  stroke="currentColor"
                  strokeDasharray={percent + ' 100'}
                  strokeLinecap={percent ? 'round' : 'butt'}
                />
              </svg>
              {percent}%
            </div>
            <div>
              <strong>
                {tasks.length
                  ? done + ' of ' + tasks.length + ' tasks completed'
                  : 'No tasks scheduled'}
              </strong>
              <p>
                {!tasks.length
                  ? 'Add a task to plan your day.'
                  : done === tasks.length
                    ? 'All done for today.'
                    : started + ' in progress · ' + (tasks.length - done - started) + ' pending'}
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
