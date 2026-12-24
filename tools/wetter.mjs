// Sichtprüfung Wetter: node tools/wetter.mjs <ordner> [namen,…]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const out = process.argv[2], only = process.argv[3]?.split(','); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1120, height: 630 } }); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 400))); p.on('pageerror', e => console.log('FEHLER', e.stack.slice(0, 500)));
await p.addInitScript(() => { window.__hold = true; }); await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
await p.evaluate(() => {
  const r = __t.renderer, real = r.render.bind(r); window.sim = (s, keys = [], stop) => { keys.forEach(k => { if (!__t.input.down.has(k)) __t.input.pressed.add(k); }); r.render = () => {}; for (let i = 0; i < s * 60; i++) { keys.forEach(k => __t.input.down.add(k)); __t.tick(1 / 60); if (stop?.()) break; } r.render = real; keys.forEach(k => __t.input.down.delete(k)); };
  // offene See suchen und dort ein Wetter fertig eingeschwungen aufsetzen
  window.setup = (mode, gear, rel, day = 0.45) => { const c = __t.ctx, w = c.world; let best = null; for (let x = -640; x <= 640; x += 80) for (let z = -640; z <= 640; z += 80) { let m = 0; for (let k = 0; k < 12; k++) for (const d of [0, 40, 90, 140]) m = Math.max(m, w.heightAt(x + Math.cos(k) * d, z + Math.sin(k) * d) + 20); if (!best || m < best.m) best = { x, z, m }; }
    if (c.player.mode !== 'boot') __t.board(); c.day = day; c.wind.mode = mode; c.wind.update(c.time, 0); c.wind.settle(); const h = Math.atan2(Math.cos(c.wind.dir), Math.sin(c.wind.dir)) + rel * Math.PI / 180; c.boat.place(best.x, best.z, h); c.boat.capsized = false; __t.setGear(gear); c.player.yaw = h + 0.5; c.player.pitch = -0.16; c.hold = h; };
  window.steer = (s, stop) => { const c = __t.ctx, b = c.boat; for (let i = 0; i < s * 10; i++) { const e = Math.atan2(Math.sin(b.heading() - c.hold), Math.cos(b.heading() - c.hold)) * 3 + b.w[1] * 2; sim(0.1, e > 0.25 ? ['KeyD'] : e < -0.25 ? ['KeyA'] : [], stop); if (stop?.()) return true; } return false; };
});
const T = {
  heiter: () => { setup('heiter', 3, 100); steer(8); }, regen: () => { setup('regen', 3, 90); steer(10); }, sturm: () => { setup('sturm', 2, 120); steer(12); }, unwetter: () => { setup('unwetter', 2, 150); steer(10); },
  blitz: () => { setup('unwetter', 2, 170); steer(4); const c = __t.ctx; sim(90, [], () => { const s = c.storm; if (s.bolt.visible && s.flash > 0.4) return true; }); const s = c.storm, g = s.bolt.geometry.attributes.position.array; c.player.yaw = Math.atan2(-(g[0] - c.player.pos.x), -(g[2] - c.player.pos.z)); c.player.pitch = 0.05; __t.input.mdx = 0; },
  brecher: () => { setup('unwetter', 1, 90); const c = __t.ctx; let n = 0; const o = c.boatView.splash.bind(c.boatView); c.boatView.splash = (...a) => { n = 1; o(...a); }; steer(60, () => n && ++n > 14); c.boatView.splash = o; },
  gekentert: () => { setup('unwetter', 3, 90); const b = __t.ctx.boat; steer(90, () => b.capsized); sim(1.2); }, aufgerichtet: () => { setup('sturm', 1, 180); const b = __t.ctx.boat; steer(3); b.water = 330; steer(1); __t.ctx.player.pitch = -0.7; },
  bugwelle: () => { setup('brise', 1, 100); steer(3); const c = __t.ctx, b = c.boat, dx = -Math.sin(c.hold), dz = -Math.cos(c.hold); c.ocean.setPackets([{ x: b.pos[0] - dx * 6 - dz * 4, z: b.pos[2] - dz * 6 + dx * 4, dx, dz, v: 6, amp: 1.3, len: 13, long: 10, wide: 12, curve: 0.8, flow: 1 }]); c.player.pitch = -0.45; },
  nacht: () => { setup('unwetter', 2, 150, 0.95); steer(6); }, land: () => { const c = __t.ctx; __t.leaveBoat(); document.getElementById('ps').click(); c.day = 0.45; c.wind.mode = 'unwetter'; c.wind.update(c.time, 0); c.wind.settle(); sim(3); },
};
await p.evaluate(() => { __t.begin(); });
for (const [n, f] of Object.entries(T)) { if (only && !only.includes(n)) continue; await p.evaluate(`(${f})()`); await p.evaluate(() => __t.tick(1 / 60)); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80, timeout: 120000 });
  console.log(n, await p.evaluate(() => { const c = __t.ctx, t = c.boat.tel; return JSON.stringify({ v: +t.speed.toFixed(1), heel: +t.heel.toFixed(0), wasser: c.boat.water | 0, hs: +c.wind.sea.toFixed(1), wind: +t.tw.toFixed(1), blitz: +c.storm.flash.toFixed(2), gekentert: c.boat.capsized, fig: c.player.mode }); })); }
await b.close();
