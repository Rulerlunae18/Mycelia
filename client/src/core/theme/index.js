import { families, BogTheme, BerryTheme, EywaTheme, ForestTheme, OceanTheme, PaperTheme } from './concrete.js';

// Реєстр: додати тему означає написати палітру і один рядок тут
export const THEMES = {
  [BogTheme.name]: BogTheme,
  [EywaTheme.name]: EywaTheme,
  [BerryTheme.name]: BerryTheme,
  [ForestTheme.name]: ForestTheme,
  [PaperTheme.name]: PaperTheme,
  [OceanTheme.name]: OceanTheme,
};

export const THEME_NAMES = Object.keys(THEMES); // збігається з THEMES на сервері
// Залишаємо оформлення старих карт із ключем «default» та початкову тему нового редактора.
export const DEFAULT_THEME = 'eywa';
export const APP_THEME = 'bog';

export function getTheme(name, mode) {
  const key = Object.hasOwn(THEMES, name) ? name : DEFAULT_THEME;
  return mode === 'dark' || mode === 'light' ? families[key][mode] : THEMES[key];
}

export { ThemeFactory } from './ThemeFactory.js';
