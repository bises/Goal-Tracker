import { z } from 'zod';
import { parseDateOnly } from '@goal-tracker/shared';

export const TaskPriorityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const TaskCategoryEnum = z.enum([
  'WORK',
  'PERSONAL',
  'HEALTH',
  'LEARNING',
  'FINANCE',
  'SOCIAL',
  'HOUSEHOLD',
  'OTHER',
]);

const dateStringRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeStringRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const postgresIntMax = 2147483647;

export const dateStringSchema = z
  .string({ invalid_type_error: 'Date must be a string' })
  .regex(dateStringRegex, 'Date must be in YYYY-MM-DD format')
  .refine(
    (val) => {
      try {
        parseDateOnly(val);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Invalid calendar date' }
  );

export const optionalDateStringSchema = dateStringSchema
  .optional()
  .nullable()
  .or(z.literal(''))
  .transform((val) => (val === '' ? null : val));

const taskSizeNumber = z.number().int().min(1, 'Size must be at least 1').max(postgresIntMax);
const estimatedDuration = z.number().int().min(0).max(postgresIntMax).optional().nullable();

export const taskSizeSchema = z.union([
  taskSizeNumber,
  z
    .string()
    .regex(/^\d+$/, 'Size must be a positive integer')
    .transform(Number)
    .pipe(taskSizeNumber),
]);

export const createTaskSchema = z.object({
  title: z
    .string({ required_error: 'Title is required' })
    .trim()
    .min(1, 'Title is required'),
  description: z.string().optional().nullable(),
  size: taskSizeSchema.optional().default(1),
  scheduledDate: optionalDateStringSchema,
  goalIds: z.array(z.string().min(1)).optional().default([]),
  parentTaskId: z
    .string()
    .min(1)
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  customData: z.string().optional().nullable(),
  priority: TaskPriorityEnum.optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  category: TaskCategoryEnum.optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  scheduledTime: z
    .string()
    .regex(timeStringRegex, 'scheduledTime must be HH:MM or HH:MM:SS')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  estimatedDurationMinutes: estimatedDuration,
  estimatedCompletionDate: optionalDateStringSchema,
});

export const updateTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be empty')
    .optional(),
  description: z.string().optional().nullable(),
  size: taskSizeSchema.optional(),
  scheduledDate: optionalDateStringSchema,
  parentTaskId: z
    .string()
    .min(1)
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  customData: z.string().optional().nullable(),
  isCompleted: z.boolean().optional(),
  priority: TaskPriorityEnum.optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  category: TaskCategoryEnum.optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  scheduledTime: z
    .string()
    .regex(timeStringRegex, 'scheduledTime must be HH:MM or HH:MM:SS')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val === '' ? null : val)),
  estimatedDurationMinutes: estimatedDuration,
  estimatedCompletionDate: optionalDateStringSchema,
});

export const setTaskCompletionSchema = z.object({
  isCompleted: z.boolean({
    required_error: 'Field isCompleted (boolean) is required',
    invalid_type_error: 'Field isCompleted (boolean) is required',
  }),
});

export const setTaskInProgressSchema = z.object({ isInProgress: z.boolean() }).strict();

export const linkGoalSchema = z.object({
  goalId: z
    .string({ required_error: 'goalId is required' })
    .min(1, 'goalId is required'),
});

export const unlinkGoalSchema = z.object({
  goalId: z
    .string({ required_error: 'goalId is required' })
    .min(1, 'goalId is required'),
});

export const scheduleTaskSchema = z.object({
  scheduledDate: optionalDateStringSchema,
});

export const deleteGoalIdsSchema = z.object({
  goalIds: z.array(z.string().min(1)).optional().default([]),
});

export const taskIdParamSchema = z.object({
  id: z.string().min(1, 'Task ID is required'),
});

export const scheduledDateParamSchema = z.object({
  date: dateStringSchema,
});

export const listTasksQuerySchema = z
  .object({
    status: z.enum(['completed', 'pending', 'in_progress', 'all']).optional(),
    page: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.number().int().min(1))
      .optional(),
    limit: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(100))
      .optional(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Must be a valid YYYY-MM month').optional(),
    date: dateStringSchema.optional(),
    unscheduled: z.enum(['true', 'false']).optional(),
    goalId: z.string().min(1).optional(),
  })
  .passthrough();
