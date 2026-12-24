// Takt, Tragen des Lieds und Tempogewinn: node test/takt.test.mjs (baut dist/core.mjs selbst nicht, vorher: node tools/build.mjs node)
import { Boat, Takt, SONGS, songFor } from '../dist/core.mjs';
let bad = 0; const ok = (n, v, i = '') => { if (!v) bad++; console.log(v ? 'ok    ' : 'FALSCH', n, i); }, dt = 1 / 60;
for (const S of SONGS) for (const v of S.verses) ok(`${S.name}: 4 Takte`, v.length === 32 && v.every(n => !n || n.k === 'T' || (n.semi >= 0 && n.semi <= 12)), v.length);
ok('Lied nach Wind', songFor(3) === 0 && songFor(8) === 1 && songFor(17) === 2);
// Spieler mit Streuung sd (s) drückt jede Note
const rnd = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(7), gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
function play(song, sd, secs, mash = 0) {
  const t = new Takt(); t.start([3, 8, 17][song]); const plan = new Map(); let full = null, top = 0, nextMash = 0;
  for (let k = 0; k * dt < secs; k++) {
    t.update(dt); if (t.carry && full == null) full = k * dt; top = Math.max(top, t.level); if (!t.singing) continue;
    if (mash) { if (t.pos > nextMash) { nextMash = t.pos + mash; t.press(k % 2 ? 'T' : 'S'); } continue; }
    for (let i = Math.max(0, t.next); i * t.S.step < t.pos + 0.4; i++) if (t.noteAt(i) && !plan.has(i)) plan.set(i, i * t.S.step + gauss() * sd);
    for (const [i, at] of plan) if (at <= t.pos && at > -90) { t.press(t.noteAt(i).k); plan.set(i, -99); }
  } return { full, top };
}
for (let s = 0; s < 3; s++) {
  const a = play(s, 0.03, 60), m = play(s, 0.075, 90), n = play(s, 0, 60, 0.09), z = play(s, 0, 60, 0.2);
  ok(`${SONGS[s].name}: sicher gespielt trägt es`, a.full > 8 && a.full < 35, a.full?.toFixed(1)); ok('  ungenau gespielt klappt auch', m.full != null, m.full?.toFixed(1)); ok('  Tastenhämmern bringt nichts', n.top < 0.5 && z.top < 0.5 && !n.full && !z.full, `${n.top.toFixed(2)} ${z.top.toFixed(2)}`);
}
{ const t = new Takt(); t.start(8); for (let i = 0; i < 60 * 20; i++) t.update(dt); ok('Wer aufhört, beendet das Lied', t.phase === 'still' && t.level === 0); }
{ const t = new Takt(); t.level = 1; t.carry = 5; t.phase = 'traegt'; t.start(8); for (let i = 0; i < 60 * 3; i++) t.update(dt); ok('Wiedereinstieg ohne Risiko', t.power >= 0.85); }
// Tempo auf allen Schiffen
const env = w => ({ ocean: { sample: (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o) }, heightAt: () => -50, windAt: (x, z, o) => (o.x = 0, o.z = w, o.speed = w, o) });
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function speed(ship, w, deg, { auto = false, zug = 0, power = 0, row = 0 } = {}) { const h = deg * Math.PI / 180, b = new Boat(env(w), ship); b.place(0, 0, h); b.stage = row ? 0 : 2; b.row = row; b.autoTrim = auto; const t = new Takt(); let v = 0, n = 0; for (let i = 0; i < 60 * 45; i++) { if (!auto) b.sheet = b.tel.best; b.steer = Math.max(-1, Math.min(1, wrap(b.heading() - h) * 3 + b.w[1] * 2)); t.zug = zug; t.level = power; b.ease = t.trim(b, 0); b.song = t.pace(b, dt); b.step(dt, i * dt); if (i > 1800) { v += b.tel.speed; n++; } } return b.capsized ? NaN : v / n; }
const pct = (a, b) => Math.round((a / b - 1) * 100);
for (let s = 0; s < 4; s++) {
  for (const row of [1, -1]) { const a = speed(s, 0.01, 0, { row }), z = speed(s, 0.01, 0, { row, power: 1 }), q = pct(z, a); ok(`Schiff ${s}: ${row > 0 ? 'Rudern' : 'Rückwärts'} im Takt 50 % schneller`, Math.abs(q - 50) <= 3, `${a.toFixed(2)} auf ${z.toFixed(2)} m/s, ${q} %`); }
  for (const w of [5, 8]) for (const d of [60, 110]) for (const auto of [true, false]) { const a = speed(s, w, d, { auto }), z = speed(s, w, d, { auto, power: 1 }), g = speed(s, w, d, { auto, zug: 1 }), q = pct(z, a); ok(`Schiff ${s}, Wind ${w}, ${d}°, ${auto ? 'Auto' : 'Hand'}: Lied 20 %`, Math.abs(q - 20) <= 3, `${a.toFixed(1)} auf ${z.toFixed(1)} m/s, ${q} %${auto ? '' : `, im Zug allein ${pct(g, a)} %`}`); }
}
console.log(bad ? `${bad} Fehler` : 'alles in Ordnung'); process.exit(bad ? 1 : 0);
