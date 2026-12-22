import { motion, type MotionStyle } from 'framer-motion';
import {
  CalendarDays,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  ServerOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { taskApi } from '../api';
import { DailyTimelineView } from '../components/DailyTimelineView';
import { RescheduleSheet } from '../components/RescheduleSheet';
import { SquircleCard } from '../components/SquircleCard';
import { TaskEditSheet } from '../components/TaskEditSheet';
import { UnscheduledTaskStrip } from '../components/UnscheduledTaskStrip';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { ScrollArea } from '../components/ui/scroll-area';
import { useGoalContext } from '../contexts/GoalContext';
import { useTaskContext } from '../contexts/TaskContext';
import { Task } from '../types';
import { formatLocalDate, parseLocalDate } from '../utils/dateUtils';

type PlannerView = 'month' | 'day';

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const PlannerPage = ({ taskVersion = 0 }: { taskVersion?: number }) => {
  const { scheduleTask, updateTaskFields } = useTaskContext();
  const { goals, error: goalError, fetchGoals, refreshGoals } = useGoalContext();
  const [params, setParams] = useSearchParams();
  const day = params.get('day');
  const selectedDay = useMemo(() => {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const date = parseLocalDate(day);
    return formatLocalDate(date) === day ? date : null;
  }, [day]);
  const [currentDate, setCurrentDate] = useState(() => selectedDay ?? new Date());
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [unscheduledTasks, setUnscheduledTasks] = useState<Task[]>([]);
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const request = useRef(0);
  const navigate = useNavigate();
  const [slot, setSlot] = useState<{ date: string; time: string }>();
  const [isEditSheetOpen, setIsEditSheetOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  const viewMode: PlannerView = selectedDay ? 'day' : 'month';

  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);

  const error = taskError || goalError;

  const fetchMonthTasks = useCallback(async (date: Date) => {
    const current = ++request.current;
    const month = formatLocalDate(date).slice(0, 7);
    setTaskLoading(true);
    setTaskError(null);
    try {
      const [monthData, unscheduledData] = await Promise.all([
        taskApi.fetchTasks({ month }),
        taskApi.fetchTasks({ unscheduled: true, status: 'pending' }),
      ]);
      if (current !== request.current) return;
      setAllTasks(Array.isArray(monthData) ? monthData : []);
      setUnscheduledTasks(Array.isArray(unscheduledData) ? unscheduledData : []);
    } catch (err) {
      if (current !== request.current) return;
      setTaskError(err instanceof Error ? err.message : 'Failed to fetch tasks');
    } finally {
      if (current === request.current) setTaskLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  useEffect(() => {
    fetchMonthTasks(currentDate);
  }, [fetchMonthTasks, currentDate, taskVersion]);

  const refreshLocalTasks = useCallback(
    () => fetchMonthTasks(currentDate),
    [fetchMonthTasks, currentDate]
  );

  const handleRetry = async () => {
    setIsRetrying(true);
    await Promise.all([refreshLocalTasks(), refreshGoals()]);
    setIsRetrying(false);
  };

  // Tasks organized by date
  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    allTasks
      .filter((t) => t.scheduledDate && !t.isCompleted)
      .forEach((task) => {
        const dateKey = parseLocalDate(task.scheduledDate!).toDateString();
        const existing = map.get(dateKey) || [];
        map.set(dateKey, [...existing, task]);
      });
    return map;
  }, [allTasks]);

  const navigateMonth = (direction: 'prev' | 'next') => {
    setCurrentDate((prev) => {
      const newDate = new Date(prev.getFullYear(), prev.getMonth(), 1);
      if (direction === 'prev') {
        newDate.setMonth(newDate.getMonth() - 1);
      } else {
        newDate.setMonth(newDate.getMonth() + 1);
      }
      return newDate;
    });
  };

  // Open reschedule sheet for an unscheduled task
  const handleUnscheduledClick = (task: Task) => {
    setRescheduleTask(task);
    setIsRescheduleOpen(true);
  };

  // Handle rescheduling from the sheet
  const handleReschedule = useCallback(
    async (taskId: string, date: Date, time?: string) => {
      // date of epoch 0 means "unschedule"
      if (date.getTime() === 0) {
        await scheduleTask(taskId, null);
      } else {
        await scheduleTask(taskId, date);
        if (time) {
          await updateTaskFields(taskId, { scheduledTime: time });
        }
      }
      await refreshLocalTasks();
    },
    [scheduleTask, updateTaskFields, refreshLocalTasks]
  );

  const handleTaskClick = (task: Task) => {
    navigate('/tasks/' + encodeURIComponent(task.id));
  };

  const handleDayClick = (date: Date) => {
    // Switch to daily view for this date
    setParams({ day: formatLocalDate(date) }, { replace: true });
    if (formatLocalDate(date).slice(0, 7) !== formatLocalDate(currentDate).slice(0, 7))
      setCurrentDate(date);
  };

  const handleCreateTaskForTime = (date: Date, time: string) => {
    setSlot({ date: formatLocalDate(date), time });
    setIsEditSheetOpen(true);
  };

  // Generate calendar days
  const calendarDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date().toDateString();

    const days: Array<{
      date: Date | null;
      isCurrentMonth: boolean;
      isToday: boolean;
      tasks: Task[];
    }> = [];

    // Previous month padding
    for (let i = 0; i < firstDay; i++) {
      days.push({ date: null, isCurrentMonth: false, isToday: false, tasks: [] });
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      const dateKey = date.toDateString();
      const tasks = tasksByDate.get(dateKey) || [];
      days.push({
        date,
        isCurrentMonth: true,
        isToday: dateKey === today,
        tasks,
      });
    }

    return days;
  }, [currentDate, tasksByDate]);

  return (
    <main aria-busy={taskLoading} className="flex flex-col gap-4">
      {/* Error Alert */}
      {error && (
        <div className="w-full px-4">
          <Alert variant="destructive" className="rounded-2xl border-2">
            <ServerOff className="h-5 w-5" />
            <AlertTitle className="font-display">Couldn’t load the planner</AlertTitle>
            <AlertDescription className="space-y-3">
              <Button
                onClick={handleRetry}
                disabled={isRetrying}
                size="sm"
                className="mt-2"
                style={{ background: 'var(--gradient-primary)' }}
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${isRetrying ? 'animate-spin' : ''}`} />
                {isRetrying ? 'Retrying...' : 'Retry Connection'}
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}

      <div className="flex flex-col md:flex-row gap-4 flex-1">
        {/* Main Calendar Section */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div>
              <h1
                className="text-3xl font-bold font-display mb-1"
                style={{ color: 'var(--deep-charcoal)' }}
              >
                Planner
              </h1>
              <p className="text-sm" style={{ color: 'var(--warm-gray)' }}>
                {viewMode === 'month' ? 'Schedule your tasks visually' : 'Plan your day'}
              </p>
            </div>

            <div className="segments" role="group" aria-label="Planner view">
              <button
                aria-pressed={viewMode === 'month'}
                onClick={() => setParams({}, { replace: true })}
              >
                <CalendarDays size={16} />
                Month
              </button>
              <button aria-pressed={viewMode === 'day'} onClick={() => handleDayClick(new Date())}>
                <Clock size={16} />
                Day
              </button>
            </div>
          </div>
          {/* Daily View */}
          {selectedDay && (
            <div className="flex-1 min-h-0">
              <DailyTimelineView
                date={selectedDay}
                onDateChange={handleDayClick}
                onTaskClick={handleTaskClick}
                onCreateTask={handleCreateTaskForTime}
                unscheduledTasks={unscheduledTasks}
                tasks={allTasks}
                onTaskUpdated={refreshLocalTasks}
              />
            </div>
          )}

          {/* Unscheduled Tasks Strip - Mobile Only (Month view) */}
          {viewMode === 'month' && unscheduledTasks.length > 0 && (
            <div className="md:hidden">
              <UnscheduledTaskStrip
                className="mb-4 -mx-4 px-4"
                tasks={unscheduledTasks}
                onTaskClick={handleTaskClick}
                onSchedule={handleUnscheduledClick}
              />
            </div>
          )}

          {/* Month Navigation (Month view only) */}
          {viewMode === 'month' && (
            <SquircleCard className="mb-3 p-1">
              <div className="flex items-center justify-between px-3 py-2">
                <button
                  aria-label="Previous month"
                  onClick={() => navigateMonth('prev')}
                  className="p-3 rounded-lg hover:bg-accent transition-colors"
                  style={{ color: 'var(--energizing-orange)' }}
                >
                  <ChevronLeft size={20} />
                </button>
                <h2
                  className="text-base font-bold font-display"
                  style={{ color: 'var(--deep-charcoal)' }}
                >
                  {MONTHS[currentDate.getMonth()]} {currentDate.getFullYear()}
                </h2>
                <button
                  aria-label="Next month"
                  onClick={() => navigateMonth('next')}
                  className="p-3 rounded-lg hover:bg-accent transition-colors"
                  style={{ color: 'var(--energizing-orange)' }}
                >
                  <ChevronRight size={20} />
                </button>
              </div>
            </SquircleCard>
          )}

          {/* Calendar Grid (Month view only) */}
          {viewMode === 'month' && (
            <SquircleCard className="flex-shrink-0 p-2 md:p-4">
              <div className="md:p-2 h-full flex flex-col">
                {/* Day Headers */}
                <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1">
                  {DAYS_SHORT.map((day) => (
                    <div
                      key={day}
                      className="text-center text-xs font-semibold py-1"
                      style={{ color: 'var(--warm-gray)' }}
                    >
                      {day}
                    </div>
                  ))}
                </div>

                {/* Calendar Days */}
                <div className="grid grid-cols-7 gap-1 sm:gap-2 auto-rows-fr">
                  {calendarDays.map((day, idx) => (
                    <motion.button
                      disabled={!day.isCurrentMonth}
                      aria-label={day.date?.toDateString() + ' · ' + day.tasks.length + ' tasks'}
                      key={idx}
                      data-calendar-day
                      data-date={day.date?.toISOString()}
                      className={`
                    relative rounded-xl p-1 md:p-2 flex flex-col items-center justify-center overflow-hidden
                    ${day.isCurrentMonth ? 'cursor-pointer' : 'opacity-30'}
                    ${day.isToday ? 'ring-2' : ''}
                  `}
                      style={
                        {
                          background: day.isCurrentMonth
                            ? day.isToday
                              ? 'var(--accent)'
                              : 'white'
                            : 'transparent',
                          '--tw-ring-color': day.isToday ? 'var(--energizing-orange)' : undefined,
                          border: '1px solid var(--card-border)',
                          minHeight: 'clamp(52px, 7vw, 88px)',
                        } as MotionStyle
                      }
                      onClick={() => day.date && day.isCurrentMonth && handleDayClick(day.date)}
                      whileHover={day.isCurrentMonth ? { scale: 1.05 } : undefined}
                      whileTap={day.isCurrentMonth ? { scale: 0.98 } : undefined}
                      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                    >
                      {day.date && (
                        <>
                          <div
                            className={`text-sm md:text-base font-bold mb-1 ${day.isToday ? 'font-extrabold' : ''}`}
                            style={{
                              color: day.isToday
                                ? 'var(--energizing-orange)'
                                : 'var(--deep-charcoal)',
                            }}
                          >
                            {day.date.getDate()}
                          </div>
                          {day.tasks.length > 0 && (
                            <motion.div
                              className="px-2 py-0.5 rounded-full font-bold text-xs"
                              style={{
                                background: 'var(--gradient-primary)',
                                color: 'white',
                                boxShadow: '0 2px 8px rgba(17, 96, 79, 0.3)',
                              }}
                              initial={{ scale: 0 }}
                              animate={{ scale: 1 }}
                              transition={{ type: 'spring', stiffness: 300, damping: 15 }}
                            >
                              {day.tasks.length}
                            </motion.div>
                          )}
                        </>
                      )}
                    </motion.button>
                  ))}
                </div>
              </div>
            </SquircleCard>
          )}
        </div>

        {/* Desktop Sidebar - Unscheduled Tasks */}
        {viewMode === 'month' && (
          <div className="hidden md:block w-72">
            <SquircleCard className="h-full">
              <div className="h-full flex flex-col">
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                  <div>
                    <h3
                      className="text-lg font-bold font-display"
                      style={{ color: 'var(--deep-charcoal)' }}
                    >
                      Unscheduled
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--warm-gray)' }}>
                      Use the calendar to schedule
                    </p>
                  </div>
                  <div
                    className="px-2.5 py-1 rounded-full font-bold text-sm"
                    style={{
                      background: 'var(--gradient-primary)',
                      color: 'white',
                      boxShadow: 'var(--shadow-soft)',
                    }}
                  >
                    {unscheduledTasks.length}
                  </div>
                </div>

                <ScrollArea className="flex-1">
                  <div className="space-y-2 pr-2">
                    {unscheduledTasks.length === 0 ? (
                      <div className="text-center py-8" style={{ color: 'var(--warm-gray)' }}>
                        <CalendarIcon size={32} className="mx-auto mb-2 opacity-30" />
                        <p className="text-sm">All tasks scheduled!</p>
                      </div>
                    ) : (
                      unscheduledTasks.map((task) => (
                        <div key={task.id} className="flex items-center gap-1">
                          <motion.button
                            className="flex-1 min-w-0 p-3 text-left rounded-2xl cursor-pointer"
                            style={{
                              background: 'var(--card-bg)',
                              border: '1px solid var(--card-border)',
                              boxShadow: '0 2px 8px rgba(17, 96, 79, 0.08)',
                            }}
                            whileHover={{
                              scale: 1.02,
                              boxShadow: '0 4px 16px rgba(17, 96, 79, 0.15)',
                            }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => handleTaskClick(task)}
                          >
                            <h4
                              className="font-semibold text-sm mb-1 line-clamp-2"
                              style={{ color: 'var(--deep-charcoal)' }}
                            >
                              {task.title}
                            </h4>
                            {task.description && (
                              <p
                                className="text-xs mb-2 line-clamp-1"
                                style={{ color: 'var(--warm-gray)' }}
                              >
                                {task.description}
                              </p>
                            )}
                            <div className="flex items-center gap-2 flex-wrap">
                              {task.size && (
                                <span
                                  className="text-xs px-2 py-0.5 rounded-full"
                                  style={{
                                    background: 'rgba(17, 96, 79, 0.1)',
                                    color: 'var(--energizing-orange)',
                                  }}
                                >
                                  {task.size}d
                                </span>
                              )}
                              {task.goalTasks && task.goalTasks.length > 0 && (
                                <span
                                  className="text-xs px-2 py-0.5 rounded-full"
                                  style={{
                                    background: 'var(--gradient-subtle)',
                                    color: 'var(--electric-pink)',
                                  }}
                                >
                                  {task.goalTasks[0].goal?.title}
                                </span>
                              )}
                            </div>
                          </motion.button>
                          <button
                            className="more-button"
                            aria-label={'Schedule ' + task.title}
                            onClick={() => handleUnscheduledClick(task)}
                          >
                            <CalendarDays size={18} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </div>
            </SquircleCard>
          </div>
        )}
      </div>

      {/* Reschedule Sheet */}
      <RescheduleSheet
        isOpen={isRescheduleOpen}
        onClose={() => {
          setIsRescheduleOpen(false);
          setRescheduleTask(null);
        }}
        task={rescheduleTask}
        onSchedule={handleReschedule}
        showTimePicker={viewMode === 'day'}
      />

      {/* Task Edit Sheet */}
      <TaskEditSheet
        isOpen={isEditSheetOpen}
        initialDate={slot?.date}
        initialTime={slot?.time}
        onClose={() => {
          setSlot(undefined);
          setIsEditSheetOpen(false);
        }}
        onSave={async () => {
          await refreshLocalTasks();
          setSlot(undefined);
          setIsEditSheetOpen(false);
        }}
        availableGoals={goals}
      />
    </main>
  );
};
