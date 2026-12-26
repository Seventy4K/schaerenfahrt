// Takt, Tragen des Lieds und fester Tempobonus: node test/takt.test.mjs (baut dist/core.mjs selbst nicht, vorher: node tools/build.mjs node)
import { Boat, Takt, SONGS } from '../dist/core.mjs';
let bad = 0; const ok = (n, v, i = '') => { if (!v) bad++; console.log(v ? 'ok    ' : 'FALSCH', n, i); }, dt = 1 / 60, KN = 1.944;
SONGS.forEach((S, i) => ok(`Lied ${i + 1}: 4 Takte, ${i + 1} Trommeln`, S.trommeln === i + 1 && S.verses.every(v => v.length === 32) && new Set(S.verses.flat().filter(Boolean).map(n => n.k)).size === i + 1, S.dense)); { const eng = SONGS.map(S => { const at = S.verses.flat().map((n, i) => n ? i * S.step : -1).filter(t => t >= 0); return Math.min(...at.slice(1).map((t, i) => t - at[i])); }); ok('Lied 3 trommelt nicht schneller als Lied 2', eng[2] >= eng[1] && eng[2] >= 0.6, eng.map(x => x.toFixed(2)).join(' / ')); } ok('4, 8, 16 kn', SONGS.map(s => s.kn).join() === '4,8,16');
// Spieler mit Streuung sd (s) drückt jede Note
const rnd = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(7), gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
function play(song, sd, secs, mash = 0) {
  const t = new Takt(); t.start(song); const plan = new Map(); let full = null, an = null, top = 0, nextMash = 0, m = 0;
  for (let k = 0; k * dt < secs; k++) {
    t.update(dt); if (t.carry && full == null) full = k * dt; if (t.kn && an == null) an = k * dt; top = Math.max(top, t.level); if (!t.singing) continue;
    if (mash) { if (t.pos > nextMash) { nextMash = t.pos + mash; t.press(m++ % t.S.trommeln); } continue; }
    for (let i = Math.max(0, t.next); i * t.S.step < t.pos + 0.4; i++) if (t.noteAt(i) && !plan.has(i)) plan.set(i, i * t.S.step + gauss() * sd);
    for (const [i, at] of plan) if (at <= t.pos && at > -90) { t.press(t.noteAt(i).k); plan.set(i, -99); }
  } return { full, an, top };
}
for (let s = 0; s < 3; s++) {
  const a = play(s, 0.03, 60), m = play(s, 0.07, 90), n = play(s, 0, 60, 0.09), z = play(s, 0, 60, 0.2);
  ok(`Lied ${s + 1}: sicher gespielt trägt es`, a.an < 12 && a.full > 8 && a.full < 35, `Bonus ab ${a.an?.toFixed(1)} s, trägt ab ${a.full?.toFixed(1)} s`); ok('  ungenau gespielt klappt auch', m.full != null, m.full?.toFixed(1)); ok('  Tastenhämmern bringt nichts', !n.an && !z.an, `${n.top.toFixed(2)} ${z.top.toFixed(2)}`);
}
{ const t = new Takt(); t.start(1); for (let i = 0; i < 60 * 20; i++) t.update(dt); ok('Wer aufhört, beendet das Lied', t.phase === 'still' && t.kn === 0); }
{ const t = new Takt(); t.start(1); t.level = 1; t.carry = 9; t.phase = 'traegt'; t.start(1); for (let i = 0; i < 60 * 3; i++) t.update(dt); ok('Wiedereinstieg behält den Bonus', t.kn === 8); t.start(2); ok('anderes Lied beginnt von vorn', t.kn === 0 && t.song === 2); }
// Tempo auf allen Schiffen: glatt, dann Seegang mit Schlängelkurs. Mit Lied darf nichts kentern, was ohne Lied steht
const flat = (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o), wave = A => (x, z, t, o) => { const k = 2 * Math.PI / 30, w = Math.sqrt(9.81 * k), p = k * z - w * t; o.y = A * Math.sin(p); const s = A * k * Math.cos(p), l = Math.hypot(1, s); o.nx = 0; o.ny = 1 / l; o.nz = -s / l; o.vx = 0; o.vy = -A * w * Math.cos(p); o.vz = A * w * Math.sin(p); return o; };
const env = (w, sea = flat) => ({ ocean: { sample: sea }, heightAt: () => -50, windAt: (x, z, o) => (o.x = 0, o.z = w, o.speed = w, o) }), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function fahrt(ship, w, deg, { song = null, row = 0, sea, zick = 0 } = {}) { const h = deg * Math.PI / 180, b = new Boat(env(w, sea), ship); b.place(0, 0, h); b.stage = row ? 0 : 2; b.row = row; const t = new Takt(); if (song != null) { t.song = song; t.phase = 'traegt'; t.carry = 9e9; } let v = 0, n = 0, heel = 0; for (let i = 0; i < 60 * 45; i++) { const ziel = h + zick * Math.sign(Math.sin(i / 60 * 0.8)); b.steer = Math.max(-1, Math.min(1, wrap(b.heading() - ziel) * 3 + b.w[1] * 2)); b.ease = t.trim(b, 0); b.song = t.pace(b, dt); b.step(dt, i * dt); if (i > 1200) { v += b.tel.speed; n++; heel = Math.max(heel, Math.abs(b.tel.heel)); } } return { v: v / n * KN, heel, um: b.capsized }; }
for (let s = 0; s < 4; s++) for (const [name, w, d, o] of [['Rudern', 0.01, 0, { row: 1 }], ['Segel Wind 5', 5, 110, {}], ['Segel Wind 8', 8, 60, {}]]) { const a = fahrt(s, w, d, o), z = [0, 1, 2].map(i => fahrt(s, w, d, { ...o, song: i })); ok(`Schiff ${s}, ${name}`, z.every((q, i) => Math.abs(q.v - a.v - SONGS[i].kn) < 1.2 && !q.um), `${a.v.toFixed(1)} kn, mit Lied ${z.map(q => q.v.toFixed(1)).join(' / ')}`); }
for (let s = 0; s < 4; s++) for (const [name, w, d, o] of [['Kurven, Wind 8', 8, 100, { zick: 0.8 }], ['Seegang, Wind 10', 10, 100, { sea: wave(0.9) }], ['Seegang vor der See, Kurven', 12, 160, { sea: wave(1.3), zick: 0.5 }], ['gegen die See rudern', 4, 0, { row: 1, sea: wave(0.9) }], ['mit der See rudern', 4, 180, { row: 1, sea: wave(0.9) }]]) { const a = fahrt(s, w, d, o), z = fahrt(s, w, d, { ...o, song: 2 }); ok(`Schiff ${s}, ${name}: Lied 3 kippt nicht`, a.um || !z.um, `${a.v.toFixed(1)} auf ${z.v.toFixed(1)} kn, Krängung ${a.heel.toFixed(0)}° / ${z.heel.toFixed(0)}°`); }
console.log(bad ? `${bad} Fehler` : 'alles in Ordnung'); process.exit(bad ? 1 : 0);
