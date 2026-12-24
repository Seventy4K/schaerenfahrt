// An Bord: auf jedem Schiff stehen und laufen (player.deck) oder als Mitfahrer auf einer Bank sitzen (player.mode 'gast', player.ride).
// Wer an Bord ist, wird in den Koordinaten des Schiffs geführt. So bleibt er bei Seegang und voller Fahrt an seinem Platz, auf jedem Rechner.
import * as THREE from 'three';
import data from '../data/aboard.json';
import { hullOf } from '../core/ships.js';
import { clamp, lerp } from '../core/noise.js';
import { FLOOR } from './shipHull.js';

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _u = new THREE.Vector3(), SHAPES = new Map();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// Maße eines Schiffstyps: Boden, Bänke, Sitzplätze der Mitfahrer
export function layout(d) {
  let s = SHAPES.get(d.nr); if (s) return s;
  const H = hullOf(d), L = d.look, [sy, sz] = L.seat, floor = sy + FLOOR, mz = L.mast.z, benches = [...L.benches.map(([z, w, y = sy]) => [z, w / 2 + 0.04, y]), [sz - 1.37, 0.18, sy], [sz + 0.06, 0.25, sy]], seats = [];
  for (const [z,, y] of benches.slice(0, L.benches.length).filter(b => b[0] < mz - 0.4).sort((a, b) => b[0] - a[0])) for (const x of H.widthAt(z / H.hl, y) > 0.62 ? [0.32, -0.32] : [0]) seats.push([x, y, z]);
  SHAPES.set(d.nr, s = { H, floor, mz, benches, seats }); return s;
}
const quat = b => _q.set(b.q[0], b.q[1], b.q[2], b.q[3]);
export const toWorld = (b, x, y, z, out) => out.set(x, y, z).applyQuaternion(quat(b)).add(_u.set(b.pos[0], b.pos[1], b.pos[2]));
export const toLocal = (b, x, y, z, out) => out.set(x - b.pos[0], y - b.pos[1], z - b.pos[2]).applyQuaternion(quat(b).invert());
const heading = b => b.heading();
export const upright = b => !b.capsized && 1 - 2 * (b.q[0] ** 2 + b.q[2] ** 2) > 0.45;
const floorAt = (S, z) => { let y = Math.max(S.floor, S.H.keelAt(z / S.H.hl) + 0.06); for (const [bz, w, by] of S.benches) if (Math.abs(z - bz) < w) y = by + 0.03; return y; };
const roomAt = (S, z) => Math.max(0.05, S.H.widthAt(clamp(z / S.H.hl, -1, 1), S.floor + 0.35) - data.edge);

export class Aboard {
  constructor(ctx) { this.ctx = ctx; this._l = new THREE.Vector3(); }
  // alle Schiffe: {nr, boat, mate}. nr = Platz des Besitzers, für alle gleich
  get ships() { const c = this.ctx, k = c.coop, l = [{ nr: k?.on ? k.seat : 0, boat: c.boat, mate: null }]; if (k?.on) for (const m of k.list) if (m.fig) l.push({ nr: m.seat, boat: m.own.boat, mate: m }); return l; }
  ship(nr) { return this.ships.find(s => s.nr === nr) || null; }
  // Deck an dieser Stelle der Welt: {y, l (Ort im Schiff)} oder null
  surface(b, x, z, y0) {
    const l = this._l, S = layout(b.d); if (Math.abs(x - b.pos[0]) + Math.abs(z - b.pos[2]) > S.H.hl * 1.6 || !upright(b)) return null; let y = y0 ?? b.pos[1];
    for (let i = 0; i < 3; i++) { toLocal(b, x, y, z, l); y += (floorAt(S, l.z) - l.y) / (1 - 2 * (b.q[0] ** 2 + b.q[2] ** 2)); }
    const t = Math.abs(l.z) / S.H.hl; return t < 0.95 && Math.abs(l.x) < S.H.beamAt(t) ? { y, l, S } : null;
  }
  // Boden unter einer Figur: Gelände, oder das Deck, wenn die Füße hoch genug sind
  floor(p, x, z) {
    const g = p._ground(x, z); if (p.mode !== 'land') return g; let y = g;
    for (const s of p.deck ? [p.deck] : this.ships) { const f = this.surface(s.boat, x, z); if (f && f.y > y && p.pos.y > f.y - (p.deck ? 1.2 : 0.6)) y = f.y; } return y;
  }
  // aus dem Wasser: Stelle an Bord, an der man sich hochziehen kann
  grab(x, z, y) { for (const s of this.ships) { const f = this.surface(s.boat, x, z); if (f && f.y > y - 0.8 && f.y < y + 1.9 && Math.abs(s.boat.tel.speed) < data.slow) { const q = this.keepIn(f.S, f.l.x, f.l.z); return { s, l: new THREE.Vector3(q[0], floorAt(f.S, q[1]), q[1]) }; } } return null; }
  keepIn(S, x, z) { // Bordwand und Mast
    z = clamp(z, -S.H.hl * data.ends, S.H.hl * data.ends); const w = roomAt(S, z); x = clamp(x, -w, w); const dz = z - S.mz, d = Math.hypot(x, dz);
    if (d < data.mast) { const k = data.mast / (d || 1e-3); x = d ? x * k : data.mast; z = S.mz + dz * k; const v = roomAt(S, z); if (Math.abs(x) > v) x = clamp(x, -v, v); } return [x, z];
  }
  fence(p, x, z) { // Laufen endet an der Bordwand, ein Sprung trägt darüber
    const b = p.deck.boat, S = layout(b.d), l = toLocal(b, x, p.pos.y, z, this._l), over = !p.grounded && l.y > S.H.sheerAt(clamp(l.z / S.H.hl, -1, 1)) - data.rail; if (over) return [x, z];
    const q = this.keepIn(S, l.x, l.z); if (Math.abs(q[0] - l.x) + Math.abs(q[1] - l.z) < 1e-4) return [x, z]; toWorld(b, q[0], l.y, q[1], _p); return [_p.x, _p.z];
  }
  // vor der Bewegung: Das Schiff nimmt die Figur mit
  carry(p) {
    const k = p.climb?.s ? p.climb : p.deck; if (!k) return; const s = this.ship(p.climb?.s ? k.s.nr : k.nr);
    if (!s || !upright(s.boat)) { if (p.climb?.s) p.climb = null; this.drop(p); return; }
    if (p.climb?.s) return p.climbed = true, void toWorld(s.boat, k.l.x, k.l.y, k.l.z, k.b);
    const b = k.boat = s.boat, h = heading(b), d = wrap(h - k.h); toWorld(b, k.l.x, k.l.y, k.l.z, _p); const dx = _p.x - p.pos.x, dy = _p.y - p.pos.y, dz = _p.z - p.pos.z; p.pos.copy(_p); k.h = h; p.heading = wrap(p.heading + d); p.yaw = wrap(p.yaw + d);
    const K = p.cam; if (K?.init) { K.p.x += dx; K.p.y += dy; K.p.z += dz; }
  }
  // nach der Bewegung: an Bord gekommen, weiter an Bord oder von Bord?
  settle(p) {
    const P = p.pos, was = p.deck; if (p.climb) return; const still = p.climbed; p.climbed = false; if (p.mode !== 'land') { p.deck = null; return; }
    let on = null; for (const s of was ? [was] : this.ships) { const f = this.surface(s.boat, P.x, P.z); if (f && (was ? P.y > f.y - 0.6 : p.grounded && Math.abs(P.y - f.y) < 0.12 && P.y - p._ground(P.x, P.z) > 0.03)) { on = s; break; } }
    if (!on) return this.drop(p); const b = on.boat, v = this.drift(on);
    if (!was) { if (still) p.vel.set(0, 0, 0); else { p.vel.x -= v[0]; p.vel.z -= v[1]; } const l = Math.hypot(p.vel.x, p.vel.z); if (l > 8) { p.vel.x *= 8 / l; p.vel.z *= 8 / l; } p.deck = { nr: on.nr, boat: b, h: heading(b), l: new THREE.Vector3() }; } toLocal(b, P.x, P.y, P.z, p.deck.l);
  }
  drop(p) { const k = p.deck; if (!k) return; p.deck = null; const s = this.ship(k.nr); if (s && upright(s.boat)) { const v = this.drift(s); p.vel.x += v[0]; p.vel.z += v[1]; } }
  drift(s) { if (!s.mate) return [s.boat.vel[0], s.boat.vel[2]]; const v = s.boat.tel, h = heading(s.boat); return [-Math.sin(h) * v.speed, -Math.cos(h) * v.speed]; }

  // ---- Mitfahren auf der Bank
  taken(nr) { const l = new Set(); for (const m of this.ctx.coop?.list || []) if (m.fig?.mode === 'gast' && m.fig.ride?.nr === nr) l.add(m.fig.ride.idx); return l; }
  free(s) { const t = this.taken(s.nr); return layout(s.boat.d).seats.findIndex((_, i) => !t.has(i)); }
  // Schiff eines Mitspielers in Reichweite
  near(p) {
    if (p.deck) { const s = this.ship(p.deck.nr); return s?.mate ? s : null; } const own = this.ctx.boat, D = b => Math.hypot(b.pos[0] - p.pos.x, b.pos[2] - p.pos.z) - b.d.length / 2; let best = null, bd = data.boarding;
    for (const s of this.ships) if (s.mate && !s.mate.away && upright(s.boat) && Math.abs(s.boat.tel.speed) < data.slow) { const d = D(s.boat); if (d < bd) { bd = d; best = s; } } return best && bd < D(own) ? best : null;
  }
  prompt(p) { // {label, act} für die F-Taste
    if (p.mode === 'gast') return { label: 'Aufstehen', act: () => this.stand(p) }; const s = this.near(p); if (!s) return null; const i = this.free(s);
    return i < 0 ? null : { label: p.deck ? 'Hinsetzen' : `Bei ${s.mate.name} mitfahren`, act: () => this.sit(p, s) };
  }
  sit(p, s, idx = this.free(s)) { if (idx < 0) return false; p._reset(); p._detach(); p.mode = 'gast'; p.gear(false); p.vel.set(0, 0, 0); p.ride = { nr: s.nr, idx, boat: s.boat, h: heading(s.boat) }; p.heading = p.yaw = p.ride.h; p.pitch = -0.25; this.place(p); return true; }
  stand(p) { const r = p.ride, s = r && this.ship(r.nr); p._reset(); p._detach(); p.mode = 'land'; p.gear(true); if (!s || !upright(s.boat)) { p.grounded = false; return; } const S = layout(s.boat.d), [x, y, z] = S.seats[r.idx] || S.seats[0]; p.deck = { nr: s.nr, boat: s.boat, h: heading(s.boat), l: new THREE.Vector3(x, y + 0.03, z) }; toWorld(s.boat, x, y + 0.03, z, p.pos); p.grounded = true; }
  place(p) { const r = p.ride, S = layout(r.boat.d), [x, y, z] = S.seats[r.idx] || S.seats[0]; r.lean = lerp(r.lean || 0, p.leaning ? Math.sign(r.boat.tel.heel || 0) : 0, 0.12); const o = -r.lean * 0.4; toWorld(r.boat, clamp(x + o, -0.9, 0.9), y + Math.abs(o) * 0.3, z, p.pos); p.m.root.position.copy(p.pos); p.m.root.quaternion.copy(quat(r.boat)); }
  // eigene Figur, je Bild
  seat(p, dt) {
    const r = p.ride, s = this.ship(r.nr), c = this.ctx, k = c.input; if (!s || !upright(s.boat)) { const gone = !s; this.stand(p); return c.toast?.(gone ? 'Das Boot ist weg. Mit H rufst du deins.' : 'Gekentert! Schwimm zurück zum Boot, sobald es wieder aufrecht liegt.', 4); }
    for (const m of c.coop?.list || []) if (m.fig?.mode === 'gast' && m.fig.ride?.nr === r.nr && m.fig.ride.idx === r.idx && m.seat < c.coop.seat) { const i = this.free(s); if (i < 0) return this.stand(p); r.idx = i; } // zwei auf einem Platz: Der spätere rückt weiter
    r.boat = s.boat; const h = heading(s.boat), d = wrap(h - r.h); r.h = p.heading = h; p.yaw = wrap(p.yaw + d); p.speed = 0; p.bailing = !!k?.down?.has('KeyC'); const lean = !!(k?.down?.has('ShiftLeft') || k?.down?.has('ShiftRight')) && !p.bailing;
    if (p.stamina <= 0) p.tired = true; else if (p.stamina > 25) p.tired = false; p.leaning = lean && !p.tired; p.stamina = clamp(p.stamina + (p.leaning ? -data.lean : 16) * dt, 0, p.maxStamina); this.place(p);
  }
  // Figur eines Mitspielers: r = [Schiff, Bank, x, y, z, Richtung im Schiff]
  show(f, mode, a, b, k) {
    const nr = b[0], s = nr >= 0 ? this.ship(nr) : null; f.deck = null; if (!s) { f.ride = null; if (mode === 'gast') { f.m.root.position.copy(f.pos); } return false; }
    if (mode === 'gast') { const r = f.ride ||= { lean: 0 }; r.nr = nr; r.idx = b[1]; r.boat = s.boat; f.heading = heading(s.boat); this.place(f); return true; }
    f.ride = null; const same = a[0] === nr, L = i => same ? lerp(a[i], b[i], k) : b[i]; toWorld(s.boat, L(2), L(3), L(4), f.pos); const h = same ? a[5] + wrap(b[5] - a[5]) * k : b[5]; f.heading = wrap(heading(s.boat) + h); f.deck = { nr, boat: s.boat }; return true;
  }
  row(p) { const k = p.mode === 'gast' ? p.ride : p.mode === 'land' ? p.deck : null; if (!k) return [-1, 0, 0, 0, 0, 0]; if (p.mode === 'gast') return [k.nr, k.idx, 0, 0, 0, 0]; return [k.nr, 0, k.l.x, k.l.y + (p.smoothY || 0), k.l.z, wrap(p.heading - k.h)]; }
  // Hilfe der Mitfahrer für das eigene Boot
  crew() { const c = this.ctx, k = c.coop, h = c.boat.help; h.bail = h.hike = 0; if (k?.on) for (const m of k.list) if (!m.away && m.fig?.mode === 'gast' && m.fig.ride?.nr === k.seat) { if (m.fig.leaning) h.hike++; if (m.fig.bailing) h.bail++; } }
}
