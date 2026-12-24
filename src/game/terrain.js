// Gelände, Flüsse, Steg, Bewuchs und Runensteine. Alles prozedural, keine externen Dateien.
import * as THREE from 'three';
import { rng, perlin, fbm, clamp, lerp, smooth, hash2, hashString } from '../core/noise.js';
import { MODELS2, CAPS2, FULL, poolMaterial, reedTuft } from './biomes.js';

const CH = 8; // 8×8 Chunks
const QUALITY = {
  niedrig: { near: 55, far: 480, grass: 21, step: 0.8 },
  mittel: { near: 80, far: 700, grass: 30, step: 0.6 },
  hoch: { near: 105, far: 950, grass: 38, step: 0.52 },
};
const _c = new THREE.Color(), hex = h => { _c.set(h); return [_c.r, _c.g, _c.b]; }; // linear
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const CHOP = { fichte: 1, birke: 1, laubbaum: 1, totholz: 1, schirmkiefer: 1, weide: 1 };

// ---------------------------------------------------------------- Geometrie-Baukasten (unindizierte Dreiecke, flache Normalen)
export class Build {
  constructor(seed) { this.p = []; this.c = []; this.r = rng(seed); }
  tri(a, b, c, ca, cb = ca, cc = ca) { this.p.push(...a, ...b, ...c); this.c.push(...ca, ...cb, ...cc); }
  quad(a, b, c, d, ca, cc = ca) { this.tri(a, b, c, ca, ca, cc); this.tri(a, c, d, ca, cc, cc); }
  // Röhre entlang von Ringen [{x,y,z,r}], colour(t, winkelIndex)
  tube(rings, n, colour, cap = true) {
    const pt = (k, i) => { const R = rings[k], a = i / n * Math.PI * 2; return [R.x + Math.cos(a) * R.r, R.y, R.z + Math.sin(a) * R.r]; };
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const c = colour(k / (rings.length - 1), i); this.tri(pt(k, i), pt(k + 1, i), pt(k + 1, i + 1), c); this.tri(pt(k, i), pt(k + 1, i + 1), pt(k, i + 1), c); }
    if (cap) { const k = rings.length - 1, R = rings[k], c = colour(1, 0); for (let i = 0; i < n; i++) this.tri(pt(k, i), [R.x, R.y, R.z], pt(k, i + 1), c); }
  }
  limb(a, b, r0, r1, n, colour) { // Ast zwischen zwei Punkten
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0.31, 0.2, 0.93).cross(d).normalize(), v = d.clone().cross(u);
    const pt = (o, r, i) => { const t = i / n * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r; return [o[0] + u.x * x + v.x * y, o[1] + u.y * x + v.y * y, o[2] + u.z * x + v.z * y]; };
    for (let i = 0; i < n; i++) { const p = pt(a, r0, i), q = pt(a, r0, i + 1), s = pt(b, r1, i + 1), t = pt(b, r1, i); this.quad(p, q, s, t, colour); }
  }
  // verbeulte Kugel; colour(ny, rnd) färbt je Fläche
  blob(x, y, z, sx, sy, sz, detail, rough, colour) {
    const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, s = (this.r() * 1e6) | 0, v = [];
    for (let i = 0; i < P.count; i++) {
      const a = P.getX(i), b = P.getY(i), c = P.getZ(i), k = 1 + (hash2(s, Math.round(a * 50) * 131 + Math.round(c * 50), Math.round(b * 50)) - 0.5) * rough;
      v.push([x + a * k * sx, y + b * k * sy, z + c * k * sz]);
    }
    for (let i = 0; i < v.length; i += 3) {
      const [A, B, C] = [v[i], v[i + 1], v[i + 2]], ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, n = ny / (Math.hypot(nx, ny, nz) || 1);
      this.tri(A, B, C, colour(n, this.r(), (A[1] + B[1] + C[1]) / 3));
    }
  }
  box(cx, cy, cz, sx, sy, sz, colour, yaw = 0, roll = 0) {
    const C = Math.cos(yaw), S = Math.sin(yaw), p = [];
    for (let i = 0; i < 8; i++) { let x = (i & 1 ? 1 : -1) * sx / 2, y = (i & 2 ? 1 : -1) * sy / 2, z = (i & 4 ? 1 : -1) * sz / 2; y += x * roll; p.push([cx + x * C + z * S, cy + y, cz - x * S + z * C]); }
    for (const [a, b, c, d, k] of [[2, 6, 7, 3, 1], [0, 1, 5, 4, 0.6], [4, 5, 7, 6, 0.85], [1, 0, 2, 3, 0.85], [5, 1, 3, 7, 0.8], [0, 4, 6, 2, 0.8]]) this.quad(p[a], p[b], p[c], p[d], mul(colour, k));
  }
  done() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}

const BARK = hex('#5a4231'), BARK2 = hex('#6d5340'), GREY = hex('#8b857b');
function spruce(seed, far) {
  const b = new Build(seed), r = b.r, h = 9.2, lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5, dark = hex('#1d4034'), mid = hex('#34654a'), tip = hex('#6f9a62');
  b.tube([{ x: 0, y: -0.7, z: 0, r: 0.36 }, { x: 0, y: 0.25, z: 0, r: 0.27 }, { x: lx * 0.3, y: h * 0.5, z: lz * 0.3, r: 0.13 }], far ? 4 : 7, (t, i) => mul(i % 2 ? BARK : BARK2, 0.85 + 0.15 * (i % 3)), false);
  const T = far ? 4 : 8, n = far ? 6 : 11;
  for (let k = 0; k < T; k++) {
    const t = k / (T - 1), y0 = 1.25 + Math.pow(t, 0.92) * (h - 2.3), R = (2.25 * Math.pow(1 - t, 0.8) + 0.34) * (far ? 1 : 0.88 + r() * 0.24), H = lerp(far ? 3.1 : 2.0, 1.15, t), off = r() * 6;
    const cx = lx * y0 / h + (r() - 0.5) * 0.16, cz = lz * y0 / h + (r() - 0.5) * 0.16, top = [cx, y0 + H, cz], inner = [cx, y0 + H * 0.2, cz], rim = [];
    for (let i = 0; i < n * (far ? 1 : 2); i++) { // Zweigspitzen hängen, dazwischen Kerben
      const out = far || i % 2 === 0, a = off + i / (n * (far ? 1 : 2)) * Math.PI * 2, q = R * (out ? 0.88 + r() * 0.26 : 0.66 + r() * 0.08);
      rim.push([cx + Math.cos(a) * q, y0 + (out ? -0.16 - r() * 0.3 : 0.12), cz + Math.sin(a) * q]);
    }
    const base = mix(mid, dark, 0.35 * (1 - t) + r() * 0.12), apex = mix(base, dark, 0.45);
    for (let i = 0; i < rim.length; i++) { const A = rim[i], B = rim[(i + 1) % rim.length], v = 0.88 + r() * 0.24, e = mul(mix(base, tip, 0.45 + 0.2 * t), v), c2 = mul(mix(base, tip, 0.12), v), ev = far || i % 2 === 0; b.tri(top, B, A, apex, ev && !far ? c2 : e, e); if (!far) b.tri(inner, B, A, mul(mid, 0.8)); }
  }
  return b.done();
}
function birch(seed, far) {
  const b = new Build(seed), r = b.r, white = hex('#e6e1d3'), black = hex('#34302c'), L1 = hex('#6f9a3c'), L2 = hex('#b3c257'), bend = (r() - 0.5) * 1.1, H = 7.4, rings = [], K = far ? 3 : 24;
  const cx = y => bend * (y / H) ** 2, cz = y => Math.sin(y * 0.7) * 0.10;
  for (let k = 0; k <= K; k++) { const y = -0.5 + k / K * (H + 0.1); rings.push({ x: cx(Math.max(0, y)), y, z: cz(y), r: lerp(0.2, 0.05, k / K) * (k === 0 ? 1.35 : 1) }); }
  b.tube(rings, far ? 4 : 7, (t, i) => far ? white : t < 0.05 ? mix(black, white, 0.35) : r() < 0.13 ? black : mul(white, 0.86 + r() * 0.16), false);
  const cl = far ? [[0, 5.2, 0, 1.5], [0.1, 7.0, 0, 1.15]] : [[0.75, 4.1, 0.25, 0.95], [-0.8, 4.7, -0.3, 1.05], [0.15, 5.1, -0.85, 1.0], [0.35, 5.6, 0.75, 1.1], [-0.35, 6.2, 0.2, 1.15], [0.45, 6.8, -0.25, 1.0], [0.0, 7.7, 0.0, 0.85]];
  for (const [x, y, z, s] of cl) {
    const X = cx(y) + x, Z = z; if (!far) b.limb([cx(y - 0.9), y - 0.9, cz(y - 0.9)], [X, y, Z], 0.055, 0.025, 4, black);
    b.blob(X, y, Z, s * (0.9 + r() * 0.2), s * 0.82, s * (0.9 + r() * 0.2), far ? 0 : 1, 0.42, (n, q) => mul(mix(L1, L2, clamp(0.4 + n * 0.45 + (q - 0.5) * 0.3, 0, 1)), 0.82 + 0.2 * (n * 0.5 + 0.5)));
  }
  return b.done();
}
function broad(seed, far) {
  const b = new Build(seed), r = b.r, L0 = hex('#2f5a2a'), L1 = hex('#4f7d33'), L2 = hex('#92a84a');
  b.tube([{ x: 0, y: -0.6, z: 0, r: 0.62 }, { x: 0.02, y: 0.3, z: 0, r: 0.4 }, { x: 0.1, y: 1.5, z: 0.04, r: 0.31 }, { x: 0.02, y: 2.7, z: -0.05, r: 0.26 }], far ? 4 : 8, (t, i) => mul(BARK2, 0.75 + 0.3 * ((i * 7) % 5) / 5), false);
  const cl = far ? [[0, 4.2, 0, 2.3], [0.2, 5.9, 0, 1.5]] : [[1.5, 3.7, 0.4, 1.35], [-1.35, 3.9, 0.7, 1.4], [0.1, 3.8, -1.55, 1.35], [0.4, 4.3, 1.5, 1.25], [-0.6, 5.2, -0.4, 1.6], [0.9, 5.4, -0.3, 1.35], [0.1, 6.2, 0.3, 1.2]];
  for (const [x, y, z, s] of cl) {
    if (!far) b.limb([0.02, 2.2 + r() * 0.5, 0], [x * 0.85, y - 0.3, z * 0.85], 0.16, 0.06, 5, mul(BARK, 0.9));
    b.blob(x, y, z, s * (0.92 + r() * 0.2), s * 0.8, s * (0.92 + r() * 0.2), far ? 0 : 1, 0.36, (n, q) => { const t = clamp(0.45 + n * 0.5 + (q - 0.5) * 0.28, 0, 1); return t < 0.5 ? mix(L0, L1, t * 2) : mix(L1, L2, t * 2 - 1); });
  }
  return b.done();
}
function deadwood(seed, far) {
  const b = new Build(seed), r = b.r, c = (t, i) => mul(GREY, 0.7 + 0.35 * ((i * 5 + (t * 9 | 0)) % 4) / 4), H = 5.6;
  b.tube([{ x: 0, y: -0.5, z: 0, r: 0.42 }, { x: 0, y: 0.3, z: 0, r: 0.27 }, { x: 0.12, y: 2.4, z: 0, r: 0.2 }, { x: 0.02, y: 4.3, z: 0.1, r: 0.13 }, { x: 0.14, y: H, z: 0.12, r: 0.035 }], far ? 4 : 7, c);
  for (let k = 0; k < (far ? 3 : 9); k++) { const y = 1.4 + k * (far ? 1.1 : 0.42), a = k * 2.4 + r(), l = (1.5 - k * 0.1) * (0.6 + r() * 0.6), e = [Math.cos(a) * l, y + 0.15 + r() * 0.5, Math.sin(a) * l]; b.limb([0.07, y, 0.03], e, 0.075, 0.02, 4, mul(GREY, 0.8)); if (!far && k % 2) b.limb([e[0] * 0.6, y + 0.15, e[2] * 0.6], [e[0] * 0.8 + 0.25, y + 0.75, e[2] * 0.8 - 0.2], 0.035, 0.012, 3, mul(GREY, 0.9)); }
  return b.done();
}
function rock(seed, far) {
  const b = new Build(seed), g1 = hex('#6b6f6f'), g2 = hex('#8f918b'), moss = hex('#5d7238');
  const c = (n, q, y) => { const g = mul(mix(g1, g2, q), 0.86 + 0.16 * n); return n > 0.62 && y > 0.25 ? mix(g, moss, 0.55 + q * 0.4) : g; };
  b.blob(0, 0.25, 0, 1.12, 0.78, 0.95, far ? 0 : 1, 0.5, c); if (!far) b.blob(0.75, 0.02, 0.5, 0.5, 0.38, 0.45, 0, 0.4, c);
  return b.done();
}
function bush(seed, far) {
  const b = new Build(seed), r = b.r, a = hex('#2c5130'), c = hex('#6c8a3c'), f = (n, q) => mix(a, c, clamp(0.4 + n * 0.45 + (q - 0.5) * 0.35, 0, 1));
  for (const [x, y, z, s] of far ? [[0, 0.4, 0, 0.75]] : [[0, 0.5, 0, 0.6], [0.5, 0.35, 0.15, 0.45], [-0.42, 0.36, 0.3, 0.46], [0.05, 0.33, -0.5, 0.44]]) b.blob(x, y, z, s, s * 0.85, s, far ? 0 : 1, 0.45, f);
  return b.done();
}
function berries(seed) {
  const b = new Build(seed), r = b.r, c1 = hex('#d2303a'), c2 = hex('#8f1730');
  for (let i = 0; i < 22; i++) { const [x, y, z, s] = [[0, 0.5, 0, 0.6], [0.5, 0.35, 0.15, 0.45], [-0.42, 0.36, 0.3, 0.46], [0.05, 0.33, -0.5, 0.44]][i % 4], a = r() * 6.283, e = r() * 1.2, q = s * 1.0; b.blob(x + Math.cos(a) * Math.cos(e) * q, y + Math.sin(e) * q * 0.85, z + Math.sin(a) * Math.cos(e) * q, 0.062, 0.062, 0.062, 0, 0, n => mix(c2, c1, n * 0.5 + 0.5)); }
  return b.done();
}
function stump() {
  const b = new Build(5), wood = hex('#c9a26b');
  b.tube([{ x: 0, y: -0.5, z: 0, r: 0.42 }, { x: 0, y: 0.15, z: 0, r: 0.3 }, { x: 0, y: 0.5, z: 0, r: 0.27 }], 7, (t, i) => mul(BARK2, 0.8 + 0.1 * (i % 3)), false);
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.2832, c = (i + 1) / 7 * 6.2832; b.tri([Math.cos(a) * 0.27, 0.5, Math.sin(a) * 0.27], [0.05, 0.62, 0], [Math.cos(c) * 0.27, 0.5, Math.sin(c) * 0.27], mul(wood, 0.85 + 0.15 * (i % 2))); }
  return b.done();
}
let MODELS; const models = () => MODELS ||= { ...MODELS2, fichte: [[spruce, 11], [spruce, 23], [spruce, 37]], birke: [[birch, 3], [birch, 8]], laubbaum: [[broad, 4], [broad, 9]], totholz: [[deadwood, 6]], fels: [[rock, 2], [rock, 7], [rock, 13]], busch: [[bush, 5]] };

function grassTuft() {
  const p = [], c = [], n = [], r = rng(99), v = (x, y, z, k) => { p.push(x, y, z); c.push(k, k, k * 0.92); n.push(0, 1, 0); };
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.283 + r(), ox = Math.cos(a) * 0.13 * r(), oz = Math.sin(a) * 0.13 * r(), h = 0.32 + r() * 0.34, l = 0.10 + r() * 0.2, w = 0.028, px = -Math.sin(a) * w, pz = Math.cos(a) * w, mx = ox + Math.cos(a) * l * 0.35, mz = oz + Math.sin(a) * l * 0.35, k0 = 0.72, k1 = 1.05, k2 = 1.5;
    v(ox - px, 0, oz - pz, k0); v(ox + px, 0, oz + pz, k0); v(mx + px * 0.8, h * 0.6, mz + pz * 0.8, k1); v(ox - px, 0, oz - pz, k0); v(mx + px * 0.8, h * 0.6, mz + pz * 0.8, k1); v(mx - px * 0.8, h * 0.6, mz - pz * 0.8, k1);
    v(mx - px * 0.8, h * 0.6, mz - pz * 0.8, k1); v(mx + px * 0.8, h * 0.6, mz + pz * 0.8, k1); v(ox + Math.cos(a) * l, h, oz + Math.sin(a) * l, k2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}
function flowerTuft() { // Köpfe tragen Farbe über instanceColor, Stiele dunkler (Faktor)
  const p = [], c = [], n = [], r = rng(7), v = (x, y, z, k) => { p.push(x, y, z); c.push(...k); n.push(0, 1, 0); }, stem = [0.35, 0.6, 0.22], head = [1, 1, 1], eye = [1, 0.62, 0.12];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + r(), d = 0.05 + r() * 0.22, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.26 + r() * 0.24, s = 0.055 + r() * 0.02;
    v(x - 0.01, 0, z, stem); v(x + 0.01, 0, z, stem); v(x, h, z, stem);
    for (let k = 0; k < 5; k++) { const b = k / 5 * 6.283, e = b + 1.0; v(x, h, z, eye); v(x + Math.cos(e) * s, h + 0.03, z + Math.sin(e) * s, head); v(x + Math.cos(b) * s, h + 0.012, z + Math.sin(b) * s, head); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}
function fernTuft() {
  const p = [], c = [], n = [], r = rng(17), v = (x, y, z, k) => { p.push(x, y, z); c.push(k, k, k); n.push(0, 1, 0); };
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.283 + r() * 0.4, L = 0.5 + r() * 0.3, C = Math.cos(a), S = Math.sin(a), at = t => [C * L * t, 0.46 * Math.sin(t * 2.3) * L / 0.65, S * L * t];
    for (let k = 0; k < 5; k++) { const A = at(k / 5), B = at((k + 1) / 5), w = 0.15 * (1 - k / 5) + 0.02, M = at((k + 0.25) / 5), k0 = 0.7 + k * 0.12; v(...A, k0); v(M[0] - S * w, M[1] - 0.03, M[2] + C * w, k0 + 0.25); v(...B, k0 + 0.1); v(...A, k0); v(...B, k0 + 0.1); v(M[0] + S * w, M[1] - 0.03, M[2] - C * w, k0 + 0.25); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}

// ---------------------------------------------------------------- Bodenfarbe
const PAL = { sand: hex('#cdb98a'), wet: hex('#94845f'), sea: hex('#8c9a7c'), deep: hex('#33564f'), mead: hex('#74904a'), dry: hex('#a39c57'), lush: hex('#4f7740'), moss: hex('#4c6836'), soil: hex('#6b5a3d'), rock: hex('#7c7d78'), pale: hex('#b4b3aa'), snow: hex('#dfe5e6'), bed: hex('#6b6350'), gold: hex('#ad9450'), straw: hex('#c6ad6c'), ochre: hex('#a57c50'), peat: hex('#3d3527'), bog: hex('#59603a'), heath: hex('#75624f') };
function coastDistance({ N, H, river }, [i0, i1, j0, j1]) { // Zellen bis zum Meer (gedeckelt), Flüsse zählen nicht: Sand gehört an den Strand, nicht in die Ebene
  const n = i1 - i0 + 1, D = new Uint8Array(n * (j1 - j0 + 1)).fill(12); for (let k = 0; k < D.length; k++) { const g = (j0 + ((k / n) | 0)) * N + i0 + k % n; if (H[g] <= 0 && river[g] < 0.9) D[k] = 0; }
  for (let p = 0; p < 2; p++) { for (let k = n; k < D.length; k++) D[k] = Math.min(D[k], D[k - 1] + 1, D[k - n] + 1); for (let k = D.length - n - 1; k >= 0; k--) D[k] = Math.min(D[k], D[k + 1] + 1, D[k + n] + 1); } return (i, j) => D[(j - j0) * n + i - i0];
}
// box: nur diesen Ausschnitt neu färben (nach dem Wandelsturm)
function groundColours(w, out = new Float32Array(w.N * w.N * 3), [i0, i1, j0, j1] = [0, w.N - 1, 0, w.N - 1]) {
  const { N, H, cell, half } = w, n = perlin(hashString(w.seed + '/farbe')), D = coastDistance(w, [Math.max(0, i0 - 13), Math.min(N - 1, i1 + 13), Math.max(0, j0 - 13), Math.min(N - 1, j1 + 13)]);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i, h = H[k], x = -half + i * cell, z = -half + j * cell, a = n(x / 34, z / 34), b = n(x / 9 + 40, z / 9), v = 1 + b * 0.13; let c;
    if (h < 0) c = mix(mix(PAL.wet, PAL.sea, smooth(0, -2.5, h)), PAL.deep, smooth(-2, -14, h));
    else {
      const f = w.forest[k], m = w.moisture[k], sl = Math.hypot((H[k + (i < N - 1 ? 1 : 0)] - H[k - (i ? 1 : 0)]), (H[k + (j < N - 1 ? N : 0)] - H[k - (j ? N : 0)])) / (2 * cell);
      const meadow = mix(mix(PAL.dry, PAL.mead, smooth(-0.45, 0.35, a + m * 0.5)), PAL.lush, smooth(0.35, 0.9, m + a * 0.3) * 0.7);
      c = mix(meadow, mix(PAL.moss, PAL.soil, smooth(0.0, 0.65, a + b * 0.5) * 0.65), f);
      const dry = w.dry[k], moor = w.moor[k];
      if (dry > 0) c = mix(c, mix(mix(PAL.gold, PAL.straw, smooth(-0.3, 0.5, a)), PAL.ochre, smooth(0.05, 0.6, b - a * 0.5) * 0.7), dry);
      if (moor > 0) c = mix(c, mix(mix(PAL.bog, PAL.heath, smooth(0, 0.5, a)), PAL.peat, smooth(-0.1, 0.5, b) * 0.7), moor);
      c = mix(c, mix(mix(PAL.rock, PAL.pale, smooth(-0.3, 0.6, b)), PAL.ochre, dry * 0.8), Math.max(smooth(0.62, 0.95, sl), smooth(38, 58, h + a * 8)));
      c = mix(c, PAL.snow, smooth(56 + dry * 12, 68 + dry * 12, h + a * 7) * (1 - smooth(0.7, 1.3, sl)));
      c = mix(PAL.sand, c, Math.max(smooth(0.95, 1.9, h + a * 0.4 + b * 0.25), smooth(3.5, 8, D(i, j) + a * 2.5) * smooth(0.1, 0.5, h))); c = mix(PAL.wet, c, Math.max(smooth(0.05, 0.6, h), smooth(4, 8, D(i, j))));
      if (w.trail) c = mix(c, mix(PAL.soil, PAL.pale, h > 40 ? 0.55 : 0.2), smooth(0.25, 0.8, w.trail[k] + b * 0.2) * 0.55 * smooth(1.5, 3, h)); // ausgetretener Wildpfad
      if (w.river[k] > 0.96) c = mix(c, PAL.bed, 0.85);
    }
    out[k * 3] = c[0] * v; out[k * 3 + 1] = c[1] * v; out[k * 3 + 2] = c[2] * v;
  }
  return out;
}

// ---------------------------------------------------------------- Büschelfeld: torisches Raster, nur geänderte Zellen werden neu gesetzt
class Tufts {
  constructor(scene, geo, mat, radius, step, place) {
    this.step = step; this.S = Math.ceil(radius * 2 / step); this.place = place; this.n = this.S * this.S; this.ci = new Int32Array(this.n).fill(1 << 30); this.cj = new Int32Array(this.n).fill(1 << 30); this.kx = this.kz = 1e9;
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 3), 3); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh);
  }
  update(x, z) {
    const s = this.step, S = this.S, a = Math.floor(x / s), b = Math.floor(z / s); if (Math.abs(a - this.kx) < 2 && Math.abs(b - this.kz) < 2) return; this.kx = a; this.kz = b;
    const i0 = a - (S >> 1), j0 = b - (S >> 1), M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array;
    for (let j = j0; j < j0 + S; j++) for (let i = i0; i < i0 + S; i++) {
      const k = ((j % S + S) % S) * S + (i % S + S) % S; if (this.ci[k] === i && this.cj[k] === j) continue; this.ci[k] = i; this.cj[k] = j; this.place(i, j, s, M, k * 16, C, k * 3);
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}
function setMat(M, o, x, y, z, rot, s, sy = s) { const c = Math.cos(rot) * s, d = Math.sin(rot) * s; M[o] = c; M[o + 1] = 0; M[o + 2] = -d; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = sy; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = d; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; }

// Eigene Zeichen: Striche in [-1,1]², keine historischen Runen
const GLYPHS = [
  [[-0.7, -0.9, -0.7, 0.9], [-0.7, 0.9, 0.7, 0.3], [0.7, 0.3, -0.2, -0.1], [0.5, -0.5, 0.5, -0.9]],
  [[-0.9, -0.3, -0.45, 0.2], [-0.45, 0.2, 0, -0.3], [0, -0.3, 0.45, 0.2], [0.45, 0.2, 0.9, -0.3], [0, 0.4, 0, 0.95], [-0.5, -0.8, 0.5, -0.8]],
  [[0, -0.95, 0, 0.5], [-0.7, 0.1, 0, 0.95], [0, 0.95, 0.7, 0.1], [-0.6, -0.5, 0, -0.95], [0.6, -0.5, 0, -0.95]],
  [[-0.6, 0.6, 0, 0.95], [0, 0.95, 0.6, 0.6], [0.6, 0.6, 0.6, -0.1], [0.6, -0.1, 0, -0.45], [0, -0.45, -0.3, 0.1], [-0.3, 0.1, 0.1, 0.35], [0, -0.45, 0, -0.95]],
  [[-0.8, 0.8, 0.8, 0.8], [0, 0.8, -0.6, -0.1], [-0.6, -0.1, 0.6, -0.1], [0.6, -0.1, 0, -0.95]],
  [[-0.8, -0.8, 0.8, 0.8], [-0.8, 0.2, -0.2, 0.8], [0.2, -0.8, 0.8, -0.2]],
  [[-0.75, 0, 0, 0.8], [0, 0.8, 0.75, 0], [0.75, 0, 0, -0.8], [0, -0.8, -0.75, 0], [-0.15, 0, 0.15, 0]],
];
const COLD = new THREE.Color('#59d9e8'), WARM = new THREE.Color('#ffb347');

export class Terrain {
  constructor(ctx) {
    this.ctx = ctx; this.world = ctx.world; this.q = QUALITY[ctx.quality] || QUALITY.mittel; this.time = 0;
    this.root = new THREE.Group(); this.root.name = 'terrain'; ctx.scene.add(this.root);
    this.U = { uT: { value: 0 }, uWind: { value: new THREE.Vector2(0.5, 0) }, uFocus: { value: new THREE.Vector3(1e6, 0, 0) }, uNow: { value: new THREE.Vector3(1e6, 0, 0) }, uNear: { value: this.q.near }, uFar: { value: this.q.far }, uGrass: { value: this.q.grass } };
    const w = this.world; this.colours = groundColours(w);
    this.heightTexture = new THREE.DataTexture(w.H, w.N, w.N, THREE.RedFormat, THREE.FloatType); this.heightTexture.minFilter = this.heightTexture.magFilter = THREE.NearestFilter; this.heightTexture.needsUpdate = true;
    this.buildGround(); this.buildRivers(); this.buildPier(); this.buildPlants(); this.buildTufts(); this.buildRunes();
    this.falling = []; this.shaking = []; this.dmg = new Map(); this.p = ctx.focus || w.start;
    const p = w.pier, dx = p.x1 - p.x0, dz = p.z1 - p.z0, l = Math.hypot(dx, dz); this.pierAxis = { x: p.x0, z: p.z0, dx: dx / l, dz: dz / l, l, hw: p.width / 2 + 0.08 };
    this.update(0);
  }

  buildGround() {
    const w = this.world, { N, cell, half } = w, S = (N - 1) / CH, index = st => { const a = [], n = S + 1; for (let j = 0; j < S; j += st) for (let i = 0; i < S; i += st) { const k = j * n + i; a.push(k, k + st * n, k + st, k + st, k + st * n, k + st * n + st); } return new THREE.BufferAttribute(new Uint16Array(a), 1); };
    const full = this.full = index(1), coarse = this.coarse = index(4), mat = this.groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    mat.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP; float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.35);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 gn=normalize(cross(dFdx(vWP),dFdy(vWP))); float up=abs(gn.y), dist=length(vViewPosition);
  vec2 tc=floor(vWP.xz/${cell.toFixed(1)}), tf=fract(vWP.xz/${cell.toFixed(1)}); float face=h21(tc+step(1.,tf.x+tf.y)*17.3);
  float near=1.-smoothstep(25.,120.,dist), d1=vn(vWP.xz*1.7), d2=vn(vWP.xz*6.3+9.);
  vec3 rock=mix(vec3(.155,.160,.158),vec3(.29,.285,.265),face*.7+.3*vn(vec2(vWP.x+vWP.z,vWP.y*2.2)*.8));
  rock=mix(rock,vec3(rock.r*1.75+.03,rock.r*1.08,rock.r*.62)*(.88+.24*smoothstep(.38,.62,abs(fract(vWP.y*.3+d1*.09+face*.05)*2.-1.))),vColor.a);
  float st=(1.-smoothstep(.70,.80,up+(d1-.5)*.08*near))*smoothstep(.3,1.2,vWP.y);
  diffuseColor.rgb=mix(diffuseColor.rgb,rock,st);
  diffuseColor.rgb*=.93+.14*face;
  diffuseColor.rgb*=mix(1.,.80+.26*d1+.16*d2,near);
  diffuseColor.rgb*=mix(.66,1.,smoothstep(-.1,.75,vWP.y+(d1-.5)*.25)); }`);
    };
    this.chunks = [];
    for (let cj = 0; cj < CH; cj++) for (let ci = 0; ci < CH; ci++) {
      const n = S + 1, P = new Float32Array(n * n * 3), Q = new Float32Array(n * n * 4), G = new Float32Array(n * n * 3), hi = this.fillChunk(ci, cj, P, G, Q);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(G, 3)); g.setAttribute('color', new THREE.BufferAttribute(Q, 4)); g.setIndex(hi < -7 ? coarse : full); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.root.add(m);
      this.chunks.push({ x: -half + (ci + 0.5) * S * cell, z: -half + (cj + 0.5) * S * cell, r: S * cell * 0.71, plants: [], ci, cj, g });
    }
  }
  fillChunk(ci, cj, P, G, Q, i0 = 0, i1 = 1e9, j0 = 0, j1 = 1e9) { // Rasterpunkte im Ausschnitt in die Kachel schreiben, liefert ihre größte Höhe
    const { N, H, cell, half } = this.world, S = (N - 1) / CH, n = S + 1, C = this.colours; let hi = -99;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const I = ci * S + i, J = cj * S + j, k = J * N + I, o = (j * n + i) * 3; if (H[k] > hi) hi = H[k]; if (I < i0 || I > i1 || J < j0 || J > j1) continue; P[o] = -half + I * cell; P[o + 1] = H[k]; P[o + 2] = -half + J * cell;
      const a = H[J * N + Math.max(0, I - 1)] - H[J * N + Math.min(N - 1, I + 1)], b = H[Math.max(0, J - 1) * N + I] - H[Math.min(N - 1, J + 1) * N + I], l = 1 / Math.hypot(a, 2 * cell, b); G[o] = a * l; G[o + 1] = 2 * cell * l; G[o + 2] = b * l;
      const q = (j * n + i) * 4; Q[q] = C[k * 3]; Q[q + 1] = C[k * 3 + 1]; Q[q + 2] = C[k * 3 + 2]; Q[q + 3] = this.world.dry[k]; // vierter Wert: warmer Fels der Steppe
    }
    return hi;
  }

  // ---------- Wandelring: d kommt aus core/wandelsturm.js sync() ----------
  reshape(d) {
    const w = this.world, { N } = w, S = (N - 1) / CH, m = 13, box = [Math.max(0, d.box[0] - m), Math.min(N - 1, d.box[1] + m), Math.max(0, d.box[2] - m), Math.min(N - 1, d.box[3] + m)]; groundColours(w, this.colours, box);
    for (const c of this.chunks) { if ((c.ci + 1) * S < box[0] || c.ci * S > box[1] || (c.cj + 1) * S < box[2] || c.cj * S > box[3]) continue;
      const A = c.g.attributes, hi = this.fillChunk(c.ci, c.cj, A.position.array, A.normal.array, A.color.array, ...box), ix = hi < -7 ? this.coarse : this.full; A.position.needsUpdate = A.normal.needsUpdate = A.color.needsUpdate = true; if (c.g.index !== ix) c.g.setIndex(ix); c.g.computeBoundingSphere(); }
    this.heightTexture.needsUpdate = true; this.regrow(d); const f = this.ctx.focus; if (d.jump || (f && Math.hypot(f.x, f.z) > w.core - 80)) this.regrass();
    const mc = mapCache.get(w); if (mc) mc.stale = (mc.stale || 0) + (d.hi - d.lo);
  }
  regrow(d) { // Bewuchs des Rings: alte Stücke weg, neue dazu, je Abschnitt eine Gruppe aus Fernmodellen
    const R = this.ring ||= new Map(), out = o => !d.live(o.slice);
    if (this.ringObjs?.length) { let any = false; for (const o of this.ringObjs) if (out(o)) { any = true; o.gone = true; this.dmg.delete(o.id); const l = this.grid.get(this.cellOf(o)), i = l?.indexOf(o) ?? -1; if (i >= 0) l.splice(i, 1); } if (any) { this.objs = this.objs.filter(o => o.slice === undefined || !out(o)); this.ringObjs = this.ringObjs.filter(o => !out(o)); } }
    for (const [key, L] of R) { L.list = L.list.filter(o => !out(o)); if (!L.list.length) { this.root.remove(L.m); L.m.dispose(); R.delete(key); } }
    const fresh = new Map(); for (const q of d.objects) { const o = { ...q }; this.dress(o); this.objs.push(o); (this.ringObjs ||= []).push(o); const k = this.cellOf(o); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(o); const s = Math.floor(o.slice / 20) + '|' + o.type; if (!fresh.has(s)) fresh.set(s, []); fresh.get(s).push(o); }
    for (const [key, add] of fresh) { const L = R.get(key); if (L) { this.root.remove(L.m); L.m.dispose(); } const list = (L?.list || []).concat(add), m = this.farMesh(key.split('|')[1], list); R.set(key, { m, list }); }
    this.dirtyNear = true;
  }
  cellOf(o) { return Math.floor(o.x / 8) * 4096 + Math.floor(o.z / 8); }
  farMesh(type, list) {
    const m = new THREE.InstancedMesh(this.models[type][0].far, type === 'tuempel' ? this.matPool : this.matFar, list.length); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
    list.forEach((o, i) => { if (!o.gone) setMat(m.instanceMatrix.array, i * 16, o.x, o.y0, o.z, o.rot, o.s, o.sy); else m.instanceMatrix.array.fill(0, i * 16, i * 16 + 15); m.instanceColor.array.set(o.tint, i * 3); o.far = m; o.fi = i; }); m.computeBoundingSphere(); m.receiveShadow = false; this.root.add(m); return m;
  }
  dress(o) { // Variante, Farbe und Maße aus der Kennung
    o.v = (hash2(7, o.id, 3) * models()[o.type].length) | 0; o.gone = false; o.berries = o.type === 'busch';
    const h1 = hash2(1, o.id, 1), h2 = hash2(2, o.id, 1), v = 0.82 + 0.34 * h1; o.tint = o.type === 'fels' ? [v, v, v] : [v * (0.92 + 0.22 * h2), v, v * (1.02 - 0.2 * h2)];
    const dry = this.world.dryAt(o.x, o.z), bog = this.world.moorAt(o.x, o.z); if (o.type === 'fels' && dry > 0.3) o.tint = [v * 1.65, v * 1.12, v * 0.72]; else if (bog > 0.4 && o.type !== 'tuempel') { const t = o.type === 'totholz' ? 0.55 : 0.8; o.tint = o.tint.map(x => x * t); } else if (o.type === 'felsturm' || o.type === 'gerippe') o.tint = [v, v, v];
    if (o.type === 'laubbaum' && h2 > 0.86) o.tint = [1.5 * v, 0.95 * v, 0.5 * v]; // einzelne herbstliche Bäume
    o.sy = o.s * (0.92 + 0.18 * h2); o.y0 = o.y - (o.type === 'fels' ? 0.12 * o.s : 0.04); if (o.type === 'tuempel') { o.sy = 1; o.y0 = o.y; } else if (o.type === 'gerippe') { const w = this.world, h = d => w.heightAt(o.x - Math.sin(o.rot) * d, o.z - Math.cos(o.rot) * d); o.y0 = Math.min(o.y, h(5), h(-5)) - 0.1; }
  }

  buildRivers() {
    const P = [], A = [], I = [];
    for (const { points: p } of this.world.rivers) {
      let v = 0; const o = P.length / 3, n = p.length;
      for (let i = 0; i < n; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, hw = Math.max(2.3, p[i][3] / 2 + 0.5) + 0.75, sl = clamp((a[1] - b[1]) / l * 3.2, 0, 1);
        if (i) v += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        const fade = Math.min(1, i / 3) * clamp((n - 1 - i) / 5, 0, 1), y = p[i][1] - (n - 1 - i < 2 ? 0.03 : 0);
        for (const s of [-1, 0, 1]) { P.push(p[i][0] - dz / l * hw * s, y, p[i][2] + dx / l * hw * s); A.push(s, v, sl, fade); }
        if (i < n - 1) for (const s of [0, 1]) { const k = o + i * 3 + s; I.push(k, k + 3, k + 1, k + 1, k + 3, k + 4); }
      }
    }
    if (!I.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.MeshPhongMaterial({ color: '#2f6f78', specular: '#9fb8bd', shininess: 60, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    m.onBeforeCompile = s => {
      s.uniforms.uT = this.U.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vR; uniform float uT; float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.35);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{ float sp=1.1+vR.z*2.2, a=vn(vec2(vR.x*4.5,vR.y*.28-uT*sp*.5)), b=vn(vec2(vR.x*11.+4.,vR.y*.7-uT*sp*.9)), f=a*.6+b*.4;
  float edge=smoothstep(.62,.95,abs(vR.x)+(b-.5)*.25), foam=smoothstep(.62-.26*vR.z,.86-.18*vR.z,f)*(.30+.70*vR.z)+edge*.30*smoothstep(.3,.6,f);
  diffuseColor.rgb=mix(diffuseColor.rgb*(.75+.5*a),vec3(.80,.88,.88),clamp(foam,0.,.9)); diffuseColor.a=vR.w*mix(.80,.96,clamp(foam,0.,1.)); }`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+.22*vec3(vn(vec2(vR.x*4.,vR.y*.9-uT*1.6))-.5,0.,vn(vec2(vR.x*4.+9.,vR.y*.9-uT*1.4))-.5));');
    };
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 1; this.root.add(mesh);
  }

  buildPier() {
    const w = this.world, p = w.pier, dx = p.x1 - p.x0, dz = p.z1 - p.z0, L = Math.hypot(dx, dz), b = new Build(hashString(w.seed) ^ 77), r = b.r, wood = hex('#8a7355'), old = hex('#a59a83'), dark = hex('#4d3d2d');
    // lokal: +x = Stegachse seewärts, y = Deck
    for (let x = 0.15; x < L; x += 0.33) b.box(x, -0.045 + (r() - 0.5) * 0.02, (r() - 0.5) * 0.1, 0.27 + r() * 0.03, 0.08, p.width + (r() - 0.5) * 0.18, mul(mix(wood, old, r()), 0.8 + r() * 0.25), (r() - 0.5) * 0.04);
    for (const s of [-1, 1]) {
      b.box(L / 2, -0.17, s * p.width * 0.36, L, 0.17, 0.16, dark);
      for (let x = 0.6, k = 0; x < L + 0.1; x += 3.1, k++) {
        const X = Math.min(x, L - 0.15), z = s * (p.width / 2 + 0.1), gx = p.x0 + dx / L * X - dz / L * z, gz = p.z0 + dz / L * X + dx / L * z, bot = Math.min(-0.6, w.heightAt(gx, gz) - p.y - 0.8), tall = k % 2 === 0 || X > L - 1, top = tall ? 0.85 + r() * 0.2 : 0.12, lean = (r() - 0.5) * 0.12;
        b.tube([{ x: X + lean, y: bot, z, r: 0.15 }, { x: X, y: 0, z, r: 0.135 }, { x: X, y: top, z, r: 0.12 }], 7, (t, i) => mul(t === 0 ? dark : mix(BARK2, old, 0.4), 0.75 + 0.1 * (i % 4)));
        if (tall) b.tube([{ x: X, y: top - 0.3, z, r: 0.165 }, { x: X, y: top - 0.14, z, r: 0.165 }], 7, (t, i) => mul(hex('#c2ab7c'), 0.8 + 0.1 * (i % 2))); // Tauwicklung
        if (s > 0 && X < L) b.box(X, -0.28, 0, 0.14, 0.14, p.width + 0.3, dark);
      }
    }
    const m = new THREE.Mesh(b.done(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.position.set(p.x0, p.y, p.z0); m.rotation.y = Math.atan2(-dz, dx); m.castShadow = m.receiveShadow = true; this.root.add(m);
  }

  plantMaterial(far, sway) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uNear,uFar; uniform vec2 uWind; uniform vec3 uFocus;').replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 ip=vec3(0.);
#ifdef USE_INSTANCING
ip=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
${far ? 'float fd=distance(ip.xz,uFocus.xz); transformed*=fd<uNear?0.:1.-smoothstep(uFar*.88,uFar,fd);' : ''}
${sway ? `{ float sw=${sway.toFixed(3)}*position.y*position.y*.012, ph=ip.x*.13+ip.z*.17; vec2 d=uWind*(.35+.65*sin(uT*1.15+ph)+.3*sin(uT*2.7+ph*2.+position.x))*sw;
  mat2 im=mat2(instanceMatrix[0].x,instanceMatrix[2].x,instanceMatrix[0].z,instanceMatrix[2].z); vec2 ld=im*d; transformed.xz+=vec2(ld.x,ld.y); }` : ''}
#endif`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=normalize(objectNormal+vec3(0.,.35,0.));');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); // Unterseiten nicht umdrehen: Laub wirkt durchleuchtet statt schwarz
    };
    m.customProgramCacheKey = () => 'pflanze' + far + sway; return m;
  }

  buildPlants() {
    const w = this.world, objs = this.objs = w.objects.map(o => ({ ...o })), grid = this.grid = new Map(), cs = 8; this.models = {}; this.near = [];
    this.matNear = this.plantMaterial(false, 1); this.matFar = this.plantMaterial(true, 0); this.matRock = this.plantMaterial(false, 0); this.matPool = poolMaterial(this.U);
    const MD = models(); for (const t in MD) this.models[t] = MD[t].map(([f, s]) => ({ near: f(s, false), far: f(s, true) }));
    const berryGeo = berries(5), span = w.half * 2 / CH, buckets = new Map();
    for (const o of objs) {
      this.dress(o); const k = Math.floor(o.x / cs) * 4096 + Math.floor(o.z / cs); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o);
      const ci = clamp(((o.x + w.half) / span) | 0, 0, CH - 1), cj = clamp(((o.z + w.half) / span) | 0, 0, CH - 1), b = (cj * CH + ci) + '|' + o.type; if (!buckets.has(b)) buckets.set(b, []); buckets.get(b).push(o);
    }
    for (const [key, list] of buckets) {
      const [c, type] = key.split('|'), m = this.farMesh(type, list); this.chunks[c].plants.push(m);
    }
    const cap = { fichte: 700, birke: 260, laubbaum: 260, totholz: 160, fels: 300, busch: 300, ...CAPS2 };
    for (const t in cap) this.models[t].forEach((g, v) => { const m = new THREE.InstancedMesh(g.near, t === 'fels' || FULL[t] ? this.matRock : this.matNear, cap[t]); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap[t] * 3), 3); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; this.root.add(m); g.mesh = m; g.cap = cap[t]; this.near.push(m); });
    this.berryMesh = new THREE.InstancedMesh(berryGeo, this.matRock, 300); this.berryMesh.frustumCulled = false; this.berryMesh.count = 0; this.root.add(this.berryMesh); this.stumpGeo = stump();
  }
  refreshNear(x, z) {
    this.U.uFocus.value.set(x, 0, z); this.nx = x; this.nz = z; this.dirtyNear = false; const R2 = this.q.near ** 2; for (const m of this.near) m.count = 0; const B = this.berryMesh; B.count = 0;
    for (const o of this.objs) {
      if (o.gone) continue; const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz >= R2) continue; const g = this.models[o.type][o.v], m = g.mesh; if (!m || m.count >= g.cap) continue;
      const i = m.count++; o.ni = i; setMat(m.instanceMatrix.array, i * 16, o.x, o.y0, o.z, o.rot, o.s, o.sy); m.instanceColor.array[i * 3] = o.tint[0]; m.instanceColor.array[i * 3 + 1] = o.tint[1]; m.instanceColor.array[i * 3 + 2] = o.tint[2];
      if (o.berries && B.count < 300) setMat(B.instanceMatrix.array, B.count++ * 16, o.x, o.y0, o.z, o.rot, o.s, o.sy);
    }
    for (const m of this.near) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; } B.visible = B.count > 0; B.instanceMatrix.needsUpdate = true;
  }

  buildTufts() {
    const w = this.world, q = this.q, C = this.colours, n = perlin(hashString(w.seed + '/gras')), info = [0, 0, 0, 0, 0, 0];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uGrass; uniform vec2 uWind; uniform vec3 uNow;').replace('#include <begin_vertex>', `#include <begin_vertex>
{ vec3 ip=instanceMatrix[3].xyz; float gd=distance(ip.xz,uNow.xz), ph=ip.x*.35+ip.z*.29; transformed*=1.-smoothstep(uGrass*.72,uGrass*.98,gd);
  vec2 d=uWind*(.25+.55*sin(uT*1.9-dot(ip.xz,uWind)*.5)+.25*sin(uT*4.3+ph*3.))*position.y*.42;
  vec2 aw=ip.xz-uNow.xz; d+=aw/(gd+.05)*(1.-smoothstep(.25,1.1,gd))*(1.-smoothstep(1.,2.5,abs(ip.y-uNow.y)))*position.y*.9;
  float is=length(instanceMatrix[0].xyz)+1e-5; mat2 im=mat2(instanceMatrix[0].x,instanceMatrix[2].x,instanceMatrix[0].z,instanceMatrix[2].z)/(is*is); transformed.xz+=im*d; }`)
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*vec3(0.,1.,0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    };
    const place = (sd, chance, size) => (i, j, s, M, o, K, c) => {
      const a = hash2(sd, i, j), b = hash2(sd + 1, i, j), x = (i + a) * s, z = (j + b) * s, h = w.heightAt(x, z), r = hash2(sd + 2, i, j); let sc = 0;
      if (h > 1.05) { const N3 = w.normalAt(x, z), k = clamp(Math.round((z + w.half) / w.cell), 0, w.N - 1) * w.N + clamp(Math.round((x + w.half) / w.cell), 0, w.N - 1); info[0] = N3[1]; info[1] = w.forest[k]; info[2] = k; info[3] = h; info[4] = w.dry[k]; info[5] = w.moor[k]; if (N3[1] > 0.83 && w.river[k] < 0.97 && r < chance(x, z, info)) { sc = size(hash2(sd + 3, i, j), x, z, info); const g = this.tint(sd, i, j, x, z, k, C); K[c] = g[0]; K[c + 1] = g[1]; K[c + 2] = g[2]; } }
      if (sc && (this.onPier(x, z, 0.3) || this.structures?.covers(x, z))) sc = 0; setMat(M, o, x, h - 0.03, z, a * 50, sc, sc * (0.8 + 0.5 * b));
    };
    const edge = h => smooth(1.05, 1.7, h) * (1 - smooth(42, 56, h)), FL = [hex('#f4f1e2'), hex('#e9c33f'), hex('#8f7fd0'), hex('#d9799b')], tmp = [0, 0, 0];
    this.tint = (sd, i, j, x, z, k, C) => {
      if (sd === 200) { if (w.moor[k] > 0.4) return FL[0]; const f = FL[clamp(((n(x / 26, z / 26) * 0.9 + 0.5) * 4 + (hash2(9, i, j) - 0.5) * 1.2) | 0, 0, 3)]; return f; }
      const v = 1.0 + 0.35 * hash2(sd + 5, i, j), y = hash2(sd + 6, i, j) * 0.25; tmp[0] = C[k * 3] * v * (1 + y); tmp[1] = C[k * 3 + 1] * v * 1.05; tmp[2] = C[k * 3 + 2] * v * (1 - y); if (sd === 300) { tmp[0] = 0.055 * v; tmp[1] = 0.115 * v; tmp[2] = 0.038 * v; } return tmp;
    };
    this.tufts = [
      new Tufts(this.root, grassTuft(), mat, q.grass, q.step, place(100, (x, z, f) => edge(f[3]) * lerp(0.97, 0.30, f[1]) * (1 - f[4] * (0.12 + 0.6 * smooth(0.1, 0.5, n(x / 11 + 9, z / 11)))) * (1 - 0.45 * f[5]), (r, x, z, f) => (0.46 + 0.5 * r + 0.3 * n(x / 14, z / 14)) * lerp(1, 0.75, f[1]) * (1 + 0.45 * f[4]))),
      new Tufts(this.root, flowerTuft(), mat, q.grass, 1.5, place(200, (x, z, f) => edge(f[3]) * (1 - f[1]) * (1 - f[4]) * (1 - 0.4 * f[5]) * (0.04 + 0.62 * smooth(0.05, 0.4, n(x / 17 + 60, z / 17))), r => 0.85 + r * 0.6)),
      new Tufts(this.root, fernTuft(), mat, q.grass, 1.55, place(300, (x, z, f) => edge(f[3]) * f[1] * smooth(-0.35, 0.25, n(x / 15, z / 15 + 30)) * 0.8, r => 0.75 + r * 0.7)),
      new Tufts(this.root, reedTuft(), mat, q.grass, 0.95, place(400, (x, z, f) => { if (f[5] < 0.3) return 0; const d = this.shore(x, z); return f[5] * (d < -2.2 ? 0 : d < 1.6 ? 0.75 * smooth(-0.5, 0.2, n(x / 9, z / 9 + 80)) : 0.05); }, r => 0.75 + r * 0.55)), // Schilf
    ];
  }

  buildRunes() {
    const w = this.world; this.runes = []; const halo = document.createElement('canvas'); halo.width = halo.height = 64; const hc = halo.getContext('2d'), gr = hc.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.8)'); gr.addColorStop(0.3, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); hc.fillStyle = gr; hc.fillRect(0, 0, 64, 64); this.haloTex = new THREE.CanvasTexture(halo);
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true); beamGeo.translate(0, 0.5, 0); const stoneMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    w.runes.forEach((r, idx) => {
      const b = new Build(900 + idx * 31 + hashString(r.name)), R = b.r, H = 4.3, lv = 8, m = 10, g1 = hex('#5f6566'), g2 = hex('#868a86'), moss = hex('#5c7336'), P = [], lean = (R() - 0.5) * 0.3;
      for (let k = 0; k <= lv; k++) for (let i = 0; i < m; i++) { // Superellipse, vorn (z+) glatt behauen
        const t = k / lv, a = (i + 0.5) / m * 6.2832, sq = p => Math.sign(p) * Math.abs(p) ** 0.55, wd = lerp(0.92, 0.6, t ** 1.4) * (1 - 0.32 * smooth(0.86, 1, t)), z = sq(Math.sin(a)) * lerp(0.42, 0.27, t), front = z > 0.1;
        P.push([sq(Math.cos(a)) * wd + lean * t + (R() - 0.5) * 0.09, -0.8 + t * (H + 0.8) + (k === lv ? Math.cos(a) * 0.32 : (R() - 0.5) * 0.14), front ? lerp(0.42, 0.27, t) : z + (R() - 0.5) * 0.12]);
      }
      const col = y => mul(mix(g1, g2, R()), 0.9 + R() * 0.15), top = [lean, H + 0.1, 0]; for (let k = 0; k < lv; k++) for (let i = 0; i < m; i++) { const A = P[k * m + i], B = P[k * m + (i + 1) % m], C = P[(k + 1) * m + (i + 1) % m], D = P[(k + 1) * m + i]; let c = col(); if (k < 3 && R() < 0.5) c = mix(c, moss, 0.6); b.tri(A, C, B, c); b.tri(A, D, C, mul(c, 0.96)); }
      for (let i = 0; i < m; i++) b.tri(P[lv * m + i], top, P[lv * m + (i + 1) % m], mix(g2, moss, 0.6));
      let best = 1e9, dir = 0; for (let a = 0; a < 16; a++) { let s = 0; for (const d of [15, 35, 70]) s += w.heightAt(r.x + Math.sin(a * 0.3927) * d, r.z + Math.cos(a * 0.3927) * d); if (s < best) { best = s; dir = a * 0.3927; } }
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + 0.4 + R() * 0.4, d = 2.6 + R() * 0.8, s = 0.2 + R() * 0.2; const wx = Math.cos(a) * d * Math.cos(dir) + Math.sin(a) * d * Math.sin(dir), wz = -Math.cos(a) * d * Math.sin(dir) + Math.sin(a) * d * Math.cos(dir); b.blob(Math.cos(a) * d, w.heightAt(r.x + wx, r.z + wz) - r.y + s * 0.3, Math.sin(a) * d, s, s * (0.9 + R()), s * 0.8, 0, 0.4, (n, q) => n > 0.6 ? moss : mul(mix(g1, g2, q), 0.95)); }
      const grp = new THREE.Group(); grp.position.set(r.x, r.y, r.z); grp.rotation.y = dir; // Schrift schaut talwärts zum Meer
      const stone = new THREE.Mesh(b.done(), stoneMat); stone.castShadow = stone.receiveShadow = true; grp.add(stone);
      const gp = [], stroke = (x0, y0, x1, y1, wd) => { const l = Math.hypot(x1 - x0, y1 - y0) || 1, ex = (x1 - x0) / l * wd * 0.6, ey = (y1 - y0) / l * wd * 0.6, nx = -(y1 - y0) / l * wd, ny = (x1 - x0) / l * wd, Z = y => lerp(0.42, 0.27, (y + 0.8) / (H + 0.8)) + 0.018, q = (x, y) => [x + lean * (y + 0.8) / (H + 0.8), y, Z(y)], a = q(x0 - ex + nx, y0 - ey + ny), c = q(x0 - ex - nx, y0 - ey - ny), d = q(x1 + ex - nx, y1 + ey - ny), e = q(x1 + ex + nx, y1 + ey + ny); gp.push(...a, ...c, ...d, ...a, ...d, ...e); };
      for (let k = 0; k < 4; k++) { const G = GLYPHS[(idx * 3 + k * 2 + (hashString(r.name) % 5)) % GLYPHS.length], cy = 3.35 - k * 0.76; for (const [x0, y0, x1, y1] of G) stroke(x0 * 0.3, cy + y0 * 0.27, x1 * 0.3, cy + y1 * 0.27, 0.027); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); const glyphMat = new THREE.MeshBasicMaterial({ color: COLD.clone(), side: THREE.DoubleSide }); grp.add(new THREE.Mesh(gg, glyphMat));
      const hm = new THREE.SpriteMaterial({ map: this.haloTex, color: COLD.clone(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }), sp = new THREE.Sprite(hm); sp.position.set(0, 2.2, 0.55); sp.scale.setScalar(4.2); grp.add(sp);
      const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: COLD.clone() }, uA: { value: 0.3 }, uT: this.U.uT, uD: { value: new THREE.Vector2(90, 300) } },
        vertexShader: 'varying vec2 vU; varying float vF; varying float vD; void main(){ vU=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vD=length(mv.xyz); vec3 n=normalize(normalMatrix*normal); vF=abs(dot(n,normalize(mv.xyz))); gl_Position=projectionMatrix*mv; }',
        fragmentShader: 'varying vec2 vU; varying float vF; varying float vD; uniform vec3 uC; uniform float uA,uT; uniform vec2 uD; void main(){ float y=vU.y; float a=pow(vF,1.6)*(1.-y)*(1.-y)*smoothstep(0.,.03,y)*(.86+.14*sin(y*60.-uT*1.6)); float f=(1.-smoothstep(uD.x,uD.y,vD))*mix(.22,1.,smoothstep(12.,110.,vD)); gl_FragColor=vec4(uC*a*uA*f,1.); }' }); // reicht etwas weiter als die Sicht, im Fernrohr bis zu den Nachbarinseln
      const beam = new THREE.Mesh(beamGeo, bm); beam.scale.set(1.5, 130, 1.5); beam.renderOrder = 5; grp.add(beam); this.root.add(grp);
      this.runes.push({ ...r, dir, active: false, k: 0, glyphMat, hm, bm, beam });
    });
  }

  onPier(x, z, pad = 0) { const a = this.pierAxis; if (!a) { const p = this.world.pier, dx = p.x1 - p.x0, dz = p.z1 - p.z0, l = Math.hypot(dx, dz), u = ((x - p.x0) * dx + (z - p.z0) * dz) / l, v = Math.abs((x - p.x0) * dz - (z - p.z0) * dx) / l; return u > -pad && u < l + pad && v < p.width / 2 + pad; } const u = (x - a.x) * a.dx + (z - a.z) * a.dz; return u > -0.1 - pad && u < a.l + 0.1 + pad && Math.abs((x - a.x) * a.dz - (z - a.z) * a.dx) < a.hw + pad; }
  groundAt(x, z) { const s = this.structures?.groundAt(x, z); if (s != null) return s; const h = this.world.heightAt(x, z); return h < this.world.pier.y && this.onPier(x, z) ? this.world.pier.y : h; }
  *around(x, z, r) { const c = 8; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const l = this.grid.get(i * 4096 + j); if (l) for (const o of l) if (!o.gone) yield o; } }
  poolsNear(x, z, r) { const l = []; for (const o of this.around(x, z, r)) if (o.type === 'tuempel' && Math.hypot(o.x - x, o.z - z) < r) l.push(o); return l; }
  shore(x, z) { let b = 99; for (const o of this.around(x, z, 12)) if (o.type === 'tuempel') b = Math.min(b, Math.hypot(o.x - x, o.z - z) - o.s + 1.4); return b; } // Abstand zum nächsten Tümpelufer, innen negativ
  poolAt(x, z) { if (this.world.moorAt(x, z) < 0.05) return -99; for (const o of this.around(x, z, 12)) if (o.type === 'tuempel' && Math.hypot(o.x - x, o.z - z) < o.s) return o.y; return -99; } // Wasserspiegel
  regrass() { for (const t of this.tufts) { t.ci.fill(1 << 30); t.kx = 1e9; } }
  collide(x, z, radius) {
    if (this.structures) [x, z] = this.structures.collide(x, z, radius);
    for (let p = 0; p < 2; p++) {
      const c = 8, r = radius + 3.2, i1 = Math.floor((x + r) / c), j1 = Math.floor((z + r) / c);
      for (let i = Math.floor((x - r) / c); i <= i1; i++) for (let j = Math.floor((z - r) / c); j <= j1; j++) { const l = this.grid.get(i * 4096 + j); if (l) for (const o of l) if (o.r && !o.gone) { const dx = x - o.x, dz = z - o.z, m = o.r + radius, d2 = dx * dx + dz * dz; if (d2 < m * m) { const d = Math.sqrt(d2) || 1e-3; x = o.x + dx / d * m; z = o.z + dz / d * m; } } }
      for (const o of this.runes) { const dx = x - o.x, dz = z - o.z, m = 0.95 + radius, d = Math.hypot(dx, dz) || 1e-3; if (d < m) { x = o.x + dx / d * m; z = o.z + dz / d * m; } }
    }
    return [x, z];
  }
  hitTree(x, z, dirx, dirz, range, power = 1) { // power: Schläge je Treffer, 0 = nur nachsehen
    let b = null, bd = 1e9; const dl = Math.hypot(dirx, dirz) || 1;
    for (const o of this.around(x, z, range + 1)) { if (!CHOP[o.type]) continue; const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz), e = d - o.r; if (e > range || e >= bd || (d > 0.3 && (dx * dirx + dz * dirz) / (d * dl) < 0.45)) continue; bd = e; b = o; }
    if (!b) return null; if (!power) return b; const n = (this.dmg.get(b.id) || 0) + power, dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) || 1; this.dmg.set(b.id, n); const felled = n >= 4; if (felled) this.fell(b, dx / d, dz / d); else this.shaking.push({ o: b, t: 0, dx: dx / d, dz: dz / d });
    return { type: b.type, felled, x: b.x - dx / d * b.r, y: b.y + 1.1, z: b.z - dz / d * b.r };
  }
  fell(o, dx, dz) {
    this.remove(o); const g = new THREE.Group(); g.position.set(o.x, o.y0 + 0.35, o.z); const m = new THREE.Mesh(this.models[o.type][o.v].near, this.matRock); m.scale.set(o.s, o.sy, o.s); m.rotation.y = o.rot; m.castShadow = true; g.add(m); this.root.add(g);
    const st = new THREE.Mesh(this.stumpGeo, this.matRock); st.position.set(o.x, o.y0, o.z); st.rotation.y = o.rot; st.scale.setScalar(o.s * (o.type === 'birke' ? 0.7 : 1.05)); st.castShadow = st.receiveShadow = true; this.root.add(st);
    const up = this.world.heightAt(o.x + dx * 5, o.z + dz * 5) - o.y, lim = Math.PI / 2 - Math.atan2(up, 5) - 0.12; this.falling.push({ g, ax: new THREE.Vector3(dz, 0, -dx), a: 0.03, v: 0.12, lim: clamp(lim, 0.5, 2.2), t: 0, o, dx, dz, hit: false });
  }
  remove(o) { o.gone = true; this.dirtyNear = true; if (o.far) { o.far.instanceMatrix.array.fill(0, o.fi * 16, o.fi * 16 + 15); o.far.instanceMatrix.needsUpdate = true; } }
  nearestInteract(x, z, range) {
    let b = null, bd = range; this.runes.forEach((r, i) => { if (r.active) return; const d = Math.hypot(r.x - x, r.z - z) - 0.95; if (d < bd) { bd = d; b = { kind: 'rune', index: i, label: `Runenstein „${r.name}“ erwecken`, x: r.x, y: r.y + 2, z: r.z }; } });
    for (const o of this.around(x, z, range)) if (o.berries) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; b = { kind: 'beeren', index: o.id, o, label: 'Beeren pflücken', x: o.x, y: o.y + 0.6, z: o.z }; } }
    return b;
  }
  take(it) { if (!it) return; if (it.kind === 'rune') this.runes[it.index].active = true; else { const o = it.o || this.objs.find(o => o.id === it.index); if (o) { o.berries = false; this.dirtyNear = true; } } }

  update(dt) {
    const ctx = this.ctx, f = ctx.focus || ctx.player?.pos || this.p, U = this.U; this.time += dt; U.uT.value = ctx.time ?? this.time; U.uNow.value.set(f.x, f.y ?? 0, f.z);
    if (ctx.wind) { const s = clamp(ctx.wind.speed / 10, 0.12, 1.7); U.uWind.value.set(Math.cos(ctx.wind.dir) * s, Math.sin(ctx.wind.dir) * s); }
    if (this.dirtyNear || this.nx === undefined || Math.hypot(f.x - this.nx, f.z - this.nz) > 9) this.refreshNear(f.x, f.z);
    for (const t of this.tufts) t.update(f.x, f.z);
    const far = this.q.far; for (const c of this.chunks) if (c.plants.length) { const v = Math.hypot(c.x - f.x, c.z - f.z) - c.r < far; for (const m of c.plants) m.visible = v; }
    for (let i = this.shaking.length - 1; i >= 0; i--) { // Schlag lässt den Baum zittern
      const s = this.shaking[i], o = s.o; s.t += dt; const m = this.models[o.type][o.v].mesh; if (o.gone || s.t > 0.45 || !(o.ni < m.count)) { this.shaking.splice(i, 1); if (!o.gone) this.dirtyNear = true; continue; }
      const k = o.ni * 16, A = m.instanceMatrix.array, w = Math.sin(s.t * 38) * 0.03 * (1 - s.t / 0.45); if (Math.abs(A[k + 12] - o.x) > 0.01 || Math.abs(A[k + 14] - o.z) > 0.01) continue; A[k + 4] = s.dx * w; A[k + 6] = s.dz * w; m.instanceMatrix.needsUpdate = true;
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const s = this.falling[i]; s.t += dt; if (s.a < s.lim || s.v < 0) { s.v += Math.sin(Math.max(0.05, s.a)) * 2.6 * dt; s.a += s.v * dt; }
      if (s.a >= s.lim) { if (!s.hit) { s.hit = true; for (const d of [2, 4, 6]) ctx.fx?.splinters?.(new THREE.Vector3(s.o.x + s.dx * d, this.world.heightAt(s.o.x + s.dx * d, s.o.z + s.dz * d) + 0.4, s.o.z + s.dz * d)); ctx.fx?.shake?.(0.25); ctx.audio?.play?.('baum', { x: s.o.x, z: s.o.z }); } s.a = s.lim; s.v = s.v > 0.35 ? -s.v * 0.22 : 0; }
      s.g.quaternion.setFromAxisAngle(s.ax, s.a); if (s.t > 7) { s.g.position.y -= dt * 0.5; if (s.t > 10) { this.root.remove(s.g); this.falling.splice(i, 1); } }
    }
    const day = ctx.day ?? 0.5, night = smooth(0.12, 0.3, Math.abs(day - 0.5)), fog = ctx.scene.fog;
    for (const r of this.runes) { r.k += ((r.active ? 1 : 0) - r.k) * Math.min(1, dt * 1.6); const p = 0.86 + 0.14 * Math.sin(U.uT.value * 1.7 + r.x); _c.copy(COLD).lerp(WARM, r.k); r.glyphMat.color.copy(_c).multiplyScalar((1.15 + 0.7 * r.k) * p); r.hm.color.copy(_c); r.hm.opacity = (0.22 + 0.2 * night + 0.2 * r.k) * p; r.bm.uniforms.uC.value.copy(_c); r.bm.uniforms.uA.value = 0.42 + 0.25 * r.k + 0.15 * night; r.bm.uniforms.uD.value.set(fog.near, fog.far * 1.5); }
  }
  dispose() { this.ctx.scene.remove(this.root); this.root.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) o.material.dispose(); }); this.heightTexture.dispose(); this.haloTex.dispose(); }
}

// ---------------------------------------------------------------- Seekarte
const mapCache = new WeakMap(), M = 1024;
function mapBase(world, layer) {
  let c = mapCache.get(world); if (!c || c.stale >= 5 || (c.stale && performance.now() - (c.used || 0) > 3000)) mapCache.set(world, c = {}); c.used = performance.now(); if (c[layer]) return c[layer]; // nach dem Wandelsturm neu zeichnen, die frische Naht liegt unter dem Sturmzeichen
  const { N, H } = world, cv = document.createElement('canvas'); cv.width = cv.height = M; const g = cv.getContext('2d'), im = g.createImageData(M, M), D = im.data, k = (N - 1) / M;
  const s = (A, u, v) => { const i = Math.min(u | 0, N - 2), j = Math.min(v | 0, N - 2), a = u - i, b = v - j, o = j * N + i; return (A[o] * (1 - a) + A[o + 1] * a) * (1 - b) + (A[o + N] * (1 - a) + A[o + N + 1] * a) * b; };
  const h = new Float32Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) h[j * M + i] = s(H, (i + 0.5) * k, (j + 0.5) * k);
  const rgb = x => [parseInt(x.slice(1, 3), 16), parseInt(x.slice(3, 5), 16), parseInt(x.slice(5, 7), 16)], ramp = (stops, t) => { t = clamp(t, 0, 1) * (stops.length - 1); const i = Math.min(t | 0, stops.length - 2); return mix(stops[i], stops[i + 1], t - i); };
  const HGT = ['#2c6b4a', '#7fae5a', '#e0cf7c', '#b9743f', '#8a4f3d', '#f4f2ee'].map(rgb), WET = ['#d9b36a', '#e9e2b0', '#74b7a1', '#2a6d9b', '#173a78'].map(rgb), SEA = ['#cfe0d6', '#a5c7c6', '#6b9fae', '#41748d'].map(rgb), PAPER = rgb('#e9dcb8'), WOOD = rgb('#8fa56c'), MEAD = rgb('#dccf94'), HIGH = rgb('#c7b490'), STEP = rgb('#e0a95a'), BOG = rgb('#8d8a86'), GR = rgb('#26303a');
  const chart = layer === 'karte', nz = perlin(4711); let fmax = 1; if (layer === 'fluss') for (const v of world.flow) if (v > fmax) fmax = v;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const o = j * M + i, y = h[o], u = (i + 0.5) * k, v = (j + 0.5) * k, e = i < M - 1 ? 1 : 0, f = j < M - 1 ? M : 0, sh = clamp(1 + ((h[o + e] - h[o - (i ? 1 : 0)]) + (h[o + f] - h[o - (j ? M : 0)])) * (chart ? 0.13 : 0.09), 0.55, 1.35); let c;
    if (y <= 0) {
      const d = -y; if (chart) { c = ramp(SEA, d < 2.5 ? 0 : d < 6 ? 0.3 : d < 13 ? 0.55 : d < 21 ? 0.78 : 1); for (const l of [2.5, 6, 13, 21]) if (Math.abs(d - l) < (l < 7 ? 0.11 : 0.06) * (1 + l * 0.05)) c = mul(c, 0.88); } else c = mix(GR, rgb('#101820'), clamp(d / 25, 0, 1));
      if (layer === 'hoehe') c = ramp(SEA, d / 28);
    } else if (chart) { const fo = s(world.forest, u, v); c = mix(mix(MEAD, HIGH, smooth(22, 55, y)), WOOD, smooth(0.35, 0.65, fo) * 0.85); c = mix(mix(c, STEP, smooth(0.35, 0.65, s(world.dry, u, v)) * 0.8), BOG, smooth(0.3, 0.6, s(world.moor, u, v)) * 0.85); c = mul(c, sh); }
    else if (layer === 'hoehe') c = mul(ramp(HGT, y / 95), sh);
    else if (layer === 'feuchte') c = mul(ramp(WET, s(world.moisture, u, v)), 0.6 + 0.4 * sh);
    else if (layer === 'fluss') { const q = Math.log(1 + world.flow[Math.round(v) * N + Math.round(u)]) / Math.log(1 + fmax); c = mul(ramp([rgb('#3a3f3a'), rgb('#4e6a66'), rgb('#3f9ec4'), rgb('#c9f3ff')], q), 0.6 + 0.4 * sh); }
    else c = mul(mix(mix(mix(rgb('#a9c257'), rgb('#1f6b4b'), s(world.forest, u, v)), rgb('#e39a3c'), s(world.dry, u, v)), rgb('#6d5a86'), s(world.moor, u, v)), 0.5 + 0.5 * sh);
    if (chart) { const p = 1 + nz(i / 5, j / 5) * 0.025 + nz(i / 90, j / 90) * 0.05; c = mul(c, p); const ed = Math.min(i, j, M - i, M - j), rd = Math.hypot(i - M / 2, j - M / 2) * 2 * world.half / M - (world.radius || 1e9); c = mix(PAPER, c, Math.min(smooth(14, 15, ed), smooth(3, 1, rd))); }
    const q = o * 4; D[q] = c[0]; D[q + 1] = c[1]; D[q + 2] = c[2]; D[q + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const P = (x, z) => [(x + world.half) / (2 * world.half) * M, (z + world.half) / (2 * world.half) * M];
  // Küstenlinie als Marching Squares: dunkle Tinte
  const line = (lv, wd, col) => { g.beginPath(); for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = H[j * N + i] - lv, b = H[j * N + i + 1] - lv, c2 = H[(j + 1) * N + i + 1] - lv, d = H[(j + 1) * N + i] - lv, m = (a > 0) + 2 * (b > 0) + 4 * (c2 > 0) + 8 * (d > 0); if (!m || m === 15) continue; const e = []; if (a > 0 !== b > 0) e.push([i + a / (a - b), j]); if (b > 0 !== c2 > 0) e.push([i + 1, j + b / (b - c2)]); if (c2 > 0 !== d > 0) e.push([i + d / (d - c2), j + 1]); if (d > 0 !== a > 0) e.push([i, j + a / (a - d)]); for (let q = 0; q + 1 < e.length; q += 2) { g.moveTo(e[q][0] / k, e[q][1] / k); g.lineTo(e[q + 1][0] / k, e[q + 1][1] / k); } } g.lineWidth = wd; g.strokeStyle = col; g.lineCap = 'round'; g.stroke(); };
  if (chart) { line(20, 0.7, 'rgba(90,65,40,.35)'); line(40, 0.7, 'rgba(90,65,40,.45)'); line(60, 0.7, 'rgba(90,65,40,.5)'); }
  if (layer !== 'fluss' || true) { g.lineCap = g.lineJoin = 'round'; for (const r of world.rivers) for (let i = 1; i < r.points.length; i++) { const a = P(r.points[i - 1][0], r.points[i - 1][2]), b = P(r.points[i][0], r.points[i][2]); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineWidth = 0.8 + r.points[i][3] * 0.34; g.strokeStyle = chart ? '#4d8398' : layer === 'fluss' ? '#e8fbff' : 'rgba(40,110,170,.75)'; g.stroke(); } }
  line(0, chart ? 2 : 1.4, chart ? '#3a2c20' : 'rgba(0,0,0,.6)');
  if (chart) {
    const r = rng(33); // Tannensymbole und Bergzacken in Tinte
    for (let j = 14; j < M; j += 13) for (let i = 14; i < M; i += 13) { const x = i + (r() - 0.5) * 9, y = j + (r() - 0.5) * 9, o = (y | 0) * M + (x | 0); if (h[o] > 48 && r() < 0.3) { g.beginPath(); g.moveTo(x - 7, y + 5); g.lineTo(x, y - 6); g.lineTo(x + 7, y + 5); g.moveTo(x, y - 6); g.lineTo(x + 2, y + 3); g.lineWidth = 1.1; g.strokeStyle = 'rgba(58,44,32,.75)'; g.stroke(); } else if (h[o] > 1.5 && s(world.moor, x * k, y * k) > 0.5 && r() < 0.75) { g.beginPath(); g.moveTo(x - 5, y + 2); g.lineTo(x + 5, y + 2); for (const a of [-2.5, 0, 2.5]) { g.moveTo(x + a, y + 1); g.lineTo(x + a * 1.3, y - 4); } g.lineWidth = 1; g.strokeStyle = 'rgba(48,58,62,.8)'; g.stroke(); } else if (h[o] > 2 && s(world.dry, x * k, y * k) > 0.6 && r() < 0.4) { g.beginPath(); for (const a of [-3, 0, 3]) { g.moveTo(x, y + 3); g.lineTo(x + a, y - 3); } g.lineWidth = 0.9; g.strokeStyle = 'rgba(122,74,28,.75)'; g.stroke(); } else if (h[o] > 3 && s(world.forest, x * k, y * k) > 0.6 && r() < 0.62) { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 3, y + 2.5); g.lineTo(x - 3, y + 2.5); g.closePath(); g.fillStyle = 'rgba(52,78,48,.8)'; g.fill(); } }
    g.strokeStyle = 'rgba(60,70,70,.13)'; g.lineWidth = 1; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * M / 8, 15); g.lineTo(i * M / 8, M - 15); g.moveTo(15, i * M / 8); g.lineTo(M - 15, i * M / 8); g.stroke(); }
    for (let i = 0; i < 32; i++) { g.fillStyle = i & 1 ? '#3a2c20' : '#e9dcb8'; const l = (M - 20) / 32; for (const [x, y, w, q] of [[10 + i * l, 8, l, 5], [10 + i * l, M - 13, l, 5], [8, 10 + i * l, 5, l], [M - 13, 10 + i * l, 5, l]]) g.fillRect(x, y, w, q); }
    g.strokeStyle = '#3a2c20'; g.lineWidth = 1.2; g.strokeRect(8, 8, M - 16, M - 16);
  }
  return c[layer] = cv;
}
export function drawMap(canvas, world, layer = 'karte', { player, boat, runes, windDir, fog } = {}) {
  const g = canvas.getContext('2d'), W = canvas.width, Hh = canvas.height, S = Math.min(W, Hh), ox = (W - S) / 2, oy = (Hh - S) / 2, u = S / 700; g.save(); g.clearRect(0, 0, W, Hh); g.imageSmoothingQuality = 'high'; g.drawImage(mapBase(world, layer), ox, oy, S, S);
  const P = (x, z) => [ox + (x + world.half) / (2 * world.half) * S, oy + (z + world.half) / (2 * world.half) * S], at = (x, z, a, f) => { g.save(); g.translate(...P(x, z)); g.rotate(a); g.scale(u, u); f(); g.restore(); };
  g.lineJoin = 'round';
  { const p = world.pier; g.beginPath(); g.moveTo(...P(p.x0, p.z0)); g.lineTo(...P(p.x1, p.z1)); g.lineWidth = 3 * u; g.strokeStyle = '#6d3f22'; g.stroke(); }
  if (fog) { const e = S * 14 / 1024; g.save(); g.beginPath(); g.rect(ox + e, oy + e, S - 2 * e, S - 2 * e); g.clip(); g.drawImage(fog, ox, oy, S, S); g.restore(); }
  for (const r of runes || world.runes) at(r.x, r.z, 0, () => { const on = r.active || r.found || r.taken; g.beginPath(); g.moveTo(0, -11); g.lineTo(6, 0); g.lineTo(0, 11); g.lineTo(-6, 0); g.closePath(); g.lineWidth = 5; g.strokeStyle = 'rgba(245,236,210,.9)'; g.stroke(); g.fillStyle = on ? '#e59a26' : '#1f8c9c'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#2a2018'; g.stroke(); });
  const bx = boat && (boat.pos ? { x: boat.pos[0], z: boat.pos[2], heading: typeof boat.heading === 'function' ? boat.heading() : boat.heading } : boat);
  if (bx) at(bx.x, bx.z, -(bx.heading || 0), () => { g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(7, -2, 4.5, 9); g.lineTo(-4.5, 9); g.quadraticCurveTo(-7, -2, 0, -11); g.closePath(); g.lineWidth = 4.5; g.strokeStyle = 'rgba(245,236,210,.9)'; g.stroke(); g.fillStyle = '#8c4a24'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#2a2018'; g.stroke(); });
  if (player) at(player.x, player.z, -(player.heading || 0), () => { g.beginPath(); g.moveTo(0, -10); g.lineTo(6.5, 7); g.lineTo(0, 3); g.lineTo(-6.5, 7); g.closePath(); g.lineWidth = 4.5; g.strokeStyle = '#fff6dc'; g.stroke(); g.fillStyle = '#b3261e'; g.fill(); });
  if (windDir != null) { g.save(); g.translate(ox + S - 62 * u, oy + 62 * u); g.scale(u, u); g.beginPath(); g.arc(0, 0, 32, 0, 7); g.fillStyle = 'rgba(240,229,197,.88)'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = '#3a2c20'; g.stroke(); for (let i = 0; i < 16; i++) { g.save(); g.rotate(i * Math.PI / 8); g.beginPath(); g.moveTo(0, -32); g.lineTo(0, i % 4 ? -29 : -25); g.stroke(); g.restore(); } g.fillStyle = '#b3261e'; g.beginPath(); g.moveTo(0, -31); g.lineTo(3.4, -24); g.lineTo(-3.4, -24); g.fill(); g.rotate(windDir); g.beginPath(); g.moveTo(21, 0); g.lineTo(8, -8); g.lineTo(10, -2.5); g.lineTo(-20, -2.5); g.lineTo(-20, 2.5); g.lineTo(10, 2.5); g.lineTo(8, 8); g.closePath(); g.fillStyle = '#2f6d86'; g.fill(); g.strokeStyle = '#1d3540'; g.stroke(); g.restore(); }
  g.restore();
}
