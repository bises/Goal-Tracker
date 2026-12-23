import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DailyFocusList } from '../../components/DailyFocusList';
import { TodayProgressCard } from '../../components/TodayProgressCard';
import { GoalsProgress } from '../../components/GoalsProgress';
import { ToastProvider } from '../../contexts/ToastContext';

vi.mock('@auth0/auth0-react', () => ({ useAuth0: () => ({ user: { given_name: 'Alex' } }) }));
vi.mock('../../contexts/TaskContext', () => ({
  useTaskContext: () => ({
    tasks: [
      { id: '1', title: 'Done earlier', isCompleted: true },
      { id: '2', title: 'Later today', scheduledTime: '19:00' },
      { id: '3', title: 'Before lunch', scheduledTime: '11:00' },
      { id: '4', title: 'Already started', isInProgress: true },
      { id: '5', title: 'No time set' },
    ],
  }),
}));
vi.mock('../../contexts/GoalContext', () => ({
  useGoalContext: () => ({
    goals: [
      { id: 'a', title: 'Current goal', scope: 'STANDALONE', targetValue: 10, currentValue: 2 },
      { id: 'b', title: 'Finished goal', scope: 'WEEKLY', isMarkedComplete: true },
    ],
  }),
}));
afterEach(cleanup);

it('shows the full day with started work first and keeps progress independent of the filter', () => {
  render(
    <MemoryRouter>
      <ToastProvider>
        <TodayProgressCard />
        <DailyFocusList />
      </ToastProvider>
    </MemoryRouter>
  );
  expect(screen.getByText('20%')).toBeInTheDocument();
  expect(screen.getByText('1 in progress · 3 pending')).toBeInTheDocument();
  expect(
    screen.getAllByRole('article').map((row) => row.querySelector('strong')?.textContent)
  ).toEqual(['Already started', 'Before lunch', 'Later today', 'No time set', 'Done earlier']);
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(screen.queryByText('Done earlier')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('Done earlier')).toBeInTheDocument();
  expect(screen.getByText('1 of 5 tasks completed')).toBeInTheDocument();
});
it('includes standalone goals and excludes goals explicitly marked complete', () => {
  render(
    <MemoryRouter>
      <GoalsProgress />
    </MemoryRouter>
  );
  expect(screen.getByText('Current goal')).toBeInTheDocument();
  expect(screen.queryByText('Finished goal')).not.toBeInTheDocument();
  expect(screen.getByText('20%')).toBeInTheDocument();
});
