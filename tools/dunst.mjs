// Kopflose Sichtprüfung: node tools/shots.mjs <ordner>
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.W || 1280) * 9 / 16 | 0 } }); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300))); p.on('pageerror', e => console.log('FEHLER', e.stack.slice(0, 500)));
await p.addInitScript(() => { window.__hold = true; });
await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const run = (f, a) => p.evaluate(f, a), shot = async n => { await p.evaluate(() => __t.tick(1 / 60)); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 }); console.log(n); };
// N Schritte simulieren, ohne jeden Zwischenstand zu zeichnen
await run(() => { const r = __t.renderer, real = r.render.bind(r); window.sim = (s, keys = []) => { keys.forEach(k => { if (!__t.input.down.has(k)) __t.input.pressed.add(k); __t.input.down.add(k); }); r.render = () => {}; for (let i = 0; i < s * 60; i++) { keys.forEach(k => __t.input.down.add(k)); __t.tick(1 / 60); } r.render = real; keys.forEach(k => __t.input.down.delete(k)); }; });
const J = f => run(f).then(x => console.log(JSON.stringify(x)));
await run(() => { __t.begin(); let k = 0; __t.ctx.fx.now = () => k += 16.7 / 3; window.steps = 0; });
await shot('d0-start');
await run(() => { __t.input.down.add('KeyV'); sim(1.2); }); await shot('d1-fernrohr');
await J(() => { const c = __t.ctx; __t.input.down.delete('KeyV'); sim(1); return { fov: c.camera.fov, far: c.scene.fog.far, figur: c.player.m.root.visible, blick: c.player.sensitivity, neigung: c.player.pitch }; });
// Berg aus 90, 150 und 190 m Entfernung, jeweils von flachem Boden
for (const [k, R] of [[2, 100], [3, 150], [4, 190]]) { await run(R => { const c = __t.ctx, w = c.world, t = w.trails[0]; let b = null; for (let i = 0; i < 72; i++) { const a = i * 0.0873, x = t.x + Math.cos(a) * R, z = t.z + Math.sin(a) * R, h = w.heightAt(x, z), mx = w.heightAt((x * 3 + t.x) / 4, (z * 3 + t.z) / 4); if (h < 1.2 || w.normalAt(x, z)[1] < 0.93) continue; if (!b || mx - h < b.s) b = { x, z, s: mx - h }; } c.player.respawn(b.x, b.z, 0); c.player.yaw = Math.atan2(-(t.x - b.x), -(t.z - b.z)); c.player.pitch = 0.12; sim(0.6); }, R); await shot('d' + k + '-berg' + R); }
await run(() => { __t.input.down.add('KeyV'); sim(1.2); }); await shot('d5-berg-fernrohr');
await run(() => { __t.input.down.delete('KeyV'); const c = __t.ctx, r = c.world.runes[1], b = c.boat; __t.board(); b.place(r.x + 10, r.z + 175, 0); b.moored = null; c.player.yaw = 0; c.day = 0.45; __t.setGear(0); sim(2); }); await shot('d6-boot');
await run(() => { __t.input.down.add('KeyV'); sim(1); }); await shot('d7-boot-fernrohr');
await b.close();
