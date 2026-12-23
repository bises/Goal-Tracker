import { formatScheduledDate, formatTimestamp } from '@goal-tracker/shared';
import { format } from 'date-fns';
import {
  Calendar,
  CalendarOff,
  Check,
  Edit2,
  History,
  LinkIcon,
  MoreHorizontal,
  Clock3,
  Target,
  Flag,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { taskApi } from '../api';
import { useToast } from '../contexts/ToastContext';
import { Goal, Task, TaskCategory } from '../types';
import { parseLocalDate } from '../utils/dateUtils';

import { TaskEditSheet } from './TaskEditSheet';
import { Button } from './ui/button';
import { CustomCalendar } from './ui/custom-calendar';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import { Spinner } from './ui/spinner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';

// ── Props ──────────────────────────────────────────────────────
interface TaskCardProps {
  task: Task;
  availableGoals?: Goal[];
  showActions?: boolean;
  today?: boolean;
  details?: boolean;
  onTaskUpdated?: () => void;
  /** When provided, shows an "Unlink" option in the menu (useful when goalTasks isn't populated on the task). */
  onUnlink?: () => void;
}

// ── Helpers ────────────────────────────────────────────────────
const getCategoryLabel = (category?: TaskCategory): string => {
  if (!category) return '';
  const labelMap: Record<TaskCategory, string> = {
    WORK: 'Work',
    PERSONAL: 'Personal',
    HEALTH: 'Health',
    LEARNING: 'Learning',
    FINANCE: 'Finance',
    SOCIAL: 'Social',
    HOUSEHOLD: 'Household',
    OTHER: 'Other',
  };
  return labelMap[category] || '';
};

export function formatDuration(minutes: number): string {
  if (minutes % 1440 === 0) return minutes / 1440 + (minutes === 1440 ? ' day' : ' days');
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return rest + ' min';
  return rest ? hours + ' hr ' + rest + ' min' : hours + (hours === 1 ? ' hour' : ' hours');
}
export function formatTaskTime(time?: string) {
  return time && /^([01]\d|2[0-3]):[0-5]\d/.test(time)
    ? format(new Date('2000-01-01T' + time.slice(0, 5)), 'h:mm a')
    : undefined;
}

// ── Component ──────────────────────────────────────────────────
export const TaskCard = ({
  task,
  availableGoals = [],
  showActions = true,
  today = false,
  details = false,
  onTaskUpdated,
  onUnlink,
}: TaskCardProps) => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);
  const [isEditSheetOpen, setIsEditSheetOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [optimisticCompleted, setOptimisticCompleted] = useState(task?.isCompleted ?? false);
  const [inProgress, setInProgress] = useState(task?.isInProgress ?? false);

  useEffect(() => {
    if (task) {
      setOptimisticCompleted(task.isCompleted);
    }
  }, [task?.isCompleted]);

  useEffect(() => {
    setInProgress(task?.isInProgress ?? false);
  }, [task?.isInProgress]);

  if (!task) return null;

  const isCompleted = optimisticCompleted;
  const isBusy = isLoading || isToggling;
  const time = formatTaskTime(task.scheduledTime);
  const hasSchedule = !!task.scheduledDate;
  const linkedGoals = task.goalTasks?.filter((gt) => gt.goal) || [];

  // ── Actions ────────────────────────────────────────────────
  const notify = () => onTaskUpdated?.();

  const handleInProgress = async () => {
    if (isBusy) return;
    setIsLoading(true);
    try {
      const updated = await taskApi.setInProgress(task.id, !inProgress);
      setInProgress(updated.isInProgress ?? false);
      showToast(
        updated.isInProgress ? 'Task marked in progress' : 'Task marked pending',
        'success'
      );
      notify();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update task', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isBusy) return;

    const previous = optimisticCompleted;
    const next = !previous;

    // 1. Optimistic update
    setOptimisticCompleted(next);
    setIsToggling(true);

    try {
      await taskApi.toggleComplete(task.id);
      if (next) setInProgress(false);
      showToast(next ? '✓ Task marked completed!' : '↺ Task marked incomplete', 'success');
      notify();
    } catch (err) {
      // 2. Rollback on error
      setOptimisticCompleted(previous);
      const errMsg = err instanceof Error ? err.message : 'Failed to update task';
      showToast(`✗ ${errMsg}`, 'error');
      console.error('Failed to toggle task:', err);
    } finally {
      setIsToggling(false);
    }
  };

  const handleRescheduleDate = async (date: Date | undefined) => {
    if (!date || isLoading) return;
    try {
      setIsLoading(true);
      const dateStr = format(date, 'yyyy-MM-dd');
      await taskApi.scheduleTask(task.id, dateStr);
      setIsRescheduleOpen(false);
      showToast('📅 Task rescheduled', 'success');
      notify();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to reschedule task';
      showToast(`✗ ${errMsg}`, 'error');
      console.error('Failed to reschedule task:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnschedule = async () => {
    if (isLoading) return;
    try {
      setIsLoading(true);
      await taskApi.updateTask(task.id, {
        scheduledDate: null as any,
        scheduledTime: null as any,
      });
      setIsRescheduleOpen(false);
      showToast('Task moved to unscheduled', 'info');
      notify();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to unschedule task';
      showToast(`✗ ${errMsg}`, 'error');
      console.error('Failed to unschedule task:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnlinkGoal = async (goalId: string) => {
    if (isLoading) return;
    try {
      setIsLoading(true);
      await taskApi.unlinkGoal(task.id, goalId);
      showToast('Task unlinked from goal', 'info');
      notify();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to unlink goal';
      showToast(`✗ ${errMsg}`, 'error');
      console.error('Failed to unlink goal:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async () => {
    if (isLoading) return;
    try {
      setIsLoading(true);
      const goalIds = linkedGoals.map((gt) => gt.goal!.id!);
      await taskApi.deleteTask(task.id, goalIds);
      setIsDeleteConfirmOpen(false);
      showToast('Task deleted', 'info');
      if (details) navigate('/tasks', { replace: true });
      else notify();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to delete task';
      showToast(`✗ ${errMsg}`, 'error');
      console.error('Failed to delete task:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleEditSave = async () => {
    setIsEditSheetOpen(false);
    notify();
  };

  return (
    <>
      <article
        className={details ? 'task-row task-heading' : 'task-row'}
        data-complete={isCompleted}
        aria-busy={isBusy}
      >
        <button
          className="task-toggle"
          onClick={handleToggle}
          disabled={isBusy}
          aria-description={task.title}
          aria-label={isCompleted ? 'Mark incomplete' : 'Mark complete'}
          title={task.title}
        >
          <span>
            {isToggling ? (
              <Spinner className="size-3.5" />
            ) : (
              isCompleted && <Check size={14} strokeWidth={3} />
            )}
          </span>
        </button>
        {details ? (
          <div className="task-copy">
            <span className="text-sm font-semibold text-primary">
              {isCompleted ? 'Completed' : inProgress ? 'In progress' : 'Pending'}
            </span>
            <h1>{task.title}</h1>
          </div>
        ) : (
          <Link className="task-copy" to={'/tasks/' + encodeURIComponent(task.id)}>
            <strong>{task.title}</strong>
            <span className="task-meta">
              {!isCompleted && inProgress && <span className="status-started">In progress</span>}
              {!today &&
                (isCompleted && task.completedAt ? (
                  <span>
                    <Check size={13} />
                    {formatTimestamp(task.completedAt)}
                  </span>
                ) : task.scheduledDate ? (
                  <span>
                    <Calendar size={13} />
                    {formatScheduledDate(task.scheduledDate)}
                  </span>
                ) : (
                  <span>Unscheduled</span>
                ))}
              {time && (
                <span>
                  <Clock3 size={13} />
                  {time}
                </span>
              )}
              {!!task.estimatedDurationMinutes && (
                <span>{formatDuration(task.estimatedDurationMinutes)}</span>
              )}
              {task.category && (
                <span className="category" data-category={task.category}>
                  {getCategoryLabel(task.category)}
                </span>
              )}
              {linkedGoals.length > 0 && (
                <span>
                  <Target size={13} />
                  {linkedGoals[0].goal?.title || 'Linked goal'}
                  {linkedGoals.length > 1 && ' +' + (linkedGoals.length - 1)}
                </span>
              )}
            </span>
          </Link>
        )}
        {details && (
          <Button variant="outline" className="min-h-11" onClick={() => setIsEditSheetOpen(true)}>
            <Edit2 />
            Edit task
          </Button>
        )}
        {!details && !isCompleted && task.priority && (
          <span
            className="priority"
            data-priority={task.priority}
            title={task.priority.toLowerCase() + ' priority'}
          >
            <Flag
              size={15}
              fill="currentColor"
              aria-label={task.priority.toLowerCase() + ' priority'}
            />
          </span>
        )}
        {/* ··· Menu */}
        {showActions && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                disabled={isBusy}
                aria-label="Task actions"
                aria-description={task.title}
                className="more-button"
              >
                <MoreHorizontal size={19} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => setIsEditSheetOpen(true)} disabled={isBusy}>
                <Edit2 size={14} />
                <span>Edit</span>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to={`/tasks/${encodeURIComponent(task.id)}#history`}>
                  <History size={14} />
                  <span>Change history</span>
                </Link>
              </DropdownMenuItem>

              {!isCompleted && (
                <DropdownMenuItem onClick={handleInProgress} disabled={isBusy}>
                  {inProgress ? 'Mark pending' : 'Mark in progress'}
                </DropdownMenuItem>
              )}

              {!isCompleted && (
                <DropdownMenuItem onClick={() => setIsRescheduleOpen(true)} disabled={isBusy}>
                  <Calendar size={14} />
                  <span>Reschedule</span>
                </DropdownMenuItem>
              )}

              {!isCompleted && hasSchedule && (
                <DropdownMenuItem onClick={handleUnschedule} disabled={isBusy}>
                  <CalendarOff size={14} />
                  <span>Unschedule</span>
                </DropdownMenuItem>
              )}

              {linkedGoals.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  {linkedGoals.length === 1 ? (
                    <DropdownMenuItem
                      onClick={() => handleUnlinkGoal(linkedGoals[0].goal!.id!)}
                      disabled={isBusy}
                      className="text-warning"
                    >
                      <LinkIcon size={14} />
                      <span className="truncate">Unlink from {linkedGoals[0].goal?.title}</span>
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger disabled={isBusy}>
                        <LinkIcon size={14} />
                        <span>Unlink from goal</span>
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {linkedGoals.map((gt) => (
                          <DropdownMenuItem
                            key={gt.goal!.id}
                            onClick={() => handleUnlinkGoal(gt.goal!.id!)}
                            disabled={isBusy}
                          >
                            🎯 {gt.goal?.title}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                </>
              )}

              {linkedGoals.length === 0 && onUnlink && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onUnlink} disabled={isBusy} className="text-warning">
                    <LinkIcon size={14} />
                    <span>Unlink from goal</span>
                  </DropdownMenuItem>
                </>
              )}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setIsDeleteConfirmOpen(true)}
                disabled={isBusy}
                style={{ color: 'var(--destructive)' }}
              >
                <Trash2 size={14} />
                <span>Delete</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </article>
      {/* ── Reschedule Calendar Dialog ── */}
      <Dialog open={isRescheduleOpen} onOpenChange={setIsRescheduleOpen}>
        <DialogContent
          className="w-[calc(100vw-2rem)] max-w-md p-0 overflow-hidden"
          style={{ background: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
        >
          <DialogTitle className="sr-only">Reschedule Task</DialogTitle>
          <CustomCalendar
            selected={hasSchedule ? parseLocalDate(task.scheduledDate!) : undefined}
            defaultMonth={hasSchedule ? parseLocalDate(task.scheduledDate!) : new Date()}
            fromYear={2020}
            toYear={2030}
            onSelect={handleRescheduleDate}
          />
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirmation Dialog ── */}
      <Dialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
        <DialogContent
          className="w-[calc(100vw-2rem)] max-w-sm p-6"
          style={{ background: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
        >
          <DialogTitle className="sr-only">Delete Task</DialogTitle>
          <div className="text-center">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3"
              style={{ background: 'var(--destructive-bg)' }}
            >
              <Trash2 size={24} style={{ color: 'var(--destructive)' }} />
            </div>
            <h3
              className="text-lg font-bold font-display mb-1"
              style={{ color: 'var(--deep-charcoal)' }}
            >
              Delete Task
            </h3>
            <p className="text-sm mb-4" style={{ color: 'var(--warm-gray)' }}>
              Are you sure you want to delete &ldquo;{task.title}&rdquo;? This cannot be undone.
            </p>
            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1 rounded-xl"
                onClick={() => setIsDeleteConfirmOpen(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button
                className="flex-1 rounded-xl text-destructive-foreground flex items-center justify-center gap-1.5"
                style={{ background: 'var(--destructive)' }}
                onClick={handleDelete}
                disabled={isLoading}
              >
                {isLoading ? <Spinner className="w-4 h-4 text-destructive-foreground" /> : null}
                Delete
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Edit Sheet ── */}
      {isEditSheetOpen && (
        <TaskEditSheet
          isOpen={isEditSheetOpen}
          onClose={() => setIsEditSheetOpen(false)}
          task={task}
          onSave={handleEditSave}
          availableGoals={availableGoals}
        />
      )}
    </>
  );
};
