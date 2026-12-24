// Bausteine der Schiffe: Dreieckssammler, Rumpf mit Steven und Einbauten, Ladung. Maße aus core/ships.js (hullOf) und data/ships.json (look).
import * as THREE from 'three';
import { clamp, rng } from '../core/noise.js';

// --- kleiner Sammler für Dreiecke mit Eckfarben ---
export class Build {
  constructor(seed = 1) { this.p = []; this.c = []; this.g = []; this.tag = 0; /* 1 Außenplanke, 2 Zierplanke, 3/4 Tuch A/B */ this.r = rng(seed); this.col = new THREE.Color(); }
  color(hex, vary = 0.08) { this.col.set(hex); const k = 1 + (this.r() - 0.5) * 2 * vary; this.col.multiplyScalar(k); return this; }
  tri(a, b, c) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.g.push(this.tag), this.c.push(this.col.r, this.col.g, this.col.b); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Balken zwischen zwei Punkten; w = Breite (quer), h = Höhe
  beam(a, b, w, h, w2 = w, h2 = h, up = [0, 1, 0]) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), s = new THREE.Vector3().crossVectors(d, new THREE.Vector3(...up)); if (s.lengthSq() < 1e-4) s.set(1, 0, 0); s.normalize(); const u = new THREE.Vector3().crossVectors(s, d);
    const q = (P, x, y, W, H) => P.clone().addScaledVector(s, x * W / 2).addScaledVector(u, y * H / 2).toArray();
    const a4 = [q(A, -1, -1, w, h), q(A, 1, -1, w, h), q(A, 1, 1, w, h), q(A, -1, 1, w, h)], b4 = [q(B, -1, -1, w2, h2), q(B, 1, -1, w2, h2), q(B, 1, 1, w2, h2), q(B, -1, 1, w2, h2)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(a4[i], a4[j], b4[j], b4[i]); } this.quad(a4[3], a4[2], a4[1], a4[0]); this.quad(b4[0], b4[1], b4[2], b4[3]);
  }
  // Rundholz entlang Punkten mit Radien
  tube(pts, rad, n = 6) {
    const rings = pts.map((p, i) => { const a = new THREE.Vector3(...pts[Math.max(0, i - 1)]), b = new THREE.Vector3(...pts[Math.min(pts.length - 1, i + 1)]), d = b.sub(a).normalize(), s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(s, d), r = Array.isArray(rad) ? rad[i] : rad;
      return Array.from({ length: n }, (_, k) => { const w = k / n * Math.PI * 2; return new THREE.Vector3(...p).addScaledVector(s, Math.cos(w) * r).addScaledVector(u, Math.sin(w) * r).toArray(); }); });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const l = (k + 1) % n; this.quad(rings[i][k], rings[i + 1][k], rings[i + 1][l], rings[i][l]); }
    for (let k = 1; k < n - 1; k++) { this.tri(rings[0][0], rings[0][k], rings[0][k + 1]); const e = rings[rings.length - 1]; this.tri(e[0], e[k + 1], e[k]); }
  }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); g.userData.tag = Uint8Array.from(this.g); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; }
}
export const TAR = '#5a3a24', OAK = '#8a5f3a', PALE = '#b58a58', DARK = '#3f2a1c', ROPE = '#a8926a', IRON = '#4a4d50';


export const FLOOR = -0.435; // Boden unter dem Sitz; Sitz, Ducht davor, Riemen und Waffenablage liegen auf jedem Schiff gleich zueinander
// Steven der Jolle, Punkt 3 trägt den Schmuckkopf bzw. eine Galionsfigur. Andere Schiffe strecken ihn (k) und setzen ihn an ihr Rumpfende.
const STEM = [[-0.2, -2.86], [0.2, -3.08], [0.62, -3.2], [1.02, -3.3], [1.36, -3.32], [1.6, -3.22], [1.7, -3.04], [1.62, -2.89], [1.49, -2.9], [1.47, -2.98]], SW = [0.1, 0.12, 0.13, 0.12, 0.115, 0.11, 0.1, 0.085, 0.07, 0.05], SH = [0.2, 0.24, 0.26, 0.23, 0.2, 0.17, 0.14, 0.11, 0.09, 0.06];
const POST = [[-0.2, 2.86], [0.25, 3.06], [0.62, 3.13], [0.98, 3.17], [1.16, 3.1]];
export function stemPoints(H, k, stern) {
  const e = stern ? 1 : -1, y0 = H.keelAt(e), y1 = H.sheerAt(e), top = stern === 'schlicht' ? 0.84 : 1, src = stern === 'schlicht' ? POST : STEM;
  return src.map(([y, z]) => [0, y < top ? y0 + (y - 0.22) / (top - 0.22) * (y1 - y0) : y1 + (y - top) * k, e * (H.hl + (Math.abs(z) - 3.06) * k)]);
}
export function buildHull(mat, ship, H) {
  const L = ship.look, b = new Build(5), NT = L.sections, NS = L.strakes, T = i => -1 + 2 * i / NT, { hl, keelAt, sheerAt } = H, hullPoint = H.point, [sy, sz] = L.seat, floor = sy + FLOOR, big = L.stem > 1 ? 1.25 : 1;
  const out = {};
  // Planken: jede Reihe liegt außen über der unteren, die Kante wirft einen Schatten
  for (const side of [-1, 1]) for (let k = 0; k < NS; k++) {
    const s0 = k / NS - (k ? 0.012 : 0), s1 = (k + 1) / NS, tone = k === NS - 1 ? L.trim || '#7b3a2a' : [TAR, '#6b472c', '#61402a'][k % 3]; b.tag = k === NS - 1 ? 2 : 1;
    for (let i = 0; i < NT; i++) {
      const t0 = T(i), t1 = T(i + 1); if (i % 5 === (k * 2) % 5 || i === 0) b.color(tone, 0.13); const o0 = 0.034, o1 = 0.012;
      const a = hullPoint(t0, s0, side, o0), c = hullPoint(t1, s0, side, o0), d = hullPoint(t1, s1, side, o1), e = hullPoint(t0, s1, side, o1), a2 = hullPoint(t0, s0, side, 0), c2 = hullPoint(t1, s0, side, 0);
      if (side > 0) { b.quad(a, e, d, c); b.quad(a2, a, c, c2); } else { b.quad(a, c, d, e); b.quad(a2, c2, c, a); }
    }
    b.tag = 0; // Innenhaut
    for (let i = 0; i < NT; i++) { if (i % 6 === k % 6) b.color(PALE, 0.1).col.multiplyScalar(0.72); const a = hullPoint(T(i), k / NS, side, -0.012), c = hullPoint(T(i + 1), k / NS, side, -0.012), d = hullPoint(T(i + 1), s1, side, -0.012), e = hullPoint(T(i), s1, side, -0.012); if (side > 0) b.quad(a, c, d, e); else b.quad(a, e, d, c); }
    if (k === NS - 1) for (let i = 0; i < NT; i++) { // Dollbord
      b.color(PALE, 0.05); const p = hullPoint(T(i), 1, side), q = hullPoint(T(i + 1), 1, side); p[1] += 0.015; q[1] += 0.015; b.beam(p, q, 0.075, 0.05); }
  }
  // Spanten
  const ribs = L.ribs || Array.from({ length: Math.round(hl * 2 / 0.68) - 1 }, (_, i, a) => -0.86 + 1.72 * (i + 0.5) / (Math.round(hl * 2 / 0.68) - 1));
  for (const t of ribs) for (const side of [-1, 1]) for (let k = 0; k < 6; k++) { b.color(OAK, 0.07); b.beam(hullPoint(t, k / 6, side, -0.035), hullPoint(t, (k + 1) / 6, side, -0.035), 0.055, 0.05, 0.055, 0.05, [0, 0, 1]); }
  // Bodenbretter, so lang wie der Rumpf auf ihrer Höhe breit genug ist
  for (let j = -L.boards; j <= L.boards; j++) { b.color(PALE, 0.13); if (!ship.nr) { const z = 1.75 - Math.abs(j) * 0.28; b.beam([j * 0.15, floor + Math.abs(j) * 0.018, -z], [j * 0.15, floor + Math.abs(j) * 0.018, z], 0.135, 0.03); continue; }
    const x = j * 0.17; let t = 0.9; while (t > 0 && H.widthAt(t, floor) < Math.abs(x) + 0.1) t -= 0.01; if (t > 0.05) for (let n = 3, i = 0; i < n; i++) { b.color(PALE, 0.13); b.beam([x, floor, hl * t * (-1 + 2 * i / n) + 0.01], [x, floor, hl * t * (-1 + 2 * (i + 1) / n) - 0.01], 0.155, 0.035); } }
  // Kiel und Steven
  b.color(DARK, 0.04); for (let i = 0; i < NT; i++) b.beam([0, keelAt(T(i)) - 0.05, T(i) * hl], [0, keelAt(T(i + 1)) - 0.05, T(i + 1) * hl], 0.075 * big, 0.12 * big);
  const prow = (pts, up, c) => { for (let i = 0; i < 3; i++) { b.color(DARK, 0.04); b.beam(pts[i], pts[i + 1], SW[i] * big, SH[i] * big, SW[i + 1] * big, SH[i + 1] * big, up); }
    const h = new Build(c), z = Math.sign(pts[3][2]), m = big * (1 + (L.stem - 1) * 0.2); for (let i = 3; i < pts.length - 1; i++) { h.color(i > 4 ? '#6d4a2c' : DARK, 0.04); h.beam(pts[i], pts[i + 1], SW[i] * m, SH[i] * m, SW[i + 1] * m, SH[i + 1] * m, up); }
    h.color('#b08a3e', 0); for (const y of [-0.04, 0.1]) h.beam([0, pts[3][1] + y, pts[3][2]], [0, pts[3][1] + y + 0.045, pts[3][2] + 0.005 * z], 0.145 * m, 0.25 * m, 0.145 * m, 0.25 * m, [0, 0, 1]); return h.mesh(mat); };
  out.stem = stemPoints(H, L.stem); out.stemHead = prow(out.stem, [0, 0.3, 1], 6);
  if (L.stern === 'schlicht') { const p = out.post = stemPoints(H, big, 'schlicht'); b.color(DARK, 0.04); for (let i = 0; i < 4; i++) b.beam(p[i], p[i + 1], (0.12 - i * 0.01) * big, (0.22 - i * 0.03) * big, (0.11 - i * 0.01) * big, (0.19 - i * 0.03) * big, [0, 0.2, 1]); }
  else { out.post = stemPoints(H, L.stem * 0.8, 'geschwungen'); out.sternHead = prow(out.post, [0, 0.3, 1], 7); }
  // Duchten; die beiden letzten gehören zum Steuerplatz: vor dem Sitz (dort lehnen Schild und Waffe) und unter dem Sitz
  for (const [z, w, y = sy] of [...L.benches, [sz - 1.37, 0.28, sy], [sz + 0.06, 0.42, sy - 0.03]]) { const x = H.widthAt((Math.abs(z) + w / 2) / hl * Math.sign(z), y) - 0.03; b.color(PALE, 0.09); b.beam([-x, y, z], [x, y, z], w, 0.045); b.color(OAK); for (const q of x > 1.1 ? [-0.55, 0.55] : [0]) b.beam([q * x, floor, z], [q * x, y, z], 0.07, 0.07); }
  const mz = L.mast.z; b.color(DARK); b.beam([0, floor - 0.035, mz - 0.25 * big], [0, floor - 0.035, mz + 0.25 * big], 0.2 * big, 0.12 * big);
  // Dollen, auf dem Langschiff an jeder Ruderbank
  const locks = [sz - 1.91, ...(ship.id === 'langschiff' ? L.benches.map(q => q[0] - 0.54).filter(z => Math.abs(z - mz) > 0.3) : [])];
  for (const side of [-1, 1]) for (const o of locks) { b.color(DARK, 0); for (const d of [-0.09, 0.09]) { const p = hullPoint((o + d) / hl, 1, side); b.beam([p[0], p[1], o + d], [p[0] + side * 0.02, p[1] + 0.15, o + d], 0.035, 0.035); } }
  cargo(b, ship, H, floor); out.mesh = b.mesh(mat); return out;
}
function crate(b, x, y, z, s) { b.color('#7d5c3a', 0.06); b.beam([x, y + 0.185 * s, z - 0.2 * s], [x, y + 0.185 * s, z + 0.2 * s], 0.4 * s, 0.32 * s); b.color('#a37b4c', 0); b.beam([x, y + 0.355 * s, z - 0.21 * s], [x, y + 0.355 * s, z + 0.21 * s], 0.43 * s, 0.03 * s); }
function coil(b, x, y, z, s) { b.color(ROPE, 0.05); for (let k = 0; k < 3; k++) { const r = (0.17 - k * 0.012) * s; b.tube(Array.from({ length: 13 }, (_, i) => [x + Math.cos(i / 12 * 6.283) * r, y + (0.045 + k * 0.045) * s, z + Math.sin(i / 12 * 6.283) * r]), 0.026 * s, 5); } }
function barrel(b, x, y, z, s) { b.color('#8a6238', 0.05); b.tube([[x, y, z], [x, y + 0.36 * s, z], [x, y + 0.72 * s, z]], [0.22 * s, 0.28 * s, 0.22 * s], 10); b.color(IRON, 0); for (const h of [0.14, 0.56]) b.tube([[x, y + h * s, z], [x, y + (h + 0.05) * s, z]], 0.265 * s, 10); }
function cargo(b, ship, H, floor) {
  const L = ship.look, mz = L.mast.z, y = floor + 0.015;
  if (L.cargo === 'knorr') { // Laderaum vor dem Mast: Kisten, Fässer, Säcke
    crate(b, -0.75, y, -2.5, 1.7); crate(b, 0.02, y, -2.45, 1.6); crate(b, -0.7, y + 0.63, -2.45, 1.25); crate(b, -0.85, y, -1.55, 1.5); barrel(b, 0.85, y, -2.6, 1.15); barrel(b, 0.95, y, -1.9, 1.15); barrel(b, 0.35, y, -1.6, 1.05); barrel(b, 1.2, y, 0.35, 1.1); barrel(b, -1.25, y, 0.3, 1.1);
    for (const [x, z] of [[-1.15, 1], [-1.2, 1.45], [1.2, 1.05]]) { b.color('#b9a57c', 0.06); b.tube([[x, y, z], [x, y + 0.22, z], [x + 0.03, y + 0.42, z], [x + 0.03, y + 0.5, z]], [0.2, 0.25, 0.16, 0.06], 8); } coil(b, 0.2, y, -3.95, 1.3);
  } else if (ship.id === 'langschiff') { // Riemen der Mannschaft liegen gebündelt auf den Duchten
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { b.color(PALE, 0.08); const x = s * (0.62 + (k % 3) * 0.075), h = L.seat[0] + 0.055 + (k > 2 ? 0.06 : 0), o = k * 0.09; b.tube([[x, h, -3.9 + o], [x, h, -0.7 + o]], 0.028, 6); b.beam([x, h, -0.72 + o], [x, h, 0.1 + o], 0.03, 0.14); } coil(b, 0, y, -4.85, 1.2); crate(b, 0.25, y, 1.2, 1); crate(b, -0.3, y, 0.25, 1.1);
  } else { const s = ship.nr ? 1.25 : 1; crate(b, -0.28 * s, y, mz - 0.52 * s, s); coil(b, 0.3 * s, y, mz - 0.5 * s, s); }
}
