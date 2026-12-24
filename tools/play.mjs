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
const J = f => run(f).then(x => console.log(JSON.stringify(x)));
if (process.argv[3] === 'fahrt') {
  await run(() => __t.begin()); await shot('a0-start');
  await J(() => { const c = __t.ctx, w = c.world, b = c.boat, r = w.runes.map(r => [Math.hypot(r.x - w.start.x, r.z - w.start.z), r]).sort((a, b) => a[0] - b[0])[0][1];
    const S = 12, n = 128, id = (i, j) => j * n + i, deep = (i, j) => { const x = (i - 64) * S, z = (j - 64) * S; let m = -99; for (const [a, q] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]]) m = Math.max(m, w.heightAt(x + a, z + q)); return m < -2; };
    const ci = v => Math.round(v / S) + 64, prev = new Int32Array(n * n).fill(-1), q = []; let gi = -1, gd = 1e9;
    let si = ci(b.pos[0]), sj = ci(b.pos[2]), best = 1e9; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (deep(i, j)) { const d = Math.hypot(i - ci(b.pos[0]), j - ci(b.pos[2])); if (d < best) { best = d; si = i; sj = j; } }
    prev[id(si, sj)] = id(si, sj); q.push([si, sj]); for (let k = 0; k < q.length; k++) { const [i, j] = q[k], d = Math.hypot((i - 64) * S - r.x, (j - 64) * S - r.z); if (d < gd) { gd = d; gi = id(i, j); } for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = i + a, y = j + e; if (x > 0 && y > 0 && x < n && y < n && prev[id(x, y)] < 0 && deep(x, y)) { prev[id(x, y)] = id(i, j); q.push([x, y]); } } }
    const path = []; for (let k = gi; prev[k] !== k; k = prev[k]) path.unshift([(k % n - 64) * S, ((k / n | 0) - 64) * S]);
    __t.board(); let t = 0, k = 0, stuck = 0, maxHeel = 0, tack = 1; const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    while (k < path.length && t < 900) { const dx = path[k][0] - b.pos[0], dz = path[k][1] - b.pos[2]; if (Math.hypot(dx, dz) < 16) { k++; continue; }
      const want = Math.atan2(-dx, -dz), upw = Math.atan2(b.tel.wind[0], b.tel.wind[1]) , off = wrap(want - upw); // Bugrichtung gegen den Wind = atan2(wx, wz)
      const g = Math.abs(off) < 0.75 ? 1 : 3; if (__t.gear !== g) __t.setGear(g); const err = wrap(b.heading() - want); sim(0.1, Math.abs(err) < 0.06 ? [] : [err > 0 ? 'KeyD' : 'KeyA']); t += 0.1; maxHeel = Math.max(maxHeel, Math.abs(b.tel.heel)); if (Math.abs(b.tel.speed) < 0.3) stuck += 0.1; if (b.capsized) return 'gekentert'; if (Math.floor(t) % 40 === 0) c.fx.hitScale; }
    window.R = r; return { rune: r.name, wegpunkte: path.length, k, sekunden: Math.round(t), stuck: +stuck.toFixed(1), maxHeel: Math.round(maxHeel), restZurRune: Math.round(Math.hypot(b.pos[0] - r.x, b.pos[2] - r.z)) }; });
  await shot('a1-ankunft');
  await J(() => { const c = __t.ctx, p = c.player, b = c.boat; sim(0.02, ['KeyF']); __t.setGear(0); let t = 0; if (p.mode === 'boot') { sim(6); sim(0.02, ['KeyF']); } const m0 = p.mode; while (t < 120 && Math.hypot(p.pos.x - R.x, p.pos.z - R.z) > 2.6) { p.yaw = Math.atan2(-(R.x - p.pos.x), -(R.z - p.pos.z)); sim(0.2, ['KeyW']); t += 0.2; } return { nachAusstieg: m0, mode: p.mode, t, hp: p.hp, d: Math.hypot(p.pos.x - R.x, p.pos.z - R.z), prompt: document.getElementById('prompt').textContent }; });
  await shot('a2-rune');
} else {
  // echte Eingaben: Klick, Tasten, Maus
  await run(() => { window.__hold = false; }); await p.click('#go'); await p.waitForTimeout(1500); await J(() => ({ lock: !!document.pointerLockElement, hud: !document.getElementById('hud').hidden, menu: document.getElementById('menu').hidden, fps: __t.ctx.fps }));
  const z0 = await run(() => __t.ctx.player.pos.toArray()); await p.keyboard.down('KeyW'); await p.waitForTimeout(1500); await p.keyboard.up('KeyW'); await J(z0 => __t.ctx.player.pos.toArray()); console.log('vorher', JSON.stringify(z0));
  await p.mouse.move(640, 360); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up(); await p.keyboard.press('KeyM'); await p.waitForTimeout(700); await J(() => ({ karte: !document.getElementById('map').hidden, menu: document.getElementById('menu').hidden })); await p.keyboard.press('KeyM'); await p.waitForTimeout(500);
  await J(() => ({ karte: !document.getElementById('map').hidden, menuZu: document.getElementById('menu').hidden, lock: !!document.pointerLockElement })); await run(() => { window.__hold = true; __t.begin(); __t.ctx.paused = false; let k = 0; __t.ctx.fx.now = () => k += 16.7 / 3; });
  // Baum fällen, Feuer
  await J(() => { const c = __t.ctx, p = c.player, o = c.world.objects.find(o => (o.type === 'laubbaum' || o.type === 'birke') && Math.hypot(o.x, o.z) < 600); p.respawn(o.x, o.z + 1.6, 0); p.yaw = 0; for (let i = 0; i < 6; i++) { __t.input.clicked.left = true; __t.tick(1 / 60); sim(0.7); } sim(3); return { holz: p.wood }; }); await shot('b1-baum');
  await run(() => { const c = __t.ctx; c.player.wood = 8; const s = c.world.start; c.player.respawn(s.x, s.z, 1); c.day = 0.8; sim(0.02, ['KeyB']); sim(2); c.player.yaw += 0.6; sim(0.3); }); await shot('b2-feuer');
  // Kampf
  await J(() => { const c = __t.ctx, p = c.player; c.day = 0.4; p.yaw = p.heading; document.getElementById('pe').click(); const e = c.enemies.list.at(-1); let par = 0, log = {}; for (let t = 0; t < 40 * 60 && !e.dead && p.hp > 0; t++) { p.yaw = Math.atan2(-(e.pos.x - p.pos.x), -(e.pos.z - p.pos.z)); const d = e.pos.distanceTo(p.pos); log[e.state] = (log[e.state] || 0) + 1; if (d < 2.4 && t % 45 === 0) __t.input.clicked.left = true; if (d > 2.4) sim(1 / 60, ['KeyW']); else sim(1 / 60); if (t === 200) window.mid = 1; } return { tot: e.dead, hp: p.hp, log }; });
  await run(() => { document.getElementById('pe').click(); sim(2.6); }); await shot('b3-kampf');
  // Kentern und Aufrichten
  await J(() => { const c = __t.ctx, b = c.boat, war = c.paused; __t.begin(); c.paused = false; document.getElementById('ps').click(); __t.board(); b.place(5 - c.world.edge, 0, 0); c.wind.manualDir = 0; c.wind.manualSpeed = 16; b.autoTrim = false; b.sheet = 20; sim(8); b.place(5 - c.world.edge, 0, 0); __t.setGear(3); let t = 0; while (!b.capsized && t < 40) { sim(0.25); t += 0.25; } return { gang: __t.gear, stufe: b.stage, schot: b.sheet, crew: b.crew, mode: c.player.mode, pos: b.pos.map(Math.round), wind: b.tel.tw, twa: b.tel.twa, v: b.tel.speed, land: c.terrain.groundAt(b.pos[0], b.pos[2]), menueWarOffen: war, gekentert: b.capsized, t, heel: b.tel.heel }; }); await run(() => sim(3)); await shot('b4-gekentert');
  await J(() => { const c = __t.ctx, b = c.boat; let t = 0; while (b.capsized && t < 12) { sim(0.25, ['KeyF']); t += 0.25; } sim(1); return { aufgerichtet: !b.capsized, t, mode: c.player.mode }; }); await shot('b5-aufgerichtet');
  await J(() => { const c = __t.ctx; c.wind.manualSpeed = 5; const s = c.world.start; __t.leaveBoat(); sim(1); const m = c.player.mode; c.player.respawn(s.x, s.z, 0); sim(0.02, ['KeyH']); sim(1); return { imWasser: m, bootDist: Math.hypot(c.boat.pos[0] - s.x, c.boat.pos[2] - s.z) }; });
  // Seedwechsel und Grafik
  await run(() => { __t.ctx.player.food = 5; }); await p.evaluate(async () => { const q = document.getElementById('qual'); q.value = 'niedrig'; await q.onchange({ target: q }); }); await J(() => ({ q: __t.ctx.quality, beeren: __t.ctx.player.food, menu: !document.getElementById('menu').hidden }));
  await p.fill('#seed', 'Torfsund-7'); await run(() => { window.__hold = false; }); await p.click('#go'); await p.waitForTimeout(6000); await J(() => ({ seed: __t.ctx.world.seed, hud: !document.getElementById('hud').hidden, beeren: __t.ctx.player.food })); await run(() => { window.__hold = true; }); await shot('b6-neueWelt');
}

await b.close();
