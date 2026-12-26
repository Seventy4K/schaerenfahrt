// Die Hütte im Schacht: Trockenmauer aus Geröll, darüber eine halbe, umgedrehte Schiffshälfte als Dach. Steht fertig entworfen da, gebaut wird sie sichtbar in vier Schritten.
// Eigene Koordinaten: Ursprung = Mitte des Bodens, Tür zeigt nach -z (wie beim Haus oben).
import * as THREE from 'three';
import { toLocal, toWorld } from '../core/homesites.js'; import { clamp, lerp, smooth } from '../core/noise.js'; import { Build } from './terrain.js';
const _c = new THREE.Color(), hex = h => { _c.set(h); return [_c.r, _c.g, _c.b]; }, mul = (a, k) => a.map(v => v * k), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const OLD = hex('#8b7a63'), PALE = hex('#b3a48a'), DARK = hex('#46372a'), TAR = hex('#5a4634'), STONE = hex('#6c7274'), STONE2 = hex('#93978f'), RED = hex('#8f2f25'), ROPE = hex('#b9a477');
export const HUT = { hx: 2.15, hz: 2.5, wall: 1.0, ridge: 2.35, front: -2.45, back: 3.5 };
const beam = z => 2.2 * Math.max(0, 1 - Math.max(0, (z + 0.6) / 4.15) ** 2.3) ** 0.8, rise = z => HUT.wall + 0.55 * smooth(0.8, 3.5, z), top = z => HUT.wall + HUT.ridge + 0.35 * smooth(1.5, 3.5, z) - 0.12 * smooth(0.5, -2.5, z);
const skin = (z, v, s, out = 0) => { const a = v * Math.PI / 2, b = beam(z) + out, y0 = rise(z); return [s * b * Math.cos(a) ** 0.8, y0 + (top(z) - y0 + out) * Math.sin(a) ** 0.95, z]; }; // v: 0 Bordkante unten, 1 Kiel oben

function stages(drop) {
  const S = [0, 1, 2, 3].map(i => new Build(31 + i)), tone = (b, a, c) => mul(mix(a, c, b.r()), 0.82 + b.r() * 0.32);
  { // Mauer, folgt der Bordkante; vorn bleibt die Tür frei
    const b = S[0], line = []; for (let i = 0; i <= 11; i++) line.push([-beam(lerp(-2.35, 2.7, i / 11)) + 0.12, lerp(-2.35, 2.7, i / 11)]); for (let i = 0; i <= 3; i++) line.push([lerp(line[11][0], -line[11][0], (i + 0.5) / 4), 2.95]); for (let i = 11; i >= 0; i--) line.push([beam(lerp(-2.35, 2.7, i / 11)) - 0.12, lerp(-2.35, 2.7, i / 11)]);
    for (let y = -drop - 0.4, k = 0; y < HUT.wall + 0.1; y += 0.3, k++) for (let i = 0; i < line.length - 1; i++) { const t = k & 1 ? 0.5 : 0.1, x = lerp(line[i][0], line[i + 1][0], t), z = lerp(line[i][1], line[i + 1][1], t), h = 0.2 + b.r() * 0.04; b.blob(x, y + 0.12, z, 0.27 + b.r() * 0.09, h, 0.27 + b.r() * 0.08, 1, 0.34, () => tone(b, STONE, STONE2)); }
    for (const s of [-1, 1]) for (let y = -drop - 0.3, k = 0; y < HUT.wall; y += 0.3, k++) for (const x of [0.85, 1.35, 1.8]) b.blob(s * (x + (k & 1) * 0.12), y + 0.12, HUT.front + 0.08, 0.3, 0.21, 0.24, 1, 0.34, () => tone(b, STONE, STONE2));
    b.box(0, -0.08 - drop / 2, 0.1, 3.7, 0.12 + drop, 4.6, DARK); const n = Math.ceil(drop / 0.26) + 1; for (let i = 0; i < n; i++) b.blob((b.r() - 0.5) * 0.12, -drop * i / n - 0.14, HUT.front - 0.3 - i * 0.36, 0.72, 0.17, 0.3, 1, 0.2, () => tone(b, STONE2, STONE)); // Trittsteine
  }
  { // Spanten, Kiel und Steven
    const b = S[1]; for (const z of [-2.42, -1.2, 0, 1.2, 2.3]) for (const s of [-1, 1]) for (let i = 0; i < 7; i++) b.limb(skin(z, i / 7, s, -0.06), skin(z, (i + 1) / 7, s, -0.06), 0.075, 0.075, 6, tone(b, TAR, OLD));
    const K = [[0, top(-3.1) + 0.08, -3.15], [0, top(-2) + 0.09, -2], [0, top(0) + 0.09, 0], [0, top(2) + 0.09, 2], [0, top(3.2) + 0.02, 3.2], [0, top(3.4) - 0.35, 3.62], [0, HUT.wall + 0.95, 3.8], [0, HUT.wall + 0.25, 3.72]]; for (let i = 0; i < 7; i++) b.limb(K[i], K[i + 1], 0.13, 0.13, 6, tone(b, TAR, DARK));
    for (const s of [-1, 1]) b.limb([s * 0.62, -0.05, HUT.front], [s * 0.6, 2.12, HUT.front], 0.1, 0.09, 6, tone(b, OLD, PALE)); b.box(0, 2.14, HUT.front, 1.6, 0.17, 0.2, TAR);
  }
  { // Klinkerplanken, jede überlappt die darüber; einzelne sind geflickt
    const b = S[2], n = 8, m = 9; for (const s of [-1, 1]) for (let j = 0; j < n; j++) { let col = tone(b, TAR, OLD); for (let i = 0; i < m; i++) {
      if (b.r() < 0.22) col = tone(b, OLD, PALE); const z0 = lerp(-2.75, 3.52, i / m), z1 = lerp(-2.75, 3.52, (i + 1) / m), v0 = j / n - 0.012, v1 = Math.min(1, (j + 1) / n + 0.015), A = skin(z0, Math.max(0, v0), s, 0.1), B = skin(z1, Math.max(0, v0), s, 0.1), C = skin(z1, v1, s, 0.035), D = skin(z0, v1, s, 0.035), a = skin(z0, Math.max(0, v0), s, 0.0), e = skin(z1, Math.max(0, v0), s, 0.0);
      const q = (p, w, x, y, c) => s > 0 ? b.quad(p, y, x, w, c) : b.quad(p, w, x, y, c); q(A, B, C, D, col); q(B, A, a, e, mul(col, 0.45)); q(D, C, e, a, mul(col, 0.35)); if (!i) q(a, A, D, skin(z0, v1, s, 0), mul(col, 0.6)); } }
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.limb(skin(lerp(-2.8, 3.45, i / 9), 0, s, 0.12), skin(lerp(-2.8, 3.45, (i + 1) / 9), 0, s, 0.12), 0.075, 0.075, 6, tone(b, TAR, DARK)); // Scheuerleiste
    for (const z of [-1.5, 0.7]) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.limb(skin(z, i / 6, s, 0.16), skin(z, (i + 1) / 6, s, 0.16), 0.03, 0.03, 5, ROPE); for (const z of [-1.5, 0.7]) for (const s of [-1, 1]) { const g = skin(z, 0, s, 0.16); b.limb(g, [g[0] + s * 0.05, 0.45, z], 0.03, 0.03, 5, ROPE); b.blob(g[0] + s * 0.05, 0.32, z, 0.19, 0.2, 0.19, 1, 0.3, () => tone(b, STONE, STONE2)); } // Taue mit Steinen halten das Dach
  }
  { // Giebel, Tür einen Spalt offen, Schild, Bank, Feuerholz
    const b = S[3], z = HUT.front + 0.07; for (let i = 0; i < 16; i++) { const x = lerp(-1.95, 1.95, (i + 0.5) / 16), lo = Math.abs(x) < 0.6 ? 2.2 : HUT.wall - 0.05; let hi = HUT.wall; for (let v = 0; v <= 1; v += 0.02) { const p = skin(-2.42, v, 1); if (p[0] >= Math.abs(x)) hi = p[1]; } if (hi > lo + 0.05) b.box(x, (lo + hi) / 2, z, 0.235, hi - lo, 0.07, tone(b, OLD, PALE)); }
    const w = 0.42, C = Math.cos(w), Q = Math.sin(w); for (let i = 0; i < 4; i++) { const l = 0.14 + i * 0.27; b.box(-0.55 + l * C, 1.03, HUT.front - 0.06 - l * Q, 0.26, 2.0, 0.07, tone(b, TAR, OLD), w); } for (const y of [0.45, 1.6]) b.box(-0.55 + 0.54 * C, y, HUT.front - 0.1 - 0.54 * Q, 1.0, 0.1, 0.09, hex('#2d2d2f'), w);
    for (let k = 0; k < 14; k++) { const a = k / 14 * 6.2832, d = (k + 1) / 14 * 6.2832, P = (t, r, q) => [Math.cos(t) * r, 2.72 + Math.sin(t) * r, HUT.front - q]; b.tri([0, 2.72, HUT.front - 0.16], P(d, 0.3, 0.09), P(a, 0.3, 0.09), k % 7 < 4 ? RED : hex('#d9cba4')); b.quad(P(a, 0.3, 0.09), P(d, 0.3, 0.09), P(d, 0.36, 0.02), P(a, 0.36, 0.02), hex('#3a3a3c')); } b.blob(0, 2.72, HUT.front - 0.17, 0.08, 0.08, 0.05, 1, 0, () => hex('#8d9093'));
    b.box(-1.5, 0.42, HUT.front - 0.42, 1.25, 0.08, 0.36, tone(b, OLD, PALE)); for (const x of [-1.95, -1.05]) b.blob(x, 0.18 - drop * 0.3, HUT.front - 0.42, 0.18, 0.24 + drop * 0.3, 0.18, 1, 0.3, () => tone(b, STONE, STONE2));
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) b.limb([1.1 + i * 0.24 + r * 0.12, 0.12 + r * 0.2, HUT.front - 0.75], [1.1 + i * 0.24 + r * 0.12, 0.12 + r * 0.2, HUT.front - 0.2], 0.11, 0.11, 6, tone(b, OLD, PALE)); b.limb([1.5, 2.0, HUT.front], [1.5, 2.06, HUT.front - 0.5], 0.04, 0.03, 5, DARK); b.limb([1.5, 2.05, HUT.front - 0.48], [1.5, 1.88, HUT.front - 0.48], 0.012, 0.012, 4, DARK); b.box(1.5, 1.92, HUT.front - 0.48, 0.24, 0.05, 0.24, DARK); b.box(1.5, 1.67, HUT.front - 0.48, 0.26, 0.05, 0.26, DARK);
  }
  return S.map(b => b.done());
}
function pile(kind, seed) { const b = new Build(seed), R = b.r; // Fundstücke am Ufer
  if (kind === 'holz') for (let i = 0; i < 4; i++) { const a = (R() - 0.5) * 0.7, y = 0.12 + (i > 2 ? 0.2 : 0), o = (i - 1) * 0.27 * (i > 2 ? 0 : 1), l = 0.8 + R() * 0.35, q = [Math.cos(a) * l, Math.sin(a) * l]; b.limb([-q[0], y, o - q[1]], [q[0], y + R() * 0.12, o + q[1]], 0.1, 0.07, 7, mul(mix(OLD, PALE, R()), 1.1)); b.blob(q[0], y + 0.06, o + q[1], 0.075, 0.075, 0.075, 1, 0.2, () => PALE); }
  else for (let i = 0; i < 6; i++) { const a = i * 1.26, d = i > 4 ? 0 : 0.36, s = 0.2 + R() * 0.09; b.blob(Math.cos(a) * d, i > 4 ? 0.36 : 0.12, Math.sin(a) * d, s * 1.25, s * 0.85, s, 1, 0.3, () => mul(mix(STONE, STONE2, R()), 1.15)); }
  return b.done(); }

export class Huette {
  // spot { x, z, heading, floor, drop }, mats [{ kind, x, z }], y(x, z) Bodenhöhe, light = Punktlicht
  constructor(spot, mats, y, light) {
    this.spot = spot; this.light = light; this.group = new THREE.Group(); this.k = -1; this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); this.glow = new THREE.MeshBasicMaterial({ color: 0xffa24a, toneMapped: false });
    const g = this.house = new THREE.Group(); g.position.set(spot.x, spot.floor, spot.z); g.rotation.y = spot.heading; this.group.add(g); this.parts = stages(spot.drop).map(q => { const m = new THREE.Mesh(q, this.mat); m.castShadow = m.receiveShadow = true; m.visible = false; g.add(m); return m; });
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2), new THREE.MeshBasicMaterial({ color: 0x9a4a16 })); inside.position.set(0, 1.05, HUT.front + 0.16); inside.rotation.y = Math.PI; const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8), this.glow); lamp.position.set(1.5, 1.8, HUT.front - 0.48); this.warm = [inside, lamp]; for (const o of this.warm) { o.visible = false; g.add(o); }
    // Bauplatz: Steinkreis mit zwei Stangen und einem roten Tuch
    const b = new Build(9), at = (x, z) => { const [a, c] = toWorld(spot, x, z); return y(a, c) - spot.floor; }; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832, x = Math.cos(a) * 2.1, z = Math.sin(a) * 2.5; b.blob(x, at(x, z) + 0.06, z, 0.2, 0.14, 0.2, 1, 0.3, () => mul(mix(STONE, STONE2, b.r()), 1.2)); } for (const s of [-1, 1]) b.limb([s * 0.8, at(s * 0.8, -2.5) - 0.2, -2.5], [s * 0.72, at(s * 0.8, -2.5) + 2.1, -2.5], 0.06, 0.05, 6, PALE); b.quad([-0.7, at(0, -2.5) + 2.0, -2.5], [0.7, at(0, -2.5) + 2.0, -2.5], [0.62, at(0, -2.5) + 1.5, -2.45], [-0.62, at(0, -2.5) + 1.42, -2.45], RED);
    this.site = new THREE.Mesh(b.done(), this.mat); this.site.castShadow = true; g.add(this.site); this.piles = mats.map((q, i) => { const m = new THREE.Mesh(pile(q.kind, 60 + i), this.mat); m.position.set(q.x, y(q.x, q.z), q.z); m.rotation.y = i * 1.9; m.castShadow = m.receiveShadow = true; this.group.add(m); return m; });
    const [lx, lz] = toWorld(spot, 0.9, HUT.front - 1.1); light.position.set(lx, spot.floor + 1.7, lz);
  }
  get stands() { return this.k >= 1; } get building() { return this.k >= 0 && this.k < 1; }
  build(done = false) { this.k = done ? 1 : 0; this.site.visible = false; this.shown = 0; for (const p of this.piles) p.visible = false; if (done) this.pose(); }
  pose() { this.parts.forEach((m, i) => { const u = clamp(this.k * 4.6 - i, 0, 1), e = 1 - (1 - u) ** 3; m.visible = u > 0; m.position.y = (i === 2 ? 1.6 : 0.5) * (1 - e) * (i ? 1 : -1); m.scale.setScalar(lerp(0.9, 1, e)); }); for (const o of this.warm) o.visible = this.stands; }
  update(dt, time, step) { if (this.building) { this.k = Math.min(1, this.k + dt / 4.2); this.pose(); const n = Math.min(4, Math.floor(this.k * 4.6 + 0.25)); if (n > this.shown) { this.shown = n; step(n); } if (this.stands) step(5); } const f = this.stands ? 0.9 + 0.1 * Math.sin(time * 9.1) * Math.sin(time * 5.7) : 0; this.light.intensity = 15 * f; return f; }
  collide(x, z, r) { if (this.k < 0) return [x, z]; const s = this.spot, [lx, lz] = toLocal(s, x, z), dx = HUT.hx + r - Math.abs(lx), a = lz - HUT.front + r, b = HUT.back + r - lz; if (dx <= 0 || a <= 0 || b <= 0) return [x, z]; return dx < a && dx < b ? toWorld(s, lx + Math.sign(lx || 1) * dx, lz) : a < b ? toWorld(s, lx, lz - a) : toWorld(s, lx, lz + b); }
  near(p) { const [x, z] = toLocal(this.spot, p.x, p.z); return Math.abs(x) < 2.4 && z < HUT.front + 0.4 && z > HUT.front - 2.6; }
  door() { const s = this.spot, [x, z] = toWorld(s, 0.7, HUT.front - 1.5); return { x, z, heading: s.heading, yaw: s.heading + Math.PI - 0.75 }; } // davor stehen, Blick schräg auf das Haus
}
