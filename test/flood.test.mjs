// Volllaufen, Tempoverlust und Untergang: node test/flood.test.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({ entryPoints: [path.join(root, 'src/core/index.js')], bundle: true, format: 'esm', write: false });
const { Boat, Ocean, WAVES } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const h = () => -50, ocean = new Ocean(h); ocean.setSea(0, 0, 1); for (const w of WAVES) w.amp = 0;
const env = { ocean, heightAt: h, windAt: (x, z, o) => Object.assign(o, { x: 0, z: 7, speed: 7 }) };
function run(k, sec = 40) { // Halbwind mit gehaltenem Wasserstand
  const b = new Boat(env); b.place(0, 0, Math.PI / 2); b.stage = 2;
  for (let i = 0; i < sec * 120; i++) { if (!b.sunk) b.water = k * b.d.flood.max; b.steer = Math.max(-1, Math.min(1, (b.heading() - Math.PI / 2) * 3 + b.w[1] * 2)); b.step(1 / 120, i / 120); if (b.gone) break; }
  return b;
}
const v0 = run(0).tel.speed;
for (const [k, loss] of [[0.1, 0.05], [0.5, 0.3], [0.99, 0.745]]) { const b = run(k), got = 1 - b.tel.speed / v0; console.log(`${k * 100} % Wasser: ${(got * 100).toFixed(1)} % langsamer`); assert(!b.sunk && Math.abs(got - loss) < 0.03, `Verlust bei ${k}`); }
const s = run(1); console.log(`100 %: untergegangen, Tiefe ${s.pos[1].toFixed(1)} m`); assert(s.gone && s.pos[1] < -2, 'sinkt bei 100 %');
const safe = new Boat(env); safe.place(0, 0, 0); safe.safe = true; safe.water = 1e4; safe.step(1 / 120, 0); assert(!safe.sunk, 'geschützt sinkt nicht');
console.log('Volllaufen geprüft');
