import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import app from '../app';
import { prisma } from '../prisma';

jest.mock('../middleware/auth', () => ({
  ...jest.requireActual('../middleware/auth'),
  validateJWT: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, {
      auth: {
        payload: {
          sub: req.get('X-Test-Owner'),
          azp: req.get('X-Test-Client'),
          scope: req.get('X-Test-Scopes'),
        },
      },
    });
    next();
  },
}));

const integration = process.env.RUN_IDEA_DB_TESTS === 'true' ? describe : describe.skip;

integration('Project membership', () => {
  const sub = 'project-' + randomUUID();
  const other = 'project-' + randomUUID();
  const web = 'project-test-web';
  const previousWeb = process.env.AUTH0_WEB_CLIENT_ID;
  const scopes = 'read:ideas read:tasks read:goals write:ideas write:tasks write:goals';
  const auth = (r: request.Test, owner = sub, scope = scopes) =>
    r.set('X-Test-Owner', owner).set('X-Test-Client', web).set('X-Test-Scopes', scope);
  beforeAll(() => {
    process.env.AUTH0_WEB_CLIENT_ID = web;
  });
  afterAll(async () => {
    if (previousWeb === undefined) delete process.env.AUTH0_WEB_CLIENT_ID;
    else process.env.AUTH0_WEB_CLIENT_ID = previousWeb;
    await prisma.user.deleteMany({ where: { sub: { in: [sub, other] } } });
    await prisma.$disconnect();
  });

  it('links existing items, preserves legacy labels, and isolates owners', async () => {
    const make = () => request(app).post('/api/projects');
    await auth(make(), sub, 'read:ideas read:tasks read:goals')
      .send({ name: 'Denied' })
      .expect(403);
    const project = (await auth(make()).send({ name: 'Goal Tracker' }).expect(201)).body;
    const foreign = (await auth(make(), other).send({ name: 'Goal Tracker' }).expect(201)).body;
    await auth(request(app).get('/api/projects/' + foreign.id)).expect(404);
    const userId = project.userId;
    const idea = await prisma.idea.create({
      data: {
        userId,
        title: 'Idea',
        originalText: 'text',
        source: 'WEB',
        requestId: randomUUID(),
        project: 'Goal Tracker',
      },
    });
    expect(idea.projectId).toBe(project.id);
    const goal = await prisma.goal.create({ data: { userId, title: 'Goal' } });
    const task = await prisma.task.create({ data: { userId, title: 'Task' } });
    const assign = (
      kind: string,
      id: string,
      projectId: string | null,
      previousProjectId: string | null
    ) =>
      auth(request(app).put('/api/projects/items/' + kind + '/' + id)).send({
        projectId,
        previousProjectId,
      });
    await assign('goals', goal.id, foreign.id, null).expect(404);
    await assign('goals', goal.id, project.id, null).expect(200);
    await assign('goals', goal.id, project.id, null).expect(200); // identical retry
    await assign('tasks', task.id, project.id, null).expect(200);
    const detail = (await auth(request(app).get('/api/projects/' + project.id)).expect(200)).body;
    expect([detail.ideas[0].id, detail.goals[0].id, detail.tasks[0].id]).toEqual([
      idea.id,
      goal.id,
      task.id,
    ]);
    await auth(request(app).patch('/api/projects/' + project.id))
      .send({ name: 'Tracker' })
      .expect(200);
    expect((await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).project).toBe(
      'Tracker'
    );
    await assign('ideas', idea.id, null, project.id).expect(200);
    expect(await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).toMatchObject({
      project: null,
      projectId: null,
    });
    await assign('ideas', idea.id, project.id, null).expect(200);
    const revision = (await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).revision;
    await assign('ideas', idea.id, project.id, project.id).expect(200);
    expect((await prisma.idea.findUniqueOrThrow({ where: { id: idea.id } })).revision).toBe(
      revision
    );
    await assign('tasks', task.id, null, null).expect(409);
  });

  it('requires independent project permissions for non-web clients', async () => {
    const mcp = (r: request.Test, scope: string) =>
      r.set('X-Test-Owner', sub).set('X-Test-Client', 'mcp').set('X-Test-Scopes', scope);
    const reads = 'read:ideas read:tasks read:goals';
    const writes = 'write:ideas write:tasks write:goals';
    await mcp(request(app).get('/api/projects'), reads).expect(403);
    await mcp(request(app).get('/api/projects'), `${reads} read:projects`).expect(200);
    await mcp(request(app).post('/api/projects'), `${reads} read:projects ${writes}`)
      .send({ name: 'Denied MCP' })
      .expect(403);
    await mcp(request(app).post('/api/projects'), `${reads} read:projects ${writes} write:projects`)
      .send({ name: 'MCP project' })
      .expect(201);
  });
});
