import { describe, it, expect } from 'vitest';
import { TreeNode } from '../TreeNode';
import { spatialDrag } from '../dragdrop';
import { renderSvg, toMarkdown } from '../export';
import { MapRenderer } from '../render/MapRenderer';
import { SvgSceneBackend } from '../render/SvgSceneBackend';
import { fitTransform } from '../viewport';
import { LayoutContext } from './index';
import { freeRects } from './free';

function tree() {
  return TreeNode.fromFlat([
    { id: 'r', parentId: null, text: 'Корінь', positionX: -245.5, positionY: -42 },
    { id: 'a', parentId: 'r', text: 'План', positionX: 0, positionY: 100, priority: 'high', category: 'task' },
    { id: 'b', parentId: 'a', text: 'Крок', positionX: 185, positionY: 76 },
  ]);
}

describe('Вільна розкладка', () => {
  it('геометрія не залежить від лівого краю, камери й ширини тексту', () => {
    const root = tree();
    const ctx = new LayoutContext('free');
    const { rects, bounds } = ctx.compute(root);
    expect(rects.get('r')).toMatchObject({ x: -245.5, y: -42 });
    for (const width of [390, 1600]) {
      const { scale, tx } = fitTransform(bounds, { width, height: 800 });
      expect(tx + (bounds.x + bounds.width / 2) * scale).toBeCloseTo(width / 2);
    }
    root.extra.positionX = -540;
    root.text = 'Дуже довга назва карти';
    expect(ctx.compute(root).rects.get('a')).toEqual(rects.get('a'));
    expect(ctx.use('tree').compute(root).rects.get('r').x).toBe(40);
    expect(ctx.use('free').compute(root).rects.get('r').x).toBe(-540);
  });

  it('додає нові вузли поруч, оминаючи попередні позиції', () => {
    const root = tree();
    const old = freeRects(root);
    for (let i = 0; i < 12; i++) root.add(new TreeNode({ id: String(i), text: 'Додаткова ідея' }));
    const now = freeRects(root);
    for (const [id, r] of old) expect(now.get(id)).toEqual(r);
    for (const a of now.values()) for (const b of now.values()) {
      if (a !== b) expect(a.x >= b.x + b.width || b.x >= a.x + a.width ||
        a.y >= b.y + b.height || b.y >= a.y + a.height).toBe(true);
    }
  });

  it('перетягує корінь окремо, а гілку навіть зі схованими нащадками', () => {
    const root = tree();
    const a = root.find('a');
    a.collapsed = true;
    const r = freeRects(root);
    expect(spatialDrag(root, r, false)(5, -3)).toEqual(new Map([['r', { x: -240.5, y: -45 }]]));
    const shift = spatialDrag(a, r, true);
    shift(5, 7);
    expect(shift(-20, 12)).toEqual(new Map([['a', { x: -20, y: 112 }], ['b', { x: 165, y: 88 }]]));
    expect(root.isRoot).toBe(true);
    expect(root.find('b').parent).toBe(a);
    expect(freeRects(root)).toEqual(r);
  });

  it('оновлює лінії, область і маркери вже під час жесту', () => {
    const root = tree();
    const renderer = new MapRenderer(new SvgSceneBackend());
    const render = preview => renderer.render(root, {
      layout: 'free', preview, attachmentCounts: { a: 2 },
      boundaries: [{ id: 'group', nodeIds: ['a', 'b'] }],
      links: [{ id: 'link', fromId: 'r', toId: 'a' }],
    });
    const initial = render();
    const scene = render(spatialDrag(root.find('a'), freeRects(root), false)(50, -32));
    expect(scene.nodes[1]).toMatchObject({
      rect: { x: 50, y: 68 }, attachmentCount: 2, priority: 'high', category: 'task',
    });
    expect(scene.nodes[2].rect).toEqual(initial.nodes[2].rect);
    expect(scene.links[0].d).not.toBe(initial.links[0].d);
    expect(scene.edges[0].d).not.toBe(initial.edges[0].d);
    expect(scene.boundaries[0].path).not.toBe(initial.boundaries[0].path);
    expect(render()).toEqual(initial);
  });

  it('SVG для файлу й PNG охоплює від’ємні координати, Markdown зберігає рівні', () => {
    const root = tree();
    const markdown = toMarkdown(root);
    const svg = renderSvg(root, { layout: 'free' });
    expect(svg).toContain('viewBox="-301.5 -98 ');
    expect(svg).toContain('translate(-245.5 -42)" data-node-id="r"');
    expect(svg).toContain('translate(0 100)" data-node-id="a"');
    root.find('a').extra.positionY = -600;
    expect(toMarkdown(root)).toEqual(markdown);
    expect(markdown).toContain('  - Крок');
  });
});
