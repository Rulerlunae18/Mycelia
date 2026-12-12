<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { mode } from '../appearance';
import { ApiError, http } from '../api/http';
import AttachmentPanel from '../components/AttachmentPanel.vue';
import MapCanvas from '../components/MapCanvas.vue';
import MapTabs from '../components/MapTabs.vue';
import NodeItem from '../components/NodeItem.vue';
import NotePanel from '../components/NotePanel.vue';
import { download, fileName, renderSvg, svgToPng, toMarkdown } from '../core/export';
import { LAYOUTS, LAYOUT_NAMES } from '../core/layout';
import { CATEGORIES, PRIORITIES } from '../core/marks';
import { APP_THEME, THEMES, THEME_NAMES } from '../core/theme';
import { useMapEditorStore } from '../stores/mapEditor';
import { useTabsStore } from '../stores/tabs';

const route = useRoute();
const router = useRouter();
const store = useMapEditorStore();
const tabs = useTabsStore();
const error = ref('');
const deletion = ref(null);
const deleteDialog = ref(null);
const optionsOpen = ref(false);
const structureOpen = ref(false);
const inspectorOpen = ref(true);
const helpOpen = ref(false);
watch(() => store.selectedId, id => { if (id) inspectorOpen.value = true; });
const canvas = ref(null);
const uploading = ref(false);
const linkFrom = ref(null); // режим зв'язку: вузол-початок, поки не вибрано ціль
const notice = ref('');
let noticeTimer = 0;
function say(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ''), 3500);
}
const nodesWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'вузол' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'вузли' : 'вузлів');
const copyNode = (id = store.selectedId) => {
  const info = store.copyBranch(id);
  if (info) say(`Скопійовано «${info.title || 'без тексту'}»: ${info.count} ${nodesWord(info.count)}`);
};
const cutNode = (id = store.selectedId) => run(async () => {
  const info = await store.cutBranch(id);
  if (info) say(`Вирізано «${info.title || 'без тексту'}»: ${info.count} ${nodesWord(info.count)}. Вставити: Ctrl+V`);
});
const pasteNode = (id = store.selectedId) => run(async () => {
  const done = await store.pasteBranch(id);
  say(`Вставлено «${done.title || 'без тексту'}»: ${done.count} ${nodesWord(done.count)}`);
});

const textOf = (id) => store.root?.find(id)?.text || 'без тексту';
const short = (text) => (text.length > 28 ? `${text.slice(0, 27)}…` : text);

function startLink(id = store.selectedId) {
  if (!id) return;
  linkFrom.value = linkFrom.value === id ? null : id;
}
function pickTarget(id) {
  const from = linkFrom.value;
  if (!from) return;
  if (id === from) { linkFrom.value = null; return; }
  linkFrom.value = null;
  run(() => store.addLink(from, id));
}
function onSelect(id) {
  if (!id) linkFrom.value = null;
  store.select(id);
}

async function openMap(id) {
  linkFrom.value = null;
  error.value = '';
  tabs.ensureLoaded();
  try {
    await store.load(id);
    if (store.map?.id === id) tabs.open(id, store.map.title);
  } catch (err) {
    // Карту видалили або вона чужа: вкладка марна, переходимо до сусідньої
    if (id !== route.params.id) return; // запізніла відповідь про вкладку, яку вже залишили
    if (err instanceof ApiError && err.status === 404) {
      const next = tabs.close(id);
      router.replace(next ? { name: 'editor', params: { id: next } } : { name: 'maps' });
    } else {
      error.value = err.message;
    }
  }
}

onMounted(() => openMap(route.params.id));
// Той самий компонент показує різні карти: перемикання вкладки міняє лише адресу
watch(() => route.params.id, (id) => id && openMap(id));

async function uploadFiles(nodeId, files) {
  uploading.value = true;
  try {
    await run(() => store.uploadAttachments(nodeId, files));
  } finally {
    uploading.value = false;
  }
}

const creatingTab = ref(false);

async function createTab() {
  if (creatingTab.value) return;
  const origin = route.fullPath;
  creatingTab.value = true;
  try {
    await run(async () => {
      const { map } = await http.post('/maps', { title: 'Нова карта', theme: APP_THEME });
      // Не перериваємо користувача, якщо він уже перейшов на іншу карту.
      if (route.fullPath === origin) {
        await router.push({ name: 'editor', params: { id: map.id } });
      }
    });
  } finally {
    creatingTab.value = false;
  }
}

function closeTab(id) {
  const next = tabs.close(id);
  if (id !== route.params.id) return;
  router.push(next ? { name: 'editor', params: { id: next } } : { name: 'maps' });
}

function renameTab({ id, title }) {
  run(async () => {
    await store.renameMap(title);
    tabs.setTitle(id, title);
  });
}

// Експорт: SVG збирає той самий рендерер, що й полотно, але з іншим бекендом (Bridge)
async function exportAs(kind) {
  const title = store.map.title;
  if (kind === 'md') return download(new Blob([toMarkdown(store.root, { links: store.links })], { type: 'text/markdown;charset=utf-8' }), fileName(title, 'md'));
  const svg = renderSvg(store.root, {
    layout: store.layout, theme: store.theme, mode: mode.value, boundaries: store.boundaries, attachmentCounts: store.attachmentCounts, links: store.links,
  });
  if (kind === 'svg') return download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), fileName(title, 'svg'));
  return download(await svgToPng(svg), fileName(title, 'png'));
}

async function resetPositions() {
  await store.resetPositions();
  await nextTick();
  canvas.value?.fit();
}

async function run(action) {
  error.value = '';
  try {
    await action();
  } catch (err) {
    error.value = err.message;
  }
}

// Новий вузол одразу відкривається для правки: можна друкувати ідеї підряд
async function addAndEdit(create) {
  await run(async () => {
    const node = await create();
    await nextTick();
    canvas.value?.edit(node.id);
  });
}
const addChild = (id = store.selectedId) => addAndEdit(() => store.addChildAndSelect(id));
const addSibling = (id = store.selectedId) => addAndEdit(() => store.addSiblingAndSelect(id));

function removeSelected(id = store.selectedId) {
  const node = store.root?.find(id);
  if (!node || node.isRoot) return;
  const extra = node.size() - 1;
  const text = node.text || 'без тексту';
  const message = extra > 0 ? `Видалити «${text}» разом з ${extra} вкладеними?` : `Видалити «${text}»?`;
  deletion.value = { id, message };
  deleteDialog.value.showModal();
}
</script>

<template>
  <div class="editor">
    <Teleport to="#editor-tabs" defer><MapTabs :creating="creatingTab" @create="createTab" :tabs="tabs.tabs" :active-id="route.params.id" @close="closeTab" @rename="renameTab" /></Teleport>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>

    <template v-if="store.map">
      <dialog ref="deleteDialog" aria-labelledby="delete-question" @close="deletion = null">
        <form method="dialog">
          <p id="delete-question">{{ deletion?.message }}</p>
          <button class="btn" autofocus>Скасувати</button>
          <button class="btn btn-danger" @click="run(() => store.remove(deletion.id))">Видалити</button>
        </form>
      </dialog>
      <div class="deck card" role="toolbar" aria-label="Налаштування карти">
        <button class="btn btn-small" :aria-expanded="structureOpen" @click="structureOpen = !structureOpen">Структура</button>
        <button v-if="store.selected" class="btn btn-small properties" :aria-expanded="inspectorOpen" @click="inspectorOpen = !inspectorOpen">Властивості</button>
        <button class="btn btn-small" aria-label="Гарячі клавіші" :aria-expanded="helpOpen" @click="helpOpen = !helpOpen">?</button>
        <div class="seg layouts" role="group" aria-label="Розкладка">
          <button
            v-for="name in LAYOUT_NAMES"
            :key="name"
            class="btn btn-small"
            :data-layout="name"
            :title="name === 'free' ? 'Перетягуйте вузли вільно. Shift — перемістити гілку' : undefined"
            :class="{ active: store.layout === name }"
            :aria-pressed="store.layout === name"
            :disabled="store.savingLayout"
            @click="run(() => store.setLayout(name))"
          >{{ LAYOUTS[name].label }}</button>
        </div>

        <button class="btn btn-small options-trigger" :aria-expanded="optionsOpen" @click="optionsOpen = !optionsOpen">Інструменти</button>
        <div class="options" :class="{ expanded: optionsOpen }">
        <button v-if="store.layout === 'free'" class="btn btn-small reset" title="Відновити двосторонню композицію" aria-label="Скинути розташування" @click="run(resetPositions)">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <path d="M4 10a8 8 0 1 1 1 6M4 4v6h6"/>
          </svg>Скинути
        </button>
        <label class="theme">
          <span class="muted">Тема</span>
          <select :value="store.theme" :disabled="store.savingTheme" aria-label="Тема" @change="run(() => store.setTheme($event.target.value))">
            <option v-for="name in THEME_NAMES" :key="name" :value="name">{{ THEMES[name].label }}</option>
          </select>
        </label>

        <div class="seg exports" role="group" aria-label="Експорт карти">
          <button class="btn btn-small" title="Зберегти карту як векторну картинку" @click="run(() => exportAs('svg'))">⤓ SVG</button>
          <button class="btn btn-small" title="Зберегти карту як зображення" @click="run(() => exportAs('png'))">⤓ PNG</button>
          <button class="btn btn-small" title="Зберегти структуру карти як текст" @click="run(() => exportAs('md'))">⤓ Markdown</button>
        </div>

        </div>
        <div class="seg history" role="group" aria-label="Історія">
          <button
            class="btn btn-small" :disabled="!store.historyState.canUndo"
            :title="store.historyState.canUndo ? `Скасувати: ${store.historyState.undoLabel} (Ctrl+Z)` : 'Нічого скасовувати'"
            aria-label="Скасувати" @click="run(() => store.undo())"
          >↶</button>
          <button
            class="btn btn-small" :disabled="!store.historyState.canRedo"
            :title="store.historyState.canRedo ? `Повторити: ${store.historyState.redoLabel} (Ctrl+Shift+Z)` : 'Нічого повторювати'"
            aria-label="Повторити" @click="run(() => store.redo())"
          >↷</button>
        </div>
      </div>

      <MapCanvas
        v-if="store.root"
        ref="canvas"
        :root="store.root"
        :layout="store.layout"
        :theme="store.theme"
        :mode="mode"
        :boundaries="store.boundaries"
        :attachment-counts="store.attachmentCounts"
        :selected-id="store.selectedId"
        :links="store.links"
        :selected-link-id="store.selectedLinkId"
        :link-from="linkFrom"
        @select="onSelect"
        @select-link="store.selectLink"
        @pick="pickTarget"
        @start-link="startLink"
        @cancel-link="linkFrom = null"
        @remove-link="(id) => run(() => store.removeLink(id))"
        @toggle="(id) => run(() => store.toggleCollapsed(id))"
        @rename="({ id, text }) => run(() => store.rename(id, text))"
        @add-child="addChild"
        @add-sibling="addSibling"
        @remove="removeSelected"
        @copy="copyNode"
        @cut="cutNode"
        @paste="pasteNode"
        @undo="run(() => store.undo())"
        @redo="run(() => store.redo())"
        @position="({ id, positions }) => run(() => store.positionNodes(id, positions))"
        @move="({ id, parentId, index }) => run(() => store.moveAndReveal(id, parentId, index))"
      />
      <p v-if="helpOpen" class="hint">
        Колесо миші: масштаб · перетягни фон, щоб посунути карту · подвійний клік по вузлу згортає і розгортає гілку · в автоматичних розкладках тягни вузол на середину іншого, щоб зробити його дитиною, або на край, щоб змінити порядок.
        <br /><strong>Вільна розкладка.</strong> Перетягни будь-який вузол, навіть корінь. Щоб перемістити всю гілку, утримуй <kbd>Shift</kbd> або затримай палець на вузлі на пів секунди перед рухом. Ієрархія не зміниться. «Скинути» відновить двосторонню композицію.
        <br />Клавіші: <kbd>Tab</kbd> вкладений · <kbd>Enter</kbd> сусід · <kbd>F2</kbd> текст · <kbd>F</kbd> на весь екран · <kbd>L</kbd> зв'язати з іншим вузлом · <kbd>Delete</kbd> видалити · <kbd>Esc</kbd> зняти виділення · <kbd>Ctrl+C</kbd> <kbd>Ctrl+X</kbd> <kbd>Ctrl+V</kbd> копіювати, вирізати, вставити гілку · <kbd>Ctrl+Z</kbd> скасувати · <kbd>Ctrl+Shift+Z</kbd> повторити.
      </p>

      <aside v-show="(store.selected && inspectorOpen) || store.selectedLink || linkFrom" class="inspector" aria-label="Властивості">
        <button v-if="store.selected && !linkFrom" class="btn btn-small dismiss" @click="inspectorOpen = false">Згорнути</button>
      <div class="pick card" :class="{ idle: !store.selected && !store.selectedLink && !linkFrom }" aria-label="Вибраний вузол">
        <template v-if="linkFrom">
          <span class="chip" :title="textOf(linkFrom)">{{ textOf(linkFrom) }}</span>
          <span class="hintline">→ клацни вузол, до якого веде зв'язок</span>
          <span class="acts"><button class="btn btn-small" @click="linkFrom = null">Скасувати (Esc)</button></span>
        </template>
        <template v-else-if="store.selectedLink">
          <span class="chip" :title="`${textOf(store.selectedLink.fromId)} → ${textOf(store.selectedLink.toId)}`">
            {{ short(textOf(store.selectedLink.fromId)) }} → {{ short(textOf(store.selectedLink.toId)) }}
          </span>
          <input
            :key="store.selectedLink.id" :value="store.selectedLink.label ?? ''" class="link-label" maxlength="120"
            aria-label="Підпис зв'язку" placeholder="Підпис, наприклад «впливає на»"
            @change="run(() => store.setLinkLabel(store.selectedLink.id, $event.target.value))"
            @keydown.stop
          />
          <span class="acts">
            <button class="btn btn-small btn-danger" @click="run(() => store.removeLink(store.selectedLink.id))">✕ Видалити зв'язок</button>
          </span>
        </template>
        <template v-else-if="store.selected">
          <span class="chip" :title="store.selected.text">{{ store.selected.text || 'без тексту' }}</span>
          <select
            :value="store.selected.extra.category ?? ''" aria-label="Категорія"
            @change="run(() => store.patch(store.selectedId, { category: $event.target.value || null }))"
          >
            <option value="">Без категорії</option>
            <option v-for="c in CATEGORIES" :key="c.key" :value="c.key">{{ c.glyph }} {{ c.label }}</option>
          </select>
          <select
            :value="store.selected.extra.priority ?? ''" aria-label="Терміновість"
            @change="run(() => store.patch(store.selectedId, { priority: $event.target.value || null }))"
          >
            <option value="">Без терміновості</option>
            <option v-for="p in PRIORITIES" :key="p.key" :value="p.key">{{ p.glyph }} {{ p.label }}</option>
          </select>
          <span class="acts">
            <button class="btn btn-small" @click="canvas?.edit(store.selectedId)">✎ Текст</button>
            <button class="btn btn-small" @click="addChild()">＋ Вкладений</button>
            <button class="btn btn-small" title="Скопіювати гілку в буфер (Ctrl+C)" @click="copyNode()">⎘ Копіювати</button>
            <button
              class="btn btn-small" :disabled="!store.clipboardInfo"
              :title="store.clipboardInfo ? `Вставити «${store.clipboardInfo.title}» (${store.clipboardInfo.count}) всередину вибраного (Ctrl+V)` : 'Буфер порожній: скопіюй гілку'"
              @click="pasteNode()"
            >⎗ Вставити</button>
            <button v-if="!store.selected.isRoot" class="btn btn-small" title="Копія вузла з усіма вкладеними, одразу після нього" @click="run(() => store.duplicate(store.selectedId))">⧉ Дублювати</button>
            <button class="btn btn-small" title="Стрілка від цього вузла до будь-якого іншого, навіть з іншої гілки (L)" @click="startLink()">↔ Зв'язати</button>
            <button class="btn btn-small" title="Пунктирна область навколо вузла і всієї його гілки" @click="run(() => store.addBoundaryForBranch(store.selectedId))">▢ Обвести</button>
            <button v-if="!store.selected.isRoot" class="btn btn-small btn-danger" @click="removeSelected()">✕ Видалити</button>
          </span>
        </template>
        <span v-else class="hintline">Клацни вузол на карті, щоб змінити його, додати значок, нотатку чи файл.</span>
      </div>

      <div v-if="store.selected && store.map" class="panels">
        <NotePanel
          :node-id="store.selectedId"
          :node-title="store.selected.text"
          :note="store.selected.extra.note ?? ''"
          @save="({ id, note }) => run(() => store.setNote(id, note))"
        />
        <AttachmentPanel
          :map-id="store.map.id"
          :node-title="store.selected.text"
          :attachments="store.selectedAttachments"
          :busy="uploading"
          @upload="(files) => uploadFiles(store.selectedId, files)"
          @remove="(id) => run(() => store.removeAttachment(store.selectedId, id))"
        />
      </div>

      </aside>
      <aside v-if="structureOpen" class="structure" aria-label="Навігація картою">
      <details v-if="store.boundaries.length" class="card outline" open>
        <summary>Області <span class="muted">{{ store.boundaries.length }}</span></summary>
        <ul class="areas">
          <li v-for="b in store.boundaries" :key="b.id">
            <input
              :value="b.label"
              class="area-name"
              maxlength="120"
              aria-label="Назва області"
              placeholder="Без назви"
              @change="run(() => store.renameBoundary(b.id, $event.target.value))"
            />
            <span class="muted">вузлів: {{ b.nodeIds.length }}</span>
            <button class="btn btn-small btn-danger" :aria-label="`Видалити область ${b.label}`" @click="run(() => store.removeBoundary(b.id))">✕</button>
          </li>
        </ul>
      </details>

      <details v-if="store.links.length" class="card outline" open>
        <summary>Зв'язки <span class="muted">{{ store.links.length }}</span></summary>
        <ul class="areas">
          <li v-for="l in store.links" :key="l.id" :class="{ current: l.id === store.selectedLinkId }">
            <button class="link-ends" :title="`${textOf(l.fromId)} → ${textOf(l.toId)}`" @click="store.selectLink(l.id)">
              {{ short(textOf(l.fromId)) }} → {{ short(textOf(l.toId)) }}
            </button>
            <input
              :value="l.label ?? ''" class="area-name" maxlength="120" aria-label="Підпис зв'язку" placeholder="Без підпису"
              @change="run(() => store.setLinkLabel(l.id, $event.target.value))"
            />
            <button class="btn btn-small btn-danger" :aria-label="`Видалити зв'язок ${textOf(l.fromId)} → ${textOf(l.toId)}`" @click="run(() => store.removeLink(l.id))">✕</button>
          </li>
        </ul>
      </details>

      <details class="card outline" open>
        <summary>Структура <span class="muted">змінити текст вузлів списком</span></summary>
        <ul class="tree"><NodeItem v-if="store.root" :node="store.root" @remove="removeSelected" /></ul>
        <p class="muted note">Клацни на текст, щоб змінити (Enter: зберегти, Esc: скасувати).</p>
      </details>
      </aside>
    </template>
  </div>
</template>

<style scoped>
.editor { position: relative; z-index: 1; padding-bottom: 60px; }

/* ── Заголовок карти ── */
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 20px; margin-bottom: 18px; }
.title {
  margin: 0; font-family: var(--serif); font-weight: 600; font-size: clamp(2rem, 4.5vw, 2.9rem); line-height: 1.05;
  color: var(--ink); text-shadow: 0 0 28px rgb(var(--glow-rgb) / 0.22); overflow-wrap: anywhere;
}
.count { margin: 0; font-family: var(--serif); font-style: italic; font-weight: 500; font-size: 1.3rem; color: var(--soft); }

/* ── Панель карти і панель вибраного вузла ── */
.deck, .pick { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; padding: 10px 14px; border-radius: 14px; margin-bottom: 10px; }
.seg { display: inline-flex; gap: 4px; padding: 3px; background: rgb(var(--deep-rgb) / 0.45); border: 1px solid rgb(var(--glow-rgb) / 0.14); border-radius: 12px; }
.seg .btn { border-color: transparent; background: transparent; }
.seg .btn:hover { background: rgb(var(--glow-rgb) / 0.12); }
.seg .btn.active { background: var(--glow); color: var(--accent-ink); box-shadow: 0 0 14px rgb(var(--glow-rgb) / 0.3); }
.theme { display: inline-flex; align-items: center; gap: 8px; font-size: 0.9rem; }
.exports { margin-left: auto; }

.pick { min-height: 54px; }
.pick.idle { background: rgb(var(--panel-rgb) / 0.45); border-style: dashed; }
.hintline { font-family: var(--serif); font-style: italic; font-size: 1.15rem; color: var(--muted); }
.chip {
  max-width: 26ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 4px 14px;
  font-family: var(--serif); font-size: 1.2rem; font-weight: 600; color: var(--ink);
  background: radial-gradient(circle at 20% 50%, rgb(var(--glow-rgb) / 0.2), rgb(var(--deep-rgb) / 0.6));
  border: 1px solid rgb(var(--glow-rgb) / 0.5); border-radius: 999px; box-shadow: 0 0 14px rgb(var(--glow-rgb) / 0.15);
}
.acts { display: flex; flex-wrap: wrap; gap: 6px; margin-left: auto; }

dialog { width: min(420px, 92vw); background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: var(--radius); overflow-wrap: anywhere; }
dialog::backdrop { background: rgb(var(--deep-rgb) / .65); backdrop-filter: blur(4px); }
dialog .btn + .btn { margin-left: 8px; }
.editor > :is(.notice,.error) { position: absolute; z-index: 6; top: 65px; left: 50%; transform: translateX(-50%); padding: 10px 16px; width: max-content; max-width: 90vw; border: 1px solid var(--line); background: var(--surface); border-radius: var(--radius); overflow-wrap: anywhere; }
.notice { margin: 0 0 12px; font-family: var(--serif); font-style: italic; font-size: 1.15rem; color: var(--glow); }
.hint { margin: 14px 2px 22px; font-size: 0.85rem; line-height: 1.7; color: var(--muted); }

/* ── Нотатка і вкладення поруч, на вузькому екрані одна під одною ── */
.panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: 16px; align-items: start; margin-bottom: 16px; }

/* ── Області та структура ── */
.outline { margin-top: 16px; }
.outline summary { cursor: pointer; font-family: var(--serif); font-size: 1.5rem; font-weight: 600; color: var(--ink); list-style-position: outside; }
.outline summary .muted { margin-left: 8px; font-family: inherit; font-size: 1.1rem; font-style: italic; font-weight: 500; }
.outline summary { display: flex; align-items: baseline; list-style: none; }
.outline summary::-webkit-details-marker { display: none; }
/* «брунька»: закрита порожня, відкрита світиться, як активна вкладка */
.outline summary::before {
  content: ''; flex: none; width: 9px; height: 9px; margin-right: 12px; align-self: center; border-radius: 50%;
  border: 1.5px solid rgb(var(--glow-rgb) / 0.6); background: var(--bg); transition: background 0.25s, box-shadow 0.25s;
}
.outline[open] > summary::before { background: var(--glow); border-color: var(--glow); box-shadow: 0 0 10px var(--glow); }
.areas { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 8px; }
.areas li { display: flex; align-items: center; gap: 10px; }
.area-name { flex: 1; max-width: 360px; }
.link-label { flex: 1; min-width: 200px; max-width: 360px; }
.link-ends {
  max-width: 34ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 4px 12px; cursor: pointer;
  font-family: var(--serif); font-size: 1.05rem; color: var(--ink); background: rgb(var(--deep-rgb) / 0.5);
  border: 1px solid rgb(var(--glow-rgb) / 0.3); border-radius: 999px;
}
.link-ends:hover, .areas li.current .link-ends { border-color: var(--glow); box-shadow: 0 0 10px rgb(var(--glow-rgb) / 0.25); }
.tree { margin: 12px 0 0; padding: 0; }
.note { margin: 16px 0 0; font-size: 0.875rem; }
.editor { height: calc(100dvh - 56px); padding: 0; display: flex; flex-direction: column; isolation: isolate; }
.editor :deep(.tabs) { flex-wrap: nowrap; overflow-x: auto; margin: 0; padding: 5px 12px; background: var(--surface); }
.deck { flex-wrap: nowrap; flex: none; overflow-x: auto; white-space: nowrap; margin: 0; border-radius: 0; padding: 6px 12px; background: var(--surface); gap: 8px; }
.deck > * { flex-shrink: 0; }
.editor :deep(.canvas) { flex: 1; min-height: 0; border-radius: 0; border: 0; box-shadow: none; }
.inspector,.structure,.hint { position: absolute; z-index: 2; top: 60px; right: 12px; width: min(340px, 92vw); max-height: calc(100% - 175px); overflow: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 12px; box-shadow: 0 8px 32px #0002; }
.structure { left: 12px; right: auto; z-index: 3; }
.hint { z-index: 4; left: 50%; transform: translateX(-50%); margin: 0; color: var(--text); }
.inspector .pick,.structure .outline,.inspector .panels :deep(.card) { box-shadow: none; border: 0; border-radius: 0; background: none; margin: 0; padding: 10px 0; }
.inspector .panels { display: grid; grid-template-columns: minmax(0,1fr); margin: 0; }
.dismiss { display: block; margin-left: auto; }
.acts { margin: 0; }
@media(max-width:700px) {
 .inspector { inset: auto 0 0; width: 100%; max-height: 40%; border-radius: 16px 16px 0 0; padding: 10px 16px max(12px,env(safe-area-inset-bottom)); }
 .editor:has(.inspector:not([style*="display: none"])) :deep(.controls) { top: 8px; bottom: auto; }
 .deck .btn,.inspector .btn { min-height: 40px; }
}
.options { display: flex; align-items: center; gap: 10px; flex: 1; }
.options-trigger { display: none; }
@media(max-width:1180px) {
  .options-trigger { display: inline-flex; }
  .deck { gap: 4px; overflow: visible; position: relative; z-index: 5; }
  .deck .btn-small { padding-inline: 7px; }
  .options { display: none; }
  .options.expanded { position: absolute; z-index: 5; display: grid; justify-items: start; max-width: calc(100vw - 16px); max-height: 65dvh; overflow: auto; top: 56px; right: 8px; background: var(--surface); border: 1px solid var(--line); padding: 12px; border-radius: 8px; box-shadow: 0 6px 20px #0002; }
  .options .exports { margin: 0; }
  .options .seg { flex-wrap: wrap; max-width: 100%; }
}
@media(max-width:540px) {
  .deck { padding: 5px 4px; flex-wrap: wrap; }
  .deck .btn-small { font-size: 0.8rem; padding-inline: 5px; }
  .options.expanded { top: 100%; }
  .deck .history { margin-left: auto; }
  .deck .history button { min-width: 30px; }
  .deck [aria-label="Гарячі клавіші"] { min-width: 32px; }
  .deck .layouts { gap: 1px; }
  .deck .layouts .btn { font-size: clamp(.73rem, 3.6vw, .85rem); padding-inline: 2px; }
}
@media(max-width:820px) {
  .deck { flex-wrap: wrap; }
  .deck .history { margin-left: auto; }
  .layouts { order: 1; width: 100%; }
  .layouts .btn { flex: 1 0 auto; }
  .options.expanded { top: 100%; }
  .editor { --panel-top: 112px; }
  .inspector,.structure,.hint { top: var(--panel-top); max-height: calc(100% - var(--panel-top) - 64px); }
  .editor > :is(.notice,.error) { top: var(--panel-top); }
}
@media(max-width:700px) {
  .inspector { top: auto; max-height: 40%; }
}
@media(max-width:390px) {
  .deck:has(.properties) .btn-small { font-size: .74rem; padding-inline: 3px; }
}
@media(max-width:345px) {
  .editor:has(.properties) { --panel-top: 158px; }
}
</style>
