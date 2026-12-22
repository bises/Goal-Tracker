// ==========================================
// Goal Tracker — Shared Type Definitions
// ==========================================
// These types are used by both web and mobile clients.
// Keep in sync with the Prisma schema in apps/api/prisma/schema.prisma.

// --- Enums / Union Types ---

export type GoalScope = 'YEARLY' | 'MONTHLY' | 'WEEKLY' | 'STANDALONE';

export type GoalType = 'TOTAL_TARGET' | 'FREQUENCY';

export type GoalProgressMode = 'AUTOMATIC' | 'COMPLETED_SUBGOALS';

export type FrequencyType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export type TaskPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export type TaskCategory =
  | 'WORK'
  | 'PERSONAL'
  | 'HEALTH'
  | 'LEARNING'
  | 'FINANCE'
  | 'SOCIAL'
  | 'HOUSEHOLD'
  | 'OTHER';

export type TaskEvent =
  | 'TaskCompleted'
  | 'TaskUncompleted'
  | 'TaskDeleted'
  | 'TaskUnlinked'
  | 'TaskEdited';

// --- Core Models ---

export interface TaskChange {
  id: number;
  operation: string;
  occurredAt: string;
  actorKind: 'USER' | 'AGENT' | 'APPLICATION' | 'UNVERIFIED';
  clientName?: string | null;
  agentName: string | null;
}

export function taskActorLabel(change?: TaskChange): string {
  if (change?.actorKind === 'USER') return 'You (direct client)';
  if (change?.actorKind === 'AGENT' && change.agentName) return change.agentName + ' on your behalf';
  if (change?.actorKind === 'APPLICATION' && change.clientName) {
    return change.clientName + ' app (actor unverified)';
  }
  return 'Unverified actor';
}

export interface Task {
  history?: TaskChange[];
  id: string;
  title: string;
  description?: string;
  size: number;
  isCompleted: boolean;
  isInProgress?: boolean;
  completedAt?: string;
  scheduledDate?: string;

  priority?: TaskPriority;
  category?: TaskCategory;
  scheduledTime?: string;
  estimatedDurationMinutes?: number;
  estimatedCompletionDate?: string;

  // Relationships
  goalTasks?: GoalTask[];
  parentTaskId?: string;
  parentTask?: Partial<Task>;
  subTasks?: Partial<Task>[];
  customData?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalTask {
  id: string;
  goalId: string;
  taskId: string;
  goal?: Partial<Goal>;
  task?: Partial<Task>;
  createdAt: string;
}

export interface Goal {
  id: string;
  title: string;
  description?: string;
  type: GoalType;
  progressMode?: GoalProgressMode;
  targetValue?: number;
  currentValue: number;
  frequencyTarget?: number;
  frequencyType?: FrequencyType;
  startDate: string;
  endDate?: string;
  stepSize?: number;
  customDataLabel?: string;

  // Hierarchy
  parentId?: string;
  parent?: Partial<Goal>;
  children?: Partial<Goal>[];

  // Linked tasks (many-to-many)
  goalTasks?: GoalTask[];

  // Scope
  scope: GoalScope;

  progress: Progress[];

  progressSummary?: ProgressSummary;

  isMarkedComplete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Progress {
  id: string;
  value: number;
  date: string;
  note?: string;
  customData?: string;
}

export interface ProgressSummary {
  percentComplete: number;
  taskTotals?: {
    totalCount: number;
    completedCount: number;
    totalSize: number;
    completedSize: number;
  };
  manualTotals: {
    currentValue: number;
    targetValue?: number;
  };
}

// --- API Response Types ---

export interface GoalTasksResponse {
  goalTasks: {
    task: {
      id: string;
      title: string;
      description?: string;
      size: number;
      isCompleted: boolean;
      scheduledDate?: string;
      completedAt?: string;
    };
  }[];
  children: {
    id: string;
    title: string;
    description?: string;
    scope: string;
    progressMode?: GoalProgressMode;
    targetValue: number;
    currentValue: number;
    parentId: string | null;
    isMarkedComplete: boolean;
    createdAt: string;
    updatedAt: string;
  }[];
}

export interface PaginatedResponse<T> {
  tasks: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export type PaginatedTasksResponse = PaginatedResponse<Task>;
