// Steppe und Moor: Gewichte 0..1 je Rasterpunkt, dazu Tümpel und Gerippe. Reine Logik ohne Grafik.
// Die Steppe folgt dem Regenschatten (trockenste Seite der Berge), Flüsse ziehen grüne Bänder hindurch. Das Moor liegt in flachen, nassen Becken im Inselinneren.
import data from '../data/biomes.json';
import { rng, perlin, fbm, clamp, lerp, smooth } from './noise.js';
const TAU = Math.PI * 2;

const top = (list, share) => { const a = Float32Array.from(list).sort(); return a.length ? a[clamp((a.length * (1 - share)) | 0, 0, a.length - 1)] : 9; };

/** Regenschatten -> Gewicht der Steppe je Rasterpunkt. land(i): zählt für den Anteil, X/Z: Ort eines Rasterpunkts */
export function steppe({ N, H, moisture, river, start, seed, X, Z, land }) {
  const S = N * N, n = perlin(seed), dry = new Float32Array(S), D = data.steppe, key = new Float32Array(S), kd = [];
  for (let i = 0; i < S; i++) { if (H[i] <= 0) continue; const x = X(i), z = Z(i); key[i] = -moisture[i] + 0.13 * fbm(n, x / 95, z / 95, 3) - 0.6 * (1 - smooth(D.startDistance[0], D.startDistance[1], Math.hypot(x - start.x, z - start.z))); if (land(i)) kd.push(key[i]); }
  const td = top(kd, D.share); for (let i = 0; i < S; i++) if (H[i] > 0) dry[i] = smooth(td - D.soft, td + D.soft, key[i]) * (1 - smooth(D.river[0], D.river[1], river[i]));
  return dry;
}

/** Moorbecken: flache, feuchte Stellen im Inselinneren, in denen das Wasser nicht abläuft. Ebnet H dort ein, Hügel bleiben als Inseln stehen. sea(i): Meter zur Küste, free(x, z, r): Platz frei? -> Gewicht */
export function moorBasins({ N, cell, H, moisture, river, trail, dry, seed, X, Z, sea, free, count = data.moor.count }) {
  const M = data.moor, S = N * N, zone = [], moor = new Float32Array(S), n = perlin(seed), cand = [], off = [], set = [], half = -X(0); for (let k = 0; k < 40; k++) { const a = k * 2.4, d = Math.sqrt((k + 0.5) / 40); off.push([Math.cos(a) * d, Math.sin(a) * d]); }
  for (let j = 8; j < N - 8; j += 5) for (let i = 8; i < N - 8; i += 5) {
    const c = j * N + i; if (H[c] < 1.5 || H[c] > M.level[1] + 3 || sea(c) < 34) continue; const x = X(c), z = Z(c); if (!free(x, z, M.radius[0] * 0.5)) continue;
    for (const R of [M.radius[1], (M.radius[0] + M.radius[1]) / 2, M.radius[0]]) {
      const h = []; let wet = 0, bad = 0; for (const [a, b] of off) { const u = Math.round((x + a * R * 0.8 + half) / cell), v = Math.round((z + b * R * 0.8 + half) / cell), k = clamp(v, 0, N - 1) * N + clamp(u, 0, N - 1); if (H[k] <= 0 || sea(k) < M.seaDistance[0]) { bad++; continue; } if (river[k] > 0.05) bad += 0.7; if (dry[k] > 0.5) bad += 0.35; wet += moisture[k]; h.push(H[k]); }
      if (bad > 9 || h.length < 25) continue; h.sort((a, b) => a - b); const level = clamp(h[h.length * 0.42 | 0], ...M.level); let sd = 0; for (const y of h) sd += Math.min(9, Math.abs(y - level)); sd /= h.length; if (sd > M.spread) continue;
      cand.push({ x, z, R, level, v: sd + bad * 0.15 - wet / h.length * 5 - (R - M.radius[0]) * 0.05 }); break;
    }
  }
  cand.sort((a, b) => a.v - b.v); for (const c of cand) if (set.length < count && set.every(o => Math.hypot(o.x - c.x, o.z - c.z) > M.gap)) set.push(c);
  for (const c of set) { const m = Math.ceil(c.R * 1.3 / cell), ci = Math.round((c.x + half) / cell), cj = Math.round((c.z + half) / cell);
    for (let j = Math.max(1, cj - m); j <= Math.min(N - 2, cj + m); j++) for (let i = Math.max(1, ci - m); i <= Math.min(N - 2, ci + m); i++) {
      const k = j * N + i; if (H[k] <= 0) continue; const x = X(k), z = Z(k), d = Math.hypot(x - c.x, z - c.z) / (c.R * (1 + 0.55 * n(x / 42, z / 42))); if (d >= 1.12 || !free(x, z, 0)) continue; if (H[k] < c.level + 11 && river[k] < 0.05 && trail[k] < 0.05 && sea(k) > M.seaDistance[0]) zone.push(k); if (d >= 1) continue;
      const w = (1 - smooth(0.6, 1, d)) * (1 - smooth(...M.cut, Math.abs(H[k] - c.level))) * smooth(...M.seaDistance, sea(k)) * (1 - smooth(0, 0.35, river[k])) * (1 - smooth(0.1, 0.5, trail[k])); if (w <= moor[k]) continue;
      const flat = c.level + 0.42 * n(x / 11 + 30, z / 11) + 0.1 * (H[k] - c.level); H[k] = lerp(H[k], flat, smooth(0.05, 0.75, w)); moor[k] = Math.max(moor[k], smooth(0.04, 0.6, w));
    } }
  // Kanten nachrutschen lassen: aus Resthügeln werden sanfte Kuppen statt Zacken
  const inz = new Uint8Array(S), most = 0.62 * cell; for (const k of zone) inz[k] = 1;
  for (let p = 0; p < 26; p++) for (const k of zone) { let lo = k; for (const o of [1, -1, N, -N]) if (inz[k + o] && H[k + o] < H[lo]) lo = k + o; const e = H[k] - H[lo] - most; if (e > 0) { H[k] -= e * 0.42; H[lo] += e * 0.42; if (moor[k] < 0.02) moor[k] = 0.02; if (moor[lo] < 0.02) moor[lo] = 0.02; } }
  return moor;
}

/** Tümpel ausheben: verändert H nur in flachem Moor und nie bis unter den Meeresspiegel. -> [{ x, z, y (Wasserspiegel), r }]
    n: Breite des Ausschnitts, at(x, z): Rasterpunkt, ok(x, z, r): darf hier einer liegen? */
export function digPools({ H, n, cell, r, X, Z, heightAt, cells, ok, max = data.pools.max }) {
  const P = data.pools, out = []; if (!cells.length) return out;
  for (let t = 0; t < max * 40 && out.length < max; t++) {
    const c = cells[(r() * cells.length) | 0], x = X(c) + (r() - 0.5) * cell, z = Z(c) + (r() - 0.5) * cell, q = r(), R = lerp(P.radius[0], P.radius[1], q * q); if (out.some(o => Math.hypot(o.x - x, o.z - z) < o.r + R + P.gap) || !ok(x, z, R)) continue;
    let lo = heightAt(x, z), hi = lo; for (let k = 0; k < 16; k++) for (const d of [R * 0.6, R + 1.5]) { const h = heightAt(x + Math.cos(k / 16 * TAU) * d, z + Math.sin(k / 16 * TAU) * d); if (h < lo) lo = h; if (h > hi) hi = h; }
    const y = lo - 0.1; if (hi - lo > P.uneven || y < P.depth + 0.45) continue; const m = Math.ceil((R + 4) / cell);
    for (let b = -m; b <= m; b++) for (let a = -m; a <= m; a++) { const k = c + b * n + a, d = Math.hypot(X(k) - x, Z(k) - z); if (d < R) H[k] = Math.min(H[k], y - P.depth * Math.min(1, 1.5 * (1 - (d / R) ** 2) + 0.12)); else if (d < R + 4) H[k] = Math.max(y + 0.13, Math.min(H[k], lerp(y + 0.13, H[k], smooth(0, 1, (d - R) / 4) * 0.6 + 0.4))); }
    out.push({ x, z, y, r: R });
  }
  return out;
}
/** Tümpel als Gegenstand der Welt, Radius der Scheibe etwas größer, damit das Ufer sie schneidet */
export const poolObject = (p, rest) => ({ type: 'tuempel', x: p.x, y: p.y, z: p.z, s: p.r + 1.4, r: 0, ...rest });

// Was auf einem Platz des Bewuchsrasters steht. a, b, k, q: Zufall 0..1. -> [Art, Größe, Stoßradius] oder null
export function steppePlant(a, b, k, sl, h, grove) {
  const tree = 0.028 + 0.16 * smooth(0.18, 0.5, grove), steep = smooth(0.5, 0.9, sl);
  if (a < tree * (1 - steep) && h > 2.2) { const s = 0.72 + b * 0.55; return k < 0.9 ? ['schirmkiefer', s, 0.3 * s] : ['totholz', s * 0.8, 0.3 * s]; }
  if (a > 0.988 - 0.05 * steep && k < 0.24) { const s = 0.75 + b * 0.75; return ['felsturm', s, 1.45 * s]; }
  if (a > 0.955 - 0.06 * steep) { const s = 0.5 + b * b * b * 2.4; return ['fels', s, 0.95 * s]; }
  return k < 0.13 && sl < 0.7 ? ['dornbusch', 0.75 + b * 0.6, 0] : null;
}
export function moorPlant(a, b, k, sl, h, grove) {
  const tree = 0.05 + 0.22 * smooth(-0.05, 0.4, grove);
  if (a < tree) { const s = 0.62 + b * 0.5; return k < 0.36 ? ['totholz', s * 1.05, 0.36 * s] : k < 0.72 ? ['weide', s * 1.15, 0.42 * s] : ['birke', s * 0.85, 0.22 * s]; }
  if (a > 0.985) { const s = 0.4 + b * b * 1.3; return ['fels', s, 0.95 * s]; }
  return k < 0.07 ? ['busch', 0.7 + b * 0.5, 0] : null;
}
export { data as biomes };
