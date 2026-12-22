import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { projectRequest } from '../../api';
import { ProjectsPage } from '../../pages/ProjectsPage';

vi.mock('../../api', () => ({ projectRequest: vi.fn() }));
Element.prototype.scrollIntoView = vi.fn();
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
  const manage = await screen.findByRole('button', { name: 'Manage links' });
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(manage);
  const picker = await screen.findByLabelText('Choose from existing tasks');
  fireEvent.keyDown(picker, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Check planner' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Link' })[2]);
  expect(await screen.findByRole('link', { name: 'Check planner' })).toHaveAttribute(
    'href',
    '/tasks/t'
  );
  expect(projectRequest).toHaveBeenCalledWith('/items/tasks/t', 'PUT', {
    previousProjectId: null,
    projectId: 'p',
  });
});

it('shows a load error without an empty state and recovers on reload', async () => {
  vi.mocked(projectRequest).mockReset();
  vi.mocked(projectRequest)
    .mockRejectedValueOnce(new Error('Unable to load projects'))
    .mockResolvedValueOnce([]);
  render(
    <MemoryRouter initialEntries={['/projects']}>
      <Routes>
        <Route path="/projects/:id?" element={<ProjectsPage />} />
      </Routes>
    </MemoryRouter>
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load projects');
  expect(screen.queryByText('No projects yet.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
  expect(await screen.findByText('No projects yet.')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('recaps the most recent dated completion and prioritizes started work', async () => {
  const project = { id: 'p', name: 'Trip', description: null };
  const tasks = [
    { id: 'a', title: 'Book hotel', isCompleted: true, completedAt: '2026-11-09T08:00:00Z' },
    { id: 'b', title: 'Book tickets', isCompleted: true, completedAt: '2026-12-01T08:00:00Z' },
    { id: 'c', title: 'Find tours' },
    { id: 'd', title: 'Pack bags', isInProgress: true },
  ];
  vi.mocked(projectRequest).mockImplementation(async (path) =>
    path === '' ? [project] : { ...project, ideas: [], goals: [], tasks }
  );
  render(
    <MemoryRouter initialEntries={['/projects/p']}>
      <Routes>
        <Route path="/projects/:id" element={<ProjectsPage />} />
      </Routes>
    </MemoryRouter>
  );
  expect(await screen.findByText('2 of 4 tasks completed')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Last completed: Book tickets' })).toHaveAttribute(
    'href',
    '/tasks/b#history'
  );
  expect(screen.getByRole('link', { name: 'Continue: Pack bags' })).toHaveAttribute(
    'href',
    '/tasks/d'
  );
  expect(screen.queryByRole('link', { name: 'Continue: Find tours' })).not.toBeInTheDocument();
});
