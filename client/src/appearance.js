import { ref, watchEffect } from 'vue';

export const light = ref(true);
try {
  light.value = localStorage.getItem('mycelia.appearance') !== 'dark';
} catch { /* Storage may be unavailable in a private session. */ }

watchEffect(() => {
  const mode = light.value ? 'light' : 'dark';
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
