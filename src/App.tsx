import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { CalendarTodoInstance, TodoPriority } from './types/todo';
import {
  addMonths,
  getMonthGridDays,
  getMonthPrefix,
  getTodayKey,
  parseDateKey,
} from './lib/dateUtils';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './hooks/useAuth';
import { useTodos } from './hooks/useTodos';
import { useAppUpdate } from './hooks/useAppUpdate';
import { TopBar } from './components/TopBar';
import { CalendarToolbar } from './components/CalendarToolbar';
import { DesktopCalendarGrid } from './components/DesktopCalendarGrid';
import { MobileCalendarView } from './components/MobileCalendarView';
import { TodoModal } from './components/TodoModal';
import { DayDetailModal } from './components/DayDetailModal';
import { AuthScreen } from './components/AuthScreen';
import { CloudSettingsModal } from './components/CloudSettingsModal';
import { UpdateModal } from './components/UpdateModal';

interface ToastState {
  type: 'ok' | 'err';
  text: string;
}

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const auth = useAuth();
  const appUpdate = useAppUpdate();

  const todayKey = useMemo(() => getTodayKey(), []);
  const initialDateObj = useMemo(() => parseDateKey(todayKey), [todayKey]);

  const [view, setView] = useState({
    year: initialDateObj.getFullYear(),
    month: initialDateObj.getMonth(),
  });
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [todoModal, setTodoModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    dateKey: string;
    instance: CalendarTodoInstance | null;
  }>({
    open: false,
    mode: 'create',
    dateKey: todayKey,
    instance: null,
  });

  const [dayDetailDate, setDayDetailDate] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<'all' | TodoPriority>('all');
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleError = useCallback((msg: string) => showToast('err', msg), [showToast]);
  const handleSuccess = useCallback((msg: string) => showToast('ok', msg), [showToast]);

  const gridDays = useMemo(
    () => getMonthGridDays(view.year, view.month, todayKey),
    [view.year, view.month, todayKey]
  );

  const startDate = gridDays[0].dateKey;
  const endDate = gridDays[gridDays.length - 1].dateKey;

  const activeUserId = auth.isCloudActive ? (auth.user?.id ?? null) : null;
  const todosEnabled = !(auth.isCloudActive && (auth.loading || !auth.user));

  const todosState = useTodos({
    startDate,
    endDate,
    userId: activeUserId,
    enabled: todosEnabled,
    onError: handleError,
    onSuccess: handleSuccess,
  });

  const visibleInstances = useMemo(() => {
    if (priorityFilter === 'all') return todosState.instances;
    return todosState.instances.filter((item) => item.todo.priority === priorityFilter);
  }, [todosState.instances, priorityFilter]);

  const visibleInstancesByDate = useMemo(() => {
    if (priorityFilter === 'all') return todosState.instancesByDate;
    const map = new Map<string, CalendarTodoInstance[]>();
    for (const item of visibleInstances) {
      const list = map.get(item.occurrenceDate);
      if (list) {
        list.push(item);
      } else {
        map.set(item.occurrenceDate, [item]);
      }
    }
    return map;
  }, [priorityFilter, todosState.instancesByDate, visibleInstances]);

  const monthPrefix = getMonthPrefix(view.year, view.month);
  const { monthTotal, monthCompleted } = useMemo(() => {
    let total = 0;
    let completed = 0;
    for (const instance of visibleInstances) {
      if (instance.occurrenceDate.startsWith(monthPrefix)) {
        total += 1;
        if (instance.completed) completed += 1;
      }
    }
    return { monthTotal: total, monthCompleted: completed };
  }, [visibleInstances, monthPrefix]);

  const handlePrevMonth = useCallback(() => {
    setView((prev) => addMonths(prev.year, prev.month, -1));
  }, []);

  const handleNextMonth = useCallback(() => {
    setView((prev) => addMonths(prev.year, prev.month, 1));
  }, []);

  const handleGoToday = useCallback(() => {
    const now = parseDateKey(todayKey);
    setView({ year: now.getFullYear(), month: now.getMonth() });
    setSelectedDate(todayKey);
  }, [todayKey]);

  const openCreateModal = useCallback((dateKey: string) => {
    setTodoModal({ open: true, mode: 'create', dateKey, instance: null });
  }, []);

  const openEditModal = useCallback((instance: CalendarTodoInstance) => {
    setTodoModal({ open: true, mode: 'edit', dateKey: instance.occurrenceDate, instance });
  }, []);

  const handleQuickAdd = useCallback(
    async (dateKey: string, title: string) => {
      await todosState.addTodo({ title, date: dateKey, color: 'emerald' });
    },
    [todosState]
  );

  // 云端配置已启用且正在校验登录态
  if (auth.isCloudActive && auth.loading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-zinc-50 dark:bg-[#141416]">
        <div className="flex items-center gap-2 text-[14px] text-zinc-500 dark:text-[#8e8e93]">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          <span>正在连接云端...</span>
        </div>
      </div>
    );
  }

  // 云端配置已启用且未登录：显示个人登录页
  if (auth.isCloudActive && !auth.user) {
    return (
      <>
        <AuthScreen
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onSignIn={auth.signIn}
          onSignUp={auth.signUp}
          onOpenSettings={() => setSettingsOpen(true)}
          onUseLocalPreview={auth.enterLocalPreview}
        />
        <CloudSettingsModal
          open={settingsOpen}
          config={auth.config}
          userEmail={null}
          forceLocalMode={auth.forceLocalMode}
          isNativeAndroid={appUpdate.isNativeAndroid}
          availableUpdate={appUpdate.availableUpdate}
          checkingUpdate={appUpdate.checking}
          updateMessage={appUpdate.checkMessage}
          onCheckUpdate={() => void appUpdate.checkForUpdates({ manual: true })}
          onOpenUpdate={appUpdate.openUpdateModal}
          onClose={() => setSettingsOpen(false)}
          onSaveConfig={auth.updateCloudConfig}
          onDisconnect={auth.disconnectCloud}
          onSignOut={auth.signOut}
          onMigrateLocal={todosState.migrateLocalToCloud}
          onResumeCloudMode={auth.resumeCloudMode}
        />
        <UpdateModal
          open={appUpdate.modalOpen}
          update={appUpdate.availableUpdate}
          onDismiss={appUpdate.dismissForNow}
          onSkip={appUpdate.skipThisVersion}
        />
      </>
    );
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-white dark:bg-[#141416]">
      <TopBar
        syncStatus={todosState.syncStatus}
        userEmail={auth.user?.email ?? null}
        isDark={isDark}
        hasUpdate={Boolean(appUpdate.availableUpdate)}
        onToggleTheme={toggleTheme}
        onOpenAdd={() => openCreateModal(selectedDate)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <CalendarToolbar
        year={view.year}
        month={view.month}
        monthTotal={monthTotal}
        monthCompleted={monthCompleted}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        isCloudSynced={Boolean(activeUserId)}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onGoToday={handleGoToday}
        onRefresh={() => void todosState.refresh()}
      />

      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <DesktopCalendarGrid
          days={gridDays}
          instancesByDate={visibleInstancesByDate}
          onCellClick={openCreateModal}
          onEditTodo={openEditModal}
          onToggleTodo={(instance) => void todosState.toggleTodo(instance)}
          onOpenDayDetail={(dateKey) => setDayDetailDate(dateKey)}
        />

        <MobileCalendarView
          days={gridDays}
          selectedDate={selectedDate}
          instancesByDate={visibleInstancesByDate}
          onSelectDate={setSelectedDate}
          onQuickAdd={handleQuickAdd}
          onEditTodo={openEditModal}
          onToggleTodo={(instance) => void todosState.toggleTodo(instance)}
        />
      </main>

      <TodoModal
        open={todoModal.open}
        mode={todoModal.mode}
        initialDate={todoModal.dateKey}
        instance={todoModal.instance}
        onClose={() => setTodoModal((prev) => ({ ...prev, open: false }))}
        onCreate={todosState.addTodo}
        onUpdate={todosState.editTodo}
        onDelete={todosState.removeTodo}
        onExcludeOccurrence={todosState.excludeTodoOccurrence}
      />

      <DayDetailModal
        open={dayDetailDate !== null}
        dateKey={dayDetailDate ?? selectedDate}
        items={dayDetailDate ? (visibleInstancesByDate.get(dayDetailDate) ?? []) : []}
        onClose={() => setDayDetailDate(null)}
        onQuickAdd={handleQuickAdd}
        onEditTodo={(instance) => {
          setDayDetailDate(null);
          openEditModal(instance);
        }}
        onToggleTodo={(instance) => void todosState.toggleTodo(instance)}
      />

      <CloudSettingsModal
        open={settingsOpen}
        config={auth.config}
        userEmail={auth.user?.email ?? null}
        forceLocalMode={auth.forceLocalMode}
        isNativeAndroid={appUpdate.isNativeAndroid}
        availableUpdate={appUpdate.availableUpdate}
        checkingUpdate={appUpdate.checking}
        updateMessage={appUpdate.checkMessage}
        onCheckUpdate={() => void appUpdate.checkForUpdates({ manual: true })}
        onOpenUpdate={appUpdate.openUpdateModal}
        onClose={() => setSettingsOpen(false)}
        onSaveConfig={auth.updateCloudConfig}
        onDisconnect={auth.disconnectCloud}
        onSignOut={auth.signOut}
        onMigrateLocal={todosState.migrateLocalToCloud}
        onResumeCloudMode={auth.resumeCloudMode}
      />

      <UpdateModal
        open={appUpdate.modalOpen}
        update={appUpdate.availableUpdate}
        onDismiss={appUpdate.dismissForNow}
        onSkip={appUpdate.skipThisVersion}
      />

      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 px-4">
          <div
            className={`rounded-lg border px-3.5 py-2 text-[13px] font-medium shadow-lg backdrop-blur ${
              toast.type === 'err'
                ? 'border-rose-300 bg-rose-50/95 text-rose-700 dark:border-rose-500/40 dark:bg-[#2a171c]/95 dark:text-rose-200'
                : 'border-emerald-300 bg-emerald-50/95 text-emerald-800 dark:border-emerald-500/40 dark:bg-[#172c22]/95 dark:text-emerald-200'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
