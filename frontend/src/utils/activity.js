// Última vez que la persona tocó la página (mouse, teclado, pantalla). Las
// peticiones que salen cuando lleva más de un minuto sin tocar nada son
// revisiones automáticas (avisos, listas que se refrescan) y se mandan con
// X-Lab-Fondo: así no cuentan como uso para el cierre por inactividad.
let last = Date.now();
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];
if (typeof window !== 'undefined') {
  EVENTS.forEach((ev) => window.addEventListener(ev, () => { last = Date.now(); }, { passive: true, capture: true }));
}
export const idleMs = () => Date.now() - last;
export const isBackgroundNow = () => idleMs() > 60_000;
