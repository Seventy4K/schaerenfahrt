// Stoff als Gitter aus Massepunkten (XPBD): Zug, Scherung, Biegung, Wind auf jede Fläche, Kollision mit Kapseln und Boden. Ohne Grafik.
export class Cloth {
  constructor(W, H, rest, o) { // rest(i, j) -> [x, y, z] in Ruhelage; Reihe 0 ist festgemacht
    this.W = W; this.H = H; this.o = o; const n = W * H; this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.pin = new Float32Array(W * 3); this.pin0 = new Float32Array(W * 3); this.C = []; this.fresh = true; this.t = 0;
    const R = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) R.push(rest(i, j)); const id = (i, j) => j * W + i, add = (a, b, k) => this.C.push([a * 3, b * 3, Math.hypot(R[a][0] - R[b][0], R[a][1] - R[b][1], R[a][2] - R[b][2]), k, a < W ? 0 : 1, b < W ? 0 : 1]);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (j && i + 1 < W) add(id(i, j), id(i + 1, j), 1); if (j + 1 < H) add(id(i, j), id(i, j + 1), 1); if (i + 1 < W && j + 1 < H) { add(id(i, j), id(i + 1, j + 1), 0.35); add(id(i + 1, j), id(i, j + 1), 0.35); } if (i + 2 < W && j) add(id(i, j), id(i + 2, j), o.bend); if (j + 2 < H) add(id(i, j), id(i, j + 2), o.bend); }
    this.len = Array.from({ length: H }, (_, j) => { let s = 0; for (let k = 0; k < j; k++) { const a = R[id(W >> 1, k)], b = R[id(W >> 1, k + 1)]; s += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); } return s; });
  }
  place(f) { for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) f(i, j, this.p, (j * this.W + i) * 3); this.v.fill(0); this.pin.set(this.p.subarray(0, this.W * 3)); this.fresh = false; }
  // pins: Raumlage der obersten Reihe; caps: [ax,ay,az, bx,by,bz, r]; back: [x,y,z, nx,ny,nz] Rückenebene für die oberen Reihen; ground(x,z)
  // fall: so steil muss der Stoff mindestens hängen (Kosinus gegen das Lot), 0 = frei, etwa in der Rolle
  step(dt, pins, { caps, back, ground, wind, sub, fall = 0 }) {
    if (!(dt > 0)) return; const { W, H, p, q, v, o, C } = this, n = W * H, N = Math.max(1, Math.round(sub * dt * 60)), h = dt / N, damp = Math.exp(-o.damping * h); this.t += dt; this.pin0.set(this.pin); this.pin.set(pins);
    const gy = this.gy ||= new Float32Array(n); for (let a = 0; a < n; a++) gy[a] = ground(p[a * 3], p[a * 3 + 2]) + 0.02;
    let ux = 0, uy = 0, uz = 0; for (let i = 0; i < W * 3; i += 3) { ux += pins[i] - this.pin0[i]; uy += pins[i + 1] - this.pin0[i + 1]; uz += pins[i + 2] - this.pin0[i + 2]; } ux /= W * dt; uy /= W * dt; uz /= W * dt; /* Mitte der Naht, nicht eine Ecke: die schwingt beim Hieb weit aus */ const F = this.F ||= new Float32Array(n * 3), lift = o.lift * o.gravity, U = this.U ||= [0, 0, 0], ku = 1 - Math.exp(-14 * dt); U[0] += (ux - U[0]) * ku; U[1] += (uy - U[1]) * ku; U[2] += (uz - U[2]) * ku; // Tempo der Schultern: der Stoff darf nur begrenzt davon abweichen
    const gust = i => 1 + 0.35 * Math.sin(this.t * 2.3 + i * 0.7) + 0.22 * Math.sin(this.t * 6.1 + i * 1.9);
    for (let s = 1; s <= N; s++) {
      F.fill(0);
      for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) { // Luft drückt auf jede Masche: Kraft entlang der Flächennormalen, gemessen am Tempo gegen die Luft
        const a = (j * W + i) * 3, b = a + 3, c = a + W * 3, d = c + 3, ex = p[d] - p[a], ey = p[d + 1] - p[a + 1], ez = p[d + 2] - p[a + 2], fx = p[c] - p[b], fy = p[c + 1] - p[b + 1], fz = p[c + 2] - p[b + 2]; let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const g = gust(i + j), rx = wind[0] * g - (v[a] + v[d]) * 0.5, ry = -(v[a + 1] + v[d + 1]) * 0.3, rz = wind[1] * g - (v[a + 2] + v[d + 2]) * 0.5, u = rx * nx + ry * ny + rz * nz, k = o.air * u * (0.6 + 0.4 * Math.min(6, Math.abs(u))) * h * 0.25 * Math.min(1.4, l * 70); for (const e of [a, b, c, d]) { F[e] += nx * k; F[e + 1] += ny * k; F[e + 2] += nz * k; }
      }
      for (let a = W * 3; a < n * 3; a += 3) { const w = Math.hypot(F[a], F[a + 2]), z = lift * h, r = w > 0 ? z * Math.tanh(w / z) / w : 0; /* Luft bauscht den schweren Stoff, trägt ihn aber nie */ v[a] += F[a] * r; v[a + 1] += Math.max(-z, Math.min(0, F[a + 1])) - o.gravity * h; v[a + 2] += F[a + 2] * r; const m = Math.hypot(v[a] - U[0], v[a + 1] - U[1], v[a + 2] - U[2]), c = m > o.whip ? o.whip / m : 1; for (let k = 0; k < 3; k++) { v[a + k] = (U[k] + (v[a + k] - U[k]) * c) * damp; q[a + k] = p[a + k]; p[a + k] += v[a + k] * h; } }
      const f = s / N; for (let a = 0; a < W * 3; a++) p[a] = this.pin0[a] + (this.pin[a] - this.pin0[a]) * f;
      for (const [a, b, L, k, wa, wb] of C) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z) || 1e-6, c = (d - L) / d * k / (wa + wb || 1); if (wa) { p[a] += x * c; p[a + 1] += y * c; p[a + 2] += z * c; } if (wb) { p[b] -= x * c; p[b + 1] -= y * c; p[b + 2] -= z * c; } }
      for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) { // Der Stoff dehnt sich nicht: Abstand zur Naht begrenzt
        const a = (j * W + i) * 3, t = i * 3, x = p[a] - p[t], y = p[a + 1] - p[t + 1], z = p[a + 2] - p[t + 2], d = Math.hypot(x, y, z), m = this.len[j] * 1.06; if (d > m) { const c = m / d; p[a] = p[t] + x * c; p[a + 1] = p[t + 1] + y * c; p[a + 2] = p[t + 2] + z * c; }
        for (const K of caps) { const ax = K[3] - K[0], ay = K[4] - K[1], az = K[5] - K[2], bx = p[a] - K[0], by = p[a + 1] - K[1], bz = p[a + 2] - K[2], u = Math.max(0, Math.min(1, (ax * bx + ay * by + az * bz) / (ax * ax + ay * ay + az * az || 1))), dx = bx - ax * u, dy = by - ay * u, dz = bz - az * u, e = dx * dx + dy * dy + dz * dz; if (e < K[6] * K[6]) { const l = Math.sqrt(e) || 1e-4, c = (K[6] - l) / l; p[a] += dx * c; p[a + 1] += dy * c; p[a + 2] += dz * c; q[a] += (p[a] - q[a]) * 0.12; q[a + 1] += (p[a + 1] - q[a + 1]) * 0.12; q[a + 2] += (p[a + 2] - q[a + 2]) * 0.12; } }
        if (back && j < H * 0.6) { const e = (p[a] - back[0]) * back[3] + (p[a + 1] - back[1]) * back[4] + (p[a + 2] - back[2]) * back[5]; if (e < 0) { p[a] -= back[3] * e; p[a + 1] -= back[4] * e; p[a + 2] -= back[5] * e; } }
        if (fall) { const y = p[t + 1] - this.len[j] * fall, e = p[a + 1] - y; if (e > 0) { const c = Math.min(e, 0.012); p[a + 1] -= c; q[a + 1] -= c; if (v[a + 1] > 0) q[a + 1] = p[a + 1]; } }
        const g = gy[j * W + i]; if (p[a + 1] < g) { p[a + 1] = g; q[a] += (p[a] - q[a]) * 0.6; q[a + 2] += (p[a + 2] - q[a + 2]) * 0.6; }
      }
      const ih = 1 / h; for (let a = W * 3; a < n * 3; a++) v[a] = (p[a] - q[a]) * ih;
    }
  }
}
