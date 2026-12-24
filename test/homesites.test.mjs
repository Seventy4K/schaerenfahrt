// Plätze über viele Welten prüfen: node test/homesites.test.mjs [anzahl]
import { build } from 'esbuild'; import assert from 'node:assert';
await build({ stdin: { contents: "export * from './src/core/worldgen.js'; export * from './src/core/homesites.js';", resolveDir: '.' }, bundle: true, format: 'esm', outfile: 'dist/homesites.mjs' });
const { generateWorld, findHomeSites, checkSpot, toLocal, toWorld } = await import(new URL('../dist/homesites.mjs', import.meta.url));
const n = +(process.argv[2] || 12), sum = {}; let worst = 0;
for (let i = 0; i < n; i++) {
  const w = generateWorld(i ? 'Test-' + i : 'Nebelholm-12'), t = performance.now(), s = findHomeSites(w); worst = Math.max(worst, performance.now() - t);
  assert.deepEqual(s, findHomeSites(w)); const c = { ruine: 0, bucht: 0 };
  for (const q of s) { c[q.type]++; assert(checkSpot(w, q).ok); if (q.boat) assert(w.heightAt(q.boat.x, q.boat.z) < -1.4); }
  const k = c.ruine + 'R' + c.bucht + 'B'; sum[k] = (sum[k] || 0) + 1; if (!i) console.log(s.map(q => `${q.name} ${q.x},${q.z} y=${q.y.toFixed(1)}`).join(' | '));
}
const p = { x: 3, z: -7, heading: 0.8 }, [x, z] = toWorld(p, 2, -5), [a, b] = toLocal(p, x, z); assert(Math.abs(a - 2) < 1e-9 && Math.abs(b + 5) < 1e-9);
console.log('Verteilung', sum, 'Suche höchstens', Math.round(worst), 'ms');
