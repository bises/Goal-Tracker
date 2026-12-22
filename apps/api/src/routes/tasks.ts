import { recordChange } from '../services/taskHistory';
import { parseDateOnly } from '@goal-tracker/shared';
import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { requireAuth, requireScope, validateJWT } from '../middleware/auth';
import { validateBody, validateParams, validateQuery } from '../middleware/validate';
import { prisma } from '../prisma';
import { recalculateGoalProgress } from '../services/goalProgressService';
import { ensureUser } from '../services/userService';
import {
  createTaskSchema,
  updateTaskSchema,
  setTaskCompletionSchema,
  setTaskInProgressSchema,
  linkGoalSchema,
  unlinkGoalSchema,
  scheduleTaskSchema,
  taskIdParamSchema,
  scheduledDateParamSchema,
  listTasksQuerySchema,
} from '../validation/tasksSchemas';

const router = Router();

// Apply authentication middleware to all routes
router.use(validateJWT, requireAuth);

/**
 * Verifies that a target parent task exists, belongs to the specified user,
 * and does not create a cycle in the task hierarchy.
 */
export async function validateParentTask(
  taskId: string | null,
  parentTaskId: string,
  userId: number,
  tx: Prisma.TransactionClient | typeof prisma
): Promise<void> {
  if (taskId && parentTaskId === taskId) {
    const error = new Error('Task cannot be its own parent');
    (error as any).statusCode = 400;
    throw error;
  }

  const parent = await tx.task.findFirst({
    where: { id: parentTaskId, userId },
    select: { id: true, parentTaskId: true },
  });

  if (!parent) {
    const error = new Error('Parent task not found or access denied');
    (error as any).statusCode = 400;
    throw error;
  }

  if (taskId) {
    let currentAncestorId: string | null = parent.parentTaskId;
    const visited = new Set<string>([taskId, parent.id]);

    while (currentAncestorId) {
      if (currentAncestorId === taskId) {
        const error = new Error('Cyclic task hierarchy detected: target parent is a descendant of this task');
        (error as any).statusCode = 400;
        throw error;
      }
      if (visited.has(currentAncestorId)) {
        break;
      }
      visited.add(currentAncestorId);

      const ancestor = await tx.task.findFirst({
        where: { id: currentAncestorId, userId },
        select: { parentTaskId: true },
      });
      currentAncestorId = ancestor?.parentTaskId || null;
    }
  }
}

/**
 * Idempotently sets the completion state of a task.
 * Performs the check, conditional transition, and progress calculations atomically inside a transaction.
 */
export async function executeSetTaskCompletion(
  taskId: string,
  userId: number,
  isCompleted: boolean,
  req: import('express').Request
) {
  return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const currentTask = await tx.task.findFirst({
      where: {
        id: taskId,
        userId,
      },
      include: {
        goalTasks: true,
      },
    });

    if (!currentTask) {
      const error = new Error('Task not found or access denied');
      (error as any).statusCode = 404;
      throw error;
    }

    // Inside-transaction idempotency check: if state is already what is requested, return without modifying progress
    if (currentTask.isCompleted === isCompleted) {
      return tx.task.findUnique({
        where: { id: taskId },
        include: taskWithGoals,
      });
    }

    // Atomic conditional state transition: update only if state is still opposite
    const updateResult = await tx.task.updateMany({
      where: {
        id: taskId,
        userId,
        isCompleted: !isCompleted,
      },
      data: {
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
      },
    });

    // If another concurrent request completed the transition, return current state without creating duplicate progress
    if (updateResult.count === 0) {
      return tx.task.findUnique({
        where: { id: taskId },
        include: taskWithGoals,
      });
    }

    await recordChange(tx, req, userId, taskId, isCompleted ? 'Completed' : 'Reopened');
    // Atomically recalculate progress for linked goals only when transition actually occurred
    for (const gt of currentTask.goalTasks) {
      await recalculateGoalProgress(gt.goalId, tx);

      // Log a progress entry for traceability
      await tx.progress.create({
        data: {
          goalId: gt.goalId,
          value: isCompleted ? 1 : -1,
          note: `Task "${currentTask.title}" ${isCompleted ? 'completed' : 'reopened'}`,
          date: new Date(),
        },
      });
    }

    return tx.task.findUnique({
      where: { id: taskId },
      include: taskWithGoals,
    });
  });
}

// Helper function to include goals with tasks
const taskWithGoals = {
  goalTasks: {
    include: {
      goal: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  },
  parentTask: {
    select: {
      id: true,
      title: true,
    },
  },
  subTasks: {
    select: {
      id: true,
      title: true,
      isCompleted: true,
    },
  },
};

// GET /api/tasks - Get all tasks with optional filtering and pagination
router.get('/', requireScope(['read:tasks']), validateQuery(listTasksQuerySchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);

    // Extract query parameters
    const {
      status, // 'completed' | 'pending'
      page,
      limit,
      month, // Format: YYYY-MM
      date, // Format: YYYY-MM-DD
      unscheduled, // 'true' — return only tasks with no scheduledDate
    } = req.query;

    // Build where clause
    const where: Prisma.TaskWhereInput = {
      userId: user.id,
    };

    // Filter by completion status
    if (status === 'completed') {
      where.isCompleted = true;
    } else if (status === 'pending') {
      where.isCompleted = false;
    } else if (status === 'in_progress') {
      where.isCompleted = false;
      where.isInProgress = true;
    }

    // Filter unscheduled tasks (no scheduledDate)
    if (unscheduled === 'true') {
      where.scheduledDate = null;
    }
    // Filter by specific date
    else if (date && typeof date === 'string') {
      const [year, monthNum, day] = date.split('-');
      const startDate = new Date(Date.UTC(parseInt(year), parseInt(monthNum) - 1, parseInt(day)));
      const endDate = new Date(Date.UTC(parseInt(year), parseInt(monthNum) - 1, parseInt(day) + 1));

      where.scheduledDate = {
        gte: startDate,
        lt: endDate,
      };
    }
    // Filter by month (if date is not provided)
    else if (month && typeof month === 'string') {
      const [year, monthNum] = month.split('-');
      const startDate = new Date(Date.UTC(parseInt(year), parseInt(monthNum) - 1, 1));
      const endDate = new Date(Date.UTC(parseInt(year), parseInt(monthNum), 1));

      where.scheduledDate = {
        gte: startDate,
        lt: endDate,
      };
    }

    // Determine ordering: scheduledDate ASC with nulls last, then createdAt DESC
    const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
      { scheduledDate: { sort: 'asc', nulls: 'last' } },
      { createdAt: 'desc' },
    ];

    // If pagination params provided, use pagination
    if (page && limit) {
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);
      const skip = (pageNum - 1) * limitNum;

      // Get total count for pagination metadata
      const total = await prisma.task.count({ where });

      // Get paginated tasks
      const tasks = await prisma.task.findMany({
        relationLoadStrategy: 'join',
        where,
        select: {
          id: true,
          title: true,
          description: true,
          size: true,
          isCompleted: true,
          isInProgress: true,
          completedAt: true,
          scheduledDate: true,
          priority: true,
          category: true,
          scheduledTime: true,
          estimatedDurationMinutes: true,
          estimatedCompletionDate: true,
          customData: true,
          createdAt: true,
          updatedAt: true,
          parentTaskId: true,
          parentTask: {
            select: {
              id: true,
              title: true,
            },
          },
          goalTasks: {
            select: {
              goal: {
                select: {
                  id: true,
                  title: true,
                },
              },
            },
          },
          subTasks: {
            select: {
              id: true,
              title: true,
              isCompleted: true,
            },
          },
        },
        orderBy,
        skip,
        take: limitNum,
      });

      return res.json({
        tasks,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      });
    }

    // Default: Return all tasks (backward compatible)
    const tasks = await prisma.task.findMany({
      relationLoadStrategy: 'join',
      where,
      select: {
        id: true,
        title: true,
        description: true,
        size: true,
        isCompleted: true,
        isInProgress: true,
        completedAt: true,
        scheduledDate: true,
        priority: true,
        category: true,
        scheduledTime: true,
        estimatedDurationMinutes: true,
        estimatedCompletionDate: true,
        customData: true,
        createdAt: true,
        updatedAt: true,
        parentTaskId: true,
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        goalTasks: {
          select: {
            goal: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
        subTasks: {
          select: {
            id: true,
            title: true,
            isCompleted: true,
          },
        },
      },
      orderBy,
    });

    res.json(tasks);
  } catch (error) {
    next(error);
  }
});

// GET /api/tasks/:id - Get task by ID
router.get('/:id', requireScope(['read:tasks']), validateParams(taskIdParamSchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);

    const task = await prisma.task.findFirst({
      where: {
        id: req.params.id,
        userId: user.id,
      },
      relationLoadStrategy: 'join',
      select: {
        history: {
          where: { userId: user.id },
          orderBy: { id: 'asc' },
          select: { id: true, operation: true, actorKind: true, clientName: true, agentName: true, occurredAt: true },
        },
        id: true,
        title: true,
        description: true,
        size: true,
        isCompleted: true,
        isInProgress: true,
        completedAt: true,
        priority: true,
        category: true,
        scheduledTime: true,
        estimatedDurationMinutes: true,
        estimatedCompletionDate: true,
        scheduledDate: true,
        customData: true,
        createdAt: true,
        updatedAt: true,
        parentTaskId: true,
        parentTask: {
          select: {
            id: true,
            title: true,
          },
        },
        goalTasks: {
          select: {
            goal: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
        subTasks: {
          select: {
            id: true,
            title: true,
            isCompleted: true,
          },
        },
      },
    });

    if (!task) {
      const error = new Error('Task not found');
      (error as any).statusCode = 404;
      throw error;
    }

    res.json(task);
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks - Create task
router.post('/', requireScope(['write:tasks']), validateBody(createTaskSchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);

    const {
      title,
      description,
      size = 1,
      scheduledDate,
      goalIds = [],
      parentTaskId,
      customData,
      priority,
      category,
      scheduledTime,
      estimatedDurationMinutes,
      estimatedCompletionDate,
    } = req.body;

    const task = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Verify all goals belong to the user
      if (goalIds.length > 0) {
        const goalCount = await tx.goal.count({
          where: {
            id: { in: goalIds },
            userId: user.id,
          },
        });
        if (goalCount !== goalIds.length) {
          const error = new Error('One or more goals not found or access denied');
          (error as any).statusCode = 400;
          throw error;
        }
      }

      // Verify parent task belongs to user and is cycle-free if provided
      if (parentTaskId) {
        await validateParentTask(null, parentTaskId, user.id, tx);
      }

      // Create the task
      // Parse YYYY-MM-DD string for date-only field
      let parsedScheduledDate = null;
      if (scheduledDate) {
        parsedScheduledDate = parseDateOnly(scheduledDate);
      }
      let parsedEstimatedCompletionDate = null;
      if (estimatedCompletionDate) {
        parsedEstimatedCompletionDate = parseDateOnly(estimatedCompletionDate);
      }
      const newTask = await tx.task.create({
        data: {
          title,
          description,
          size: parseInt(size),
          scheduledDate: parsedScheduledDate,
          parentTaskId: parentTaskId || null,
          customData,
          userId: user.id,
          priority: priority || null,
          category: category || null,
          scheduledTime: scheduledTime || null,
          estimatedDurationMinutes: estimatedDurationMinutes || null,
          estimatedCompletionDate: parsedEstimatedCompletionDate,
          goalTasks: {
            create: goalIds.map((goalId: string) => ({
              goal: {
                connect: {
                  id: goalId,
                },
              },
            })),
          },
        },
      });

      // Update progress for each parent goal atomically
      if (goalIds.length > 0) {
        for (const goalId of goalIds) {
          await recalculateGoalProgress(goalId, tx);
        }
      }

      await recordChange(tx, req, user.id, newTask.id, 'Created');
      // Fetch the task with relations
      return await tx.task.findUnique({
        where: { id: newTask.id },
        select: {
          id: true,
          title: true,
          description: true,
          size: true,
          isCompleted: true,
          scheduledDate: true,
          customData: true,
          createdAt: true,
          updatedAt: true,
          parentTaskId: true,
          parentTask: {
            select: {
              id: true,
              title: true,
            },
          },
          goalTasks: {
            select: {
              goal: {
                select: {
                  id: true,
                  title: true,
                },
              },
            },
          },
          subTasks: {
            select: {
              id: true,
              title: true,
              isCompleted: true,
            },
          },
        },
      });
    });

    res.status(201).json(task);
  } catch (error: any) {
    next(error);
  }
});

// PUT /api/tasks/:id - Update task (no longer handles goal linking)
router.put('/:id', requireScope(['write:tasks']), validateParams(taskIdParamSchema), validateBody(updateTaskSchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);

    // Verify task belongs to user
    const existingTask = await prisma.task.findFirst({
      where: { id: req.params.id, userId: user.id },
    });
    if (!existingTask) {
      const error = new Error('Task not found or access denied');
      (error as any).statusCode = 404;
      throw error;
    }

    const {
      title,
      description,
      size,
      scheduledDate,
      parentTaskId,
      customData,
      isCompleted,
      priority,
      category,
      scheduledTime,
      estimatedDurationMinutes,
      estimatedCompletionDate,
    } = req.body;

    // Validate parent task ownership and cycle freedom if provided
    if (parentTaskId !== undefined && parentTaskId !== null && parentTaskId !== '') {
      await validateParentTask(req.params.id, parentTaskId, user.id, prisma);
    }

    const updateData: any = {};

    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (size !== undefined) updateData.size = parseInt(size);
    if (scheduledDate !== undefined) {
      // Parse YYYY-MM-DD string for date-only field
      let parsedDate = null;
      if (scheduledDate) {
        parsedDate = parseDateOnly(scheduledDate);
      }
      updateData.scheduledDate = parsedDate;
    }
    if (parentTaskId !== undefined) updateData.parentTaskId = parentTaskId || null;
    if (customData !== undefined) updateData.customData = customData;
    if (isCompleted !== undefined) {
      updateData.isCompleted = isCompleted;
      updateData.completedAt = isCompleted ? new Date() : null;
    }
    if (priority !== undefined) updateData.priority = priority || null;
    if (category !== undefined) updateData.category = category || null;
    if (scheduledTime !== undefined) updateData.scheduledTime = scheduledTime || null;
    if (estimatedDurationMinutes !== undefined)
      updateData.estimatedDurationMinutes = estimatedDurationMinutes || null;
    if (estimatedCompletionDate !== undefined) {
      let parsedDate = null;
      if (estimatedCompletionDate) {
        parsedDate = parseDateOnly(estimatedCompletionDate);
      }
      updateData.estimatedCompletionDate = parsedDate;
    }

    const task = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updated = await tx.task.update({
        where: { id: req.params.id },
        data: updateData,
        include: taskWithGoals,
      });

      if (isCompleted !== undefined && isCompleted !== existingTask.isCompleted) {
        for (const gt of updated.goalTasks) {
          await recalculateGoalProgress(gt.goalId, tx);
        }
      }

      await recordChange(tx, req, user.id, updated.id,
        isCompleted === undefined || isCompleted === existingTask.isCompleted ? 'Edited' : isCompleted ? 'Completed' : 'Reopened');
      return updated;
    });

    res.json(task);
  } catch (error: any) {
    next(error);
  }
});

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', requireScope(['write:tasks']), validateParams(taskIdParamSchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);
    const { goalIds = [] } = req.body;

    // Fetch task state first to know if we need to decrease currentValue
    const existingTask = await prisma.task.findFirst({
      where: {
        id: req.params.id,
        userId: user.id,
      },
      select: { isCompleted: true, size: true },
    });

    if (!existingTask) {
      const error = new Error('Task not found or access denied');
      (error as any).statusCode = 404;
      throw error;
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Find linked goals BEFORE deleting the task to prevent cascade delete race condition
      const links = await tx.goalTask.findMany({
        where: { taskId: req.params.id },
        select: { goalId: true },
      });
      const effectiveGoalIds = goalIds && goalIds.length > 0 ? goalIds : links.map((l) => l.goalId);

      // Delete the task (cascades to GoalTask)
      await tx.task.delete({
        where: { id: req.params.id },
      });

      // Recalculate progress atomically for all affected goals
      for (const goalId of effectiveGoalIds) {
        await recalculateGoalProgress(goalId, tx);
      }
    });

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks/:id/set-in-progress - independent of goal completion progress
router.post('/:id/set-in-progress', requireScope(['write:tasks']), validateParams(taskIdParamSchema), validateBody(setTaskInProgressSchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);
    const { isInProgress } = req.body;
    const { changed, task } = await prisma.$transaction(async (tx) => {
      const changed = await tx.task.updateMany({
        where: { id: req.params.id, userId: user.id, isCompleted: false },
        data: { isInProgress },
      });
      if (changed.count) await recordChange(tx, req, user.id, req.params.id, isInProgress ? 'Started' : 'Stopped');
      const task = await tx.task.findFirst({ where: { id: req.params.id, userId: user.id }, include: taskWithGoals });
      return { changed, task };
    });
    if (!task) return res.status(404).json({ error: 'Task not found or access denied' });
    if (!changed.count || task.isCompleted) return res.status(409).json({ error: 'Reopen the completed task before changing its progress state' });
    return res.json(task);
  } catch (error) { next(error); }
});

// POST /api/tasks/:id/set-completion - Idempotent completion state setter
router.post(
  '/:id/set-completion',
  requireScope(['write:tasks']),
  validateParams(taskIdParamSchema),
  validateBody(setTaskCompletionSchema),
  async (req, res, next) => {
    try {
      const user = await ensureUser(req);
      const { isCompleted } = req.body;

      const updatedTask = await executeSetTaskCompletion(req.params.id, user.id, isCompleted, req);
      res.json(updatedTask);
    } catch (error: any) {
      next(error);
    }
  }
);

// POST /api/tasks/:id/complete - Toggle completion (legacy compatible)
router.post('/:id/complete', requireScope(['write:tasks']), validateParams(taskIdParamSchema), async (req, res, next) => {
  try {
    const user = await ensureUser(req);

    const task = await prisma.task.findFirst({
      where: {
        id: req.params.id,
        userId: user.id,
      },
      select: { isCompleted: true },
    });

    if (!task) {
      const error = new Error('Task not found or access denied');
      (error as any).statusCode = 404;
      throw error;
    }

    const updatedTask = await executeSetTaskCompletion(req.params.id, user.id, !task.isCompleted, req);
    res.json(updatedTask);
  } catch (error: any) {
    next(error);
  }
});

// GET /api/tasks/scheduled/:date - Get tasks for date
router.get(
  '/scheduled/:date',
  requireScope(['read:tasks']),
  validateParams(scheduledDateParamSchema),
  async (req, res, next) => {
    try {
      const user = await ensureUser(req);
      const startOfDay = parseDateOnly(req.params.date);
      const nextDay = new Date(startOfDay);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);

      const tasks = await prisma.task.findMany({
        where: {
          userId: user.id,
          scheduledDate: {
            gte: startOfDay,
            lt: nextDay,
          },
        },
        include: taskWithGoals,
        orderBy: {
          createdAt: 'asc',
        },
      });

      res.json(tasks);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/tasks/unscheduled - Get unscheduled tasks
router.get('/unscheduled/list', requireScope(['read:tasks']), async (req, res, next) => {
  try {
    const user = await ensureUser(req);

    const tasks = await prisma.task.findMany({
      where: {
        userId: user.id,
        scheduledDate: null,
        isCompleted: false,
      },
      include: taskWithGoals,
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.json(tasks);
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks/:id/link-goal - Link task to a goal
router.post(
  '/:id/link-goal',
  requireScope(['write:tasks']),
  validateParams(taskIdParamSchema),
  validateBody(linkGoalSchema),
  async (req, res, next) => {
    try {
      const user = await ensureUser(req);
      const { goalId } = req.body;

      await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Verify task belongs to user
        const task = await tx.task.findFirst({
          where: { id: req.params.id, userId: user.id },
        });
        if (!task) {
          const error = new Error('Task not found or access denied');
          (error as any).statusCode = 404;
          throw error;
        }

        // Verify goal belongs to user
        const goal = await tx.goal.findFirst({
          where: { id: goalId, userId: user.id },
          select: { targetValue: true },
        });
        if (!goal) {
          const error = new Error('Goal not found or access denied');
          (error as any).statusCode = 404;
          throw error;
        }

        // Check if link already exists
        const existing = await tx.goalTask.findFirst({
          where: { taskId: req.params.id, goalId },
        });

        if (existing) {
          const error = new Error('Task is already linked to this goal');
          (error as any).statusCode = 400;
          throw error;
        }

        // Create the link
        await tx.goalTask.create({
          data: { goalId, taskId: req.params.id },
        });

        await recordChange(tx, req, user.id, req.params.id, 'Linked goal');
        await recalculateGoalProgress(goalId, tx);
      });

      // Return updated task
      const task = await prisma.task.findUnique({
        where: { id: req.params.id },
        include: taskWithGoals,
      });

      res.json(task);
    } catch (error: any) {
      next(error);
    }
  }
);

// POST /api/tasks/:id/unlink-goal - Unlink task from a goal
router.post(
  '/:id/unlink-goal',
  requireScope(['write:tasks']),
  validateParams(taskIdParamSchema),
  validateBody(unlinkGoalSchema),
  async (req, res, next) => {
    try {
      const user = await ensureUser(req);
      const { goalId } = req.body;

      await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Verify task belongs to user
        const task = await tx.task.findFirst({
          where: { id: req.params.id, userId: user.id },
          select: { isCompleted: true, size: true },
        });
        if (!task) {
          const error = new Error('Task not found or access denied');
          (error as any).statusCode = 404;
          throw error;
        }

        // Verify goal belongs to user and fetch its properties
        const goal = await tx.goal.findFirst({
          where: { id: goalId, userId: user.id },
          select: { targetValue: true, currentValue: true },
        });
        if (!goal) {
          const error = new Error('Goal not found or access denied');
          (error as any).statusCode = 404;
          throw error;
        }

        // Delete the link
        const deleted = await tx.goalTask.deleteMany({
          where: { taskId: req.params.id, goalId },
        });

        if (deleted.count === 0) {
          const error = new Error('Task is not linked to this goal');
          (error as any).statusCode = 400;
          throw error;
        }

        await recordChange(tx, req, user.id, req.params.id, 'Unlinked goal');
        await recalculateGoalProgress(goalId, tx);
      });

      // Return updated task
      const task = await prisma.task.findUnique({
        where: { id: req.params.id },
        include: taskWithGoals,
      });

      res.json(task);
    } catch (error: any) {
      next(error);
    }
  }
);

// POST /api/tasks/:id/schedule - Schedule or unschedule a task
router.post(
  '/:id/schedule',
  requireScope(['write:tasks']),
  validateParams(taskIdParamSchema),
  validateBody(scheduleTaskSchema),
  async (req, res, next) => {
    try {
      const user = await ensureUser(req);
      const { scheduledDate } = req.body;

      // Verify task belongs to user
      const existingTask = await prisma.task.findFirst({
        where: { id: req.params.id, userId: user.id },
      });
      if (!existingTask) {
        const error = new Error('Task not found or access denied');
        (error as any).statusCode = 404;
        throw error;
      }

      // Parse YYYY-MM-DD string for date-only field
      let parsedDate = null;
      if (scheduledDate) {
        parsedDate = parseDateOnly(scheduledDate);
      }

      const task = await prisma.$transaction(async (tx) => {
        const updated = await tx.task.update({
          where: { id: req.params.id, userId: user.id },
          data: { scheduledDate: parsedDate },
          include: taskWithGoals,
        });
        await recordChange(tx, req, user.id, updated.id, 'Rescheduled');
        return updated;
      });

      res.json({
        success: true,
        task,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
