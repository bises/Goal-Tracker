import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import app from '../app';
import { prisma } from '../prisma';

jest.mock('../middleware/auth', () => ({
  ...jest.requireActual('../middleware/auth'),
  validateJWT: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, { auth: { payload: { sub: req.get('X-Test-Owner'), azp: 'session-test-mcp', scope: req.get('X-Test-Scopes') } } });
    next();
  },
}));

const integration = process.env.RUN_IDEA_DB_TESTS === 'true' ? describe : describe.skip;
integration('Task sessions with PostgreSQL', () => {
  const owner = `sessions-${randomUUID()}`;
  const other = `sessions-${randomUUID()}`;
  const auth = (r: request.Test, sub = owner, scopes = 'read:tasks write:tasks') =>
    r.set('X-Test-Owner', sub).set('X-Test-Scopes', scopes);
  let taskId: string;
  let base: string;

  beforeAll(async () => {
    const user = await prisma.user.create({ data: { sub: owner, email: `${owner}@example.com` } });
    await prisma.user.create({ data: { sub: other, email: `${other}@example.com` } });
    const task = await prisma.task.create({ data: { userId: user.id, title: 'Session integration' } });
    taskId = task.id;
    base = `/api/tasks/${taskId}/sessions`;
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { sub: { in: [owner, other] } } });
    await prisma.$disconnect();
  });

  it('stores multiple sessions, deduplicates retries, paginates and records observed status', async () => {
    const save = (sessionId: string) => auth(request(app).post(base)).send({ sessionId, platform: 'Codex', title: `Session ${sessionId}` });
    const first = (await save('one').expect(201)).body;
    expect(first).toMatchObject({ status: 'UNKNOWN', checkedAt: null, pinned: false });
    const retry = (await save('one').expect(201)).body;
    expect(retry.id).toBe(first.id);
    const second = (await save('two').expect(201)).body;
    expect(second.id).not.toBe(first.id);
    const simultaneous = await Promise.all([save('concurrent'), save('concurrent')]);
    expect(simultaneous.map(response => response.status)).toEqual([201, 201]);
    expect(simultaneous[0].body.id).toBe(simultaneous[1].body.id);
    await auth(request(app).delete(`${base}/${simultaneous[0].body.id}`)).expect(200);
    await prisma.taskSession.update({ where: { id: first.id }, data: { linkedAt: new Date('2020-01-01T00:00:00Z') } });
    let page = (await auth(request(app).get(base).query({ page: 1, limit: 1 })).expect(200)).body;
    expect(page.sessions.map((s: any) => s.id)).toEqual([second.id]);
    expect(page.hasMore).toBe(true);
    page = (await auth(request(app).get(base).query({ page: 2, limit: 1 })).expect(200)).body;
    expect(page.sessions.map((s: any) => s.id)).toEqual([first.id]);
    await auth(request(app).patch(`${base}/${first.id}`)).send({ status: 'DELETED', pinned: true }).expect(200);
    await auth(request(app).patch(`${base}/${second.id}`)).send({ status: 'ARCHIVED' }).expect(200);
    const archived = (await auth(request(app).get(base).query({ status: 'ARCHIVED' })).expect(200)).body.sessions;
    expect(archived.map((s: any) => s.id)).toEqual([second.id]);
    const deleted = (await auth(request(app).get(base).query({ status: 'DELETED' })).expect(200)).body.sessions;
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toMatchObject({ id: first.id, status: 'DELETED', pinned: true });
    expect(new Date(deleted[0].checkedAt).getTime()).toBeLessThanOrEqual(Date.now());
    const pinnedFirst = (await auth(request(app).get(base)).expect(200)).body.sessions;
    expect(pinnedFirst[0].id).toBe(first.id);
    const normalTask = (await auth(request(app).get(`/api/tasks/${taskId}`)).expect(200)).body;
    expect(normalTask.sessions).toBeUndefined();
  });

  it('enforces ownership and scope, preserves pinned records during cleanup, and cascades on task deletion', async () => {
    await auth(request(app).get(base), other).expect(404);
    await auth(request(app).post(base), owner, 'read:tasks').send({ sessionId: 'three', platform: 'Codex', title: 'Denied' }).expect(403);
    await auth(request(app).get(base), owner, 'write:tasks').expect(403);
    const unpinned = await prisma.taskSession.findFirstOrThrow({ where: { taskId, pinned: false } });
    await prisma.taskSession.update({ where: { id: unpinned.id }, data: { linkedAt: new Date('2020-01-01T00:00:00Z') } });
    await auth(request(app).post(`${base}/cleanup`)).send({ before: '2021-01-01T00:00:00Z' }).expect(400);
    const cleanup = (await auth(request(app).post(`${base}/cleanup`)).send({ before: '2021-01-01T00:00:00Z', confirm: true }).expect(200)).body;
    expect(cleanup.removed).toBe(1);
    const remaining = await prisma.taskSession.findMany({ where: { taskId } });
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ pinned: true, status: 'DELETED' });
    await auth(request(app).delete(`${base}/${remaining[0].id}`), other).expect(404);
    await prisma.task.delete({ where: { id: taskId } });
    expect(await prisma.taskSession.count({ where: { taskId } })).toBe(0);
  });
});
