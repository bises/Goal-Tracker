import { ArrowRight, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useGoalContext } from '../contexts/GoalContext';
import { GoalCard } from './GoalCard';

export const GoalsProgress = () => {
  const { goals, loading, error, refreshGoals } = useGoalContext();
  const active = goals.filter((goal) => !goal.isMarkedComplete);
  return (
    <section className="surface">
      <div className="panel-heading">
        <h2>Active goals</h2>
        <Link to="/goals">
          View all <ArrowRight size={16} />
        </Link>
      </div>
      {error ? (
        <div className="empty" role="alert">
          Couldn’t load goals.
          <button className="text-primary" onClick={refreshGoals}>
            Retry
          </button>
        </div>
      ) : active.length ? (
        active
          .slice(0, 4)
          .map((goal) => (
            <GoalCard key={goal.id} goal={goal} variant="compact" onUpdate={refreshGoals} />
          ))
      ) : loading ? (
        <p className="empty" role="status">
          Loading goals…
        </p>
      ) : (
        <div className="empty">
          <Target />
          No active goals.<Link to="/goals">Manage goals</Link>
        </div>
      )}
    </section>
  );
};
