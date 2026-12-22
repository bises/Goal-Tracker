import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireScope, validateJWT } from '../middleware/auth';
import { prisma } from '../prisma';
import { ensureUser } from '../services/userService';

const router = Router({ mergeParams: true });
router.use(validateJWT, requireAuth);
const text = (max: number) => z.string().trim().min(1).max(max).refine(s => !s.includes('\0'));
const status = z.enum(['UNKNOWN', 'ACTIVE', 'ARCHIVED', 'DELETED']);
const create = z.object({ sessionId: text(500), platform: text(100), title: text(255) }).strict();
const update = z.object({ title: text(255).optional(), pinned: z.boolean().optional(), status: status.optional() }).strict().refine(v => Object.keys(v).length > 0);
const query = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), limit: z.coerce.number().int().min(1).max(50).default(20), status: status.optional() }).strict();
const cleanup = z.object({ before: z.iso.datetime(), confirm: z.literal(true) }).strict();

function handler(schema: z.ZodType, source: 'body' | 'query', fn: (req: Request, res: Response, data: any, userId: number) => Promise<unknown>) {
  return async (req: Request, res: Response, next: (error?: unknown) => void) => {
    try {
      const parsed = schema.safeParse(req[source]);
      if (!parsed.success || !z.string().uuid().safeParse(req.params.taskId).success) return res.status(400).json({ error: 'Invalid request' });
      const user = await ensureUser(req);
      const task = await prisma.task.findFirst({ where: { id: req.params.taskId, userId: user.id }, select: { id: true } });
      if (!task) return res.status(404).json({ error: 'Task not found' });
      return await fn(req, res, parsed.data, user.id);
    } catch (err) { next(err); }
  };
}

router.get('/', requireScope(['read:tasks']), handler(query, 'query', async (req, res, data) => {
  const where = { taskId: req.params.taskId, ...(data.status ? { status: data.status } : {}) };
  const sessions = await prisma.taskSession.findMany({ where, orderBy: [{ pinned: 'desc' }, { linkedAt: 'desc' }, { id: 'desc' }], skip: (data.page - 1) * data.limit, take: data.limit + 1 });
  return res.json({ sessions: sessions.slice(0, data.limit), page: data.page, hasMore: sessions.length > data.limit });
}));
router.post('/', requireScope(['write:tasks']), handler(create, 'body', async (req, res, data) => {
  const session = await prisma.taskSession.upsert({ where: { taskId_platform_sessionId: { taskId: req.params.taskId, platform: data.platform, sessionId: data.sessionId } }, create: { ...data, taskId: req.params.taskId }, update: {} });
  return res.status(201).json(session);
}));
router.post('/cleanup', requireScope(['write:tasks']), handler(cleanup, 'body', async (req, res, data) => {
  const result = await prisma.taskSession.deleteMany({ where: { taskId: req.params.taskId, pinned: false, linkedAt: { lt: new Date(data.before) } } });
  return res.json({ removed: result.count });
}));
router.patch('/:sessionId', requireScope(['write:tasks']), handler(update, 'body', async (req, res, data) => {
  if (!z.string().uuid().safeParse(req.params.sessionId).success) return res.status(400).json({ error: 'Invalid session association ID' });
  const result = await prisma.taskSession.updateMany({ where: { id: req.params.sessionId, taskId: req.params.taskId }, data: { ...data, ...(data.status !== undefined ? { checkedAt: new Date() } : {}) } });
  return result.count ? res.json({ updated: true }) : res.status(404).json({ error: 'Session not found' });
}));
router.delete('/:sessionId', requireScope(['write:tasks']), handler(z.object({}).strict(), 'query', async (req, res) => {
  if (!z.string().uuid().safeParse(req.params.sessionId).success) return res.status(400).json({ error: 'Invalid session association ID' });
  const result = await prisma.taskSession.deleteMany({ where: { id: req.params.sessionId, taskId: req.params.taskId } });
  return result.count ? res.json({ removed: true }) : res.status(404).json({ error: 'Session not found' });
}));
export default router;
