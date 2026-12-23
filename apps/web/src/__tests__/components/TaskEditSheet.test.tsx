import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taskApi } from '../../api';
import { TaskEditSheet } from '../../components/TaskEditSheet';
import type { Goal, Task } from '../../types';

vi.mock('../../api', () => ({
  taskApi: { createTask: vi.fn(), updateTask: vi.fn(), linkGoal: vi.fn(), unlinkGoal: vi.fn() },
}));
vi.mock('vaul', () => ({
  Drawer: {
    Root: ({ children, open }: any) => (open ? <div>{children}</div> : null),
    Portal: ({ children }: any) => <div>{children}</div>,
    Overlay: () => null,
    Content: ({ children }: any) => <div>{children}</div>,
    Title: ({ children }: any) => <div>{children}</div>,
    Description: ({ children }: any) => <div>{children}</div>,
  },
}));

const goal = { id: 'goal-1', title: 'Goal tracker App' } as Goal;
const task = {
  id: 'task-1',
  title: 'Pilot',
  size: 1,
  isCompleted: false,
  createdAt: '',
  updatedAt: '',
  goalTasks: [{ goal: { id: 'goal-1', title: goal.title } }],
} as Task;

describe('task editor linked goals', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    vi.clearAllMocks();
    vi.mocked(taskApi.updateTask).mockResolvedValue(task);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('checks a goal returned by the task list and does not link it twice on save', async () => {
    const onClose = vi.fn();
    render(<TaskEditSheet isOpen onClose={onClose} task={task} availableGoals={[goal]} />);
    fireEvent.click(screen.getByText(/Link to Goals/));
    expect(screen.getByRole('checkbox', { name: goal.title })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(taskApi.linkGoal).not.toHaveBeenCalled();
    expect(taskApi.unlinkGoal).not.toHaveBeenCalled();
  });

  it('unlinks a previously linked goal when unchecked', async () => {
    render(<TaskEditSheet isOpen onClose={vi.fn()} task={task} availableGoals={[goal]} />);
    fireEvent.click(screen.getByText(/Link to Goals/));
    fireEvent.click(screen.getByRole('checkbox', { name: goal.title }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(taskApi.unlinkGoal).toHaveBeenCalledWith(task.id, goal.id));
    expect(taskApi.linkGoal).not.toHaveBeenCalled();
  });

  it('saves the selected planner slot when creating a task', async () => {
    render(<TaskEditSheet isOpen onClose={vi.fn()} initialDate="2027-01-08" initialTime="10:15" />);
    fireEvent.change(screen.getByLabelText('What do you need to do?'), {
      target: { value: 'New slot' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Task' }));
    await waitFor(() =>
      expect(taskApi.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          scheduledDate: '2027-01-08',
          scheduledTime: '10:15',
        })
      )
    );
  });

  it('can clear an existing schedule without resetting task weight', async () => {
    render(
      <TaskEditSheet
        isOpen
        onClose={vi.fn()}
        task={{ ...task, scheduledDate: '2027-01-08', scheduledTime: '10:15', size: 3 }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() =>
      expect(taskApi.updateTask).toHaveBeenCalledWith(
        task.id,
        expect.objectContaining({
          scheduledDate: null,
          scheduledTime: null,
          size: 3,
        })
      )
    );
  });
});
