import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Loader2 } from 'lucide-react';
import type { CalendarTodoInstance, TodoPriority } from './types/todo';
import {
  addMonths,
  getMonthGridDays,
  getMonthPrefix,
  getTodayKey,
  getWeekStripDays,
  parseDateKey,
} from './lib/dateUtils';
import { expandTodosForRange } from './lib/recurrence';
import {
  applyPwaUpdate,
  dismissPwaUpdateBanner,
  subscribePwaNeedRefresh,
} from './lib/pwaUpdate';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './hooks/useAuth';
import { useTodos } from './hooks/useTodos';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useIsDesktopLg, useIsMobile } from './hooks/useIsMobile';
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
  const isDesktopLg = useIsDesktopLg();
  const [pwaNeedRefresh, setPwaNeedRefresh] = useState(false);

  useEffect(() => subscribePwaNeedRefresh(setPwaNeedRefresh), []);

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
  const [mobileActiveTab, setMobileActiveTab] = useState<'today' | 'month'>('today');

  const [todoModal, setTodoModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    dateKey: string;
    todoId: string | null;
    occurrenceDate: string | null;
    fallbackInstance: CalendarTodoInstance | null;
  }>({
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

  // 从全量内存待办直接展开选中日、今日待办及移动端周历条，翻月绝不丢失数据（修复 B1 / B3）
  const selectedItems = useMemo(() => {
    const list = expandTodosForRange(todosState.todos, selectedDate, selectedDate);
    return priorityFilter === 'all'
      ? list
      : list.filter((item) => item.todo.priority === priorityFilter);
  }, [todosState.todos, selectedDate, priorityFilter]);

  const todayPending = useMemo(
    () =>
      expandTodosForRange(todosState.todos, todayKey, todayKey).filter((item) => !item.completed)
        .length,
    [todosState.todos, todayKey]
  );

  const mobileWeekInstancesByDate = useMemo(() => {
    if (!isMobile) return new Map<string, CalendarTodoInstance[]>();
    const week = getWeekStripDays(selectedDate, todayKey);
    const raw = expandTodosForRange(
      todosState.todos,
      week[0].dateKey,
      week[week.length - 1].dateKey
    );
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
  }, [isMobile, todosState.todos, selectedDate, todayKey, priorityFilter]);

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

  const handleOpenAddSelected = useCallback(() => {
    openCreateModal(selectedDate);
  }, [openCreateModal, selectedDate]);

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

  const handleCloseTodoModal = useCallback(() => {
    setTodoModal((prev) => ({ ...prev, open: false }));
  }, []);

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

  // Android 返回键优先逐层关闭弹窗或切回当日视图，而非直接退出应用（修复 C7）
  const backStateRef = useRef({
    updateModalOpen: false,
    forceUpdate: false,
    settingsOpen: false,
    todoModalOpen: false,
    dayDetailOpen: false,
    isMobile: false,
    mobileActiveTab: 'today' as 'today' | 'month',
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
      if (st.isMobile && st.mobileActiveTab === 'month') {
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
              pwaNeedRefresh={pwaNeedRefresh}
              onApplyPwaUpdate={() => void applyPwaUpdate()}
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

  return (
    <div className="app-canvas flex h-full w-full flex-col overflow-hidden">
      <TopBar
        syncStatus={todosState.syncStatus}
        userEmail={activeEmail}
        skin={skin}
        sidebarOpen={sidebarOpen}
        hasUpdate={
          appUpdate.isNativeAndroid
            ? Boolean(appUpdate.availableUpdate)
            : pwaNeedRefresh
        }
        isCloudSynced={Boolean(activeUserId)}
        onRefresh={todosState.refresh}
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
            selectedItems={selectedItems}
            weekInstancesByDate={mobileWeekInstancesByDate}
            activeTab={mobileActiveTab}
            onTabChange={setMobileActiveTab}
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
        </main>
      ) : (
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
      )}

      <TodoModal
        open={todoModal.open}
        mode={todoModal.mode}
        initialDate={todoModal.dateKey}
        instance={liveTodoModalInstance}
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
            pwaNeedRefresh={pwaNeedRefresh}
            onApplyPwaUpdate={() => void applyPwaUpdate()}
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
              onClick={() => void applyPwaUpdate()}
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
