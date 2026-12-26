// Das kleine Boot auf dem Strand: Es liegt vom ersten Augenblick an halb gebaut auf Rollhölzern und wächst mit jedem Fund. So sieht man ohne Worte, wo gebaut wird.
// Rumpfform aus core/ships.js, der Bug zeigt zum Wasser. Eigene Koordinaten wie beim Boot: Bug bei -z, y = 0 ist die Wasserlinie.
import * as THREE from 'three';
import { hullOf, SHIPS } from '../core/ships.js'; import { clamp, lerp, smooth } from '../core/noise.js'; import { Build } from './terrain.js';
const hex = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; }, FRESH = hex('#d2a870', 1.6), OAK = hex('#a87a4c', 1.6), DARK = hex('#4c3726', 1.2), ROPE = hex('#b9a477', 1.2);
const ROWS = 7, COLS = 5, LOW = 4, _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(); // Plankengänge, Stücke je Gang, davon stehen LOW Gänge schon nach dem Fund der Planken

export class Helling {
  // spot { x, z, heading } aus slip(), y(x, z) = Boden, glow = Stoff der leuchtenden Laterne
  constructor(spot, y, mat, glow) {
    const H = this.hull = hullOf(SHIPS[0]), g = this.group = new THREE.Group(), l = H.hl * 0.8, sn = Math.sin(spot.heading), cs = Math.cos(spot.heading), at = z => y(spot.x + z * sn, spot.z + z * cs), low = at(-l), high = at(l); this.spot = spot; this.low = []; this.high = []; this.anim = [];
    this.lean = Math.atan2(low - high, 2 * l); this.y = (low + high) / 2 - H.keelAt(0) + 0.42; g.position.set(spot.x, this.y, spot.z); g.rotation.set(this.lean, spot.heading, 0, 'YXZ');
    const add = (b, list) => { const m = new THREE.Mesh(b.done(), mat); m.castShadow = m.receiveShadow = true; g.add(m); list?.push(m); return m; }, tone = b => { const t = b.r(), k = 0.85 + b.r() * 0.3; return FRESH.map((v, i) => lerp(v, OAK[i], t) * k); };
    { // Kiel, Steven und Spanten
      const b = new Build(5), keel = t => [0, H.keelAt(t) - 0.02, t * H.hl], n = 14; for (let i = 0; i < n; i++) b.limb(keel(lerp(-0.98, 0.98, i / n)), keel(lerp(-0.98, 0.98, (i + 1) / n)), 0.075, 0.075, 6, OAK);
      for (const s of [-1, 1]) b.limb(keel(s * 0.98), [0, H.sheerAt(s) + (s < 0 ? 0.42 : 0.24), s * H.hl * (s < 0 ? 1.05 : 1.02)], 0.075, 0.055, 6, OAK);
      for (const t of [-0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78]) for (const s of [-1, 1]) for (let i = 0; i < 7; i++) b.limb(H.point(t, i / 7, s, -0.03), H.point(t, (i + 1) / 7 * 1.03, s, -0.03), 0.04, 0.036, 5, tone(b)); add(b);
    }
    { // Rollhölzer, Stützen und Späne bleiben am Strand liegen, wenn das Boot ins Wasser rutscht
      const b = new Build(6), f = this.base = new THREE.Group(), P = (a, z) => [spot.x + a * cs + z * sn, spot.z - a * sn + z * cs]; for (const z of [-0.72, -0.24, 0.24, 0.72].map(t => t * H.hl)) { const c = this.y + z * Math.sin(-this.lean) + H.keelAt(z / H.hl) - 0.17, p = P(-1.25, z), q = P(1.25, z); b.limb([p[0], c, p[1]], [q[0], c, q[1]], 0.11, 0.1, 8, DARK); for (const s of [-1, 1]) { const u = P(s * 0.8, z); b.limb([u[0], y(...u) - 0.2, u[1]], [u[0], c - 0.08, u[1]], 0.12, 0.12, 6, DARK); } }
      for (const s of [-1, 1]) for (const t of [-0.35, 0.4]) { const h = H.point(t, 0.72, s, 0.05), foot = P(h[0] + s * 0.75, h[2]), top = P(h[0], h[2]); b.limb([foot[0], y(...foot) - 0.1, foot[1]], [top[0], this.y + h[1] - h[2] * Math.sin(this.lean), top[1]], 0.05, 0.045, 6, OAK); }
      for (let i = 0; i < 26; i++) { const p = P((b.r() - 0.5) * 3.4, (b.r() - 0.5) * H.hl * 2.1); b.box(p[0], y(...p) + 0.03, p[1], 0.05 + b.r() * 0.05, 0.02, 0.12 + b.r() * 0.22, FRESH, b.r() * 6.3); } const m = new THREE.Mesh(b.done(), mat); m.castShadow = m.receiveShadow = true; f.add(m);
    }
    // Planken, Stück für Stück, damit sie einzeln ankommen können
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) for (const s of [-1, 1]) { const b = new Build(100 + j * 20 + i * 2 + s), c = tone(b), n = 3, T = k => lerp(-0.97, 0.97, (i + k / n) / COLS), v0 = 0.05 + 0.95 * j / ROWS, v1 = 0.05 + 0.95 * (j + 1.12) / ROWS; for (let k = 0; k < n; k++) { const A = H.point(T(k), v0, s, 0.055), B = H.point(T(k + 1), v0, s, 0.055), C = H.point(T(k + 1), Math.min(1, v1), s, 0.02), E = H.point(T(k), Math.min(1, v1), s, 0.02); b.quad(A, B, C, E, c); } const m = add(b, j < LOW ? this.low : this.high); m.visible = false; m.userData.mid = H.point(lerp(-0.97, 0.97, (i + 0.5) / COLS), (v0 + v1) / 2, s); }
    { const b = new Build(7); for (const s of [-1, 1]) { const a = [s * 1.15, H.keelAt(0) - 0.35, -0.9 + s * 0.2], e = [s * 0.5, H.sheerAt(0) + 0.55, 1.1 + s * 0.2], d = a.map((v, i) => lerp(v, e[i], 0.26)); b.limb(d, e, 0.03, 0.034, 6, FRESH); b.limb(a, d, 0.1, 0.05, 4, OAK); } this.oars = add(b); this.oars.visible = false; }
    { const L = this.lamp = new THREE.Group(), z = -H.hl * 1.05, top = H.sheerAt(-1) + 0.42, b = new Build(8); b.limb([0, top - 0.06, z], [0, top + 0.02, z - 0.3], 0.03, 0.025, 5, DARK); b.limb([0, top, z - 0.28], [0, top - 0.14, z - 0.28], 0.012, 0.012, 4, ROPE); b.limb([0, top - 0.14, z - 0.28], [0, top - 0.2, z - 0.28], 0.03, 0.12, 8, DARK); b.limb([0, top - 0.42, z - 0.28], [0, top - 0.46, z - 0.28], 0.12, 0.12, 8, DARK); const m = new THREE.Mesh(b.done(), mat), f = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.2, 8), glow); f.position.set(0, top - 0.31, z - 0.28); L.add(m, f); L.visible = false; g.add(L); this.lampAt = new THREE.Vector3(0.5, top + 0.5, -H.hl * 0.45); /* Schein etwas über dem Rumpf, damit er das Holz trifft */ }
    this.all = new THREE.Group(); this.all.add(g, this.base); g.updateMatrixWorld(true);
  }
  // Fund eingebaut: id aus hoehle.json. now = beim Laden, ohne Bewegung
  grow(id, now) { if (id === 'planken') this.low.forEach((m, i) => now ? m.visible = true : this.anim.push({ m, t: -i * 0.05 })); else { const m = id === 'paddel' ? this.oars : this.lamp; now ? m.visible = true : this.anim.push({ m, t: 0 }); } }
  target(i, v) { return v.set(...this.high[i % this.high.length].userData.mid).applyQuaternion(this.group.quaternion).add(this.group.position); }
  light(v) { return v.copy(this.lampAt).applyQuaternion(this.group.quaternion).add(this.group.position); }
  update(dt) { if (!this.anim.length) return; for (const a of this.anim) { a.t += dt; const k = smooth(0, 0.45, a.t); a.m.visible = a.t > 0; a.m.position.y = 0.7 * (1 - k); } this.anim = this.anim.filter(a => a.t < 0.45); }
  slide(k, pos, q) { // k 0 bis 1: über die Rollhölzer ins Wasser, am Ende genau dort, wo das fahrbare Boot liegt
    const s = this.spot; if (k > 0.05) this.oars.visible = false; _q.setFromEuler(_e.set(this.lean, s.heading, 0, 'YXZ')); this.group.position.set(lerp(s.x, pos[0], k), lerp(this.y, pos[1], clamp(k * 1.15, 0, 1)), lerp(s.z, pos[2], k)); this.group.quaternion.copy(_q).slerp(q, smooth(0.45, 1, k)); }
  done() { this.group.visible = false; }
  collide(x, z, r) { if (!this.group.visible) return [x, z]; const s = this.spot, sn = Math.sin(s.heading), cs = Math.cos(s.heading), dx = x - s.x, dz = z - s.z, L = this.hull.hl * 0.85, t = clamp(dx * sn + dz * cs, -L, L), px = dx - t * sn, pz = dz - t * cs, d = Math.hypot(px, pz), m = 0.75 * (1 - 0.5 * (t / L) ** 2) + r; return d < m && d > 1e-4 ? [s.x + t * sn + px / d * m, s.z + t * cs + pz / d * m] : [x, z]; }
}
