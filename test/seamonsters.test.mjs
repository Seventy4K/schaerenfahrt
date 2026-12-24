// Prüft Verteilung, Ausweichbarkeit und Kentern der Wasserkreaturen mit der echten Bootsphysik: node test/seamonsters.test.mjs [Fahrten]
import { execFileSync } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
{ let z = 20261224; Math.random = () => { z = z + 0x6d2b79f5 | 0; let t = Math.imul(z ^ z >>> 15, 1 | z); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; } // fester Zufall: jeder Lauf ergibt dasselbe
const root = path.resolve(import.meta.dirname, '..'), dir = mkdtempSync(path.join(tmpdir(), 'kreaturen-')), entry = path.join(dir, 'e.js'), out = path.join(dir, 'c.mjs'), N = +process.argv[2] || 24;
writeFileSync(entry, ['worldgen', 'sealife', 'seamonsters', 'boat', 'ocean', 'foes'].map(m => `export * from ${JSON.stringify(path.join(root, 'src/core', m + '.js'))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=esm', '--platform=node', '--log-level=error', '--outfile=' + out]); const M = await import(out);
for (const seed of ['Nebelholm-12', 'test', 'Salzvik-40']) {
  const w = M.generateWorld(seed), L = new M.SeaLayout(w), S = new M.SeaMonsters(L), S2 = new M.SeaMonsters(L), s = w.boatSpot; assert.deepEqual(S.lairs, S2.lairs);
  for (const o of [...S.lairs, ...S.fields]) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 125); for (const f of S.fields) for (const j of f.jelly) assert.ok(w.heightAt(j.hx, j.hz) < -2); { const J = S.fields.flatMap(f => f.jelly); for (const a of J) for (const b of J) if (a !== b) assert.ok(Math.hypot(a.hx - b.hx, a.hz - b.hz) > 20, 'Quallen zu dicht für ein Boot'); }
  const foes = M.assignFoes(w), n = {}; for (const f of foes) { n[f.type] = (n[f.type] || 0) + 1; const d = Math.hypot(f.x - w.start.x, f.z - w.start.z); assert.ok(d > 130, 'Gegner am Start'); if (d < 260) assert.ok(['wurzling', 'dornspucker', 'klippenkrabbe'].includes(f.type)); }
  for (const a of foes) for (const b of foes) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 38, 'zu eng'); assert.deepEqual(foes, M.assignFoes(w));
  console.log(seed, 'Fangarme', S.lairs.length, 'Quallenfelder', S.fields.length, 'Quallen', S.fields.reduce((a, f) => a + f.jelly.length, 0), JSON.stringify(n)); assert.ok(S.lairs.length >= 2 && S.fields.length >= 3);
}
// Offenes Meer, echte Bootsphysik. pilot: 'gerade' hält Kurs, 'weicht' reagiert erst auf die Ankündigung
const fake = { seed: 'x', half: 700, heightAt: () => -30, boatSpot: { x: 600, z: 600 }, runes: [], start: { x: 600, z: 600 } };
function run(kind, pilot, wind, sea) {
  const ocean = new M.Ocean(() => -30); ocean.setSea(sea, 0, 1); const b = new M.Boat({ ocean, heightAt: () => -30, windAt: (x, z, o) => (o.x = 0, o.z = wind, o.speed = wind, o) }), S = new M.SeaMonsters({ world: fake, sea: [], solidNear: () => null }); b.place(0, 0, Math.PI / 2 + 0.4); b.stage = wind > 11 ? 1 : 2;
  const res = { v: 0, hits: 0, cap: 0, tries: 0 }; let t = 0, goal = Math.PI / 2 + 0.4, swerve = 0; const dt = 1 / 60; const env = { boat: b, sailing: true, storm: wind > 11 ? 1 : 0 }; for (; t < 9; t += dt) b.step(dt, t); 
  if (kind === 'fangarme') S.lairs.push({ x: b.pos[0] - 30, z: b.pos[2], rest: 0, left: 9, next: 2, awake: false }); else S.call(kind, b); res.v = b.tel.speed; const end = t + (kind === 'fangarme' ? 22 : 75);
  for (; t < end; t += dt) {
    const H = S.hunter; if (kind !== 'fangarme' && !H) break; if (S.lairs[0]) { S.lairs[0].x = b.pos[0]; S.lairs[0].z = b.pos[2]; }
    let g = goal; if (pilot === 'weicht') { swerve -= dt; for (const e of S.events) if (e.type === 'warnt') { swerve = kind === 'fangarme' ? 3.0 : kind === 'seeschlange' ? 7 : 3.6; res.side = kind === 'fangarme' ? (Math.random() < 0.5 ? 1 : -1) : 0; res.tx = e.x; res.tz = e.z; }
      if (swerve > 0) { if (res.side) g = b.heading() + res.side * 0.9; else if (H) { const d = Math.atan2(Math.sin(H.h - b.heading()), Math.cos(H.h - b.heading())); g = Math.abs(d) < Math.PI / 2 ? H.h : H.h + Math.PI; /* parallel zur Angriffslinie drehen */ } } }
    for (const e of S.drain()) { if (e.type === 'warnt') res.tries++; if (e.type === 'treffer') { res.hits++; res.dmg = (res.dmg || 0) + e.damage; } }
    const er = Math.atan2(Math.sin(b.heading() - g), Math.cos(b.heading() - g)); b.steer = Math.max(-1, Math.min(1, er * 3 + b.w[1] * 1.5)); S.update(dt, env); b.step(dt, t); assert.ok(Number.isFinite(b.pos[0])); if (b.capsized) { res.cap = 1; break; }
    assert.doesNotThrow(() => JSON.stringify(S.snapshot())); 
  } return res;
}
// Rammfisch: nach dem Einrasten bleibt das Ziel stehen und der Stoß kommt react Sekunden später dort an
{ const S = new M.SeaMonsters({ world: fake, sea: [], solidNear: () => null }), b = { pos: [0, 0, 0], vel: [0, 0, -9], w: [0, 0, 0], tel: { speed: 9 }, heading: () => 0 }, R = M.monsterData.rammfisch; S.wait = S.giantWait = 1e9; S.call('rammfisch', b); let at = -1, aim, near = 1e9, when = 0;
  for (let t = 0; t < 40 && S.hunter?.state !== 'vorbei'; t += 1 / 60) { b.pos[2] -= (at < 0 ? 9 : 0) / 60; S.update(1 / 60, { boat: b, sailing: at < 0 }); const H = S.hunter; if (at < 0 && H.state === 'fest') { at = t; aim = [...H.aim]; b.vel[2] = 0; S.target = () => b; } if (at >= 0 && H.aim) { assert.deepEqual(H.aim, aim); const d = Math.hypot(H.x - aim[0], H.z - aim[1]); if (d < near) { near = d; when = t - at; } } }
  console.log('Rammfisch: Zeit vom Einrasten bis zum Stoß', when.toFixed(1), 's'); assert.ok(near < 1 && Math.abs(when - R.react) < 0.3); }
const T = {}; for (const [wn, wind, sea] of [['ruhig', 6, 0.4], ['Sturm', 13, 1.8]]) for (const kind of ['rammfisch', 'seeschlange', 'fangarme']) for (const pilot of ['gerade', 'weicht']) { let v = 0, h = 0, c = 0, n = 0, d = 0; for (let i = 0; i < N; i++) { const r = run(kind, pilot, wind, sea); v += r.v; h += r.hits; c += r.cap; n += r.tries; d += r.dmg || 0; } T[[wn, kind, pilot]] = [h / n, c / N]; console.log(wn, kind, pilot, `Treffer je Angriff ${(h / n * 100).toFixed(0)} %`, `Kentern je Begegnung ${(c / N * 100).toFixed(0)} %`, `Tempo ${(v / N).toFixed(1)}`, `Schaden ${(d / N).toFixed(0)}`); }
for (const k of ['rammfisch', 'seeschlange', 'fangarme']) { assert.ok(T[['ruhig', k, 'gerade']][0] > 0.5, k + ' zu harmlos'); assert.ok(T[['ruhig', k, 'weicht']][0] < (k === 'fangarme' ? 0.8 : 0.6) * T[['ruhig', k, 'gerade']][0], k + ' nicht ausweichbar'); assert.equal(T[['ruhig', k, 'gerade']][1], 0, k + ' kentert bei ruhigem Wetter'); }
// Großtiere mit breiter Welle. pilot: 'gerade' hält Kurs, 'reitet' lenkt vor einen Kamm und bleibt dort, 'gasse' fährt durch die ruhige Lücke
function trip(kind, from, pilot, o = {}) {
  const { sea = 0.4, wind = 6, ship = 0, seed = 1, on = true, stage = 2 } = o, ocean = new M.Ocean(() => -30); ocean.setSea(sea, 0, 1); const b = new M.Boat({ ocean, heightAt: () => -30, windAt: (x, z, q) => (q.x = 0, q.z = wind, q.speed = wind, q) }, ship); const S = new M.SeaMonsters({ world: fake, sea: [], solidNear: () => null }), h0 = Math.PI / 2 + 0.4, dt = 1 / 60;
  let t = seed * 3.7, h = h0; S.wait = S.giantWait = 1e9; b.place(0, 0, h); b.stage = stage; b.row = stage ? 0 : 1; const start = t + 12, res = { ride: 0, hi: -9, lo: 9, heel: 0, way: 0, cap: 0, base: 0, t: 0 }, env = { boat: b, sailing: true, storm: 0 };
  let n = 0, base = 0, x, z; for (; t < start + 50; t += dt) {
    if (t >= start && !n) { n = 1; base = b.tel.speed; x = b.pos[0]; z = b.pos[2]; if (on && !S.call(kind, b, from)) throw Error('kein Tier'); }
    const g = S.giants[0]; h = h0; if (n && !g && on) break; if (g) { const p = S.onWave(g, b), G = M.monsterData.giants[kind];
      if (pilot === 'reitet' && p.front < 30) { const goal = Math.sign(p.side || 1) * G.gap / 2; h = g.h + Math.max(-0.5, Math.min(0.5, (p.side - goal) * 0.12)); }
      if (pilot === 'gasse' && p.front > -25) { let best = 1e9; for (const l of [-1, 1]) if (Math.abs(l * G.gap - p.side) < Math.abs(best - p.side)) best = l * G.gap; const e = best - p.side; const d = Math.max(-0.9, Math.min(0.9, e * 0.12)); h = from === 'hinten' ? g.h - d : g.h + Math.PI + d; }
      if (Math.abs(p.front) < 14) res.lane = Math.min(res.lane ?? 9, Math.abs(p.lane)); }
    const e = Math.atan2(Math.sin(b.heading() - h), Math.cos(b.heading() - h)); b.steer = Math.max(-1, Math.min(1, e * 3 + b.w[1] * 1.5)); S.update(dt, env); ocean.setPackets(S.packets()); b.step(dt, t);
    if (n) { const v = Math.hypot(b.vel[0], b.vel[2]), f = -b.vel[0] * Math.sin(b.heading()) - b.vel[2] * Math.cos(b.heading()); if (S.riding(b)) res.ride += dt; res.hi = Math.max(res.hi, f); res.lo = Math.min(res.lo, f); res.heel = Math.max(res.heel, Math.abs(b.tel.heel)); res.t += dt; res.way += f * dt; if (b.capsized) { res.cap = 1; break; } }
  } res.base = base; return res;
}
const mean = (n, ...a) => { const m = { heel: 0, cap: 0 }; for (let i = 0; i < n; i++) { const r = trip(...a.slice(0, 3), { ...a[3], seed: i + 1 }); for (const k in r) m[k] = k === 'heel' ? Math.max(m[k], r[k]) : (m[k] || 0) + (k === 'cap' ? r[k] : r[k] / n); } return m; };
for (const kind of ['zugwal', 'riesenrochen']) {
  const free = mean(6, kind, 'hinten', 'gerade', { on: false }), ride = mean(6, kind, 'hinten', 'reitet'), front = mean(6, kind, 'vorn', 'gerade'), gap = mean(6, kind, 'vorn', 'gasse');
  console.log(kind, `reiten: ${ride.ride.toFixed(0)} s auf der Welle, ${ride.way.toFixed(0)} statt ${free.way.toFixed(0)} m in 50 s, Spitze ${ride.hi.toFixed(1)} statt ${free.hi.toFixed(1)} m/s, Krängung ${ride.heel.toFixed(0)}°`); console.log(kind, `von vorn: Tiefstwert ${front.lo.toFixed(1)} m/s im Kamm, ${gap.lo.toFixed(1)} in der Gasse, vorher ${front.base.toFixed(1)}`);
  assert.ok(ride.ride > 15 && ride.way > free.way * 1.12, kind + ' trägt nicht'); assert.ok(front.lo < front.base * 0.75, kind + ' bremst nicht'); assert.ok(gap.lo > front.base * 0.7 && gap.lo > front.lo + 0.8, kind + ' lässt keine Lücke'); assert.equal(ride.cap + front.cap + gap.cap, 0, kind + ' kentert bei ruhigem Wetter');
  const st = [['hinten', 'reitet'], ['vorn', 'gerade'], ['vorn', 'gasse']].map(([a, b]) => mean(4, kind, a, b, { sea: 1.8, wind: 13, stage: 1 })); console.log(kind, 'Sturm, halbes Segel: gekentert', st.map(r => r.cap + ' von 4').join(', '), 'Krängung', st.map(r => r.heel.toFixed(0) + '°').join(', '), 'Ritt', st[0].ride.toFixed(0), 's');
}
{ // Kammform: Neigung passt zur Höhe, Gassen sind flach
  const oc = new M.Ocean(() => -40), P = { x: 3, z: -4, dx: 0.6, dz: 0.8, v: 6, amp: 1.5, len: 30, long: 22, wide: 60, curve: 0.2, gap: 26, flow: 2 }; oc.setSea(0.05, 1, 0); oc.setPackets([P]); let es = 0; const h = 0.01, y = (x, z) => oc.sample(x, z, 5, {}).y; for (let i = 0; i < 600; i++) { const x = (i * 7.3) % 90 - 45, z = (i * 3.1) % 80 - 40, o = oc.sample(x, z, 5, {}); es = Math.max(es, Math.abs((y(x + h, z) - y(x - h, z)) / 2 / h + o.nx / o.ny), Math.abs((y(x, z + h) - y(x, z - h)) / 2 / h + o.nz / o.ny)); }
  console.log('Neigung gegen Höhe', es.toFixed(3)); assert.ok(es < 0.06); for (const l of [0, 26, -26, 27.5]) assert.ok(Math.abs(M.lanes(l, 26).m) < 0.01, 'Gasse zu'); assert.ok(M.lanes(13, 26).m > 0.99 && M.lanes(-13, 26).m > 0.99);
}
// Koop: ein Gast, der nur Schnappschüsse bekommt, sieht dieselben Wesen an fast derselben Stelle
{ const L = { world: fake, sea: [], solidNear: () => null }, A = new M.SeaMonsters(L), B = new M.SeaMonsters(L), b = { pos: [0, 0, 0], vel: [0, 0, -4], w: [0, 0, 0], tel: { speed: 4 }, heading: () => 0 }, far = { ...b, pos: [0, 0, 900], vel: [0, 0, 0], w: [0, 0, 0] }; let worst = 0, size = 0; A.lairs.push({ x: 0, z: -60, rest: 0, left: 9, next: 2, awake: false }); B.lairs.push({ rest: 0, x: 0, z: -60 });
  for (const k of ['rammfisch', 'seeschlange', 'zugwal', 'riesenrochen']) { A.hunter = null; A.giants = []; assert.ok(A.call(k, b), k); for (let i = 0; i < 900; i++) { b.pos[2] -= 4 / 60; A.update(1 / 60, { boat: b, sailing: true }); if (i % 9 === 0) { const s = JSON.stringify(A.snapshot()); size = Math.max(size, s.length); B.apply(JSON.parse(s)); } else B.update(1 / 60, { boat: far, sailing: false, guest: true }); const p = A.hunter || A.giants[0], q = B.hunter || B.giants[0]; if (p && q && p.id === q.id) worst = Math.max(worst, Math.hypot(p.x - q.x, p.z - q.z)); for (const w of A.packets()) assert.ok(Object.values(w).every(Number.isFinite)); } }
  console.log('Koop: größte Abweichung', worst.toFixed(2), 'm, Nachricht höchstens', size, 'Zeichen'); assert.ok(worst < 2.5 && size < 1800); }
console.log('Wasserkreaturen in Ordnung');
