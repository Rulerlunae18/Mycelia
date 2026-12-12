import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createAppearance, paletteVariables } from './appearance';
import { http } from './api/http';
import { useMapEditorStore } from './stores/mapEditor';
import { getTheme, THEME_NAMES } from './core/theme';
import { contrastRatio } from './core/theme/contrast';

function surface() {
  const values = {};
  const dataset = {};
  const apply = createAppearance({
    dataset,
    style: {
      setProperty(key, value) { values[key] = value; },
      removeProperty(key) { delete values[key]; },
    },
  });
  return { apply, dataset, values };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Оформлення активної карти', () => {
  it.each(THEME_NAMES)('%s: обидва режими та зворотна зміна всіх змінних', name => {
    const { apply, values, dataset } = surface();
    for (const mode of ['dark', 'light']) {
      apply(name, mode);
      const original = { ...values };
      const factory = getTheme(name, mode);
      expect(values).toEqual(paletteVariables(factory));
      expect(values['--bg']).toBe(factory.createCanvasStyle().background);
      expect(contrastRatio(values['--accent'], values['--accent-ink'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(values['--muted'], values['--bg'])).toBeGreaterThanOrEqual(4.5);
      for (const other of THEME_NAMES) {
        apply(other, mode);
        expect(values).toEqual(paletteVariables(getTheme(other, mode)));
        apply(name, mode);
        expect(values).toEqual(original);
      }
      apply(null, mode === 'dark' ? 'light' : 'dark');
      expect(dataset.palette).toBe(name);
      expect(values['--bg']).not.toBe(original['--bg']);
      expect(values['--thread-rgb']).not.toBe(original['--thread-rgb']);
    }
  });

  it('Болото → Шавлія → Болото, завантаження вкладки та повернення в архів', async () => {
    const saved = new Map();
    vi.stubGlobal('localStorage', { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) });
    setActivePinia(createPinia());
    const editor = useMapEditorStore();
    const ui = surface();
    ui.apply(null, 'dark');
    expect(ui.dataset.palette).toBe('bog');
    vi.spyOn(http, 'get').mockImplementation(async path => ({
      map: { id: path, theme: path.endsWith('/1') ? 'bog' : 'paper', nodes: [] },
    }));
    for (const id of [1, 2, 1]) {
      const loading = editor.load(id);
      const last = ui.dataset.palette;
      ui.apply(editor.map && editor.theme, 'dark');
      expect(ui.dataset.palette).toBe(last);
      await loading;
      ui.apply(editor.theme, 'dark');
      const expected = id === 1 ? 'bog' : 'paper';
      expect(ui.dataset.palette).toBe(expected);
      const archive = surface();
      archive.apply(null, 'light');
      expect(archive.dataset.palette).toBe(expected);
    }
  });
});
