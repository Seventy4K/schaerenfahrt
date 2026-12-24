// node test/world.stats.mjs [Anzahl Seeds]  – Statistik und Invarianten des Weltgenerators
import { build } from 'esbuild';
const out = '/tmp/w/worldgen.mjs';
await build({ entryPoints: ['src/core/worldgen.js'], bundle: true, format: 'esm', outfile: out, logLevel: 'error' });
const { generateWorld } = await import(out + '?' + Date.now());
const n = +process.argv[2] || 50, S = {}, bad = [], add = (k, v) => (S[k] ||= []).push(v), notes = {};
for (let s = 0; s < n; s++) {
  const w = generateWorld('test-' + s), t = w.stats, e = m => bad.push(s + ': ' + m), D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  add('land', t.land); add('forest', t.forest); add('steppe', t.steppe); add('moor', t.moor); add('tuempel', t.pools); add('gerippe', w.objects.filter(o => o.type === 'gerippe').length); add('islands', t.islands); add('maxH', t.maxHeight); add('rivers', t.rivers); add('ms', t.ms); add('objects', w.objects.length); add('enemies', w.enemySpawns.length);
  t.notes.forEach(x => notes[x.replace(/\d+/g, '#')] = (notes[x.replace(/\d+/g, '#')] || 0) + 1);
  if (!t.valid) e('stats.valid=false'); if (t.land < 0.25 || t.land > 0.45) e('land ' + t.land);
  add('boatDepth', -w.heightAt(w.boatSpot.x, w.boatSpot.z)); add('runesOnHome', w.runes.filter(r => Math.min(...w.runes.map(q => q === r ? 1e9 : D(r, q))) < 200).length);
  add('runeStart', Math.min(...w.runes.map(r => D(r, w.start)))); add('riverLen', w.rivers.reduce((m, r) => Math.max(m, r.points.length * 3), 0));
  for (const r of w.rivers) for (let i = 1; i < r.points.length; i++) if (r.points[i][1] > r.points[i - 1][1] + 1e-6) { e('Fluss steigt'); break; }
  for (let k = 0; k < w.N; k++) if (w.H[k] > -20 || w.H[k * w.N] > -20) { e('Rand'); break; }
  let i = 200, j = 133; if (Math.abs(w.heightAt(-w.half + i * 3, -w.half + j * 3) - w.H[j * w.N + i]) > 1e-4) e('heightAt');
  if (w.H.some(x => !(x === x))) e('NaN');
  for (const p of w.enemySpawns) if (D(p, w.start) < 130) e('Gegner am Start');
  // offenes Meer vor dem Steg
  let open = 0; const dx = -Math.sin(w.start.heading), dz = -Math.cos(w.start.heading); while (open < 300 && w.heightAt(w.pier.x1 + dx * open, w.pier.z1 + dz * open) < -2.5) open += 5; add('open', open);
}
const a = generateWorld('gleich'), b = generateWorld('gleich'); if (a.H.some((v, i) => v !== b.H[i]) || a.objects.length !== b.objects.length) bad.push('nicht deterministisch');
for (const k in S) { const v = S[k].sort((x, y) => x - y), f = x => +x.toFixed(2); console.log(k.padEnd(12), 'min', f(v[0]), 'median', f(v[v.length >> 1]), 'max', f(v[v.length - 1])); }
console.log(notes, bad.length ? bad : 'alle ok');
