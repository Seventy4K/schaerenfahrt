// Wandelring prüfen: node test/wandel.test.mjs [bis Seed] [ab Seed]
import { build } from 'esbuild'; import assert from 'node:assert';
await build({ stdin: { contents: "export * from './src/core/worldgen.js'; export * from './src/core/wandelsturm.js';", resolveDir: '.' }, bundle: true, format: 'esm', outfile: 'dist/wandel.mjs' });
const { generateWorld, Wandelsturm } = await import(new URL('../dist/wandel.mjs', import.meta.url));
let bad = 0; const n = +(process.argv[2] || 4), P = 3600, sum = {}, add = (k, v) => (sum[k] ||= []).push(v);
for (let i = +(process.argv[3] || 0); i < n; i++) {
  const seed = i ? 'Test-' + i : 'Nebelholm-12', w = generateWorld(seed), H0 = w.H.slice(), W = new Wandelsturm(w), { N, cell, half } = w, X = k => -half + (k % N) * cell, Z = k => -half + ((k / N) | 0) * cell;
  let t0 = performance.now(); W.sync(0); add('Aufbau ms', performance.now() - t0);
  let ringLand = 0, ring = 0, peak = 0; for (let k = 0; k < N * N; k++) { const r = Math.hypot(X(k), Z(k)); assert(w.H[k] === w.H[k], 'NaN'); if (r <= w.core + 20) assert.equal(w.H[k], H0[k], 'Kern unverändert'); else if (r < w.radius) { ring++; if (w.H[k] > 0) ringLand++; peak = Math.max(peak, w.H[k]); } if (r > 975) assert(w.H[k] < -8, 'Rand ist Meer'); }
  add('Land im Ring %', ringLand / ring * 100); add('höchster Punkt', peak);
  // Schrittweise und gesprungen ergibt dieselbe Welt; Änderungen liegen immer in der tödlichen Zone
  const T = P * 1.37 + i * 211; let prev = w.H.slice(), worst = 0, far = 0, steps = 0, max = 0, obj = 0; const live = new Map();
  for (let t = 0; t <= T; t += 7) { let a = 0; for (let q = 0; q < 8; q++) { t0 = performance.now(); W.prepare(t); a = Math.max(a, performance.now() - t0); } /* im Spiel in jedem Bild */ t0 = performance.now(); const c = W.sync(t); worst = Math.max(worst, a, performance.now() - t0); if (!c) continue; steps++; obj += c.objects.length;
    if (steps % 6 === 0) for (let k = 0; k < N * N; k++) if (prev[k] !== w.H[k]) { far = Math.max(far, W.distance(X(k), Z(k), t)); } if (steps % 6 === 5) prev = w.H.slice(); for (const o of c.objects) max = Math.max(max, W.distance(o.x, o.z, t)); }
  W.sync(T); const b = generateWorld(seed), V = new Wandelsturm(b); V.sync(T); for (let k = 0; k < N * N; k++) if (w.H[k] !== b.H[k] || w.forest[k] !== b.forest[k]) assert.fail('Sprung und Schritt verschieden');
  add('größter Schritt ms', worst); add('Änderung bis m', far); add('Objekt bis m', max); assert(far < 100 && max < 100, far + ' ' + max + ' ' + 'Umbau nur in der tödlichen Zone');
  // Nahtlos: Höhensprünge zwischen Nachbarpunkten über Abschnittsgrenzen nicht größer als sonst, außer unter dem Sturm
  const jump = (k, q) => Math.abs(w.H[k] - w.H[q]), all = [], seam = [], rim = []; const U = W.uAt(T);
  for (let j = 2; j < N - 2; j++) for (let a = 2; a < N - 2; a++) { const k = j * N + a, r = Math.hypot(X(k), Z(k)); if (r < w.core + 10 || r > 960) continue; const u = W.uOf(X(k), Z(k)), g = Math.max(jump(k, k + 1), jump(k, k + N)); if (W.distance(X(k), Z(k), T) < 100) continue; all.push(g); if (Math.abs(u - Math.round(u)) < 0.012) seam.push(g); if (r < w.core + 80) rim.push(g); }
  let kern = 0; for (let j = 2; j < N - 2; j++) for (let a = 2; a < N - 2; a++) { const k = j * N + a; if (Math.hypot(X(k), Z(k)) < w.core) kern = Math.max(kern, jump(k, k + 1), jump(k, k + N)); } add('max im Kern', kern);
  const q99 = l => l.sort((x, y) => x - y)[l.length * 0.995 | 0], m = l => l[l.length - 1]; add('Sprung überall', q99(all)); add('Sprung Grenze', q99(seam)); add('Sprung Kernrand', q99(rim)); add('max überall', m(all)); add('max Grenze', m(seam)); add('max Kernrand', m(rim)); add('Objekte je Umlauf', obj / 1.37);
  if (m(seam) > kern || m(rim) > kern * 1.15) bad++; // nicht schroffer als die Berge im festen Land
  // Schraube: ein Umlauf später ist das Land wirklich anders
  let diff = 0; const h1 = w.H.slice(); W.sync(T + P); for (let k = 0; k < N * N; k++) if (h1[k] > 0 !== w.H[k] > 0) diff++; add('Küste geändert % des Rings', diff / ring * 100); assert(diff / ring > 0.1);
  assert.equal(W.damageAt(200), 0); assert(W.damageAt(150) > 2);
}
for (const k in sum) console.log(k.padEnd(28), sum[k].map(v => +v.toFixed(1)).join('  ')); console.log(bad ? bad + ' Welten mit Klippe an Nähten' : 'alle ok');
