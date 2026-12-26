// Tiefe fürs Zeichnen des Wassers in der Höhle (Boot und Figur rechnen mit den echten Höhen). H liegt im 3-m-Raster: neben jeder steilen Wand und um jeden schmalen Fels
// läge der errechnete Wasserrand sonst bis zu 3 m vor dem Stein, und dazwischen klaffte eine trockene Lücke. Darum reicht das Wasser dort zwei Zellen in den Fels hinein. Flache Ufer bleiben.
// Auf flachem Grund zählt, was man sieht: Das Felsnetz ist gröber als H und kappt kleine Kuppen. Wo H knapp über Wasser liegt, das Netz aber darunter, sähe man sonst eckige Löcher im See.
import { RIM } from './hohlraum.js';
// Höhe des sichtbaren Bodens (nach oben gewandte Dreiecke zwischen -8 und 5 m) an den Punkten eines Rasters, sonst -99
export function boden({ positions: P, index: I }, N, cell, half, B = new Float32Array(N * N).fill(-99)) {
  for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, ya = P[a + 1], yb = P[b + 1], yc = P[c + 1]; if (Math.max(ya, yb, yc) < -8 || Math.min(ya, yb, yc) > 5) continue;
    const ax = P[a], az = P[a + 2], ux = P[b] - ax, uz = P[b + 2] - az, vx = P[c] - ax, vz = P[c + 2] - az, d = ux * vz - uz * vx; if (d > -1e-6) continue; // d < 0: nach oben gewandt
    const lo = (p, q, r) => Math.ceil((Math.min(p, q, r) + half) / cell), hi = (p, q, r) => Math.floor((Math.max(p, q, r) + half) / cell);
    for (let j = Math.max(0, lo(az, P[b + 2], P[c + 2])), J = Math.min(N - 1, hi(az, P[b + 2], P[c + 2])); j <= J; j++) for (let i = Math.max(0, lo(ax, P[b], P[c])), E = Math.min(N - 1, hi(ax, P[b], P[c])); i <= E; i++) {
      const x = i * cell - half - ax, z = j * cell - half - az, u = (x * vz - z * vx) / d, v = (ux * z - uz * x) / d; if (u < -1e-4 || v < -1e-4 || u + v > 1.0002) continue; const y = ya + u * (yb - ya) + v * (yc - ya); if (y < 5 && y > B[j * N + i]) B[j * N + i] = y; } }
  return B;
}
export function flut({ H, N, cell, half }, plan, T = new Float32Array(N * N), netze = []) {
  const R = plan.rim, big = plan.K > 1; T.set(H); let B = null; for (const n of netze) B = boden(n, N, cell, half, B || undefined);
  if (B) for (let o = 0; o < T.length; o++) if (H[o] < 3.5 && H[o] > -3 && B[o] > -99 && B[o] < H[o] + 0.1) T[o] = B[o] - 0.1;
  const low = (o, r) => { let m = H[o]; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) m = Math.min(m, H[o + b * N + a]); return m; };
  for (let j = 2; j < N - 2; j++) { const z = j * cell - half;
    for (let i = 2; i < N - 2; i++) { const o = j * N + i, x = i * cell - half;
      if (z < R + (big ? 64 : 24)) { // Kante: das Wasser läuft geschlossen darüber, auch um die Zacken
        if (z < (big ? plan.rimAt(x) : R) - 9 || plan.form === 1 && H[o] > 30 && Math.abs(x - RIM.x) > 46) continue; const m = low(o, 2); if (m < -0.3) T[o] = Math.min(m, -1.5); continue; }
      if (x < 50 && z > 52 && z < 172) { T[o] = Math.min(H[o], -3); continue; } // Durchgang: hier gibt es kein Ufer, das Wasser läuft einfach unter dem ganzen Fels durch
      if (H[o] < 3.5 && (H[o] < -0.3 || H[o] - low(o, 1) < 2.6)) continue; // sanft ansteigend: echtes Ufer
      const m = low(o, 2); if (m < -0.5) T[o] = Math.min(m, -1.5); } }
  return T;
}
