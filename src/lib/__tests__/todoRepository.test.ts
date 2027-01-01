import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearLocalTodos,
  clearCachedCloudTodos,
  createLocalTodo,
  deleteLocalTodo,
  fetchAllTodos,
  generateTodoId,
  getLocalTodos,
  getLocalTodosByRange,
  getLocalTodosReadOnly,
  LOCAL_TODOS_STORAGE_KEY,
  readCachedCloudTodos,
  updateLocalTodo,
  writeCachedCloudTodos,
} from '../todoRepository';

describe('todoRepository (local mode)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('seeds sample todos on first read when storage key is absent', () => {
    const items = getLocalTodos();
    expect(items.length).toBe(3);
    expect(localStorage.getItem(LOCAL_TODOS_STORAGE_KEY)).not.toBeNull();
  });

  it('supports create, update, toggle, range filter, and delete', () => {
    clearLocalTodos();
    expect(getLocalTodos()).toEqual([]);

    const created = createLocalTodo({
      title: '完成电机带宽测试',
      date: '2026-11-01',
      color: 'emerald',
      note: '记录伯德图',
    });
    expect(created.title).toBe('完成电机带宽测试');
    expect(created.completed).toBe(false);

    createLocalTodo({
      title: '下月计划整理',
      date: '2026-12-05',
      color: 'blue',
    });

    const novOnly = getLocalTodosByRange('2026-10-26', '2026-11-30');
    expect(novOnly.length).toBe(1);
    expect(novOnly[0].id).toBe(created.id);

    const updated = updateLocalTodo(created.id, { completed: true, title: '完成电机带宽测试（已复核）' });
    expect(updated.completed).toBe(true);
    expect(updated.title).toBe('完成电机带宽测试（已复核）');

    deleteLocalTodo(created.id);
    expect(getLocalTodosByRange('2026-10-26', '2026-11-30')).toEqual([]);
    expect(getLocalTodos().length).toBe(1);
  });

  it('rejects empty todo titles', () => {
    clearLocalTodos();
    expect(() => createLocalTodo({ title: '   ', date: '2026-11-01' })).toThrow('待办内容不能为空');
  });

  it('supports priority creation, update, and legacy local normalization', () => {
    clearLocalTodos();
    const created = createLocalTodo({
      title: '紧急修复',
      date: '2027-01-01',
      priority: 'high',
    });
    expect(created.priority).toBe('high');

    const updated = updateLocalTodo(created.id, { priority: 'low' });
    expect(updated.priority).toBe('low');

    // 模拟旧版本缺失 priority 与 repeat 字段的本地数据
    localStorage.setItem(
      LOCAL_TODOS_STORAGE_KEY,
      JSON.stringify([{ id: 'legacy-1', title: '旧待办', date: '2027-01-02', completed: false }])
    );
    const normalized = getLocalTodos();
    expect(normalized[0].priority).toBe('none');
    expect(normalized[0].repeatType).toBe('none');
    expect(normalized[0].completedDates).toEqual([]);
  });

  it('persists, reads, filters out temp ids, and clears cloud SWR cache', async () => {
    clearLocalTodos();
    const real = createLocalTodo({ title: '云端已落库', date: '2027-01-01', priority: 'high' });
    const tempItem = { ...real, id: 'temp-12345', title: '临时未落库' };

    writeCachedCloudTodos('user-1', [real, tempItem]);
    const cached = readCachedCloudTodos('user-1');
    expect(cached).not.toBeNull();
    expect(cached?.length).toBe(1);
    expect(cached?.[0].title).toBe('云端已落库');

    const localAll = await fetchAllTodos(null);
    expect(localAll.length).toBe(1);

    clearCachedCloudTodos('user-1');
    expect(readCachedCloudTodos('user-1')).toBeNull();
  });

  it('getLocalTodosReadOnly does not seed demo todos into localStorage', () => {
    expect(localStorage.getItem(LOCAL_TODOS_STORAGE_KEY)).toBeNull();
    expect(getLocalTodosReadOnly()).toEqual([]);
    expect(localStorage.getItem(LOCAL_TODOS_STORAGE_KEY)).toBeNull();
  });

  it('generateTodoId emits RFC4122 v4 UUIDs and createLocalTodo honors custom id', () => {
    clearLocalTodos();
    const id = generateTodoId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    const created = createLocalTodo({ id, title: '指定ID任务', date: '2027-01-01' });
    expect(created.id).toBe(id);
    expect(getLocalTodosReadOnly().some((t) => t.id === id)).toBe(true);
  });
});
