// Kopflose Sichtprüfung: node tools/shots.mjs <ordner>
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300))); p.on('pageerror', e => console.log('FEHLER', e.stack.slice(0, 500)));
await p.addInitScript(() => { window.__hold = true; });
await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const run = f => p.evaluate(f), shot = async n => { await p.evaluate(() => __t.tick(1 / 60)); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 }); console.log(n); };
// N Schritte simulieren, ohne jeden Zwischenstand zu zeichnen
await run(() => { const r = __t.renderer, real = r.render.bind(r); window.sim = (s, keys = []) => { keys.forEach(k => { if (!__t.input.down.has(k)) __t.input.pressed.add(k); __t.input.down.add(k); }); r.render = () => {}; for (let i = 0; i < s * 60; i++) { keys.forEach(k => __t.input.down.add(k)); __t.tick(1 / 60); } r.render = real; keys.forEach(k => __t.input.down.delete(k)); }; });
await shot('01-menue'); await run(() => { __t.begin(); sim(1); }); await shot('02-start');
console.log(await run(() => { const c = __t.ctx, s = c.world, P = s.pier, p = c.player; p.yaw = p.heading = Math.atan2(-(P.x1 - P.x0), -(P.z1 - P.z0)); sim(Math.min(14, Math.hypot(P.x1 - p.pos.x, P.z1 - p.pos.z) / 4.6), ['KeyW']); return JSON.stringify({ pos: p.pos.toArray().map(v => +v.toFixed(1)), pier: P, boat: c.boat.pos, prompt: document.getElementById('prompt').textContent, mode: p.mode }); })); await shot('03-steg');
await run(() => { sim(1 / 60, ['KeyF']); sim(0.5); }); await shot('04-boot');
console.log(await run(() => { const c = __t.ctx; sim(1 / 60, ['KeyW']); sim(12); const a = c.boat.tel.speed; sim(0.02, ['KeyW']); sim(0.02, ['KeyW']); sim(20); return JSON.stringify({ rudern: a, gear: __t.gear, v: c.boat.tel.speed, twa: c.boat.tel.twa, heel: c.boat.tel.heel, pos: c.boat.pos, grounded: c.boat.tel.grounded }); })); await shot('05-segeln');
await run(() => { const c = __t.ctx; c.wind.mode = 'sturm'; __t.setGear(2); for (let i = 0; i < 6; i++) sim(5); }); await shot('06-sturm');
await run(() => { document.getElementById('pr').click(); __t.ctx.wind.mode = 'brise'; sim(1.5); }); await shot('07-rune');
console.log(await run(() => { const c = __t.ctx; sim(0.02, ['KeyF']); sim(3); const r = c.terrain.runes.filter(r => r.active).length; const e = c.world.enemySpawns[0]; c.player.respawn(e.x + 6, e.z + 6, Math.PI / 4); c.player.yaw = Math.PI / 4; sim(1.2); return r + ' ' + c.enemies.list.map(e => e.state + Math.round(e.pos.distanceTo(c.player.pos))).join(); })); await shot('08-gegner');
await run(() => { document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true })); }); await shot('09-karte');
await run(() => { document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true })); document.getElementById('pp').click(); document.getElementById('pt').click(); }); await shot('10-panel');
await b.close();
