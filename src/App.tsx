import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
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
import { useIsMobile } from './hooks/useIsMobile';
import { TopBar } from './components/TopBar';
import { CalendarToolbar } from './components/CalendarToolbar';
import { DesktopSidebar } from './components/DesktopSidebar';
import { DesktopCalendarGrid } from './components/DesktopCalendarGrid';
import { MobileCalendarView } from './components/MobileCalendarView';
import { TodoModal } from './components/TodoModal';
import { DayDetailModal } from './components/DayDetailModal';
import { AuthScreen } from './components/AuthScreen';

// 设置与更新弹窗低频使用，懒加载 + 空闲预加载，首屏更轻、打开同样零等待
const loadCloudSettingsModal = () =>
  import('./components/CloudSettingsModal').then((m) => ({ default: m.CloudSettingsModal }));
const loadUpdateModal = () =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal }));

const CloudSettingsModal = lazy(loadCloudSettingsModal);
const UpdateModal = lazy(loadUpdateModal);

interface ToastState {
  type: 'ok' | 'err';
  text: string;
}

export default function App() {
  const { skin, setSkin, isDark, toggleTheme } = useTheme();
  const auth = useAuth();
  const appUpdate = useAppUpdate();
  const isMobile = useIsMobile();

  // 空闲时预热低频弹窗 chunk，点击设置/升级按钮 0ms 弹出
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCloudSettingsModal();
      void loadUpdateModal();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, []);

  // 响应跨零点日期变化，保证长开窗口始终高亮真实「今天」
  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());
  useEffect(() => {
    const syncToday = () => {
      const current = getTodayKey();
      setTodayKey((prev) => (prev === current ? prev : current));
    };
    const timer = window.setInterval(syncToday, 60 * 1000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  const [view, setView] = useState(() => {
    const now = parseDateKey(getTodayKey());
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(() => getTodayKey());
  const [sidebarOpen, setSidebarOpen] = useState(true);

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

  const activeUserId = auth.effectiveUserId;
  const activeEmail = auth.effectiveEmail;
  const todosEnabled = !(auth.isCloudActive && !activeUserId);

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

  const selectedItems = useMemo(
    () => visibleInstancesByDate.get(selectedDate) ?? [],
    [visibleInstancesByDate, selectedDate]
  );

  const monthPrefix = getMonthPrefix(view.year, view.month);
  const { monthTotal, monthCompleted, highPriorityPending, todayPending, recurringCount } =
    useMemo(() => {
      let total = 0;
      let completed = 0;
      let highPending = 0;
      let todayUnfinished = 0;
      const recurringIds = new Set<string>();

      for (const instance of todosState.instances) {
        if (instance.occurrenceDate === todayKey && !instance.completed) {
          todayUnfinished += 1;
        }
        if (instance.occurrenceDate.startsWith(monthPrefix)) {
          total += 1;
          if (instance.completed) {
            completed += 1;
          } else if (instance.todo.priority === 'high') {
            highPending += 1;
          }
          if (instance.isRecurring) {
            recurringIds.add(instance.todo.id);
          }
        }
      }

      return {
        monthTotal: total,
        monthCompleted: completed,
        highPriorityPending: highPending,
        todayPending: todayUnfinished,
        recurringCount: recurringIds.size,
      };
    }, [todosState.instances, monthPrefix, todayKey]);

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

  const handleSelectDate = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    const parsed = parseDateKey(dateKey);
    const nextYear = parsed.getFullYear();
    const nextMonth = parsed.getMonth();
    setView((prev) =>
      prev.year === nextYear && prev.month === nextMonth
        ? prev
        : { year: nextYear, month: nextMonth }
    );
  }, []);

  const openCreateModal = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    setTodoModal({ open: true, mode: 'create', dateKey, instance: null });
  }, []);

  const handleOpenAddSelected = useCallback(() => {
    openCreateModal(selectedDate);
  }, [openCreateModal, selectedDate]);

  const openEditModal = useCallback((instance: CalendarTodoInstance) => {
    setSelectedDate(instance.occurrenceDate);
    setTodoModal({ open: true, mode: 'edit', dateKey: instance.occurrenceDate, instance });
  }, []);

  const handleToggleTodo = useCallback(
    (instance: CalendarTodoInstance) => {
      void todosState.toggleTodo(instance);
    },
    [todosState.toggleTodo]
  );

  const handleQuickAdd = useCallback(
    async (dateKey: string, title: string) => {
      await todosState.addTodo({ title, date: dateKey, color: 'emerald' });
    },
    [todosState.addTodo]
  );

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((v) => !v);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const handleToggleHighFilter = useCallback(() => {
    setPriorityFilter((prev) => (prev === 'high' ? 'all' : 'high'));
  }, []);

  const handleOpenDayDetail = useCallback((dateKey: string) => {
    setDayDetailDate(dateKey);
  }, []);

  const handleCloseTodoModal = useCallback(() => {
    setTodoModal((prev) => ({ ...prev, open: false }));
  }, []);

  const handleCheckUpdateManual = useCallback(() => {
    void appUpdate.checkForUpdates({ manual: true });
  }, [appUpdate.checkForUpdates]);

  // PC 端快捷操作：N 新建 / T 回到今天 / [ 上月 / ] 下月
  const anyModalOpen =
    todoModal.open || dayDetailDate !== null || settingsOpen || appUpdate.modalOpen;
  useEffect(() => {
    if (!todosEnabled || anyModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'n') {
        e.preventDefault();
        openCreateModal(selectedDate);
      } else if (key === 't') {
        e.preventDefault();
        handleGoToday();
      } else if (e.key === '[') {
        e.preventDefault();
        handlePrevMonth();
      } else if (e.key === ']') {
        e.preventDefault();
        handleNextMonth();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    todosEnabled,
    anyModalOpen,
    selectedDate,
    openCreateModal,
    handleGoToday,
    handlePrevMonth,
    handleNextMonth,
  ]);

  // 云端配置已启用且正在校验登录态
  if (auth.isCloudActive && auth.loading) {
    return (
      <div className="app-canvas flex h-full w-full items-center justify-center">
        <div className="surface-card flex items-center gap-2.5 rounded-2xl border px-5 py-3 text-[14px] text-zinc-600 shadow-lg dark:text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          <span>正在连接云端...</span>
        </div>
      </div>
    );
  }

  // 云端配置已启用且既无已登录态也无本地用户快照：显示个人登录页
  if (auth.isCloudActive && !activeUserId) {
    return (
      <>
        <AuthScreen
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onSignIn={auth.signIn}
          onSignUp={auth.signUp}
          onOpenSettings={handleOpenSettings}
          onUseLocalPreview={auth.enterLocalPreview}
        />
        <Suspense fallback={null}>
          {settingsOpen && (
            <CloudSettingsModal
              open={settingsOpen}
              config={auth.config}
              userEmail={null}
              forceLocalMode={auth.forceLocalMode}
              isNativeAndroid={appUpdate.isNativeAndroid}
              availableUpdate={appUpdate.availableUpdate}
              checkingUpdate={appUpdate.checking}
              updateMessage={appUpdate.checkMessage}
              onCheckUpdate={handleCheckUpdateManual}
              onOpenUpdate={appUpdate.openUpdateModal}
              onClose={handleCloseSettings}
              onSaveConfig={auth.updateCloudConfig}
              onDisconnect={auth.disconnectCloud}
              onSignOut={auth.signOut}
              onMigrateLocal={todosState.migrateLocalToCloud}
              onResumeCloudMode={auth.resumeCloudMode}
            />
          )}
          {appUpdate.modalOpen && (
            <UpdateModal
              open={appUpdate.modalOpen}
              update={appUpdate.availableUpdate}
              onDismiss={appUpdate.dismissForNow}
              onSkip={appUpdate.skipThisVersion}
            />
          )}
        </Suspense>
      </>
    );
  }

  return (
    <div className="app-canvas flex h-full w-full flex-col overflow-hidden">
      <TopBar
        syncStatus={todosState.syncStatus}
        userEmail={activeEmail}
        skin={skin}
        sidebarOpen={sidebarOpen}
        hasUpdate={Boolean(appUpdate.availableUpdate)}
        onSelectSkin={setSkin}
        onToggleSidebar={handleToggleSidebar}
        onOpenAdd={handleOpenAddSelected}
        onOpenSettings={handleOpenSettings}
      />

      {/* 按设备断点精准按需挂载桌面端或移动端视图，手机端 DOM 节点减少 ~65% */}
      {isMobile ? (
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <MobileCalendarView
            days={gridDays}
            year={view.year}
            month={view.month}
            todayKey={todayKey}
            selectedDate={selectedDate}
            monthTotal={monthTotal}
            monthCompleted={monthCompleted}
            priorityFilter={priorityFilter}
            instancesByDate={visibleInstancesByDate}
            onSelectDate={handleSelectDate}
            onPriorityFilterChange={setPriorityFilter}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onGoToday={handleGoToday}
            onQuickAdd={handleQuickAdd}
            onOpenCreateModal={openCreateModal}
            onEditTodo={openEditModal}
            onToggleTodo={handleToggleTodo}
          />
        </main>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {sidebarOpen && (
            <DesktopSidebar
              todayKey={todayKey}
              selectedDate={selectedDate}
              monthTotal={monthTotal}
              monthCompleted={monthCompleted}
              todayPending={todayPending}
              highPriorityPending={highPriorityPending}
              recurringCount={recurringCount}
              selectedItems={selectedItems}
              priorityFilter={priorityFilter}
              onJumpToday={handleGoToday}
              onToggleHighFilter={handleToggleHighFilter}
              onQuickAdd={handleQuickAdd}
              onOpenCreateModal={openCreateModal}
              onEditTodo={openEditModal}
              onToggleTodo={handleToggleTodo}
            />
          )}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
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
              onRefresh={todosState.refresh}
            />

            <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              <DesktopCalendarGrid
                days={gridDays}
                selectedDate={selectedDate}
                sidebarOpen={sidebarOpen}
                instancesByDate={visibleInstancesByDate}
                onSelectDate={handleSelectDate}
                onCellDoubleClick={openCreateModal}
                onEditTodo={openEditModal}
                onToggleTodo={handleToggleTodo}
                onOpenDayDetail={handleOpenDayDetail}
              />
            </main>
          </div>
        </div>
      )}

      <TodoModal
        open={todoModal.open}
        mode={todoModal.mode}
        initialDate={todoModal.dateKey}
        instance={todoModal.instance}
        onClose={handleCloseTodoModal}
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
        onToggleTodo={handleToggleTodo}
      />

      <Suspense fallback={null}>
        {settingsOpen && (
          <CloudSettingsModal
            open={settingsOpen}
            config={auth.config}
            userEmail={activeEmail}
            forceLocalMode={auth.forceLocalMode}
            isNativeAndroid={appUpdate.isNativeAndroid}
            availableUpdate={appUpdate.availableUpdate}
            checkingUpdate={appUpdate.checking}
            updateMessage={appUpdate.checkMessage}
            onCheckUpdate={handleCheckUpdateManual}
            onOpenUpdate={appUpdate.openUpdateModal}
            onClose={handleCloseSettings}
            onSaveConfig={auth.updateCloudConfig}
            onDisconnect={auth.disconnectCloud}
            onSignOut={auth.signOut}
            onMigrateLocal={todosState.migrateLocalToCloud}
            onResumeCloudMode={auth.resumeCloudMode}
          />
        )}

        {appUpdate.modalOpen && (
          <UpdateModal
            open={appUpdate.modalOpen}
            update={appUpdate.availableUpdate}
            onDismiss={appUpdate.dismissForNow}
            onSkip={appUpdate.skipThisVersion}
          />
        )}
      </Suspense>

      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 px-4">
          <div
            className={`animate-fade-in rounded-xl border px-4 py-2 text-[13px] font-medium shadow-xl ${
              toast.type === 'err'
                ? 'border-rose-400/40 bg-rose-50 text-rose-700 dark:bg-[#2a171c] dark:text-rose-200'
                : 'border-emerald-400/40 bg-emerald-50 text-emerald-800 dark:bg-[#132920] dark:text-emerald-200'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
