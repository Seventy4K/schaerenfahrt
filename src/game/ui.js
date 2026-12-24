// Größe der Oberfläche passend zum Bildschirm. Maße in style.css sind px bei Faktor 1, der Build rechnet sie in rem um, hier wird die Grundschrift gesetzt.
// Unter den Bezugsmaßen in data/ui.json bleibt der Faktor 1. Gemessen an langer und kurzer Seite, damit Drehen die Größe nicht ändert.
import U from '../data/ui.json';
export const ui = { k: 1 };
export function scaleFor(w, h, kind) { const r = U[kind], a = kind === 'maus' ? w : Math.max(w, h), b = kind === 'maus' ? h : Math.min(w, h); return Math.min(r.max, Math.max(1, Math.min(a / r.breit, b / r.hoch))); }
export function fitUi(touch) { // finger: Touch-Bedienung aktiv, tablet: Touch-Gerät mit Maus oder Tastatur
  ui.k = scaleFor(innerWidth, innerHeight, touch ? 'finger' : matchMedia('(pointer:coarse)').matches ? 'tablet' : 'maus'); document.documentElement.style.fontSize = `${16 * ui.k}px`;
}
