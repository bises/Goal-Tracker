import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ideaApi } from '../../api';
import type { IdeaDetail } from '../../ideaTypes';
import { IdeaDetailPage, IdeasPage } from '../../pages/IdeasPage';

vi.mock('../../api', () => ({
  api: { fetchGoals: vi.fn() },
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
    vi.mocked(api.fetchGoals).mockResolvedValue([]);
  });
  afterEach(cleanup);

  it('keeps the capture draft and reuses its request ID after a lost response', async () => {
    vi.mocked(ideaApi.capture)
      .mockRejectedValueOnce(new Error('Connection dropped'))
      .mockResolvedValueOnce(idea);
    render(
      <MemoryRouter>
        <IdeasPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log new idea' }));
    const titleInput = screen.getByRole('textbox', { name: 'Title' });
    const textbox = screen.getByRole('textbox', { name: 'What’s your idea?' });
    const save = screen.getByRole('button', { name: 'Save idea' });
    fireEvent.change(titleInput, { target: { value: idea.title } });
    fireEvent.change(textbox, { target: { value: idea.originalText } });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection dropped');
    expect(titleInput).toHaveValue(idea.title);
    expect(textbox).toHaveValue(idea.originalText);
    fireEvent.click(save);
    expect(await screen.findByRole('link', { name: 'Open idea' })).toHaveAttribute(
      'href',
      '/ideas/the-idea'
    );
    const calls = vi.mocked(ideaApi.capture).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(calls[1]);
    expect(titleInput).toHaveValue('');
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
    expect(await screen.findByRole('link', { name: 'View task' })).toHaveAttribute(
      'href',
      '/tasks/task-1'
    );
    expect(ideaApi.commit).toHaveBeenCalledWith(idea.id, {
      title: 'Sketch it',
      goalId: null,
      scheduledDate: null,
      revision: idea.revision,
    });
    expect(api.fetchGoals).toHaveBeenCalledWith(true);
  });

  it('reloads a stale revision and keeps task choices for a deliberate retry', async () => {
    const fresh = { ...idea, revision: 4, nextStep: 'Sketch it with the new context' };
    const committed: IdeaDetail = {
      ...fresh,
      status: 'COMMITTED',
      revision: 5,
      committedTaskId: 'task-1',
      committedTask: { title: 'My task title' },
    };
    vi.mocked(ideaApi.get)
      .mockResolvedValueOnce(idea)
      .mockResolvedValueOnce(fresh)
      .mockResolvedValueOnce(committed);
    vi.mocked(ideaApi.commit)
      .mockRejectedValueOnce(new Error('This idea changed. Reload before committing.'))
      .mockResolvedValueOnce(committed);
    render(
      <MemoryRouter initialEntries={['/ideas/the-idea']}>
        <Routes>
          <Route path="/ideas/:id" element={<IdeaDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
    const title = await screen.findByRole('textbox', { name: 'Task title' });
    const date = screen.getByLabelText(/Scheduled date/);
    fireEvent.change(title, { target: { value: 'My task title' } });
    fireEvent.change(date, { target: { value: '2026-12-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Commit and create task' }));
    expect(await screen.findByRole('alert')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Reload idea' }));
    expect(
      await screen.findByText('Idea reloaded. Check your choices before saving.')
    ).toBeVisible();
    expect(title).toHaveValue('My task title');
    expect(date).toHaveValue('2026-12-04');
    fireEvent.click(screen.getByRole('button', { name: 'Commit and create task' }));
    expect(await screen.findByRole('link', { name: 'View task' })).toBeVisible();
    expect(ideaApi.commit).toHaveBeenLastCalledWith(idea.id, {
      title: 'My task title',
      goalId: null,
      scheduledDate: '2026-12-04',
      revision: 4,
    });
  });

  it('opens capture on request and pages through uncommitted ideas', async () => {
    vi.mocked(ideaApi.list).mockImplementation(async (_query, _status, page) =>
      page === 1 ? { ideas: [idea], hasMore: true } : { ideas: [{ ...idea, id: 'second', title: 'Another idea' }], hasMore: false }
    );
    render(<MemoryRouter><IdeasPage /></MemoryRouter>);
    expect(await screen.findByText('A quick idea')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ideaApi.list).toHaveBeenCalledWith('', 'UNCOMMITTED', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Another idea')).toBeVisible();
    expect(ideaApi.list).toHaveBeenLastCalledWith('', 'UNCOMMITTED', 2);
    fireEvent.click(screen.getByRole('button', { name: 'Log new idea' }));
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('preserves a deliberately selected status when searching', async () => {
    render(
      <MemoryRouter>
        <IdeasPage />
      </MemoryRouter>
    );
    await screen.findByText('No ideas match this view.');
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), {
      target: { value: 'LATER' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Search ideas' }), {
      target: { value: 'prototype' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByText('No ideas match this view.');
    expect(ideaApi.list).toHaveBeenLastCalledWith('prototype', 'LATER', 1);
  });
});
