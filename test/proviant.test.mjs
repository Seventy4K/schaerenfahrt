// Proviant-Schub: node test/proviant.test.mjs
import { build } from 'esbuild'; import assert from 'node:assert';
await build({ stdin: { contents: "export * from './src/core/boat.js';export * from './src/core/ships.js';export * from './src/core/proviant.js';export * from './src/core/ocean.js';", resolveDir: '.' }, bundle: true, format: 'esm', platform: 'node', outfile: 'dist/proviant.mjs' });
const { Boat, Ocean, proviant: P } = await import('../dist/proviant.mjs');
const flat = { sample: (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o) };
const see = hs => { const o = new Ocean(() => -50); o.setSea(hs, 0, 1); return o; };
function lauf({ ship, wind, kurs, hs = 0, stage = 2, vor = 40 }) { // kurs: 0 = gegen den Wind, 180 = vor dem Wind
  const h = kurs * Math.PI / 180, b = new Boat({ ocean: hs ? see(hs) : flat, heightAt: () => -50, windAt: (x, z, o) => (o.x = 0, o.z = wind, o.speed = wind, o) }, ship); b.place(0, 0, h); b.stage = stage;
  let k = 0, heel = 0; const run = s => { let v = 0, n = 0; for (const e = k + s * 120; k < e; k++) { const w = b.heading() - h; b.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(w), Math.cos(w)) * 3 + b.w[1] * 2)); b.schub.tick(1 / 120); b.step(1 / 120, k / 120); heel = Math.max(heel, Math.abs(b.tel.heel)); v += b.tel.speed; n++; } return v / n; };
  run(vor); const v0 = run(5), h0 = heel; heel = 0; assert(b.schub.start(b.d)); run(3); const v1 = run(8.9); assert(b.schub.on || b.capsized); const kipp = b.capsized; run(8); return { b, run, v0, v1, v2: run(3), h0, heel, kipp };
}
const NAMES = ['Jolle', 'Schnigge', 'Langschiff', 'Knorr'];
for (let ship = 0; ship < 4; ship++) for (const [wind, hs] of [[4, 0], [7.5, 0.6], [11, 1.2]]) { const z = []; for (const kurs of [60, 100, 150]) {
  const r = lauf({ ship, wind, kurs, hs }); z.push(`${kurs}° ${r.v0.toFixed(1)}→${r.v1.toFixed(1)}→${r.v2.toFixed(1)} (+${Math.round((r.v1 / r.v0 - 1) * 100)} %, Lage ${r.h0.toFixed(0)}/${r.heel.toFixed(0)}°${r.kipp ? ' KENTERT' : ''})`);
  if (!process.env.MESSEN) { assert(!r.kipp, 'kentert nicht'); assert(r.v1 > r.v0 * 1.28 && (wind < 5 || r.v1 < r.v0 * 1.5), `rund ein Drittel schneller: ${NAMES[ship]} ${wind} ${kurs}`); }
} console.log(NAMES[ship], `Wind ${wind}:`, z.join(' | ')); }
// Aus dem Stand ohne Segel: bringt auch bei Flaute voran
{ const r = lauf({ ship: 0, wind: 0.5, kurs: 90, stage: 0 }); assert(r.v1 > 6, `aus dem Stand ${r.v1}`); console.log(`Jolle ohne Segel: ${r.v1.toFixed(1)} m/s`); }
// Hintereinander gezündet schaukelt sich das Tempo nicht auf, früh nachlegen geht nicht, spät schon
{ const r = lauf({ ship: 1, wind: 7.5, kurs: 100 }), s = r.b.schub, goal = s.goal; for (let i = 0; i < 4; i++) { r.run(1); assert(s.start(r.b.d)); assert(!s.start(r.b.d), 'nicht doppelt'); r.run(P.time - P.extend + 0.5); assert(s.start(r.b.d), 'kurz vor Schluss nachlegen'); assert(s.left > P.time && s.left < P.time + P.extend); r.run(P.time + P.extend); assert(!s.on); } assert(s.goal < goal * 1.1, `schaukelt sich auf: ${goal} → ${s.goal}`); }
// Kentern beendet den Schub
{ const r = lauf({ ship: 0, wind: 4, kurs: 100 }); r.b.schub.start(r.b.d); r.b.q = [0, 0, Math.sin(0.9), Math.cos(0.9)]; r.run(0.1); assert(r.b.capsized && !r.b.schub.on); }
