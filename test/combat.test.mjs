import { execFileSync } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
const root = path.resolve(import.meta.dirname, '..'), out = path.join(mkdtempSync(path.join(tmpdir(), 'kampf-')), 'c.mjs');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, 'src/core/combat.js'), '--bundle', '--format=esm', '--platform=node', '--log-level=error', '--outfile=' + out]);
const { Guard, Defender, Foe, Posture, ParryChain, blockedDamage, sweepHit, attackPhase } = await import(out);
let n = 0; const T = (name, f) => { f(); n++; console.log('ok  ' + name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const L = { damage: 14, class: 'leicht' }, S = { damage: 27, class: 'schwer' }, U = { damage: 24, class: 'unblockbar' };
const after = (dt, hit, st = {}) => { const d = new Defender(); d.guard.press(1); return [d.receive(hit, { t: 1 + dt, ...st }), d]; };

T('Parry-Stufen an den Grenzen', () => {
  for (const [dt, r] of [[0, 'perfekt'], [.05, 'perfekt'], [.08, 'perfekt'], [.081, 'pariert'], [.25, 'pariert'], [.251, 'block'], [1, 'block']]) assert.equal(after(dt, L)[0].result, r, dt);
});
T('Perfekt taumelt sofort, normal nur Haltungsschaden, beide ohne Ausdauerkosten', () => {
  const [p] = after(.05, S), [q] = after(.2, S);
  assert.equal(p.foeStagger, true); assert.equal(p.damage, 0); assert.ok(p.stamina >= 0);
  assert.equal(q.foeStagger, false); assert.equal(q.foePosture, 27); assert.ok(q.stamina >= 0); assert.ok(q.damage > 0 && q.damage < 10);
  assert.equal(after(.2, L)[0].damage, 0);
});
T('Unblockbar: nur Perfekt-Parry oder Ausweichen', () => {
  assert.equal(after(.05, U)[0].result, 'perfekt');
  for (const dt of [.2, .6]) { const [r] = after(dt, U); assert.equal(r.result, 'treffer'); assert.equal(r.damage, 24); }
  assert.deepEqual([after(.6, U, { iframes: true })[0].result, after(.6, U, { iframes: true })[0].damage], ['ausgewichen', 0]);
});
T('Ins Leere pariert: 0,3 s Sperre, danach wieder frei', () => {
  const g = new Guard(); g.press(0); g.update(.3); assert.equal(g.locked(.5), true); assert.equal(g.locked(.56), false);
  g.release(.4); assert.equal(g.press(.45), false); assert.equal(g.grade(.46), 'block');
  g.release(.6); g.update(.7); assert.equal(g.press(.9), true); assert.equal(g.grade(.95), 'perfekt');
});
T('Zu früh losgelassen: Mindesthaltezeit, dann Sperre', () => {
  const g = new Guard(); g.press(0); g.release(.02); assert.equal(g.grade(.1), 'normal'); assert.equal(g.grade(.13), null);
  assert.equal(g.press(.2), false); assert.equal(g.grade(.21), 'block');
});
T('Spammen parierte nie, Timing schon', () => {
  let parries = 0;
  for (let off = 0; off < 40; off++) { const d = new Defender(); let t = 0; d.guard.press(0); while (t < 1 + off * .01) { t += .1; d.guard.release(t); t += .05; d.guard.press(t); } if (/perfekt|pariert/.test(d.receive(L, { t: t + .03 }).result)) parries++; }
  assert.equal(parries, 0);
});
T('Erfolgreicher Parry sperrt nicht', () => { const [, d] = after(.05, L); d.guard.release(1.13); d.guard.update(1.2); assert.equal(d.guard.press(1.25), true); });
T('Block: abnehmender Ertrag, kostet Ausdauer', () => {
  near(blockedDamage(14, 16), 196 / 64); assert.equal(blockedDamage(50, 16), 34);
  const [r] = after(1, L); near(r.damage, 196 / 64); assert.ok(r.stamina < 0);
  assert.equal(after(1, L, { stamina: 2 })[0].result, 'bruch');
});
T('Haltung bricht bei 40 % der Max-HP, voller Treffer, leert sich in 5 s', () => {
  const d = new Defender(100); assert.equal(d.posture.max, 40); d.guard.press(0);
  assert.equal(d.receive(S, { t: 1 }).result, 'block'); const r = d.receive(S, { t: 1.1 }); assert.equal(r.result, 'bruch'); assert.equal(r.damage, 27);
  assert.equal(d.broken(2), true); assert.equal(d.broken(2.4), false); assert.equal(d.guard.up, false);
  const p = new Posture(40); p.add(39.9); for (let i = 0; i < 300; i++) p.update(1 / 60); assert.ok(p.value < 1e-6);
});
T('Schild deckt nur vorn', () => { const [r] = after(.05, { ...L, angle: Math.PI }); assert.equal(r.result, 'treffer'); });
T('Kette: 3 Stapel, 3 s, bricht bei Treffer', () => {
  const c = new ParryChain(); for (let i = 0; i < 5; i++) c.add(i); assert.equal(c.count(4), 3); near(c.bonus(4), 1.75); assert.equal(c.count(7.1), 0);
  const [, d] = after(.05, L); assert.equal(d.chain.count(1.1), 1); d.receive(U, { t: 2 }); assert.equal(d.chain.count(2), 0);
});
T('Gegner: Taumeln ×2, Hinterhalt ×3, Haltungsbruch', () => {
  const w = { hp: 60, postureMax: 26, stagger: 2 }, h = { damage: 15, posture: 14, ambush: 3 };
  let f = new Foe(w); assert.equal(f.receive(h, 0, true).damage, 45);
  f = new Foe(w); assert.equal(f.receive(h, 0).damage, 15); assert.equal(f.receive(h, .5).broke, true); const r = f.receive(h, 1); assert.equal(r.damage, 30); assert.equal(r.kind, 'konter'); assert.equal(r.killed, true);
  f = new Foe(w); f.stagger(0); assert.equal(f.staggered(1.9), true); assert.equal(f.staggered(2.1), false);
});
T('Sweep trifft im Bogen und nur dort', () => {
  const hit = (tx, tz, p0 = 0, p1 = 1) => sweepHit(0, 0, 0, [-75, 75], p0, p1, 2.3, tx, tz, .4);
  assert.equal(hit(0, -2), true); assert.equal(hit(0, 2), false); assert.equal(hit(0, -3), false);
  assert.equal(hit(1.6, -1, 0, .3), false); assert.equal(hit(1.6, -1, .7, 1), true); assert.equal(hit(-1.6, -1, 0, .3), true);
  assert.equal(sweepHit(0, 0, Math.PI / 2, [-75, 75], 0, 1, 2.3, -2, 0), true); // Heading 90° blickt nach -x
});
T('Angriffsphasen', () => { const a = { startup: .2, active: .1, recovery: .2 }; assert.deepEqual([.1, .25, .4, .6].map(t => attackPhase(a, t)[0]), ['startup', 'active', 'recovery', 'ende']); });
console.log(`${n} Tests bestanden`);
