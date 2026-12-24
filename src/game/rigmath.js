// Posenrechnung ohne Figur: eine Pose ist eine flache Zahlenreihe (Belegung siehe player.js)
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/noise.js';
export { lerp, smooth }; export const clamp01 = x => clamp(x, 0, 1);
const V = () => new THREE.Vector3(), _m4 = new THREE.Matrix4(), _x = V(), _y = V(), _z = V();
// Orientierung aus zwei Richtungen: Y = Stiel/Oben, -Z = Schneide/Schildfläche
export function basisQuat(up, front, q = new THREE.Quaternion()) { _y.fromArray(up).normalize(); _z.fromArray(front).negate(); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z); return q.setFromRotationMatrix(_m4.makeBasis(_x, _y, _z)); }
export const NP = 31;
export function pose({ p = [0, 0.945, 0, 0, 0, 0], c = [0, 0, 0], h = [0, 0], R = [0.3, 0, -0.1], a = [[0, -0.35, -1], [0, -1, 0.3]], L = [-0.32, 0.02, -0.06], s = [[0, 1, 0.1], [-1, 0, -0.2]], fl = [-0.1, -0.8, 0], fr = [0.1, -0.8, 0] }) {
  const o = new Float32Array(NP); o.set(p, 0); o.set(c, 6); o.set(h, 9); o.set(R, 11); basisQuat(...a).toArray(o, 14); o.set(L, 18); basisQuat(...s).toArray(o, 21); o.set(fl, 25); o.set(fr, 28); return o;
}
export function blend(o, b, w) {
  if (w <= 0) return o; if (w > 1) w = 1;
  for (let i = 0; i < NP; i++) if (!((i >= 14 && i <= 17) || (i >= 21 && i <= 24))) o[i] += (b[i] - o[i]) * w;
  for (const k of [14, 21]) { let d = 0; for (let i = 0; i < 4; i++) d += o[k + i] * b[k + i]; const s = d < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { o[k + i] += (b[k + i] * s - o[k + i]) * w; l += o[k + i] ** 2; } l = 1 / Math.sqrt(l || 1); for (let i = 0; i < 4; i++) o[k + i] *= l; }
  return o;
}
// Schlüsselbilder als durchgehende Kurve: kein Anhalten an jedem Bild, kein Überschwingen. keys wie sampleKeys, durs = Dauer von Ausholen, Treffer, Erholung in Sekunden
const CURVES = new WeakMap(), isQ = i => (i >= 14 && i <= 17) || (i >= 21 && i <= 24);
function curve(keys, durs) {
  const real = t => t <= 1 ? t * durs[0] : t <= 2 ? durs[0] + (t - 1) * durs[1] : durs[0] + durs[1] + (t - 2) * durs[2], X = keys.map(k => real(k[0])), Y = keys.map(k => Float32Array.from(k[1])), n = keys.length, M = Y.map(() => new Float32Array(NP));
  for (let k = 1; k < n; k++) for (const s of [14, 21]) { let d = 0; for (let i = 0; i < 4; i++) d += Y[k][s + i] * Y[k - 1][s + i]; if (d < 0) for (let i = 0; i < 4; i++) Y[k][s + i] *= -1; }
  for (let k = 1; k < n - 1; k++) for (let i = 0; i < NP; i++) { const h0 = X[k] - X[k - 1], h1 = X[k + 1] - X[k], a = (Y[k][i] - Y[k - 1][i]) / h0, b = (Y[k + 1][i] - Y[k][i]) / h1; M[k][i] = isQ(i) ? (a * h1 + b * h0) / (h0 + h1) : a * b <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b); }
  return { X, Y, M, real };
}
export function sampleCurve(o, keys, t, durs) {
  let c = CURVES.get(keys); if (!c) CURVES.set(keys, c = new Map()); const id = durs[0] * 1e6 + durs[1] * 1e3 + durs[2]; let K = c.get(id); if (!K) c.set(id, K = curve(keys, durs));
  const { X, Y, M } = K, x = clamp(K.real(t), X[0], X[X.length - 1]); let k = 0; while (k < X.length - 2 && x >= X[k + 1]) k++; const h = X[k + 1] - X[k], u = (x - X[k]) / h, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c1 = 3 * u2 - 2 * u3, d = (u3 - u2) * h;
  for (let i = 0; i < NP; i++) o[i] = a * Y[k][i] + b * M[k][i] + c1 * Y[k + 1][i] + d * M[k + 1][i];
  for (const s of [14, 21]) { const l = 1 / (Math.hypot(o[s], o[s + 1], o[s + 2], o[s + 3]) || 1); for (let i = 0; i < 4; i++) o[s + i] *= l; } return o;
}
