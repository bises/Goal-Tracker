import request from 'supertest';
import app from '../app';
import { prisma } from '../prisma';
import { ensureUser } from '../services/userService';

let mockScope = 'read:tasks write:tasks';
jest.mock('../middleware/auth', () => ({
  validateJWT: (req: any, _res: any, next: any) => { req.auth = { payload: { sub: 'user', scope: mockScope } }; next(); },
  requireAuth: (_req: any, _res: any, next: any) => next(),
  requireScope: jest.requireActual('../middleware/auth').requireScope,
}));
jest.mock('../services/userService');
jest.mock('../prisma', () => ({ prisma: { task: { findFirst: jest.fn() }, taskSession: { findMany: jest.fn(), upsert: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() } } }));

const taskId = 'b75cc3f2-53b1-4e1f-96a1-b5396c5be944';
const associationId = 'aa5cc3f2-53b1-4e1f-96a1-b5396c5be944';
const base = `/api/tasks/${taskId}/sessions`;
beforeEach(() => {
  jest.clearAllMocks(); mockScope = 'read:tasks write:tasks';
  (ensureUser as jest.Mock).mockResolvedValue({ id: 1 });
  (prisma.task.findFirst as jest.Mock).mockResolvedValue({ id: taskId });
});
test('save retries use a unique association and listing is bounded and filtered', async () => {
  (prisma.taskSession.upsert as jest.Mock).mockResolvedValue({ id: associationId, status: 'UNKNOWN' });
  await request(app).post(base).send({ sessionId: 'session-1', platform: 'Codex', title: 'Work' }).expect(201);
  expect(prisma.taskSession.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: {}, where: { taskId_platform_sessionId: { taskId, platform: 'Codex', sessionId: 'session-1' } } }));
  (prisma.taskSession.findMany as jest.Mock).mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]);
  const res = await request(app).get(`${base}?page=2&limit=2&status=ARCHIVED`).expect(200);
  expect(res.body.sessions).toHaveLength(2); expect(res.body.hasMore).toBe(true);
  expect(prisma.taskSession.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { taskId, status: 'ARCHIVED' }, skip: 2, take: 3 }));
});
test('status observation records check time and cleanup preserves pinned links', async () => {
  (prisma.taskSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
  await request(app).patch(`${base}/${associationId}`).send({ status: 'DELETED' }).expect(200);
  expect(prisma.taskSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'DELETED', checkedAt: expect.any(Date) } }));
  (prisma.taskSession.deleteMany as jest.Mock).mockResolvedValue({ count: 2 });
  await request(app).post(`${base}/cleanup`).send({ before: '2026-01-01T00:00:00Z', confirm: true }).expect(200);
  expect(prisma.taskSession.deleteMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ taskId, pinned: false }) }));
  await request(app).post(`${base}/cleanup`).send({ before: '2026-01-01T00:00:00Z' }).expect(400);
});
test('rejects cross-account access and missing scope', async () => {
  (prisma.task.findFirst as jest.Mock).mockResolvedValue(null);
  await request(app).get(base).expect(404);
  expect(prisma.taskSession.findMany).not.toHaveBeenCalled();
  mockScope = 'read:tasks';
  await request(app).post(base).send({ sessionId: 'x', platform: 'x', title: 'x' }).expect(403);
  expect(prisma.taskSession.upsert).not.toHaveBeenCalled();
});
