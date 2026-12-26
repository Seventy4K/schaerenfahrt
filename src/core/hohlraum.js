// Höhle als Raumfunktion: positiv = Luft, negativ = Fels. Daraus entstehen Netz, Licht und Lauf-/Fahrhöhen. Reine Logik ohne Grafik.
// Der Aufbau ist ein Generator: Er rechnet in kleinen Häppchen, damit er nebenbei laufen kann, während oben noch gespielt wird.
import { clamp, hashString, rng, smooth } from './noise.js'; import { ARTEN, coastAt, coasts, island, path, plan, rocks, rocksAt } from './gestalt.js';

// Zwei Räume in einem Koordinatensystem: ZONE.schacht (klein, 160 m hoch) und ZONE.kaverne (Halle, die nach hinten offen in die Kulisse übergeht).
// Der gebogene Kanal liegt in beiden, dadurch sieht man nie das Ende des einen, bevor der andere da ist.
export const SHAFT = { x: 72, z: 170, r: 27, foot: 5.4, top: 300, fall: [62, 189], sky: [66, 322, 180], gate: [44, 149] };
// Seitenkavernen oben im Schacht: Höhe des Bodens, Winkel um die Achse, Radius der Öffnung, Schwung des Wassers beim Austritt. Nur Kulisse, der große Fall bleibt frei
export const SIDES = [[36, 3.28, 5.8, 1.6], [58, 1.20, 6.2, 2.4], [84, 3.62, 7.6, 2.0], [112, 4.45, 7.0, 2.6], [138, 1.32, 7.4, 2.6], [170, 3.20, 8.4, 2.0], [204, 4.75, 8.0, 2.4]].map(([y, a, r, v]) => ({ y, r, v, dx: Math.cos(a), dz: Math.sin(a) }));
const wall = y => SHAFT.r + SHAFT.foot * (1 - smooth(25, 120, y)) - 3 * y / SHAFT.top + 3 * Math.sin(y / 23 + 1);
// Kante: hier bricht unsere Höhle ab, dahinter liegt der Abgrund mit der Riesenkaverne (Rundbild, src/game/kulisse.js). In der Mitte läuft der See über eine flache Schwelle, daneben kann man auf Felsen bis an den Rand gehen
export const RIM = { z: -248, x: 4, w: 32, drop: 50 }; // drop = so tief liegt der See der Riesenkaverne unter unserem
export const rimAt = x => RIM.z - 13 * Math.exp(-(((Math.abs(x - RIM.x) - 58) / 9) ** 4)); // neben dem Überlauf ragt auf jeder Seite eine Felsnase hinaus, von dort sieht man den Fall von der Seite
export const HALL = { z: 62, w: 158, h: 186, end: -290, light: [34, -196], sky: [34, 300, -196], left: { x: -122, z: -72, top: 76 }, right: { x: 120, z: -40, top: 118 } };
export const CANAL = [[54, 156], [34, 141], [10, 132], [-1, 112], [7, 90], [2, 58]];
export const ZONE = { schacht: { x: [-16, 120], y: [-17, 332], z: [100, 220], sky: SHAFT.sky }, kaverne: { x: [-200, 200], y: [-RIM.drop - 12, 262], z: [HALL.end, 110], sky: HALL.sky } };
// Säulen der Halle [x, z, Radius]: vorn wenige am Rand, hinten eine Reihe, durch deren Lücken man in die nächsten Hallen schaut. Fest gesetzt, die Blickachse x = -16 bis 24 bleibt frei
const PILLARS = [[-72, -8, 10], [78, -78, 13], [118, -176, 15], [-128, -176, 16]];
// Land der Halle: Plätze sind fest, Umriss, Größe und Hügel kommen aus dem Seed. id: Ziel mit altem Feuer
export const LANDS = [{ id: 'west', x: -92, z: -84, r: 47, h: 3.2 }, { id: 'ost', x: 86, z: -128, r: 44, h: 3.0 }, { id: 'insel', x: -34, z: -206, r: 29, h: 2.6 }, { x: 44, z: 2, r: 15, h: 1.6, maybe: 0.8 }, { x: -40, z: 18, r: 13, h: 1.5, maybe: 0.75 }, { x: 74, z: -222, r: 20, h: 2, maybe: 0.7 }, { x: 34, z: -84, r: 9, h: 1.1, maybe: 0.5 }];
// Seed einer Höhle. i = Nummer der Krakenstelle. home = Stelle mit der Höhle aus älteren Spielständen: Sie behält den Seed der Welt und das feste LANDS, damit alte Häuser an ihrem Platz bleiben. -1 = keine
// form 2 = Halle ganz aus dem Seed (gestalt.js), 1 = frühe Fassung mit fester Halle: bleibt für Höhlen, in denen schon etwas gebaut wurde
export const FORM = 3; // neueste Form, für jede Höhle ohne Haus
export const caveSeed = (seed, i, home, form = FORM) => i == null || i === home ? seed : `${seed}\n${i}${form > 1 ? '\n' + form : ''}`;
// Raumplan einer Höhle: Mitte des Fahrwassers lane(z), Lichtstrahl light, Himmel sky. Ab Form 2 aus dem Seed
const FEST = { form: 1, lane: () => 4, bow: [0, 0], fly: 1, dip: [0, 1, 0], x0: 0, K: 1, rim: RIM.z, rimAt, run: [-112, 84, 248], canal: null, enter: (x, z) => z < 66, get light() { return HALL.light; }, get sky() { return HALL.sky; } };
export const stage = seed => { if (!seed.split('\n')[2]) return FEST; const P = plan(seed.split('|')[0]); P.rimAt ||= rimAt; return P; };
// Land aus Regeln: Jede Welt und jede Krakenstelle würfelt Anzahl, Lage, Größe, Streckung und Höhe neu. Fest sind nur die Regeln, damit immer alles erreichbar bleibt:
// drei Hauptländer (links, rechts, frei) für Feuer, Tiere und Haus; zwischen zwei Ländern passt ein Boot durch; Fahrwasser um x = 4 und Lichtstrahl bleiben offen; vor der Kante ist Schluss.
const RULE = { x: 112, z: [-214, -28], skerry: [-226, 22], lane: 15, light: 15, gap: 13, small: 9, south: -230 };
const reach = (l, dx, dz) => { const d = Math.hypot(dx, dz) || 1, c = Math.cos(l.rot), s = Math.sin(l.rot), u = (dx * c + dz * s) / d, w = (dz * c - dx * s) / d; return 1.06 * l.r * Math.hypot(u, w * l.thin); }; // Ausdehnung des Landes in diese Richtung
export function shape(seed, tight = 0) { // tight: 0 bis 1, macht in engen Hallen alles kleiner, bis es passt
  const r = rng(hashString(seed + '|form')), out = [], R = RULE, span = (a, b) => a + (b - a) * r(), P = stage(seed), old = P.form < 2, K = P.K, dr = P.rim - RIM.z, big = (a, b) => K > 1 ? b : a, Z1 = old ? R.z : [R.z[0] + dr, Math.min(R.z[1], P.top - 60)], Z2 = old ? R.skerry : [R.skerry[0] + dr, Math.min(R.skerry[1], P.top - 34)], [lx, lz] = P.light;
  const off = l => { if (old) return Math.abs(l.x - 4) - reach(l, 1, 0); let d = 1e9; for (let k = -1; k <= 1; k += 0.5) { const z = l.z + k * reach(l, 0, 1); d = Math.min(d, Math.abs(l.x - P.lane(z)) - reach(l, 1, 0) * Math.sqrt(1 - 0.75 * k * k)); } for (let k = 0; k <= 4; k++) { const x = P.entry[0] + (P.spur[0] - P.entry[0]) * k / 4, z = P.entry[1] + (P.spur[1] - P.entry[1]) * k / 4; d = Math.min(d, Math.hypot(x - l.x, z - l.z) - reach(l, x - l.x, z - l.z)); } return d; }, at = (s, a, b, Z) => { if (old) { const x = s * span(a, b); return { x, z: span(...Z) }; } const z = span(...Z); return { x: P.lane(z) + s * span(a, Math.max(a + 14, P.W(z) * 0.84)), z }; };
  const open = l => { if (old) return true; const n = reach(l, 0, 1) * 0.6, m = Math.min(l.r * 0.3, 12); return P.shore(l.x, l.z) > m + 4 && P.shore(l.x, l.z - n) > 0 && P.shore(l.x, l.z + n) > 0; }; // die Mitte des Landes liegt frei, sein Rand darf unter der Wand verschwinden
  const free = (l, gap) => off(l) > R.lane && open(l) && l.z - reach(l, 0, 1) > R.south + dr && Math.hypot(l.x - lx, l.z - lz) - reach(l, l.x - lx, l.z - lz) > R.light && out.every(o => { const dx = o.x - l.x, dz = o.z - l.z; return Math.hypot(dx, dz) - reach(l, dx, dz) - reach(o, dx, dz) > gap; });
  const put = (make, gap) => { for (let t = 0; t < 240; t++) { const l = make(1 - 0.45 * t / 240); if (free(l, gap)) return out.push(l); } return 0; };
  const sizes = old ? [[46, 72], [32, 52], [30, 38]] : [[52, 86], [40, 64], [32, 50]].map(q => q.map(v => v * (1 - 0.35 * tight) * big(1, 1.15))), bag = [], art = big => { if (!bag.length) bag.push(...ARTEN, 'kuppe'); let t, i = 0; do t = bag[r() * bag.length | 0]; while (big < 34 && /atoll|sichel|zwilling|archipel/.test(t) && i++ < 9); bag.splice(bag.indexOf(t), 1); return { kind: t, a: r() * 6.283, bow: span(-0.7, 0.7), arms: 3 + r() * 3.4 | 0 }; }, // jede Bauart höchstens einmal, bis alle dran waren
    least = old ? 29 : 29 - 5 * tight, order = [0, 1, 2], k = r() * 6 | 0; if (k & 1) order.reverse(); if (k > 3) order.push(order.shift()); // welches der drei das große ist
  const giant = r() < 0.7, side = r() < 0.5 ? -1 : 1, ids = ['west', 'ost', 'insel'], main = ids.map((id, i) => ({ id, s: i === 0 ? -1 : i === 1 ? 1 : side, size: giant ? sizes[order[i]] : [30, 44] })).sort((a, b) => b.size[1] - a.size[1]); // das größte zuerst, solange Platz ist
  for (const m of main) { const long = r() < 0.45, made = put(k => { const rad = Math.max(least, span(...m.size) * k); return { id: m.id, ...at(m.s, 46, R.x, Z1), r: rad, h: span(2.5, 3.5), rot: r() * 3.14, thin: long ? span(0.42, 0.6) : span(0.7, 1), hill: span(1.5, 6.5) }; }, R.gap); if (!made) return null; if (!old) { const l = out[out.length - 1]; Object.assign(l, art(l.r)); if (l.kind !== 'kuppe') l.thin = Math.max(l.thin, 0.72); } }
  if (K > 1) for (let i = span(8, 15) | 0; i > 0; i--) put(k => { const rad = span(20, 62) * k; return { ...at(r() < 0.5 ? -1 : 1, 30, R.x, Z1), r: rad, h: span(1.6, 3.4), rot: r() * 3.14, thin: span(0.72, 1), hill: span(0.5, 7), ...art(rad) }; }, span(5, 15)); // große Halle: dazwischen viele weitere Inseln in allen Bauarten
  const n = (r() < 0.35 ? span(6, 11) : span(old ? 1 : 3, 6)) * big(1, 2.6); for (let i = 1; i < n; i++) put(k => { const rad = span(9, 21) * k; return { ...(old ? { x: span(-R.x, R.x), z: span(...R.skerry) } : at(r() < 0.5 ? -1 : 1, 24, R.x, Z2)), r: rad, h: 0.9 + rad * 0.06, rot: r() * 3.14, thin: span(0.6, 1), hill: 0, ...(!old && rad > 14 && art(rad)) }; }, R.small); // Schären, mal wenige, mal ein ganzes Feld
  return out.sort((a, b) => (ids.indexOf(a.id) + 9) % 9 - (ids.indexOf(b.id) + 9) % 9).map((l, i) => ({ ...l, i, on: true, off: r() * 50 }));
}
export function lands(seed) { if (seed.includes('\n')) for (let t = 0; t < 90; t++) { const L = shape(`${seed}|${t}`, Math.max(0, t - 12) / 77); if (L) return L; } const r = rng(hashString(seed + '|land')); return LANDS.map((l, i) => { const v = [r(), r(), r(), r(), r(), r()], big = l.r > 25; return { ...l, i, on: !l.maybe || v[0] < l.maybe, x: l.x + (v[1] - 0.5) * 12, z: l.z + (v[2] - 0.5) * 14, r: l.r * (0.88 + 0.24 * v[3]), rot: v[4] * 3.14, thin: 0.72 + 0.28 * v[5], hill: big ? 2.5 + 5 * v[0] : 0, off: v[2] * 50 }; }).filter(l => l.on); }
// Säulen und Felsbögen aus Regeln: mal wenige Riesen, mal eine schlanke Reihe am Ufer, mal verstreut, dazu bis zu zwei Bögen quer über den See. Mitte (Blick und Flugbahnen), Lichtstrahl, Einfahrt und Kante bleiben frei,
// und nichts steht auf Land, damit Häuser und Feuer ihren Platz behalten. Die ursprüngliche Höhle behält PILLARS. -> { pillars: [[x, z, Radius]], arches: [{ z, a: [links, rechts], b: Höhe, r }] }
const NONE = [];
export function columns(seed, L = lands(seed)) {
  if (!seed.includes('\n')) return { pillars: PILLARS, arches: NONE }; const r = rng(hashString(seed + '|saeulen')), pillars = [], arches = [], span = (a, b) => a + (b - a) * r();
  const free = (x, z, rad) => Math.abs(x - 4) - rad * 1.35 > 46 && Math.abs(x) + rad < 150 && z < -14 && z > -205 && Math.hypot(x - HALL.light[0], z - HALL.light[1]) > 40 + rad && L.every(l => { const dx = x - l.x, dz = z - l.z; return Math.hypot(dx, dz) - reach(l, dx, dz) > rad * 1.35 + 5; }) && pillars.every(([u, v, q]) => Math.hypot(u - x, v - z) > (q + rad) * 1.4 + 12);
  const n = r() < 0.35 ? 0 : r() < 0.65 ? 1 : 2; for (let t = 0; t < 400 && arches.length < n; t++) { const q = { z: span(-160, -48), a: [span(60, 126), span(60, 126)], b: span(94, 126), r: span(6, 10) }; if (arches.every(o => Math.abs(o.z - q.z) > 50) && [-1, 1].every((s, i) => free(4 + s * q.a[i], q.z, q.r))) arches.push(q); } // zuerst die Bögen, beide Füße brauchen Platz
  const feet = arches.flatMap(o => [[4 - o.a[0], o.z, o.r], [4 + o.a[1], o.z, o.r]]), kind = r(), put = (x, z, rad) => free(x, z, rad) && feet.every(([u, v, q]) => Math.hypot(u - x, v - z) > (q + rad) * 1.4 + 12) && pillars.push([x, z, rad]);
  if (kind < 0.33) for (let t = 0; t < 160 && pillars.length < 3; t++) put(span(-140, 140), span(-200, -20), span(15, 21) - t * 0.04); // Riesen
  else if (kind < 0.66) { const s = r() < 0.5 ? -1 : 1, x0 = span(62, 78), gap = span(26, 36); for (const q of [s, -s]) for (let z = -26; z > -200; z -= gap) for (let k = 0; k < 10; k++) if (put(4 + q * (x0 + k * 5), z + span(-4, 4), span(6, 9))) break; } // schlanke Reihen
  else { const n = span(4, 8); for (let t = 0; t < 200 && pillars.length < n; t++) put(span(-140, 140), span(-200, -20), span(7, 15)); }
  return { pillars, arches };
}
// Rückwand rund um die Einfahrt, fest gesetzt, damit keine Stelle der anderen gleicht: Nischen [x, y, Halbbreite, Halbhöhe, Tiefe], Vorsprünge [x, Halbmesser, Höhe], Sinterorgeln [x, Halbmesser, Höhe]
export const NICHES = [[-47, 40, 18, 13, 20], [57, 66, 13, 18, 18], [18, 96, 22, 10, 17], [-84, 88, 12, 10, 15], [92, 26, 13, 10, 17], [-17, 68, 7, 10, 12]];
const NOSES = [[-72, 9, 135], [34, 7, 72], [74, 11, 150], [-27, 6, 50], [108, 13, 105]], ORGANS = [[-49, 10, 30], [20, 9, 84], [90, 8, 18]];
const vault = (y, z) => { const t = clamp((HALL.z - z) / 105, 0, 1), k = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)); return [1 + k * HALL.w, 1 + k * HALL.h]; };
export const backZ = (x, y) => { let z = HALL.z; for (; z > -40; z -= 0.5) { const [W, T] = vault(y, z); if (Math.abs(x / W) ** 2.5 + (y / T) ** 2.4 < 1) break; } return z; }; // Tiefe der Rückwand an dieser Stelle
const BED = -13;

export function noise3(seed) {
  const r = rng(seed), p = new Uint8Array(512), v = new Float32Array(256); for (let i = 0; i < 256; i++) { p[i] = i; v[i] = r() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; } for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const f = t => t * t * (3 - 2 * t);
  return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = f(x - X), w = f(y - Y), q = f(z - Z), a = X & 255, b = Y & 255, c = Z & 255, h = (i, j, k) => v[p[p[p[(a + i) & 255] + ((b + j) & 255)] + ((c + k) & 255)]], m = (s, t, k) => s + (t - s) * k;
    return m(m(m(h(0, 0, 0), h(1, 0, 0), u), m(h(0, 1, 0), h(1, 1, 0), u), w), m(m(h(0, 0, 1), h(1, 0, 1), u), m(h(0, 1, 1), h(1, 1, 1), u), w), q); };
}
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; }, smin = (a, b, k) => -smax(-a, -b, k);

export function cavity(seed) {
  const n = noise3(hashString(seed + '|hoehle')), L = lands(seed), P = stage(seed), neu = P.form > 1, { pillars, arches } = neu ? { pillars: NONE, arches: NONE } : columns(seed, L), R = neu ? rocks(seed, P, L, reach) : NONE, dip = P.dip, q2 = [0, 0], C = neu && coasts(seed, P, L);
  // Boden: Kiesufer im Schacht, flach begehbar, dann steil ins Becken. In der Kaverne kleine Inseln
  const solidFloor = (x, z) => { let h = BED; if (z > 128 && x > 58) { const d = x - 79 + 2.5 * n(z / 11, 1.5, 7.7); h = Math.max(h, d > 0 ? Math.min(d * 0.2, 2.6) : d * 0.42); }
    if (z < 48) for (const l of L) { const dx = x - l.x, dz = z - l.z; if (Math.abs(dx) > l.r * 1.7 || Math.abs(dz) > l.r * 1.7) continue; const c = Math.cos(l.rot), s = Math.sin(l.rot), u = dx * c + dz * s, v = (dz * c - dx * s) / l.thin, d = Math.hypot(u, v) + l.r * (0.30 * n(x / (l.r * 0.55) + l.off, 4, z / (l.r * 0.55)) + 0.12 * n(x / 9, l.off, z / 9)), e = l.r - d; // e = Meter vom Ufer
      let y = l.kind ? island(l, x, z, u, v, d - Math.hypot(u, v), n) : e > 0 ? l.h * smooth(0, l.h * 5.5, e) + l.hill * smooth(0.42, 0.78, e / l.r + 0.22 * n(x / 19, l.off + 3, z / 19)) + 0.5 * n(x / 12, 7, z / 12) * smooth(0, 6, e) : e * 0.45; h = Math.max(h, y); }
    if (neu && z < 30) h = Math.max(h, coastAt(C, P, x, z, n)); if (z < 48) h = Math.min(h, BED + (h - BED) * smooth(14, 26, neu ? P.way(x, z) : Math.abs(x - 4)));
    if (z < P.rim + (P.K > 1 ? 62 : 26)) { const e = z - P.rimAt(x) + 3 - 1.5 * n(x / 13, 5, 2), side = smooth(RIM.w, RIM.w + 13, Math.abs(x - RIM.x)), top = -1.0 + side * (3.0 + (z < P.rim + 4 ? 0.4 : 1.6) * n(x / 17, 8, z / 17) + 1.1 * Math.abs(n(x / 5, 3, z / 5)) - (P.rimAt(x) < P.rim - 4 ? 0.4 : 1.4) * smooth(7, 1, e)); h = Math.max(h, BED + (top - BED) * smooth(6 + 15 * side, 3 + 6 * side, e), BED + 8.5 * smooth(22, 15, e)); /* breiter Sockel unter Wasser, damit die Wand darunter überall dick ist */ } return h; }; // Fahrwasser in der Mitte bleibt frei
  const back = neu ? P.backZ : backZ, niches = (P.niches || NICHES).map(q => [...q, back(q[0], q[1])]), noses = (P.noses || NOSES).map(q => [...q, back(q[0], 12)]), organs = (P.organs || ORGANS).map(q => [...q, back(q[0], q[2] * 0.6)]);
  const field = (x, y, z) => {
    if (y < -18 && z > P.rim + (P.K > 1 ? 56 : 16)) return -6; if (P.K > 1 && y > 16 && z < P.entry[1] - 40 && z > P.rim + 90 && Math.hypot(x - P.light[0], z - P.light[1]) > 48 && P.hull(x, y, z) < -52) return -30; /* tief im Fels gibt es nichts zu rechnen */ let a = -40, core = 1e9;
    if (z > 96) { const q = clamp(y / SHAFT.top, 0, 1), r = SHAFT.r + SHAFT.foot * (1 - smooth(25, 120, y)) - 3 * q + 3 * Math.sin(y / 23 + 1) /* unten weiter, damit der Schacht sich öffnet statt ein Rohr zu sein */, d = Math.hypot((x - SHAFT.x) * (1 + 0.1 * q), z - SHAFT.z - 4 * Math.sin(y / 37)); a = Math.min(r - d, SHAFT.top - y); a += smooth(16, 60, y) * (2.6 * Math.sin(Math.atan2(z - SHAFT.z, x - SHAFT.x) * 5 + y / 34) + 1.8 * Math.sin(Math.atan2(z - SHAFT.z, x - SHAFT.x) * 9 - y / 21)); /* Pfeiler und Nischen */ a = smax(a, Math.min(10 - Math.hypot(x - SHAFT.sky[0], z - SHAFT.sky[2]), y - 200), 8); // Röhre und Loch zum Himmel
      a = smin(a, -Math.min(64 - y, 8 - Math.hypot(x - 97, z - 203)), 5); for (const [Y, X, Z, q] of [[104, 50, 160, 9], [158, 92, 150, 10], [216, 48, 182, 10], [262, 96, 178, 9]]) a = smin(a, -Math.min(Y - y, y - Y + 24, q - Math.hypot(x - X, z - Z)), 5);
      for (const s of SIDES) if (Math.abs(y - s.y) < 34) { const u = (x - SHAFT.x) * s.dx + (z - SHAFT.z) * s.dz, w = (z - SHAFT.z) * s.dx - (x - SHAFT.x) * s.dz, R = wall(s.y); if (u < 4) continue; const d = u - R, up = y - s.y; // Lippe aus Fels darunter, dann der Gang, der nach hinten leicht ansteigt und enger wird
        a = smin(a, -Math.min(-up, up + 13, 6 - Math.hypot(d - 1, w * 0.6) + up * 0.3), 3); const h = up - Math.max(0, d) * 0.10, r = s.r * 1.15 * (1 - 0.016 * Math.max(0, d)); a = smax(a, Math.min(r - Math.hypot(w, h > r * 0.45 ? (h - r * 0.45) * 0.42 : 0), h + 0.2, d + 9, 19 - d), 2.5); } } // Absätze, damit der Blick Stufen findet
    if (z < 86) { const t = clamp((HALL.z - z) / 105, 0, 1), k = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)), rib = Math.exp(-(((z + 112) / 12) ** 2)), W = Math.max(1, 1 + k * HALL.w - 26 * rib + 9 * n(z / 55, 2, 2)), T = Math.max(1, 1 + k * HALL.h - 24 * rib + 10 * n(3, z / 60, x / 60));
      let b = neu ? P.hull(x, y, z) : (1 - (Math.abs(x / W) ** 2.5 + (Math.max(y, 0) / T) ** 2.4) ** (1 / 2.4)) * Math.min(W, T); if (z > HALL.z) b = Math.min(b, HALL.z - z);
      if (z > -40) { const m = smooth(-40, 0, z), hi = smooth(2, 16, y); b -= m * hi * 8 * smooth(-3, 3, x * 0.9 + (y - 60) * 0.5 - 10); // Verwerfung: rechts oben steht die Wand schräg versetzt vor
        for (const [X, r, top, Z] of noses) { const d = Math.hypot(x - X - 5 * Math.sin(y / 31 + X), z - Z - 3 - y * 0.10); if (d < r * 3) b = smin(b, Math.max(d - r * (1.25 - 0.6 * y / top + 0.22 * Math.sin(y / 11 + X)), y - top), 9); }
        for (const [X, Y, rx, ry, dp, Z] of niches) { const u = (x - X) / rx, v = (y - Y) / ry, w = (z - Z) / dp; if (Math.abs(u) > 2 || Math.abs(v) > 2.2) continue; b = smin(b, (Math.hypot(u / 1.25, (y - Y + ry + 2) / 3.4, (z - Z - 2) / 11) - 1) * 3.4, 4); /* Sims */ b = smax(b, Math.min((1 - Math.hypot(u, v < 0 ? v * 0.8 : v, w)) * Math.min(rx, ry), y - Y + ry * 0.92), 4); }
        for (const [X, r, top, Z] of organs) { const d = Math.hypot(x - X, (z - Z - 2) * 0.9); if (d < r * 2.4 && y < top + 8) b = smin(b, Math.max(d - r * (1.15 - 0.55 * y / top) - 1.6 * Math.abs(Math.sin(y / 4.6 + 0.8 * Math.sin(x / 3))) - 0.7 * Math.sin(Math.atan2(z - Z, x - X) * 9), y - top), 3); } }
      b = smax(b, Math.min(20 - Math.hypot(x - P.light[0], z - P.light[1]), y - (P.roof ?? 110)), 24);
      if (neu) { for (const l of P.ledges) if (Math.abs(z - l.z) < l.half + 9) b = smin(b, -Math.min(l.top - y - 0.04 * dip[0] * x, l.s * (x - P.lane(z)) - l.e + 6 * n(y / 14, z / 9, 3), l.half - Math.abs(z - l.z)), 7); if (z < 0) { rocksAt(R, x, y, z, q2); if (q2[0] < 1e8) b = smin(b, q2[0], 9); core = q2[1]; } } else { const L = Math.min(HALL.left.top - y, HALL.left.x - x + 6 * n(y / 14, z / 9, 3), 42 - Math.abs(z - HALL.left.z)), R = Math.min(HALL.right.top - y, x - HALL.right.x + 6 * n(y / 14, z / 9, 6), 32 - Math.abs(z - HALL.right.z)); b = smin(b, -L, 7); b = smin(b, -R, 7); }
      for (const o of arches) { const dz = z - o.z - 7 * Math.sin(x / 41 + o.b); if (Math.abs(dz) > o.r + 26) continue; const w = o.a[x < 4 ? 0 : 1], q = Math.hypot((x - 4) / w, Math.max(y, 0) / o.b), foot = 1 + 0.5 * smooth(50, 0, y); const d = Math.hypot((q - 1) * Math.min(w, o.b), dz); b = smin(b, d - o.r * foot, 10); core = Math.min(core, d - o.r * 0.5); }
      if (arches !== NONE) for (const [px, pz, r] of pillars) core = Math.min(core, Math.hypot(x - px - 4 * Math.sin(y / 47 + px), z - pz) - r * 0.5); // fester Kern: sonst frisst das Rauschen schlanke Säulen durch und Brocken schweben
      for (const [px, pz, r] of pillars) b = smin(b, Math.hypot(x - px - 4 * Math.sin(y / 47 + px), z - pz) - r * (0.72 + 0.10 * Math.sin(y / 19 + pz) + 0.55 * ((y - 74) / 84) ** 2 * (y > 74 ? 1 : 1.25)), 12); b = smax(b, (P.face ? P.face(x, y, n) : P.rim + 1) - z + 8 * n(x / 26, y / 26, 3) + 5 * n(x / 9, y / 12, 6), 5); a = Math.max(a, b); }
    const near = Math.abs(a), big = z < 72; if (near < 26) { const w = 1 - smooth(15, 26, near), low = (big ? 1 : 0.55) * (0.35 + 0.65 * smooth(1, 14, y)); // Felsformen in drei Größen, dazu Schichtung und senkrechte Klüfte
      a += w * low * (9 * n(x / 44, y / 38, z / 44) + 4.2 * n(x / 17 + 9, y / 15, z / 17) + 1.7 * n(x / 7, y / 7 + 5, z / 7) + 1.5 * Math.sin((neu ? x * dip[0] + y * dip[1] + z * dip[2] : y) / 3.1 + 2.5 * n(x / 30, y / 30, z / 30)) - 3.4 * smooth(0.55, 0.95, 1 - Math.abs(n(x / 15, y / 90, z / 15)) * 2)); }
    if (core < 24) a = smin(a, core, 4);
    if (neu && z < P.tube && y < 74) { const dx = Math.abs(x - P.lane(z)), w = 40 * P.fly + 14, k = smooth(P.tube, P.tube - 26, z); a = smax(a, (1 - Math.cbrt((dx / w) ** 3 + (Math.abs(y - 42) / 27) ** 3)) * 24 * k - 9 * (1 - k), 5); }
    if (neu && z < P.top - 4 && y < 16) a = smax(a, Math.min(14 - P.way(x, z), y + 9, 15 - y), 4); // Flugraum der Tiere und Fahrwasser sind immer offen, egal was die Regeln daneben setzen
    if (neu && z > P.rim + 8 && z < 60) a = smin(a, P.half - 11 - Math.abs(x), 12); // die Halle bleibt immer im Netz
    if (neu ? z < 172 && z > P.entry[1] - 30 && (x < 64 || z < 108) : z < 172 && z > 40 && x < 64) { const w1 = 1.2 * n(x / 6, y / 6, z / 6), c = path(P.canal || CANAL, x, z), m = Math.max(neu ? smooth(28, 5, Math.hypot(x - P.entry[0], z - P.entry[1])) : smooth(84, 60, z), smooth(24, 8, Math.hypot(x - SHAFT.gate[0], z - SHAFT.gate[1]))); a = smax(a, 6.6 + 2.5 * m + w1 * (1 - 0.6 * m) - Math.hypot(c, Math.max(0, y) * (0.95 - 0.57 * m)), 3); } // Kanal, vorn und hinten als hohes Tor
    let f = smin(a, y - solidFloor(x, z) - 0.35 * n(x / 6, 3, z / 6), 1.2); if (z < P.rim + (P.K > 1 ? 56 : 16) && y < 8) { // Absturz: dieselbe Wand geht ohne Naht 50 m hinunter, unter dem Überlauf etwas zurückgesetzt
      const mid = smooth(RIM.w + 14, RIM.w, Math.abs(x - RIM.x)), q = smooth(-1.5, -11, y), out = P.rimAt(x) - 3 + 1.5 * n(x / 13, 5, 2) - z + q * (2.4 * mid + (1 - 0.6 * mid) * (3.6 * n(x / 12, y / 15, z / 12) + 1.3 * Math.sin(y / 3.4 + 2.5 * n(x / 30, y / 30, 1)) + 5 * n(x / 34, y / 60, 9)) - 6 * (1 - mid) * smooth(-14, -RIM.drop, y)); f = smax(f, Math.min(out, 6 - y), 1.4); }
    if (P.ramp && z < P.rim + 40 && y < 2) f = smin(f, P.ramp(x, y, z) + 1.6 * n(x / 7, y / 6, z / 7) + 2.4 * n(x / 19, y / 14, z / 19), 4);
    return f;
  };
  return { field, solidFloor, plan: P, rocks: R, lands: L, coast: C };
}

// Netz per Surface Nets auf einem Gitter der Weite s. Liefert Felder für die Grafik und einen kleinen Weltersatz für Figur, Boot und Wasser.
export const HEIGHTS = seed => { const N = seed && stage(seed).K > 1 ? 481 : 221; return heightWorld(new Float32Array(N * N).fill(40), N, 3, (N - 1) * 1.5); };
export function* buildCavity(seed, s, zone, heights) {
  const { field, plan: P, rocks: R } = cavity(seed), B = { ...ZONE[zone], ...(zone === 'kaverne' && P.K > 1 && { x: [-P.half, P.half], z: [P.rim - 150, 110] }) }, snap = a => Math.floor(a / s) * s; for (const k of ['x', 'y', 'z']) B[k] = [snap(B[k][0]), B[k][1]]; // gemeinsames Raster, damit die Räume im Kanal nahtlos sind
  const nx = Math.ceil((B.x[1] - B.x[0]) / s) + 1, ny = Math.ceil((B.y[1] - B.y[0]) / s) + 1, nz = Math.ceil((B.z[1] - B.z[0]) / s) + 1, G = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { const y = B.y[0] + j * s, z = B.z[0] + k * s; for (let i = 0; i < nx; i++) G[id(i, j, k)] = field(B.x[0] + i * s, y, z); if (j % 6 === 5) yield 0.55 * k / nz; }
  const sample = (x, y, z) => { const u = clamp((x - B.x[0]) / s, 0, nx - 1.001), v = clamp((y - B.y[0]) / s, 0, ny - 1.001), w = clamp((z - B.z[0]) / s, 0, nz - 1.001), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, o = id(i, j, k), X = 1, Y = nx, Z = nx * ny;
    return ((G[o] * (1 - a) + G[o + X] * a) * (1 - b) + (G[o + Y] * (1 - a) + G[o + X + Y] * a) * b) * (1 - c) + ((G[o + Z] * (1 - a) + G[o + X + Z] * a) * (1 - b) + (G[o + Y + Z] * (1 - a) + G[o + X + Y + Z] * a) * b) * c; };
  const cell = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  const off = a => id(a & 1, a >> 1 & 1, a >> 2 & 1), O = [...Array(8)].map((_, a) => off(a));
  for (let k = 0; k < nz - 1; k++) { for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = id(i, j, k); let m = 0; for (let a = 0; a < 8; a++) if (G[o + O[a]] > 0) m |= 1 << a; if (!m || m === 255) continue; let x = 0, y = 0, z = 0, c = 0;
    for (const [a, b] of E) { if ((m >> a & 1) === (m >> b & 1)) continue; const p = G[o + O[a]], q = G[o + O[b]], t = p / (p - q); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2 & 1) + ((b >> 2 & 1) - (a >> 2 & 1)) * t; c++; }
    cell[o] = pos.length / 3; pos.push(B.x[0] + (i + x / c) * s, B.y[0] + (j + y / c) * s, B.z[0] + (k + z / c) * s);
  } yield 0.55 + 0.15 * k / nz; }
  const X = 1, Y = nx, Z = nx * ny; for (let k = 1; k < nz - 1; k++) { if (k % 4 === 0) yield 0.7; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = id(i, j, k), a = G[o] > 0; for (const [d, u, v] of [[X, Y, Z], [Y, Z, X], [Z, X, Y]]) if (a !== G[o + d] > 0) { const A = cell[o], Bq = cell[o - u], C = cell[o - u - v], D = cell[o - v]; if (A < 0 || Bq < 0 || C < 0 || D < 0) continue; if (a) idx.push(A, C, Bq, A, D, C); else idx.push(A, Bq, C, A, C, D); } } }
  yield 0.72;
  { // lose Brocken und Blasen unter 100 Punkten weglassen: Rauschen schnürt sie an Kanten ab, sie würden in der Luft schweben
    const n = pos.length / 3, p = Int32Array.from({ length: n }, (_, k) => k), top = k => { while (p[k] !== k) k = p[k] = p[p[k]]; return k; }, size = new Uint32Array(n); for (let k = 0; k < idx.length; k += 3) { const a = top(idx[k]), b = top(idx[k + 1]); p[a] = b; p[top(idx[k + 2])] = b; if (k % 30000 === 0) yield 0.72; }
    for (let k = 0; k < n; k++) { size[top(k)]++; if (k % 20000 === 0) yield 0.72; } let o = 0; for (let k = 0; k < idx.length; k += 3) if (size[top(idx[k])] >= (P.form > 1 ? 400 : 100)) { idx[o] = idx[k]; idx[o + 1] = idx[k + 1]; idx[o + 2] = idx[k + 2]; o += 3; } idx.length = o; }
  // Normalen aus der Raumfunktion, Licht gebacken: x = Offenheit (Schatten in Nischen), y = Sicht zum Schacht
  const n = pos.length / 3, nor = new Float32Array(n * 3), lit = new Float32Array(n * 2), sky = B.sky = zone === 'schacht' ? B.sky : P.sky;
  for (let q = 0; q < n; q++) { const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2], e = s * 0.6; let a = sample(x + e, y, z) - sample(x - e, y, z), b = sample(x, y + e, z) - sample(x, y - e, z), c = sample(x, y, z + e) - sample(x, y, z - e); const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l; nor[q * 3] = a; nor[q * 3 + 1] = b; nor[q * 3 + 2] = c;
    let o = 0; for (const d of [4, 9, 18]) o += clamp(sample(x + a * d, y + b * d, z + c * d) / d, 0, 1); lit[q * 2] = 0.12 + 0.88 * o / 3;
    const X0 = x + a * 4, Y0 = y + b * 4, Z0 = z + c * 4, dx = sky[0] - X0, dy = sky[1] - Y0, dz = sky[2] - Z0, D = Math.hypot(dx, dy, dz); let v = 1, t = 3; while (t < D - 20 && t < 150 && v > 0.02) { const h = sample(X0 + dx / D * t, Y0 + dy / D * t, Z0 + dz / D * t); v = Math.min(v, 0.5 + h / (0.12 * t + 1)); t += Math.max(s, h * 0.8); } lit[q * 2 + 1] = clamp(v, 0, 1); if (q % 500 === 499) yield 0.72 + 0.18 * q / n; }
  // Höhenraster in Augenhöhe des Wassers: von unten bis zur ersten Luft
  const { H, N, cell: C, half } = heights; for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const x = i * C - half, z = j * C - half; if (z < P.rimAt(x) - 1 && z >= B.z[0]) { H[j * N + i] = 40; continue; } if (x < B.x[0] + s || x > B.x[1] - s || z < B.z[0] || z > B.z[1] - s) continue; let y = -16, p = sample(x, y, z); if (p > 0 && z < P.rim + (P.K > 1 ? 54 : 14)) p = sample(x, y = -5, z); /* unter der Kante springt der Fels zurück */ while (y < 40) { const q = sample(x, y + 1, z); if (q > 0) { H[j * N + i] = p < 0 ? y + p / (p - q) : y; break; } p = q; y++; } } if (j % 8 === 7) yield 0.9 + 0.1 * j / N; }
  return { positions: Float32Array.from(pos), normals: nor, light: lit, index: Uint32Array.from(idx), sample, field, box: B, plan: P, rocks: R, ...heights };
}

// Plätze für die Wrackteile: vom Aufwachplatz aus zu Fuß erreichbar, trocken, eben und mit Abstand zur Wand. Jedes Teil nimmt den freien Platz, der seinem Wunschplatz am nächsten liegt.
// taken: schon vergebene Plätze { x, z, r }
function shore({ heightAt: h, sample }, start) {
  const S = 1.5, seen = new Map(), Q = [[0, 0]], key = (i, j) => i + ',' + j, at = (i, j) => [start.x + i * S, start.z + j * S]; seen.set(key(0, 0), [0, 0]);
  while (Q.length) { const [i, j] = Q.shift(), [x, z] = at(i, j); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(i + a, j + b), [u, v] = at(i + a, j + b), y = h(u, v); if (seen.has(k) || y < 0.4 || y > (start.top ?? 3.6) || Math.abs(y - h(x, z)) > 0.9) continue; seen.set(k, [i + a, j + b]); Q.push([i + a, j + b]); } }
  const free = [...seen.values()].map(([i, j]) => at(i, j)).filter(([x, z]) => { const y = h(x, z); if (y < 0.7) return false; for (let k = 0; k < 8; k++) { const u = x + Math.cos(k * 0.785) * 2.2, v = z + Math.sin(k * 0.785) * 2.2; if (Math.abs(h(u, v) - y) > 1 || sample(u, y + 1.6, v) < 0.8) return false; } return true; }); return { free, open: (x, z) => seen.has(key(Math.round((x - start.x) / S), Math.round((z - start.z) / S))) };
}
export function spots(cav, start, parts, taken = []) {
  const free = shore(cav, start).free.filter(q => taken.every(o => Math.hypot(o.x - q[0], o.z - q[1]) >= o.r)), used = [[start.x, start.z]]; return parts.map(p => { let best = null, bd = 1e9; for (const gap of [6, 3, 1.5]) { for (const q of free) { const d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d < bd && used.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) >= gap)) { bd = d; best = q; } } if (best) break; } best ||= [start.x, start.z]; used.push(best); return { ...p, x: best[0], z: best[1] }; });
}

// Platz für das halb gebaute Boot am Strand: möglichst im Blick beim Aufwachen, Bug zum Wasser. Steht dort schon ein Haus (taken), rückt es weiter
export function slip({ heightAt: h, sample }, dock, taken = []) {
  for (const z of dock.beach) { let x = 72; while (x < 92 && h(x, z) < 0.35) x += 0.5; x += 1.7; if (taken.some(o => Math.hypot(o.x - x, o.z - z) < 6.5)) continue; const low = h(x - 2, z), high = h(x + 2, z), wet = [0, 1, 2, 3].every(k => h(dock.x - dock.boat + Math.cos(k * 1.571) * 2.5, z + Math.sin(k * 1.571) * 2.5) < -1.4);
    if (wet && low > 0.05 && high < 2 && high - low < 1.5 && [-1.6, 1.6].every(d => Math.abs(h(x, z + d) - h(x, z)) < 0.5 && sample(x, h(x, z) + 1.8, z + d) > 0.8)) return { ...dock, x, z, water: dock.x - dock.boat }; } return { ...dock, water: dock.x - dock.boat };
}

// Halle: trockener Punkt eines Landes, von dem aus alles Weitere gesucht wird, und sein höchster erreichbarer Platz mit freiem Himmel für das Feuer
export function landing(cav, l) { const { heightAt: h, sample } = cav; let best = null, bd = 1e9; const cx = l.x + ((cav.plan?.lane(l.z) ?? 4) - l.x) * 0.18; for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) { const x = l.x + i * l.r / 12, z = l.z + j * l.r / 12, y = h(x, z); if (y < 1 || y > l.h + 0.8 || sample(x, y + 2, z) < 1.2 || [0, 1, 2, 3].some(k => Math.abs(h(x + Math.cos(k * 1.571) * 2, z + Math.sin(k * 1.571) * 2) - y) > 0.8)) continue; const d = Math.hypot(x - cx, z - l.z); if (d < bd) { bd = d; best = { x, z }; } } return { ...(best || { x: l.x, z: l.z }), top: 14 }; }
export function peak(cav, start) { let best = [start.x, start.z], bs = -1e9; for (const [x, z] of shore(cav, start).free) { const y = cav.heightAt(x, z), s = Math.min(y, 7) + Math.min(cav.sample(x, y + 12, z), 6) * 0.3 - Math.hypot(x - start.x, z - start.z) * 0.03; if (s > bs && Math.hypot(x - start.x, z - start.z) > 5) { bs = s; best = [x, z]; } } return { x: best[0], z: best[1] }; }
// Passt die Hütte hierhin? -> { x, z, heading, floor, drop, low, uneven, ok, reason }. heading: Tür zeigt nach -z, wie bei der Figur
export function hutFit({ heightAt: h, sample }, { x, z, heading }) {
  const c = Math.cos(heading), s = Math.sin(heading), at = (a, b) => [x + a * c + b * s, z - a * s + b * c]; let low = 1e9, hi = -1e9, air = 1e9; for (const b of [-2.5, -0.5, 1.5, 3.5]) for (const a of [-2.2, 0, 2.2]) { const [u, v] = at(a, b), y = h(u, v); low = Math.min(low, y); hi = Math.max(hi, y); air = Math.min(air, sample(u, y + 2, v)); if (!a) air = Math.min(air, sample(u, y + 3.6, v)); }
  const door = h(...at(0, -3.4)), reason = air < 0.2 ? 'Zu dicht am Fels' : low < 0.35 || door < 0.3 ? 'Zu nah am Wasser' : hi - low > 2.1 || hi - door > 1.8 || door - hi > 0.7 ? 'Zu steil' : ''; return { x, z, heading, floor: hi + 0.06, drop: Math.max(0.05, hi + 0.06 - door), low, uneven: hi - low, ok: !reason, reason };
}
// Ebener Platz mit erreichbarer Tür, für Hütten aus Spielständen, die noch keinen eigenen Platz gespeichert haben
export function hutSpot(cav, start, taken) {
  const { free, open } = shore(cav, start); let best = null; for (const [x, z] of free) { if (taken.some(o => Math.hypot(o.x - x, o.z - z) < o.r)) continue; const [tx, tz] = start.look || SHAFT.fall, look = Math.atan2(-(tx - x), -(tz - z));
    for (let k = 0; k < 8; k++) { const q = hutFit(cav, { x, z, heading: k * 0.785 }); if (!q.ok || q.low < 0.5 || ![-3.4, -4.4, -5.6].every(b => open(x + b * Math.sin(q.heading), z + b * Math.cos(q.heading)))) continue; const score = q.uneven * 2 + (1 - Math.cos(q.heading - look)) * 0.8 + Math.hypot(x - start.x, z - start.z) * 0.03; if (!best || score < best.score) best = { ...q, score }; } }
  return best;
}

export function heightWorld(H, N, cell, half) {
  const heightAt = (x, z) => { const u = (x + half) / cell, v = (z + half) / cell; if (u < 0 || v < 0 || u > N - 1 || v > N - 1) return 40; const i = Math.min(u | 0, N - 2), j = Math.min(v | 0, N - 2), a = u - i, b = v - j, o = j * N + i; return a + b <= 1 ? H[o] + a * (H[o + 1] - H[o]) + b * (H[o + N] - H[o]) : H[o + N + 1] + (1 - a) * (H[o + N] - H[o + N + 1]) + (1 - b) * (H[o + 1] - H[o + N + 1]); };
  const normalAt = (x, z) => { const e = 1.5, a = heightAt(x - e, z) - heightAt(x + e, z), b = heightAt(x, z - e) - heightAt(x, z + e), l = 1 / Math.hypot(a, 2 * e, b); return [a * l, 2 * e * l, b * l]; };
  // Säulen und Brocken nachträglich ins Raster setzen
  const cone = (x, z, r, h) => { for (let j = Math.ceil((z - r + half) / cell); j <= (z + r + half) / cell; j++) for (let i = Math.ceil((x - r + half) / cell); i <= (x + r + half) / cell; i++) { const d = Math.hypot(i * cell - half - x, j * cell - half - z); if (d < r && i >= 0 && j >= 0 && i < N && j < N) H[j * N + i] = Math.max(H[j * N + i], h * (1 - d / r)); } };
  return { H, N, cell, half, heightAt, normalAt, cone };
}
