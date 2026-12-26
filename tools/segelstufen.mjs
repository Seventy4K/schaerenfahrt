// Segelstufen im Spiel, mit echten Tasten gesetzt und geborgen: node tools/segelstufen.mjs <ordner> [schiff] (nach build.mjs)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), out = process.argv[2], id = process.argv[3] || 'jolle'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 960, height: 540 } }); let errs = 0;
p.on('pageerror', e => { errs++; console.log('FEHLER', e.stack.slice(0, 600)); });
await p.addInitScript(() => { window.__hold = true; }); await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
await p.evaluate(id => { const r = __t.renderer, real = r.render.bind(r); __t.begin(); __t.ctx.day = 0.42; let T = 0; __t.ctx.fx.now = () => T; window.sim = (s, key) => { r.render = () => {}; if (key) __t.input.pressed.add(key); for (let i = 0; i < Math.round(s * 30); i++) { T += 33.4; __t.tick(1 / 30); } r.render = real; };
  document.getElementById('ps').click(); __t.yard.choose(id); sim(1); __t.board(); const c = __t.ctx, w = c.world; let best = null; for (let x = -640; x < 640; x += 40) for (let z = -640; z < 640; z += 40) { let m = -99; for (let a = 0; a < 8; a++) for (const q of [0, 40, 80]) m = Math.max(m, w.heightAt(x + Math.cos(a) * q, z + Math.sin(a) * q)); if (!best || m < best.m) best = { m, x, z }; }
  c.boat.place(best.x, best.z, 1); sim(0.1); c.boat.place(best.x, best.z, Math.atan2(c.boat.tel.wind[0], c.boat.tel.wind[1]) + 1.9); sim(0.5); }, id);
for (const [n, s, key] of [['0-treiben', 0.1], ['1-rudern', 0.1, 'KeyW'], ['2-halb-nach-1,5s', 1.5, 'KeyW'], ['3-halb-nach-3s', 1.6], ['4-voll-nach-1,5s', 1.5, 'KeyW'], ['5-voll-nach-3s', 1.6], ['6-bergen-nach-1,5s', 1.5, 'KeyS'], ['7-bergen-nach-3s', 1.6]]) {
  console.log(n, JSON.stringify(await p.evaluate(([s, key]) => { sim(s, key); __t.tick(1 / 60); const q = __t.ctx.boat, v = __t.ctx.boatView; return { stufe: q.stage, tuch: +q.hoist.toFixed(2), bild: +v.set.toFixed(2), vortrieb: Math.round(q.tel.drive), text: document.getElementById('sailTxt').innerText.split('\n')[1] }; }, [s, key])));
  await p.screenshot({ path: `${out}/${id}-${n}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 }); }
await b.close(); process.exit(errs ? 1 : 0);
