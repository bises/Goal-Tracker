import request from 'supertest';
import app from '../app';
import { prisma } from '../prisma';
import { ensureUser } from '../services/userService';

jest.mock('../middleware/auth', () => ({
  validateJWT: jest.fn((req, res, next) => {
    req.auth = {
      payload: {
        sub: 'auth0|test-user',
        email: 'test@example.com',
        scope: 'read:tasks write:tasks',
      },
    };
    next();
  }),
  requireAuth: jest.fn((req, res, next) => next()),
  requireScope: jest.requireActual('../middleware/auth').requireScope,
  getUserId: jest.fn(() => 'auth0|test-user'),
  getUserEmail: jest.fn(() => 'test@example.com'),
  getUserName: jest.fn(() => 'Test User'),
}));

jest.mock('../services/userService');
jest.mock('../services/goalProgressService', () => ({
  recalculateGoalProgress: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../prisma', () => {
  const mockTaskFunctions = {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  };

  const mockProgressFunctions = {
    create: jest.fn(),
  };

  const mockGoalTaskFunctions = {};

  return {
    prisma: {
      $transaction: jest.fn((callback) =>
        callback({
          taskChange: { create: jest.fn() },
          task: mockTaskFunctions,
          progress: mockProgressFunctions,
          goalTask: mockGoalTaskFunctions,
        })
      ),
      task: mockTaskFunctions,
      progress: mockProgressFunctions,
    },
  };
});

describe('Task Completion API (Idempotent set-completion & legacy complete)', () => {
  const mockUser = { id: 1, sub: 'auth0|test-user' };

  beforeEach(() => {
    jest.clearAllMocks();
    (ensureUser as jest.Mock).mockResolvedValue(mockUser);
  });

  describe('POST /api/tasks/:id/set-in-progress', () => {
    it('rejects invalid input and missing tasks', async () => {
      await request(app).post('/api/tasks/task-1/set-in-progress').send({ isInProgress: 'yes' }).expect(400);
      (prisma.task.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      (prisma.task.findFirst as jest.Mock).mockResolvedValue(null);
      await request(app).post('/api/tasks/task-1/set-in-progress').send({ isInProgress: true }).expect(404);
      expect(prisma.task.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'task-1', userId: 1, isCompleted: false } }));
    });
    it('sets progress on unfinished tasks and rejects completed tasks', async () => {
      (prisma.task.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
      (prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'task-1', isCompleted: false, isInProgress: true }).mockResolvedValueOnce({ id: 'task-1', isCompleted: true, isInProgress: false });
      const response = await request(app).post('/api/tasks/task-1/set-in-progress').send({ isInProgress: true }).expect(200);
      expect(response.body.isInProgress).toBe(true);
      await request(app).post('/api/tasks/task-1/set-in-progress').send({ isInProgress: true }).expect(409);
      expect(prisma.progress.create).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/tasks/:id/set-completion', () => {
    it('should reject non-boolean isCompleted with 400', async () => {
      await request(app)
        .post('/api/tasks/task-1/set-completion')
        .send({ isCompleted: 'yes' })
        .expect(400);

      await request(app)
        .post('/api/tasks/task-1/set-completion')
        .send({})
        .expect(400);
    });

    it('should return 404 if task not found or access denied', async () => {
      (prisma.task.findFirst as jest.Mock).mockResolvedValue(null);

      const res = await request(app)
        .post('/api/tasks/task-999/set-completion')
        .send({ isCompleted: true })
        .expect(404);

      expect(res.body.error).toMatch(/Task not found or access denied/i);
    });

    it('should be IDEMPOTENT: returning current state without update if already completed', async () => {
      const alreadyCompletedTask = {
        id: 'task-1',
        title: 'Already Done',
        isCompleted: true,
        userId: 1,
        goalTasks: [{ goalId: 'goal-1', taskId: 'task-1' }],
      };

      (prisma.task.findFirst as jest.Mock).mockResolvedValue(alreadyCompletedTask);
      (prisma.task.findUnique as jest.Mock).mockResolvedValue(alreadyCompletedTask);

      const res = await request(app)
        .post('/api/tasks/task-1/set-completion')
        .send({ isCompleted: true })
        .expect(200);

      expect(res.body.isCompleted).toBe(true);
      // In-transaction update and progress creation must NOT be called on retry
      expect(prisma.task.updateMany).not.toHaveBeenCalled();
      expect(prisma.progress.create).not.toHaveBeenCalled();
    });

    it('should update task and log progress when transitioning from incomplete to completed', async () => {
      const pendingTask = {
        id: 'task-1',
        title: 'Finish Feature',
        isCompleted: false,
        userId: 1,
        goalTasks: [{ goalId: 'goal-1', taskId: 'task-1' }],
      };

      const completedTask = {
        ...pendingTask,
        isCompleted: true,
      };

      (prisma.task.findFirst as jest.Mock).mockResolvedValue(pendingTask);
      (prisma.task.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.task.findUnique as jest.Mock).mockResolvedValue(completedTask);
      (prisma.progress.create as jest.Mock).mockResolvedValue({ id: 'prog-1' });

      const res = await request(app)
        .post('/api/tasks/task-1/set-completion')
        .send({ isCompleted: true })
        .expect(200);

      expect(res.body.isCompleted).toBe(true);
      expect(prisma.task.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'task-1', userId: 1, isCompleted: false },
          data: expect.objectContaining({ isCompleted: true }),
        })
      );
      expect(prisma.progress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          goalId: 'goal-1',
          value: 1,
        }),
      });
    });

    it('should avoid duplicate progress entries when concurrent request already updated count to 0', async () => {
      const pendingTask = {
        id: 'task-1',
        title: 'Finish Feature Concurrent',
        isCompleted: false,
        userId: 1,
        goalTasks: [{ goalId: 'goal-1', taskId: 'task-1' }],
      };

      const completedTask = {
        ...pendingTask,
        isCompleted: true,
      };

      (prisma.task.findFirst as jest.Mock).mockResolvedValue(pendingTask);
      // Another concurrent transaction already flipped isCompleted, so updateMany returns count: 0
      (prisma.task.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      (prisma.task.findUnique as jest.Mock).mockResolvedValue(completedTask);

      const res = await request(app)
        .post('/api/tasks/task-1/set-completion')
        .send({ isCompleted: true })
        .expect(200);

      expect(res.body.isCompleted).toBe(true);
      expect(prisma.task.updateMany).toHaveBeenCalled();
      // Must not create progress entry if update count was 0!
      expect(prisma.progress.create).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/tasks/:id/complete (Legacy Toggle Wrapper)', () => {
    it('should toggle an incomplete task to completed', async () => {
      const pendingTask = {
        id: 'task-1',
        title: 'Legacy Toggle',
        isCompleted: false,
        userId: 1,
        goalTasks: [],
      };

      const completedTask = { ...pendingTask, isCompleted: true };

      (prisma.task.findFirst as jest.Mock).mockResolvedValue(pendingTask);
      (prisma.task.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.task.findUnique as jest.Mock).mockResolvedValue(completedTask);

      const res = await request(app)
        .post('/api/tasks/task-1/complete')
        .expect(200);

      expect(res.body.isCompleted).toBe(true);
      expect(prisma.task.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ isCompleted: true }),
        })
      );
    });
  });
});
