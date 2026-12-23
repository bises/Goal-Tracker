import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Edit2,
  Eye,
  Link,
  MoreHorizontal,
  Plus,
  Target,
  Trash2,
  CalendarDays,
  Mountain,
  Flag,
  Check,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGoalContext } from '../contexts/GoalContext';
import { Goal } from '../types';
import { AddProgressSheet } from './AddProgressSheet';
import { BulkTaskSheet } from './BulkTaskSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { GoalEditSheet } from './GoalEditSheet';
import { LinkTasksSheet } from './LinkTasksSheet';

interface GoalCardProps {
  goal: Goal;
  onUpdate: () => void;
  variant?: 'default' | 'compact';
}

const scopeIcons = { YEARLY: Mountain, MONTHLY: CalendarDays, WEEKLY: Flag, STANDALONE: Target };

export const GoalCard = ({ goal, onUpdate, variant = 'default' }: GoalCardProps) => {
  const navigate = useNavigate();
  const { deleteGoal } = useGoalContext();
  const [isEditing, setIsEditing] = useState(false);
  const [isLogging, setIsLogging] = useState(false);
  const [isCreatingTasks, setIsCreatingTasks] = useState(false);
  const [isLinkingTasks, setIsLinkingTasks] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleDelete = async () => {
    await deleteGoal(goal.id);
    onUpdate();
  };

  const displayCurrent =
    goal.targetValue && goal.progressMode !== 'COMPLETED_SUBGOALS'
      ? Math.min(goal.currentValue, goal.targetValue)
      : goal.currentValue;

  const percent = goal.isMarkedComplete
    ? 100
    : Math.round(
        Math.max(
          0,
          Math.min(
            100,
            goal.progressSummary?.percentComplete ??
              (goal.targetValue ? (displayCurrent / goal.targetValue) * 100 : 0)
          )
        )
      );
  const Icon = goal.isMarkedComplete ? Check : scopeIcons[goal.scope] || Target;
  const compact = variant === 'compact';
  return (
    <>
      <article className={compact ? 'goal-row' : 'goal-row surface'} data-scope={goal.scope}>
        <div className="goal-line">
          <button className="goal-link" onClick={() => navigate('/goals/' + goal.id)}>
            <span className="goal-symbol">
              <Icon size={21} />
            </span>
            <span className="goal-info">
              <strong>{goal.title}</strong>
              <span className="meter">
                <span style={{ width: percent + '%' }} />
              </span>
              <span className="goal-meta">
                {goal.isMarkedComplete ? 'Completed' : goal.scope.toLowerCase()} · {displayCurrent}
                {goal.targetValue ? ' / ' + goal.targetValue : ''}
              </span>
            </span>
            <span className="goal-percent">{percent}%</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className="more-button" aria-label={'Actions for ' + goal.title}>
              <MoreHorizontal size={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setIsLogging(true)}>
                <Plus />
                Log Progress
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIsEditing(true)}>
                <Edit2 />
                Edit Goal
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/goals/' + goal.id)}>
                <Eye />
                View Details
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive" onClick={() => setShowDeleteConfirm(true)}>
                <Trash2 />
                Delete Goal
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {!compact && (
          <>
            {goal.description && (
              <p className="text-sm line-clamp-2 break-words">{goal.description}</p>
            )}
            <p className="text-sm text-muted-foreground break-words">
              {goal.type === 'TOTAL_TARGET' ? 'Total target' : 'Frequency'}
              {goal.parent?.title && ' · ' + goal.parent.title}
              {!!goal.goalTasks?.length && ' · ' + goal.goalTasks.length + ' linked tasks'}
              {!!goal.children?.length && ' · ' + goal.children.length + ' subgoals'}
            </p>
            <div className="goal-actions">
              <button onClick={() => setIsLogging(true)}>
                <Plus />
                Log progress
              </button>
              <button onClick={() => setIsLinkingTasks(true)}>
                <Link />
                Link
              </button>
              {(goal.scope === 'MONTHLY' || goal.scope === 'YEARLY') && (
                <button onClick={() => setIsCreatingTasks(true)}>
                  <Plus />
                  Tasks
                </button>
              )}
            </div>
          </>
        )}
      </article>
      {/* Modals */}
      {isEditing && (
        <GoalEditSheet
          isOpen={isEditing}
          onClose={() => setIsEditing(false)}
          goal={goal}
          onSave={() => {
            onUpdate();
            setIsEditing(false);
          }}
        />
      )}

      {isLogging && (
        <AddProgressSheet
          isOpen={isLogging}
          onClose={() => setIsLogging(false)}
          goal={goal}
          onUpdated={onUpdate}
        />
      )}

      {isCreatingTasks && (
        <BulkTaskSheet
          isOpen={isCreatingTasks}
          onClose={() => setIsCreatingTasks(false)}
          parentGoal={goal}
          onCreated={onUpdate}
        />
      )}

      {isLinkingTasks && (
        <LinkTasksSheet
          isOpen={isLinkingTasks}
          onClose={() => setIsLinkingTasks(false)}
          goal={goal}
          onTasksLinked={onUpdate}
        />
      )}

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title="Delete Goal"
        description="Are you sure you want to delete this goal? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        variant="destructive"
      />
    </>
  );
};
