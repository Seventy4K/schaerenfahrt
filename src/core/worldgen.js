// Weltgenerator. Reihenfolge folgt der Ursache: Kontinente → Platten → Erosion → Klima → Abfluss → Biome → Orte.
import data from '../data/world.json';
import { hashString, rng, perlin, fbm, clamp, lerp, smooth, hash2 } from './noise.js';
import { steppe, moorBasins, digPools, poolObject, steppePlant, moorPlant, biomes } from './biomes.js';

export const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const curve = (pts, x) => { // stückweise lineare Spline mit weichen Übergängen
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
};
const FLOOR = [[0, 0], [9, -1.3], [26, -5.2], [60, -10], [140, -18], [330, -30]];

// Exakte euklidische Distanz (in Zellen) zur nächsten Zelle mit mask[i] === v
export function distanceTo(mask, v, N) {
  const INF = 1e12, f = new Float64Array(N), d = new Float64Array(N), k = new Int32Array(N), z = new Float64Array(N + 1), out = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) out[i] = mask[i] === v ? 0 : INF;
  const line = (o, s) => {
    for (let i = 0; i < N; i++) f[i] = out[o + i * s];
    let n = 0; k[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < N; q++) {
      let t = (f[q] + q * q - f[k[n]] - k[n] * k[n]) / (2 * q - 2 * k[n]);
      while (t <= z[n]) { n--; t = (f[q] + q * q - f[k[n]] - k[n] * k[n]) / (2 * q - 2 * k[n]); }
      n++; k[n] = q; z[n] = t; z[n + 1] = INF;
    }
    n = 0;
    for (let q = 0; q < N; q++) { while (z[n + 1] < q) n++; d[q] = (q - k[n]) ** 2 + f[k[n]]; }
    for (let i = 0; i < N; i++) out[o + i * s] = d[i];
  };
  for (let x = 0; x < N; x++) line(x, N);
  for (let y = 0; y < N; y++) line(y * N, 1);
  for (let i = 0; i < N * N; i++) out[i] = Math.sqrt(out[i]);
  return out;
}
export function quantile(values, q) { const a = Float32Array.from(values).sort(); return a.length ? a[clamp((a.length * q) | 0, 0, a.length - 1)] : 0; }

export function components(N, inside) {
  const label = new Int32Array(N * N), sizes = [0], stack = new Int32Array(N * N);
  for (let s = 0; s < N * N; s++) {
    if (label[s] || !inside(s)) continue;
    const id = sizes.length; let n = 0, c = 0; stack[n++] = s; label[s] = id;
    while (n) {
      const p = stack[--n], x = p % N, y = (p / N) | 0; c++;
      if (x > 0 && !label[p - 1] && inside(p - 1)) label[stack[n++] = p - 1] = id;
      if (x < N - 1 && !label[p + 1] && inside(p + 1)) label[stack[n++] = p + 1] = id;
      if (y > 0 && !label[p - N] && inside(p - N)) label[stack[n++] = p - N] = id;
      if (y < N - 1 && !label[p + N] && inside(p + N)) label[stack[n++] = p + N] = id;
    }
    sizes.push(c);
  }
  return { label, sizes };
}

// ---------- 1) Kontinentalität ----------
// Landfeld (größer = eher Land). Auch der Wandelring baut darauf auf, mit eigenem Seed je Abschnitt.
export function landField(seed) {
  const a = perlin(seed), b = perlin(seed + 1), r = rng(seed + 2), S = data.continentScale, ox = r() * 100, oz = r() * 100;
  return (x, z) => {
    const wx = x + data.warp * fbm(b, x / 260 + 7, z / 260, 3), wz = z + data.warp * fbm(b, x / 260, z / 260 + 31, 3);
    let c = fbm(a, wx / S + ox, wz / S + oz, 6, 0.48);
    c += 0.10 * fbm(b, x / 75 + 50, z / 75, 3); // Schären
    // Sunde: gewundene Rinnen zerlegen die Landmasse in Inseln
    const st = Math.abs(fbm(b, wx / data.straitScale + 90, wz / data.straitScale + 20, 2)); return c - data.straitDepth * (1 - smooth(0.01, 0.2, st));
  };
}
export const rimMask = rad => smooth(0.84, 0.965, rad / data.radius) * 1.1; // runder Weltrand: außen immer Meer
function continents(seed, N, cell, half) {
  const field = landField(seed), r = rng(seed + 3), f = new Float32Array(N * N), inside = [], core = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -half + i * cell, z = -half + j * cell, k = j * N + i, rad = Math.hypot(x, z);
    if (rad > data.radius) { f[k] = -9; continue; } f[k] = field(x, z) + 0.05 * (1 - smooth(0, 0.75, rad / data.radius)) - rimMask(rad);
    if (rad < data.core) { core[k] = 1; inside.push(f[k]); }
  }
  const share = lerp(data.landShare[0], data.landShare[1], r()), th = quantile(inside, 1 - share);
  const land = new Uint8Array(N * N);
  for (let i = 0; i < f.length; i++) land[i] = f[i] > th ? 1 : 0;
  // Binnentümpel schließen, Krümel-Inseln unter 9 Zellen entfernen
  const sea = components(N, i => !land[i]), main = sea.label[0];
  for (let i = 0; i < land.length; i++) if (!land[i] && sea.label[i] !== main) land[i] = 1;
  const isl = components(N, i => land[i]);
  for (let i = 0; i < land.length; i++) if (land[i] && isl.sizes[isl.label[i]] < 9) land[i] = 0;
  const kern = components(N, i => land[i] && core[i]), big = kern.sizes.filter(s => s * cell * cell > 6000), total = kern.sizes.reduce((s, x) => s + x, 0); // gezählt wird nur der feste Kern
  return { land, f, th, islands: big.length, largest: Math.max(...kern.sizes) / total };
}

// ---------- 2) Platten ----------
function uplift(seed, N, cell, half, inland) {
  const r = rng(seed), n = perlin(seed + 1), w = perlin(seed + 2), P = [];
  const g = Math.ceil(Math.sqrt(data.plates));
  for (let k = 0; k < data.plates; k++) {
    const a = r() * Math.PI * 2, sp = 0.5 + r() * 0.5;
    P.push({ x: (((k % g) + 0.15 + r() * 0.7) / g * 2 - 1) * half, z: ((((k / g) | 0) + 0.15 + r() * 0.7) / g * 2 - 1) * half, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp });
  }
  const U = new Float32Array(N * N), W = data.mountainWidth;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const L = inland[j * N + i]; if (L <= 0) continue;
    const x = -half + i * cell, z = -half + j * cell;
    const px = x + 60 * fbm(w, x / 170, z / 170, 2), pz = z + 60 * fbm(w, x / 170 + 40, z / 170, 2);
    let a = null, b = null, da = 1e9, db = 1e9;
    for (const p of P) { const d = Math.hypot(p.x - px, p.z - pz); if (d < da) { b = a; db = da; a = p; da = d; } else if (d < db) { b = p; db = d; } }
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    const conv = ((a.vx - b.vx) * dx + (a.vz - b.vz) * dz) / l, dist = (db * db - da * da) / (2 * l);
    if (conv <= 0.05) continue;
    const fall = Math.exp(-((dist / W) ** 2)); if (fall < 0.01) continue;
    let rid = 0, amp = 1, fq = 1 / 95, t = 0;
    for (let o = 0; o < 4; o++) { const v = 1 - Math.abs(n(x * fq + o * 13, z * fq)); rid += amp * v * v; t += amp; amp *= 0.45; fq *= 2.1; }
    U[j * N + i] = conv * fall * (0.25 + 0.75 * rid / t) * smooth(12, 105, L);
  }
  const on = []; for (let i = 0; i < U.length; i++) if (U[i] > 0.02) on.push(U[i]);
  const top = on.length > 400 ? quantile(on, 0.995) : 1, k = data.mountainHeight / Math.max(top, 0.25);
  for (let i = 0; i < U.length; i++) U[i] = Math.min(U[i] * k, data.mountainHeight * 1.1);
  return U;
}

// ---------- 3) Erosion ----------
export function erode(H, N, cell, seed, drops) {
  const r = rng(seed), starts = []; for (let i = 0; i < H.length; i++) { if (H[i] > 2.5) starts.push(i); }
  if (!starts.length) return;
  const R = 2, brush = []; let bs = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const w = Math.max(0, R + 0.5 - Math.hypot(x, y)); if (w) { brush.push([x, y, w]); bs += w; } }
  const bo = Int32Array.from(brush, b => b[1] * N + b[0]), bw = Float32Array.from(brush, b => b[2] / bs);
  for (let i = 0; i < H.length; i++) H[i] /= cell;
  for (let d = 0; d < drops; d++) {
    const s = starts[(r() * starts.length) | 0];
    let x = s % N + r(), y = ((s / N) | 0) + r(), dx = 0, dy = 0, v = 1, water = 1, sed = 0;
    for (let k = 0; k < 48; k++) {
      const X = x | 0, Y = y | 0; if (X < 3 || Y < 3 || X > N - 5 || Y > N - 5) break;
      const u = x - X, w = y - Y, i = Y * N + X, a = H[i], b = H[i + 1], c = H[i + N], e = H[i + N + 1];
      const h = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + e * u * w;
      if (h < 0) break;
      dx = dx * 0.08 - ((b - a) * (1 - w) + (e - c) * w) * 0.92; dy = dy * 0.08 - ((c - a) * (1 - u) + (e - b) * u) * 0.92;
      const l = Math.hypot(dx, dy); if (l < 1e-6) break;
      dx /= l; dy /= l; x += dx; y += dy;
      const X2 = x | 0, Y2 = y | 0; if (X2 < 2 || Y2 < 2 || X2 > N - 4 || Y2 > N - 4) break;
      const u2 = x - X2, w2 = y - Y2, i2 = Y2 * N + X2;
      const h2 = H[i2] * (1 - u2) * (1 - w2) + H[i2 + 1] * u2 * (1 - w2) + H[i2 + N] * (1 - u2) * w2 + H[i2 + N + 1] * u2 * w2, dh = h2 - h;
      const cap = Math.max(-dh, 0.008) * v * water * 4.5;
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= dep;
        H[i] += dep * (1 - u) * (1 - w); H[i + 1] += dep * u * (1 - w); H[i + N] += dep * (1 - u) * w; H[i + N + 1] += dep * u * w;
      } else {
        const er = Math.min((cap - sed) * 0.25, -dh); sed += er;
        for (let q = 0; q < bo.length; q++) H[i + bo[q]] -= er * bw[q];
      }
      v = Math.sqrt(Math.max(0, v * v - dh * 4)); water *= 0.975;
    }
  }
  for (let i = 0; i < H.length; i++) H[i] *= cell;
}
export function talus(H, N, limit, passes) { // zu steile Hänge rutschen nach
  for (let p = 0; p < passes; p++) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const c = j * N + i; if (H[c] < 1) continue;
    let lo = c; for (const o of [1, -1, N, -N]) if (H[c + o] < H[lo]) lo = c + o;
    const e = H[c] - H[lo] - limit; if (e > 0) { H[c] -= e * 0.45; H[lo] += e * 0.45; }
  }
}

// ---------- 4) Priority-Flood: Parent-Baum vom Meer aus ----------
function flood(H, N) {
  const size = N * N, parent = new Int32Array(size).fill(-1), order = new Int32Array(size), done = new Uint8Array(size), heap = new Int32Array(size + 1), F = Float32Array.from(H);
  let n = 0, cnt = 0;
  const push = i => { let c = n++; const v = F[i]; while (c > 0) { const p = (c - 1) >> 1; if (F[heap[p]] <= v) break; heap[c] = heap[p]; c = p; } heap[c] = i; };
  const pop = () => { const top = heap[0], last = heap[--n], v = F[last]; let c = 0; for (;;) { let k = 2 * c + 1; if (k >= n) break; if (k + 1 < n && F[heap[k + 1]] < F[heap[k]]) k++; if (F[heap[k]] >= v) break; heap[c] = heap[k]; c = k; } heap[c] = last; return top; };
  for (let i = 0; i < size; i++) if (H[i] <= 0) { done[i] = 1; const x = i % N, y = (i / N) | 0; if ((x > 0 && H[i - 1] > 0) || (x < N - 1 && H[i + 1] > 0) || (y > 0 && H[i - N] > 0) || (y < N - 1 && H[i + N] > 0)) { F[i] = 0; push(i); } }
  while (n) {
    const c = pop(), x = c % N, y = (c / N) | 0; if (H[c] > 0) order[cnt++] = c;
    for (const [a, b] of N8) {
      const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
      const k = Y * N + X; if (done[k]) continue; done[k] = 1; parent[k] = c;
      if (F[k] < F[c] + 0.004) F[k] = F[c] + 0.004; push(k);
    }
  }
  for (let i = 0; i < size; i++) if (H[i] > 0) H[i] = F[i];
  return { parent, order, cnt };
}

// ---------- 5) Klima ----------
function climate(H, N, cell, dir, seed) {
  const M = ((N - 1) >> 2) + 1, cs = cell * 4, q = new Float32Array(M * M), cx = Math.cos(dir), cz = Math.sin(dir), n = perlin(seed);
  const at = (x, z) => { const i = x / cell | 0, j = z / cell | 0; return i < 0 || j < 0 || i >= N || j >= N ? 0 : Math.max(0, H[j * N + i]); };
  const STEP = 14, K = 46;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i * cs, z = j * cs; let hum = 1, rain = 0, prev = at(x - cx * STEP * K, z - cz * STEP * K);
    for (let k = K - 1; k >= 0; k--) { // Luftpaket von Luv her verfolgen
      const h = at(x - cx * STEP * k, z - cz * STEP * k);
      if (h <= 0) { hum += (1 - hum) * 0.10; rain *= 0.7; } // Meer lädt Feuchte nach
      else { const up = Math.max(0, h - prev), rr = hum * clamp(0.012 + up * 0.035, 0, 0.5); hum -= rr; rain = rain * 0.72 + rr; if (h < prev) rain *= 0.86; }
      prev = h;
    }
    q[j * M + i] = rain * 1.6 + hum * 0.42 + 0.07 * fbm(n, x / 210, z / 210, 3);
  }
  const t = new Float32Array(M * M); // Wetter ist unscharf
  for (let p = 0; p < 4; p++) { for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let s = 0, c = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const X = i + a, Y = j + b; if (X >= 0 && Y >= 0 && X < M && Y < M) { s += q[Y * M + X]; c++; } } t[j * M + i] = s / c; } q.set(t); }
  const out = new Float32Array(N * N), land = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const X = Math.min(i >> 2, M - 2), Y = Math.min(j >> 2, M - 2), u = i / 4 - X, v = j / 4 - Y, k = Y * M + X;
    out[j * N + i] = lerp(lerp(q[k], q[k + 1], u), lerp(q[k + M], q[k + M + 1], u), v);
    if (H[j * N + i] > 0 && !((i + j) & 3)) land.push(out[j * N + i]);
  }
  const lo = quantile(land, 0.01), hi = quantile(land, 0.99);
  for (let i = 0; i < out.length; i++) out[i] = clamp((out[i] - lo) / (hi - lo + 1e-6), 0, 1);
  return out;
}

// Günstigster Weg über das Raster. cost(von, nach, Strecke) → Kosten oder Infinity, done(zelle) beendet die Suche.
function dijkstra(N, src, cost, done, limit = 1e9) {
  const D = new Float32Array(N * N).fill(1e12), P = new Int32Array(N * N).fill(-1), hk = [src], hv = [0]; D[src] = 0; let cnt = 0;
  while (hk.length) {
    const c = hk[0], v = hv[0], lk = hk.pop(), lv = hv.pop();
    if (hk.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= hk.length) break; if (k + 1 < hk.length && hv[k + 1] < hv[k]) k++; if (hv[k] >= lv) break; hk[i] = hk[k]; hv[i] = hv[k]; i = k; } hk[i] = lk; hv[i] = lv; }
    if (v > D[c]) continue; if (done(c, v) || ++cnt > limit) return { end: c, D, P }; const x = c % N, y = (c / N) | 0; if (x < 2 || y < 2 || x > N - 3 || y > N - 3) continue;
    for (const [a, b] of N8) { const k = c + b * N + a, w = cost(c, k, a && b ? 1.4142 : 1); if (w === Infinity) continue; const d = v + w; if (d < D[k] - 1e-6) { D[k] = d; P[k] = c; let i = hk.length; hk.push(k); hv.push(d); while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= d) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = d; } }
  }
  return { end: -1, D, P };
}
const trace = (P, c) => { const o = []; for (; c >= 0; c = P[c]) o.push(c); return o.reverse(); };

// Einzelne Bergmassive im Inselinneren, zusätzlich zu den Plattenrändern
function massifs(seed, N, cell, half, inland, U) {
  const r = rng(seed), n = perlin(seed + 1), P = [], c = []; for (let i = 0; i < N * N; i += 7) if (inland[i] > 48) c.push(i);
  for (let k = 0; c.length && k < 900 && P.length < data.peaks; k++) { const i = c[(r() * c.length) | 0], x = -half + (i % N) * cell, z = -half + ((i / N) | 0) * cell; if (U[i] < 25 && !P.some(p => Math.hypot(p.x - x, p.z - z) < data.peakSpacing)) P.push({ x, z, h: lerp(...data.peakHeight, r()) * Math.min(1, inland[i] / 75), R: Math.min(105, inland[i] * 1.15 + 14) }); }
  for (let i = 0; i < N * N; i++) { if (inland[i] <= 0) continue; const x = -half + (i % N) * cell, z = -half + ((i / N) | 0) * cell;
    for (const p of P) { const wx = x + 14 * n(x / 40, z / 40), wz = z + 14 * n(x / 40 + 50, z / 40), d = Math.hypot(wx - p.x, wz - p.z) / p.R; if (d >= 1) continue; const a = Math.atan2(wz - p.z, wx - p.x), rib = 0.82 + 0.3 * (1 - Math.abs(n(Math.cos(a) * 1.7 + p.x, Math.sin(a) * 1.7 + d * 0.7))); U[i] = Math.max(U[i], p.h * Math.pow(1 - d, 1.25) * lerp(1, rib, smooth(0, 0.25, d)) * smooth(4, 45, inland[i])); } }
}

// Hauptflüsse: vom Bergland quer durch die Insel zu einer entfernten Küste, in Tälern und mit Bögen
function mainRivers(H, N, cell, half, seed) {
  const inner = i => Math.hypot(-half + (i % N) * cell, -half + ((i / N) | 0) * cell) < data.core - 32, isl = components(N, i => H[i] > 0 && inner(i)), r = rng(seed), n = perlin(seed + 1), out = [], used = new Uint8Array(N * N), X = i => -half + (i % N) * cell, Z = i => -half + ((i / N) | 0) * cell;
  const ids = isl.sizes.map((s, i) => [s, i]).filter(([s, i]) => i && s * cell * cell > 26000).sort((a, b) => b[0] - a[0]), jobs = ids.slice(0, data.mainRivers).map(a => a[1]); if (ids.length && jobs.length < data.mainRivers) jobs.push(ids[0][1]); if (ids[0]?.[0] * cell * cell > 120000 && jobs.length < data.mainRivers) jobs.push(ids[0][1]);
  for (const id of jobs) {
    const land = []; for (let i = 0; i < N * N; i += 3) if (isl.label[i] === id && !used[i] && H[i] > 7) land.push(i); if (land.length < 30) continue;
    let src = -1, bv = -1e9; for (let k = 0; k < 60; k++) { const c = land[(r() * land.length) | 0], v = Math.min(H[c], 30) - Math.max(0, H[c] - 42) + r() * 8; if (v > bv) { bv = v; src = c; } }
    const wob = i => 1 + 1.6 * Math.max(0, n(X(i) / 55, Z(i) / 55) + 0.25);
    const { D, P } = dijkstra(N, src, (a, b, d) => used[b] || isl.label[a] !== id || !inner(b) ? Infinity : d * wob(b) * (1 + (Math.max(0, H[b]) / 13) ** 2 * 0.35 + Math.max(0, H[b] - H[a]) * 1.5), () => false);
    const mouths = []; for (let i = 0; i < N * N; i++) if (D[i] < 1e11 && H[i] <= 0 && inner(i)) mouths.push(i); if (!mouths.length) continue;
    // Mündung nicht auf dem kürzesten Weg: weit entfernt, aber noch ohne absurden Umweg
    let best = -1, bs = -1e9; for (const m of mouths) { const far = Math.hypot(X(m) - X(src), Z(m) - Z(src)), v = far - D[m] * 0.42 + n(X(m) / 80, Z(m) / 80 + 9) * 30; if (v > bs) { bs = v; best = m; } }
    let path = trace(P, best); if (path.length < 26) continue; const Q = path.map(i => [X(i), Z(i), H[i]]);
    for (let p = 0; p < 10; p++) { const O = Q.map(a => a.slice()); for (let i = 1; i < Q.length - 1; i++) for (const k of [0, 1]) Q[i][k] = O[i][k] * 0.4 + (O[i - 1][k] + O[i + 1][k]) * 0.3; }
    const e = Q[Q.length - 1], f = Q[Math.max(0, Q.length - 5)], l = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1; for (let k = 1; k < 6; k++) Q.push([e[0] + (e[0] - f[0]) / l * k * 3, e[1] + (e[1] - f[1]) / l * k * 3, -1]);
    let y = 1e9; const pts = Q.map(([x, z, h], i) => { y = Math.max(0.03, Math.min(y, h - 0.5)); return [x, y, z, Math.min(data.maxRiverWidth, 3 + i * 0.07) * Math.min(1, 0.4 + i / 14)]; });
    for (let p = 0; p < 6; p++) { const O = pts.map(a => a[1]); for (let i = 1; i < pts.length - 1; i++) pts[i][1] = (O[i - 1] + 2 * O[i] + O[i + 1]) / 4; }
    out.push({ points: pts, main: true }); for (const c of path) for (let b = -16; b <= 16; b++) for (let a = -16; a <= 16; a++) { const k = c + b * N + a; if (k >= 0 && k < N * N && a * a + b * b < 256) used[k] = 1; }
  }
  return out;
}
// Kleine Bäche enden am Hauptfluss
function joinRivers(main, small) {
  const out = main.slice(); for (const r of small) { let cut = -1, my = 0; for (let i = 0; i < r.points.length && cut < 0; i++) for (const m of main) { for (const q of m.points) if (Math.hypot(q[0] - r.points[i][0], q[2] - r.points[i][2]) < q[3] / 2 + 3) { cut = i; my = q[1]; break; } if (cut >= 0) break; }
    if (cut < 0) { out.push(r); continue; } if (cut < 11) continue; const p = r.points.slice(0, cut + 1); if (p[0][1] < my + 0.3) continue; for (let i = 0; i < p.length; i++) p[i][1] = Math.max(p[i][1], my); const k = Math.min(7, cut), a = p[cut - k][1]; for (let i = 0; i <= k; i++) p[cut - k + i][1] = Math.min(p[cut - k + i][1], lerp(a, my, i / k)); out.push({ points: p }); }
  return out;
}

// Natürliche Aufstiege: Felsbänder, die sich mit begehbarer Steigung außen um den Berg winden
function trails(H, N, cell, half, river, seed, keep) {
  const n = perlin(seed), T = new Float32Array(N * N), X = i => -half + (i % N) * cell, Z = i => -half + ((i / N) | 0) * cell, tops = [], out = [], cand = [];
  for (let j = 6; j < N - 6; j++) for (let i = 6; i < N - 6; i++) { const c = j * N + i, h = H[c]; if (h > data.summitMin && Math.hypot(X(c), Z(c)) < data.core - 20 && h >= H[c + 1] && h >= H[c - 1] && h >= H[c + N] && h >= H[c - N]) cand.push(c); }
  cand.sort((a, b) => H[b] - H[a]); for (const c of cand) if (tops.length < 12 && !tops.some(t => Math.hypot(X(t) - X(c), Z(t) - Z(c)) < 75)) tops.push(c);
  for (const top of tops) {
    const h0 = H[top], { end, P } = dijkstra(N, top, (a, b, d) => { if (H[b] < 1.2 || Math.hypot(X(b), Z(b)) > data.core - 12) return Infinity; const g = Math.abs(H[a] - H[b]) / (d * cell), over = Math.max(0, g - data.trailGrade * 0.7); return d * (1 + g * 0.6 + over * 9 + over * over * 160 + river[b] * 6 + (H[b] > H[a] + 0.2 ? 0.6 : 0) + 0.5 * n(X(b) / 30, Z(b) / 30)); }, c => (H[c] < 9 && H[c] > 1.5 && river[c] < 0.2) || (T[c] > 0.7 && H[c] < h0 - 6));
    if (end < 0) continue; const path = trace(P, end), Q = path.map(i => [X(i), Z(i), H[i]]);
    for (let p = 0; p < 4; p++) { const O = Q.map(a => a.slice()); for (let i = 1; i < Q.length - 1; i++) for (const k of [0, 1]) Q[i][k] = O[i][k] * 0.5 + (O[i - 1][k] + O[i + 1][k]) * 0.25; }
    // Steigung begrenzen: Höhenlinie des Wegs vom Fuß zum Gipfel glätten
    const ds = Q.map((q, i) => i ? Math.hypot(q[0] - Q[i - 1][0], q[1] - Q[i - 1][1]) : 0); const fix = T[end] > 0.7, last = Q.length - 1; for (let p = 0; p < 250; p++) for (let i = 1; i <= last; i++) { const d = Q[i - 1][2] - Q[i][2], m = data.trailGrade * Math.max(0.5, ds[i]), e = Math.abs(d) - m; if (e > 0) { const s = Math.sign(d) * e / 2; if (fix && i === last) Q[i - 1][2] -= 2 * s; else { Q[i - 1][2] -= s; Q[i][2] += s; } } }
    const old = T.slice(), E = new Map(); for (let s = 0; s < Q.length - 1; s++) { const a = Q[s], b = Q[s + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-6, R = 9, i0 = ((Math.min(a[0], b[0]) - R + half) / cell) | 0, i1 = ((Math.max(a[0], b[0]) + R + half) / cell + 1) | 0, j0 = ((Math.min(a[1], b[1]) - R + half) / cell) | 0, j1 = ((Math.max(a[1], b[1]) + R + half) / cell + 1) | 0;
      for (let j = Math.max(1, j0); j <= Math.min(N - 2, j1); j++) for (let i = Math.max(1, i0); i <= Math.min(N - 2, i1); i++) { const k = j * N + i, x = X(k) - a[0], z = Z(k) - a[1], t = clamp((x * dx + z * dz) / l2, 0, 1), e = Math.hypot(x - dx * t, z - dz * t), o = E.get(k); if (e < R && (!o || e < o[0])) E.set(k, [e, lerp(a[2], b[2], t)]); } }
    for (const [k, [e, y]] of E) { if (river[k] > 0.93 || old[k] > 0.6 || keep(X(k), Z(k))) continue; const w = data.trailWidth * (1 + 0.5 * n(X(k) / 13, Z(k) / 13)), q = 1 - smooth(w, w + 4.2, e); if (q <= 0) continue; H[k] = lerp(H[k], y + 0.25 * n(X(k) / 7, Z(k) / 7), q); T[k] = Math.max(T[k], (1 - smooth(w * 0.4, w + 1.5, e)) * (0.65 + 0.35 * n(X(k) / 18, Z(k) / 18 + 7))); }
    out.push({ x: X(top), z: Z(top), h: h0, points: Q });
  }
  return { trail: T, trails: out };
}

// ---------- 4b) Flüsse ----------
function traceRivers(H, N, cell, half, fl, flow, seaDist) {
  const { parent } = fl, mouths = [],  best = new Int32Array(N * N).fill(-1), kids = new Map(), outlets = [];
  for (let k = 0; k < fl.cnt; k++) { const c = fl.order[k], p = parent[c]; if (p < 0 || H[p] <= 0) mouths.push(flow[c]); }
  mouths.sort((a, b) => b - a); // auf kleinen Archipelen reicht weniger Einzugsgebiet: mindestens die fünf größten Bäche zeigen
  const thr = clamp((mouths[4] || 0) * 0.42, data.riverThreshold * 0.3, data.riverThreshold);
  for (let k = 0; k < fl.cnt; k++) {
    const c = fl.order[k]; if (flow[c] < thr) continue; const p = parent[c];
    if (p < 0 || H[p] <= 0) { outlets.push(c); continue; }
    if (best[p] < 0 || flow[c] > flow[best[p]]) best[p] = c;
    if (!kids.has(p)) kids.set(p, []); kids.get(p).push(c);
  }
  outlets.sort((a, b) => flow[b] - flow[a]);
  const rivers = [], todo = outlets.map(c => ({ c, join: -1 })), at = new Map();
  while (todo.length) {
    const { c: head, join } = todo.shift(), path = []; let c = head;
    while (c >= 0) { path.push(c); for (const k of kids.get(c) || []) if (k !== best[c]) todo.push({ c: k, join: c }); c = best[c]; }
    if (path.length < (join < 0 ? 14 : 12)) continue;
    if (path.some(i => Math.hypot(-half + (i % N) * cell, -half + ((i / N) | 0) * cell) > data.core - 34)) continue; // Flüsse bleiben im festen Kern
    path.reverse();
    let P = path.map(i => [-half + (i % N) * cell, -half + ((i / N) | 0) * cell, flow[i], H[i]]);
    let jy = 0.03;
    if (join >= 0) { const J = at.get(join); if (!J) continue; P.push([J[0], J[2], flow[join], J[1]]); jy = J[1]; }
    else { // Mündung ein Stück ins Meer verlängern
      const last = path[path.length - 1]; let x = P[P.length - 1][0], z = P[P.length - 1][1], g = last;
      for (let k = 0; k < 6; k++) { let b = g; for (const [a, d] of N8) { const q = g + d * N + a; if (seaDist[q] > seaDist[b]) b = q; } if (b === g) break; g = b; P.push([-half + (g % N) * cell, -half + ((g / N) | 0) * cell, flow[last], -1]); }
    }
    for (let p = 0; p < 9; p++) { const Q = P.map(a => a.slice()); for (let i = 1; i < P.length - 1; i++) for (let k = 0; k < 2; k++) P[i][k] = Q[i][k] * 0.4 + (Q[i - 1][k] + Q[i + 1][k]) * 0.3; }
    let y = 1e9; const pts = [];
    for (let i = 0; i < P.length; i++) {
      const [x, z, f, h] = P[i], prev = y; y = Math.min(y, h - 0.45); y = Math.max(y, jy);
      const grow = Math.min(1, 0.35 + i / 14);
      pts.push([x, Math.min(prev, y), z, clamp(Math.sqrt(f / thr) * 2.7, 2.6, data.maxRiverWidth) * grow]);
    }
    for (let p = 0; p < 3; p++) { const Q = pts.map(a => a[1]); for (let i = 1; i < pts.length - 1; i++) pts[i][1] = (Q[i - 1] + 2 * Q[i] + Q[i + 1]) / 4; } // Mittel einer monotonen Folge bleibt monoton
    path.forEach((c, i) => at.set(c, pts[i]));
    rivers.push({ points: pts });
  }
  return rivers;
}
function carve(H, N, cell, half, rivers) {
  const E = new Float32Array(N * N).fill(1e9), Y = new Float32Array(N * N), W = new Float32Array(N * N), river = new Float32Array(N * N), REACH = 22;
  for (const { points: p } of rivers) for (let s = 0; s < p.length - 1; s++) {
    const a = p[s], b = p[s + 1], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1e-6;
    const i0 = Math.max(0, ((Math.min(a[0], b[0]) - REACH + half) / cell) | 0), i1 = Math.min(N - 1, ((Math.max(a[0], b[0]) + REACH + half) / cell + 1) | 0);
    const j0 = Math.max(0, ((Math.min(a[2], b[2]) - REACH + half) / cell) | 0), j1 = Math.min(N - 1, ((Math.max(a[2], b[2]) + REACH + half) / cell + 1) | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -half + i * cell - a[0], z = -half + j * cell - a[2], t = clamp((x * dx + z * dz) / l2, 0, 1), hw = Math.max(2.3, lerp(a[3], b[3], t) / 2 + 0.5);
      const e = Math.hypot(x - dx * t, z - dz * t) - hw, k = j * N + i;
      if (e < E[k]) { E[k] = e; Y[k] = lerp(a[1], b[1], t); W[k] = hw; }
    }
  }
  for (let k = 0; k < H.length; k++) {
    const e = E[k]; if (e > REACH) continue; const y = Y[k];
    river[k] = e <= 0 ? 1 : 1 - smooth(0, 16, e);
    if (e <= 0) { const t = 1 + e / W[k], d = Math.min(1.25, 0.35 + W[k] * 0.22); H[k] = Math.min(H[k], 0) < -0.5 ? H[k] : y - d * (1 - 0.55 * t * t); }
    else { H[k] = Math.min(H[k], y + 0.35 + e * (0.32 + e * 0.05)); if (e < 4.3 && H[k] > -0.3) H[k] = Math.max(H[k], y + 0.35); }
  }
  return river;
}

// Höhe über dem Meer bzw. Meeresgrund, L = Abstand zur Küste in Metern
export function landHeight(hn, cn, x, z, L) {
  const cliff = smooth(0.12, 0.42, fbm(cn, x / 150, z / 150, 2));
  let h = 0.25 + 0.085 * Math.min(L, 14) + 12 * (1 - Math.exp(-Math.max(0, L - 8) / 95));
  h += cliff * 8.5 * smooth(2, 17, L);
  h += smooth(8, 70, L) * (7.5 * fbm(hn, x / 120, z / 120, 4) + 5 * (1 - Math.abs(hn(x / 62 + 9, z / 62))) - 1.5);
  // Hügelkuppen und Geländestufen: Kanten mal schroff, mal als begehbare Rampe
  const inl = smooth(10, 58, L), knoll = smooth(0.02, 0.6, hn(x / 88 + 31, z / 88 + 5)), st = hn(x / 135 + 60, z / 135) + 0.05 * hn(x / 24, z / 24 + 70), soft = 0.05 + 0.3 * smooth(-0.15, 0.35, cn(x / 70 + 20, z / 70));
  h += inl * (data.hills * knoll * (0.75 + 0.5 * cn(x / 45, z / 45 + 9)) + data.bluffs * (smooth(0.06, 0.06 + soft, st) + 0.8 * smooth(0.36, 0.36 + soft * 0.7, st)));
  return Math.max(0.3, h);
}
export function seaFloor(hn, x, z, L) { return lerp(Math.min(-0.25, curve(FLOOR, L) + smooth(18, 90, L) * 3.2 * fbm(hn, x / 90, z / 90, 3)), -40, smooth(0.955, 1, Math.hypot(x, z) / data.radius)); }
export const shoreMin = L => 0.12 + Math.min(Math.max(0, L - 4), 26) * 0.055; // Ebenen bleiben über der Brandung

export const RING_FROM = 22; // bis hierhin (m außerhalb des Kerns) gehört alles noch zum festen Land
// Bewuchs auf gestörtem Raster. at(x, z) -> { f: Wald, sl: Hang, wet: freihalten, dry: Steppe, moor: Moor }
export function scatter({ x0, x1, z0, z1, or, dn, add, heightAt, at, skip }) {
  const sp = data.treeSpacing;
  for (let gz = z0; gz < z1; gz += sp) for (let gx = x0; gx < x1; gx += sp) {
    const x = gx + (or() - 0.5) * sp * 0.92, z = gz + (or() - 0.5) * sp * 0.92, a = or(), b = or(), h = heightAt(x, z);
    if (h < -3 || skip(x, z)) continue; const { f, sl, wet, dry = 0, moor = 0 } = at(x, z); if (wet) continue;
    if (h < 1.3) { if (h > -1.6 && a < 0.02 + 0.10 * smooth(0.3, 0.7, sl)) { const s = 0.6 + b * b * 2; add('fels', x, z, s, 0.95 * s); } continue; }
    const w = hash2(971, Math.round(gx * 7), Math.round(gz * 7)); // welcher Lebensraum diesen Platz bekommt: am Rand mischen sich beide
    if (w < dry || w > 1 - moor) { const p = (w < dry ? steppePlant : moorPlant)(a, b, or(), sl, h, dn(x / 58 + 90, z / 58 + 170)); if (p) add(p[0], x, z, p[1], p[2]); continue; }
    if (h > data.treeLine - 26 && h < data.treeLine + 6 && sl < 1 && or() < 0.17 * smooth(data.treeLine - 26, data.treeLine - 14, h)) { add('latsche', x, z, 0.75 + b * 0.6, 0); continue; } // Krummholz an der Baumgrenze
    const clear = dn(x / 48, z / 48), high = smooth(data.treeLine - 22, data.treeLine, h), steep = smooth(0.55, 0.95, sl);
    let tree = lerp(0.045 + 0.30 * smooth(0.28, 0.6, dn(x / 60 + 40, z / 60)), 0.80 * smooth(-0.62, -0.25, clear) + 0.05, f) * (1 - high) * (1 - steep);
    // kleine Wäldchen auf den Wiesen, innen dicht und mit klarem Rand
    const wood = smooth(0.2, 0.3, dn(x / 52 + 210, z / 52 + 33)) * (1 - f); tree = Math.max(tree, data.groves * wood * (1 - high) * (1 - steep));
    if (h < 2.4) tree *= 0.35;
    if (a < tree) {
      const k = or(), grove = dn(x / 90 + 80, z / 90), pine = wood > 0.5 && dn(x / 110 + 5, z / 110 + 140) > 0.08;
      const type = f > 0.5 ? (k < 0.84 ? 'fichte' : k < 0.90 ? 'birke' : k < 0.95 ? 'laubbaum' : 'totholz') : (k < (pine ? 0.8 : 0.12 + f * 0.6) ? 'fichte' : grove > 0 ? (k < 0.86 ? 'birke' : 'laubbaum') : (k < 0.36 ? 'birke' : 'laubbaum'));
      const s = (type === 'fichte' ? 0.7 + b * b * 0.95 : 0.78 + b * 0.62) * (1 - 0.35 * high); add(type, x, z, s, (type === 'laubbaum' ? 0.5 : type === 'birke' ? 0.26 : 0.38) * s);
    } else {
      const k = or(), rock = 0.012 + 0.05 * steep + 0.05 * high + 0.012 * f;
      if (k < rock) { const s = 0.5 + b * b * b * 2.6; add('fels', x, z, s, 0.95 * s); }
      else if (k < rock + 0.022 + 0.05 * f * (1 - f) * 4 && sl < 0.6 && !high) add('busch', x, z, 0.8 + b * 0.5, 0);
    }
  }
}

export function generateWorld(seedString, onProgress = () => {}) {
  const t0 = globalThis.performance?.now?.() ?? Date.now(), seed = hashString(seedString), notes = [];
  const N = data.cells + 1, cell = data.cellSize, half = data.cells * cell / 2, S = N * N, idx = (x, z) => clamp(Math.round((z + half) / cell), 0, N - 1) * N + clamp(Math.round((x + half) / cell), 0, N - 1);
  const X = i => -half + (i % N) * cell, Z = i => -half + ((i / N) | 0) * cell, inCore = (i, pad = 0) => Math.hypot(X(i), Z(i)) < data.core - pad;

  // 1) Kontinente, bei zu wenigen Inseln deterministisch neu würfeln (den besten Versuch behalten)
  onProgress(0.02, 'Inseln heben sich aus dem Meer');
  let C = null, cs = -1e9;
  for (let k = 0; k < 7; k++) {
    const t = continents(seed + 1000 * k, N, cell, half), s = Math.min(t.islands, data.minIslands + 1) - Math.max(0, t.largest - 0.45) * 12;
    if (s > cs) { C = t; cs = s; }
    if (t.islands >= data.minIslands && t.largest < 0.5) { if (k) notes.push('Kontinente: Versuch ' + (k + 1)); break; }
  }
  const toSea = distanceTo(C.land, 0, N), toLand = distanceTo(C.land, 1, N);
  const inland = new Float32Array(S); for (let i = 0; i < S; i++) inland[i] = C.land[i] ? toSea[i] * cell - 1.5 : 0;

  // 2) Platten und Grundhöhe
  onProgress(0.2, 'Platten schieben Gebirge auf');
  const upliftMap = uplift(hashString(seedString + '/platten'), N, cell, half, inland);
  massifs(hashString(seedString + '/massive'), N, cell, half, inland, upliftMap);
  const H = new Float32Array(S), hn = perlin(seed + 21), cn = perlin(seed + 22);
  for (let i = 0; i < S; i++) {
    const x = X(i), z = Z(i);
    if (C.land[i]) {
      H[i] = landHeight(hn, cn, x, z, inland[i]) + upliftMap[i];
    } else H[i] = seaFloor(hn, x, z, toLand[i] * cell - 1.5);
  }

  // 3) Erosion
  onProgress(0.35, 'Regen formt die Hänge');
  erode(H, N, cell, hashString(seedString + '/erosion'), data.erosionDrops); talus(H, N, 3.9, 6);
  for (let i = 0; i < S; i++) { const lo = shoreMin(inland[i]); if (C.land[i] ? H[i] < lo : H[i] > -0.2) H[i] = C.land[i] ? lo : -0.2; }

  // 4)+5) Abfluss, Klima, Flüsse
  onProgress(0.6, 'Wolken ziehen, Flüsse entstehen');
  const fl = flood(H, N), wr = rng(hashString(seedString + '/wind')), windDir = wr() * Math.PI * 2 - Math.PI;
  const moisture = climate(H, N, cell, windDir, seed + 31), flow = new Float32Array(S);
  for (let k = fl.cnt - 1; k >= 0; k--) { const c = fl.order[k]; flow[c] += 0.45 + 1.1 * moisture[c]; if (fl.parent[c] >= 0) flow[fl.parent[c]] += flow[c]; }
  const rivers = joinRivers(mainRivers(H, N, cell, half, hashString(seedString + '/strom')), traceRivers(H, N, cell, half, fl, flow, toLand)), river = carve(H, N, cell, half, rivers);
  for (let i = 0; i < S; i++) if (H[i] > 0) moisture[i] = clamp(moisture[i] + river[i] * 0.10, 0, 1);

  // 7a) Startplatz: flache, trockene Küste mit offenem Meer davor
  onProgress(0.75, 'Ein Steg wird gebaut');
  const deep = components(N, i => H[i] < -2.6), ocean = deep.label[0], isl0 = components(N, i => H[i] > 0);
  const ray = (x, z, dx, dz, from, to) => { let n = 0, c = 0; for (let d = from; d <= to; d += 9) { c++; const k = idx(x + dx * d, z + dz * d); if (deep.label[k] === ocean && H[k] < -3.6 && Math.hypot(x + dx * d, z + dz * d) < data.core) n++; else break; } return n / c; };
  let bs = -1e9, B = null;
  for (let j = 8; j < N - 8; j++) for (let i = 8 + (j & 1); i < N - 8; i += 2) {
    const c = j * N + i; if (!(H[c] > 0 && (H[c - 1] <= 0 || H[c + 1] <= 0 || H[c - N] <= 0 || H[c + N] <= 0))) continue;
    const s = k => toLand[k] - toSea[k]; // Richtung aufs Meer: Gradient der vorzeichenbehafteten Küstendistanz
    let dx = s(c + 5) - s(c - 5), dz = s(c + 5 * N) - s(c - 5 * N); const l = Math.hypot(dx, dz); if (l < 6) continue; dx /= l; dz /= l;
    const x = X(c), z = Z(c); if (Math.hypot(x, z) > data.startWithin) continue; const area = isl0.sizes[isl0.label[c]] * cell * cell; if (area < 14000) continue;
    const open = (2 * ray(x, z, dx, dz, 30, 260) + ray(x, z, dx * 0.94 - dz * 0.34, dz * 0.94 + dx * 0.34, 32, 200) + ray(x, z, dx * 0.94 + dz * 0.34, dz * 0.94 - dx * 0.34, 32, 200)) / 4;
    let rough = 0; for (const d of [12, 24, 40, 60]) { const k = idx(x - dx * d, z - dz * d); rough += H[k] <= 0 ? 6 : Math.max(0, H[k] - 2 - d * 0.13) * 0.5; }
    const w = Math.cos(windDir) * dx + Math.sin(windDir) * dz;
    const v = open * 14 - rough - moisture[c] * 6 - (river[c] > 0 ? 8 : 0) + Math.min(area, 60000) / 20000 + (w < -0.4 ? w * 5 : 1) - Math.hypot(x, z) / 400 + hash2(seed, i, j) * 0.6;
    if (v > bs) { bs = v; B = { x, z, dx, dz, open }; }
  }
  if (!B) { // sollte nie nötig sein: eigene kleine Startinsel aufschütten
    notes.push('Reparatur: Startinsel aufgeschüttet'); B = { x: 60, z: 0, dx: 1, dz: 0, open: 0 };
    for (let i = 0; i < S; i++) { const d = Math.hypot(X(i), Z(i)); if (d < 140) H[i] = Math.max(H[i], (62 - d) * 0.09); }
  }
  // Uferrampe formen, Hafenbecken ausbaggern
  const PY = 1.15;
  for (let i = 0; i < S; i++) {
    const x = X(i) - B.x, z = Z(i) - B.z; if (x * x + z * z > 3600) continue;
    const t = x * B.dx + z * B.dz, l = Math.abs(-x * B.dz + z * B.dx);
    if (t <= 2) { const w = (1 - smooth(7, 30, l)) * (1 - smooth(26, 52, -t)); H[i] = lerp(H[i], t > -7 ? lerp(-0.3, 1.2, clamp((2 - t) / 8, 0, 1)) : 1.2 + (-t - 7) * 0.055, w); }
    else { const w = 1 - smooth(9, 24, l); if (H[i] > -t * 0.21) H[i] = lerp(H[i], Math.max(-t * 0.21 - 0.3, -6), w); }
  }
  if (B.open < 0.3) { notes.push('Reparatur: Fahrrinne'); for (let d = 10; d < 420; d += 3) { const cx = B.x + B.dx * d, cz = B.z + B.dz * d; if (d > 40 && toLand[idx(cx, cz)] * cell > 45) break; for (let i = idx(cx - 18, cz - 18), j = 0; j < 13; j++) for (let a = 0; a < 13; a++) { const k = i + j * N + a; if (k < S) { const r = Math.hypot(X(k) - cx, Z(k) - cz); if (r < 18) H[k] = Math.min(H[k], -5 + r * 0.12); } } } }
  const side = (Math.cos(windDir) * -B.dz + Math.sin(windDir) * B.dx) > 0 ? 1 : -1; // Boot liegt in Lee des Stegs
  const hd = Math.atan2(-B.dx, -B.dz), pt = (t, l) => ({ x: B.x + B.dx * t - B.dz * l, z: B.z + B.dz * t + B.dx * l });
  const p0 = pt(-6.5, 0), p1 = pt(18, 0), pier = { x0: p0.x, z0: p0.z, x1: p1.x, z1: p1.z, width: 2.4, y: PY };
  const boatSpot = { ...pt(14.5, side * 2.9), heading: hd }, start = { ...pt(-11, 0), heading: hd };

  const { trail, trails: paths } = trails(H, N, cell, half, river, hashString(seedString + '/pfade'), (x, z) => Math.hypot(x - B.x, z - B.z) < 45);

  // 6) Biome: Dunkelwald auf der feuchten Seite, Startumgebung bleibt Wiese
  onProgress(0.82, 'Wald und Wiesen breiten sich aus');
  const forest = new Float32Array(S), dry = new Float32Array(S), moor = new Float32Array(S), key = new Float32Array(S), fn = perlin(seed + 41), R = data.startMeadowRadius; let landN = 0;
  for (let i = 0; i < S; i++) {
    const x = X(i), z = Z(i); if (H[i] > 0 && inCore(i)) landN++;
    key[i] = moisture[i] + 0.10 * fbm(fn, x / 85, z / 85, 3) - 0.75 * (1 - smooth(R * 0.8, R * 1.55, Math.hypot(x - start.x, z - start.z)));
  }
  const kv = []; for (let i = 0; i < S; i += 1) if (H[i] > 0 && inCore(i)) kv.push(key[i]);
  const th = quantile(kv, 1 - data.forestShare); let fN = 0;
  for (let i = 0; i < S; i++) forest[i] = smooth(th - 0.075, th + 0.075, key[i]);

  // ---------- Abfragen (exakt auf den Dreiecken a-c-b / b-c-d) ----------
  const tri = A => (x, z) => {
    const u = (x + half) / cell, v = (z + half) / cell; let i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || u > N - 1 || v > N - 1 || !(u === u && v === v)) return null;
    if (i > N - 2) i = N - 2; if (j > N - 2) j = N - 2; const fx = u - i, fz = v - j, k = j * N + i, b = A[k + 1], c = A[k + N];
    return fx + fz <= 1 ? A[k] + fx * (b - A[k]) + fz * (c - A[k]) : A[k + N + 1] + (1 - fx) * (c - A[k + N + 1]) + (1 - fz) * (b - A[k + N + 1]);
  };
  const hq = tri(H), fq = tri(forest), rq = tri(river), dq = tri(dry), mq = tri(moor), heightAt = (x, z) => hq(x, z) ?? -40;
  const normalAt = (x, z) => { const e = 1.5, a = heightAt(x - e, z) - heightAt(x + e, z), b = heightAt(x, z - e) - heightAt(x, z + e), l = 1 / Math.hypot(a, 2 * e, b); return [a * l, 2 * e * l, b * l]; };
  const slope = i => { const x = i % N, y = (i / N) | 0; if (x < 1 || y < 1 || x > N - 2 || y > N - 2) return 9; return Math.hypot(H[i + 1] - H[i - 1], H[i + N] - H[i - N]) / (2 * cell); };

  // 8) Runen: vom Meer aus erreichbar, gute Aussicht
  onProgress(0.88, 'Runensteine werden gesetzt');
  const isl = components(N, i => H[i] > 0), sail = components(N, i => H[i] < -2 && inCore(i, 6)), sailId = sail.label[idx(boatSpot.x, boatSpot.z)];
  const reach = new Uint8Array(S), stack = []; for (let i = 0; i < S; i++) if (sail.label[i] === sailId) { reach[i] = 1; stack.push(i); }
  while (stack.length) { const c = stack.pop(), x = c % N, y = (c / N) | 0; for (const [a, b] of N8) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= N || v >= N) continue; const k = v * N + u; if (!reach[k] && inCore(k) && Math.abs(H[k] - H[c]) <= data.maxWalkStep * (a && b ? 1.4 : 1)) { reach[k] = 1; stack.push(k); } } }
  const cand = [];
  for (let j = 6; j < N - 6; j += 3) for (let i = 6; i < N - 6; i += 3) {
    const c = j * N + i; if (!inCore(c, 60) || !reach[c] || H[c] < 4 || river[c] > 0.05 || slope(c) > 0.55) continue;
    const x = X(c), z = Z(c), eye = H[c] + 1.7; let seen = 0, seaV = 0;
    for (let a = 0; a < 16; a++) { const dx = Math.cos(a * Math.PI / 8), dz = Math.sin(a * Math.PI / 8); let ang = -9; for (const d of [12, 24, 45, 75, 120, 180, 270]) { const h = Math.max(0, heightAt(x + dx * d, z + dz * d)), g = (h - eye) / d; if (g >= ang) { ang = g; seen++; if (h <= 0 && d >= 75) seaV++; } } }
    cand.push({ c, x, z, h: H[c], island: isl.label[c], v: seen / 112 * 5 + seaV / 48 * 5 + Math.min(H[c], 80) / 14 - slope(c) * 3 + hash2(seed + 5, i, j) });
  }
  const runes = [], nr = rng(seed + 51), names = data.runeNames.slice(), homeIsl = isl.label[idx(start.x, start.z)];
  for (let need = data.runeMinDistance; runes.length < data.runes && need > 20; need *= 0.75) {
    if (need < data.runeMinDistance) notes.push('Runenabstand gelockert auf ' + Math.round(need));
    while (runes.length < data.runes) {
      let b = null, bv = -1e9;
      for (const q of cand) {
        if (Math.hypot(q.x - start.x, q.z - start.z) < need || runes.some(r => Math.hypot(r.x - q.x, r.z - q.z) < need)) continue;
        const v = q.v - (q.island === homeIsl ? 7 : 0) - (runes.some(r => r.island === q.island) ? 4.5 : 0) + Math.min(isl.sizes[q.island], 3000) / 3000;
        if (v > bv) { bv = v; b = q; }
      }
      if (!b) break; runes.push({ x: b.x, z: b.z, y: 0, name: names.splice((nr() * names.length) | 0, 1)[0], island: b.island });
    }
  }
  while (runes.length < data.runes) { // letzte Rettung: irgendwo an Land
    notes.push('Reparatur: Rune an Land gesetzt'); let k = idx(start.x, start.z), r = rng(seed + runes.length + 70);
    for (let t = 0; t < 4000; t++) { const c = (r() * S) | 0; if (H[c] > 2 && inCore(c, 60) && Math.hypot(X(c) - start.x, Z(c) - start.z) > 40) { k = c; break; } }
    runes.push({ x: X(k), z: Z(k), y: 0, name: names.pop(), island: isl.label[k] });
  }
  for (const r of runes) { // kleiner ebener Platz
    const y = heightAt(r.x, r.z); for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const k = idx(r.x + i * cell, r.z + j * cell); H[k] = lerp(H[k], y, 0.85 * (1 - smooth(4, 12, Math.hypot(i, j) * cell))); } r.y = heightAt(r.x, r.z);
  }

  // Gegner einzeln über alle Inseln, mit so viel Abstand, dass man sie nacheinander anlocken kann. Rund um den Start bleibt es frei.
  const enemySpawns = [], er = rng(seed + 71), okE = (x, z, gap) => { if (Math.hypot(x, z) > data.core - 8) return false; const c = idx(x, z); return H[c] > 1.5 && slope(c) < 0.6 && river[c] < 0.3 && reach[c] && Math.hypot(x - start.x, z - start.z) > data.enemyStartDistance && !enemySpawns.some(e => Math.hypot(e.x - x, e.z - z) < gap); };
  const foe = (x, z) => enemySpawns.push({ x, z, type: er() < 0.42 ? 'dornspucker' : 'wurzling' });
  for (const r of runes) for (let k = 0, n = 0; k < 120 && n < 2; k++) { const a = er() * 6.283, d = 20 + er() * 20, x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d; if (okE(x, z, 40)) { foe(x, z); n++; } }
  for (let gap = data.enemyGap; gap > 40 && enemySpawns.length < data.enemies; gap *= 0.88) for (let k = 0; k < 6000 && enemySpawns.length < data.enemies; k++) { const c = (er() * S) | 0; if (okE(X(c), Z(c), gap) && (forest[c] > 0.4 || er() < 0.5)) foe(X(c), Z(c)); }

  // Steppe und Moor. Runen und Gegner stehen schon fest, damit sie in alten Spielständen bleiben, wo sie waren
  dry.set(steppe({ N, H, moisture, river, start, seed: seed + 43, X, Z, land: i => H[i] > 0 && inCore(i) }));
  moor.set(moorBasins({ N, cell, H, moisture, river, trail, dry, seed: seed + 44, X, Z, sea: i => toSea[i] * cell, free: (x, z, pad) => Math.hypot(x, z) < data.core - 14 - pad && Math.hypot(x - start.x, z - start.z) > biomes.moor.startDistance && !runes.some(q => Math.hypot(q.x - x, q.z - z) < biomes.moor.runeDistance + pad) }));
  for (let i = 0; i < S; i++) { dry[i] *= 1 - moor[i]; forest[i] *= (1 - dry[i]) * (1 - moor[i]); if (H[i] > 0 && forest[i] > 0.5 && inCore(i)) fN++; }
  // Moortümpel, mit Abstand zu Küste (dort liegen die Buchten), Fluss, Pfad und Runen
  const bog = []; for (let i = 0; i < S; i++) if (moor[i] > 0.62 && inCore(i, 30) && toSea[i] * cell > biomes.pools.seaDistance) bog.push(i);
  const pools = digPools({ H, n: N, cell, r: rng(seed + 65), X, Z, heightAt, cells: bog, ok: (x, z, R) => { for (let k = 0; k < 8; k++) { const c = idx(x + Math.cos(k * 0.785) * (R + 3), z + Math.sin(k * 0.785) * (R + 3)); if (river[c] > 0.4 || trail[c] > 0.2 || toSea[c] * cell < biomes.pools.seaDistance) return false; } return !runes.some(q => Math.hypot(q.x - x, q.z - z) < R + 14) && !enemySpawns.some(q => Math.hypot(q.x - x, q.z - z) < R + 2); } });
  const inPool = (x, z, pad = 0) => pools.some(p => Math.hypot(p.x - x, p.z - z) < p.r + pad);

  // Bewuchs: gestörtes Raster, Dichte aus Biom, Hang, Höhe und Lichtungsrauschen
  onProgress(0.93, 'Bäume wachsen');
  const objects = [], or = rng(seed + 61), dn = perlin(seed + 62), sp = data.treeSpacing, axis = (x, z) => { const a = x - B.x, b = z - B.z; return [a * B.dx + b * B.dz, Math.abs(-a * B.dz + b * B.dx)]; };
  const add = (type, x, z, s, r) => objects.push({ id: objects.length, type, x, y: heightAt(x, z), z, s, rot: or() * Math.PI * 2, r });
  scatter({ x0: -half + sp, x1: half - sp, z0: -half + sp, z1: half - sp, or, dn, add, heightAt, at: (x, z) => { const c = idx(x, z); return { f: forest[c], sl: slope(c), wet: river[c] > 0.8 || trail[c] > 0.35 || (moor[c] > 0.3 && inPool(x, z, 0.6)), dry: dry[c], moor: moor[c] }; },
    skip: (x, z) => { if (Math.hypot(x, z) > data.core + RING_FROM) return true; const [t, l] = axis(x, z); return (t > -26 && t < 40 && l < 11) || Math.hypot(x - start.x, z - start.z) < 13 || runes.some(r => Math.hypot(r.x - x, r.z - z) < 9); } });
  // ein paar Beeren garantiert nahe dem Start
  for (let k = 0, n = 0; k < 200 && n < 5; k++) { const a = or() * 6.283, d = 20 + or() * 45, x = start.x + Math.cos(a) * d, z = start.z + Math.sin(a) * d, [t, l] = axis(x, z); if (heightAt(x, z) > 1.4 && rq(x, z) < 0.5 && !(t > -26 && l < 7) && !objects.some(o => Math.hypot(o.x - x, o.z - z) < 3)) { add('busch', x, z, 1 + or() * 0.3, 0); n++; } }

  for (const p of pools) objects.push({ ...poolObject(p), id: objects.length, rot: 0 });
  // Gerippe eines Riesen: Wegmarken der Steppe
  { const list = []; for (let i = 0; i < S; i += 3) if (dry[i] > 0.85 && H[i] > 3 && H[i] < 34 && inCore(i, 40) && slope(i) < 0.24 && trail[i] < 0.2) list.push(i); const br = rng(seed + 66), set = [];
    for (let k = 0; k < 900 && list.length && set.length < biomes.steppe.bones; k++) { const c = list[(br() * list.length) | 0], x = X(c), z = Z(c); if (set.some(q => Math.hypot(q.x - x, q.z - z) < biomes.steppe.boneGap) || runes.some(q => Math.hypot(q.x - x, q.z - z) < 40)) continue; set.push({ x, z }); for (let i = objects.length - 1; i >= 0; i--) if (Math.hypot(objects[i].x - x, objects[i].z - z) < 9) objects.splice(i, 1); add('gerippe', x, z, 0.85 + br() * 0.4, 0); } objects.forEach((o, i) => o.id = i); }

  let islands = 0; isl.sizes.forEach(s => { if (s * cell * cell > 2000) islands++; });
  const okBoat = -heightAt(boatSpot.x, boatSpot.z) > 1.6 && sailId && sail.sizes[sailId] > 40000;
  const valid = !!(okBoat && forest[idx(start.x, start.z)] < 0.05 && runes.length === data.runes && runes.every(r => reach[idx(r.x, r.z)]) && fN / landN > 0.2 && enemySpawns.length >= 8);
  const share = A => { let n = 0; for (let i = 0; i < S; i++) if (A[i] > 0.5 && H[i] > 0 && inCore(i)) n++; return n / landN; };
  let maxH = 0; for (let i = 0; i < S; i++) if (H[i] > maxH) maxH = H[i];
  onProgress(1, 'Fertig');
  return { seed: seedString, N, cell, half, H, forest, dry, moor, moisture, flow, river, upliftMap, windDir, heightAt, normalAt, forestAt: (x, z) => fq(x, z) ?? 0, riverAt: (x, z) => rq(x, z) ?? 0, dryAt: (x, z) => dq(x, z) ?? 0, moorAt: (x, z) => mq(x, z) ?? 0, pools,
    rivers, trail, trails: paths, core: data.core, radius: data.radius, edge: data.radius - 15, base: { f: C.f, th: C.th, land: C.land, H: H.slice(), forest: forest.slice(), dry: dry.slice(), moor: moor.slice(), moisture: moisture.slice() }, start, pier, boatSpot, runes, enemySpawns, objects,
    stats: { steppe: share(dry), moor: share(moor), pools: pools.length, land: landN * cell * cell / (Math.PI * data.core ** 2), forest: fN / landN, islands, maxHeight: maxH, rivers: rivers.length, ms: (globalThis.performance?.now?.() ?? Date.now()) - t0, valid, notes } };
}
