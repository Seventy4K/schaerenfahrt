// Die Krakenstelle von oben: acht kleine Fangarme im Kreis, in der Mitte der große Schatten des Kraken. Nur Darstellung; Regeln in core/seamonsters.js, der Griff in abstieg.js.
// Alle Arme (Kreis und Angriffe) sind durchgehende, weiche Schläuche in einem Netz, mit derselben Haut wie der große Kraken.
import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from '../core/noise.js';
const TAU = Math.PI * 2, V = () => new THREE.Vector3(), R = 24, S = 9, SUCK = 11, LEN = 10, REST = 0.3;
const _p = V(), _t = V(), _n = V(), _b = V(), _q = V(), _s = V(), _m = new THREE.Matrix4(), _u = new THREE.Quaternion();

export class Fangarme {
  constructor(root, max) {
    this.max = max; const n = max * (R + 1) * S, r = rng(77), col = new Float32Array(n * 3), idx = [], a = new THREE.Color('#2b1420'), b = new THREE.Color('#c08a7c'), c = new THREE.Color('#5a2430'), q = new THREE.Color(), g = this.g = new THREE.BufferGeometry();
    for (let k = 0; k < max; k++) for (let j = 0; j <= R; j++) for (let i = 0; i < S; i++) { const o = (k * (R + 1) + j) * S + i, e = (k * (R + 1) + j) * S + (i + 1) % S; q.copy(a).lerp(c, clamp(0.3 + 0.6 * r() * (j / R) + (r() < 0.16 ? 0.5 : 0), 0, 1)); if (Math.cos(i / S * TAU) > 0.45) q.lerp(b, 0.75); q.toArray(col, o * 3); if (j < R) idx.push(o, e, o + S, e, e + S, o + S); }
    const at = () => new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos = at()); g.setAttribute('normal', this.nor = at()); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })); this.suck = new THREE.InstancedMesh(new THREE.TorusGeometry(0.62, 0.3, 5, 8), new THREE.MeshStandardMaterial({ color: '#d9a898', roughness: 0.4 }), max * SUCK * 2);
    this.mesh.castShadow = true; for (const m of [this.mesh, this.suck]) { m.frustumCulled = false; m.visible = false; root.add(m); } this.begin();
  }
  begin() { this.k = this.w = 0; }
  // out: Anteil der Länge über Wasser, back: Ausholen 0..1, slam: Schlag 0..1, dir: Schlagrichtung (Kurs)
  add(x, y, z, dir, out, back, slam, t, ph) {
    if (this.k >= this.max || out < 0.02) return; const k = this.k++, hx = -Math.sin(dir), hz = -Math.cos(dir), step = LEN / R, root = 1 - out, calm = 1 - Math.max(back, slam); let r = 0, h = y - root * LEN, ang = 0, side = 0;
    for (let j = 0; j <= R; j++) {
      const v = j / R, e = clamp((v - root) / out, 0, 1); // e = 0 an der Wasserlinie, 1 an der Spitze
      const sway = Math.sin(t * 1.1 + ph + e * 2.4) * 0.34 * e * calm, turn = calm * (0.9 * e * e * (0.8 + 0.5 * Math.sin(t * 0.8 + ph * 2)) + 0.25 * Math.sin(t * 1.4 + ph - e * 3)) * (e > 0 ? 1 : 0) - back * (0.5 * Math.sin(e * Math.PI * 0.8) - 1.5 * smooth(0.6, 1, e)) + slam * (1.72 * smooth(0, 0.3, e) - 0.25 * smooth(0.7, 1, e));
      ang = turn; _t.set(hx * Math.sin(ang) - hz * sway, Math.cos(ang), hz * Math.sin(ang) + hx * sway).normalize(); side += sway * step; if (j) { r += Math.sin(ang) * step; h += Math.cos(ang) * step; }
      _p.set(x + hx * r - hz * side, h, z + hz * r + hx * side); _b.set(-hz, 0, hx).addScaledVector(_t, hz * _t.x - hx * _t.z).normalize(); _n.crossVectors(_t, _b).normalize(); // Innenseite mit den Saugnäpfen zeigt in Schlagrichtung
      if (_n.x * hx * Math.cos(ang) + _n.z * hz * Math.cos(ang) - _n.y * Math.sin(ang) < 0) _n.negate();
      const rad = 0.56 * (1 - v) ** 0.75 * (1 + 0.03 * Math.sin(t * 2 + v * 9 + ph)) + 0.035;
      for (let i = 0; i < S; i++) { const c = Math.cos(i / S * TAU), q = Math.sin(i / S * TAU), id = (k * (R + 1) + j) * S + i, f = c > 0 ? 0.78 : 1; this.nor.setXYZ(id, _n.x * c + _b.x * q, _n.y * c + _b.y * q, _n.z * c + _b.z * q); this.pos.setXYZ(id, _p.x + (_n.x * c * f + _b.x * q) * rad, _p.y + (_n.y * c * f + _b.y * q) * rad, _p.z + (_n.z * c * f + _b.z * q) * rad); }
      const d = R / SUCK; if (j > 2 && Math.floor(j / d) !== Math.floor((j - 1) / d) && v > root - 0.1) for (const s of [-1, 1]) { const l = rad * 0.34; _q.copy(_p).addScaledVector(_n, rad * 0.8).addScaledVector(_b, s * rad * 0.36); _u.setFromRotationMatrix(_m.makeBasis(_b, _t, _n)); this.suck.setMatrixAt(this.w++, _m.compose(_q, _u, _s.set(l, l, l))); }
    }
  }
  end() { this.mesh.visible = this.suck.visible = this.k > 0; if (!this.k) return; this.g.setDrawRange(0, this.k * R * S * 6); this.pos.needsUpdate = this.nor.needsUpdate = true; this.suck.count = this.w; this.suck.instanceMatrix.needsUpdate = true; }
}

// Der Schatten: Leib in der Mitte, von dort laufen acht Arme zu den Fangarmen im Kreis. mid = Radius des Leibs als Anteil des Bilds
export function schatten(mid, phase = 0) {
  const c = document.createElement('canvas'), N = 512, h = N / 2; c.width = c.height = N; const g = c.getContext('2d'), blob = (x, y, r, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(1,6,10,${a})`); q.addColorStop(0.55, `rgba(1,7,11,${a * 0.75})`); q.addColorStop(1, 'rgba(2,10,14,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  for (let k = 0; k < 8; k++) for (let i = 0; i < 44; i++) { const u = i / 43, a = -(k / 8 * TAU + phase) + 0.2 * Math.sin(u * Math.PI * 2 + k * 1.9) * (1 - u), d = h * lerp(mid * 0.6, 0.93, u); blob(h + Math.cos(a) * d, h + Math.sin(a) * d, h * lerp(0.17, 0.05, u), 0.2); }
  const q = g.createRadialGradient(h, h, 0, h, h, h * mid * 1.12); q.addColorStop(0, 'rgba(0,4,8,1)'); q.addColorStop(0.72, 'rgba(1,6,10,.93)'); q.addColorStop(0.9, 'rgba(1,8,12,.6)'); q.addColorStop(1, 'rgba(2,10,14,0)'); g.fillStyle = q; g.fillRect(0, 0, N, N); // der Rand des Leibs ist der Rand der Gefahr
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export { REST };
