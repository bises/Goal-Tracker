import { useAuth0 } from '@auth0/auth0-react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { setAuthTokenProvider } from './api';
import { getTodayString } from '@goal-tracker/shared';
import { ProtectedRoute } from './components/ProtectedRoute';
import { TaskEditSheet } from './components/TaskEditSheet';
import { TopNavBar } from './components/TopNavBar';
import { useGoalContext } from './contexts/GoalContext';
import { useTaskContext } from './contexts/TaskContext';
import { AchievementDashboardPage } from './pages/AchievementDashboardPage';
import { GoalDetailsPage } from './pages/GoalDetailsPage';
import { GoalsPage } from './pages/GoalsPage';
import { IdeaDetailPage, IdeasPage } from './pages/IdeasPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { PlannerPage } from './pages/PlannerPage';
import { TasksPage } from './pages/TasksPage';
import { TaskDetailsPage } from './pages/TaskDetailsPage';

function App() {
  const { isAuthenticated, getAccessTokenSilently, loginWithRedirect } = useAuth0();
  const { goals, fetchGoals, refreshGoals } = useGoalContext();
  const { refreshTasks } = useTaskContext();
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  const { pathname } = useLocation();
  const [taskVersion, setTaskVersion] = useState(0);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // Setup Auth0 token provider for API calls.
  // Per Auth0 docs: handle refresh token failures by redirecting to login.
  useLayoutEffect(() => {
    setAuthTokenProvider(async () => {
      try {
        const token = await getAccessTokenSilently();
        if (!token) {
          throw new Error('No access token available');
        }
        return token;
      } catch (e: unknown) {
        const err = e as { error?: string };
        if (
          err.error === 'login_required' ||
          err.error === 'consent_required' ||
          err.error === 'missing_refresh_token' ||
          err.error === 'invalid_grant'
        ) {
          await loginWithRedirect({ appState: { returnTo: window.location.pathname } });
        }
        throw e;
      }
    });
  }, [getAccessTokenSilently, loginWithRedirect]);

  useEffect(() => {
    if (isAuthenticated && isTaskModalOpen && goals.length === 0) {
      fetchGoals();
    }
  }, [isAuthenticated, isTaskModalOpen, fetchGoals, goals.length]);

  return (
    <div className="w-full">
      {isAuthenticated && <TopNavBar onAddClick={() => setIsTaskModalOpen(true)} />}
      <div className={isAuthenticated ? 'workspace' : undefined}>
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AchievementDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/goals"
            element={
              <ProtectedRoute>
                <GoalsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/goals/:goalId"
            element={
              <ProtectedRoute>
                <GoalDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tasks"
            element={
              <ProtectedRoute>
                <TasksPage taskVersion={taskVersion} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tasks/:taskId"
            element={
              <ProtectedRoute>
                <TaskDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/projects/:id?"
            element={
              <ProtectedRoute>
                <ProjectsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ideas"
            element={
              <ProtectedRoute>
                <IdeasPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ideas/:id"
            element={
              <ProtectedRoute>
                <IdeaDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/planner"
            element={
              <ProtectedRoute>
                <PlannerPage taskVersion={taskVersion} />
              </ProtectedRoute>
            }
          />
        </Routes>
      </div>

      {isAuthenticated && isTaskModalOpen && (
        <TaskEditSheet
          isOpen={isTaskModalOpen}
          initialDate={pathname === '/' ? getTodayString() : undefined}
          onClose={() => setIsTaskModalOpen(false)}
          onSave={() => {
            setTaskVersion((v) => v + 1);
            refreshTasks();
            refreshGoals();
            setIsTaskModalOpen(false);
          }}
          availableGoals={goals}
        />
      )}
    </div>
  );
}

export default App;
