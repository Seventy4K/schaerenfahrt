// Alte Wracks in der Schachtwand: ein geborstener Mast knapp unter dem oberen Bildrand, darüber Bug und zweiter Mast, dann immer kleinere Reste, bis sie sich im Dunst verlieren. Kein Hinweis, nur ein Blickfang, der die Augen nach oben zieht.
import * as THREE from 'three';
import { Build } from './terrain.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hex = h => { const c = new THREE.Color(h); return [c.r * 1.9, c.g * 1.9, c.b * 1.9]; } /* heller als in der Oberwelt, sonst verschluckt sie der dunkle Fels */, WOOD = hex('#8a6a48'), PALE = hex('#b59a72'), DARK = hex('#4a392a'), CLOTH = hex('#cbbf9f'), RED = hex('#a5382b'), ROPE = hex('#b9a477');

function mast(b, L) { // entlang +y, Fuß im Fels bei y = -3
  const R = b.r, P = t => [Math.sin(t * 5) * 0.06, -3 + (L + 3) * t, Math.cos(t * 4) * 0.05]; for (let i = 0; i < 8; i++) b.limb(P(i / 8), P((i + 1) / 8), 0.42 - i * 0.03, 0.39 - i * 0.03, 8, i % 3 === 1 ? PALE : WOOD); for (let i = 0; i < 5; i++) { const a = i * 1.26; b.limb([Math.cos(a) * 0.1, L - 0.2, Math.sin(a) * 0.1], [Math.cos(a) * 0.16, L + 0.5 + R() * 0.9, Math.sin(a) * 0.16], 0.09, 0.015, 4, PALE); } // Bruchstelle
  for (const y of [2.5, L * 0.62]) b.limb([0, y - 0.18, 0], [0, y + 0.18, 0], 0.5, 0.5, 8, DARK); b.limb([-4.6, L * 0.66 - 0.7, 0.45], [0.2, L * 0.66, 0.45], 0.17, 0.2, 7, WOOD); b.limb([0.2, L * 0.66, 0.45], [3.3, L * 0.66 + 0.5, 0.45], 0.2, 0.14, 7, WOOD);
}
function sail(b) { // zerrissenes Tuch, hängt senkrecht von der Rah; Streifen mit Löchern
  const n = 13, R = b.r; for (let i = 0; i < n; i++) { const x0 = -4.4 + i * 0.58, x1 = x0 + 0.58, l = (2.2 + 4.6 * R()) * (i === 4 || i === 9 ? 0.35 : 1), col = i % 4 < 2 ? RED : CLOTH, y = x => 0.15 * x, sg = 4; for (let k = 0; k < sg; k++) { const a = k / sg, c = (k + 1) / sg, w = t => 0.35 * Math.sin(t * 2.6 + i * 0.5), q = 1 - (k === sg - 1 ? 0.45 : 0.06 * k); b.quad([x0, y(x0) - l * a, w(a)], [x1, y(x1) - l * a, w(a + 0.1)], [x0 + 0.58 * q, y(x1) - l * c, w(c + 0.1)], [x0 + 0.04 * k, y(x0) - l * (c - 0.05), w(c)], col.map(v => v * (1 - 0.25 * a))); } }
  for (const x of [-4.2, 2.6]) b.limb([x, 0, 0], [x + 0.4, -9, 0.3], 0.035, 0.03, 4, ROPE);
}
function bow(b) { // Vorschiff, halb im Fels: Steven, Spanten, lose Planken. Zeigt entlang +y aus der Wand
  for (const s of [-1, 1]) for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) { if (b.r() < 0.16) continue; const p = (t, v) => { const w = 2.5 * (1 - t ** 1.8) * Math.sin(0.35 + v * 1.25); return [s * w, -2 + t * 8.5, 1.4 - v * 3.0 + t * t * 1.9]; }, a = p(i / 5, j / 7), c = p((i + 1) / 5, j / 7), d = p((i + 1) / 5, (j + 1.08) / 7), e = p(i / 5, (j + 1.08) / 7); b.quad(a, c, d, e, (b.r() < 0.3 ? PALE : WOOD).map(v => v * (0.7 + b.r() * 0.4))); }
  for (let i = 0; i < 6; i++) { const t = i / 6, u = (i + 1) / 6, q = v => [0, 1 + v * 6.6, -1.7 + v * v * 5.2]; b.limb(q(t), q(u), 0.26, 0.24, 7, DARK); }
}
function rest(b) { // ein paar Spanten und Planken, die noch im Fels hängen
  const R = b.r; for (let i = 0; i < 3; i++) { const x = (i - 1) * 1.1; let q = [x, -1.5, 0.6]; for (let k = 1; k < 6; k++) { const u = k / 5, n = [x + 0.1 * k, -1.5 + 5 * Math.sin(u * 1.5), 0.6 - 3 * u * u]; b.limb(q, n, 0.15, 0.13, 5, DARK); q = n; } }
  for (let i = 0; i < 6; i++) { const y = 0.2 + i * 0.62; b.box((R() - 0.5) * 1.6, y, 0.55 - y * y * 0.06, 2.4 + R() * 2.6, 0.44, 0.1, R() < 0.35 ? PALE : WOOD, (R() - 0.5) * 0.3, (R() - 0.5) * 0.25); } b.limb([1.4, 0, 0.2], [1.9, 6.4 + R(), -0.6], 0.13, 0.06, 6, PALE);
}
export class Wracks {
  // cav: Höhle, eye: Auge der Figur beim Aufwachen, heading: ihre Blickrichtung
  constructor(cav, eye, heading) {
    this.group = new THREE.Group(); this.sway = []; const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#1c2629' }), mesh = (f, seed, at, ...a) => { const b = new Build(seed); f(b, ...a); const m = new THREE.Mesh(b.done(), mat); at.add(m); return m; };
    for (const [off, elev, kind, len, lean] of [[-0.42, 0.25, 'mast', 13, 0.8], [0.20, 0.66, 'bug', 0, 0.45], [-0.30, 0.95, 'mast', 11, 0.9], [0.55, 1.06, 'rest', 0, 0.5], [-0.75, 1.15, 'rest', 0, 0.7], [0.15, 1.22, 'rest', 0, 0.6], [1.4, 1.27, 'rest', 0, 0.5], [-1.2, 1.31, 'rest', 0, 0.7], [0.4, 1.355, 'rest', 0, 0.6]]) {
      const h = heading + off, d = V(-Math.sin(h) * Math.cos(elev), Math.sin(elev), -Math.cos(h) * Math.cos(elev)), p = eye.clone(); let t = 6; while (t < 250 && cav.sample(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t) > 0) t += 0.5; if (t >= 250) continue; p.addScaledVector(d, t);
      const e = 3, n = V(cav.sample(p.x + e, p.y, p.z) - cav.sample(p.x - e, p.y, p.z), 0, cav.sample(p.x, p.y, p.z + e) - cav.sample(p.x, p.y, p.z - e)).normalize(), side = V(-n.z, 0, n.x), out = n.clone().addScaledVector(side, off < 0 ? 0.5 : -0.35).add(V(0, lean, 0)).normalize();
      const g = new THREE.Group(), z = V().crossVectors(V(0, 1, 0).cross(out).normalize(), out).normalize(), x = V().crossVectors(out, z).normalize(); g.position.copy(p); g.scale.setScalar(kind === 'rest' ? 2.1 : 1.45); g.setRotationFromMatrix(new THREE.Matrix4().makeBasis(x, out, z)); this.group.add(g);
      if (kind === 'bug') mesh(bow, 7, g); else if (kind === 'rest') mesh(rest, 11 + (off * 10 | 0), g); else { mesh(mast, 5, g, len); const s = new THREE.Group(); s.position.copy(p).addScaledVector(out, len * 0.66 * 1.45).addScaledVector(z, 0.65); s.scale.setScalar(1.45); s.rotation.y = Math.atan2(-x.z, x.x); s.userData.y = s.rotation.y; this.group.add(s); mesh(sail, len, s); this.sway.push(s); }
    }
  }
  update(time) { this.sway.forEach((s, i) => { s.rotation.x = 0.07 * Math.sin(time * 0.7 + i) + 0.03 * Math.sin(time * 1.9 + i * 2); s.rotation.z = 0.02 * Math.sin(time * 0.5 + i); }); }
}
