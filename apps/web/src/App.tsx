import { useAuth0 } from '@auth0/auth0-react';
import { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { setAuthTokenProvider } from './api';
import { BottomNav } from './components/BottomNav';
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

  // Setup Auth0 token provider for API calls.
  // Per Auth0 docs: handle refresh token failures by redirecting to login.
  useEffect(() => {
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
      {isAuthenticated && <TopNavBar />}

      <div
        className="max-w-6xl mx-auto px-4 sm:px-6 md:px-8 py-4 sm:py-6 md:py-8 w-full"
        style={{
          paddingTop: isAuthenticated ? '5rem' : undefined,
          paddingBottom: isAuthenticated ? '5rem' : undefined,
        }}
      >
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
                <TasksPage />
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
          <Route path="/projects/:id?" element={<ProtectedRoute><ProjectsPage /></ProtectedRoute>} />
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
                <PlannerPage />
              </ProtectedRoute>
            }
          />
        </Routes>
      </div>

      {isAuthenticated && isTaskModalOpen && (
        <TaskEditSheet
          isOpen={isTaskModalOpen}
          onClose={() => setIsTaskModalOpen(false)}
          onSave={() => {
            refreshTasks();
            refreshGoals();
            setIsTaskModalOpen(false);
          }}
          availableGoals={goals}
        />
      )}

      {isAuthenticated && <BottomNav onAddClick={() => setIsTaskModalOpen(true)} />}
    </div>
  );
}

export default App;
