import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Bell, Loader2, X } from 'lucide-react';
import type { CalendarTodoInstance, TodoPriority } from './types/todo';
import {
  addMonths,
  getMonthGridDays,
  getMonthPrefix,
  getTodayKey,
  getWeekStripDays,
  parseDateKey,
} from './lib/dateUtils';
import { countPendingOnDate, expandTodosForRange } from './lib/recurrence';
import {
  applyPwaUpdate,
  dismissPwaUpdateBanner,
  subscribePwaNeedRefresh,
} from './lib/pwaUpdate';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './hooks/useAuth';
import { useTodos } from './hooks/useTodos';
import { useIncomeGoal } from './hooks/useIncomeGoal';
import { useTodoReminders } from './hooks/useTodoReminders';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useIsDesktopLg, useIsMobile } from './hooks/useIsMobile';
import { TopBar } from './components/TopBar';

// 按平台与交互按需懒加载：手机端零下载桌面端组件、已登录零解析登录页、关闭弹窗即销毁释放内存
const CalendarToolbar = lazy(() =>
  import('./components/CalendarToolbar').then((m) => ({ default: m.CalendarToolbar }))
);
const DesktopSidebar = lazy(() =>
  import('./components/DesktopSidebar').then((m) => ({ default: m.DesktopSidebar }))
);
const DesktopCalendarGrid = lazy(() =>
  import('./components/DesktopCalendarGrid').then((m) => ({ default: m.DesktopCalendarGrid }))
);
const MobileCalendarView = lazy(() =>
  import('./components/MobileCalendarView').then((m) => ({ default: m.MobileCalendarView }))
);
const TodoModal = lazy(() =>
  import('./components/TodoModal').then((m) => ({ default: m.TodoModal }))
);
const DayDetailModal = lazy(() =>
  import('./components/DayDetailModal').then((m) => ({ default: m.DayDetailModal }))
);
const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const CloudSettingsModal = lazy(() =>
  import('./components/CloudSettingsModal').then((m) => ({ default: m.CloudSettingsModal }))
);
const UpdateModal = lazy(() =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal }))
);
const IncomeGoalPanel = lazy(() =>
  import('./components/IncomeGoalPanel').then((m) => ({ default: m.IncomeGoalPanel }))
);

const EMPTY_INSTANCES: CalendarTodoInstance[] = [];
const EMPTY_INSTANCE_MAP = new Map<string, CalendarTodoInstance[]>();

interface ToastState {
  type: 'ok' | 'err';
  text: string;
}

interface TodoModalState {
  open: boolean;
  mode: 'create' | 'edit';
  dateKey: string;
  todoId: string | null;
  occurrenceDate: string | null;
  fallbackInstance: CalendarTodoInstance | null;
}

function getMsUntilNextMidnight(): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}

export default function App() {
  const { skin, setSkin, isDark, toggleTheme } = useTheme();
  const auth = useAuth();
  const appUpdate = useAppUpdate();
  const isMobile = useIsMobile();
  const isDesktopLg = useIsDesktopLg();
  const [pwaNeedRefresh, setPwaNeedRefresh] = useState(false);

  useEffect(() => subscribePwaNeedRefresh(setPwaNeedRefresh), []);

  // 精确跨零点单次定时器，替代每分钟轮询的 setInterval
  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());
  useEffect(() => {
    let midnightTimer: number | null = null;
    const syncToday = () => {
      const current = getTodayKey();
      setTodayKey((prev) => (prev === current ? prev : current));
    };
    const scheduleMidnight = () => {
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      midnightTimer = window.setTimeout(() => {
        syncToday();
        scheduleMidnight();
      }, getMsUntilNextMidnight());
    };
    scheduleMidnight();
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  const [view, setView] = useState(() => {
    const now = parseDateKey(getTodayKey());
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(() => getTodayKey());
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<'calendar' | 'goal'>('calendar');
  const [mobileActiveTab, setMobileActiveTab] = useState<'today' | 'month' | 'goal'>('today');

  const [todoModal, setTodoModal] = useState<TodoModalState>({
    open: false,
    mode: 'create',
    dateKey: todayKey,
    todoId: null,
    occurrenceDate: null,
    fallbackInstance: null,
  });

  const [dayDetailDate, setDayDetailDate] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<'all' | TodoPriority>('all');
  const [draggingInstance, setDraggingInstance] = useState<CalendarTodoInstance | null>(null);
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

  const incomeState = useIncomeGoal({
    userId: activeUserId,
    todayKey,
    enabled: todosEnabled,
    onError: handleError,
    onSuccess: handleSuccess,
  });

  const goalNetIncome = incomeState.summary ? incomeState.summary.netIncome : null;

  const handleRefreshAll = useCallback(() => {
    todosState.refresh();
    incomeState.refresh();
  }, [todosState.refresh, incomeState.refresh]);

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

  // 优先复用当前月历视口 Map，避免重复展开与重复分配数组/Map
  const selectedItems = useMemo(() => {
    if (selectedDate >= startDate && selectedDate <= endDate) {
      return visibleInstancesByDate.get(selectedDate) ?? EMPTY_INSTANCES;
    }
    const list = expandTodosForRange(todosState.todos, selectedDate, selectedDate);
    return priorityFilter === 'all'
      ? list
      : list.filter((item) => item.todo.priority === priorityFilter);
  }, [selectedDate, startDate, endDate, visibleInstancesByDate, todosState.todos, priorityFilter]);

  // 零分配统计今日待办数量
  const todayPending = useMemo(
    () => countPendingOnDate(todosState.todos, todayKey),
    [todosState.todos, todayKey]
  );

  const mobileWeekInstancesByDate = useMemo(() => {
    if (!isMobile) return EMPTY_INSTANCE_MAP;
    const week = getWeekStripDays(selectedDate, todayKey);
    const weekStart = week[0].dateKey;
    const weekEnd = week[week.length - 1].dateKey;
    if (weekStart >= startDate && weekEnd <= endDate) {
      return visibleInstancesByDate;
    }
    const raw = expandTodosForRange(todosState.todos, weekStart, weekEnd);
    const filtered =
      priorityFilter === 'all' ? raw : raw.filter((item) => item.todo.priority === priorityFilter);
    const map = new Map<string, CalendarTodoInstance[]>();
    for (const item of filtered) {
      const list = map.get(item.occurrenceDate);
      if (list) {
        list.push(item);
      } else {
        map.set(item.occurrenceDate, [item]);
      }
    }
    return map;
  }, [
    isMobile,
    selectedDate,
    todayKey,
    startDate,
    endDate,
    visibleInstancesByDate,
    todosState.todos,
    priorityFilter,
  ]);

  const liveTodoModalInstance = useMemo<CalendarTodoInstance | null>(() => {
    if (!todoModal.open || todoModal.mode !== 'edit' || !todoModal.todoId) return null;
    const occ = todoModal.occurrenceDate ?? todoModal.dateKey;
    const liveTodo = todosState.todos.find((t) => t.id === todoModal.todoId);
    if (!liveTodo) return todoModal.fallbackInstance;
    const isRecurring = liveTodo.repeatType !== 'none';
    return {
      todo: liveTodo,
      instanceKey: `${liveTodo.id}::${occ}`,
      occurrenceDate: occ,
      completed: isRecurring ? liveTodo.completedDates.includes(occ) : liveTodo.completed,
      isRecurring,
    };
  }, [todoModal, todosState.todos]);

  const monthPrefix = getMonthPrefix(view.year, view.month);
  const { monthTotal, monthCompleted, highPriorityPending, recurringCount } = useMemo(() => {
    let total = 0;
    let completed = 0;
    let highPending = 0;
    const recurringIds = new Set<string>();

    for (const instance of todosState.instances) {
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
      recurringCount: recurringIds.size,
    };
  }, [todosState.instances, monthPrefix]);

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

  const reminders = useTodoReminders({
    todos: todosState.todos,
    todayKey,
    enabled: todosEnabled,
    onSelectDate: handleSelectDate,
    onError: handleError,
    onSuccess: handleSuccess,
  });

  const handleCompleteActiveAlert = useCallback(() => {
    const alert = reminders.activeAlert;
    if (!alert) return;
    if (alert.todoId) {
      const target = todosState.todos.find((t) => t.id === alert.todoId);
      if (target) {
        const isRecurring = target.repeatType !== 'none';
        void todosState.toggleTodo({
          todo: target,
          instanceKey: `${target.id}::${alert.occurrenceDate}`,
          occurrenceDate: alert.occurrenceDate,
          completed: isRecurring ? target.completedDates.includes(alert.occurrenceDate) : target.completed,
          isRecurring,
        });
      }
    }
    reminders.dismissAlert();
  }, [reminders.activeAlert, reminders.dismissAlert, todosState.todos, todosState.toggleTodo]);

  const handleViewActiveAlert = useCallback(() => {
    const alert = reminders.activeAlert;
    if (!alert) return;
    if (alert.occurrenceDate) {
      handleSelectDate(alert.occurrenceDate);
    }
    setActiveSection('calendar');
    setMobileActiveTab('today');
    reminders.dismissAlert();
  }, [reminders.activeAlert, reminders.dismissAlert, handleSelectDate]);

  const handleSelectDateNoSwitch = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
  }, []);

  const openCreateModal = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    setTodoModal({
      open: true,
      mode: 'create',
      dateKey,
      todoId: null,
      occurrenceDate: null,
      fallbackInstance: null,
    });
  }, []);

  // 读取 ref 保持引用稳定，避免每次点击日期都让 TopBar 重渲染
  const handleOpenAddSelected = useCallback(() => {
    openCreateModal(selectedDateRef.current);
  }, [openCreateModal]);

  const openEditModal = useCallback((instance: CalendarTodoInstance) => {
    setSelectedDate(instance.occurrenceDate);
    setTodoModal({
      open: true,
      mode: 'edit',
      dateKey: instance.occurrenceDate,
      todoId: instance.todo.id,
      occurrenceDate: instance.occurrenceDate,
      fallbackInstance: instance,
    });
  }, []);

  const handleToggleTodo = useCallback(
    (instance: CalendarTodoInstance) => {
      void todosState.toggleTodo(instance);
    },
    [todosState.toggleTodo]
  );

  const handleQuickAdd = useCallback(
    async (dateKey: string, title: string) => {
      await todosState.addTodo({
        title,
        date: dateKey,
        color: 'emerald',
        priority: priorityFilter === 'all' ? 'none' : priorityFilter,
      });
    },
    [todosState.addTodo, priorityFilter]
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

  const handleCloseDayDetail = useCallback(() => {
    setDayDetailDate(null);
  }, []);

  // 关闭弹窗时彻底清空对象引用，防止已删/已改待办被常驻闭包持有
  const handleCloseTodoModal = useCallback(() => {
    setTodoModal({
      open: false,
      mode: 'create',
      dateKey: todayKey,
      todoId: null,
      occurrenceDate: null,
      fallbackInstance: null,
    });
  }, [todayKey]);

  const handleCheckUpdateManual = useCallback(() => {
    void appUpdate.checkForUpdates({ manual: true });
  }, [appUpdate.checkForUpdates]);

  const handleDragStartTodo = useCallback((instance: CalendarTodoInstance) => {
    setDraggingInstance(instance);
  }, []);

  const handleDragEndTodo = useCallback(() => {
    setDraggingInstance(null);
  }, []);

  const handleMoveTodo = useCallback(
    (instance: CalendarTodoInstance, targetDate: string) => {
      setDraggingInstance(null);
      void todosState.moveTodoInstance(instance, targetDate).catch(() => {});
    },
    [todosState.moveTodoInstance]
  );

  const handleApplyPwa = useCallback(() => {
    void applyPwaUpdate();
  }, []);

  // Android 返回键优先逐层关闭弹窗或切回当日视图，而非直接退出应用
  const backStateRef = useRef({
    updateModalOpen: false,
    forceUpdate: false,
    settingsOpen: false,
    todoModalOpen: false,
    dayDetailOpen: false,
    isMobile: false,
    mobileActiveTab: 'today' as 'today' | 'month' | 'goal',
  });
  backStateRef.current = {
    updateModalOpen: appUpdate.modalOpen,
    forceUpdate: Boolean(appUpdate.availableUpdate?.forceUpdate) && appUpdate.isNativeAndroid,
    settingsOpen,
    todoModalOpen: todoModal.open,
    dayDetailOpen: dayDetailDate !== null,
    isMobile,
    mobileActiveTab,
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    let disposed = false;

    void CapApp.addListener('backButton', () => {
      const st = backStateRef.current;
      if (st.updateModalOpen) {
        if (!st.forceUpdate) appUpdate.dismissForNow();
        return;
      }
      if (st.todoModalOpen) {
        handleCloseTodoModal();
        return;
      }
      if (st.settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (st.dayDetailOpen) {
        setDayDetailDate(null);
        return;
      }
      if (st.isMobile && st.mobileActiveTab !== 'today') {
        setMobileActiveTab('today');
        return;
      }
      void CapApp.minimizeApp();
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    });

    return () => {
      disposed = true;
      if (listenerHandle) void listenerHandle.remove();
    };
  }, [appUpdate.dismissForNow, handleCloseTodoModal]);

  const effectiveDesktopSidebarOpen = sidebarOpen && isDesktopLg;

  const anyModalOpen =
    todoModal.open || dayDetailDate !== null || settingsOpen || appUpdate.modalOpen;
  useEffect(() => {
    if (!todosEnabled || anyModalOpen || (!isMobile && activeSection === 'goal')) return;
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
        openCreateModal(selectedDateRef.current);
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
    isMobile,
    activeSection,
    openCreateModal,
    handleGoToday,
    handlePrevMonth,
    handleNextMonth,
  ]);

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

  if (auth.isCloudActive && !activeUserId) {
    return (
      <>
        <Suspense fallback={<div className="app-canvas h-full w-full" />}>
          <AuthScreen
            isDark={isDark}
            onToggleTheme={toggleTheme}
            onSignIn={auth.signIn}
            onSignUp={auth.signUp}
            onOpenSettings={handleOpenSettings}
            onUseLocalPreview={auth.enterLocalPreview}
          />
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
              pwaNeedRefresh={pwaNeedRefresh}
              onApplyPwaUpdate={handleApplyPwa}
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
          {appUpdate.modalOpen && appUpdate.isNativeAndroid && (
            <UpdateModal
              open={appUpdate.modalOpen}
              update={appUpdate.availableUpdate}
              isNativeAndroid={appUpdate.isNativeAndroid}
              onDismiss={appUpdate.dismissForNow}
              onSkip={appUpdate.skipThisVersion}
            />
          )}
        </Suspense>
      </>
    );
  }

  const goalPanelNode = (
    <IncomeGoalPanel
      goal={incomeState.goal}
      records={incomeState.records}
      summary={incomeState.summary}
      todayKey={todayKey}
      loading={incomeState.loading}
      isCloudSynced={Boolean(activeUserId)}
      onRefresh={incomeState.refresh}
      onSaveGoal={incomeState.saveGoal}
      onClearGoal={incomeState.clearGoal}
      onAddRecord={incomeState.addRecord}
      onEditRecord={incomeState.editRecord}
      onRemoveRecord={incomeState.removeRecord}
    />
  );

  return (
    <div className="app-canvas flex h-full w-full flex-col overflow-hidden">
      <TopBar
        syncStatus={todosState.syncStatus}
        userEmail={activeEmail}
        skin={skin}
        sidebarOpen={sidebarOpen}
        hasUpdate={appUpdate.isNativeAndroid ? Boolean(appUpdate.availableUpdate) : pwaNeedRefresh}
        isCloudSynced={Boolean(activeUserId)}
        activeSection={activeSection}
        goalNetIncome={goalNetIncome}
        onSectionChange={setActiveSection}
        onRefresh={handleRefreshAll}
        onSelectSkin={setSkin}
        onToggleSidebar={handleToggleSidebar}
        onOpenAdd={handleOpenAddSelected}
        onOpenSettings={handleOpenSettings}
      />

      {isMobile ? (
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <Suspense fallback={null}>
            <MobileCalendarView
              days={gridDays}
              year={view.year}
              month={view.month}
              todayKey={todayKey}
              selectedDate={selectedDate}
              selectedItems={selectedItems}
              weekInstancesByDate={mobileWeekInstancesByDate}
              activeTab={mobileActiveTab}
              onTabChange={setMobileActiveTab}
              goalPanel={goalPanelNode}
              goalNetIncome={goalNetIncome}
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
              onMoveTodo={handleMoveTodo}
            />
          </Suspense>
        </main>
      ) : activeSection === 'goal' ? (
        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <Suspense fallback={null}>{goalPanelNode}</Suspense>
        </main>
      ) : (
        <Suspense fallback={null}>
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {effectiveDesktopSidebarOpen && (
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
                draggingInstance={draggingInstance}
                onDragStartTodo={handleDragStartTodo}
                onDragEndTodo={handleDragEndTodo}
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
                isDraggingTodo={Boolean(draggingInstance)}
                onPrevMonth={handlePrevMonth}
                onNextMonth={handleNextMonth}
                onGoToday={handleGoToday}
                onRefresh={todosState.refresh}
              />

              <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                <DesktopCalendarGrid
                  days={gridDays}
                  selectedDate={selectedDate}
                  sidebarOpen={effectiveDesktopSidebarOpen}
                  instancesByDate={visibleInstancesByDate}
                  draggingInstance={draggingInstance}
                  onDragStartTodo={handleDragStartTodo}
                  onDragEndTodo={handleDragEndTodo}
                  onMoveTodo={handleMoveTodo}
                  onSelectDate={handleSelectDateNoSwitch}
                  onCellDoubleClick={openCreateModal}
                  onEditTodo={openEditModal}
                  onToggleTodo={handleToggleTodo}
                  onOpenDayDetail={handleOpenDayDetail}
                />
              </main>
            </div>
          </div>
        </Suspense>
      )}

      <Suspense fallback={null}>
        {todoModal.open && (
          <TodoModal
            open={todoModal.open}
            mode={todoModal.mode}
            initialDate={todoModal.dateKey}
            instance={liveTodoModalInstance}
            notificationPermission={reminders.permission}
            onRequestNotificationPermission={reminders.requestPermission}
            onClose={handleCloseTodoModal}
            onCreate={todosState.addTodo}
            onUpdate={todosState.editTodo}
            onDelete={todosState.removeTodo}
            onExcludeOccurrence={todosState.excludeTodoOccurrence}
          />
        )}

        {dayDetailDate !== null && (
          <DayDetailModal
            open={dayDetailDate !== null}
            dateKey={dayDetailDate}
            items={visibleInstancesByDate.get(dayDetailDate) ?? EMPTY_INSTANCES}
            onClose={handleCloseDayDetail}
            onQuickAdd={handleQuickAdd}
            onEditTodo={(instance) => {
              setDayDetailDate(null);
              openEditModal(instance);
            }}
            onToggleTodo={handleToggleTodo}
          />
        )}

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
            pwaNeedRefresh={pwaNeedRefresh}
            notificationPermission={reminders.permission}
            onRequestNotificationPermission={reminders.requestPermission}
            onSendTestNotification={reminders.triggerTestNotification}
            onApplyPwaUpdate={handleApplyPwa}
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

        {appUpdate.modalOpen && appUpdate.isNativeAndroid && (
          <UpdateModal
            open={appUpdate.modalOpen}
            update={appUpdate.availableUpdate}
            isNativeAndroid={appUpdate.isNativeAndroid}
            onDismiss={appUpdate.dismissForNow}
            onSkip={appUpdate.skipThisVersion}
          />
        )}
      </Suspense>

      {reminders.activeAlert && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed inset-x-3 top-16 z-[65] flex justify-center md:inset-x-auto md:right-5 md:top-16"
        >
          <div className="surface-elevated animate-fade-in w-full max-w-sm rounded-2xl border border-emerald-500/45 p-3.5 shadow-[0_18px_50px_-14px_rgba(0,0,0,0.55)]">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                <Bell className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold text-zinc-900 dark:text-white">
                  {reminders.activeAlert.title}
                </p>
                <p className="mt-0.5 text-[12px] text-zinc-600 dark:text-slate-300">
                  {reminders.activeAlert.body}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {reminders.activeAlert.todoId && (
                    <button
                      type="button"
                      onClick={handleCompleteActiveAlert}
                      className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                    >
                      标为完成
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleViewActiveAlert}
                    className="cursor-pointer rounded-lg border border-soft bg-white/60 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-black/5 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]"
                  >
                    查看
                  </button>
                  <button
                    type="button"
                    onClick={reminders.dismissAlert}
                    className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    知道了
                  </button>
                </div>
              </div>
              <button
                type="button"
                aria-label="关闭提醒"
                onClick={reminders.dismissAlert}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {!appUpdate.isNativeAndroid && pwaNeedRefresh && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-20 z-[55] flex justify-center md:inset-x-auto md:bottom-5 md:right-5"
        >
          <div className="surface-elevated animate-fade-in flex items-center gap-3 rounded-2xl border border-emerald-500/35 px-4 py-2.5 text-[13px] shadow-2xl">
            <span className="font-medium text-zinc-800 dark:text-slate-100">
              发现网页新版本
            </span>
            <button
              type="button"
              onClick={handleApplyPwa}
              className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1 text-[12px] font-semibold text-white hover:bg-emerald-500"
            >
              立即刷新
            </button>
            <button
              type="button"
              onClick={dismissPwaUpdateBanner}
              aria-label="稍后刷新"
              className="cursor-pointer text-[12px] text-zinc-500 hover:text-zinc-800 dark:text-slate-400 dark:hover:text-white"
            >
              稍后
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex justify-center md:bottom-5"
        >
          <div
            className={`animate-fade-in max-w-md rounded-xl border px-4 py-2 text-center text-[13px] font-medium shadow-xl ${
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
