import {AlertTriangle, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {DashboardStats} from './components/DashboardStats';
import {EditTaskModal} from './components/EditTaskModal';
import {Header} from './components/Header';
import {TaskComposer} from './components/TaskComposer';
import {TaskList} from './components/TaskList';
import {TaskToolbar} from './components/TaskToolbar';
import {Toast, ToastMessage} from './components/Toast';
import {Task, TaskFilter, TaskSort} from './types/task';
import {getTodayISO} from './utils/date';
import {
  generateTaskId,
  loadTasksFromStorage,
  saveTasksToStorage,
} from './utils/storage';

export default function App() {
  const [initialRead] = useState(() => loadTasksFromStorage());
  const [tasks, setTasks] = useState<Task[]>(initialRead.tasks);
  const [storageError, setStorageError] = useState<string | null>(initialRead.error);
  const [activeFilter, setActiveFilter] = useState<TaskFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<TaskSort>('smart');
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const composerInputRef = useRef<HTMLInputElement>(null);
  const overviewRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = Date.now();
    setToast({id, message, onUndo});
    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const persistTasks = useCallback((nextTasks: Task[]) => {
    setTasks(nextTasks);
    const result = saveTasksToStorage(nextTasks);
    if (!result.ok) {
      setStorageError(result.error);
    } else {
      setStorageError(null);
    }
  }, []);

  const handleAddTask = (title: string, dueDate: string | null) => {
    const now = new Date().toISOString();
    const newTask: Task = {
      id: generateTaskId(),
      title,
      dueDate,
      completed: false,
      createdAt: now,
      updatedAt: now,
    };
    const nextTasks = [newTask, ...tasks];
    persistTasks(nextTasks);
    if (activeFilter === 'completed') {
      setActiveFilter('all');
    }
    showToast('Task added to your nest.');
  };

  const handleToggleComplete = (id: string) => {
    const now = new Date().toISOString();
    const target = tasks.find((t) => t.id === id);
    const nextTasks = tasks.map((task) =>
      task.id === id ? {...task, completed: !task.completed, updatedAt: now} : task,
    );
    persistTasks(nextTasks);
    if (target) {
      showToast(
        target.completed ? 'Task marked as pending.' : 'Task marked as completed.',
      );
    }
  };

  const handleEditSave = (id: string, title: string, dueDate: string | null) => {
    const now = new Date().toISOString();
    const nextTasks = tasks.map((task) =>
      task.id === id ? {...task, title, dueDate, updatedAt: now} : task,
    );
    persistTasks(nextTasks);
    setEditingTask(null);
    showToast('Task updated.');
  };

  const handleDeleteTask = (id: string) => {
    const deletedIndex = tasks.findIndex((t) => t.id === id);
    if (deletedIndex === -1) return;
    const deletedTask = tasks[deletedIndex];
    const nextTasks = tasks.filter((t) => t.id !== id);
    persistTasks(nextTasks);

    showToast(`Deleted "${deletedTask.title}"`, () => {
      setTasks((current) => {
        if (current.some((t) => t.id === deletedTask.id)) return current;
        const restored = [...current];
        const insertAt = Math.min(deletedIndex, restored.length);
        restored.splice(insertAt, 0, deletedTask);
        const result = saveTasksToStorage(restored);
        if (!result.ok) setStorageError(result.error);
        return restored;
      });
      setToast(null);
    });
  };

  const handleClearCompleted = () => {
    const completedTasks = tasks.filter((t) => t.completed);
    if (completedTasks.length === 0) return;
    const previousSnapshot = tasks;
    const nextTasks = tasks.filter((t) => !t.completed);
    persistTasks(nextTasks);

    showToast(
      `Cleared ${completedTasks.length} completed ${
        completedTasks.length === 1 ? 'task' : 'tasks'
      }.`,
      () => {
        persistTasks(previousSnapshot);
        setToast(null);
      },
    );
  };

  const handleFocusComposer = () => {
    composerInputRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
    window.setTimeout(() => {
      composerInputRef.current?.focus();
    }, 150);
  };

  const handleScrollToOverview = () => {
    overviewRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const handleSelectFilterFromHeader = (filter: TaskFilter) => {
    setActiveFilter(filter);
    workspaceRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const stats = useMemo(() => {
    const todayISO = getTodayISO();
    let pending = 0;
    let completed = 0;
    let overdue = 0;
    let dueToday = 0;

    for (const task of tasks) {
      if (task.completed) {
        completed += 1;
      } else {
        pending += 1;
        if (task.dueDate) {
          if (task.dueDate < todayISO) {
            overdue += 1;
          } else if (task.dueDate === todayISO) {
            dueToday += 1;
          }
        }
      }
    }

    return {
      total: tasks.length,
      pending,
      completed,
      overdue,
      dueToday,
    };
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = tasks.filter((task) => {
      if (activeFilter === 'pending' && task.completed) return false;
      if (activeFilter === 'completed' && !task.completed) return false;
      if (query && !task.title.toLowerCase().includes(query)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'smart') {
        if (a.completed !== b.completed) {
          return a.completed ? 1 : -1;
        }
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      }

      if (sortBy === 'dueDate') {
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      }

      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [tasks, activeFilter, searchQuery, sortBy]);

  return (
    <div id="top" className="flex min-h-screen flex-col bg-[#F8F7FC] text-[#17132A]">
      <Header
        activeFilter={activeFilter}
        onSelectFilter={handleSelectFilterFromHeader}
        onFocusComposer={handleFocusComposer}
        onScrollToOverview={handleScrollToOverview}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-6 sm:px-6 sm:py-10">
        {storageError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{storageError}</span>
            </div>
            <button
              type="button"
              onClick={() => setStorageError(null)}
              aria-label="Dismiss storage warning"
              className="rounded-lg p-1 text-[#92400E] hover:bg-[#FEF3C7]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div ref={overviewRef} className="scroll-mt-20">
          <DashboardStats
            totalCount={stats.total}
            pendingCount={stats.pending}
            completedCount={stats.completed}
            overdueCount={stats.overdue}
            dueTodayCount={stats.dueToday}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
          />
        </div>

        <TaskComposer
          existingTasks={tasks}
          inputRef={composerInputRef}
          onAddTask={handleAddTask}
        />

        <section
          ref={workspaceRef}
          aria-labelledby="task-list-heading"
          className="scroll-mt-20 space-y-4"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="task-list-heading"
              className="font-display text-lg font-bold text-[#17132A] sm:text-xl"
            >
              Your Tasks
            </h2>
            <span className="text-xs font-medium text-[#756E8B] tabular-nums">
              Showing {visibleTasks.length} of {tasks.length}
            </span>
          </div>

          <TaskToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
            sortBy={sortBy}
            onSortChange={setSortBy}
            counts={{
              all: stats.total,
              pending: stats.pending,
              completed: stats.completed,
            }}
            onClearCompleted={handleClearCompleted}
          />

          <TaskList
            tasks={visibleTasks}
            totalTaskCount={tasks.length}
            activeFilter={activeFilter}
            searchQuery={searchQuery}
            onToggleComplete={handleToggleComplete}
            onEdit={setEditingTask}
            onDelete={handleDeleteTask}
            onResetFilters={() => {
              setActiveFilter('all');
              setSearchQuery('');
            }}
            onFocusComposer={handleFocusComposer}
          />
        </section>
      </main>

      <footer className="border-t border-[#EAE6F5] bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-[#756E8B] sm:flex-row sm:px-6">
          <span>TaskNest — Student Daily Task Organizer</span>
          <span>Tasks are automatically saved in your browser</span>
        </div>
      </footer>

      <EditTaskModal
        task={editingTask}
        existingTasks={tasks}
        onClose={() => setEditingTask(null)}
        onSave={handleEditSave}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
