// Wasserkreaturen, denen das Boot ausweichen muss: Rammfisch, Seeschlange, Fangarme, Quallenfelder. Reine Logik ohne Grafik.
// Jede Gefahr kündigt sich an und trifft dann eine feste Stelle oder Linie: Kurs oder Tempo ändern reicht zum Ausweichen.
// Treffer wirken nur als Impuls auf boat.vel und boat.w; Schaden und Effekte gehen als Ereignisse an die Darstellung.
import data from '../data/seamonsters.json';
import { lanes } from './ocean.js';
import { clamp, hashString, lerp, rng } from './noise.js';
const TAU = Math.PI * 2, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), rnd = (a, b) => a + Math.random() * (b - a), r1 = v => Math.round(v * 100) / 100;

const KIND = ['rammfisch', 'seeschlange', 'zugwal', 'riesenrochen'], STATE = ['kreis', 'zielen', 'stoss', 'vorbei', 'ab', 'nahen', 'queren', 'fest']; // Reihenfolge ist Teil der Koop-Nachricht

export function hullLocal(boat, x, z, h = boat.heading()) { const dx = x - boat.pos[0], dz = z - boat.pos[2]; return [dx * Math.cos(h) - dz * Math.sin(h), -dx * Math.sin(h) - dz * Math.cos(h)]; } // [nach Steuerbord, nach vorn]
export function hullGap(boat, x, z, h) { const [s, a] = hullLocal(boat, x, z, h); return Math.hypot(Math.max(0, Math.abs(s) - 0.95), Math.max(0, Math.abs(a) - 2.8)); }

export class SeaMonsters {
  constructor(layout) { // layout: SeaLayout aus core/sealife.js
    this.L = layout; this.data = data; const w = layout.world, r = rng(hashString(w.seed + '|kreaturen')), s = w.boatSpot, dist = (a, x, z) => Math.hypot(a.x - x, a.z - z), h = (x, z) => w.heightAt(x, z);
    const open = (x, z, rad, depth) => { if (h(x, z) > -depth) return false; let n = 0; for (let k = 0; k < 12; k++) for (const q of [0.5, 1]) if (h(x + Math.cos(k * 0.5236) * rad * q, z + Math.sin(k * 0.5236) * rad * q) < -depth * 0.7) n++; return n >= 20; };
    const pick = (n, list, ok, make) => { if (layout.sea.length) for (let t = 0; t < 5000 && list.length < n; t++) { const q = layout.sea[r() * layout.sea.length | 0], u = t / 5000; if (Math.hypot(q[0], q[1]) < (w.core ? w.core - 50 : w.half * 0.92) && ok(q[0], q[1], u)) list.push(make(q[0], q[1])); } };
    const F = data.fangarme, Q = data.quallen; this.lairs = []; this.fields = []; this.time = 0;
    pick(F.count, this.lairs, (x, z, u) => dist(s, x, z) > F.startDistance && open(x, z, F.radius, F.depth) && this.lairs.every(o => dist(o, x, z) > F.distance * (1 - u * 0.5)), (x, z) => ({ x, z, rest: 0, left: F.strikes, next: F.first, awake: false }));
    pick(Q.count, this.fields, (x, z, u) => dist(s, x, z) > Q.startDistance && open(x, z, Q.site, Q.depth) && this.lairs.every(o => dist(o, x, z) > F.radius + Q.site + 15) && this.fields.every(o => dist(o, x, z) > Q.distance * (1 - u * 0.5)), (x, z) => ({ x, z, jelly: [] }));
    // site prüft nur die Mitte, damit die Felder eines Seeds an ihrem Ort bleiben. Die Quallen verteilen sich bis radius, am Ufer entsprechend weniger
    for (const f of this.fields) { const n = Q.each[0] + (r() * (Q.each[1] - Q.each[0] + 1) | 0); for (let t = 0; t < 600 && f.jelly.length < n; t++) { const a = r() * TAU, d = Math.sqrt(r()) * Q.radius, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; if (h(x, z) > -2 || layout.solidNear(x, z, 3) || this.lairs.some(o => dist(o, x, z) < F.radius + 8) || this.fields.some(g => g.jelly.some(o => Math.hypot(o.hx - x, o.hz - z) < Q.spacing))) continue; f.jelly.push({ hx: x, hz: z, x, z, ph: r() * TAU, s: 0.8 + r() * 0.5, gone: 0 }); } }
    this.arms = []; this.giants = []; this.ids = 0; this.giantWait = data.giants.firstAfter; this.hunter = null; this.wait = data.hunt.firstAfter; this.graceT = 0; this.stingT = 0; this.events = [];
  }
  emit(type, o = {}) { this.events.push({ type, ...o }); }
  drain() { const e = this.events; this.events = []; return e; }
  foot(l, k) { const a = k / 8 * TAU, r = data.fangarme.ring; return [l.x + Math.cos(a) * r, l.z + Math.sin(a) * r]; } // Fuß eines der acht Arme einer Krakenstelle
  busy(l, k) { const i = this.lairs.indexOf(l); return this.arms.some(a => a.k === k && a.i === i); }
  deep(x, z, d = data.hunt.minDepth) { return this.L.world.heightAt(x, z) < -d; }

  // ---------- Treffer aufs eigene Boot. Jeder Rechner prüft nur sein eigenes ----------
  shove(boat, dx, dz, D, storm, f = 1) { // (dx,dz) = Stoßrichtung
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const p = D.push * f * this.haste(boat); boat.vel[0] += dx * p; boat.vel[2] += dz * p; const h = boat.heading(), side = dx * Math.cos(h) - dz * Math.sin(h);
    boat.w[2] -= side * D.roll * f * lerp(1, D.stormRoll, storm); boat.w[1] += side * 0.35 * f * (Math.random() < 0.5 ? -1 : 1);
  }
  strike(kind, boat, dx, dz, storm, f = 1) { const D = data[kind]; this.shove(boat, dx, dz, D, storm, f); this.graceT = data.grace; this.emit('treffer', { kind, damage: D.damage * f, x: boat.pos[0], z: boat.pos[2] }); }
  hits(dt, env) {
    const b = env.boat, storm = env.storm || 0, H = this.hunter; this.graceT = Math.max(0, this.graceT - dt); this.stingT = Math.max(0, this.stingT - dt); if (!env.sailing) return; const free = this.graceT <= data.grace - 3.5, h = b.heading();
    if (H?.kind === 'rammfisch' && H.state === 'stoss' && free) { const nx = H.x - Math.sin(H.h) * 1.7, nz = H.z - Math.cos(H.h) * 1.7; if (this.strikes(H) && hullGap(b, nx, nz, h) < 0.75) { const [s, a] = hullLocal(b, nx, nz, h); this.strike('rammfisch', b, -Math.sin(H.h), -Math.cos(H.h), storm, a > 2.2 && Math.abs(s) < 1.3 ? data.rammfisch.bow : 1); this.tell(env, [1]); } }
    if (H?.kind === 'seeschlange' && H.state !== 'ab' && free) { const D = data.seeschlange, P = H.path; if (Math.hypot(b.pos[0] - H.x, b.pos[2] - H.z) < D.length + 8) for (let s = 0; s < D.length; s++) { const i = s * 4, x = P[i], z = P[i + 1]; if (this.hump(H, s) < -0.9 || hullGap(b, x, z, h) > D.radius) continue; const ux = b.pos[0] - x, uz = b.pos[2] - z, l = Math.hypot(ux, uz) || 1; this.strike('seeschlange', b, ux / l + (P[i] - P[i + 2]), uz / l + (P[i + 1] - P[i + 3]), storm); this.tell(env, [2]); break; } }
    const D = data.fangarme; for (const a of this.arms) { const u = a.t - D.warn; if (!a.up || a.hit || !free || u > D.stay) continue; if (a.near) { // schlägt vom Kreis aus der Länge nach aufs Wasser
        if (u < 0.12 || u > 0.7) continue; for (let s = 1.5; s <= D.long; s++) if (hullGap(b, a.x - Math.sin(a.a) * s, a.z - Math.cos(a.a) * s, h) < 0.5) { a.hit = true; this.strike('fangarme', b, -Math.sin(a.a), -Math.cos(a.a), storm); this.tell(env, [3, a.id]); break; } if (a.hit) break; continue; }
      const slam = u < 0.35; if (hullGap(b, a.x, a.z, h) < (slam ? D.hitRadius - 0.95 : 0.6)) { a.hit = true; this.strike('fangarme', b, b.pos[0] - a.x || 0.1, b.pos[2] - a.z || 0.1, storm, slam ? 1 : 0.5); this.tell(env, [3, a.id]); break; } }
    if (this.graceT <= 0) for (const l of this.lairs) { if (l.rest > 0 || Math.hypot(l.x - b.pos[0], l.z - b.pos[2]) > D.wake) continue; for (let k = 0; k < 8; k++) { const [x, z] = this.foot(l, k); if (hullGap(b, x, z, h) < D.brush && !this.busy(l, k)) { this.strike('fangarme', b, b.pos[0] - x || 0.1, b.pos[2] - z || 0.1, storm, 0.5); break; } } } // in einen Arm hineingefahren
    const Q = data.quallen; this.fields.forEach((f, i) => { if (Math.hypot(f.x - b.pos[0], f.z - b.pos[2]) > Q.radius + 12) return; f.jelly.forEach((j, k) => { if (j.gone > 0 || hullGap(b, j.x, j.z, h) > Q.touch * j.s) return; j.gone = Q.gone; b.vel[0] *= Q.slow; b.vel[2] *= Q.slow; const sting = this.stingT <= 0; if (sting) this.stingT = 1.2; this.emit('qualle', { kind: 'quallen', damage: sting ? Q.damage : 0, x: j.x, z: j.z }); this.tell(env, [4, i, k]); }); });
    const on = this.riding(b); if (on?.same) { const p = this.onWave(on, b), goal = this.crest(on, p.side), k = clamp((goal - p.side) * data.giants.hold, -data.giants.holdMax, data.giants.holdMax) * clamp(2 - Math.abs(b.tel.heel || 0) / 14, 0, 1) * dt; b.vel[0] += Math.cos(on.h) * k; b.vel[2] -= Math.sin(on.h) * k; } // Der Kamm drückt sonst seitlich hinaus, ein sanfter Zug zur Kammmitte hält den Ritt lenkbar. Bei starker Krängung lässt er nach, damit er nie zum Kentern beiträgt
    for (const g of this.giants) { const G = data.giants[g.kind], [s, a] = [(b.pos[0] - g.x) * Math.cos(g.h) - (b.pos[2] - g.z) * Math.sin(g.h), -(b.pos[0] - g.x) * Math.sin(g.h) - (b.pos[2] - g.z) * Math.cos(g.h)], q = Math.hypot(Math.max(0, Math.abs(a) - G.half), s) - G.radius - 1; if (q < 0 && g.fade > 0.4) { const k = (s < 0 ? -1 : 1) * Math.min(1, -q) * data.giants.nudge * 4 * dt; b.vel[0] += Math.cos(g.h) * k; b.vel[2] -= Math.sin(g.h) * k; } } // sanft zur Seite gedrückt
  }
  tell(env, a) { if (env.guest) env.report?.(a); else this.act(a); }
  act(a) { // Wirkung eines Treffers auf das Wesen, vom eigenen Boot oder einem Mitspieler gemeldet
    const H = this.hunter; if (a[0] === 1 && H?.kind === 'rammfisch') { H.hits++; if (H.state === 'stoss') { H.hit = true; H.state = 'vorbei'; H.t = 0; } } else if (a[0] === 2 && H?.kind === 'seeschlange') H.hits++; else if (a[0] === 3) { const m = this.arms.find(o => o.id === a[1]); if (m) { m.hit = true; if (m.l) { m.l.hits++; m.l.next += 3.5; } } } else if (a[0] === 4) { const j = this.fields[a[1]]?.jelly[a[2]]; if (j) j.gone = data.quallen.gone; }
  }

  // env: { boat, sailing (eigene Figur im Boot, nicht gekentert), storm 0..1, others: [{boat, sailing}], guest, report(zahlen) }
  update(dt, env) {
    const all = [{ boat: env.boat, sailing: env.sailing }, ...(env.others || [])], storm = env.storm || 0; this.time += dt; this.driftJelly(dt); if (env.guest) this.coast(dt); else { const out = all.filter(o => o.sailing); this.updateArms(dt, out); this.schedule(dt, out, storm); this.updateGiants(dt, out); const H = this.hunter; if (H) (H.kind === 'rammfisch' ? this.shark : this.serpent).call(this, H, dt, this.target(H, out)); }
    this.hits(dt, env);
  }
  target(H, out) { let best = null, bd = 1e9; for (const o of out) { const d = Math.hypot(o.boat.pos[0] - H.x, o.boat.pos[2] - H.z) * (o.boat === H.on ? 0.6 : 1); if (d < bd) { bd = d; best = o.boat; } } if (best) H.on = best; return best; }
  open(b, safe) { const s = this.L.world.boatSpot; return Math.hypot(b.pos[0] - s.x, b.pos[2] - s.z) > safe && this.deep(b.pos[0], b.pos[2]) && Math.abs(b.tel.speed) > data.hunt.minSpeed; }
  schedule(dt, out, storm) {
    if (this.hunter || !out.length) return; const b = out[Math.random() * out.length | 0].boat; if (!this.open(b, data.startSafe) || this.lairs.some(l => Math.hypot(l.x - b.pos[0], l.z - b.pos[2]) < data.fangarme.radius + 30)) return;
    if ((this.wait -= dt) > 0) return; const kind = Math.random() < lerp(data.hunt.serpentChance, data.hunt.serpentStorm, storm) ? 'seeschlange' : 'rammfisch'; if (!this.call(kind, b)) this.wait = 6;
  }
  // Kreatur herbeirufen (Zeitplan oder Testpanel)
  call(kind, b, from) {
    if (data.giants[kind]) return this.callGiant(kind, b, from);
    const h = b.heading(), k0 = this.haste(b), R = kind === 'rammfisch' ? data.rammfisch.circle + 14 : data.seeschlange.from * k0; for (let k = 0; k < 24; k++) {
      const side = Math.random() < 0.5 ? 1 : -1, a = h + side * (kind === 'rammfisch' ? rnd(1.4, 2.8) : rnd(0.7, 1.35)), x = b.pos[0] - Math.sin(a) * R, z = b.pos[2] - Math.cos(a) * R; if (!this.deep(x, z) || !this.deep((x + b.pos[0]) / 2, (z + b.pos[2]) / 2)) continue;
      const H = this.hunter = { id: ++this.ids, kind, state: kind === 'rammfisch' ? 'kreis' : 'nahen', t: 0, x, z, h: Math.atan2(-(b.pos[0] - x), -(b.pos[2] - z)), v: 0, hits: 0, n: 0, dir: side, y: -2.5, shallow: 0, hit: false, until: rnd(...data.rammfisch.circleTime), S: 0, dive: 1, acc: 0, on: b, k: k0 };
      if (kind === 'seeschlange') { H.path = []; const n = Math.ceil(data.seeschlange.length / 0.5) + 2; for (let i = 0; i < n; i++) H.path.push(x + Math.sin(H.h) * i * 0.5, z + Math.cos(H.h) * i * 0.5); } this.emit('kommt', { kind, x, z }); return true;
    } return false;
  }
  leave(H, why) { if (H.state === 'ab') return; H.state = 'ab'; H.t = 0; H.why = why === 'geschafft' && H.hits ? 'satt' : why; this.emit(H.why === 'geschafft' ? 'geschafft' : 'weg', { kind: H.kind, why: H.why, x: H.x, z: H.z }); }
  end() { this.hunter = null; this.wait = rnd(...data.hunt.pause); }
  // Vorhaltepunkt: wo das Boot ist, wenn ein gerader Angriff mit Tempo v dort ankommt
  lead(H, b, v) { let T = 0; for (let i = 0; i < 4; i++) T = Math.hypot(b.pos[0] + b.vel[0] * T - H.x, b.pos[2] + b.vel[2] * T - H.z) / v; return [b.pos[0] + b.vel[0] * T, b.pos[2] + b.vel[2] * T]; }
  haste(b) { return clamp(Math.hypot(b.vel[0], b.vel[2]) / data.hunt.pace, 1, data.hunt.maxPace); } // Jäger sind gegen schnelle Boote entsprechend schneller und greifen aus größerer Entfernung an
  watch(H, dt, b) { if (b && H.state !== 'queren') H.k += (this.haste(b) - H.k) * Math.min(1, dt * 0.8); if (!b) { this.leave(H, 'ruhe'); return; } H.shallow = this.deep(b.pos[0], b.pos[2], 2.6) ? 0 : H.shallow + dt; if (H.shallow > data.hunt.shallowTime) this.leave(H, 'flach'); }
  steer(H, a, rate, dt) { H.h = wrap(H.h + clamp(wrap(a - H.h), -rate * dt, rate * dt)); }
  advance(H, v, dt) { H.v = v; H.S += v * dt; H.x -= Math.sin(H.h) * v * dt; H.z -= Math.cos(H.h) * v * dt; }
  trail(H, dt) { const P = H.path; H.acc += H.v * dt; while (H.acc >= 0.5) { H.acc -= 0.5; P.unshift(H.x, H.z); P.length -= 2; } }

  shark(H, dt, b) {
    const D = data.rammfisch, px = b?.pos[0] ?? H.x + 1, pz = b?.pos[2] ?? H.z, dx = px - H.x, dz = pz - H.z, d = Math.hypot(dx, dz), to = Math.atan2(-dx, -dz); H.t += dt; if (H.state !== 'ab' && H.state !== 'stoss' && H.state !== 'fest') this.watch(H, dt, b);
    const ty = { kreis: -0.75, zielen: -0.35, fest: -0.2, stoss: H.state === 'stoss' && !this.strikes(H) ? -1.1 : 0.1, vorbei: -1.2, ab: -4 }[H.state]; H.y += (ty - H.y) * (1 - Math.exp(-dt * (H.state === 'stoss' ? 9 : 2.5)));
    if (b) { const k = Math.min(1, dt / 1.5); H.bx = (H.bx ?? b.vel[0]) + (b.vel[0] - (H.bx ?? b.vel[0])) * k; H.bz = (H.bz ?? b.vel[2]) + (b.vel[2] - (H.bz ?? b.vel[2])) * k; } // gemittelte Fahrt, sonst verfehlt er im Seegang von selbst
    if (H.state === 'kreis') { // zieht seine Runden, Rückenflosse sichtbar
      const off = clamp((d - D.circle) / 9, -1, 1); this.steer(H, to + H.dir * (Math.PI / 2) * (1 - off), 2.4 * H.k, dt); this.advance(H, D.circleSpeed * H.k + clamp(d - D.circle, 0, 12) * 0.4 * H.k, dt);
      const front = b ? hullLocal(b, H.x, H.z)[1] : 0; if (H.t > H.until && d > 18 && d < 38 && (front > 8 || H.t > H.until + 8) && this.deep(H.x, H.z, 3)) { H.state = 'zielen'; H.t = 0; this.emit('peilt', { kind: 'rammfisch', x: H.x, z: H.z }); } // greift möglichst von schräg vorn an, dort sieht man ihn
    } else if (H.state === 'zielen') { // folgt dem Boot kurz mit dem Blick. Dann rastet das Ziel ein: die Stelle, an der das Boot bei gleicher Fahrt in react Sekunden ist
      this.steer(H, to, 5, dt); this.advance(H, 1.2, dt);
      if (H.t > D.warn) { H.aim = [px + H.bx * D.react, pz + H.bz * D.react]; H.dist = Math.hypot(H.aim[0] - H.x, H.aim[1] - H.z); H.dash = Math.min(D.dash, H.dist / D.speed); H.state = 'fest'; H.t = 0; this.emit('warnt', { kind: 'rammfisch', x: H.x, z: H.z }); }
    } else if (H.state === 'fest') { // Ziel steht fest, ab hier wird nichts mehr nachgeführt
      const g = Math.atan2(-(H.aim[0] - H.x), -(H.aim[1] - H.z)); this.steer(H, g, 4, dt); this.advance(H, 0, dt);
      if (H.t > D.react - H.dash) { H.h = g; H.state = 'stoss'; H.t = 0; H.run = 0; H.hit = false; H.n++; this.emit('stoss', { kind: 'rammfisch', x: H.x, z: H.z }); }
    } else if (H.state === 'stoss') { // feste Linie, trifft react Sekunden nach dem Einrasten am Zielpunkt ein
      const v = H.dist / H.dash; this.advance(H, v, dt); H.run += v * dt; if (H.run > H.dist + D.over || (H.run > 12 && !this.deep(H.x, H.z, 1.6))) { H.state = 'vorbei'; H.t = 0; this.emit('verfehlt', { kind: 'rammfisch', x: H.x, z: H.z }); }
    } else if (H.state === 'vorbei') { this.steer(H, H.hit ? wrap(to + Math.PI) : to + H.dir * 1.4, 1.2, dt); this.advance(H, 8 * H.k, dt); if (H.t > D.past) { if (H.hits >= D.maxHits) this.leave(H, 'satt'); else if (H.n >= D.charges) this.leave(H, 'geschafft'); else { H.state = 'kreis'; H.t = 0; H.until = rnd(...D.circleTime); H.dir = wrap(H.h - to) > 0 ? 1 : -1; } } }
    else { this.steer(H, to + Math.PI, 1.5, dt); this.advance(H, 8, dt); if (H.t > 5) this.end(); }
  }
  // Höhe des Schlangenkörpers an Bahnlänge S: feste Buckel, durch die der Körper gleitet
  hump(H, back) { const W = data.seeschlange.wave; return 1.05 * Math.sin((H.S - back) / W * TAU) - 0.1 - H.dive * 4; }
  strikes(H) { return !H.aim || Math.hypot(H.x - H.aim[0], H.z - H.aim[1]) < data.rammfisch.zone; } // Der Fisch schwimmt tief an und taucht nur im roten Ring auf: Wer aus dem Ring ist, ist sicher
  // Zielpunkt des Rammfischs: [x, z, Sekunden bis zum Aufprall], solange er feststeht
  mark() { const H = this.hunter, D = data.rammfisch; if (!H?.aim || (H.state !== 'fest' && H.state !== 'stoss')) return null; const left = H.state === 'fest' ? D.react - H.t : H.dash - H.t; return left > -0.3 ? [H.aim[0], H.aim[1], left] : null; }
  serpent(H, dt, b) {
    const D = data.seeschlange; H.t += dt; H.dive = clamp(H.dive + (H.state === 'ab' ? dt / 3 : -dt / 2.5), 0, 1.4); if (H.state !== 'ab') this.watch(H, dt, b);
    if (H.state === 'nahen') { const d = Math.hypot(b.pos[0] - H.x, b.pos[2] - H.z), p = this.lead(H, b, D.speed * H.k); this.steer(H, Math.atan2(-(p[0] - H.x), -(p[1] - H.z)), D.turn, dt); if (d < D.lock * H.k) { H.state = 'queren'; H.t = 0; H.run = 0; this.emit('warnt', { kind: 'seeschlange', x: H.x, z: H.z }); } }
    else if (H.state === 'queren') { H.run += D.speed * H.k * dt; if (H.run > (D.lock + D.past) * H.k) { H.n++; if (H.hits >= 2) this.leave(H, 'satt'); else if (H.n >= D.passes) this.leave(H, 'geschafft'); else { H.state = 'nahen'; H.t = 0; } } }
    else if (H.t > 6) return this.end();
    this.advance(H, D.speed * H.k, dt); this.trail(H, dt);
  }
  updateArms(dt, out) {
    const D = data.fangarme;
    for (const l of this.lairs) {
      if (l.rest > 0) { l.rest -= dt; continue; } let b = null, bd = D.wake; for (const o of out) { const d = Math.hypot(l.x - o.boat.pos[0], l.z - o.boat.pos[2]); if (d < bd) { bd = d; b = o.boat; } }
      const done = () => { l.awake = false; this.emit(l.hits ? 'weg' : 'geschafft', { kind: 'fangarme', why: l.hits ? 'satt' : 'geschafft', x: l.on.pos[0], z: l.on.pos[2] }); };
      if (!b) { if (l.awake) { if (l.left < D.strikes && out.length) { done(); l.rest = 25; } l.awake = false; l.left = D.strikes; } continue; } l.on = b;
      if (!l.awake) { l.awake = true; l.hits = 0; l.next = D.first; l.left = D.strikes; this.emit('kommt', { kind: 'fangarme', x: l.x, z: l.z }); }
      if ((l.next -= dt) > 0) continue; l.next = rnd(...D.every); if (--l.left < 0) { l.rest = D.rest; done(); continue; }
      const x = b.pos[0] + b.vel[0] * D.warn + rnd(-0.8, 0.8), z = b.pos[2] + b.vel[2] * D.warn + rnd(-0.8, 0.8); if (!this.deep(x, z, 2.5)) continue;
      // Es greift der freie Arm, der dem Ziel am nächsten steht. Reicht er vom Kreis aus hin, schlägt er von dort; sonst taucht er ab und schießt neben dem Boot hoch
      let k = -1, kd = 1e9; for (let q = 0; q < 8; q++) { const [u, v] = this.foot(l, q), d = Math.hypot(u - x, v - z); if (d < kd && !this.busy(l, q)) { kd = d; k = q; } } if (k < 0) continue; const [fx, fz] = this.foot(l, k), near = kd < D.near, i = this.lairs.indexOf(l);
      this.arms.push({ id: ++this.ids, x: near ? fx : x, z: near ? fz : z, t: 0, up: false, hit: false, a: near ? Math.atan2(fx - x, fz - z) : Math.atan2(-(b.pos[0] - x), -(b.pos[2] - z)), l, k, i, near }); this.emit('warnt', { kind: 'fangarme', x, z });
    }
    this.tickArms(dt);
  }
  tickArms(dt) { const D = data.fangarme; for (let i = this.arms.length - 1; i >= 0; i--) { const a = this.arms[i]; a.t += dt; if (!a.up && a.t >= D.warn) { a.up = true; const s = a.near ? 5 : 0; this.emit('schlag', { kind: 'fangarme', x: a.x - Math.sin(a.a) * s, z: a.z - Math.cos(a.a) * s }); } if (a.t > D.warn + D.stay + 1) this.arms.splice(i, 1); } }
  driftJelly(dt) { const Q = data.quallen, t = this.time; for (const f of this.fields) for (const j of f.jelly) { if (j.gone > 0) j.gone -= dt; else { j.x = j.hx + Math.sin(t * 0.13 + j.ph) * Q.drift; j.z = j.hz + Math.cos(t * 0.11 + j.ph * 1.7) * Q.drift; } } }

  // ---------- Großtiere: ziehen schnell vorbei, ihre Bugwelle schiebt oder bremst das Boot. Die Welle selbst liegt in core/ocean.js ----------
  updateGiants(dt, out) {
    const D = data.giants; if (out.length && !this.giants.length) { const b = out[Math.random() * out.length | 0].boat; if (this.open(b, D.startSafe) && (this.giantWait -= dt) <= 0 && !this.callGiant(Math.random() < 0.6 ? 'zugwal' : 'riesenrochen', b)) this.giantWait = 5; }
    for (let i = this.giants.length - 1; i >= 0; i--) { const g = this.giants[i]; if (g.same) this.pace(g, dt, out); this.moveGiant(g, dt); const near = g.same ? 14 : 45; if (g.t < g.end - D.fade && !this.deep(g.x - Math.sin(g.h) * near, g.z - Math.cos(g.h) * near, g.same ? D.shoal : 5)) g.end = g.t + D.fade; if (g.t > g.end) { this.giants.splice(i, 1); this.giantWait = rnd(...D.pause); } }
  }
  // Von hinten: holt zügig auf, läuft dann knapp schneller als das Boot weiter und schwingt leicht hin und her. Wer mitlenkt, bleibt auf der Welle.
  pace(g, dt, out) {
    const D = data.giants, back = g.met && g.t - g.met < D.sure ? -D.wait : -8; let near = null; for (const o of out) { const p = this.onWave(g, o.boat); p.b = o.boat; p.v = -Math.sin(g.h) * o.boat.vel[0] - Math.cos(g.h) * o.boat.vel[2]; if (Math.abs(p.side) < D.keep && p.front > back && (!near || p.front < near.front)) near = p; }
    // In den ersten Sekunden (sure) wartet es auch auf langsame Boote, danach nicht mehr.
    // Hält den Kamm knapp hinter dem Reiter: wird er schneller, zieht das Tier mit; fällt er aus der Welle, zieht es davon
    const want = near && near.front < D.rideFrom ? clamp(near.v + (near.front - D.rideGap) * D.grip, g.ride * (g.met && g.t - g.met > D.sure ? D.rideMin : D.rideSlow), g.ride * D.rideMax) : g.fast; g.v += clamp(want - g.v, -D.brake * dt, D.brake * dt); if (near && near.front < D.rideFrom && !g.met) { g.met = g.t; g.end = Math.max(g.end, g.t + D.rideTime); }
    // Kurs: folgt dem Reiter, damit Lenken nicht gleich aus der Welle wirft, und biegt vor flachem Wasser ab, statt mitten im Ritt abzutauchen
    if (!g.met) return; let goal = g.h; if (near && near.front < D.rideFrom + 6) { const b = near.b, c = Math.hypot(b.vel[0], b.vel[2]) > 2 ? Math.atan2(-b.vel[0], -b.vel[2]) : b.heading(); if (Math.abs(wrap(c - g.h)) < D.let) goal = c - clamp((near.side - this.crest(g, near.side)) * D.center, -0.4, 0.4); } // wer deutlich abdreht, verlässt die Welle
    const a = this.clearWay(g, wrap(goal + g.turn * Math.cos((g.t - g.met) / D.swing * TAU))); g.h = wrap(g.h + clamp(wrap(a - g.h), -D.follow * dt, D.follow * dt));
  }
  // Kurs möglichst nah an a, auf dem auch die Kämme neben dem Tier tiefes Wasser haben
  clearWay(g, a) {
    const D = data.giants, run = h => { let q = 14; for (; q <= D.look; q += 8) if (!this.deep(g.x - Math.sin(h) * q, g.z - Math.cos(h) * q, D.shoal)) break; return q; }; let best = a, far = run(a); if (far > D.look) return a;
    for (let i = 1; i <= 8; i++) for (const k of [-1, 1]) { const h = a + k * i * 0.2, q = run(h); if (q > D.look) return h; if (q > far + 8) { far = q; best = h; } } return best;
  }
  // Lage eines Boots zur Welle: front = Meter vor dem Kamm, side = Meter neben der Bahn, lane = Höhe des Kamms dort (0 = in der Gasse)
  onWave(g, b) { const G = data.giants[g.kind], [side, a] = hullLocal({ pos: [g.x, 0, g.z] }, b.pos[0], b.pos[2], g.h); return { side, front: a - G.half + G.curve * (Math.sqrt(side * side + 1) - 1), lane: lanes(side, G.gap).m * Math.exp(-side * side / (G.wide * G.wide)) }; }
  crest(g, side) { const w = data.giants[g.kind].gap; return (Math.floor(Math.abs(side) / w) + 0.5) * w * (side < 0 ? -1 : 1); } // Mitte des Kamms, der dem Boot am nächsten ist
  // Reitet das Boot gerade auf einer Welle?
  riding(b) { for (const g of this.giants) { const p = this.onWave(g, b), v = -Math.sin(g.h) * b.vel[0] - Math.cos(g.h) * b.vel[2]; if (g.fade > 0.5 && p.front > -5 && p.front < 20 && Math.abs(p.lane) > 0.12 && v > g.v * 0.7) return g; } return null; }
  moveGiant(g, dt) { const F = data.giants.fade; g.t += dt; g.x -= Math.sin(g.h) * g.v * dt; g.z -= Math.cos(g.h) * g.v * dt; g.fade = clamp(Math.min(g.t, g.end - g.t) / F, 0, 1); }
  callGiant(kind, b, from) { // from: 'hinten' | 'vorn', sonst Zufall
    const D = data.giants, h = b.heading(), G = D[kind], sp = Math.max(0, -Math.sin(h) * b.vel[0] - Math.cos(h) * b.vel[2]), same = from ? from === 'hinten' : Math.random() < D.same; for (let k = 0; k < 60; k++) {
      const near = lerp(1, 0.5, k / 59), ride = clamp(Math.max(rnd(...G.speed), sp * D.lead), 0, D.maxRide), v = same ? ride + D.chase : rnd(...G.speed), gh = wrap(h + (same ? rnd(-0.1, 0.1) : Math.PI + rnd(-0.12, 0.12))), side = (Math.random() < 0.5 ? -1 : 1) * rnd(...(same ? D.side : D.sideFront)), T = same ? D.behind * near / Math.max(3, v - sp) : D.ahead * near / (v + sp); // T: Zeit bis zur Begegnung; near: in engem Wasser taucht es näher auf
      const mx = b.pos[0] - Math.sin(h) * sp * T + Math.cos(h) * side, mz = b.pos[2] - Math.cos(h) * sp * T - Math.sin(h) * side, x = mx + Math.sin(gh) * v * T, z = mz + Math.cos(gh) * v * T; let ok = true; for (let q = 0; q <= v * T + 30 && ok; q += 9) ok = this.deep(x - Math.sin(gh) * q, z - Math.cos(gh) * q, D.depth) && !this.L.solidNear(x - Math.sin(gh) * q, z - Math.cos(gh) * q, 9); if (!ok) continue;
      this.giants.push({ id: ++this.ids, kind, x, z, h: gh, v, t: 0, end: Math.max(D.time, T + 14), fade: 0, same, pull: this.haste(b), ride, fast: v, turn: (Math.random() < 0.5 ? -1 : 1) * D.turn }); this.emit('kommt', { kind, x, z, same }); return true;
    } return false;
  }
  // Wellen für ocean.setPackets: vorderster Kamm knapp vor dem Tier, Länge passend zum Tempo (Tiefwasser: 2πv²/g)
  packets() {
    const o = [], add = (g, v, amp, half, long, wide, curve, flow, k, gap = 0) => { if (k < 0.02) return; const dx = -Math.sin(g.h), dz = -Math.cos(g.h); o.push({ x: g.x + dx * half, z: g.z + dz * half, dx, dz, v, amp: amp * k, len: Math.min(data.giants.maxLen, TAU * v * v / 9.81), long, wide, curve, gap, flow: flow * k }); };
    for (const g of this.giants) { const G = data.giants[g.kind]; add(g, g.v, G.amp, G.half, G.long, G.wide, G.curve, G.flow * (g.same ? Math.max(1, g.v / G.speed[0]) : g.pull || 1), g.fade, G.gap); }
    const H = this.hunter; if (H?.kind === 'rammfisch' && H.state === 'stoss') add(H, H.v || 1, data.rammfisch.amp, 1.6, 14, 4.5, 0.7, 0.3, clamp(H.t * 2, 0, 1)); if (H?.kind === 'seeschlange') add(H, H.v || 1, data.seeschlange.amp, 1, 26, 7, 0.6, 0.5, clamp(1 - H.dive, 0, 1)); return o.slice(0, 6);
  }

  // ---------- Multiplayer: der Gastgeber rechnet und schickt snapshot(), Gäste übernehmen mit apply() und rechnen nur kurz weiter ----------
  coast(dt) { const H = this.hunter; if (H) { H.t += dt; this.advance(H, H.v, dt); if (H.path) this.trail(H, dt); } for (const g of this.giants) this.moveGiant(g, dt); this.tickArms(dt); }
  snapshot() {
    const H = this.hunter; return { t: r1(this.time), h: H && [H.id, KIND.indexOf(H.kind), STATE.indexOf(H.state), H.t, H.x, H.z, H.h, H.v, H.y, H.S, H.dive, H.acc, H.why === 'geschafft' ? 1 : 0, ...(H.path ? H.path.filter((_, i) => i % 8 < 2) : H.aim ? [...H.aim, H.dash] : [])].map(r1), a: this.arms.map(a => [a.id, a.x, a.z, a.t, a.a, a.k ?? -1, a.i ?? -1, a.near ? 1 : 0].map(r1)), g: this.giants.map(g => [g.id, KIND.indexOf(g.kind), g.x, g.z, g.h, g.v, g.t, g.end, g.same ? 1 : 0, g.pull].map(r1)),
      j: this.fields.flatMap((f, i) => f.jelly.flatMap((j, k) => j.gone > 0 ? [[i, k, Math.ceil(j.gone)]] : [])), l: this.lairs.map(l => l.rest > 0 ? 1 : 0) };
  }
  apply(s) {
    const num = a => Array.isArray(a) && a.every(Number.isFinite), list = (a, n) => (Array.isArray(a) ? a : []).filter(x => num(x) && x.length >= n).slice(0, 200); if (!s || !Number.isFinite(s.t)) return; this.time = s.t; const old = this.hunter;
    if (num(s.h) && s.h.length > 12) { const [id, kind, state, t, x, z, h, v, y, S, dive, acc, won, ...p] = s.h, H = { id, kind: KIND[kind], state: STATE[state], t, x, z, h, v, y, S, dive, acc, hits: 0 }; if (H.kind === 'rammfisch' && p.length > 2) { H.aim = [p[0], p[1]]; H.dash = p[2]; } if (H.kind === 'seeschlange') { if (p.length < 8) return; const n = Math.ceil(data.seeschlange.length / 0.5) + 2, q = H.path = []; for (let i = 0; q.length < n * 2; i += 2) for (let k = 0; k < 4 && q.length < n * 2; k++) { const a = Math.min(i, p.length - 2), b = Math.min(i + 2, p.length - 2); q.push(lerp(p[a], p[b], k / 4), lerp(p[a + 1], p[b + 1], k / 4)); } }
      this.hunter = H; if (old?.id !== id) this.emit('kommt', { kind: H.kind, x, z }); else if (old.state !== H.state) { const e = { zielen: 'peilt', fest: 'warnt', queren: 'warnt', stoss: 'stoss', ab: won ? 'geschafft' : 'weg' }[H.state]; if (e) this.emit(e, { kind: H.kind, x, z, why: won ? 'geschafft' : 'satt' }); }
    } else this.hunter = null;
    const was = new Map(this.arms.map(a => [a.id, a])); this.arms = list(s.a, 5).map(([id, x, z, t, a, k, i, near]) => { const o = was.get(id); if (!o) this.emit('warnt', { kind: 'fangarme', x, z }); return { id, x, z, t: Math.max(t, o?.t || 0), a, k, i, near: !!near, up: o?.up || t > data.fangarme.warn + 0.4, hit: o?.hit || false }; });
    const gs = new Set(this.giants.map(g => g.id)); this.giants = list(s.g, 8).map(([id, kind, x, z, h, v, t, end, same, pull]) => { if (!gs.has(id)) this.emit('kommt', { kind: KIND[kind], x, z, same: !!same }); return { id, kind: KIND[kind], x, z, h, v, t, end, same: !!same, pull, fade: clamp(Math.min(t, end - t) / data.giants.fade, 0, 1) }; }).filter(g => data.giants[g.kind]);
    if (Array.isArray(s.l)) this.lairs.forEach((l, i) => { l.rest = s.l[i] ? 1 : 0; }); for (const f of this.fields) for (const j of f.jelly) if (j.gone < data.quallen.gone - 2) j.gone = 0; for (const [i, k, g] of list(s.j, 3)) { const j = this.fields[i]?.jelly[k]; if (j) j.gone = g; }
  }
}
export { data as monsterData };
