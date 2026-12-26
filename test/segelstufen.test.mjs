// Segelstufen brauchen Zeit: node test/segelstufen.test.mjs
import assert from 'node:assert'; import { build } from 'esbuild'; import { fileURLToPath } from 'node:url';
const out = await build({ entryPoints: [fileURLToPath(new URL('../src/core/index.js', import.meta.url))], bundle: true, format: 'esm', write: false }), { Boat } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const env = { ocean: { sample: (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o) }, heightAt: () => -50, windAt: (x, z, o) => (o.x = 0, o.z = 6, o.speed = 6, o) }, dt = 1 / 60;
for (const ship of [0, 1, 2, 3]) {
  const b = new Boat(env, ship); b.place(0, 0, Math.PI / 2); let t = 0; const T = b.d.sail.stageTime, run = s => { for (let i = 0; i < Math.round(s / dt); i++, t += dt) b.step(dt, t); }, until = h => { const t0 = t; while (Math.abs(b.hoist - h) > 1e-6 && t - t0 < 20) run(dt); return t - t0; }, near = (a, e, n) => assert(Math.abs(a - e) < 0.05, `${b.d.name} ${n}: ${a}`);
  assert.equal(T, 3); b.stage = 1; near(until(1), T, 'halb setzen'); b.stage = 2; run(T / 2); near(b.cloth, 0.75, 'Fläche auf halbem Weg'); near(until(2), T / 2, 'voll setzen'); b.stage = 0; near(until(0), 2 * T, 'bergen');
  b.stage = 2; run(4); b.stage = 0; b.crew = false; run(dt); assert.equal(b.hoist, 0, 'ohne Crew fällt das Tuch');
  console.log('ok', b.d.name);
}
