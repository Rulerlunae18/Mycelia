<script setup>
import { computed, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from './stores/auth';
 
import { useMapEditorStore } from './stores/mapEditor';
import { light, mode, createAppearance } from './appearance';
const editor = useMapEditorStore();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
// Екрани входу й реєстрації без шапки: там головне фон і форма
const bare = computed(() => !!route.meta.bare);
// Під час завантаження іншої вкладки залишається остання активна палітра.
const applyAppearance = createAppearance(document.documentElement);
watchEffect(() => {
  const active = route.name === 'editor' && editor.map?.id === route.params.id;
  applyAppearance(active ? editor.theme : null, mode.value);
});
const wide = computed(() => !!route.meta.wide);
// перша літера пошти — для «вузла» поруч з email
const initial = computed(() => auth.user?.email?.[0]?.toUpperCase() ?? '');
 
async function logout() {
  await auth.logout();
  router.push({ name: 'login' });
}
</script>
 
<template>
  <Teleport to="body">
    <button class="appearance btn btn-small" :class="{ guest: bare }" :aria-label="light ? 'Темна тема' : 'Світла тема'" :title="light ? 'Темна тема' : 'Світла тема'" @click="light = !light">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <path v-if="light" d="M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11Z"/>
        <g v-else><circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></g>
      </svg>
    </button>
  </Teleport>
  <header v-if="!bare" class="topbar" :class="{ wide }">
    <div class="bar">
      <RouterLink to="/maps" class="brand">Mycelia</RouterLink>
      <div v-if="wide" id="editor-tabs" />
      <div v-if="auth.user" class="user">
        <span class="email">{{ auth.user.email }}</span>
        <span class="node" :title="auth.user.email" aria-hidden="true">{{ initial }}</span>
        <button class="logout" @click="logout">Вийти</button>
      </div>
    </div>
  </header>
  <main v-if="!bare" class="container page" :class="{ wide }">
    <RouterView />
  </main>
  <RouterView v-else />
</template>
 
<style scoped>
/* ── Шапка: скло, під яким просвічує мицелій, і нитка знизу ── */
.topbar {
  position: relative; z-index: 2; overflow: hidden;
  background: rgb(var(--deep-rgb) / 0.62); backdrop-filter: blur(10px);
}
/* нитка замість звичайної рамки: розчиняється до країв */
.topbar::before {
  content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 1px;
  background: linear-gradient(90deg, transparent, rgb(var(--glow-rgb) / 0.38) 18%, rgb(var(--glow-rgb) / 0.38) 82%, transparent);
}
/* по нитці зрідка пробігає вогник, як на списку карт */
.topbar::after {
  content: ''; position: absolute; left: -120px; bottom: 0; width: 120px; height: 1px; opacity: 0; pointer-events: none;
  background: linear-gradient(90deg, rgb(var(--spark-rgb) / 0), var(--spark));
  box-shadow: 0 0 8px var(--glow);
  animation: run 11s ease-in-out 3s infinite;
}
@keyframes run {
  0% { transform: translateX(0); opacity: 0; }
  6% { opacity: 1; }
  50%, 100% { transform: translateX(calc(100vw + 120px)); opacity: 0; }
}
 
/* контент шапки вирівняний по тій самій колонці, що й сторінка карт */
.bar {
  display: flex; align-items: center; justify-content: space-between;
  max-width: none; height: 62px; margin: 0 auto; padding: 0 max(16px, calc((100% - 820px) / 2));
}
 
/* ── Логотип: той самий Kaushan Script зі світінням, що на екрані входу ── */
.brand {
  font-family: 'Kaushan Script', cursive; font-size: 1.85rem; line-height: 1; padding: 4px 2px 8px;
  color: var(--spark); text-decoration: none; letter-spacing: 0;
  text-shadow: 0 0 4px rgb(var(--spark-rgb) / 0.35), 0 0 20px rgb(var(--glow-rgb) / 0.5);
  transition: text-shadow 0.3s, color 0.3s;
}
.brand:hover { color: var(--ink); text-decoration: none; text-shadow: 0 0 6px rgb(var(--spark-rgb) / 0.55), 0 0 28px rgb(var(--glow-rgb) / 0.8); }
.brand:focus-visible { outline: 2px solid var(--glow); outline-offset: 4px; border-radius: 6px; }
 
/* ── Користувач ── */
.user { display: flex; align-items: center; gap: 12px; }
.email { font-size: 0.92rem; color: var(--soft); }
/* «вузол» з літерою: як вузли на нитці у списку */
.node {
  display: grid; place-items: center; flex: none; width: 30px; height: 30px; box-sizing: border-box;
  font-family: Cormorant, Georgia, serif; font-weight: 700; font-size: 1.1rem; color: var(--spark);
  background: radial-gradient(circle at 50% 40%, rgb(var(--glow-rgb) / 0.22), rgb(var(--deep-rgb) / 0.7));
  border: 1px solid rgb(var(--glow-rgb) / 0.55); border-radius: 50%;
  box-shadow: 0 0 12px rgb(var(--glow-rgb) / 0.25);
}
 
/* кнопка виходу: тиха, а при наведенні червоніє, як кошик у списку */
.logout {
  padding: 7px 14px; font: inherit; font-size: 0.88rem; font-weight: 600; color: var(--soft);
  background: rgb(var(--glow-rgb) / 0.06); border: 1px solid rgb(var(--glow-rgb) / 0.22); border-radius: 9px; cursor: pointer;
  transition: color 0.2s, background 0.2s, border-color 0.2s;
}
.logout:hover { color: var(--danger); background: rgba(255, 110, 90, 0.1); border-color: rgba(255, 138, 120, 0.45); }
.logout:focus-visible { outline: 2px solid var(--glow); outline-offset: 2px; }
 
/* шапка вирівняна по тій самій колонці, що й сторінка */
.topbar.wide .bar { padding: 0 max(64px, calc((100% - 1208px) / 2)) 0 max(16px, calc((100% - 1208px) / 2)); }
.page.wide { max-width: 1240px; }

/* відступ сторінки лишаємо малим: свій відступ задає кожна сторінка */
.page { padding-top: 12px; padding-bottom: 48px; }
 
@media (max-width: 560px) {
  .bar { padding: 0 14px; height: 56px; }
  .brand { font-size: 1.6rem; }
  .email { display: none; }
}
 
@media (prefers-reduced-motion: reduce) {
  .topbar::after { display: none; animation: none; }
  .brand, .logout { transition: none; }
}
.appearance { position: fixed; z-index: 5; top: 8px; right: 12px; width: 40px; height: 40px; background: var(--surface); }
.topbar .bar { height: 56px; max-width: none; padding: 0 64px 0 20px; }
.page.wide { max-width: none; padding: 0; }
.page:not(.wide) { max-width: 1160px; }

#editor-tabs { flex: 1; min-width: 0; padding-inline: clamp(4px,2vw,28px); }
#editor-tabs :deep(.tabs) { flex-wrap: nowrap; overflow-x: auto; margin: 0; }
#editor-tabs :deep(.tab) { flex: 0 0 auto; max-width: min(240px,40vw); }
@media(max-width:700px) { .wide .email,.wide .node { display: none; } .wide .bar { padding-left: 6px; gap: 2px; } .wide .brand { font-size: 1.3rem; } .wide .logout { padding-inline: 6px; } }
</style>
 