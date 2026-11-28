import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ideaApi } from '../../api';
import type { IdeaDetail } from '../../ideaTypes';
import { IdeaDetailPage, IdeasPage } from '../../pages/IdeasPage';

vi.mock('../../api', () => ({
  ideaApi: {
    capture: vi.fn(),
    list: vi.fn(),
    get: vi.fn(),
    review: vi.fn(),
    append: vi.fn(),
    commit: vi.fn(),
  },
}));
vi.mock('../../contexts/GoalContext', () => ({
  useGoalContext: () => ({ goals: [], fetchGoals: vi.fn(), refreshGoals: vi.fn() }),
}));
vi.mock('../../contexts/TaskContext', () => ({
  useTaskContext: () => ({ refreshTasks: vi.fn() }),
}));

const idea: IdeaDetail = {
  id: 'the-idea',
  title: 'A quick idea',
  originalText: 'A quick idea',
  nextStep: 'Sketch it',
  status: 'INBOX',
  revision: 3,
  project: null,
  proposedGoalId: null,
  committedTaskId: null,
  committedTask: null,
  createdAt: '2026-11-28T14:00:00.000Z',
  updatedAt: '2026-11-28T14:00:00.000Z',
  updates: [],
  hasMore: false,
};

describe('Ideas UI', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(ideaApi.list).mockResolvedValue({ ideas: [], hasMore: false });
  });
  afterEach(cleanup);

  it('keeps the one-field draft and reuses its request ID after a lost response', async () => {
    vi.mocked(ideaApi.capture)
      .mockRejectedValueOnce(new Error('Connection dropped'))
      .mockResolvedValueOnce(idea);
    render(
      <MemoryRouter>
        <IdeasPage />
      </MemoryRouter>
    );
    const textbox = screen.getByRole('textbox', { name: 'What’s your idea?' });
    const save = screen.getByRole('button', { name: 'Save idea' });
    fireEvent.change(textbox, { target: { value: idea.originalText } });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection dropped');
    expect(textbox).toHaveValue(idea.originalText);
    fireEvent.click(save);
    expect(await screen.findByRole('link', { name: 'Open idea' })).toHaveAttribute(
      'href',
      '/ideas/the-idea'
    );
    const calls = vi.mocked(ideaApi.capture).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(calls[1]);
    expect(textbox).toHaveValue('');
  });

  it('submits a deliberate commitment with an explicit no-goal and unscheduled choice', async () => {
    const committed: IdeaDetail = {
      ...idea,
      status: 'COMMITTED',
      committedTask: { title: 'Sketch it' },
      committedTaskId: 'task-1',
      revision: 4,
    };
    vi.mocked(ideaApi.get).mockResolvedValueOnce(idea).mockResolvedValueOnce(committed);
    vi.mocked(ideaApi.commit).mockResolvedValueOnce(committed);
    render(
      <MemoryRouter initialEntries={['/ideas/the-idea']}>
        <Routes>
          <Route path="/ideas/:id" element={<IdeaDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole('textbox', { name: 'Task title' })).toHaveValue('Sketch it');
    expect(ideaApi.commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Commit and create task' }));
    expect(await screen.findByRole('link', { name: 'View tasks' })).toHaveAttribute(
      'href',
      '/tasks'
    );
    expect(ideaApi.commit).toHaveBeenCalledWith(idea.id, {
      title: 'Sketch it',
      goalId: null,
      scheduledDate: null,
      revision: idea.revision,
    });
  });
});
