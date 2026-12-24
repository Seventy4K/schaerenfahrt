// Automatische Prüfungen für Meer, Wind und Bootsphysik: node test/sea.test.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({ entryPoints: [path.join(root, 'src/core/index.js')], bundle: true, format: 'esm', write: false });
const { Boat, Ocean, Wind, WAVES, polarTest, clamp } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const D = Math.PI / 180, DT = 1 / 120, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
let fails = 0; const only = process.argv[2];
const ok = (c, name, info = '') => { if (!c) fails++; console.log(`${c ? '  ok  ' : 'FEHLER'} ${name}${info !== '' ? '  → ' + info : ''}`); };
const f1 = x => (+x).toFixed(1), f2 = x => (+x).toFixed(2);
const section = (n, fn) => { if (only && !n.toLowerCase().includes(only.toLowerCase())) return; console.log('\n== ' + n); fn(); };

// Wind weht nach +z (aus -z); Kurs 0 = genau gegen den Wind. deg>0 dreht nach Backbord.
function sim({ wind = 7, sea = 0, gust = 0, height = () => -50, heading = 90, stage = 2 } = {}) {
  const ocean = new Ocean(height); ocean.setSea(sea, 0, 1); if (!sea) for (const w of WAVES) w.amp = 0;
  const env = { ocean, heightAt: height, windAt: (x, z, o) => { const v = wind * (1 + gust * Math.sin(s.t * 0.4 + x * 0.03)); o.x = 0; o.z = v; o.speed = v; return o; } };
  const b = new Boat(env); b.place(0, 0, heading * D); b.stage = stage;
  const s = { b, env, ocean, t: 0, maxHeel: 0, air: 0, maxAir: 0, bad: false,
    steerTo(deg) { b.steer = clamp(wrap(b.heading() - deg * D) * 3 + b.w[1] * 2, -1, 1); },
    run(sec, fn) { for (let i = 0, n = sec / DT; i < n; i++) {
      fn?.(s.t); b.step(DT, s.t); s.t += DT; s.maxHeel = Math.max(s.maxHeel, Math.abs(b.tel.heel));
      const y = ocean.sample(b.pos[0], b.pos[2], s.t, {}).y; s.air = b.pos[1] - y > 0.55 ? s.air + DT : 0; s.maxAir = Math.max(s.maxAir, s.air);
      if (![...b.pos, ...b.vel, ...b.q, ...b.w].every(Number.isFinite)) { s.bad = true; break; } } return s; } };
  return s;
}

section('Polare 7 m/s', () => {
  const P = polarTest(7), at = d => P.find(p => p.deg === d);
  for (const p of P) console.log(`   ${String(p.deg).padStart(3)}°  ${f2(p.speed)} m/s  Abdrift ${f1(p.leeway)}°  Krängung ${f1(p.heel)}°  VMG ${f2(p.vmg)}`);
  const max = P.reduce((a, p) => p.speed > a.speed ? p : a);
  ok(max.deg >= 90 && max.deg <= 120, 'Maximum bei 90–120°', max.deg + '°');
  ok(max.speed > 9 && max.speed <= 12.4, 'Höchstfahrt um 12 m/s', f2(max.speed));
  ok(at(180).speed / max.speed > 0.58 && at(180).speed / max.speed < 0.77, 'Vor dem Wind 60–75 %', f2(at(180).speed / max.speed));
  ok(at(30).speed < 0.62 * at(50).speed, '30° deutlich langsamer als 50°', `${f2(at(30).speed)} / ${f2(at(50).speed)}`);
  ok(at(0).speed < 0.6 && at(20).speed < 2.4, 'Im Wind keine Fahrt', `${f2(at(0).speed)} / ${f2(at(20).speed)}`);
  ok([50, 60].every(d => at(d).leeway >= 3 && at(d).leeway <= 10), 'Abdrift am Wind 3–10°', f1(at(50).leeway) + '° / ' + f1(at(60).leeway) + '°');
  const v = P.reduce((a, p) => p.vmg > a.vmg ? p : a); ok(v.deg >= 40 && v.deg <= 60, 'Beste Höhe bei 40–60°', `${v.deg}° mit ${f2(v.vmg)} m/s nach Luv`);
  const A = polarTest(7, { auto: true, step: 30 }), am = Math.max(...A.map(p => p.speed));
  ok(am > max.speed * 0.78 && am < max.speed * 0.99, 'Auto-Trimm etwas langsamer als Handtrimm', f2(am / max.speed));
});
section('Krängung', () => {
  for (const [w, st] of [[10, 2], [14, 1]]) { let m = 0, cap = false; for (const h of [50, 70, 90, 110, 130]) { const s = sim({ wind: w, heading: h, stage: st }); s.b.autoTrim = false; s.run(40, () => { s.steerTo(h); s.b.sheet = s.b.tel.best; }); m = Math.max(m, s.maxHeel); cap ||= s.b.capsized; }
    ok(!cap && m < 35 && m > 12, `${w} m/s, Segel ${st === 2 ? 'voll' : 'halb'}: beherrschbar`, f1(m) + '°'); }
  const s = sim({ wind: 14, heading: 90 }); let cap = 0; s.b.autoTrim = false; s.run(40, t => { s.steerTo(90); s.b.sheet = s.b.tel.best; if (s.b.capsized && !cap) cap = t; }); ok(!cap, 'Sturm, volles Segel, geradeaus: kentert nicht', f1(s.maxHeel) + '°');
  s.run(10, () => { s.steerTo(110); s.b.sheet = s.b.tel.best; }); s.maxHeel = 0; s.b.steer = 1; s.run(4, t => { s.b.sheet = s.b.tel.best; if (s.b.capsized && !cap) cap = t; }); ok(s.maxHeel > 45, 'danach hart anluven: legt sich gefährlich weit über', f1(s.maxHeel) + '°' + (cap ? ', kentert' : ''));
  const r = sim({ wind: 14, heading: 90 }); r.b.autoTrim = false; r.b.sheet = 86; r.run(20, () => r.steerTo(90)); ok(!r.b.capsized, 'Sturm: Schot auf rettet', f1(r.maxHeel) + '°');
});
section('Ruder und Riemen', () => {
  let s = sim({ wind: 0, heading: 0, stage: 0 }); s.b.steer = 1; s.run(10); ok(Math.abs(s.b.heading()) < 1 * D, 'Ruder ohne Fahrt wirkungslos', f2(s.b.heading() / D) + '°');
  s = sim({ wind: 7, heading: 90 }); s.run(15, () => s.steerTo(90)); const h0 = s.b.heading(); s.b.steer = 1; s.run(1.5); ok(wrap(s.b.heading() - h0) < -10 * D, 'steer=+1 dreht nach Steuerbord (heading sinkt)', f1(wrap(s.b.heading() - h0) / D) + '° in 1,5 s');
  s = sim({ wind: 0, heading: 0, stage: 0 }); s.b.row = 1; s.run(15); ok(s.b.tel.speed > 2.8 && s.b.tel.speed < 5.4, 'Rudern voraus', f2(s.b.tel.speed) + ' m/s');
  let turned = 0, last = s.b.heading(); s.b.steer = 1; s.run(10, () => { const h = s.b.heading(); turned += wrap(h - last); last = h; }); ok(turned < -90 * D, 'Rudern mit steer dreht', f1(-turned / D / 10) + '°/s');
  s = sim({ wind: 0, heading: 0, stage: 0 }); s.b.row = -1; s.run(12); ok(s.b.tel.speed < -0.8, 'Rückwärts rudern', f2(s.b.tel.speed) + ' m/s');
  s.b.steer = 1; s.run(4); ok(s.b.heading() !== 0 && Math.abs(s.b.heading()) > 15 * D, 'Rückwärts steuerbar', f1(s.b.heading() / D) + '°');
  s = sim({ wind: 14, sea: 2.4, heading: 90, stage: 0 }); s.b.row = 1; const z = s.b.pos[2]; s.run(60, () => s.steerTo(0)); ok(Math.abs(wrap(s.b.heading())) < 25 * D, 'Rudern im Sturm hält den Bug im Wind', `${f1(s.b.heading() / D)}°, Versatz ${f1(z - s.b.pos[2])} m`);
});
section('Aufkreuzen', () => {
  for (const [w, sea] of [[7, 0.6], [10, 1.2]]) for (const auto of [false, true]) {
    const s = sim({ wind: w, sea, heading: 50 }); let side = 1, tacks = 0, stuck = 0, since = 0; s.b.autoTrim = auto;
    s.run(240, t => { since += DT; if (since > 40) { side = -side; tacks++; since = 0; } if (process.env.V && Math.abs(since % 2) < DT) console.log(f1(t), f1(s.b.heading() / D), f2(s.b.tel.speed), 'heel', f1(s.b.tel.heel), 'steer', f2(s.b.steer), 'phi', f1(s.b.tel.awa), s.b.capsized); if (!auto) s.b.sheet = s.b.tel.best; s.steerTo(50 * side); if (since > 14 && Math.abs(wrap(s.b.heading() - 50 * side * D)) > 25 * D) stuck += DT; });
    ok(-s.b.pos[2] > 60 && stuck < 1, `${w} m/s ${auto ? 'Auto' : 'Hand'}: ${tacks} Wenden bringen Höhe`, `${f1(-s.b.pos[2])} m nach Luv, hängen geblieben ${f1(stuck)} s`);
  }
  const s = sim({ wind: 7, heading: 0 }); s.run(5); s.b.steer = 1; s.run(30); ok(Math.abs(s.b.heading()) > 25 * D || s.b.tel.speed > 0.5, 'Aus dem toten Winkel kommt man frei', f1(s.b.heading() / D) + '°, ' + f2(s.b.tel.speed) + ' m/s');
});
section('Seegang 10 min', () => {
  for (const [mode, stage] of [['flaute', 2], ['brise', 2], ['sturm', 1], ['sturm', 0]]) {
    const wd = new Wind(() => -50, 0.7); wd.mode = mode; wd.update(0, 0); wd.settle(); const oc = new Ocean(() => -50), b = new Boat({ ocean: oc, heightAt: () => -50, windAt: (x, z, o) => wd.at(x, z, o) });
    b.place(0, 0, 0); b.stage = stage; let bad = 0, air = 0, maxAir = 0, heel = 0, pitch = 0, sum = 0, n = 0, caps = 0, was = false, acc = 0, lastV = 0; const o = {};
    for (let i = 0; i < 600 / DT; i++) { const t = i * DT; if (i % 2 === 0) { wd.update(t, 2 * DT); oc.setSea(wd.sea, Math.cos(wd.seaDir), Math.sin(wd.seaDir)); }
      const goal = t * 0.012 + 0.4; b.steer = clamp(wrap(b.heading() - goal) * 3 + b.w[1] * 2, -1, 1); b.step(DT, t);
      if (!Number.isFinite(b.pos[0] + b.pos[1] + b.q[0] + b.w[0])) { bad = 1; break; }
      oc.sample(b.pos[0], b.pos[2], t, o); air = b.pos[1] - o.y > 0.55 ? air + DT : 0; maxAir = Math.max(maxAir, air); heel = Math.max(heel, Math.abs(b.tel.heel)); pitch = Math.max(pitch, Math.abs(b.tel.pitch)); sum += b.tel.speed; n++; acc = Math.max(acc, Math.abs(b.vel[1] - lastV) / DT); lastV = b.vel[1]; if (b.capsized && !was) caps++; was = b.capsized; }
    ok(!bad && maxAir < 0.65 && !caps, `${mode}, Segelstufe ${stage}`, `See ${f2(wd.sea)} m, Krängung ≤ ${f1(heel)}°, Stampfen ≤ ${f1(pitch)}°, Ø ${f2(sum / n)} m/s, Luft ≤ ${f2(maxAir)} s, Vert.-Beschl. ≤ ${f1(acc)} m/s², Kenterungen ${caps}`);
  }
});
section('Vertäut', () => {
  for (const [w, sea] of [[3.5, 0.15], [14, 2.4]]) { const s = sim({ wind: w, sea, heading: 30, stage: 0, height: () => -3 }); s.b.crew = false; s.b.moored = { x: 0, z: 0, heading: 30 * D }; let m = 0, h = 0; s.run(300, () => { m = Math.max(m, Math.hypot(s.b.pos[0], s.b.pos[2])); h = Math.max(h, Math.abs(wrap(s.b.heading() - 30 * D))); });
    ok(!s.bad && m < 2 && h < 40 * D && !s.b.capsized, `Wind ${w} m/s`, `Auslenkung ≤ ${f2(m)} m, Drehung ≤ ${f1(h / D)}°, Krängung ≤ ${f1(s.maxHeel)}°`); }
});
section('Aufrichten', () => {
  let worst = 0, n = 0, all = true;
  for (const [w, sea] of [[0, 0], [7, 0.6], [14, 2.4]]) for (const roll of [80, 100, 135, 180, -80, -120, -170]) for (const pitch of [0, 40, -60]) {
    const s = sim({ wind: w, sea, heading: 70, stage: 0 }), a = roll * D / 2, p = pitch * D / 2; // q = roll · pitch
    s.b.q = [Math.sin(p) * Math.cos(a), Math.sin(p) * Math.sin(a), Math.cos(p) * Math.sin(a), Math.cos(p) * Math.cos(a)]; let done = 0;
    s.run(4); if (!s.b.capsized) continue; n++; const t0 = s.t; s.run(16, t => { if (s.b.capsized) s.b.righting += DT; else done ||= t; });
    if (!done || s.b.capsized || s.bad) { all = false; console.log('   nicht aufgerichtet', w, roll, pitch, s.b.tel.heel); } else worst = Math.max(worst, done - t0);
  }
  ok(all && n > 20, `${n} Lagen aufgerichtet`, `längste Dauer ${f1(worst)} s (inkl. Halten)`);
});
section('Strand', () => {
  const beach = (x, z) => clamp(-(z + 40) * 0.06 - 0, -6, 4) ; // Land bei z < -40, flach abfallend
  for (const [w, st, label] of [[0, 0, 'gerudert'], [7, 2, 'gesegelt']]) {
    const s = sim({ wind: 0, heading: 0, stage: st, height: beach }); s.env.windAt = (x, z, o) => (o.x = w, o.z = 0, o.speed = w, o); s.b.row = st ? 0 : 1; s.run(60, () => s.steerTo(0));
    ok(s.b.tel.grounded && !s.bad, `Auflaufen (${label})`, `z=${f1(s.b.pos[2])}, Fahrt ${f2(s.b.tel.speed)} m/s, Krängung ${f1(s.b.tel.heel)}°`);
    s.b.stage = 0; s.b.row = 0; s.b.steer = 0; s.run(20); const q = [...s.b.pos], hh = s.b.heading(); s.maxHeel = 0; s.run(60); ok(Math.hypot(s.b.pos[0] - q[0], s.b.pos[1] - q[1], s.b.pos[2] - q[2]) < 0.6 && s.maxHeel < 25 && Math.abs(wrap(s.b.heading() - hh)) < 20 * D, 'liegt ruhig', `Drift ${f2(Math.hypot(s.b.pos[0] - q[0], s.b.pos[2] - q[2]))} m, Krängung ≤ ${f1(s.maxHeel)}°`);
    const z0 = s.b.pos[2]; s.b.row = -1; s.run(25); ok(!s.b.tel.grounded && s.b.pos[2] > z0 + 3, 'Freirudern', `${f1(s.b.pos[2] - z0)} m in 25 s`);
  }
});
section('Klippe', () => {
  const s = sim({ wind: 0, heading: 0, height: (x, z) => clamp(-(z + 40) * 1.5, -20, 60) }); s.env.windAt = (x, z, o) => (o.x = 10, o.z = 0, o.speed = 10, o); let top = 0;
  s.run(40, () => { s.steerTo(0); top = Math.max(top, s.b.pos[1]); }); ok(!s.bad && top < 0.7 && s.b.pos[2] > -42, 'Rammt eine Felsküste ohne hochzuklettern', `z=${f1(s.b.pos[2])}, höchstens ${f2(top)} m, Krängung ≤ ${f1(s.maxHeel)}°`);
  s.b.stage = 0; s.b.row = -1; s.b.steer = 0; const z0 = s.b.pos[2]; s.run(20); ok(s.b.pos[2] > z0 + 3, 'kommt rudernd wieder frei', f1(s.b.pos[2] - z0) + ' m');
});
section('Wellen', () => {
  for (const h of [0.15, 0.7, 2.45]) { const oc = new Ocean(() => -50); oc.setSea(h, 0.8, 0.6); let s2 = 0, n = 0, err = 0, max = 0; const o = {}, a = {}, b = {};
    for (let i = 0; i < 4000; i++) { const x = i * 7.31 % 900, z = i * 3.77 % 700, t = i * 0.13; oc.sample(x, z, t, o); s2 += o.y ** 2; n++; max = Math.max(max, Math.abs(o.y)); oc.sample(x + 0.05, z, t, a); oc.sample(x - 0.05, z, t, b); err = Math.max(err, Math.abs((a.y - b.y) / 0.1 + o.nx / o.ny)); }
    const hs = 4 * Math.sqrt(s2 / n); ok(Math.abs(hs / h - 1) < 0.25 && err < 0.06, `Seegang ${h} m`, `Hs gemessen ${f2(hs)} m, höchste ${f2(max)} m, Neigungsfehler ≤ ${f2(err)}`); }
});
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
