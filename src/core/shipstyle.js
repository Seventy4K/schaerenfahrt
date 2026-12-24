// Aussehen der Schiffe als Zahlen: speicherbar, übertragbar, ohne Grafik.
import D from '../data/shipstyle.json';
export const LISTS = { muster: 'muster', tuchA: 'tuch', tuchB: 'tuch', zeichen: 'zeichen', farbe: 'tuch', holz: 'holz', zier: 'zier', bug: 'bug', heck: 'heck', goetze: 'goetze', laterne: 'laterne', planken: 'planken' }; // Reihenfolge = Übertragung, nur hinten anfügen
export const FIELDS = Object.keys(LISTS), PLANKS = D.planken.map(p => p[1]);
const max = f => f === 'planken' ? 2 ** D.planken.length - 1 : D[LISTS[f]].length - 1;
const ok = (f, v) => Number.isInteger(v) && v >= 0 && v <= max(f) ? v : D.normal[f];
// Unbekanntes oder Kaputtes fällt auf das normale Aussehen zurück
export const cleanStyle = o => Object.fromEntries(FIELDS.map(f => [f, ok(f, o?.[f])]));
export const packStyle = s => FIELDS.map(f => ok(f, s?.[f]));
export const unpackStyle = a => cleanStyle(Array.isArray(a) ? Object.fromEntries(FIELDS.map((f, i) => [f, a[i]])) : null);
export const styleKey = s => packStyle(s).join('.');
export const has = (s, plank) => !!(s.planken >> PLANKS.indexOf(plank) & 1);
export const pick = (s, f) => D[LISTS[f]][s[f]][1]; // Kennung oder Farbe
// Aussehen ab Werft, je Schiffstyp
export const stockStyle = id => cleanStyle({ ...D.normal, ...D.schiffe[id] });
// Zufall, bei dem Muster und Zeichen lesbar bleiben
const lum = h => { const n = parseInt(h.slice(1), 16); return (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11; };
export const light = h => lum(h) > 118;
export const contrast = (a, b) => Math.abs(lum(D.tuch[a][1]) - lum(D.tuch[b][1]));
export function randomStyle(rnd = Math.random) {
  const n = k => Math.floor(rnd() * k), s = cleanStyle(); for (const f of FIELDS) s[f] = n(max(f) + 1);
  for (let i = 0; i < 40 && contrast(s.tuchA, s.tuchB) < 45; i++) s.tuchB = n(D.tuch.length);
  for (let i = 0; i < 40 && Math.min(contrast(s.farbe, s.tuchA), D.muster[s.muster][1] === 'uni' ? 999 : contrast(s.farbe, s.tuchB)) < 38; i++) s.farbe = n(D.tuch.length);
  return s;
}
