// node test/hoehle.test.mjs [Anzahl]: Wege durch die Höhle, Netz und Rechenzeit
import { build } from 'esbuild'; import assert from 'node:assert'; import fs from 'node:fs';
await build({ stdin: { contents: "export * from './src/core/hohlraum.js'", resolveDir: '.' }, bundle: true, format: 'esm', platform: 'node', outfile: 'dist/hoehle.mjs' });
const { buildCavity, HEIGHTS, spots } = await import('../dist/hoehle.mjs'), D = JSON.parse(fs.readFileSync('src/data/hoehle.json'));
for (let q = 0; q < +(process.argv[2] || 5); q++) {
  const heights = HEIGHTS(), h = heights.heightAt, parts = []; for (const zone of ['schacht']) { const t0 = performance.now(), g = buildCavity(q ? 'Test-' + q : 'Nebelholm-12', +(process.argv[3] || 3.8), zone, heights); let r, n = 0, max = 0, t = t0; while (!(r = g.next()).done) { const u = performance.now(); max = Math.max(max, u - t); t = u; n++; } parts.push(r.value); console.log(q, zone, performance.now() - t0 | 0, 'ms, längster Schritt', max.toFixed(1), 'ms, Schritte', n, ', Dreiecke', r.value.index.length / 3); }
  // Dreiecke zeigen zur Luft
  let ok = 0, all = 0; for (const c of parts) { const P = c.positions, N = c.normals, I = c.index; for (let i = 0; i < I.length; i += 30) { const [a, b, d] = [I[i], I[i + 1], I[i + 2]].map(v => v * 3), u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[d + k] - P[a + k]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; all++; if (m[0] * N[a] + m[1] * N[a + 1] + m[2] * N[a + 2] > 0) ok++; } }
  // Suche im Raster: zu Fuß (0,1 bis 6 m Höhe, flach genug), mit dem Boot (tiefer als 1,2 m)
  const reach = (from, to, pass) => { const S = 1.5, k = (x, z) => Math.round(x / S) + ',' + Math.round(z / S), seen = new Set([k(...from)]), Q = [from]; while (Q.length) { const [x, z] = Q.shift(); if (Math.hypot(x - to[0], z - to[1]) < 2.5) return true; for (const [a, b] of [[S, 0], [-S, 0], [0, S], [0, -S]]) { const u = [x + a, z + b]; if (!seen.has(k(...u)) && pass(x, z, ...u)) { seen.add(k(...u)); Q.push(u); } } } return false; };
  const foot = (x, z, u, v) => h(u, v) > -0.9 && h(u, v) < 8 && Math.abs(h(u, v) - h(x, z)) < 1.35, boat = (x, z, u, v) => [0, 1.57, 3.14, 4.71].every(a => h(u + Math.cos(a) * 2.5, v + Math.sin(a) * 2.5) < -1.2);
  const S = [D.start.x, D.start.z], dock = [D.dock.x, D.dock.z], ex = [D.gate.x, D.gate.z], bd = [D.dock.x - D.dock.boat, D.dock.z];
  const res = { teile: spots(parts[0], D.start, D.parts).map(p => h(p.x, p.z) > 0.6 && parts[0].sample(p.x, h(p.x, p.z) + 1.6, p.z) > 0.8 && reach(S, [p.x, p.z], foot)), bau: reach(S, dock, foot), dock: h(...dock).toFixed(1), boot: h(...bd).toFixed(1), aus: reach(bd, ex, boat), start: h(...S).toFixed(1) };
  console.log('   richtig herum', (ok / all).toFixed(3), JSON.stringify(res));
  if (process.argv[4]) for (let z = -230; z < 212; z += 6) console.log(String(z).padStart(5), Array.from({ length: 68 }, (_, i) => { const y = h(-150 + i * 4, z); return y > 20 ? '#' : y > 6 ? '+' : y > 0 ? '.' : y > -1.2 ? ',' : ' '; }).join(''));
  assert(res.teile.every(Boolean) && res.bau && res.aus && ok / all > 0.97);
}
