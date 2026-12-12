import { bilateralLayout } from './bilateral.js';
import { DEFAULT_OPTIONS, normalize, visibleNodes } from './shared.js';

export const hasPosition = row => Number.isFinite(row.positionX) && Number.isFinite(row.positionY);

// Шукаємо найближчий вільний проміжок у стовпці по обидва боки від батька.
function near(parent, size, occupied, { gapX, gapY }) {
  const { width, height } = size;
  const y = parent.y + (parent.height - height) / 2;
  const columns = [parent.x + parent.width + gapX, parent.x - width - gapX];
  let best;
  for (const x of columns) {
    const blocks = [...occupied.values()].filter(r =>
      x < r.x + r.width + gapY && x + width + gapY > r.x).sort((a, b) => a.y - b.y);
    let below = y;
    let above = y;
    for (const r of blocks) {
      if (below + height + gapY <= r.y) break;
      below = Math.max(below, r.y + r.height + gapY);
    }
    for (const r of blocks.reverse()) {
      if (above >= r.y + r.height + gapY) break;
      above = Math.min(above, r.y - gapY - height);
    }
    const candidate = below - y <= y - above ? below : above;
    if (!best || Math.abs(candidate - y) < Math.abs(best.y - y)) best = { x, y: candidate, width, height };
    if (best.y === y) break;
  }
  return best;
}

// Координати лівого верхнього кута у просторі карти. Згорнуті нащадки
// також мають місце, тому їх можна переносити разом з усією гілкою.
export function freeRects(root, { seed, reset = false, ...options } = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const rects = new Map();
  if (!reset) {
    for (const node of root.walk()) {
      const row = node.extra;
      if (hasPosition(row)) {
        rects.set(node.id, { x: row.positionX, y: row.positionY, ...opts.measure(node) });
      }
    }
  }
  if (!rects.size) {
    const initial = seed ?? normalize(bilateralLayout.compute(root, opts), opts.padding).rects;
    for (const [id, rect] of initial) rects.set(id, rect);
  }
  for (const node of root.walk()) {
    if (rects.has(node.id)) continue;
    const size = opts.measure(node);
    const parent = rects.get(node.parent?.id);
    rects.set(node.id, parent ? near(parent, size, rects, opts) : { x: opts.padding, y: opts.padding, ...size });
  }
  return rects;
}

// Усунення шуму дробових координат при переході між JS, JSON і PostgreSQL.
const coordinate = value => Math.round(value * 1e6) / 1e6;
export const positionsOf = rects => Array.from(rects, ([id, r]) => ({
  id, positionX: coordinate(r.x), positionY: coordinate(r.y),
}));

export const freeLayout = {
  name: 'free',
  label: 'Вільна',
  preserveOrigin: true,
  compute(root, options = {}) {
    const rects = freeRects(root, options);
    const visible = new Map();
    for (const { id } of visibleNodes(root)) {
      const rect = rects.get(id);
      const point = options.preview?.get(id);
      visible.set(id, point ? { ...rect, ...point } : rect);
    }
    return visible;
  },
};
