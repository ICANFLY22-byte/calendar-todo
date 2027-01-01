import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearLocalTodos,
  createLocalTodo,
  deleteLocalTodo,
  getLocalTodos,
  getLocalTodosByRange,
  LOCAL_TODOS_STORAGE_KEY,
  updateLocalTodo,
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
});
