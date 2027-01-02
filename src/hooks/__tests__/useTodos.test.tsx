import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TodoItem } from '../../types/todo';
import * as repo from '../../lib/todoRepository';
import { useTodos } from '../useTodos';

vi.mock('../../lib/todoRepository', async () => {
  const actual = await vi.importActual<typeof import('../../lib/todoRepository')>(
    '../../lib/todoRepository'
  );
  return {
    ...actual,
    fetchAllTodos: vi.fn(),
    createTodo: vi.fn(),
    updateTodo: vi.fn(),
    deleteTodo: vi.fn(),
    subscribeTodos: vi.fn(() => () => {}),
  };
});

function makeTodo(overrides: Partial<TodoItem>): TodoItem {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'user-a',
    title: '任务',
    date: '2027-01-01',
    completed: false,
    color: 'emerald',
    priority: 'none',
    note: '',
    repeatType: 'none',
    repeatEndDate: null,
    completedDates: [],
    excludedDates: [],
    startTime: null,
    endTime: null,
    reminderMinutes: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useTodos concurrency & cache isolation', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: ReturnType<typeof useTodos> | null = null;

  function Harness({ userId, enabled = true }: { userId: string | null; enabled?: boolean }) {
    latest = useTodos({
      startDate: '2027-01-01',
      endDate: '2027-01-31',
      userId,
      enabled,
    });
    return null;
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('clears todos when switching to a user with empty cache instead of poisoning SWR cache (A2)', async () => {
    const todoA = makeTodo({ title: '用户A私密任务', userId: 'user-a' });
    repo.writeCachedCloudTodos('user-a', [todoA]);
    const fetchB = deferred<TodoItem[]>();

    vi.mocked(repo.fetchAllTodos).mockImplementation(async (uid) => {
      if (uid === 'user-a') return [todoA];
      return fetchB.promise;
    });

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-a' }));
    });
    expect(latest?.todos.map((t) => t.title)).toEqual(['用户A私密任务']);

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-b' }));
      await new Promise((r) => setTimeout(r, 15));
    });

    // 用户B缓存为空时，绝不可保留用户A数据或污染 user-b 缓存
    expect(latest?.todos).toEqual([]);
    expect(repo.readCachedCloudTodos('user-b') ?? []).toEqual([]);

    await act(async () => {
      fetchB.resolve([]);
      await fetchB.promise;
    });
  });

  it('serializes per-id edits and removes remotely deleted todo on PGRST116 (A1)', async () => {
    const recurring = makeTodo({
      title: '每日任务',
      repeatType: 'daily',
      completedDates: [],
    });
    vi.mocked(repo.fetchAllTodos).mockResolvedValue([recurring]);

    const firstUpdate = deferred<TodoItem>();
    const secondUpdate = deferred<TodoItem>();
    const callPatches: Array<Record<string, unknown>> = [];

    vi.mocked(repo.updateTodo).mockImplementation(async (_id, patch) => {
      callPatches.push(patch as Record<string, unknown>);
      if (callPatches.length === 1) return firstUpdate.promise;
      return secondUpdate.promise;
    });

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-a' }));
    });
    expect(latest?.todos.length).toBe(1);

    let p1!: Promise<unknown>;
    let p2!: Promise<unknown>;
    await act(async () => {
      p1 = latest!.toggleTodo({
        todo: recurring,
        instanceKey: `${recurring.id}::2027-01-01`,
        occurrenceDate: '2027-01-01',
        completed: false,
        isRecurring: true,
      });
      p2 = latest!.toggleTodo({
        todo: recurring,
        instanceKey: `${recurring.id}::2027-01-02`,
        occurrenceDate: '2027-01-02',
        completed: false,
        isRecurring: true,
      });
    });

    // 第二个请求必须等待第一个完成，防止并发乱序覆盖
    expect(vi.mocked(repo.updateTodo)).toHaveBeenCalledTimes(1);
    expect(callPatches[0]).toEqual({ completedDates: ['2027-01-01'] });

    await act(async () => {
      firstUpdate.resolve({ ...recurring, completedDates: ['2027-01-01'] });
      await p1;
    });

    expect(vi.mocked(repo.updateTodo)).toHaveBeenCalledTimes(2);
    expect(callPatches[1]).toEqual({ completedDates: ['2027-01-01', '2027-01-02'] });

    await act(async () => {
      secondUpdate.reject(Object.assign(new Error('No rows'), { code: 'PGRST116' }));
      await p2.catch(() => {});
    });

    // PGRST116 表示远端已删除：不得复活幽灵条目
    expect(latest?.todos).toEqual([]);
  });

  it('preserves in-flight optimistic edits during background refresh (A4)', async () => {
    const base = makeTodo({ title: '原标题' });
    vi.mocked(repo.fetchAllTodos).mockResolvedValueOnce([base]);
    const editDef = deferred<TodoItem>();
    vi.mocked(repo.updateTodo).mockReturnValueOnce(editDef.promise);

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-a' }));
    });
    expect(latest?.todos[0].title).toBe('原标题');

    let editPromise!: Promise<unknown>;
    await act(async () => {
      editPromise = latest!.editTodo(base.id, { title: '新标题' });
    });
    expect(latest?.todos[0].title).toBe('新标题');

    // 后台刷新返回旧快照，不应覆盖本地在途乐观编辑
    vi.mocked(repo.fetchAllTodos).mockResolvedValueOnce([base]);
    await act(async () => {
      latest!.refresh();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latest?.todos[0].title).toBe('新标题');

    await act(async () => {
      editDef.resolve({ ...base, title: '新标题' });
      await editPromise;
    });
    expect(latest?.todos[0].title).toBe('新标题');
  });

  it('moves single todos to target date and skips no-op same-date drop', async () => {
    const single = makeTodo({ title: '待顺延任务', date: '2027-01-01' });
    vi.mocked(repo.fetchAllTodos).mockResolvedValue([single]);
    vi.mocked(repo.updateTodo).mockImplementation(async (_id, patch) => ({
      ...single,
      ...patch,
    }));

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-a' }));
    });

    await act(async () => {
      await latest!.moveTodoInstance(
        {
          todo: single,
          instanceKey: `${single.id}::2027-01-01`,
          occurrenceDate: '2027-01-01',
          completed: false,
          isRecurring: false,
        },
        '2027-01-01'
      );
    });
    expect(vi.mocked(repo.updateTodo)).not.toHaveBeenCalled();

    await act(async () => {
      await latest!.moveTodoInstance(
        {
          todo: single,
          instanceKey: `${single.id}::2027-01-01`,
          occurrenceDate: '2027-01-01',
          completed: false,
          isRecurring: false,
        },
        '2027-01-03'
      );
    });
    expect(vi.mocked(repo.updateTodo)).toHaveBeenCalledWith(single.id, { date: '2027-01-03' }, 'user-a');
    expect(latest?.todos[0].date).toBe('2027-01-03');
  });

  it('moves a recurring occurrence by excluding source date and creating a one-off copy', async () => {
    const recurring = makeTodo({
      title: '每周例会',
      date: '2027-01-01',
      repeatType: 'weekly',
      priority: 'high',
      color: 'blue',
      note: '同步进度',
    });
    vi.mocked(repo.fetchAllTodos).mockResolvedValue([recurring]);
    vi.mocked(repo.updateTodo).mockImplementation(async (_id, patch) => ({
      ...recurring,
      ...patch,
    }));
    vi.mocked(repo.createTodo).mockImplementation(async (input) =>
      makeTodo({
        id: input.id ?? '22222222-2222-4222-8222-222222222222',
        title: input.title,
        date: input.date,
        color: input.color ?? 'emerald',
        priority: input.priority ?? 'none',
        note: input.note ?? '',
        repeatType: 'none',
      })
    );

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-a' }));
    });

    await act(async () => {
      await latest!.moveTodoInstance(
        {
          todo: recurring,
          instanceKey: `${recurring.id}::2027-01-01`,
          occurrenceDate: '2027-01-01',
          completed: false,
          isRecurring: true,
        },
        '2027-01-02'
      );
    });

    expect(vi.mocked(repo.updateTodo)).toHaveBeenCalledWith(
      recurring.id,
      { excludedDates: ['2027-01-01'] },
      'user-a'
    );
    expect(vi.mocked(repo.createTodo)).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '每周例会',
        date: '2027-01-02',
        color: 'blue',
        priority: 'high',
        note: '同步进度',
        repeatType: 'none',
      }),
      'user-a'
    );
    expect(latest?.todos.length).toBe(2);
    expect(latest?.todos.find((t) => t.id === recurring.id)?.excludedDates).toEqual(['2027-01-01']);
    expect(latest?.todos.find((t) => t.repeatType === 'none')?.date).toBe('2027-01-02');
  });

  it('skips setTodos on no-op background refresh to avoid re-renders and GC churn', async () => {
    const item = makeTodo({ title: '未变化任务' });
    vi.mocked(repo.fetchAllTodos).mockResolvedValue([item]);

    await act(async () => {
      root.render(createElement(Harness, { userId: 'user-a' }));
    });
    const refBefore = latest!.todos;

    vi.mocked(repo.fetchAllTodos).mockResolvedValue([{ ...item }]);
    await act(async () => {
      latest!.refresh();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Object.is(latest!.todos, refBefore)).toBe(true);
  });
});
