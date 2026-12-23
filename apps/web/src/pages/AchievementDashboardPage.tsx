import { useEffect, useState } from 'react';
import { getTodayString } from '@goal-tracker/shared';
import { ArrowRight, FolderClosed } from 'lucide-react';
import { Link } from 'react-router-dom';
import { projectRequest } from '../api';
import { DailyFocusList } from '../components/DailyFocusList';
import { GoalsProgress } from '../components/GoalsProgress';
import { TodayProgressCard } from '../components/TodayProgressCard';
import { useGoalContext } from '../contexts/GoalContext';
import { useTaskContext } from '../contexts/TaskContext';

function ProjectLinks() {
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let active = true;
    projectRequest<typeof projects>('')
      .then((list) => {
        if (active) setProjects(list);
      })
      .catch(() => {
        /* Projects remain accessible from navigation. */
      });
    return () => {
      active = false;
    };
  }, []);
  if (!projects.length) return null;
  return (
    <section className="surface">
      <div className="panel-heading">
        <h2>Projects</h2>
        <Link to="/projects">
          View all <ArrowRight size={16} />
        </Link>
      </div>
      {projects.slice(0, 4).map((p) => (
        <Link className="project-shortcut" key={p.id} to={'/projects/' + p.id}>
          <FolderClosed size={19} />
          {p.name}
        </Link>
      ))}
    </section>
  );
}

export const AchievementDashboardPage = () => {
  const { refreshGoals } = useGoalContext();
  const { refreshTasks } = useTaskContext();
  const [today, setToday] = useState(getTodayString);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(getTodayString()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    void refreshGoals();
    void refreshTasks();
  }, [today, refreshGoals, refreshTasks]);

  return (
    <main className="overview">
      <TodayProgressCard />
      <div className="overview-grid">
        <DailyFocusList />
        <div className="overview-side">
          <GoalsProgress />
          <ProjectLinks />
        </div>
      </div>
    </main>
  );
};
