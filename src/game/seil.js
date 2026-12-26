// Seil an der geworfenen Waffe: läuft mit dem Wurf aus, hängt durch, strafft sich und wird eingeholt (wurf.js).
// Kette aus Punkten (Verlet). Beide Enden führt der Wurf, die Punkte dazwischen wandern anteilig mit und schwingen frei.
import * as THREE from 'three';
import W from '../data/weapons.json'; import { clamp } from '../core/noise.js';
const S = W.wurf.seil, N = S.nodes, R = 5, STEP = 1 / 120, V = () => new THREE.Vector3(), _u = V(), _s = V(), _t = V();
let TEX = null; const twist = () => { if (TEX) return TEX; const n = 32, px = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = 0.62 + 0.38 * Math.abs(Math.sin((x * 2 + y) / n * Math.PI)), i = (y * n + x) * 4; px[i] = 206 * k; px[i + 1] = 176 * k; px[i + 2] = 128 * k; px[i + 3] = 255; } TEX = new THREE.DataTexture(px, n, n); TEX.colorSpace = THREE.SRGBColorSpace; TEX.wrapS = TEX.wrapT = THREE.RepeatWrapping; TEX.magFilter = THREE.LinearFilter; TEX.minFilter = THREE.LinearMipmapLinearFilter; TEX.generateMipmaps = true; TEX.needsUpdate = true; return TEX; };

export class Seil {
  constructor() {
    this.p = new Float32Array(N * 3); this.q = new Float32Array(N * 3); this.a = V(); this.b = V(); this.acc = 0; this.pay = 0;
    const g = new THREE.BufferGeometry(), idx = []; for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(N * R * n), n).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < R - 1; j++) { const a = i * R + j; idx.push(a, a + 1, a + R, a + 1, a + R + 1, a + R); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: twist(), roughness: 0.95, metalness: 0 })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.castShadow = false;
  }
  start(a, b) { for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) this.p[i * 3 + k] = this.q[i * 3 + k] = a.getComponent(k) + (b.getComponent(k) - a.getComponent(k)) * i / (N - 1); this.a.copy(a); this.b.copy(b); this.acc = 0; this.pay = 0; this.mesh.visible = true; }
  // a: Hand, b: Griff der Waffe, slack: Überlänge in Anteilen, floor(x, z): Höhe von Boden oder Wasser
  update(dt, a, b, slack, floor, cam) {
    const p = this.p, q = this.q, L = a.distanceTo(b), seg = (L * (1 + slack) + slack * 2) / (N - 1); this.pay += Math.max(0, L - (this.L || 0)); this.L = L;
    for (let i = 0; i < N; i++) { const u = i / (N - 1); for (let k = 0; k < 3; k++) { const d = (a.getComponent(k) - this.a.getComponent(k)) * (1 - u) + (b.getComponent(k) - this.b.getComponent(k)) * u; p[i * 3 + k] += d; q[i * 3 + k] += d; } } this.a.copy(a); this.b.copy(b);
    this.acc = Math.min(this.acc + dt, STEP * 5); while (this.acc >= STEP) {
      this.acc -= STEP; for (let i = 1; i < N - 1; i++) for (let k = 0; k < 3; k++) { const j = i * 3 + k, v = (p[j] - q[j]) * S.damp; q[j] = p[j]; p[j] += v - (k === 1 ? S.gravity * STEP * STEP : 0); }
      for (let n = 0; n < S.iterations; n++) for (let e = 0; e < N - 1; e++) { const i = n & 1 ? N - 2 - e : e, j = i * 3, x = p[j + 3] - p[j], y = p[j + 4] - p[j + 1], z = p[j + 5] - p[j + 2], l = Math.hypot(x, y, z); if (l <= seg || l < 1e-5) continue; const f = (l - seg) / l, w0 = i ? (i === N - 2 ? 1 : 0.5) : 0, w1 = i === N - 2 ? 0 : i ? 0.5 : 1; p[j] += x * f * w0; p[j + 1] += y * f * w0; p[j + 2] += z * f * w0; p[j + 3] -= x * f * w1; p[j + 4] -= y * f * w1; p[j + 5] -= z * f * w1; }
    }
    for (let i = 1; i < N - 1; i++) { const j = i * 3, y = floor(p[j], p[j + 2]) + 0.03; if (p[j + 1] < y) { p[j + 1] = y; q[j + 1] = y; q[j] += (p[j] - q[j]) * 0.4; q[j + 2] += (p[j + 2] - q[j + 2]) * 0.4; } }
    this.draw(cam);
  }
  draw(cam) { // Schlauch aus wenigen Kanten. In der Ferne nie dünner als etwa ein Bildpunkt, sonst flimmert er
    const p = this.p, G = this.mesh.geometry.attributes, P = G.position.array, M = G.normal.array, U = G.uv.array, C = cam.position; let len = this.pay;
    for (let i = 0; i < N; i++) {
      const j = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3; _t.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]); if (_t.lengthSq() < 1e-9) _t.set(0, 0, -1); _t.normalize(); _s.set(C.x - p[j], C.y - p[j + 1], C.z - p[j + 2]); const far = _s.length(), r = Math.max(S.radius, far * S.minWidth); _s.cross(_t); if (_s.lengthSq() < 1e-6) _s.set(1, 0, 0); _s.normalize(); _u.crossVectors(_t, _s);
      if (i) len -= Math.hypot(p[j] - p[j - 3], p[j + 1] - p[j - 2], p[j + 2] - p[j - 1]);
      for (let k = 0; k < R; k++) { const w = k / (R - 1) * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), o = (i * R + k) * 3, x = _s.x * c + _u.x * s, y = _s.y * c + _u.y * s, z = _s.z * c + _u.z * s; P[o] = p[j] + x * r; P[o + 1] = p[j + 1] + y * r; P[o + 2] = p[j + 2] + z * r; M[o] = x; M[o + 1] = y; M[o + 2] = z; U[(i * R + k) * 2] = k / (R - 1); U[(i * R + k) * 2 + 1] = len / (r * 5); }
    } G.position.needsUpdate = G.normal.needsUpdate = G.uv.needsUpdate = true;
  }
  end() { this.mesh.visible = false; }
}
