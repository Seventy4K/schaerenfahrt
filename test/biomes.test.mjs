// node test/biomes.test.mjs [Anzahl] [alter Stand als Bündel] – Steppe und Moor: Anteile, Tümpel, Orte. Mit Bündel: Runen, Gegner und Steg stehen, wo sie waren
import { build } from 'esbuild'; import assert from 'node:assert';
await build({ stdin: { contents: "export * from './src/core/worldgen.js'; export * from './src/core/homesites.js'; export * from './src/core/arena.js';", resolveDir: '.' }, bundle: true, format: 'esm', outfile: 'dist/biomes.mjs' });
const { generateWorld, findHomeSites, reachable, findArena } = await import(new URL('../dist/biomes.mjs', import.meta.url)), old = process.argv[3] && await import(process.argv[3]);
const n = +process.argv[2] || 6, D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); let without = 0, moved = 0, steep = 0, sites = 0;
for (let i = 0; i < n; i++) {
  const seed = i ? 'Test-' + i : 'Nebelholm-12', w = generateWorld(seed), { stats: s, N, H } = w, x = k => -w.half + (k % N) * w.cell, z = k => -w.half + ((k / N) | 0) * w.cell;
  assert(s.valid, seed); assert(s.steppe > 0.12 && s.steppe < 0.26, seed + ' Steppe ' + s.steppe); if (s.moor < 0.01) without++;
  for (let k = 0; k < N * N; k++) { const a = w.dry[k] + w.moor[k] + w.forest[k]; assert(a <= 1.0001 && a >= 0, 'Gewichte ' + a); }
  assert(w.dryAt(w.start.x, w.start.z) < 0.05 && w.moorAt(w.start.x, w.start.z) < 0.05, 'Start bleibt Wiese');
  for (const p of w.pools) { assert(w.heightAt(p.x, p.z) < p.y - 0.4 && w.heightAt(p.x, p.z) > 0.3, 'Tümpeltiefe'); for (let k = 0; k < 12; k++) assert(w.heightAt(p.x + Math.cos(k) * (p.r + 1.4), p.z + Math.sin(k) * (p.r + 1.4)) > p.y - 0.17, 'Ufer ' + seed); assert(w.runes.every(r => D(r, p) > p.r + 8) && w.enemySpawns.every(e => D(e, p) > p.r)); }
  { const { reach, id } = reachable(w); assert(w.runes.every(r => reach[id(r.x, r.z)]), 'Rune erreichbar'); assert(w.enemySpawns.every(r => reach[id(r.x, r.z)]), 'Gegner erreichbar'); }
  const A = findArena(w, findHomeSites(w)); assert(A && w.moorAt(A.x, A.z) < 0.1, 'Bossplatz'); for (const t of w.trails) for (let k = 1; k < t.points.length; k++) { const [a, b] = [t.points[k - 1], t.points[k]], y = Math.abs(w.heightAt(a[0], a[1]) - w.heightAt(b[0], b[1])); if (y > 3.6) steep++; }
  assert(w.objects.every((o, k) => o.id === k)); const S = findHomeSites(w); sites += S.length;
  if (old) { const o = old.generateWorld(seed); assert.deepEqual(w.runes.map(r => [r.x, r.z]), o.runes.map(r => [r.x, r.z])); assert.deepEqual(w.enemySpawns, o.enemySpawns); assert.deepEqual(w.boatSpot, o.boatSpot); let up = 0; for (let k = 0; k < N * N; k++) { if (H[k] !== o.H[k]) { assert(w.moor[k] > 0 || w.pools.some(p => Math.hypot(x(k) - p.x, z(k) - p.z) < p.r + 5), 'Gelände nur im Moor geändert'); up = Math.max(up, Math.abs(H[k] - o.H[k])); } assert(H[k] > 0 === o.H[k] > 0, 'Küste'); } const T = old.findHomeSites(o); S.forEach((q, k) => { if (!T[k] || D(q, T[k]) > 1) moved++; }); console.log(seed, 'Moor', s.moor.toFixed(3), 'Tümpel', s.pools, 'Gelände höchstens', up.toFixed(1), 'm geändert'); }
}
console.log('Welten ohne Moor', without, 'Bauplätze', sites, old ? 'verschoben ' + moved : '', 'steile Wegstufen', steep, 'alle ok');
