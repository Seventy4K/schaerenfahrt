// Kampfklänge im echten Spiel auslösen und mitschreiben: node tools/kampfklang.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import assert from 'node:assert/strict';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } }), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { window.__hold = true; });
await p.goto('file://' + path.resolve('dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const r = await p.evaluate(async () => {
  const c = __t.ctx, A = c.audio, P = c.player, R = __t.renderer; R.render = () => {}; let k = 0; c.fx.now = () => k; const tick = () => { k += 1000 / 60; __t.tick(1 / 60); };
  A.unlock(); __t.begin(); c.paused = false; for (let i = 0; i < 100 && A.ac.state !== 'running'; i++) await new Promise(f => setTimeout(f, 50));
  const log = [], play = A.hits.play.bind(A.hits); A.hits.play = (n, d, o) => { log.push([n, o.chain, !!o.big, A.ac.currentTime]); play(n, d, o); };
  const an = A.ac.createAnalyser(); an.fftSize = 32768; A.hits.gain.connect(an); const f = new Float32Array(32768), peak = async () => { await new Promise(f => setTimeout(f, 120)); an.getFloatTimeDomainData(f); return Math.max(...f.map(Math.abs)); };
  const s = c.world.start; P.respawn(s.x, s.z, 0); for (let i = 0; i < 60; i++) tick();
  const G = P.def.guard, hit = (wait, cls = 'leicht') => { P.hp = P.maxHp; P.stamina = P.maxStamina; G.press(P.t); P.t += wait; const h = P.heading; return P.damage(8, { class: cls, from: { x: P.pos.x - Math.sin(h) * 2, z: P.pos.z - Math.cos(h) * 2 } })?.result; };
  const res = []; for (const w of [0.02, 0.02, 0.02, 0.15, 0.6]) { res.push(hit(w)); res.push(+(await peak()).toFixed(2)); G.release(P.t); P.t += 0.8; G.update(P.t); }
  document.getElementById('pe').click(); for (let i = 0; i < 5; i++) tick(); const e = c.enemies.list.at(-1), foe = []; for (let i = 0; i < 9 && !e.dead; i++) { const q = e.takeHit({ damage: 12, posture: 14, ambush: 1.5, dir: { x: 0, z: 1 } }); foe.push([q.kind, q.broke, q.killed, log.at(-1)[2]]); for (let j = 0; j < 40; j++) tick(); }
  return { state: A.ac.state, res, foe, log };
});
console.log(JSON.stringify(r)); console.log('Seitenfehler', errs); await b.close();
const n = r.log.map(l => l[0]); assert.equal(errs.length, 0); assert(['perfekt', 'parry', 'block', 'treffer'].every(x => n.includes(x)), n.join()); assert.deepEqual(r.log.slice(0, 3).map(l => l[1]), [1, 2, 3]); assert(r.foe.every(([k, broke, dead, big]) => big === (k !== 'treffer' || dead || broke))); console.log('ok');
