import { format } from 'date-fns';
import { CalendarIcon, RefreshCw, ServerOff, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PaginatedTasksResponse, taskApi } from '../api';
import { SquircleCard } from '../components/SquircleCard';
import { TaskCard } from '../components/TaskCard';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { CustomCalendar } from '../components/ui/custom-calendar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { PaginationBar } from '../components/ui/PaginationBar';
import { Spinner } from '../components/ui/spinner';
import { useGoalContext } from '../contexts/GoalContext';
import { Task } from '../types';

const taskLabels = { pending: 'Pending', in_progress: 'In progress', completed: 'Completed' };
type TaskStatus = keyof typeof taskLabels;

const TASKS_PER_PAGE = 10;

const isValidTab = (value: string | null): value is TaskStatus =>
  value === 'pending' || value === 'completed' || value === 'in_progress';

const formatDateDisplay = (date: string) => format(new Date(date + 'T00:00:00'), 'MMMM d, yyyy');

export const TasksPage = ({ taskVersion = 0 }: { taskVersion?: number }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { goals, fetchGoals } = useGoalContext();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TaskStatus>(
    isValidTab(initialTab) ? initialTab : 'pending'
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(searchParams.get('date') || null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [fetchTrigger, setFetchTrigger] = useState(0);

  const refetch = useCallback(() => setFetchTrigger((c) => c + 1), []);

  // Fetch tasks whenever filters or fetchTrigger change
  useEffect(() => {
    let cancelled = false;

    const fetchTasks = async () => {
      try {
        setLoading(true);
        const data = await taskApi.fetchTasks({
          status: activeTab,
          page,
          limit: TASKS_PER_PAGE,
          ...(selectedDate && { date: selectedDate }),
        });

        if (cancelled) return;
        const paginatedData = data as PaginatedTasksResponse;
        if (page > 1 && !paginatedData.tasks.length && page > paginatedData.pagination.totalPages) {
          setPage(Math.max(1, paginatedData.pagination.totalPages));
          return;
        }
        setTasks(paginatedData.tasks);
        setTotalPages(paginatedData.pagination.totalPages);
        setTotal(paginatedData.pagination.total);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to connect to server');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchTasks();
    return () => {
      cancelled = true;
    };
  }, [activeTab, page, selectedDate, fetchTrigger, taskVersion]);

  // Sync search params → state for browser back/forward and in-app navigation
  useEffect(() => {
    const tab = searchParams.get('tab');
    const date = searchParams.get('date');
    setPage(1);
    setActiveTab(isValidTab(tab) ? tab : 'pending');
    if ((date ?? null) !== selectedDate) setSelectedDate(date);
  }, [searchParams]);

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  const handleTabChange = (tab: TaskStatus) => {
    setActiveTab(tab);
    setPage(1);
    setSearchParams({
      tab,
      ...(selectedDate && { date: selectedDate }),
    });
  };

  const handleDateChange = (date: string | null) => {
    setSelectedDate(date);
    setPage(1);
    setSearchParams({
      tab: activeTab,
      ...(date && { date }),
    });
    setIsDatePickerOpen(false);
  };

  const handleCalendarSelect = (date: Date | undefined) => {
    if (date) handleDateChange(format(date, 'yyyy-MM-dd'));
  };

  return (
    <main className="page-stack">
      <h1>Tasks</h1>
      <div className="toolbar">
        <div className="segments" role="group" aria-label="Task status">
          {(Object.keys(taskLabels) as TaskStatus[]).map((tab) => (
            <button key={tab} aria-pressed={activeTab === tab} onClick={() => handleTabChange(tab)}>
              {taskLabels[tab]} {activeTab === tab && !loading && !error && '(' + total + ')'}
            </button>
          ))}
        </div>
        <div className="flex items-center flex-wrap gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => setIsDatePickerOpen(true)}>
            <CalendarIcon />
            {selectedDate ? formatDateDisplay(selectedDate) : 'Filter by date'}
          </Button>
          {selectedDate && (
            <Button
              variant="ghost"
              className="min-h-11"
              aria-label="Clear date"
              onClick={() => handleDateChange(null)}
            >
              <XCircle />
              Clear
            </Button>
          )}
        </div>
      </div>
      {error && (
        <Alert variant="destructive">
          <ServerOff />
          <AlertTitle>Couldn’t load tasks</AlertTitle>
          <AlertDescription>
            <Button variant="outline" onClick={refetch}>
              <RefreshCw />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {/* Loading State */}
      {loading && (
        <SquircleCard className="p-8 text-center">
          <Spinner
            className="w-12 h-12 mx-auto mb-4"
            style={{ color: 'var(--energizing-orange)' }}
          />
          <p className="text-sm" style={{ color: 'var(--warm-gray)' }}>
            Loading tasks...
          </p>
        </SquircleCard>
      )}

      {/* Task List */}
      {!loading && !error && tasks.length > 0 && (
        <div className="surface">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} availableGoals={goals} onTaskUpdated={refetch} />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && tasks.length === 0 && (
        <SquircleCard className="p-8 text-center">
          <CalendarIcon className="mx-auto mb-4 text-primary" />
          <div className="text-lg font-semibold mb-2" style={{ color: 'var(--deep-charcoal)' }}>
            No tasks with status “{taskLabels[activeTab]}”{selectedDate ? ' for this date' : ''}
          </div>
          <p className="text-sm" style={{ color: 'var(--warm-gray)' }}>
            {selectedDate
              ? `No ${activeTab} tasks scheduled for ${formatDateDisplay(selectedDate!)}`
              : activeTab === 'pending'
                ? 'Create some tasks to get started!'
                : activeTab === 'in_progress'
                  ? 'Start a pending task from its actions menu.'
                  : "You haven't completed any tasks yet."}
          </p>
        </SquircleCard>
      )}

      {/* Pagination */}
      {!loading && !error && totalPages > 1 && (
        <div className="pb-4">
          <PaginationBar page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      {/* Date Filter Calendar Modal */}
      <Dialog open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md p-0 bg-white border-gray-200">
          <DialogHeader className="p-4 pb-0">
            <DialogTitle
              className="text-lg font-bold font-display"
              style={{ color: 'var(--deep-charcoal)' }}
            >
              Filter by Date
            </DialogTitle>
            <p className="text-sm mt-1" style={{ color: 'var(--warm-gray)' }}>
              Select a date to filter tasks
            </p>
          </DialogHeader>
          <CustomCalendar
            selected={selectedDate ? new Date(selectedDate + 'T00:00:00') : undefined}
            defaultMonth={selectedDate ? new Date(selectedDate + 'T00:00:00') : new Date()}
            fromYear={2024}
            toYear={2030}
            onSelect={handleCalendarSelect}
          />
        </DialogContent>
      </Dialog>
    </main>
  );
};
