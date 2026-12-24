// Kopflose Sichtprüfung: node tools/shots.mjs <ordner>
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.W || 1280) * 9 / 16 | 0 } }); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300))); p.on('pageerror', e => console.log('FEHLER', e.stack.slice(0, 500)));
await p.addInitScript(() => { window.__hold = true; });
await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const run = f => p.evaluate(f), shot = async n => { await p.evaluate(() => __t.tick(1 / 60)); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 }); console.log(n); };
// N Schritte simulieren, ohne jeden Zwischenstand zu zeichnen
await run(() => { const r = __t.renderer, real = r.render.bind(r); window.sim = (s, keys = []) => { keys.forEach(k => { if (!__t.input.down.has(k)) __t.input.pressed.add(k); __t.input.down.add(k); }); r.render = () => {}; for (let i = 0; i < s * 60; i++) { keys.forEach(k => __t.input.down.add(k)); __t.tick(1 / 60); } r.render = real; keys.forEach(k => __t.input.down.delete(k)); }; });
const map = async n => { await run(() => { __t.renderer.render = () => {}; if (document.getElementById('map').hidden) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true })); }); await p.waitForTimeout(150); await run(() => __t.tick(1 / 60)); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg' }); console.log(n, await run(() => document.getElementById('seen').textContent)); };
await run(() => { __t.begin(); sim(1); }); await map('k1-start');
await run(() => { const c = __t.ctx; __t.board(); __t.setGear(3); c.boat.steer = 0; sim(50); }); await map('k2-segeln');
await run(() => { document.getElementById('pr').click(); sim(1); sim(1 / 60, ['KeyF']); sim(0.3); }); await map('k3-rune');
const [a, b2] = await p.evaluate(async () => { const a = __t.ctx.explore.share, q = document.getElementById('qual'); q.value = 'niedrig'; await q.onchange({ target: q }); return [a, __t.ctx.explore.share]; }); console.log('nach Neuladen gleich:', a === b2, a);
await run(() => { __t.begin(); document.getElementById('pa').click(); }); await map('k4-alles'); await b.close();
