import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { taskApi } from '../../api';
import { TaskSessions } from '../../components/TaskSessions';

vi.mock('../../api', () => ({ taskApi: { sessions: vi.fn(), sessionAction: vi.fn() } }));

it('does not show an older response after the status filter changes', async () => {
  let resolveFirst!: (value: any) => void;
  vi.mocked(taskApi.sessions)
    .mockReturnValueOnce(new Promise(resolve => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ sessions: [{ id: '2', title: 'Archived', sessionId: 'two', platform: 'Codex', status: 'ARCHIVED', checkedAt: null, linkedAt: '2026-01-01T00:00:00Z', pinned: false }], hasMore: false });
  render(<TaskSessions taskId="task" />);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ARCHIVED' } });
  expect(await screen.findByText('Archived')).toBeInTheDocument();
  await act(async () => resolveFirst({ sessions: [{ id: '1', title: 'Stale', sessionId: 'one', platform: 'Codex', status: 'UNKNOWN', checkedAt: null, linkedAt: '2026-01-01T00:00:00Z', pinned: false }], hasMore: false }));
  expect(screen.queryByText('Stale')).not.toBeInTheDocument();
  expect(screen.getByText('Archived')).toBeInTheDocument();
});
