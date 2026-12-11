import { BogTheme, BerryTheme, EywaTheme, ForestTheme, OceanTheme, PaperTheme } from './concrete.js';

// Реєстр: додати тему означає написати палітру і один рядок тут
export const THEMES = {
  [EywaTheme.name]: EywaTheme,
  [BerryTheme.name]: BerryTheme,
  [ForestTheme.name]: ForestTheme,
  [PaperTheme.name]: PaperTheme,
  [OceanTheme.name]: OceanTheme,
};

export const THEME_NAMES = Object.keys(THEMES); // збігається з THEMES на сервері
export const DEFAULT_THEME = 'eywa';

// Невідома назва (наприклад, «default» зі старих карт) дає тему за замовчуванням
export const getTheme = (name) => name === BogTheme.name ? BogTheme : THEMES[name] ?? THEMES[DEFAULT_THEME];

export { ThemeFactory } from './ThemeFactory.js';
