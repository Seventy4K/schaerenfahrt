// Größe der Oberfläche passend zum Bildschirm. Maße in style.css sind px bei Faktor 1, der Build rechnet sie in rem um, hier wird die Grundschrift gesetzt.
// Unter den Bezugsmaßen in data/ui.json bleibt der Faktor 1. Gemessen an langer und kurzer Seite, damit Drehen die Größe nicht ändert.
import U from '../data/ui.json';
export const ui = { k: 1 }, view = { w: 0, h: 0 }; // view: Fläche des Spiels. Kleiner als das Fenster, solange das Dev-Panel daneben liegt
export function scaleFor(w, h, kind) { const r = U[kind], a = kind === 'maus' ? w : Math.max(w, h), b = kind === 'maus' ? h : Math.min(w, h); return Math.min(r.max, Math.max(1, Math.min(a / r.breit, b / r.hoch))); }
export function fitUi(touch) { // finger: Touch-Bedienung aktiv, tablet: Touch-Gerät mit Maus oder Tastatur
  const kind = touch ? 'finger' : matchMedia('(pointer:coarse)').matches ? 'tablet' : 'maus', W = innerWidth, H = innerHeight, root = document.documentElement.style, open = !document.getElementById('panel').hidden, under = open && H > W && W < 700; // schmal und hoch: Panel darunter statt daneben
  const e = touch ? 1.07 : scaleFor(W, H, kind), size = !open ? 0 : under ? Math.round(H * 0.31) : Math.round(Math.min(W * 0.45, (touch && Math.min(W, H) < 500 ? 226 : 280) * e)); view.w = under ? W : W - size; view.h = under ? H - size : H;
  document.body.classList.toggle('daneben', open); document.body.classList.toggle('darunter', under); for (const [k, v] of [['--e', e], ['--size', size], ['--gw', view.w], ['--gh', view.h], ['--vw', view.w / 100], ['--vh', view.h / 100], ['--vmin', Math.min(view.w, view.h) / 100]]) root.setProperty(k, v + 'px');
  ui.k = scaleFor(view.w, view.h, kind); document.documentElement.style.fontSize = `${16 * ui.k}px`;
}
