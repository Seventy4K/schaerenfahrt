// Starre Körper mit Gelenken (XPBD, viele kleine Teilschritte). Ohne Grafik, läuft auch in node.
// Körper: Quader mit Masse und Trägheit, Gelenke als Kugelgelenk mit Anschlag, Boden als Ebene unter jedem Körper, Wände, Wasser.
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
export const rot = (q, x, y, z, o) => { const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x); o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty; o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz; o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx; return o; };
export const inv = (q, x, y, z, o) => { _c[0] = -q[0]; _c[1] = -q[1]; _c[2] = -q[2]; _c[3] = q[3]; return rot(_c, x, y, z, o); };
const mul = (a, b, o) => { const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]; o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; };
const _c = [0, 0, 0, 1], _l = [0, 0, 0], _i = [0, 0, 0], _r = [0, 0, 0], _ra = [0, 0, 0], _rb = [0, 0, 0], _u = [0, 0, 0], _w = [0, 0, 0], _qd = [0, 0, 0, 1], _qe = [0, 0, 0, 1];
const spin = (b, x, y, z) => { const q = b.q, a = 0.5 * (x * q[3] + y * q[2] - z * q[1]), c = 0.5 * (y * q[3] + z * q[0] - x * q[2]), d = 0.5 * (z * q[3] + x * q[1] - y * q[0]), w = -0.5 * (x * q[0] + y * q[1] + z * q[2]); q[0] += a; q[1] += c; q[2] += d; q[3] += w; const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l; };
const iw = (b, x, y, z, o) => { inv(b.q, x, y, z, _l); return rot(b.q, _l[0] * b.ii[0], _l[1] * b.ii[1], _l[2] * b.ii[2], o); }; // Trägheit^-1 * Vektor, im Raum
const cross = (a, x, y, z, o) => { o[0] = a[1] * z - a[2] * y; o[1] = a[2] * x - a[0] * z; o[2] = a[0] * y - a[1] * x; return o; };
export const weight = (b, r, nx, ny, nz) => { cross(r, nx, ny, nz, _r); const x = _r[0], y = _r[1], z = _r[2]; iw(b, x, y, z, _i); return b.im + x * _i[0] + y * _i[1] + z * _i[2]; };
export const push = (b, r, px, py, pz) => { b.p[0] += px * b.im; b.p[1] += py * b.im; b.p[2] += pz * b.im; cross(r, px, py, pz, _r); iw(b, _r[0], _r[1], _r[2], _i); spin(b, _i[0], _i[1], _i[2]); };
export const kick = (b, r, px, py, pz) => { b.v[0] += px * b.im; b.v[1] += py * b.im; b.v[2] += pz * b.im; cross(r, px, py, pz, _r); iw(b, _r[0], _r[1], _r[2], _i); b.w[0] += _i[0]; b.w[1] += _i[1]; b.w[2] += _i[2]; };

export class Rigid {
  // env: {ground(x,z), wall?(x,z,r)->[x,z], water?(x,z)}; o: Werte aus physics.json/ragdoll
  constructor(env, o) { this.env = env; this.o = o; this.B = []; this.J = []; this.pairs = null; this.t = 0; this.still = 0; this.asleep = false; this.hits = []; this.density = 0.8; }
  // Quader mit halben Kanten h, Mitte p, Lage q, Masse m; pts: Berührpunkte im Körperraum
  body(p, q, h, m, pts) { const f = m / 3, I = [f * (h[1] ** 2 + h[2] ** 2), f * (h[0] ** 2 + h[2] ** 2), f * (h[0] ** 2 + h[1] ** 2)], lo = Math.max(...I) * 0.25; const b = { p: [...p], q: [...q], v: [0, 0, 0], w: [0, 0, 0], h, m, im: 1 / m, ii: I.map(x => 1 / Math.max(x, lo)), pts, pp: [0, 0, 0], pq: [0, 0, 0, 1], gy: 0, n: [0, 1, 0], wall: null, r: Math.min(h[0], h[1], h[2]), R: Math.hypot(...h), wet: 0, i: this.B.length }; this.B.push(b); return b; }
  // Gelenk an der Raumstelle at. lim: {box:[[x0,x1],[y0,y1],[z0,z1]]} Drehvektor gegenüber der Grundstellung, oder {cone:[x,y,z], max} für die Knochenachse -y
  joint(a, b, at, lim) { const j = { a, b, ra: inv(a.q, at[0] - a.p[0], at[1] - a.p[1], at[2] - a.p[2], [0, 0, 0]), rb: inv(b.q, at[0] - b.p[0], at[1] - b.p[1], at[2] - b.p[2], [0, 0, 0]), lim, on: true }; if (lim?.cone) { const l = Math.hypot(...lim.cone); j.cone = lim.cone.map(x => x / l); } this.J.push(j); return j; }
  // Körper, die sich zu Beginn nicht berühren und kein Gelenk teilen, stoßen sich ab
  collide(k = 0.85) { this.pk = k; this.pairs = []; for (const a of this.B) for (const b of this.B) { if (a.i >= b.i || this.J.some(j => j.on && ((j.a === a && j.b === b) || (j.a === b && j.b === a)))) continue; const d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]); this.pairs.push([a, b, Math.min((a.r + b.r) * k, d)]); } }
  impulse(b, at, x, y, z) { _ra[0] = at[0] - b.p[0]; _ra[1] = at[1] - b.p[1]; _ra[2] = at[2] - b.p[2]; kick(b, _ra, x, y, z); this.wake(); }
  wake() { this.asleep = false; this.still = 0; }
  sense() { // Umgebung einmal je Bild abtasten
    const E = this.env; for (const b of this.B) {
      const x = b.p[0], z = b.p[2], e = 0.25, g = E.ground(x, z), gx = (E.ground(x + e, z) - E.ground(x - e, z)) / (2 * e), gz = (E.ground(x, z + e) - E.ground(x, z - e)) / (2 * e), k = Math.max(Math.abs(gx), Math.abs(gz)) > 3 ? 0 : 1, l = 1 / Math.hypot(gx * k, 1, gz * k); b.gy = g; b.gx = x; b.gz = z; b.n[0] = -gx * k * l; b.n[1] = l; b.n[2] = -gz * k * l;
      b.wall = null; if (E.wall && b.p[1] - g < 2.2) { const q = E.wall(x, z, b.r), dx = q[0] - x, dz = q[1] - z, d = Math.hypot(dx, dz); if (d > 1e-3) b.wall = [dx / d, dz / d, q[0], q[1]]; }
      b.sea = E.water ? E.water(x, z) : -99;
    }
  }
  // movers: [{x,y,z,r,h}] stehende Figuren, die Körper beiseite schieben
  step(dt, movers) {
    if (!(dt > 0)) return; this.t += dt; this.hits.length = 0;
    if (movers) for (const m of movers) for (const b of this.B) { const dx = b.p[0] - m.x, dz = b.p[2] - m.z, d = Math.hypot(dx, dz), R = m.r + b.r * 0.6; if (d < R && b.p[1] > m.y - 0.3 && b.p[1] < m.y + m.h) { const k = Math.min(2.4, (R - d) * 14) / (d || 1); b.v[0] += (dx * k - b.v[0]) * 0.3; b.v[2] += (dz * k - b.v[2]) * 0.3; this.wake(); } }
    if (this.asleep) return; this.sense(); const o = this.o, n = Math.max(1, Math.round(o.substeps * dt * 60)), h = dt / n, tone = o.tone[1] + (o.tone[0] - o.tone[1]) * Math.max(0, 1 - this.t / o.toneTime);
    for (let i = 0; i < n; i++) this.sub(h, tone);
    let e = 0; for (const b of this.B) e = Math.max(e, this.rate(b)); this.motion = e; this.still = e < o.sleep * (b0(this) ? 3 : 1) ? this.still + dt : 0; if (this.still > 0.6) this.asleep = true;
  }
  rate(b) { return Math.max(Math.hypot(...b.v), Math.hypot(...b.w) * b.R * 0.7); } // wie schnell sich der Körper sichtbar bewegt
  sub(h, tone) {
    const o = this.o, B = this.B, ih = 1 / h, vmax = o.maxSpeed;
    for (const b of B) {
      const v = b.v, w = b.w, dep = b.sea - (b.p[1] - b.r), s = b.wet = dep > 0 ? cl(dep / (2 * b.r + 0.02), 0, 1) : 0; // Auftrieb und Wasserwiderstand
      v[1] -= o.gravity * (1 - s / this.density) * h; const dr = Math.exp(-(0.08 + 3.2 * s) * h), da = Math.exp(-(0.35 + 3 * s) * h); for (let k = 0; k < 3; k++) { v[k] *= dr; w[k] *= da; }
      const l = Math.hypot(v[0], v[1], v[2]); if (l > vmax) for (let k = 0; k < 3; k++) v[k] *= vmax / l; const a = Math.hypot(w[0], w[1], w[2]); if (a > 22) for (let k = 0; k < 3; k++) w[k] *= 22 / a;
      for (let k = 0; k < 3; k++) { b.pp[k] = b.p[k]; b.p[k] += v[k] * h; } for (let k = 0; k < 4; k++) b.pq[k] = b.q[k]; spin(b, w[0] * h, w[1] * h, w[2] * h); b.touch = 0; b.vin = -v[1];
    }
    for (const j of this.J) if (j.on) { this.limit(j, h); this.hold(j); }
    if (this.pairs) for (const [a, b, R] of this.pairs) { const x = b.p[0] - a.p[0], y = b.p[1] - a.p[1], z = b.p[2] - a.p[2], d = Math.hypot(x, y, z); if (d >= R || d < 1e-5) continue; const c = Math.min(R - d, 0.006) / d / (a.im + b.im) * 0.6; a.p[0] -= x * c * a.im; a.p[1] -= y * c * a.im; a.p[2] -= z * c * a.im; b.p[0] += x * c * b.im; b.p[1] += y * c * b.im; b.p[2] += z * c * b.im; const e = c * 0.8; a.pp[0] -= x * e * a.im; a.pp[1] -= y * e * a.im; a.pp[2] -= z * e * a.im; b.pp[0] += x * e * b.im; b.pp[1] += y * e * b.im; b.pp[2] += z * e * b.im; }
    for (const b of B) this.floor(b);
    for (const b of B) { // Tempo aus dem Weg
      for (let k = 0; k < 3; k++) b.v[k] = (b.p[k] - b.pp[k]) * ih; const p = b.pq; _qd[0] = -p[0]; _qd[1] = -p[1]; _qd[2] = -p[2]; _qd[3] = p[3]; mul(b.q, _qd, _qe); const s = _qe[3] < 0 ? -2 * ih : 2 * ih; b.w[0] = _qe[0] * s; b.w[1] = _qe[1] * s; b.w[2] = _qe[2] * s;
      if (b.touch) { const vn = b.v[0] * b.n[0] + b.v[1] * b.n[1] + b.v[2] * b.n[2]; if (b.vin > 1.2 && vn < b.vin * o.bounce) { const d = b.vin * o.bounce - Math.max(0, vn); for (let k = 0; k < 3; k++) b.v[k] += b.n[k] * d * 0.5; if (this.hits.length < 6) this.hits.push([b, b.vin]); } else { const m = Math.max(0.9, -b.vin), d = vn - m; if (d > 0) for (let k = 0; k < 3; k++) b.v[k] -= b.n[k] * d; } /* Herausschieben aus dem Boden darf nicht wegschleudern */ const r = Math.exp(-(b.roll ?? 5) * h); for (let k = 0; k < 3; k++) b.w[k] *= r; }
    }
    const f = 1 - Math.exp(-tone * h); for (const j of this.J) if (j.on) { const { a, b } = j, ia = 1 / Math.max(...a.ii), ib = 1 / Math.max(...b.ii), s = ia + ib; for (let k = 0; k < 3; k++) { const d = (b.w[k] - a.w[k]) * f; a.w[k] += d * ib / s; b.w[k] -= d * ia / s; } } // Gelenkreibung
  }
  hold(j) {
    const { a, b } = j; rot(a.q, ...j.ra, _ra); rot(b.q, ...j.rb, _rb); let x = b.p[0] + _rb[0] - a.p[0] - _ra[0], y = b.p[1] + _rb[1] - a.p[1] - _ra[1], z = b.p[2] + _rb[2] - a.p[2] - _ra[2]; const d = Math.hypot(x, y, z); if (d < 1e-7) return; x /= d; y /= d; z /= d;
    const l = d / (weight(a, _ra, x, y, z) + weight(b, _rb, x, y, z)); push(a, _ra, x * l, y * l, z * l); push(b, _rb, -x * l, -y * l, -z * l);
  }
  turn(a, b, x, y, z, cap) { // b gegenüber a um den Raum-Drehvektor drehen
    let d = Math.hypot(x, y, z); if (d < 1e-5) return; x /= d; y /= d; z /= d; d = Math.min(d, cap); iw(a, x, y, z, _u); iw(b, x, y, z, _w); const l = d / (x * (_u[0] + _w[0]) + y * (_u[1] + _w[1]) + z * (_u[2] + _w[2])); spin(a, -_u[0] * l, -_u[1] * l, -_u[2] * l); spin(b, _w[0] * l, _w[1] * l, _w[2] * l);
  }
  limit(j, h) {
    const { a, b, lim } = j; if (!lim) return; const cap = 9 * h;
    if (j.cone) { rot(a.q, ...j.cone, _ra); rot(b.q, 0, -1, 0, _rb); const c = cl(_ra[0] * _rb[0] + _ra[1] * _rb[1] + _ra[2] * _rb[2], -1, 1), an = Math.acos(c); if (an <= lim.max) return; cross(_rb, _ra[0], _ra[1], _ra[2], _u); const l = Math.hypot(..._u); if (l < 1e-4) return; const k = (an - lim.max) / l; return this.turn(a, b, _u[0] * k, _u[1] * k, _u[2] * k, cap); }
    _qd[0] = -a.q[0]; _qd[1] = -a.q[1]; _qd[2] = -a.q[2]; _qd[3] = a.q[3]; mul(_qd, b.q, _qe); const s = _qe[3] < 0 ? -1 : 1, l = Math.hypot(_qe[0], _qe[1], _qe[2]), k = l < 1e-6 ? 2 * s : 2 * Math.atan2(l, _qe[3] * s) / l * s, X = lim.box; let bad = 0; for (let i = 0; i < 3; i++) { const v = _qe[i] * k, c = cl(v, X[i][0], X[i][1]); _ra[i] = c; bad += Math.abs(v - c); } if (bad < 1e-4) return;
    const t = Math.hypot(_ra[0], _ra[1], _ra[2]), m = t < 1e-6 ? 0.5 : Math.sin(t / 2) / t; _qd[0] = _ra[0] * m; _qd[1] = _ra[1] * m; _qd[2] = _ra[2] * m; _qd[3] = Math.cos(t / 2); _qe[0] *= -1; _qe[1] *= -1; _qe[2] *= -1; mul(_qd, _qe, _qd); const u = _qd[3] < 0 ? -2 : 2; rot(a.q, _qd[0] * u, _qd[1] * u, _qd[2] * u, _rb); this.turn(a, b, _rb[0], _rb[1], _rb[2], cap);
  }
  floor(b) {
    const n = b.n, W = b.wall, q = b.p, above = (q[0] - b.gx) * n[0] + (q[1] - b.gy) * n[1] + (q[2] - b.gz) * n[2];
    if (above < b.R) for (const c of b.pts) {
      rot(b.q, c[0], c[1], c[2], _rb); const x = q[0] + _rb[0], y = q[1] + _rb[1], z = q[2] + _rb[2], d = (x - b.gx) * n[0] + (y - b.gy) * n[1] + (z - b.gz) * n[2]; if (d >= 0) continue; b.touch++;
      const rx = _rb[0], ry = _rb[1], rz = _rb[2], w = weight(b, _rb, n[0], n[1], n[2]), l = Math.min(-d, 0.03) / w; push(b, _rb, n[0] * l, n[1] * l, n[2] * l);
      rot(b.pq, c[0], c[1], c[2], _ra); rot(b.q, c[0], c[1], c[2], _rb); let tx = q[0] + _rb[0] - b.pp[0] - _ra[0], ty = q[1] + _rb[1] - b.pp[1] - _ra[1], tz = q[2] + _rb[2] - b.pp[2] - _ra[2]; const k = tx * n[0] + ty * n[1] + tz * n[2]; tx -= n[0] * k; ty -= n[1] * k; tz -= n[2] * k; const t = Math.hypot(tx, ty, tz); if (t < 1e-7) continue; tx /= t; ty /= t; tz /= t; // Haftung und Gleitreibung
      const g = Math.min(t / weight(b, _rb, tx, ty, tz), l * this.o.friction + 1e-6); push(b, _rb, -tx * g, -ty * g, -tz * g);
    }
    if (W) { const d = (q[0] - W[2]) * W[0] + (q[2] - W[3]) * W[1]; if (d < 0) { const k = Math.min(-d, 0.02); q[0] += W[0] * k; q[2] += W[1] * k; } }
  }
}
const b0 = r => r.t > 5; // nach 5 s darf auch leichtes Zittern einschlafen
