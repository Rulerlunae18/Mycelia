// Запускати з локальним сервером і тестовою PostgreSQL. Дані створюємо через UI.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const origin = 'http://localhost:' + (process.env.PORT || 3000);
const artifacts = process.env.E2E_OUTPUT;
if (artifacts) await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const desktop = { width: 1258, height: 760 };
const context = await browser.newContext({ viewport: desktop, reducedMotion: process.env.E2E_MOTION || 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on('pageerror', err => errors.push(err.message));
const writes = [];
page.on('request', req => {
  if (req.method() === 'PATCH' && /\/nodes\/(positions|[^/]+\/move)$/.test(req.url())) writes.push(req.url());
});
const button = name => page.getByRole('button', { name, exact: true });
const nodes = page.locator('g[data-node-id]');
const points = (locator = nodes) => locator.evaluateAll(els => Object.fromEntries(els.map(el => [
  el.dataset.nodeId, el.getAttribute('transform'),
])));
const edges = () => page.locator('path.edge').evaluateAll(els => els.map(el => el.getAttribute('d')));
const snap = async name => {
  if (artifacts) await page.screenshot({ path: join(artifacts, name + '.png') });
};
async function patch(action, suffix = '/positions') {
  const [res] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith(suffix)), action(),
  ]);
  assert.ok(res.ok(), res.url() + ' ' + res.status());
  await res.finished();
}
async function layout(name) {
  const b = button(name);
  await b.click();
  await page.locator('.layouts button[aria-pressed="true"]:enabled').filter({ hasText: name }).waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function map() {
  const result = await page.request.get(origin + '/api' + new URL(page.url()).pathname);
  assert.ok(result.ok());
  return (await result.json()).map;
}
const hierarchy = rows => Object.fromEntries(rows.map(n => [n.id, [n.parentId, n.order]]));
const saved = rows => Object.fromEntries(rows.map(n => [n.id, 'translate(' + n.positionX + ' ' + n.positionY + ')']));
const center = async node => {
  const r = await node.boundingBox();
  return [r.x + r.width / 2, r.y + r.height / 2];
};
async function drag(node, x, y) {
  const [sx, sy] = await center(node);
  const id = await node.getAttribute('data-node-id');
  const before = await points();
  const paths = await edges();
  const count = writes.length;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move((sx + x) / 2, (sy + y) / 2, { steps: 6 });
  assert.notDeepEqual(await edges(), paths, 'Лінії мають рухатись до відпускання кнопки');
  await page.mouse.move(x, y, { steps: 6 });
  assert.equal(writes.length, count);
  await patch(() => page.mouse.up());
  assert.equal(writes.length, count + 1);
  const after = await points();
  assert.notEqual(after[id], before[id]);
  assert.deepEqual(after, { ...before, [id]: after[id] });
  const [cx, cy] = await center(node);
  assert.ok(Math.hypot(cx - x, cy - y) < 1);
  assert.deepEqual(saved((await map()).nodes), after);
  console.log(await node.getAttribute('aria-label'), before[id], '→', after[id]);
}

try {
  await page.goto(origin + '/register');
  await page.fill('#email', 'demo-' + randomUUID().slice(0, 8) + '@example.test');
  await page.fill('#password', randomUUID());
  await button('Створити акаунт').click();
  await page.getByPlaceholder('Назва нової карти').fill('Міцелій');
  await button('Створити').click();
  await nodes.first().click();
  for (const text of ['Гіфи', 'Плодове тіло']) {
    await page.keyboard.press('Tab');
    const input = page.getByLabel('Текст вузла', { exact: true });
    await input.fill(text);
    await patch(() => input.press('Enter'), '/' + await nodes.last().getAttribute('data-node-id'));
  }
  await page.locator('.surface').click({ position: { x: 30, y: 120 } });
  const theme = page.getByLabel('Тема', { exact: true });
  const checkPalette = async (name, mode) => {
    await page.locator('html[data-palette="' + name + '"][data-mode="' + mode + '"] .canvas').waitFor();
    assert.equal(await theme.inputValue(), name);
    const { bg, canvas, preference } = await page.evaluate(() => ({
      bg: document.documentElement.style.getPropertyValue('--bg'),
      canvas: document.querySelector('.canvas').style.getPropertyValue('--c-bg'),
      preference: localStorage.getItem('mycelia.appearance'),
    }));
    assert.equal(canvas, bg);
    assert.equal(preference, mode);
    assert.equal(parseInt(bg.slice(1, 3), 16) > 128, mode === 'light');
  };
  for (const mode of ['light', 'dark']) {
    for (const name of ['paper', 'bog', 'paper', 'eywa', 'forest', 'berry', 'ocean', 'paper']) {
      if (await theme.inputValue() === name) continue;
      await patch(() => theme.selectOption(name), new URL(page.url()).pathname);
      await checkPalette(name, mode);
    }
    await button(mode === 'light' ? 'Темна тема' : 'Світла тема').click();
    await checkPalette('paper', mode === 'light' ? 'dark' : 'light');
  }
  console.log('All palettes preserve light/dark, including paper → bog → paper');
  await button('Створити нову карту у вкладці').click();
  await checkPalette('bog', 'light');
  await page.getByRole('link', { name: 'Міцелій', exact: true }).click();
  await checkPalette('paper', 'light');
  const original = hierarchy((await map()).nodes);
  assert.equal(Object.keys(original).length, 3);
  assert.equal((await edges()).length, 2);
  const modes = ['Радіальна', 'Дерево', 'Двостороння', 'Вільна'];
  await layout(modes[0]);
  const seeded = await Promise.all((await nodes.all()).map(center));
  await layout('Вільна');
  const firstFree = await Promise.all((await nodes.all()).map(center));
  firstFree.forEach(([x, y], i) => assert.ok(Math.hypot(x - seeded[i][0], y - seeded[i][1]) < 0.001));
  await snap('Before');
  await drag(nodes.nth(0), 325, 447);
  await drag(nodes.nth(1), 641, 237);
  const beforeLast = await points();
  await drag(nodes.nth(2), 916, 550);
  const manual = await points();
  await patch(() => button('Скасувати').click());
  assert.deepEqual(await points(), beforeLast);
  await patch(() => button('Повторити').click());
  assert.deepEqual(await points(), manual);
  await page.locator('.surface').click({ position: { x: 30, y: 120 } });
  const screen = await Promise.all((await nodes.all()).map(center));
  await snap('Moved');
  await page.reload();
  await nodes.nth(2).waitFor();
  await page.waitForFunction(width => document.querySelector('.canvas.free')?.clientWidth === width, desktop.width);
  assert.deepEqual(await points(), manual);
  assert.deepEqual(await Promise.all((await nodes.all()).map(center)), screen);
  await checkPalette('paper', 'light');
  await snap('Reloaded');
  console.log('Reload OK', screen);
  // Нова вкладка без попередньої камери або локального стану редактора.
  const fresh = await context.newPage();
  await fresh.goto(page.url());
  await fresh.locator('.canvas.free g[data-node-id]').nth(2).waitFor();
  assert.deepEqual(await points(fresh.locator('g[data-node-id]')), manual);
  await fresh.close();
  for (const mode of modes.slice(0, 3)) {
    await layout(mode);
    const data = await map();
    assert.deepEqual(saved(data.nodes), manual);
    assert.deepEqual(hierarchy(data.nodes), original);
    await layout('Вільна');
    assert.deepEqual(await points(), manual);
  }
  assert.equal(writes.filter(url => url.endsWith('/move')).length, 0);
  const exports = {};
  for (const kind of ['SVG', 'PNG', 'Markdown']) {
    const [file] = await Promise.all([page.waitForEvent('download'), button('⤓ ' + kind).click()]);
    exports[kind] = await readFile(await file.path());
    if (artifacts) await file.saveAs(join(artifacts, file.suggestedFilename()));
  }
  const svg = exports.SVG.toString();
  for (const [id, point] of Object.entries(manual)) assert.ok(svg.includes('transform="' + point + '" data-node-id="' + id + '"'));
  assert.equal(exports.Markdown.toString().trim(), '# Міцелій\n\n- Гіфи\n  - Плодове тіло');
  // Порівнюємо пікселі PNG з растрованим SVG у тому ж браузері.
  assert.ok(await page.evaluate(async ([vector, raster]) => {
    const img = async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    };
    const a = await img('data:image/svg+xml;base64,' + vector);
    const b = await img('data:image/png;base64,' + raster);
    const canvas = document.createElement('canvas');
    canvas.width = b.width;
    canvas.height = b.height;
    const ctx = canvas.getContext('2d');
    const draw = image => {
      ctx.drawImage(image, 0, 0, b.width, b.height);
      return ctx.getImageData(0, 0, b.width, b.height).data;
    };
    const expected = draw(a);
    const actual = draw(b);
    return actual.every((v, i) => v === expected[i]);
  }, [exports.SVG.toString('base64'), exports.PNG.toString('base64')]));
  for (const width of [1440, 1181, 1180, 1024, 821, 768, 540, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const group = page.getByRole('group', { name: 'Розкладка' });
    assert.deepEqual(await group.getByRole('button').allTextContents(), modes);
    const boxes = await Promise.all(modes.map(mode => button(mode).boundingBox()));
    assert.ok(boxes.every(b => b && b.y === boxes[0].y && b.x >= 0 && b.x + b.width <= width), JSON.stringify({ width, boxes }));
    if (width === 390) {
      await layout('Дерево');
      await layout('Вільна');
      await button('Вписати').click();
      await snap('Mobile');
    }
  }
  assert.deepEqual(errors, []);
  console.log('Free layout OK · hierarchy, undo/redo, all layouts, SVG, PNG, Markdown, toolbar 320–1440px');
} catch (e) {
  await snap('Error');
  console.error((await page.locator('body').innerText()).slice(0, 500));
  throw e;
} finally {
  await browser.close();
}
