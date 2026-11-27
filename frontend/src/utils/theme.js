// Tema claro / oscuro. Por defecto sigue al sistema; si el usuario lo cambia,
// se recuerda en este navegador.
const KEY = 'lab.theme';
const media = () => window.matchMedia?.('(prefers-color-scheme: dark)');

export const getThemeChoice = () => {
  try { return localStorage.getItem(KEY) || 'system'; } catch { return 'system'; }
};

export const resolveTheme = (choice = getThemeChoice()) =>
  choice === 'system' ? (media()?.matches ? 'dark' : 'light') : choice;

export function applyTheme(choice = getThemeChoice()) {
  document.documentElement.dataset.theme = resolveTheme(choice);
}

export function setThemeChoice(choice) {
  try { localStorage.setItem(KEY, choice); } catch { /* sin almacenamiento */ }
  applyTheme(choice);
  window.dispatchEvent(new Event('lab:theme'));
}

/** Llamar una vez al arrancar: aplica el tema y sigue los cambios del sistema. */
export function initTheme() {
  applyTheme();
  media()?.addEventListener?.('change', () => { if (getThemeChoice() === 'system') applyTheme(); });
  window.addEventListener('storage', (e) => { if (e.key === KEY) applyTheme(); });
}
