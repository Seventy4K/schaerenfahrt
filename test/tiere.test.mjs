// Tiere der großen Halle: node test/tiere.test.mjs [Zellweite] [Seeds...]. Plätze erreichbar, trocken, mit Abstand zu Anlegeplatz und Feuer, je Seed gleich.
import { build } from 'esbuild'; import path from 'node:path';
const r = await build({ stdin: { contents: "export * from './core/hohlraum.js'; export * from './core/tiere.js'; export { default as D } from './data/tiere.json';", resolveDir: path.resolve('src') }, bundle: true, format: 'esm', write: false }), M = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
const [,, cell = 5, ...seeds] = process.argv; let bad = 0; for (const seed of seeds.length ? seeds : ['nordlicht', 'a1', 'b2', 'c3']) {
  const g = M.buildCavity(seed, +cell, 'kaverne', M.HEIGHTS()); let q; while (!(q = g.next()).done); const cav = q.value, L = M.lands(seed).filter(l => l.id).map(l => { const start = M.landing(cav, l); return { ...l, start, fire: M.peak(cav, start, l) }; }), A = M.herd(cav, seed, L), B = M.herd(cav, seed, L), n = {};
  for (const a of A) { n[a.type] = (n[a.type] || 0) + 1; const l = L.find(l => l.id === a.land), h = cav.heightAt(a.x, a.z), d = Math.hypot(a.x - l.start.x, a.z - l.start.z); if (a.z < M.D.south || a.z > 0 || (a.type !== 'stelzer' && (h < 0.5 || d < M.D.clear.start - 1))) { bad++; console.log('FEHLER', seed, a.type, a.x | 0, a.z | 0, h.toFixed(1), d.toFixed(0)); } }
  if (JSON.stringify(A) !== JSON.stringify(B)) { bad++; console.log('FEHLER nicht gleich', seed); } console.log(seed, JSON.stringify(n), A.filter(a => a.cells).map(a => `${a.land} ${a.x | 0},${a.z | 0} Felder ${a.cells.length}`).join(' | '));
}
process.exitCode = bad ? 1 : 0;
