import { ThemeFactory } from './ThemeFactory.js';
import { BoundaryStyle, CanvasStyle, EdgeStyle, LinkStyle, MarkStyle, NodeStyle } from './products.js';
import { inkOn, withAlpha } from './contrast.js';

const rgb = hex => hex.slice(1).match(/../g).map(c => parseInt(c, 16));
const channels = hex => rgb(hex).join(' ');
function mix(a, b, weight) {
  const end = rgb(b);
  return '#' + rgb(a).map((v, i) =>
    Math.round(v + (end[i] - v) * weight).toString(16).padStart(2, '0')).join('');
}

// Спільна реалізація «з палітри»: конкретна тема лише називає себе і дає палітру.
class PaletteTheme extends ThemeFactory {
  constructor(name, label, palette) {
    super();
    this._name = name;
    this._label = label;
    this.p = palette;
  }

  get name() { return this._name; }
  get label() { return this._label; }

  createNodeStyle({ isRoot = false, selected = false } = {}) {
    const { p } = this;
    return new NodeStyle({
      fill: isRoot ? p.accent : p.node,
      stroke: selected || isRoot ? p.accent : p.nodeBorder,
      strokeWidth: selected ? 3 : 1.5,
      textColor: isRoot ? p.accentInk : p.text,
      fontSize: isRoot ? 15 : 13,
      fontWeight: isRoot ? 700 : 400,
    });
  }

  createEdgeStyle(depth = 1) {
    return new EdgeStyle({ stroke: this.p.edge, width: Math.max(1.4, 3.2 - depth * 0.6), opacity: 0.55 });
  }

  createMarkStyle(kind, key) {
    const fill = this.p[kind]?.[key] ?? this.p.edge;
    return new MarkStyle({ fill, ink: inkOn(fill) });
  }

  // Кольори областей беремо з палітри значків теми, вони вже підібрані під її фон
  createBoundaryStyle(index = 0) {
    const colors = Object.values(this.p.category);
    const color = colors[index % colors.length];
    return new BoundaryStyle({ stroke: color, fill: withAlpha(color, 0.08), labelColor: color });
  }

  // Зв'язки відрізняються від гілок кольором (другий акцент теми) і штрихом, щоб не плутались з деревом
  createLinkStyle({ selected = false } = {}) {
    const { p } = this;
    return new LinkStyle({
      stroke: selected ? p.accent : p.link, width: selected ? 2.6 : 1.8,
      labelColor: p.text, labelBg: p.canvas, selectedStroke: p.accent,
    });
  }

  createInterfaceStyle() {
    const { canvas, text, node, nodeBorder, accent, accentInk } = this.p;
    const light = this.mode === 'light';
    const surface = light ? node : mix(canvas, node, 0.52);
    const spark = light ? mix(text, accent, 0.35) : mix(text, '#ffffff', 0.55);
    return {
      '--bg': canvas, '--bg-rgb': channels(canvas), '--halo': mix(canvas, accent, light ? 0.13 : 0.28),
      '--surface': surface, '--surface-2': light ? mix(canvas, accent, 0.09) : node,
      '--border': mix(canvas, nodeBorder, 0.68), '--panel-rgb': channels(surface),
      '--deep-rgb': channels(light ? mix(canvas, node, 0.5) : mix(canvas, '#000000', 0.36)),
      '--ink': text, '--text': mix(text, canvas, 0.05), '--soft': mix(text, accent, 0.48),
      '--muted': mix(text, canvas, light ? 0.24 : 0.27),
      '--glow': accent, '--glow-rgb': channels(accent), '--accent': accent, '--accent-ink': accentInk,
      '--glow-hi': mix(accent, light ? '#000000' : '#ffffff', light ? 0.18 : 0.32),
      '--spark': spark, '--spark-rgb': channels(spark),
      '--danger': light ? '#963633' : '#ff9f90',
    };
  }

  createMyceliumStyle() {
    const { edge, link, accent } = this.p;
    return {
      '--thread-rgb': channels(mix(edge, accent, 0.2)), '--trail-rgb': channels(link),
      '--pulse-rgb': channels(mix(link, '#ffffff', 0.22)),
      '--pulse-head-rgb': channels(mix(link, '#ffffff', 0.8)),
    };
  }

  createCanvasStyle() {
    const { p } = this;
    return new CanvasStyle({ background: p.canvas, dot: p.dot, accent: p.accent, ink: p.text });
  }
}

const DARK_MARKS = {
  category: { idea: '#f4c95d', task: '#7ee0a4', question: '#7aa8ff', info: '#9fb4c7', risk: '#ff8a6b', decision: '#c79bff' },
  priority: { low: '#8fa89a', normal: '#7aa8ff', high: '#ffb454', urgent: '#ff6b6b' },
};
const LIGHT_MARKS = {
  category: { idea: '#905e20', task: '#1f8a56', question: '#2f62d1', info: '#51697d', risk: '#c2410c', decision: '#7c3aed' },
  priority: { low: '#64748b', normal: '#2f62d1', high: '#b45309', urgent: '#c81e1e' },
};

// Дві незалежні фабрики на родину. Вибір режиму не мутує спільний екземпляр.
function family(name, label, dark, light) {
  const create = (mode, colors, marks) => {
    const [canvas, node, nodeBorder, text, accent, accentInk, edge, link] = colors;
    const palette = { canvas, node, nodeBorder, text, accent, accentInk, edge, link, dot: withAlpha(accent, 0.13), ...marks };
    return Object.assign(new PaletteTheme(name, label, palette), { mode });
  };
  return { dark: create('dark', dark, DARK_MARKS), light: create('light', light, LIGHT_MARKS) };
}

// Полотно, вузол, рамка, текст, акцент, напис на акценті, гілка, додатковий зв'язок.
export const families = {
  bog: family('bog', 'Болото',
    ['#0a0713', '#1c1432', '#6b5388', '#f3eaff', '#b98cff', '#14062a', '#9c82b8', '#91d6b4'],
    ['#ede9f6', '#fbf9ff', '#baa9d1', '#332443', '#684496', '#ffffff', '#84699d', '#277258']),
  eywa: family('eywa', 'Ейва',
    ['#060d1a', '#0c1b30', '#1f4d63', '#e3f9fc', '#3df5e0', '#021a1c', '#2aa8b5', '#ff6bd6'],
    ['#e0f3f4', '#f5fdfc', '#97c2c6', '#16323d', '#006964', '#ffffff', '#367f89', '#a22b80']),
  berry: family('berry', 'Ягоди',
    ['#161d1a', '#212d28', '#3b4e45', '#e8f1f0', '#b3a2ee', '#15102a', '#6b8c88', '#f0b87a'],
    ['#e9efec', '#f9fcfa', '#b2bfc0', '#253532', '#664890', '#ffffff', '#597a77', '#965b22']),
  forest: family('forest', 'Ліс',
    ['#16221c', '#1d2d25', '#2f4a3b', '#e6efe9', '#7ee0a4', '#0a1f14', '#7ee0a4', '#f4c95d'],
    ['#e1f0e6', '#f5fcf7', '#9cc5ae', '#173627', '#226440', '#ffffff', '#408661', '#95630a']),
  paper: family('paper', 'Шавлія та бурштин',
    ['#1c211a', '#2b3429', '#606e52', '#f4f3e6', '#b6ce9e', '#182315', '#a1b48a', '#edb565'],
    ['#e8ede3', '#f7f8f1', '#aabda5', '#25362c', '#426549', '#ffffff', '#657e62', '#b7791f']),
  ocean: family('ocean', 'Океан',
    ['#0f1b2d', '#162a45', '#2d4a73', '#e4edf9', '#6cb4ff', '#06182e', '#6cb4ff', '#ffb454'],
    ['#e4effa', '#f7fbff', '#a4bdd9', '#192e4b', '#235995', '#ffffff', '#407aaf', '#a25c12']),
};

// Іменовані експорти для клієнтів без явного режиму.
export const BogTheme = families.bog.dark;
export const EywaTheme = families.eywa.dark;
export const BerryTheme = families.berry.dark;
export const ForestTheme = families.forest.dark;
export const PaperTheme = families.paper.light;
export const OceanTheme = families.ocean.dark;
