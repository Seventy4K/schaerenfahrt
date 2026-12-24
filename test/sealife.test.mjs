// node test/sealife.test.mjs [Anzahl Seeds]
import { build } from 'esbuild'; import assert from 'node:assert';
await build({ stdin: { contents: "export * from './src/core/worldgen.js';export * from './src/core/sealife.js';export * from './src/core/boat.js';", resolveDir: '.' }, bundle: true, format: 'esm', platform: 'node', outfile: 'dist/sealife.mjs' });
const { generateWorld, SeaLayout, Boat } = await import('../dist/sealife.mjs');
for (let i = 0; i < +(process.argv[2] || 6); i++) {
  const seed = i ? 'Test-' + i : 'Nebelholm-12', w = generateWorld(seed), t0 = performance.now(), s = new SeaLayout(w), ms = performance.now() - t0, d = s.data;
  assert.deepEqual(new SeaLayout(w).flotsam, s.flotsam, 'gleicher Seed, gleiches Meer');
  for (const f of s.flotsam) assert(w.heightAt(f.x, f.z) < -2 && s.isSea(f.x, f.z, 1), 'Treibgut im offenen Meer');
  for (const v of s.wrecks) { let ok = false; for (let k = 0; k < 24; k++) ok ||= w.heightAt(v.x + Math.cos(k) * d.wrecks.range * 0.8, v.z + Math.sin(k) * d.wrecks.range * 0.8) < -1; assert(ok, 'Wrack anfahrbar'); }
  assert(!s.solidNear(w.boatSpot.x, w.boatSpot.z, 60), 'Startbucht frei');
  assert(s.flotsam.length > 18 && s.wrecks.length >= 3 && s.reefs.length >= 4 && s.shoals.length >= 3 && s.banks.length >= 2, 'genug Inhalt');
  // Boot rudert frontal auf einen Fels: hält an, kentert nicht, steigt nicht hinauf
  const R = s.reefs.flatMap(r => r.rocks).sort((a, b) => b.top - a.top)[0], env = { ocean: { sample: (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o) }, heightAt: (x, z) => s.heightAt(x, z), windAt: (x, z, o) => (o.x = 0, o.z = 0, o.speed = 0, o) };
  const b = new Boat(env); b.place(R.x, R.z + R.r + 9, 0); for (let k = 0; k < 120; k++) b.step(1 / 120, k / 120); b.vel[2] = -6; let up = 0; for (let k = 0; k < 1200; k++) { b.step(1 / 120, k / 120); up = Math.max(up, b.pos[1]); }
  assert(!b.capsized && up < 1.6 && b.pos.every(Number.isFinite), `Rammstoß stabil (${up})`);
  s.flotsam[0].gone = 1; s.update(2, 1, 0, 0); assert(s.flotsam[0].gone === 0 || s.flotsam[0].gone > 0); for (let k = 0; k < 2000; k++) s.update(0.1, k * 0.1, 0, 0);
  console.log(seed, `${ms.toFixed(0)} ms, Treibgut ${s.flotsam.length}, Wracks ${s.wrecks.length} (nächstes ${Math.round(Math.min(...s.wrecks.map(v => Math.hypot(v.x - w.start.x, v.z - w.start.z))))} m), Riffe ${s.reefs.length}, Schwärme ${s.shoals.length}, Nebel ${s.banks.length}, Rammstoß bis ${up.toFixed(2)} m`);
}
// Mitpaddeln: spürbar schneller, endet nach 15 s, danach 60 s gesperrt
{ const env = { ocean: { sample: (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o) }, heightAt: () => -50 };
  for (const wind of [3.5, 7.5, 12]) { env.windAt = (x, z, o) => (o.x = 0, o.z = wind, o.speed = wind, o); const b = new Boat(env); b.place(0, 0, Math.PI / 2); b.stage = 2; const run = s => { let v = 0; for (let k = 0; k < s * 120; k++) { b.steer = Math.max(-1, Math.min(1, (b.heading() - Math.PI / 2) * 3 + b.w[1] * 2)); b.step(1 / 120, k / 120); v = b.tel.speed; } return v; };
    const v0 = run(40); assert(b.startPaddle()); b.row = 1; const v1 = run(14); assert(v1 > v0 * 1.15 && !b.capsized, `schneller ${v0} ${v1}`); assert(!b.tickPaddle(14.9)); assert(b.tickPaddle(0.2)); assert(!b.startPaddle()); b.tickPaddle(59); assert(!b.startPaddle()); b.tickPaddle(1.1); assert(b.startPaddle()); console.log(`Wind ${wind}: ${v0.toFixed(1)} -> ${v1.toFixed(1)} m/s (+${Math.round((v1 / v0 - 1) * 100)} %)`); } }
