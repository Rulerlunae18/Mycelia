import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { paletteVariables } from './appearance';
import { getTheme, THEME_NAMES } from './core/theme';

const root = join(import.meta.dirname);
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const files = walk(root).filter((f) => /\.(vue|css)$/.test(f));
const css = readFileSync(join(root, 'style.css'), 'utf8');

const block = (selector) => {
  const start = css.indexOf(selector);
  return css.slice(start, css.indexOf('\n}', start));
};
const defined = (text) => new Set([...text.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));

describe('палітра інтерфейсу', () => {
  const main = defined(block(':root {'));
  const others = {};
  for (const name of THEME_NAMES) {
    for (const mode of ['light', 'dark']) {
      const keys = Object.keys(paletteVariables(getTheme(name, mode)));
      others[name + mode] = new Set(keys);
      keys.forEach(key => main.add(key));
    }
  }

  it('кожна змінна кольору, яку хтось використовує, визначена в палітрі', () => {
    const used = new Set();
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/var\((--[\w-]+)/g)) used.add(m[1]);
    const local = new Set(); // змінні, які компоненти задають самі (--n-fill, --c-accent...)
    for (const f of files) if (!f.endsWith('style.css')) for (const m of readFileSync(f, 'utf8').matchAll(/(--[\w-]+)\s*:/g)) local.add(m[1]);
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/'(--[\w-]+)'\s*:/g)) local.add(m[1]);
    const missing = [...used].filter((v) => !main.has(v) && !local.has(v));
    expect(missing).toEqual([]);
  });

  it('запасні палітри перевизначають усі кольорові змінні основної', () => {
    const colorVars = [...main].filter((v) => !['--radius', '--serif', '--line', '--glass'].includes(v));
    for (const [name, vars] of Object.entries(others)) {
      expect(colorVars.filter((v) => !vars.has(v)), name).toEqual([]);
    }
  });
});
