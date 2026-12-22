import { recordChange } from '../services/taskHistory';
import { Prisma } from '@prisma/client';
import { Request, Response, RequestHandler, Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireScope, validateJWT } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { prisma } from '../prisma';
import { ensureUser, getUser } from '../services/userService';
import { isWebClient } from '../middleware/webClient';

const router = Router();
const projectInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();
const fields = { id: true, title: true, projectId: true };
const uuid = z.string().uuid();
const kinds = z.enum(['ideas', 'goals', 'tasks']);

function handle(
  action: (req: Request, res: Response, userId: number) => Promise<void>
): RequestHandler {
  return async (req, res, next) => {
    try {
      const owner = await ensureUser(req).catch(async (err: unknown) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const existing = await getUser(req);
          if (existing) return existing;
        }
        throw err;
      });
      await action(req, res, owner.id);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return next(new AppError('A project with that name already exists', 409));
      }
      next(err);
    }
  };
}

// The existing web client retains access. Every other client must explicitly
// hold the project permission; legacy-client scope bypass must not grant it.
export const projectScope =
  (scope: string): RequestHandler =>
  (req, res, next) => {
    if (isWebClient(req)) return next();
    const scopes = String(req.auth?.payload?.scope || '').split(' ');
    if (!scopes.includes(scope))
      return res
        .status(403)
        .json({ error: 'Forbidden', message: `Missing required scope: ${scope}` });
    next();
  };
router.use(
  validateJWT,
  requireAuth,
  projectScope('read:projects'),
  requireScope(['read:ideas', 'read:goals', 'read:tasks'])
);
const write = [
  projectScope('write:projects'),
  requireScope(['write:ideas', 'write:goals', 'write:tasks']),
];

router.get(
  '/',
  handle(async (_req, res, userId) => {
    res.json(await prisma.project.findMany({ where: { userId }, orderBy: { name: 'asc' } }));
  })
);

router.post(
  '/',
  write,
  handle(async (req, res, userId) => {
    res
      .status(201)
      .json(await prisma.project.create({ data: { ...projectInput.parse(req.body), userId } }));
  })
);

router.get(
  '/items',
  handle(async (_req, res, userId) => {
    const query = { where: { userId }, select: fields, orderBy: { title: 'asc' as const } };
    const [ideas, goals, tasks] = await Promise.all([
      prisma.idea.findMany(query),
      prisma.goal.findMany(query),
      prisma.task.findMany(query),
    ]);
    res.json({ ideas, goals, tasks });
  })
);

router.get(
  '/:id',
  handle(async (req, res, userId) => {
    const children = { where: { userId }, select: fields, orderBy: { title: 'asc' as const } };
    const project = await prisma.project.findUnique({
      where: { id: uuid.parse(req.params.id), userId },
      include: { ideas: children, goals: children, tasks: { ...children, select: { ...fields, isCompleted: true, isInProgress: true, completedAt: true } } },
    });
    if (!project) throw new AppError('Project not found', 404);
    res.json(project);
  })
);

router.patch(
  '/:id',
  write,
  handle(async (req, res, userId) => {
    const id = uuid.parse(req.params.id);
    const input = projectInput.parse(req.body);
    const project = await prisma.$transaction(async (tx) => {
      const changed = await tx.project.updateMany({ where: { id, userId }, data: input });
      if (!changed.count) throw new AppError('Project not found', 404);
      await tx.idea.updateMany({
        where: { userId, projectId: id, project: { not: input.name } },
        data: { project: input.name, revision: { increment: 1 } },
      });
      return tx.project.findUniqueOrThrow({ where: { id, userId } });
    });
    res.json(project);
  })
);

router.put(
  '/items/:kind/:id',
  write,
  handle(async (req, res, userId) => {
    const kind = kinds.parse(req.params.kind);
    const id = uuid.parse(req.params.id);
    const { projectId, previousProjectId } = z
      .object({ projectId: uuid.nullable(), previousProjectId: uuid.nullable() })
      .strict()
      .parse(req.body);
    await prisma.$transaction(async (tx) => {
      if (projectId && !(await tx.project.findUnique({ where: { id: projectId, userId } }))) {
        throw new AppError('Project not found', 404);
      }
      if (previousProjectId === projectId) {
        const where = { id, userId, projectId };
        const current =
          kind === 'ideas'
            ? await tx.idea.findFirst({ where, select: { id: true } })
            : kind === 'goals'
              ? await tx.goal.findFirst({ where, select: { id: true } })
              : await tx.task.findFirst({ where, select: { id: true } });
        if (!current)
          throw new AppError('Item unavailable or its project changed. Refresh the project.', 409);
        return;
      }
      const where = { id, userId, projectId: previousProjectId };
      let changed;
      if (kind === 'ideas') {
        changed = await tx.idea.updateMany({
          where,
          data: { projectId, revision: { increment: 1 } },
        });
      } else if (kind === 'goals') {
        changed = await tx.goal.updateMany({ where, data: { projectId } });
      } else {
        changed = await tx.task.updateMany({ where, data: { projectId } });
        if (changed.count) await recordChange(tx, req, userId, id, 'Changed project');
      }
      if (!changed.count) {
        const current =
          kind === 'ideas'
            ? await tx.idea.findFirst({ where: { id, userId }, select: { projectId: true } })
            : kind === 'goals'
              ? await tx.goal.findFirst({ where: { id, userId }, select: { projectId: true } })
              : await tx.task.findFirst({ where: { id, userId }, select: { projectId: true } });
        if (!current || current.projectId !== projectId)
          throw new AppError('Item unavailable or its project changed. Refresh the project.', 409);
      }
    });
    res.json({ projectId });
  })
);

export default router;
