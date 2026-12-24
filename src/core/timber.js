// Gefällter Stamm: langer, sich verjüngender Zylinder als starrer Körper. Rollt, rutscht, lehnt sich an, schwimmt. Ohne Grafik, läuft auch in node.
// Anders als die Quader in rigid.js tastet er den Boden an vielen Stellen seiner Länge ab, und Hindernisse sind Kapseln: {x, z, y0, y1, r} (Fels, Baum, Stumpf) oder {a, b, r} (anderer Stamm).
import { Rigid, rot, inv, weight, push, kick } from './rigid.js';
const N = 9, CM = 0.42, cl = (x, a, b) => x < a ? a : x > b ? b : x; // Der Schwerpunkt liegt näher am dicken Ende
const _o = [0, 0, 0], _a = [0, 0, 0], _c = [0, 0, 0], _x = [0, 0, 0];
const hang = (E, x, z, n) => { const e = 0.3, gx = (E.ground(x + e, z) - E.ground(x - e, z)) / (2 * e), gz = (E.ground(x, z + e) - E.ground(x, z - e)) / (2 * e), k = Math.max(Math.abs(gx), Math.abs(gz)) > 3 ? 0 : 1, l = 1 / Math.hypot(gx * k, 1, gz * k); n[0] = -gx * k * l; n[1] = l; n[2] = -gz * k * l; };
export class Log extends Rigid {
  // env: {ground(x,z), wall?(x,z,r)->[x,z], water?(x,z), solids?(x,z,R)->[Kapseln]}; s: {L, r0, r1, p, q, soft, crown}. p = Schwerpunkt, Achse = y im Körperraum, soft = Dicke der Krone, die den Fall dämpft
  constructor(env, o, T, s) {
    super(env, { ...o, bounce: 0, friction: T.friction, maxSpeed: T.maxSpeed }); this.T = T; this.L = s.L; this.density = T.density; const r = (s.r0 + s.r1) / 2, m = T.mass * r * r * s.L; const b = this.b = this.body(s.p, s.q, [r, s.L / 2, r], m, []);
    b.ii = [12 / (m * (s.L ** 2 + 3 * r * r)), 2 / (m * r * r), 12 / (m * (s.L ** 2 + 3 * r * r))]; b.roll = T.roll; this.r0 = s.r0; this.r1 = s.r1; this.soft = s.soft || 0; this.crown = s.crown ?? 0.4; this.crush = 1; this.down = false; this.near = []; this.knocks = [];
    this.rows = Array.from({ length: N }, (_, i) => { const t = i / (N - 1); return { t, y: (t - CM) * s.L, r: s.r0 + (s.r1 - s.r0) * t, x: 0, z: 0, gy: 0, n: [0, 1, 0], wall: null, sea: -99 }; });
  }
  at(t, o) { rot(this.b.q, 0, (t - CM) * this.L, 0, o); for (let k = 0; k < 3; k++) o[k] += this.b.p[k]; return o; } // Punkt auf der Achse, 0 = Schnittfläche, 1 = Spitze
  pad(t) { return this.crush > 0.02 ? this.soft * this.crush * cl((t - this.crown) / 0.25, 0, 1) : 0; }
  sense() {
    const E = this.env, b = this.b; for (const w of this.rows) { this.at(w.t, _a); w.x = _a[0]; w.z = _a[2]; w.gy = E.ground(w.x, w.z); hang(E, w.x, w.z, w.n); w.sea = E.water ? E.water(w.x, w.z) : -99; w.wall = null; if (E.wall && _a[1] - w.gy < 3) { const q = E.wall(w.x, w.z, w.r), dx = q[0] - w.x, dz = q[1] - w.z, d = Math.hypot(dx, dz); if (d > 1e-3) w.wall = [dx / d, dz / d, q[0], q[1]]; } }
    b.sea = -99; b.wall = null; this.near = E.solids ? E.solids(b.p[0], b.p[2], this.L * 0.6 + 1) : [];
  }
  step(dt, movers) {
    this.knocks.length = 0; if (this.down && this.crush) { this.crush *= Math.exp(-this.T.crush * dt); if (this.crush < 0.02) this.crush = 0; }
    if (movers) for (const m of movers) { // Eine Figur drückt gegen die nächste Stelle des Stamms
      const y = m.y + 0.5, b = this.b; inv(b.q, m.x - b.p[0], y - b.p[1], m.z - b.p[2], _x); const t = cl(_x[1] / this.L + CM, 0, 1), r = this.r0 + (this.r1 - this.r0) * t; this.at(t, _a); const dx = _a[0] - m.x, dz = _a[2] - m.z, d = Math.hypot(dx, dz) || 1, R = r + m.r; if (d >= R || _a[1] < m.y - 0.3 || _a[1] - r > m.y + m.h) continue;
      for (let k = 0; k < 3; k++) _o[k] = _a[k] - b.p[k]; const nx = dx / d, nz = dz / d, v = (b.v[0] + b.w[1] * _o[2] - b.w[2] * _o[1]) * nx + (b.v[2] + b.w[0] * _o[1] - b.w[1] * _o[0]) * nz, f = (Math.min(this.T.shove, (R - d) * 14) - v) * 0.3; if (f > 0) { const j = f / weight(b, _o, nx, 0, nz); kick(b, _o, nx * j, 0, nz * j); this.wake(); }
    }
    super.step(dt); if (this.wet) this.wake(); // Wasser hält nie still
  }
  rate(b) { rot(b.q, 0, 1, 0, _a); const w = b.w, a = w[0] * _a[0] + w[1] * _a[1] + w[2] * _a[2]; return Math.max(Math.hypot(...b.v), Math.abs(a) * this.r0, Math.sqrt(Math.max(0, w[0] ** 2 + w[1] ** 2 + w[2] ** 2 - a * a)) * this.L / 2); }
  sub(h, tone) {
    const b = this.b; this.h = h; let s = 0; if (this.rows.some(w => w.sea > -90)) for (const w of this.rows) { // Auftrieb je Abschnitt: der Stamm legt sich flach und schaukelt mit
      rot(b.q, 0, w.y, 0, _o); const d = w.sea - (b.p[1] + _o[1] - w.r), f = d > 0 ? cl(d / (2 * w.r), 0, 1) : 0; if (!f) continue; s += f / N; kick(b, _o, 0, b.m / N * this.o.gravity * f / this.density * h, 0); }
    this.wet = s; if (s) { const k = Math.exp(-1.3 * s * h), a = Math.exp(-1.8 * s * h); for (let i = 0; i < 3; i++) { b.v[i] *= k; b.w[i] *= a; } b.v[1] *= k * k; } super.sub(h, tone);
    if (b.touch) { rot(b.q, 0, 1, 0, _a); const w = b.w[0] * _a[0] + b.w[1] * _a[1] + b.w[2] * _a[2], r = (this.r0 + this.r1) / 2, d = Math.min(Math.abs(w), this.T.dent * this.o.gravity / r * h) * Math.sign(w); for (let i = 0; i < 3; i++) b.w[i] -= _a[i] * d; } // Der weiche Boden gibt nach: Rollwiderstand
  }
  // Berührung an der Stelle o (vom Schwerpunkt aus), Richtung n nach außen, Tiefe d. Nur der Weg dieses Teilschritts zählt als Stoß, alter Überstand wird ohne Tempo herausgeschoben
  contact(b, o, nx, ny, nz, d, mu, what) {
    inv(b.q, o[0], o[1], o[2], _c); rot(b.pq, _c[0], _c[1], _c[2], _a); let x = b.p[0] + o[0] - b.pp[0] - _a[0], y = b.p[1] + o[1] - b.pp[1] - _a[1], z = b.p[2] + o[2] - b.pp[2] - _a[2]; const dn = x * nx + y * ny + z * nz, a = Math.min(d, Math.max(0, -dn)), l = a / weight(b, o, nx, ny, nz), rest = Math.min(d - a, 0.004); b.touch++;
    if (-dn / this.h > 1.6 && this.knocks.length < 5) this.knocks.push({ x: b.p[0] + o[0], y: b.p[1] + o[1], z: b.p[2] + o[2], v: -dn / this.h, what });
    push(b, o, nx * l, ny * l, nz * l); b.p[0] += nx * rest; b.p[1] += ny * rest; b.p[2] += nz * rest; b.pp[0] += nx * rest; b.pp[1] += ny * rest; b.pp[2] += nz * rest;
    x -= nx * dn; y -= ny * dn; z -= nz * dn; const t = Math.hypot(x, y, z); if (t < 1e-7) return; x /= t; y /= t; z /= t; const g = Math.min(t / weight(b, o, x, y, z), l * mu); push(b, o, -x * g, -y * g, -z * g);
  }
  floor(b) {
    let low = 1e9; const mu = this.o.friction;
    for (const w of this.rows) {
      const n = w.n, p = this.pad(w.t), r = w.r + p; rot(b.q, 0, 1, 0, _x); const k = n[0] * _x[0] + n[1] * _x[1] + n[2] * _x[2]; let x = -n[0] + _x[0] * k, y = -n[1] + _x[1] * k, z = -n[2] + _x[2] * k; const l = Math.hypot(x, y, z), u = l > 0.05 ? w.r / l : 0; // tiefster Punkt des Rings
      _o[0] = _x[0] * w.y + x * u; _o[1] = _x[1] * w.y + y * u; _o[2] = _x[2] * w.y + z * u; const d = (w.x - b.p[0] - _o[0]) * n[0] + (w.gy - b.p[1] - _o[1]) * n[1] + (w.z - b.p[2] - _o[2]) * n[2] + p;
      if (d > 0) { this.down = true; if (-d < low) { low = -d; b.n[0] = n[0]; b.n[1] = n[1]; b.n[2] = n[2]; } this.contact(b, _o, n[0], n[1], n[2], d, mu, 'boden'); }
      if (w.wall) { rot(b.q, 0, w.y, 0, _o); const W = w.wall, e = (W[2] - b.p[0] - _o[0]) * W[0] + (W[3] - b.p[2] - _o[2]) * W[1]; if (e > 0 && e < 0.6) { _o[0] -= W[0] * w.r; _o[2] -= W[1] * w.r; this.contact(b, _o, W[0], 0, W[1], e, 0.4, 'wand'); } }
    }
    for (const s of this.near) this.solid(b, s);
  }
  gap(s) { // kürzester Abstand zweier Strecken; füllt _o (Stelle am Stamm) und _x (Richtung weg vom Hindernis)
    const b = this.b, A = s.a, ax = A ? A[0] : s.x, ay = A ? A[1] : s.y0, az = A ? A[2] : s.z, ux = A ? s.b[0] - ax : 0, uy = A ? s.b[1] - ay : s.y1 - s.y0, uz = A ? s.b[2] - az : 0; rot(b.q, 0, this.L, 0, _a); const px = b.p[0] - _a[0] * CM, py = b.p[1] - _a[1] * CM, pz = b.p[2] - _a[2] * CM;
    const wx = px - ax, wy = py - ay, wz = pz - az, B = _a[0] * ux + _a[1] * uy + _a[2] * uz, a = this.L ** 2, c = ux * ux + uy * uy + uz * uz, d = _a[0] * wx + _a[1] * wy + _a[2] * wz, e = ux * wx + uy * wy + uz * wz, D = a * c - B * B; let t = D > 1e-6 ? cl((B * e - c * d) / D, 0, 1) : cl(-d / a, 0, 1); const q = c > 1e-6 ? cl((B * t + e) / c, 0, 1) : 0; t = cl((B * q - d) / a, 0, 1);
    const x = px + _a[0] * t - ax - ux * q, y = py + _a[1] * t - ay - uy * q, z = pz + _a[2] * t - az - uz * q, l = Math.hypot(x, y, z) || 1e-6; _x[0] = x / l; _x[1] = y / l; _x[2] = z / l; for (let k = 0; k < 3; k++) _o[k] = _a[k] * (t - CM); this.gt = t; return l - s.r - this.r0 - (this.r1 - this.r0) * t;
  }
  solid(b, s) {
    const g = this.gap(s); if (s.fresh) { if (g > 0.02) s.fresh = false; return; } if (g >= 0) return; const r = this.r0 + (this.r1 - this.r0) * this.gt, [x, y, z] = _x; _o[0] -= x * r; _o[1] -= y * r; _o[2] -= z * r; if (y > 0.5) { b.n[0] = x; b.n[1] = y; b.n[2] = z; } this.contact(b, _o, x, y, z, -g, 0.35, s.kind || 'holz'); if (s.log) { s.log.wake(); }
  }
  blocked() { this.sense(); for (const w of this.rows) { this.at(w.t, _a); if (_a[1] - w.r - this.pad(w.t) < w.gy) return true; } return this.near.some(s => !s.fresh && this.gap(s) < 0); } // Schlägt der kippende Baum irgendwo an?
}
export { CM };
