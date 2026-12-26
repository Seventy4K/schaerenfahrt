// Höhle als Raumfunktion: positiv = Luft, negativ = Fels. Daraus entstehen Netz, Licht und Lauf-/Fahrhöhen. Reine Logik ohne Grafik.
// Der Aufbau ist ein Generator: Er rechnet in kleinen Häppchen, damit er nebenbei laufen kann, während oben noch gespielt wird.
import { clamp, hashString, rng, smooth } from './noise.js';

// Zwei Räume in einem Koordinatensystem: ZONE.schacht (klein, 160 m hoch) und ZONE.kaverne (Halle, die nach hinten offen in die Kulisse übergeht).
// Der gebogene Kanal liegt in beiden, dadurch sieht man nie das Ende des einen, bevor der andere da ist.
export const SHAFT = { x: 72, z: 170, r: 27, foot: 5.4, top: 300, fall: [62, 189], sky: [66, 322, 180], gate: [44, 149] };
export const HALL = { z: 62, w: 118, h: 128, light: [20, -150], sky: [20, 210, -150], left: { z: -62, top: 54 }, right: { z: -22, top: 84 } };
export const CANAL = [[54, 156], [34, 141], [10, 132], [-1, 112], [7, 90], [2, 58]];
export const ZONE = { schacht: { x: [-16, 120], y: [-17, 332], z: [100, 220], sky: SHAFT.sky }, kaverne: { x: [-150, 150], y: [-17, 200], z: [-226, 110], sky: HALL.sky } };
const PILLARS = [[-60, -34, 9], [66, -70, 11], [-34, -108, 9], [84, -134, 12], [-88, -146, 14], [58, -192, 10], [-26, -200, 9]], ISLES = [[-30, 8, 9, 2.2], [44, 6, 7, 1.6], [-8, -84, 8, 1.8]];
const BED = -13;

export function noise3(seed) {
  const r = rng(seed), p = new Uint8Array(512), v = new Float32Array(256); for (let i = 0; i < 256; i++) { p[i] = i; v[i] = r() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; } for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const f = t => t * t * (3 - 2 * t);
  return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = f(x - X), w = f(y - Y), q = f(z - Z), a = X & 255, b = Y & 255, c = Z & 255, h = (i, j, k) => v[p[p[p[(a + i) & 255] + ((b + j) & 255)] + ((c + k) & 255)]], m = (s, t, k) => s + (t - s) * k;
    return m(m(m(h(0, 0, 0), h(1, 0, 0), u), m(h(0, 1, 0), h(1, 1, 0), u), w), m(m(h(0, 0, 1), h(1, 0, 1), u), m(h(0, 1, 1), h(1, 1, 1), u), w), q); };
}
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; }, smin = (a, b, k) => -smax(-a, -b, k);
const path = (P, x, z) => { let d = 1e9; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } return d; };

export function cavity(seed) {
  const n = noise3(hashString(seed + '|hoehle'));
  // Boden: Kiesufer im Schacht, flach begehbar, dann steil ins Becken. In der Kaverne kleine Inseln
  const solidFloor = (x, z) => { let h = BED; if (z > 128 && x > 58) { const d = x - 79 + 2.5 * n(z / 11, 1.5, 7.7); h = Math.max(h, d > 0 ? Math.min(d * 0.2, 2.6) : d * 0.42); }
    if (z < 40) for (const [a, b, r, t] of ISLES) h = Math.max(h, t - (Math.hypot(x - a, z - b) / r) ** 2 * 3); return h; };
  const field = (x, y, z) => {
    let a = -40;
    if (z > 96) { const q = clamp(y / SHAFT.top, 0, 1), r = SHAFT.r + SHAFT.foot * (1 - smooth(25, 120, y)) - 3 * q + 3 * Math.sin(y / 23 + 1) /* unten weiter, damit der Schacht sich öffnet statt ein Rohr zu sein */, d = Math.hypot((x - SHAFT.x) * (1 + 0.1 * q), z - SHAFT.z - 4 * Math.sin(y / 37)); a = Math.min(r - d, SHAFT.top - y); a = smax(a, Math.min(10 - Math.hypot(x - SHAFT.sky[0], z - SHAFT.sky[2]), y - 200), 8); // Röhre und Loch zum Himmel
      a = smin(a, -Math.min(64 - y, 8 - Math.hypot(x - 97, z - 203)), 5); for (const [Y, X, Z, q] of [[104, 50, 160, 9], [158, 92, 150, 10], [216, 48, 182, 10], [262, 96, 178, 9]]) a = smin(a, -Math.min(Y - y, y - Y + 24, q - Math.hypot(x - X, z - Z)), 5); } // Absätze, damit der Blick Stufen findet
    if (z < 72) { const t = clamp((HALL.z - z) / 85, 0, 1), k = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)), rib = Math.exp(-(((z + 88) / 10) ** 2)) + Math.exp(-(((z + 172) / 11) ** 2)), W = 1 + k * HALL.w - 26 * rib + 9 * n(z / 55, 2, 2), T = 1 + k * HALL.h - 24 * rib + 10 * n(3, z / 60, x / 60);
      let b = (1 - (Math.abs(x / W) ** 2.5 + (Math.max(y, 0) / T) ** 2.2) ** (1 / 2.35)) * Math.min(W, T); if (z > HALL.z) b = Math.min(b, HALL.z - z);
      b = smax(b, Math.min(16 - Math.hypot(x - HALL.light[0], z - HALL.light[1]), y - 80), 18);
      const L = Math.min(HALL.left.top - y, -82 - x + 4 * n(y / 14, z / 9, 3), 34 - Math.abs(z - HALL.left.z)), R = Math.min(HALL.right.top - y, x - 80 + 4 * n(y / 14, z / 9, 6), 26 - Math.abs(z - HALL.right.z)); b = smin(b, -L, 7); b = smin(b, -R, 7);
      for (const [px, pz, r] of PILLARS) b = smin(b, Math.hypot(x - px - 3 * Math.sin(y / 31 + px), z - pz) - r * (0.62 + 0.5 * ((y - 52) / 60) ** 2), 10); a = Math.max(a, b); }
    const near = Math.abs(a), big = z < 72; if (near < 26) { const w = 1 - smooth(15, 26, near), low = (big ? 1 : 0.55) * (0.35 + 0.65 * smooth(1, 14, y)); // Felsformen in drei Größen, dazu Schichtung und senkrechte Klüfte
      a += w * low * (9 * n(x / 44, y / 38, z / 44) + 4.2 * n(x / 17 + 9, y / 15, z / 17) + 1.7 * n(x / 7, y / 7 + 5, z / 7) + 1.5 * Math.sin(y / 3.1 + 2.5 * n(x / 30, y / 30, z / 30)) - 3.4 * smooth(0.55, 0.95, 1 - Math.abs(n(x / 15, y / 90, z / 15)) * 2)); }
    if (z < 172 && z > 40 && x < 64) { const w1 = 1.2 * n(x / 6, y / 6, z / 6), c = path(CANAL, x, z), m = Math.max(smooth(84, 60, z), smooth(24, 8, Math.hypot(x - SHAFT.gate[0], z - SHAFT.gate[1]))); a = smax(a, 6.6 + 2.5 * m + w1 * (1 - 0.6 * m) - Math.hypot(c, Math.max(0, y) * (0.95 - 0.57 * m)), 3); } // Kanal, vorn und hinten als hohes Tor
    return smin(a, y - solidFloor(x, z) - 0.35 * n(x / 6, 3, z / 6), 1.2);
  };
  return { field, solidFloor };
}

// Netz per Surface Nets auf einem Gitter der Weite s. Liefert Felder für die Grafik und einen kleinen Weltersatz für Figur, Boot und Wasser.
export const HEIGHTS = () => heightWorld(new Float32Array(161 * 161).fill(40), 161, 3, 240);
export function* buildCavity(seed, s, zone, heights) {
  const B = { ...ZONE[zone] }, { field } = cavity(seed), snap = a => Math.floor(a / s) * s; for (const k of ['x', 'y', 'z']) B[k] = [snap(B[k][0]), B[k][1]]; // gemeinsames Raster, damit die Räume im Kanal nahtlos sind
  const nx = Math.ceil((B.x[1] - B.x[0]) / s) + 1, ny = Math.ceil((B.y[1] - B.y[0]) / s) + 1, nz = Math.ceil((B.z[1] - B.z[0]) / s) + 1, G = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { const y = B.y[0] + j * s, z = B.z[0] + k * s; for (let i = 0; i < nx; i++) G[id(i, j, k)] = field(B.x[0] + i * s, y, z); if (j % 6 === 5) yield 0.55 * k / nz; }
  const sample = (x, y, z) => { const u = clamp((x - B.x[0]) / s, 0, nx - 1.001), v = clamp((y - B.y[0]) / s, 0, ny - 1.001), w = clamp((z - B.z[0]) / s, 0, nz - 1.001), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, o = id(i, j, k), X = 1, Y = nx, Z = nx * ny;
    return ((G[o] * (1 - a) + G[o + X] * a) * (1 - b) + (G[o + Y] * (1 - a) + G[o + X + Y] * a) * b) * (1 - c) + ((G[o + Z] * (1 - a) + G[o + X + Z] * a) * (1 - b) + (G[o + Y + Z] * (1 - a) + G[o + X + Y + Z] * a) * b) * c; };
  const cell = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  const off = a => id(a & 1, a >> 1 & 1, a >> 2 & 1), O = [...Array(8)].map((_, a) => off(a));
  for (let k = 0; k < nz - 1; k++) { for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = id(i, j, k); let m = 0; for (let a = 0; a < 8; a++) if (G[o + O[a]] > 0) m |= 1 << a; if (!m || m === 255) continue; let x = 0, y = 0, z = 0, c = 0;
    for (const [a, b] of E) { if ((m >> a & 1) === (m >> b & 1)) continue; const p = G[o + O[a]], q = G[o + O[b]], t = p / (p - q); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2 & 1) + ((b >> 2 & 1) - (a >> 2 & 1)) * t; c++; }
    cell[o] = pos.length / 3; pos.push(B.x[0] + (i + x / c) * s, B.y[0] + (j + y / c) * s, B.z[0] + (k + z / c) * s);
  } yield 0.55 + 0.15 * k / nz; }
  const X = 1, Y = nx, Z = nx * ny; for (let k = 1; k < nz - 1; k++) { if (k % 4 === 0) yield 0.7; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = id(i, j, k), a = G[o] > 0; for (const [d, u, v] of [[X, Y, Z], [Y, Z, X], [Z, X, Y]]) if (a !== G[o + d] > 0) { const A = cell[o], Bq = cell[o - u], C = cell[o - u - v], D = cell[o - v]; if (A < 0 || Bq < 0 || C < 0 || D < 0) continue; if (a) idx.push(A, C, Bq, A, D, C); else idx.push(A, Bq, C, A, C, D); } } }
  yield 0.72;
  // Normalen aus der Raumfunktion, Licht gebacken: x = Offenheit (Schatten in Nischen), y = Sicht zum Schacht
  const n = pos.length / 3, nor = new Float32Array(n * 3), lit = new Float32Array(n * 2), sky = B.sky;
  for (let q = 0; q < n; q++) { const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2], e = s * 0.6; let a = sample(x + e, y, z) - sample(x - e, y, z), b = sample(x, y + e, z) - sample(x, y - e, z), c = sample(x, y, z + e) - sample(x, y, z - e); const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l; nor[q * 3] = a; nor[q * 3 + 1] = b; nor[q * 3 + 2] = c;
    let o = 0; for (const d of [4, 9, 18]) o += clamp(sample(x + a * d, y + b * d, z + c * d) / d, 0, 1); lit[q * 2] = 0.12 + 0.88 * o / 3;
    const X0 = x + a * 4, Y0 = y + b * 4, Z0 = z + c * 4, dx = sky[0] - X0, dy = sky[1] - Y0, dz = sky[2] - Z0, D = Math.hypot(dx, dy, dz); let v = 1, t = 3; while (t < D - 20 && t < 150 && v > 0.02) { const h = sample(X0 + dx / D * t, Y0 + dy / D * t, Z0 + dz / D * t); v = Math.min(v, 0.5 + h / (0.12 * t + 1)); t += Math.max(s, h * 0.8); } lit[q * 2 + 1] = clamp(v, 0, 1); if (q % 500 === 499) yield 0.72 + 0.18 * q / n; }
  // Höhenraster in Augenhöhe des Wassers: von unten bis zur ersten Luft
  const { H, N, cell: C, half } = heights; for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const x = i * C - half, z = j * C - half; if (x < B.x[0] + s || x > B.x[1] - s || z < B.z[0] || z > B.z[1] - s) continue; let y = -16, p = sample(x, y, z); while (y < 40) { const q = sample(x, y + 1, z); if (q > 0) { H[j * N + i] = p < 0 ? y + p / (p - q) : y; break; } p = q; y++; } } if (j % 8 === 7) yield 0.9 + 0.1 * j / N; }
  return { positions: Float32Array.from(pos), normals: nor, light: lit, index: Uint32Array.from(idx), sample, field, box: B, ...heights };
}

// Plätze für die Wrackteile: vom Aufwachplatz aus zu Fuß erreichbar, trocken, eben und mit Abstand zur Wand. Jedes Teil nimmt den freien Platz, der seinem Wunschplatz am nächsten liegt.
// taken: schon vergebene Plätze { x, z, r }
function shore({ heightAt: h, sample }, start) {
  const S = 1.5, seen = new Map(), Q = [[0, 0]], key = (i, j) => i + ',' + j, at = (i, j) => [start.x + i * S, start.z + j * S]; seen.set(key(0, 0), [0, 0]);
  while (Q.length) { const [i, j] = Q.shift(), [x, z] = at(i, j); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(i + a, j + b), [u, v] = at(i + a, j + b), y = h(u, v); if (seen.has(k) || y < 0.4 || y > 3.6 || Math.abs(y - h(x, z)) > 0.9) continue; seen.set(k, [i + a, j + b]); Q.push([i + a, j + b]); } }
  const free = [...seen.values()].map(([i, j]) => at(i, j)).filter(([x, z]) => { const y = h(x, z); if (y < 0.7) return false; for (let k = 0; k < 8; k++) { const u = x + Math.cos(k * 0.785) * 2.2, v = z + Math.sin(k * 0.785) * 2.2; if (Math.abs(h(u, v) - y) > 1 || sample(u, y + 1.6, v) < 0.8) return false; } return true; }); return { free, open: (x, z) => seen.has(key(Math.round((x - start.x) / S), Math.round((z - start.z) / S))) };
}
export function spots(cav, start, parts, taken = []) {
  const free = shore(cav, start).free.filter(q => taken.every(o => Math.hypot(o.x - q[0], o.z - q[1]) >= o.r)), used = [[start.x, start.z]]; return parts.map(p => { let best = null, bd = 1e9; for (const gap of [6, 3, 1.5]) { for (const q of free) { const d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d < bd && used.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) >= gap)) { bd = d; best = q; } } if (best) break; } best ||= [start.x, start.z]; used.push(best); return { ...p, x: best[0], z: best[1] }; });
}

// Bauplatz für die Hütte: möglichst eben, genug Luft darüber, Tür erreichbar und zum Wasserfall gewandt, Abstand zu Wrackteilen, Bootsplatz und Aufwachplatz
export function hutSpot(cav, start, taken) {
  const { heightAt: h, sample } = cav, { free, open } = shore(cav, start); let best = null; for (const [x, z] of free) { if (taken.some(o => Math.hypot(o.x - x, o.z - z) < o.r)) continue; const look = Math.atan2(-(SHAFT.fall[0] - x), -(SHAFT.fall[1] - z));
    for (let k = 0; k < 8; k++) { const heading = k * 0.785, c = Math.cos(heading), s = Math.sin(heading), at = (a, b) => [x + a * c + b * s, z - a * s + b * c]; let lo = 1e9, hi = -1e9, air = 1e9; for (const b of [-2.5, -0.5, 1.5, 3.5]) for (const a of [-2.2, 0, 2.2]) { const [u, v] = at(a, b), y = h(u, v); lo = Math.min(lo, y); hi = Math.max(hi, y); air = Math.min(air, sample(u, y + 2, v)); if (!a) air = Math.min(air, sample(u, y + 3.6, v)); }
      if (lo < 0.5 || hi - lo > 1.7 || air < 0.3 || ![-3.4, -4.4, -5.6].every(b => open(...at(0, b)))) continue; const score = (hi - lo) * 2 + (1 - Math.cos(heading - look)) * 0.8 + Math.hypot(x - start.x, z - start.z) * 0.03; if (!best || score < best.score) best = { x, z, heading, floor: hi + 0.06, drop: hi + 0.06 - h(...at(0, -3.4)), low: lo, score }; } }
  return best;
}

export function heightWorld(H, N, cell, half) {
  const heightAt = (x, z) => { const u = (x + half) / cell, v = (z + half) / cell; if (u < 0 || v < 0 || u > N - 1 || v > N - 1) return 40; const i = Math.min(u | 0, N - 2), j = Math.min(v | 0, N - 2), a = u - i, b = v - j, o = j * N + i; return a + b <= 1 ? H[o] + a * (H[o + 1] - H[o]) + b * (H[o + N] - H[o]) : H[o + N + 1] + (1 - a) * (H[o + N] - H[o + N + 1]) + (1 - b) * (H[o + 1] - H[o + N + 1]); };
  const normalAt = (x, z) => { const e = 1.5, a = heightAt(x - e, z) - heightAt(x + e, z), b = heightAt(x, z - e) - heightAt(x, z + e), l = 1 / Math.hypot(a, 2 * e, b); return [a * l, 2 * e * l, b * l]; };
  // Säulen und Brocken nachträglich ins Raster setzen
  const cone = (x, z, r, h) => { for (let j = Math.ceil((z - r + half) / cell); j <= (z + r + half) / cell; j++) for (let i = Math.ceil((x - r + half) / cell); i <= (x + r + half) / cell; i++) { const d = Math.hypot(i * cell - half - x, j * cell - half - z); if (d < r && i >= 0 && j >= 0 && i < N && j < N) H[j * N + i] = Math.max(H[j * N + i], h * (1 - d / r)); } };
  return { H, N, cell, half, heightAt, normalAt, cone };
}
