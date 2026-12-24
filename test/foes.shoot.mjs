// Bilder und Kampfproben der neuen Landgegner: node test/foes.shoot.mjs <Ordner>
import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2] || '/tmp/arten'), want = process.argv[3]?.split(','); fs.mkdirSync(out, { recursive: true });
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), js = path.join(out, 'scene.js');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, 'test/combat.scene.js'), '--bundle', '--format=iife', '--log-level=error', '--outfile=' + js]);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), p = await b.newPage(); p.on('pageerror', e => { console.log('FEHLER', e.stack || e.message); process.exitCode = 1; }); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|404|ReadPixels/i.test(m.text())) console.log(m.type(), m.text().slice(0, 600)); });
await p.setContent('<!doctype html><body></body>'); await p.addScriptTag({ path: js });
for (const type of ['klippenkrabbe', 'fahlwolf', 'felsling', 'urwurz']) {
  if (want && !want.includes(type)) continue;
  const d = await p.evaluate(type => {
    const r = [], D = { klippenkrabbe: 4, fahlwolf: 3.8, felsling: 5.8, urwurz: 7 }[type], big = D > 5, S = (n, a, d = D, e = ctx.enemies.list[0]) => { view(a, d, big ? 2.2 : 1.4, big ? 1.2 : 0.55, e.pos); r.push(shot(n)); };
    setup(400, 360, { spawns: [{ x: 0, z: -4, type }] }); run(0.1); let e = ctx.enemies.list[0]; e.think = () => {}; e.heading = Math.PI; run(1); S('vorn', 0.1); S('schräg', 0.75); S('Seite', Math.PI / 2); S('hinten', Math.PI - 0.5);
    e.think = dt => { e.st += dt; e.move(type === 'klippenkrabbe' ? 1 : 0, type === 'klippenkrabbe' ? 0 : 1, e.d.speed, dt, Math.PI); }; e.pos.z = -14; e.home.z = -14; for (let i = 0; i < 4; i++) { run(i ? 0.09 : 0.8); S('Lauf ' + i, Math.PI / 2 - 0.4); }
    for (const id of e.d.attacks.map(a => a.id)) { setup(400, 360, { spawns: [{ x: 0, z: id === 'sprung' ? -5 : id === 'brocken' ? -8 : -2.4, type }] }); run(0.1); e = ctx.enemies.list[0]; e.heading = Math.PI; ctx.player.damage = () => null; const A = e.d.attacks.find(a => a.id === id); e.attack = { a: A, t: 0, left: A.shots }; e.set('angriff'); e.think = dt => { e.st += dt; const x = ctx.player.pos.x - e.pos.x, z = ctx.player.pos.z - e.pos.z; if (e.attack) e.strike(dt, x, z, Math.hypot(x, z), Math.atan2(-x, -z)); e.pause = 9; }; run(A.startup * 0.5); S(id + ' 0.5', 0.8); run(A.startup * 0.42); S(id + ' 0.92', 0.8); run(A.startup * 0.08 + A.active * 0.6); S(id + ' aktiv', 0.8); run(0.2); S(id + ' danach', 0.8); }
    setup(400, 360, { spawns: [{ x: 0, z: -3, type }] }); run(0.1); e = ctx.enemies.list[0]; e.heading = Math.PI; e.stagger(); run(0.8); S('Taumeln', 0.7); e.takeHit({ damage: 999, dir: { x: 0, z: -1 } }); run(0.15); S('Tod', 0.7); return sheet(r, 4);
  }, type); fs.writeFileSync(`${out}/${type}.png`, Buffer.from(d.split(',')[1], 'base64')); console.log(type, 'ok');
}
// Kampfprobe (einzeln: node test/foes.shoot.mjs <ordner> kampf,fahlwolf): steht nur da / blockt / läuft weg
if (!want || want[0] === 'kampf') for (const type of want?.slice(1) || ['wurzling', 'klippenkrabbe', 'fahlwolf', 'felsling', 'urwurz']) for (const mode of ['steht', 'rollt', 'pariert']) console.log(type, mode, JSON.stringify(await p.evaluate(([type, mode]) => {
  setup(64, 64, { spawns: [{ x: 0, z: -10, type }] }); run(0.1); const e = ctx.enemies.list[0], P = ctx.player, res = {}; e.heading = Math.PI; let drops = 0; ctx.loot = { drop: () => drops++, beforeSwing() {} }; const dmg = P.damage.bind(P); P.damage = (a, o) => { const r = dmg(a, o); if (r) res[r.result] = (res[r.result] || 0) + 1; return r; }; let t = 0, cool = 0;
  while (t < 40 && !e.dead) { step(); t += 1 / 60; if (P.mode === 'tot') break; const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, d = Math.hypot(dx, dz), I = ctx.input; P.yaw = Math.atan2(-dx, -dz); const A = e.attack, left = A && e.state === 'angriff' ? A.a.startup - A.t : 9; cool -= 1 / 60; I.buttons.right = false;
    if (mode === 'pariert') { const hitIn = A?.a.id === 'sprung' ? left + Math.max(0, d - 1.1) / 11.5 : left + (A ? A.a.active * 0.5 : 0); if (hitIn < 0.05 && hitIn > -0.1) I.buttons.right = true; }
    if (mode === 'rollt' && left < 0.1 && left > -0.1 && cool < 0) { I.pressed.add('KeyC'); I.down.add('KeyA'); cool = 0.7; } else if (cool < 0.3) I.down.clear();
    if (mode !== 'steht' && d < 2.4 && (!A || A.t > A.a.startup + A.a.active) && !I.buttons.right && !P.atk) I.clicked.left = true; }
  return { sek: +t.toFixed(1), leben: Math.round(P.hp), gegner: Math.round(e.foe.hp), drops, ...res };
}, [type, mode])));
await b.close();
