import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../api/http';
import { LayoutContext } from '../core/layout';
import { freeRects, positionsOf } from '../core/layout/free';
import { spatialDrag } from '../core/dragdrop';
import { useMapEditorStore } from './mapEditor';

vi.mock('../api/http', () => ({ http: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

describe('Збереження ручного розташування', () => {
  let store;
  const snapshot = () => positionsOf(freeRects(store.root));
  const move = (id, branch = false) => {
    const drag = spatialDrag(store.root.find(id), freeRects(store.root), branch);
    return store.positionNodes(id, positionsOf(drag(-80, 23.5)));
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    setActivePinia(createPinia());
    store = useMapEditorStore();
    http.get.mockResolvedValue({ map: {
      id: 'm', layout: 'tree',
      nodes: [
        { id: 'r', text: 'R', parentId: null, positionX: null, positionY: null },
        { id: 'a', text: 'A', parentId: 'r', order: 0 },
        { id: 'b', text: 'B', parentId: 'a', order: 0 },
      ],
    } });
    await store.load('m');
  });

  it.each(['tree', 'radial', 'bilateral'])('перший перехід з %s, повернення, повторне завантаження', async layout => {
    await store.setLayout(layout);
    const auto = positionsOf(new LayoutContext(layout).compute(store.root).rects);
    await store.setLayout('free');
    expect(http.patch).toHaveBeenLastCalledWith('/maps/m/nodes/positions', { layout: 'free', positions: auto });
    for (const row of auto) expect(store.nodes.find(n => n.id === row.id)).toMatchObject(row);
    await move('r');
    const manual = snapshot();
    await store.setLayout('radial');
    await store.setLayout('free');
    expect(snapshot()).toEqual(manual);
    http.get.mockResolvedValue({ map: { ...store.map, nodes: store.nodes.map(n => ({ ...n })) } });
    await store.load('m');
    expect(snapshot()).toEqual(manual);
    expect(store.root.isRoot).toBe(true);
  });

  it.each([false, true])('одна команда, один PATCH на жест, гілка = %s', async branch => {
    await store.setLayout('free');
    const initial = snapshot();
    http.patch.mockClear();
    await move('a', branch);
    const moved = snapshot();
    expect(http.patch).toHaveBeenCalledTimes(1);
    expect(http.patch.mock.calls[0][1].positions).toHaveLength(branch ? 2 : 1);
    expect(moved[0]).toEqual(initial[0]);
    expect(moved[2].positionX).toBe(initial[2].positionX - (branch ? 80 : 0));
    expect(store.root.find('b').parent.id).toBe('a');
    await store.undo();
    expect(snapshot()).toEqual(initial);
    expect(store.historyState.canUndo).toBe(false);
    await store.redo();
    expect(snapshot()).toEqual(moved);
    expect(http.patch).toHaveBeenCalledTimes(3);
  });

  it('повтор додавання зберігає координати, отримані вже після створення', async () => {
    http.post.mockResolvedValueOnce({ node: { id: 'c', text: 'C', parentId: 'r', order: 1 } });
    await store.addChildAndSelect('r');
    await store.setLayout('free');
    const fixed = snapshot();
    http.delete.mockResolvedValue({ deleted: ['c'], changes: [] });
    await store.undo();
    http.post.mockImplementation(async (_, data) => ({ nodes: data.nodes, changes: [] }));
    await store.redo();
    expect(snapshot()).toEqual(fixed);
  });

  it('відкочує помилку початкового запису, жесту й скасування', async () => {
    const fail = () => http.patch.mockRejectedValueOnce(new Error('Мережа'));
    fail();
    await expect(store.setLayout('free')).rejects.toThrow('Мережа');
    expect(store.layout).toBe('tree');
    expect(store.nodes[0].positionX).toBeNull();
    await store.setLayout('free');
    const before = snapshot();
    fail();
    await expect(move('a', true)).rejects.toThrow('Мережа');
    expect(snapshot()).toEqual(before);
    expect(store.historyState.canUndo).toBe(false);
    await move('a', true);
    const after = snapshot();
    fail();
    await expect(store.undo()).rejects.toThrow('Мережа');
    expect(snapshot()).toEqual(after);
    expect(store.historyState.canUndo).toBe(true);
  });

  it('скидання можна скасувати, редагування й відновлення не зсувають карту', async () => {
    await store.setLayout('free');
    await move('r');
    const moved = snapshot();
    await store.resetPositions();
    expect(snapshot()).not.toEqual(moved);
    await store.undo();
    expect(snapshot()).toEqual(moved);
    http.patch.mockResolvedValue({ node: { text: 'Нова довга назва' } });
    await store.rename('a', 'Нова довга назва');
    expect(snapshot()).toEqual(moved);
    http.post.mockImplementation(async (_url, data) => data.nodes
      ? { nodes: data.nodes, changes: [] }
      : { node: { ...data, id: 'new', order: 1 } });
    const added = await store.addChildAndSelect('a');
    expect(added.positionX).toBeTypeOf('number');
    expect(snapshot().slice(0, 3)).toEqual(moved);
    const full = snapshot();
    http.delete.mockResolvedValue({ deleted: ['new'], changes: [] });
    await store.remove('new');
    expect(snapshot()).toEqual(moved);
    await store.undo();
    expect(snapshot()).toEqual(full);
  });
});
