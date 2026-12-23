import { ToastProvider } from '../../contexts/ToastContext';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taskApi } from '../../api';
import { TaskDetailsPage } from '../../pages/TaskDetailsPage';

vi.mock('../../api', () => ({ taskApi: { getTask: vi.fn() } }));
vi.mock('../../contexts/GoalContext', () => ({
  useGoalContext: () => ({ goals: [], fetchGoals: vi.fn(), refreshGoals: vi.fn() }),
}));
vi.mock('../../components/TaskEditSheet', () => ({
  TaskEditSheet: ({ task, isOpen }: { task: { title: string }; isOpen: boolean }) =>
    isOpen ? <div role="dialog">Editing {task.title}</div> : null,
}));

describe('Task details link', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('opens the specific task independently of task list filters', async () => {
    vi.mocked(taskApi.getTask).mockResolvedValue({
      id: 'task-42',
      title: 'Finished task',
      description: 'Read the notes',
      scheduledTime: '12:15',
      isCompleted: true,
      history: [
        {
          id: 1,
          operation: 'Created',
          actorKind: 'AGENT',
          agentName: 'Atlas',
          occurredAt: '2026-12-01',
        },
        {
          id: 2,
          operation: 'Completed',
          actorKind: 'AGENT',
          agentName: 'Nova',
          occurredAt: '2026-12-02',
        },
      ],
    } as never);
    render(
      <MemoryRouter initialEntries={['/tasks/task-42']}>
        <Routes>
          <Route
            path="/tasks/:taskId"
            element={
              <ToastProvider>
                <TaskDetailsPage />
              </ToastProvider>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { name: 'Finished task' })).toBeInTheDocument();
    expect(screen.getByText('Read the notes')).toBeVisible();
    expect(screen.getByText('12:15 PM')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit task' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Editing Finished task');
    expect(screen.getByText('Created by').parentElement).toHaveTextContent('Atlas on your behalf');
    expect(screen.getByText('Last updated by').parentElement).toHaveTextContent(
      'Nova on your behalf'
    );
    expect(screen.getByText('Change history (2)')).toBeInTheDocument();
    expect(taskApi.getTask).toHaveBeenCalledWith('task-42');
  });

  it('opens the history shortcut without covering it with the editor', async () => {
    vi.mocked(taskApi.getTask).mockResolvedValue({
      id: 'task-42',
      title: 'Task',
      history: [{ id: 1, operation: 'Edited', actorKind: 'UNVERIFIED', occurredAt: '2026-12-02' }],
    } as never);
    render(
      <MemoryRouter initialEntries={['/tasks/task-42#history']}>
        <Routes>
          <Route
            path="/tasks/:taskId"
            element={
              <ToastProvider>
                <TaskDetailsPage />
              </ToastProvider>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect((await screen.findByText('Change history (1)')).parentElement).toHaveAttribute('open');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Unknown (legacy task)')).toBeInTheDocument();
  });

  it('shows an error when the task is unavailable', async () => {
    vi.mocked(taskApi.getTask).mockRejectedValue(new Error('Task not found'));
    render(
      <MemoryRouter initialEntries={['/tasks/missing']}>
        <Routes>
          <Route
            path="/tasks/:taskId"
            element={
              <ToastProvider>
                <TaskDetailsPage />
              </ToastProvider>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Task not found');
    expect(screen.getByRole('link', { name: 'Back to tasks' })).toHaveAttribute('href', '/tasks');
  });
});
