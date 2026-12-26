// Prüfungen für Wetter und Sturm: node test/weather.test.mjs
import { build } from 'esbuild'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = await build({ entryPoints: [path.join(root, 'src/core/index.js')], bundle: true, format: 'esm', write: false });
const { Boat, Ocean, Wind, Weather, clamp } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const D = Math.PI / 180, deep = () => -50, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)); let fails = 0;
const ok = (c, n, i = '') => { if (!c) fails++; console.log(`${c ? '  ok  ' : 'FEHLER'} ${n}${i !== '' ? '  → ' + i : ''}`); };
const F = ['speed', 'dir', 'sea', 'seaDir', 'gx', 'gz', 'rain', 'dark', 'thunder', 'gustAmp', 'squall'], diff = (a, b) => Math.max(...F.map(k => Math.abs(a[k] - b[k])));

{ // Gleiches Wetter bei verschiedener Bildrate, Einstieg mitten im Spiel und leicht zurücklaufender Uhr
  const a = new Wind(deep, 0.7, 'x'), b = new Wind(deep, 0.7, 'x'), c = new Wind(deep, 0.7, 'x'); for (let t = 0; t < 1500; t += 1 / 60) a.update(t, 1 / 60); for (let t = 0; t < 1500; t += 0.043) b.update(t, 0.043);
  a.update(1500, 0.01); b.update(1500, 0.01); c.update(1500, 0); ok(diff(a, b) < 1e-9 && diff(a, c) < 1e-9, 'Bildrate und späterer Beitritt ändern nichts', diff(a, c));
  b.update(1498.6, 0.01); b.update(1500, 0.01); ok(diff(a, b) < 0.02, 'Uhr läuft kurz zurück', diff(a, b).toFixed(4));
  const t0 = performance.now(); new Wind(deep, 1, 'lang').update(36000, 0); ok(performance.now() - t0 < 400, '10 Stunden Spielzeit nachrechnen', (performance.now() - t0).toFixed(0) + ' ms');
}
{ // Erzwungene Lage überträgt sich und klingt danach zum echten Wetter ab, ohne Sprünge
  const h = new Wind(deep, 0.7, 'k'), g = new Wind(deep, 0.7, 'k'); h.mode = 'unwetter'; let jump = 0, last = g.sea; for (let i = 0; i < 9000; i++) { const t = i / 30; h.update(t, 1 / 30); g.update(t, 1 / 30); if (i % 30 === 0) g.load(JSON.parse(JSON.stringify(h.save()))); jump = Math.max(jump, Math.abs(g.sea - last)); last = g.sea; }
  ok(Math.abs(h.sea - g.sea) < 0.05 && Math.abs(h.speed - g.speed) < 0.1 && jump < 0.1, 'Gast folgt erzwungenem Unwetter ruckfrei', `See ${g.sea.toFixed(2)} m, größter Schritt ${jump.toFixed(3)} m`);
  h.mode = 'auto'; for (let i = 9000; i < 20000; i++) { h.update(i / 30, 1 / 30); g.update(i / 30, 1 / 30); if (i % 30 === 0) g.load(h.save()); } const p = new Wind(deep, 0.7, 'k'); p.update(19999 / 30, 0); ok(!h.free && diff(h, p) < 1e-9 && diff(g, p) < 1e-9, 'danach wieder genau das gemeinsame Wetter');
}
{ // Wechsel über viele Welten
  const n = {}; let first = [], tot = 0, leap = 0; for (let s = 0; s < 60; s++) { const w = new Weather('welt' + s); let f = 0; for (let t = 0; t < 7200; t += 10) { const k = w.at(t).kind; n[k] = (n[k] || 0) + 1; tot++; if (!f && (k === 'sturm' || k === 'unwetter')) f = t; } first.push(f); }
  const wd = new Wind(deep, 0.3, 'y'); let l = null; for (let t = 0; t < 7200; t += 0.5) { wd.update(t, 0.5); if (l != null) leap = Math.max(leap, Math.abs(wd.speed - l)); l = wd.speed; }
  first.sort((a, b) => a - b); const share = k => n[k] / tot; ok(share('unwetter') > 0.05 && share('unwetter') < 0.2 && share('heiter') + share('brise') + share('klar') > 0.35 && Math.abs(share('klar') - 0.1) < 0.02, 'Verteilung', Object.entries(n).map(([k, v]) => `${k} ${(v / tot * 100).toFixed(0)} %`).join(', '));
  ok(first[30] < 1500 && first[0] > 200, 'Erster Sturm', `frühestens ${(first[0] / 60).toFixed(0)} min, meist nach ${(first[30] / 60).toFixed(0)} min`); ok(leap < 0.5, 'Wind ändert sich stetig', leap.toFixed(2) + ' m/s je halbe Sekunde');
}
// Fahrten im Seegang: Kurs relativ zum wahren Wind (0 = gegen den Wind)
function ride(mode, stage, twa, { hike = 0, sec = 90, runs = 6, auto = true, water = 0, bail = false, turn = false } = {}) {
  const r = { caps: 0, max: 0, avg: 0, heel: 0, water: 0, hits: 0, first: 0 }; let n = 0;
  for (let k = 0; k < runs; k++) { const w = new Wind(deep, 0.7 + k, 's' + k), oc = new Ocean(deep); w.mode = mode; w.update(k * 300, 0); w.settle(); const b = new Boat({ ocean: oc, heightAt: deep, rain: w.rain, windAt: (x, z, o) => w.at(x, z, o) }), hd = () => Math.atan2(Math.cos(w.dir), Math.sin(w.dir)) + twa * D;
    b.place(0, 0, hd()); b.stage = 0; b.hike = hike; b.autoTrim = auto; b.water = water; b.bail = bail; const lead = 8;
    for (let i = 0; i < (sec + lead) * 120; i++) { const t = k * 300 + i / 120; if (i % 2 === 0) { w.update(t, 1 / 60); oc.setSea(w.sea, Math.cos(w.seaDir), Math.sin(w.seaDir)); } if (i === lead * 120) b.stage = stage; b.row = stage && i > lead * 120 ? 0 : 1; if (!auto) b.sheet = b.tel.best; { const T = i / 120 - lead, luff = turn && T > 12 && (T - 12) % 12 < 2.5; /* turn: alle 12 s hart anluven */ b.steer = luff ? 1 : clamp(wrap(b.heading() - hd()) * 3 + b.w[1] * 2, -1, 1); } b.step(1 / 120, t);
      r.max = Math.max(r.max, b.tel.speed); r.heel = Math.max(r.heel, Math.abs(b.tel.heel)); r.water = Math.max(r.water, b.water); r.avg += b.tel.speed; n++; r.hits += b.events.splice(0).filter(e => e.type === 'brecher').length; if (b.capsized) { r.caps++; r.first += i / 120 - lead; break; } if (!Number.isFinite(b.pos[1])) throw new Error('NaN'); } r.end = b.water; }
  r.avg /= n; r.txt = `gekentert ${r.caps}/${runs}${r.caps ? ` nach ${(r.first / r.caps).toFixed(0)} s` : ''}, Ø ${r.avg.toFixed(1)}, max ${r.max.toFixed(1)} m/s, Krängung ≤ ${r.heel.toFixed(0)}°, Wasser ≤ ${r.water.toFixed(0)} kg, Brecher ${r.hits}`; return r;
}
{ let r = ride('regen', 2, 90); ok(!r.caps, 'Regen, volles Segel, halber Wind: geht gerade noch', r.txt);
  r = ride('sturm', 1, 90); ok(!r.caps, 'Sturm, halbes Segel, halber Wind: beherrschbar', r.txt); r = ride('sturm', 1, 140); ok(!r.caps && r.max > 16, 'Sturm, halbes Segel, raumer Wind: schnelle Fahrt', r.txt);
  r = ride('sturm', 2, 90); ok(r.caps + (r.water > 300) > 0, 'Sturm, volles Segel quer: rächt sich', r.txt); r = ride('sturm', 2, 90, { auto: false }); ok(!r.caps, 'Sturm, volles Segel, dichte Schot, geradeaus: bleibt stehen', r.txt); r = ride('sturm', 2, 110, { auto: false, turn: true }); ok(r.caps >= 4, 'dasselbe mit Kurve in den Wind: kentert', r.txt);
  r = ride('unwetter', 0, 0); ok(!r.caps, 'Unwetter, Bug in die See, ohne Segel: sicher', r.txt); r = ride('unwetter', 1, 150); ok(r.caps <= 1 && r.max > 18 && r.max < 32, 'Unwetter, halbes Segel vor der See: Höllenritt', r.txt);
  r = ride('unwetter', 1, 90, { runs: 12 }); ok(r.caps <= 1, 'Unwetter quer zur See, geradeaus: Wind allein wirft nicht um', r.txt);
  const q = ride('unwetter', 1, 110, { runs: 30, auto: false, turn: true }), h = ride('unwetter', 1, 110, { hike: 1, runs: 30, auto: false, turn: true }); ok(q.caps >= 10, 'Unwetter mit Kurven in den Wind: Kentergefahr', q.txt); ok(h.caps < q.caps, 'Hinauslehnen hilft', h.txt);
  r = ride('brise', 0, 90, { water: 400, sec: 20 }); const c = ride('brise', 0, 90, { water: 400, sec: 20, bail: true }); ok(c.end < 20 && r.end > 300, 'Schöpfen leert das Boot', `${c.end.toFixed(0)} kg statt ${r.end.toFixed(0)} kg nach 28 s`); }
{ // Gekentert bleibt das Boot auf der Seite liegen, bis man es aufrichtet
  const oc = new Ocean(deep); oc.setSea(2.4, 1, 0); const b = new Boat({ ocean: oc, heightAt: deep, windAt: (x, z, o) => (o.x = 10, o.z = 0, o.speed = 10, o) }); b.place(0, 0, 0); b.w[2] = 4; b.q = [0, 0, Math.sin(0.75), Math.cos(0.75)]; let lo = 180, hi = 0, t = 0; for (; t < 30; t += 1 / 120) { b.step(1 / 120, t); if (t > 5) { const a = Math.acos(clamp(b.rot([0, 1, 0])[1], -1, 1)) / D; lo = Math.min(lo, a); hi = Math.max(hi, a); } }
  ok(b.capsized && lo > 60, 'Gekentert: liegt auf der Seite', `${lo.toFixed(0)}–${hi.toFixed(0)}°`); const t0 = t; while (b.capsized && t < t0 + 20) { b.righting += 1 / 120; b.step(1 / 120, t); t += 1 / 120; } ok(!b.capsized && b.water > 100, 'Aufrichten, danach steht Wasser im Boot', `${(t - t0).toFixed(1)} s, ${b.water.toFixed(0)} kg`); }
{ // Bugwelle eines Großtiers: schiebt das Boot an, Gegenströmung bremst, Neigung und Geschwindigkeit passen zur Höhe
  const go = (amp, flow, v, z = 14) => { const oc = new Ocean(deep); oc.setSea(0.12, 1, 0); const b = new Boat({ ocean: oc, heightAt: deep, windAt: (x, z, o) => (o.x = 0, o.z = 0, o.speed = 0, o) }); b.place(0, 0, 0); b.row = 1; const P = { x: 0, z, dx: 0, dz: -1, v, amp, len: 14, long: 9, wide: 9, curve: 0.5, flow }; let m = -9, lo = 9; for (let i = 0; i < 1200; i++) { P.z -= P.v / 120; oc.setPackets([P]); b.step(1 / 120, i / 120); m = Math.max(m, -b.vel[2]); if (i > 400) lo = Math.min(lo, -b.vel[2]); } return { m, lo, b }; };
  const a = go(0, 0, 5), w = go(0.9, 1.5, 5), n = go(0, -3, 0.5, -10); ok(w.m > a.m + 0.8 && !w.b.capsized, 'Große Bugwelle schiebt an', `${w.m.toFixed(1)} statt ${a.m.toFixed(1)} m/s`); ok(n.lo < a.lo - 0.4, 'Gegensog bremst', `${n.lo.toFixed(1)} statt ${a.lo.toFixed(1)} m/s`);
  const oc = new Ocean(deep), P = { x: 3, z: -4, dx: 0.6, dz: 0.8, v: 6, amp: 0.8, len: 12, long: 8, wide: 6, curve: 0.8 }; oc.setSea(0.12, 1, 0); let es = 0, ev = 0; for (let i = 0; i < 400; i++) { const x = (i * 7.3) % 24 - 9, z = (i * 3.1) % 22 - 15, h = 0.01, s = (dx, dz, d) => { oc.setPackets([{ ...P, x: P.x + P.dx * P.v * d, z: P.z + P.dz * P.v * d }]); return oc.sample(x + dx, z + dz, 5 + d, {}); }, o = s(0, 0, 0); es = Math.max(es, Math.abs((s(h, 0, 0).y - s(-h, 0, 0).y) / 2 / h + o.nx / o.ny), Math.abs((s(0, h, 0).y - s(0, -h, 0).y) / 2 / h + o.nz / o.ny)); ev = Math.max(ev, Math.abs((s(0, 0, h).y - s(0, 0, -h).y) / 2 / h - o.vy)); }
  ok(es < 0.05 && ev < 0.1, 'Neigung und Hebung stimmen mit der Form überein', `${es.toFixed(3)}, ${ev.toFixed(3)}`); }
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
