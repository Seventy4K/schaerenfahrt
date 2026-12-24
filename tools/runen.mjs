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
// Vom Ufer zu jedem Runenstein laufen (kürzester begehbarer Weg)
await J(() => { const c = __t.ctx, w = c.world, p = c.player, N = w.N, s = w.cell, H = (i, j) => w.heightAt(-w.half + i * s, -w.half + j * s), out = []; c.enemies.spawns.forEach(e => e.dead = true);
  for (const r of w.runes) { const id = (i, j) => j * N + i, a = Math.round((r.x + w.half) / s), b = Math.round((r.z + w.half) / s), prev = new Map([[id(a, b), -1]]), q = [[a, b]]; let end = -1; for (let k = 0; k < q.length && end < 0; k++) { const [i, j] = q[k], h = H(i, j); if (h < 0.4) { end = id(i, j); break; } for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const m = id(i + x, j + y); if (prev.has(m) || Math.abs(H(i + x, j + y) - h) > 0.7 * s) continue; prev.set(m, id(i, j)); q.push([i + x, j + y]); } }
    if (end < 0) { out.push(r.name + ' kein Weg'); continue; } const P = []; for (let k = end; k >= 0; k = prev.get(k)) P.push([-w.half + (k % N) * s, -w.half + (k / N | 0) * s]); p.respawn(P[0][0], P[0][1], 0); let k = 1, n = 0; while (Math.hypot(r.x - p.pos.x, r.z - p.pos.z) > 3 && n < 5400) { while (k < P.length - 1 && Math.hypot(P[k][0] - p.pos.x, P[k][1] - p.pos.z) < 1.5) k++; p.yaw = Math.atan2(-(P[k][0] - p.pos.x), -(P[k][1] - p.pos.z)); __t.input.down.add('KeyW'); sim(1 / 60); n++; } __t.input.down.delete('KeyW'); out.push([r.name, 'Weg ' + Math.round(P.length * s) + ' m', Math.round(n / 60) + ' s', n < 5400 ? 'da' : 'hängt ' + k + '/' + P.length]); } return out; });
await b.close();
