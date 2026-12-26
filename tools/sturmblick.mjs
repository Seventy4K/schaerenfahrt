// Verdecken Berge den Wandelsturm? node tools/sturmblick.mjs <ordner> [alt]  ("alt": gleiche Blicke ohne Verdeckung)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const out = process.argv[2], alt = process.argv[3] === 'alt'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1120, height: 630 } }); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600))); p.on('pageerror', e => console.log('FEHLER', e.stack.slice(0, 500)));
await p.addInitScript(() => { window.__hold = true; }); await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const run = (f, a) => p.evaluate(f, a);
await run(alt => { const r = __t.renderer, real = r.render.bind(r); let k = 0; __t.begin(); __t.ctx.fx.now = () => k += 17; document.getElementById('toasts').style.display = 'none'; window.sim = s => { r.render = () => {}; for (let i = 0; i < s * 60; i++) __t.tick(1 / 60); r.render = real; }; document.getElementById('pg').onchange({ target: { checked: true } }); __t.ctx.enemies.spawns.forEach(s => s.dead = true); if (alt) __t.ctx.wandel.blick.update = function () { this.row.fill(-1); this.tex.needsUpdate = true; }; }, alt);
// Standorte auf flachem Boden, von denen ein Berg im gewünschten Abstand vor dem Sturm steht
for (const [n, lo, hi] of [['nah', 60, 110], ['dunst', 130, 190], ['fern', 260, 420]]) {
  console.log(n, JSON.stringify(await run(([lo, hi]) => { const c = __t.ctx, w = c.world, S = c.wandel.pos; let b = null;
    for (let x = -680; x <= 680; x += 20) for (let z = -680; z <= 680; z += 20) { const y = w.heightAt(x, z); if (Math.hypot(x, z) > 690 || y < 1.2 || y > 14 || w.normalAt(x, z)[1] < 0.93) continue; const dx = S.x - x, dz = S.z - z, D = Math.hypot(dx, dz); if (D < hi + 130) continue; let k = -1, at = 0; for (let d = 15; d < D - 110; d += 8) { const q = (w.heightAt(x + dx / D * d, z + dz / D * d) - y - 3) / d; if (q > k) { k = q; at = d; } } if (at < lo || at > hi) continue; const v = -Math.abs(k * D - 120); if (!b || v > b.v) b = { x, z, v, at, D, k }; }
    if (!b) return null; c.day = 0.45; c.player.respawn(b.x, b.z, 0); const f = () => { c.player.yaw = c.player.heading = Math.atan2(-(S.x - b.x), -(S.z - b.z)); c.player.pitch = 0.02; }; f(); sim(0.4); f(); __t.tick(1 / 60);
    const B = c.wandel.blick, t0 = performance.now(); for (let i = 0; i < 50; i++) B.update(c.camera, c.wandel.pos); return { berg: b.at, sturm: b.D | 0, ms: (performance.now() - t0) / 50 }; }, [lo, hi])));
  await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 });
}
await b.close();
