import { ref, watchEffect } from 'vue';

export const light = ref(false);
try {
  light.value = localStorage.getItem('mycelia.appearance') === 'light';
} catch { /* Storage may be unavailable in a private session. */ }

watchEffect(() => {
  const mode = light.value ? 'light' : 'dark';
  document.documentElement.dataset.mode = mode;
  try { localStorage.setItem('mycelia.appearance', mode); } catch { /* Session-only preference. */ }
});

export function usesBog(id) {
  try { return localStorage.getItem('mycelia.bog.' + id) === '1'; } catch { return false; }
}
export function rememberBog(id, enabled) {
  try {
    if (enabled) localStorage.setItem('mycelia.bog.' + id, '1');
    else localStorage.removeItem('mycelia.bog.' + id);
  } catch { /* Keep editing available with restricted storage. */ }
}
