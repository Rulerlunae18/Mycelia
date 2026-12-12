// Кольори для canvas-фону беремо з тих самих CSS-змінних, що й увесь інтерфейс,
// тож палітру змінюють в одному місці. Змінні лежать як «R G B», canvas хоче «R, G, B».
const FALLBACK = { thread: '40, 170, 200', glow: '61, 245, 224', trail: '150, 190, 255', spark: '232, 255, 253' };
const VARS = { thread: '--thread-rgb', glow: '--glow-rgb', trail: '--trail-rgb', spark: '--spark-rgb' };

export const toCommaRgb = (value) => String(value ?? '').trim().split(/[\s,]+/).filter(Boolean).join(', ');

export function readPalette(getVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name)) {
  const out = {};
  for (const [key, name] of Object.entries(VARS)) {
    const value = toCommaRgb(getVar(name));
    out[key] = /^\d+(\.\d+)?(, \d+(\.\d+)?){2}$/.test(value) ? value : FALLBACK[key];
  }
  return out;
}

export function readMyceliumPalette() {
  const vars = getComputedStyle(document.documentElement);
  const read = key => vars.getPropertyValue(key);
  const base = readPalette(read);
  return {
    ...base, core: base.trail,
    glow: toCommaRgb(read('--pulse-rgb')) || base.glow,
    spark: toCommaRgb(read('--pulse-head-rgb')) || base.spark,
  };
}

// Перехід змінює тільки колір, маршрут і швидкість імпульсу зберігаються.
export function interpolatePalette(from, to, fraction) {
  const result = {};
  for (const key of Object.keys(to)) {
    const start = from[key].split(',').map(Number);
    result[key] = to[key].split(',').map((value, i) =>
      Math.round(start[i] + (Number(value) - start[i]) * fraction)).join(', ');
  }
  return result;
}
