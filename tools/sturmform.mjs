// Wandelsturm aus festen Entfernungen ansehen: node tools/sturmform.mjs <ordner> [namen,...]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const out = process.argv[2], only = process.argv[3]?.split(','); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 900))); p.on('pageerror', e => console.log('FEHLER', e.stack.slice(0, 500)));
await p.addInitScript(() => { window.__hold = true; }); await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const run = (f, a) => p.evaluate(f, a);
await run(() => { const r = __t.renderer, real = r.render.bind(r); let k = 0; __t.begin(); __t.ctx.fx.now = () => k += 17; document.getElementById('toasts').style.display = 'none'; window.sim = s => { r.render = () => {}; for (let i = 0; i < s * 60; i++) __t.tick(1 / 60); r.render = real; }; document.getElementById('pg').onchange({ target: { checked: true } }); __t.ctx.enemies.spawns.forEach(s => s.dead = true); });
// [Name, Abstand zur Mittellinie, Tageszeit, Wasser]
for (const [n, d, day, sea] of [['land850', 850, 0.45], ['see600', 600, 0.45, 1], ['see260', 260, 0.45, 1], ['land400', 400, 0.6], ['land210', 210, 0.45], ['land150', 150, 0.45], ['abend450', 450, 0.77, 1], ['nacht300', 300, 0.02, 1]]) {
  if (only && !only.includes(n)) continue;
  await run(([d, day, sea]) => { const c = __t.ctx, W = c.world, S = c.wandel; let b = null; c.day = day;
    for (let i = 0; i < 40000; i++) { const x = (i * 0.754877666 % 1 * 2 - 1) * 950, z = (i * 0.569840291 % 1 * 2 - 1) * 950; if (Math.hypot(x, z) > 940) continue; const e = Math.abs(S.core.distance(x, z, S.t) - d); if (e > 30) continue; const y = W.heightAt(x, z); if (sea ? y > -5 : y < 1.5 || W.normalAt(x, z)[1] < 0.9) continue; let v = e; const D = Math.hypot(S.pos.x - x, S.pos.z - z); for (let k = 10; k < D - 100; k += 10) v += 60 * Math.max(0, (W.heightAt(x + (S.pos.x - x) * k / D, z + (S.pos.z - z) * k / D) - y * !sea - 2) / k); if (!sea) v += c.terrain.collide(x, z, 2)[0] !== x ? 90 : 0; if (!b || v < b.v) b = { x, z, v }; }
    const h = Math.atan2(-(S.pos.x - b.x), -(S.pos.z - b.z)), look = () => { c.player.yaw = h; c.player.pitch = 0.14; if (!sea) c.player.heading = h; };
    if (sea) { if (c.player.mode !== 'boot') __t.board(); c.boat.place(b.x, b.z, h); c.boat.moored = null; __t.setGear(0); } else c.player.respawn(b.x, b.z, h);
    look(); sim(0.7); look(); __t.tick(1 / 60); }, [d, day, sea]);
  await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 });
}
await b.close();
