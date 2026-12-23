import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays } from 'lucide-react';
import { Task } from '../types';

interface UnscheduledTaskStripProps {
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  onSchedule?: (task: Task) => void;
  className?: string;
  showLabel?: boolean;
  label?: string;
}

export const UnscheduledTaskStrip = ({
  tasks,
  onTaskClick,
  onSchedule,
  className = '',
  showLabel = true,
  label = 'Unscheduled',
}: UnscheduledTaskStripProps) => {
  if (tasks.length === 0) return null;

  return (
    <div className={className}>
      {showLabel && (
        <div className="flex items-center gap-2 mb-2">
          <h3 className="text-sm font-semibold" style={{ color: 'var(--warm-gray)' }}>
            {label}
          </h3>
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
            style={{
              background: 'var(--primary-highlight)',
              color: 'var(--primary)',
            }}
          >
            {tasks.length}
          </span>
        </div>
      )}
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-primary scrollbar-track-transparent">
        <AnimatePresence mode="popLayout">
          {tasks.map((task) => (
            <motion.div
              key={task.id}
              data-category={task.category ?? ''}
              className="unscheduled-task flex-shrink-0 flex items-center gap-1.5 px-3 rounded-xl text-sm font-medium max-w-[240px] truncate select-none active:scale-95 transition-transform"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{
                opacity: 0,
                scale: 0.5,
                y: -20,
                transition: { duration: 0.3, ease: 'easeOut' },
              }}
              whileHover={{
                scale: 1.05,
                boxShadow: '0 2px 8px var(--category-border)',
              }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              title={task.title}
            >
              <span
                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                style={{ background: 'var(--category-color)' }}
              />
              <button className="min-h-11 truncate" onClick={() => onTaskClick(task)}>
                {task.title}
              </button>
              {onSchedule && (
                <button
                  className="more-button"
                  aria-label={'Schedule ' + task.title}
                  onClick={() => onSchedule(task)}
                >
                  <CalendarDays size={18} />
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};
