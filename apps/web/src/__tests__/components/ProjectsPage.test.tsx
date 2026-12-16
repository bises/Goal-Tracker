import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { projectRequest } from '../../api';
import { ProjectsPage } from '../../pages/ProjectsPage';

vi.mock('../../api', () => ({ projectRequest: vi.fn() }));
afterEach(cleanup);

it('opens a newly created project and links an existing task from its detail page', async () => {
  const project = { id: 'p', name: 'Goal Tracker', description: null };
  let linked = false;
  vi.mocked(projectRequest).mockImplementation(async (path, method) => {
    const task = { id: 't', title: 'Check planner', projectId: linked ? 'p' : null };
    if (method === 'POST') return project;
    if (method === 'PUT') {
      linked = true;
      return { projectId: 'p' };
    }
    if (path === '') return [project];
    if (path === '/items') return { ideas: [], goals: [], tasks: [task] };
    return { ...project, ideas: [], goals: [], tasks: linked ? [task] : [] };
  });
  render(
    <MemoryRouter initialEntries={['/projects']}>
      <Routes>
        <Route path="/projects/:id?" element={<ProjectsPage />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole('button', { name: 'New project' }));
  fireEvent.change(await screen.findByLabelText('Project name'), {
    target: { value: 'Goal Tracker' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  const picker = await screen.findByLabelText('Choose from existing tasks');
  fireEvent.change(picker, { target: { value: 't' } });
  fireEvent.submit(picker.closest('form')!);
  expect(await screen.findByRole('link', { name: 'Check planner' })).toHaveAttribute(
    'href',
    '/tasks/t'
  );
  expect(projectRequest).toHaveBeenCalledWith('/items/tasks/t', 'PUT', {
    previousProjectId: null,
    projectId: 'p',
  });
});
