// Weiche Übergänge ohne Verzögerung: Beim Wechsel der Bewegung springt das Ziel sofort um. Der Abstand zwischen dem, was zu sehen war,
// und dem neuen Ziel wird gemerkt und klingt samt Restschwung ab (gedämpfte Feder). Steuerung und Treffer hängen nie davon ab.
import * as THREE from 'three';
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new THREE.Vector3();
const log = (q, o) => { const s = q.w < 0 ? -1 : 1, l = Math.hypot(q.x, q.y, q.z), k = l < 1e-6 ? 2 * s : 2 * Math.atan2(l, q.w * s) / l * s; return o.set(q.x * k, q.y * k, q.z * k); }; // Drehvektor
const exp = (v, o) => { const a = v.length(), k = a < 1e-6 ? 0.5 : Math.sin(a / 2) / a; return o.set(v.x * k, v.y * k, v.z * k, Math.cos(a / 2)); };
const clampLen = (v, m) => { const l = v.length(); if (l > m) v.multiplyScalar(m / l); return v; };
export class Inertia {
  // joints: Gelenke, deren Drehung geglättet wird; places: Gelenke, deren Lage geglättet wird
  constructor(joints, places) {
    const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(); this.w = 20; this.n = 0; this.live = false; this.fire = false;
    this.J = joints.map(g => ({ g, out: Q(), vel: V(), off: V(), dv: V() })); this.P = places.map(g => ({ g, out: V(), vel: V(), off: V(), dv: V() }));
  }
  start(w) { this.w = this.fire ? Math.max(w, this.w) : w; this.fire = true; }
  reset() { this.n = 0; this.live = this.fire = false; } // nach Ortswechseln: nichts überblenden
  apply(dt) { // nach dem Setzen aller Gelenke, einmal je Bild
    if (!(dt > 0)) return; const go = this.fire && this.n > 1, w = this.w, e = Math.exp(-w * dt); this.fire = false; if (go) { this.live = true; this.age = 0; } let rest = 0;
    for (const j of this.J) {
      const q = j.g.quaternion; if (go) { log(_q.copy(j.out).multiply(_r.copy(q).invert()), j.off); clampLen(j.dv.copy(j.vel), 7); }
      if (this.live) { step(j, w, e, dt); rest = Math.max(rest, j.off.lengthSq()); q.premultiply(exp(j.off, _q)); }
      if (this.n) clampLen(log(_q.copy(q).multiply(_r.copy(j.out).invert()), j.vel).multiplyScalar(1 / dt), 30); j.out.copy(q);
    }
    for (const p of this.P) {
      const x = p.g.position; if (go) { p.off.copy(p.out).sub(x); clampLen(p.dv.copy(p.vel), 1.2); } if (this.live) { step(p, w, e, dt); rest = Math.max(rest, p.off.lengthSq()); x.add(p.off); }
      if (this.n) p.vel.copy(x).sub(p.out).multiplyScalar(1 / dt); p.out.copy(x);
    }
    this.n++; this.age += dt; if (this.live && this.age > 0.1 && rest < 1e-7) this.live = false;
  }
}
function step(s, w, e, dt) { _v.copy(s.off).multiplyScalar(w).add(s.dv); s.off.addScaledVector(_v, dt).multiplyScalar(e); s.dv.addScaledVector(_v, -w * dt).multiplyScalar(e); } // kritisch gedämpft, exakt gelöst
