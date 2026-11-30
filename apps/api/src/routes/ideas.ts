import { parseDateOnly } from '@goal-tracker/shared';
import { Prisma } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireScope, validateJWT } from '../middleware/auth';
import { prisma } from '../prisma';
import { recalculateGoalProgress } from '../services/goalProgressService';
import { ensureUser, getUser } from '../services/userService';

const router = Router();
const statuses = ['INBOX', 'LATER', 'DROPPED', 'COMMITTED'] as const;
const uuid = z.string().uuid();
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes('\0'), 'Invalid text');
const page = z.coerce.number().int().min(1).max(1000).default(1);
const revision = z.number().int().min(0).max(2147483646);
const pageSize = 25;
const sourceUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((url) => {
    const parsed = URL.canParse(url) ? new URL(url) : null;
    return (
      parsed &&
      ['https:', 'http:'].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    );
  }, 'Use an HTTP or HTTPS link without credentials');

const captureInput = z
  .object({
    originalText: z
      .string()
      .max(4000)
      .refine((value) => value.trim() && !value.includes('\0'), 'Enter an idea'),
    title: text(160).optional(),
    requestId: uuid,
  })
  .strict();

export function deriveIdeaTitle(originalText: string): string {
  const firstLine =
    originalText
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .find(Boolean) ?? '';
  if (firstLine.length <= 160) {
    return firstLine;
  }
  const sliced = firstLine.slice(0, 159).replace(/[\uD800-\uDBFF]$/, '');
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace >= 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.trimEnd()}…`;
}
const reviewInput = z
  .object({
    revision,
    title: text(160).optional(),
    project: text(100).nullable().optional(),
    nextStep: text(500).nullable().optional(),
    proposedGoalId: uuid.nullable().optional(),
    status: z.enum(['INBOX', 'LATER', 'DROPPED']).optional(),
  })
  .strict();
const appendInput = z
  .object({
    requestId: uuid,
    body: text(2000),
    sourceUrl: sourceUrl.optional(),
    sourceName: text(100).optional(),
    nextStep: text(500).nullable().optional(),
  })
  .strict();
const commitInput = z
  .object({
    revision,
    title: text(160),
    goalId: uuid.nullable(),
    scheduledDate: z
      .string()
      .transform((value, context) => {
        try {
          return parseDateOnly(value);
        } catch {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Choose a valid calendar date',
          });
          return z.NEVER;
        }
      })
      .nullable(),
  })
  .strict();

const ideaFields = {
  id: true,
  originalText: true,
  title: true,
  project: true,
  nextStep: true,
  status: true,
  revision: true,
  source: true,
  proposedGoalId: true,
  committedTaskId: true,
  committedTask: { select: { title: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.IdeaSelect;
const updateFields = {
  id: true,
  body: true,
  nextStep: true,
  changesNextStep: true,
  source: true,
  sourceName: true,
  sourceUrl: true,
  createdAt: true,
} satisfies Prisma.IdeaUpdateSelect;

class IdeaError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

function isPrismaError(error: unknown, code: string) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function isWebClient(req: Request) {
  const web = (process.env.AUTH0_WEB_CLIENT_ID || process.env.VITE_AUTH0_CLIENT_ID)?.trim();
  const payload = req.auth?.payload;
  return Boolean(web && (payload?.azp || payload?.client_id) === web);
}

function requireWebClient(req: Request, res: Response, next: () => void) {
  if (!isWebClient(req)) {
    res.status(403).json({ error: 'Use the Goal Tracker web app for this action' });
    return;
  }
  next();
}

function handle(handler: (req: Request, res: Response, userId: number) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const owner = await ensureUser(req).catch(async (error: unknown) => {
        // Two first requests can race to provision the same account.
        if (isPrismaError(error, 'P2002')) {
          const existing = await getUser(req);
          if (existing) return existing;
        }
        throw error;
      });
      await handler(req, res, owner.id);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ error: 'Invalid idea request', message: error.issues[0].message });
      } else if (error instanceof IdeaError) {
        res.status(error.status).json({ error: error.message });
      } else if (isPrismaError(error, 'P2003')) {
        res.status(409).json({ error: 'A related record changed. Reload and try again.' });
      } else {
        console.error(
          'Ideas request failed',
          error instanceof Prisma.PrismaClientKnownRequestError ? error.code : ''
        );
        res.status(500).json({ error: 'The ideas request could not be completed' });
      }
    }
  };
}

async function getOwnedIdea(db: Prisma.TransactionClient, id: string, userId: number) {
  const idea = await db.idea.findUnique({ where: { id, userId }, select: ideaFields });
  if (!idea) throw new IdeaError(404, 'Idea not found');
  return idea;
}

async function requireOwnedGoal(
  db: Prisma.TransactionClient,
  id: string | null | undefined,
  userId: number
) {
  if (id && !(await db.goal.findUnique({ where: { id, userId }, select: { id: true } }))) {
    throw new IdeaError(404, 'Goal not found');
  }
}

router.use(
  (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  },
  validateJWT,
  requireAuth
);
router.param('id', (_req, res, next, id) => {
  if (!uuid.safeParse(id).success) return res.status(404).json({ error: 'Idea not found' });
  next();
});

router.post(
  '/',
  requireScope(['write:ideas']),
  handle(async (req, res, userId) => {
    const { originalText, title: providedTitle, requestId } = captureInput.parse(req.body);
    const webClient = isWebClient(req);
    if (!webClient && !providedTitle) {
      throw new IdeaError(400, 'Title is required');
    }
    const title = providedTitle ?? deriveIdeaTitle(originalText);
    try {
      const idea = await prisma.idea.create({
        data: {
          userId,
          requestId,
          originalText,
          title,
          source: webClient ? 'WEB' : 'AGENT',
        },
        select: ideaFields,
      });
      return res.status(201).json(idea);
    } catch (error) {
      if (!isPrismaError(error, 'P2002')) throw error;
      const existing = await prisma.idea.findUnique({
        where: { userId_requestId: { userId, requestId } },
        select: ideaFields,
      });
      if (!existing) throw error;
      if (
        existing.originalText !== originalText ||
        (providedTitle !== undefined && existing.title !== title)
      ) {
        throw new IdeaError(409, 'Request ID was already used');
      }
      return res.json(existing);
    }
  })
);

router.get(
  '/',
  requireScope(['read:ideas']),
  handle(async (req, res, userId) => {
    const query = z
      .object({
        q: z
          .string()
          .trim()
          .max(200)
          .refine((value) => !value.includes('\0'))
          .optional(),
        status: z.enum(statuses).optional(),
        page,
      })
      .parse(req.query);
    const term = query.q?.replace(/[\\%_]/g, '\\$&');
    const contains = { contains: term, mode: 'insensitive' } as const;
    const ideas = await prisma.idea.findMany({
      where: {
        userId,
        status: query.status,
        OR: term
          ? [{ title: contains }, { originalText: contains }, { project: contains }]
          : undefined,
      },
      select: ideaFields,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * pageSize,
      take: pageSize + 1,
    });
    res.json({ ideas: ideas.slice(0, pageSize), hasMore: ideas.length > pageSize });
  })
);

router.get(
  '/:id',
  requireScope(['read:ideas']),
  handle(async (req, res, userId) => {
    const { historyPage } = z.object({ historyPage: page }).parse(req.query);
    const idea = await prisma.idea.findUnique({
      where: { id: req.params.id, userId },
      select: {
        ...ideaFields,
        updates: {
          orderBy: { revision: 'desc' },
          skip: (historyPage - 1) * pageSize,
          take: pageSize + 1,
          select: updateFields,
        },
      },
      relationLoadStrategy: 'join',
    });
    if (!idea) throw new IdeaError(404, 'Idea not found');
    res.json({
      ...idea,
      updates: idea.updates.slice(0, pageSize),
      hasMore: idea.updates.length > pageSize,
    });
  })
);

router.patch(
  '/:id',
  requireWebClient,
  requireScope(['write:ideas']),
  handle(async (req, res, userId) => {
    const { revision: expected, ...changes } = reviewInput.parse(req.body);
    const id = req.params.id;
    const idea = await prisma.$transaction(async (tx) => {
      const current = await getOwnedIdea(tx, id, userId);
      if (current.status === 'COMMITTED')
        throw new IdeaError(409, 'This idea is already committed');
      if (current.revision !== expected)
        throw new IdeaError(409, 'This idea changed. Reload before saving.');
      await requireOwnedGoal(tx, changes.proposedGoalId, userId);
      const updated = await tx.idea.updateMany({
        where: { id, userId, revision: expected },
        data: { ...changes, revision: { increment: 1 } },
      });
      if (!updated.count) throw new IdeaError(409, 'This idea changed. Reload before saving.');
      if (changes.status && changes.status !== current.status) {
        await tx.ideaUpdate.create({
          data: {
            ideaId: id,
            body: `Moved to ${changes.status.toLowerCase()}.`,
            source: 'WEB',
            revision: expected + 1,
          },
        });
      }
      return getOwnedIdea(tx, id, userId);
    });
    res.json(idea);
  })
);

router.post(
  '/:id/updates',
  requireScope(['write:ideas']),
  handle(async (req, res, userId) => {
    const input = appendInput.parse(req.body);
    const ideaId = req.params.id;
    const update = await prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Idea" WHERE "id" = ${ideaId} AND "userId" = ${userId} FOR UPDATE
    `;
      if (!locked) throw new IdeaError(404, 'Idea not found');
      const existing = await tx.ideaUpdate.findUnique({
        where: { ideaId_requestId: { ideaId, requestId: input.requestId } },
        select: updateFields,
      });
      const source = isWebClient(req) ? 'WEB' : 'AGENT';
      const changesNextStep = input.nextStep !== undefined;
      if (existing) {
        if (
          existing.body !== input.body ||
          existing.sourceUrl !== (input.sourceUrl ?? null) ||
          existing.sourceName !== (input.sourceName ?? null) ||
          existing.source !== source ||
          existing.changesNextStep !== changesNextStep ||
          existing.nextStep !== (input.nextStep ?? null)
        ) {
          throw new IdeaError(409, 'Request ID was already used');
        }
        return existing;
      }
      const current = await tx.idea.update({
        where: { id: ideaId },
        data: { revision: { increment: 1 }, nextStep: input.nextStep },
        select: { revision: true },
      });
      return tx.ideaUpdate.create({
        data: { ...input, ideaId, source, changesNextStep, revision: current.revision },
        select: updateFields,
      });
    });
    res.json(update);
  })
);

router.post(
  '/:id/commit',
  requireWebClient,
  requireScope(['write:ideas', 'write:tasks']),
  handle(async (req, res, userId) => {
    const input = commitInput.parse(req.body);
    const id = req.params.id;
    const idea = await prisma.$transaction(
      async (tx) => {
        const current = await getOwnedIdea(tx, id, userId);
        if (current.status === 'COMMITTED') return current;
        if (current.status === 'DROPPED')
          throw new IdeaError(409, 'Restore this idea before committing it');
        if (current.revision !== input.revision)
          throw new IdeaError(409, 'This idea changed. Reload before committing.');
        await requireOwnedGoal(tx, input.goalId, userId);

        const claimed = await tx.idea.updateMany({
          where: { id, userId, revision: input.revision, status: { in: ['INBOX', 'LATER'] } },
          data: { status: 'COMMITTED', revision: { increment: 1 } },
        });
        if (!claimed.count) {
          const winner = await getOwnedIdea(tx, id, userId);
          if (winner.status === 'COMMITTED') return winner;
          throw new IdeaError(409, 'This idea changed. Reload before committing.');
        }
        const task = await tx.task.create({
          data: {
            userId,
            title: input.title,
            description: current.originalText,
            scheduledDate: input.scheduledDate,
            goalTasks: input.goalId ? { create: { goalId: input.goalId } } : undefined,
          },
          select: { id: true },
        });
        if (input.goalId) await recalculateGoalProgress(input.goalId, tx);
        await tx.ideaUpdate.create({
          data: {
            ideaId: id,
            body: `Committed as task “${input.title}”.`,
            source: 'WEB',
            revision: input.revision + 1,
          },
        });
        return tx.idea.update({
          where: { id },
          data: { committedTaskId: task.id },
          select: ideaFields,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
    res.json(idea);
  })
);

export default router;
