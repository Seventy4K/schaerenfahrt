// Zwei Spieler in verschiedenen Krakenhöhlen: Vermittler starten wie bei koop.mjs, dann node tools/koop-stellen.mjs <ordner>
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import assert from 'node:assert';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
let errors = 0; const wait = ms => new Promise(r => setTimeout(r, ms));
const open = async (n, hash = '') => {
  const c = await b.newContext({ viewport: { width: 960, height: 540 } }), p = await c.newPage(); p.on('pageerror', e => { errors++; console.log(n, 'FEHLER', e.stack.slice(0, 600)); }); p.on('console', m => m.type() === 'error' && console.log(n, 'Konsole', m.text().slice(0, 400)));
  await p.addInitScript(() => { window.__hold = true; window.__koopBroker = { host: '127.0.0.1', port: 9123, path: '/', secure: false, config: { iceServers: [] } }; });
  await p.goto('file://' + path.resolve('dist/index.html') + hash); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 90000 });
  // Echtzeit ohne Zeichnen: Takt alle 33 ms
  await p.evaluate(() => { const r = __t.renderer, real = r.render.bind(r); window.keys = new Set(); window.quiet = true; r.render = (...a) => { if (!window.quiet) real(...a); }; let last = performance.now(); setInterval(() => { const n = performance.now(); if (window.halted || !document.getElementById('load').hidden) { last = n; return; } for (const k of keys) { if (!__t.input.down.has(k)) __t.input.pressed.add(k); __t.input.down.add(k); } __t.tick(Math.min(0.05, (n - last) / 1000)); last = n; }, 33); window.press = k => { __t.input.pressed.add(k); __t.tick(1 / 60); }; }); return p;
};
const shot = async (p, n) => { await p.evaluate(() => { window.quiet = false; __t.tick(1 / 60); window.quiet = true; }); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 82, timeout: 120000 }); };
const until = async (p, f, what, ms = 25000, a) => { const t = Date.now(); while (!(await p.evaluate(f, a))) { if (Date.now() - t > ms) { console.log('Stand:', await p.evaluate(() => ({ s: __t.coop.status, tr: __t.coop.room?.trouble, m: __t.coop.list.length }))); throw new Error('Zeit um: ' + what); } await wait(80); } console.log('ok:', what, Date.now() - t, 'ms'); };
const A = await open('A'); await A.evaluate(() => { document.getElementById('seed').value = 'Koopholm-7'; return document.getElementById('seed').onchange(); });
await A.click('#coop summary'); await A.fill('#coopName', 'Runa'); await A.click('#coopHost'); await A.click('#go'); const code = await A.evaluate(() => __t.coop.code); console.log('Code', code);
await A.evaluate(() => { const c = __t.ctx, T = c.terrain, o = T.objs.find(o => o.type === 'fichte'); T.fell(o, 1, 0); window.treeId = o.id; T.runes[0].active = true; c.day = 0.45; }); const tree = await A.evaluate(() => treeId);
const B = await open('B', '#koop-' + code); assert(await B.evaluate(() => document.getElementById('coop').open && document.getElementById('coopIn').value.length === 5), 'Link füllt den Code'); await shot(B, '0-menue');
const own = await B.evaluate(() => { __t.begin(); __t.ctx.player.wood = 77; __t.saveGame(); return __t.store.save.seed; }); await B.evaluate(() => { document.getElementById('menu').hidden = false; });
await B.fill('#coopName', 'Kalle'); await B.click('#coopJoin'); await until(B, () => __t.coop.ready, 'B ist beigetreten', 60000); await shot(B, '1-beigetreten'); await B.click('#go');
await wait(1500); const down = i => { const c = __t.ctx, k = c.cave, L = c.seaMonsters.lairs; k.seen = new Set(L.filter((_, j) => j !== i)); if (!__t.begun) __t.begin(); k.jump(); };
await A.evaluate(down, 0); await B.evaluate(down, 1); for (const p of [A, B]) await until(p, () => __t.ctx.cave.state === 'boot', 'unten', 60000); await wait(2000);
const look = p => p.evaluate(() => { const c = __t.ctx, k = c.cave, m = __t.coop.list[0]; return { seed: k.seed, stelle: c.seaMonsters.lairs.indexOf(k.lair), mate: [m?.fig?.pos.x, m?.fig?.pos.z].map(v => Math.round(v)), lairs: c.seaMonsters.lairs.map(l => [Math.round(l.x), Math.round(l.z)]) }; });
const a = await look(A), z = await look(B); console.log(JSON.stringify([a, z])); const near = (m, l) => Math.hypot(m[0] - l[0], m[1] - l[1]) < 5; assert(a.seed !== z.seed && near(a.mate, a.lairs[1]) && near(z.mate, z.lairs[0]), 'jeder an seiner Stelle');
await A.evaluate(() => __t.ctx.cave.abort()); await wait(1500); const back = await look(B); assert(!near(back.mate, back.lairs[0]), 'wieder oben'); assert.equal(errors, 0); console.log('gut'); await b.close();
