import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import app from '../app';
import { prisma } from '../prisma';
import * as goalProgress from '../services/goalProgressService';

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

integration('Ideas with PostgreSQL', () => {
  const owner = `ideas-test-${randomUUID()}`;
  const other = `ideas-test-${randomUUID()}`;
  const web = 'ideas-test-web';
  const previousWeb = process.env.AUTH0_WEB_CLIENT_ID;
  const scopes = 'read:ideas write:ideas write:tasks read:tasks read:goals';
  const authenticated = (req: request.Test, sub = owner, client = web, permissions = scopes) =>
    req.set('X-Test-Owner', sub).set('X-Test-Client', client).set('X-Test-Scopes', permissions);
  const capture = (originalText: string, requestId = randomUUID(), title = 'Idea title') =>
    authenticated(request(app).post('/api/ideas')).send({ originalText, title, requestId });
  const commit = (
    id: string,
    revision: number,
    goalId: string | null = null,
    scheduledDate: string | null = null
  ) =>
    authenticated(request(app).post(`/api/ideas/${id}/commit`)).send({
      revision,
      title: 'Work on the idea',
      goalId,
      scheduledDate,
    });

  beforeAll(() => {
    process.env.AUTH0_WEB_CLIENT_ID = web;
  });

  afterAll(async () => {
    if (previousWeb === undefined) delete process.env.AUTH0_WEB_CLIENT_ID;
    else process.env.AUTH0_WEB_CLIENT_ID = previousWeb;
    await prisma.user.deleteMany({ where: { sub: { in: [owner, other] } } });
    await prisma.$disconnect();
  });

  it('deduplicates simultaneous captures and isolates the inbox by owner and scope', async () => {
    const key = randomUUID();
    const [one, two] = await Promise.all([
      capture('  A 100% idea  ', key),
      capture('  A 100% idea  ', key),
    ]);
    expect([one.status, two.status].sort()).toEqual([200, 201]);
    expect(one.body).toEqual(two.body);
    expect(one.body.originalText).toBe('  A 100% idea  ');
    expect(one.body.status).toBe('INBOX');
    await capture('Different text', key).expect(409);

    const search = await authenticated(request(app).get('/api/ideas').query({ q: '100%' })).expect(
      200
    );
    expect(search.body.ideas.map((idea: { id: string }) => idea.id)).toEqual([one.body.id]);
    const unrelated = await authenticated(request(app).get('/api/ideas').query({ q: '_' })).expect(
      200
    );
    expect(unrelated.body.ideas).toEqual([]);
    const otherList = await authenticated(request(app).get('/api/ideas'), other).expect(200);
    expect(otherList.body.ideas).toEqual([]);
    await authenticated(request(app).get(`/api/ideas/${one.body.id}`), other).expect(404);
    await authenticated(request(app).get('/api/ideas'), owner, 'mcp', 'read:tasks').expect(403);
    await authenticated(request(app).post('/api/ideas'), owner, 'mcp', 'read:ideas')
      .send({ title: 'Forbidden', originalText: 'Forbidden', requestId: randomUUID() })
      .expect(403);
    await authenticated(request(app).post('/api/ideas'), owner, web)
      .send({ originalText: 'Missing web title', requestId: randomUUID() })
      .expect(400);
    await authenticated(request(app).post('/api/ideas'), owner, 'mcp')
      .send({ originalText: 'Missing MCP title', requestId: randomUUID() })
      .expect(400);
    await authenticated(request(app).post('/api/ideas'), owner, 'mcp')
      .send({ title: 'MCP idea', originalText: 'Captured by MCP', requestId: randomUUID() })
      .expect(201);
    await request(app).get('/api/ideas').expect(401);
  });

  it('paginates uncommitted ideas before excluding dropped and committed records', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { sub: owner } });
    const ids = await Promise.all(Array.from({ length: 26 }, (_, index) =>
      prisma.idea.create({ data: {
        userId: user.id, requestId: randomUUID(), title: `Pagination ${index}`,
        originalText: 'Pagination fixture', source: 'WEB', status: index % 2 ? 'LATER' : 'INBOX',
      } })
    ));
    await prisma.idea.createMany({ data: [
      { userId: user.id, requestId: randomUUID(), title: 'Pagination dropped', originalText: 'Pagination fixture', source: 'WEB', status: 'DROPPED' },
      { userId: user.id, requestId: randomUUID(), title: 'Pagination committed', originalText: 'Pagination fixture', source: 'WEB', status: 'COMMITTED' },
    ] });
    const first = await authenticated(request(app).get('/api/ideas').query({ q: 'Pagination fixture', status: 'UNCOMMITTED', page: 1 })).expect(200);
    const second = await authenticated(request(app).get('/api/ideas').query({ q: 'Pagination fixture', status: 'UNCOMMITTED', page: 2 })).expect(200);
    expect(first.body.ideas).toHaveLength(25);
    expect(first.body.hasMore).toBe(true);
    expect(second.body.ideas).toHaveLength(1);
    expect(second.body.hasMore).toBe(false);
    expect(new Set([...first.body.ideas, ...second.body.ideas].map((item: { id: string }) => item.id))).toEqual(new Set(ids.map((item) => item.id)));
  });

  it('preserves concurrent append history and leaves revisions and next step untouched on replay', async () => {
    const { body: idea } = await capture('Pick up across sessions').expect(201);
    const path = `/api/ideas/${idea.id}`;
    const first = {
      requestId: randomUUID(),
      body: 'Decided to prototype',
      nextStep: 'Make a sketch',
      sourceName: 'Test agent',
    };
    const append = (body: object) =>
      authenticated(request(app).post(`${path}/updates`), owner, 'mcp').send(body);
    const [one, two] = await Promise.all([
      append(first),
      append({
        requestId: randomUUID(),
        body: 'Found an example',
        sourceUrl: 'https://example.com/',
      }),
    ]);
    expect(one.status).toBe(200);
    expect(two.status).toBe(200);
    const firstRead = await authenticated(request(app).get(path), owner, 'mcp').expect(200);
    expect(firstRead.body.nextStep).toBe('Make a sketch');
    expect(firstRead.body.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ body: first.body, source: 'AGENT', sourceName: 'Test agent' }),
        expect.objectContaining({ body: 'Found an example' }),
      ])
    );
    await append(first).expect(200);
    await append({ ...first, body: 'Changed payload' }).expect(409);
    await append({ ...first, requestId: randomUUID(), sourceUrl: 'javascript:alert(1)' }).expect(
      400
    );
    const replayRead = await authenticated(request(app).get(path)).expect(200);
    expect(replayRead.body).toEqual(firstRead.body);
    await authenticated(request(app).patch(path))
      .send({ revision: 0, title: 'Stale edit' })
      .expect(409);
  });

  it('commits once, enforces the web client, and keeps a deleted committed task terminal', async () => {
    const { body: idea } = await capture('A private planned improvement').expect(201);
    const path = `/api/ideas/${idea.id}`;
    const input = { revision: 0, title: 'Should be rejected', goalId: null, scheduledDate: null };
    await authenticated(request(app).post(`${path}/commit`), owner, 'mcp')
      .send(input)
      .expect(403);
    await authenticated(request(app).post(`${path}/commit`), other)
      .send(input)
      .expect(404);
    await authenticated(request(app).post(`${path}/commit`), owner, web, 'write:ideas')
      .send(input)
      .expect(403);
    await commit(idea.id, 0, null, '2027-02-29').expect(400);
    const [left, right] = await Promise.all([commit(idea.id, 0), commit(idea.id, 0)]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(left.body.status).toBe('COMMITTED');
    expect(left.body.committedTaskId).toBeTruthy();
    expect(left.body.committedTaskId).toBe(right.body.committedTaskId);
    const task = await authenticated(
      request(app).get(`/api/tasks/${left.body.committedTaskId}`)
    ).expect(200);
    expect(task.body.scheduledDate).toBeNull();
    await prisma.task.delete({ where: { id: left.body.committedTaskId } });
    const afterDelete = await commit(idea.id, 0).expect(200);
    expect(afterDelete.body).toMatchObject({ status: 'COMMITTED', committedTaskId: null });
    const detail = await authenticated(request(app).get(path)).expect(200);
    expect(detail.body.updates).toHaveLength(1);
    expect(detail.body.updates[0].body).toContain('Committed as task');
  });

  it('leaves progress alone during review and recalculates after concurrent commitments to one goal', async () => {
    const { body: one } = await capture('First separate idea').expect(201);
    const { body: two } = await capture('Second separate idea').expect(201);
    await authenticated(request(app).get('/api/ideas'), other).expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { sub: owner } });
    const otherUser = await prisma.user.findUniqueOrThrow({ where: { sub: other } });
    const goal = await prisma.goal.create({
      data: {
        userId: user.id,
        title: 'Improve workflow',
        targetValue: 8,
        createdAt: new Date('2000-01-01'),
      },
    });
    const foreign = await prisma.goal.create({
      data: { userId: otherUser.id, title: 'Private goal' },
    });
    const dated = await authenticated(request(app).get('/api/goals')).expect(200);
    expect(dated.body).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: goal.id })])
    );
    const options = await authenticated(
      request(app).get('/api/goals').query({ allDates: 'true', status: 'all' })
    ).expect(200);
    expect(options.body).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: goal.id })])
    );
    expect(options.body).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: foreign.id })])
    );
    const patch = (id: string, input: object) =>
      authenticated(request(app).patch(`/api/ideas/${id}`)).send(input);
    await patch(one.id, { proposedGoalId: foreign.id, revision: 0 }).expect(404);
    await commit(one.id, 0, foreign.id).expect(404);
    const review = await patch(one.id, {
      proposedGoalId: goal.id,
      status: 'DROPPED',
      revision: 0,
    }).expect(200);
    expect(review.body.status).toBe('DROPPED');
    await commit(one.id, 1, goal.id).expect(409);
    await patch(one.id, { status: 'LATER', revision: 1 }).expect(200);
    expect(await prisma.goal.findUnique({ where: { id: goal.id } })).toMatchObject({
      targetValue: 8,
      currentValue: 0,
    });
    expect(await prisma.goalTask.count({ where: { goalId: goal.id } })).toBe(0);

    const [left, right] = await Promise.all([
      commit(one.id, 2, goal.id, '2028-02-29'),
      commit(two.id, 0, goal.id),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(await prisma.goalTask.count({ where: { goalId: goal.id } })).toBe(2);
    expect(await prisma.goal.findUnique({ where: { id: goal.id } })).toMatchObject({
      targetValue: 2,
      currentValue: 0,
    });
    expect(
      await prisma.task.findUnique({ where: { id: left.body.committedTaskId } })
    ).toMatchObject({ scheduledDate: new Date('2028-02-29T00:00:00Z') });
  });

  it('rolls back the created task and idea claim if goal progress fails', async () => {
    const { body: idea } = await capture('Keep it recoverable').expect(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { sub: owner } });
    const goal = await prisma.goal.create({ data: { userId: user.id, title: 'Rollback test' } });
    const fail = jest
      .spyOn(goalProgress, 'recalculateGoalProgress')
      .mockRejectedValueOnce(new Error('Test failure after task insertion'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await commit(idea.id, 0, goal.id).expect(500);
    } finally {
      fail.mockRestore();
      log.mockRestore();
    }
    expect(await prisma.goalTask.count({ where: { goalId: goal.id } })).toBe(0);
    expect(
      await prisma.task.count({ where: { userId: user.id, description: idea.originalText } })
    ).toBe(0);
    const after = await authenticated(request(app).get(`/api/ideas/${idea.id}`)).expect(200);
    expect(after.body).toMatchObject({
      status: 'INBOX',
      revision: 0,
      committedTaskId: null,
      updates: [],
    });
    await commit(idea.id, 0, goal.id).expect(200);
  });
});
