import { computed, ref, watchEffect } from 'vue';
import { APP_THEME, getTheme, THEME_NAMES } from './core/theme';

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* У приватній сесії налаштування лишаються в пам'яті. */ }
}

export const light = ref(read('mycelia.appearance') !== 'dark');
export const mode = computed(() => light.value ? 'light' : 'dark');
watchEffect(() => save('mycelia.appearance', mode.value));

// Старі клієнти тримали «Болото» окремим прапорцем до першого вибору іншої теми.
export const usesBog = id => read('mycelia.bog.' + id) === '1';
export const forgetBog = id => save('mycelia.bog.' + id, null);

export function paletteVariables(factory) {
  return { ...factory.createInterfaceStyle(), ...factory.createMyceliumStyle() };
}

export function createAppearance(root) {
  const saved = read('mycelia.palette');
  let last = THEME_NAMES.includes(saved) ? saved : APP_THEME;
  let keys = [];
  return (active, variant) => {
    if (active) {
      last = getTheme(active).name;
      save('mycelia.palette', last);
    }
    if (root.dataset.palette === last && root.dataset.mode === variant && keys.length) return;
    const vars = paletteVariables(getTheme(last, variant));
    for (const key of keys) if (!(key in vars)) root.style.removeProperty(key);
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
    keys = Object.keys(vars);
    root.dataset.palette = last;
    root.dataset.mode = variant;
  };
}
