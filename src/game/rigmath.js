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
