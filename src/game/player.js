// Spielfigur: Steuerung, Kampf, Kamera, Modell und prozedurale Animation.
// Abbruchregeln: Rolle bricht Block, Erholung und die erste Hälfte des Ausholens ab. Block bricht nur die Erholung ab. Aktive Frames sind nie abbrechbar.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import data from '../data/combat.json';
import { Defender, attackPhase, sweepHit, wrapAngle } from '../core/combat.js';
import { clamp, lerp, smooth } from '../core/noise.js';
import { Trail } from './fx.js';
import { weaponStats } from '../core/gear.js'; import { TRAIL, swingKeys } from './weapons.js';
import { NP, basisQuat, pose, blend } from './rigmath.js'; import { stride, footPath, bodyGait, leapPose, steadyLong } from './gait.js';
import { design as figur, hueterKopf, hueterFell, hueterSchild } from './figuren.js';
import { Wurf } from './wurf.js'; import { evadeSpec, evadeSpeed, rollSpin, rollPose, groundRoll, stepPose, stepFoot } from './evade.js'; import { Inertia } from './inertia.js'; import { sampleCurve } from './rigmath.js'; import { Clash } from './clash.js'; import { BAU, Cape, Impact, Ragdoll } from './ragdoll.js';
export { basisQuat, pose, blend };
const C = data.player, R = C.response, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

// ---------------------------------------------------------------- Rig-Helfer (auch für enemies.js)
const _m4 = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _s1 = V(), _p1 = V();
// parts: [Geometrie, Farbe, [x,y,z], [rx,ry,rz], Skalierung|[sx,sy,sz]] -> eine flach schattierte Geometrie mit Eckfarben
export function bake(parts, jitter = 0.06, seed = 1) {
  let r = seed * 7919 % 233280; const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const c = new THREE.Color(), out = parts.map(([g, col, p = [0, 0, 0], rot = [0, 0, 0], s = 1]) => {
    let h = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(h.attributes)) if (k !== 'position') h.deleteAttribute(k);
    const sc = Array.isArray(s) ? s : [s, s, s]; h.applyMatrix4(_m4.compose(_p1.fromArray(p), _q.setFromEuler(_e.set(...rot)), _s1.fromArray(sc)));
    if (sc[0] * sc[1] * sc[2] < 0) { const a = h.attributes.position; for (let i = 0; i < a.count; i += 3) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i); a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z); } }
    const n = h.attributes.position.count, C3 = new Float32Array(n * 3), pos = h.attributes.position;
    for (let i = 0; i < n; i += 3) { if (typeof col === 'function') c.set(col((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3)); else c.set(col); const j = 1 + (rand() - 0.5) * 2 * jitter; for (let k = 0; k < 3; k++) { C3[(i + k) * 3] = c.r * j; C3[(i + k) * 3 + 1] = c.g * j; C3[(i + k) * 3 + 2] = c.b * j; } }
    h.setAttribute('color', new THREE.BufferAttribute(C3, 3)); return h;
  });
  const m = mergeGeometries(out); m.computeVertexNormals(); return m;
}
export const cyl = (r1, r2, h, n = 8) => new THREE.CylinderGeometry(r1, r2, h, n);
export const ball = (r, n = 1) => new THREE.IcosahedronGeometry(r, n);
export const limb = (r1, r2, len, n = 7) => { const g = cyl(r1, r2, len, n); g.translate(0, -len / 2, 0); return g; };
const _d = V(), _k = V(), _x = V(), _y = V(), _z = V(), _pl = V();
// Zwei-Knochen-IK. target relativ zum Gelenk (Elternraum), pole = Richtung, in die Knie/Ellbogen zeigt. Knochen laufen entlang -y.
export function ik2(up, low, l1, l2, target, pole) {
  let d = target.length(); _d.copy(target).multiplyScalar(1 / (d || 1)); d = clamp(d, Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002);
  const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _pl.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize(); _k.copy(_d).multiplyScalar(ca).addScaledVector(_pl, sa); // Richtung Oberknochen
  _x.crossVectors(_d, _pl).normalize(); _y.copy(_k).negate(); _z.crossVectors(_x, _y); up.quaternion.setFromRotationMatrix(_m4.makeBasis(_x, _y, _z));
  low.rotation.x = -(Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1)));
}
// ---------------------------------------------------------------- Posen als flache Zahlenreihe
// 0-5 Becken (xyz, rx ry rz) · 6-8 Brust · 9-10 Kopf · 11-13 rechte Hand, 14-17 Axt · 18-20 linke Hand, 21-24 Schild · 25-27 Fuß L, 28-30 Fuß R (Beckenraum)
// Schlüsselbilder [Zeit 0..3, Pose]: 0-1 Ausholen, 1-2 aktiv, 2-3 Erholung
export function sampleKeys(o, keys, t) {
  let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const [a, A] = keys[i], [b, B, ez] = keys[i + 1]; let u = clamp((t - a) / (b - a), 0, 1); u = ez === 'lin' ? u : ez === 'aus' ? 1 - (1 - u) ** 2 : u * u * (3 - 2 * u);
  o.set(A); return blend(o, B, u);
}

const REST = pose({});
const SH = { L: [-0.2, 0.2, -0.3], s: [[0.1, 1, 0.1], [-0.55, 0, -1]] }; // Schild beim Schlagen vor der Brust
const AIR = pose({ p: [0, 0.92, 0, -0.08, 0, 0], c: [-0.1, 0, 0], h: [0.1, 0], R: [0.46, 0.34, -0.12], a: [[0.3, 0.6, -0.8], [0, -0.7, -0.7]], L: [-0.47, 0.34, -0.1], s: [[0, 1, 0], [-1, -0.2, -0.3]], fl: [-0.11, -0.62, -0.2], fr: [0.11, -0.76, 0.16] });
const FALL = pose({ p: [0, 0.92, 0, -0.05, 0, 0], c: [-0.16, 0, 0], h: [-0.1, 0], R: [0.52, 0.55, 0.02], a: [[0.5, 0.8, -0.3], [0, -0.3, -1]], L: [-0.53, 0.52, 0.02], s: [[0, 1, 0], [-1, -0.4, 0]], fl: [-0.13, -0.74, -0.1], fr: [0.13, -0.68, 0.12] });
const BLOCK = pose({ p: [0, 0.875, 0.02, -0.03, -0.18, 0], c: [-0.12, -0.12, 0], h: [0.1, 0.24], R: [0.38, 0.16, 0.06], a: [[0.25, 1, 0.12], [-0.1, 0, -1]], L: [-0.03, 0.3, -0.4], s: [[0.04, 1, 0.1], [0.18, 0.02, -1]] });
const PARRY = pose({ p: [0, 0.88, -0.05, -0.1, -0.42, 0], c: [-0.1, -0.38, 0.05], h: [0.05, 0.6], R: [0.42, 0.24, 0.12], a: [[0.4, 1, 0.3], [0, 0.2, -1]], L: [-0.1, 0.46, -0.5], s: [[-0.35, 1, 0.1], [-0.35, 0.25, -1]] });
const GUARDHIT = pose({ p: [0, 0.82, 0.1, 0.05, -0.2, 0], c: [0.12, -0.12, 0], h: [-0.1, 0.24], R: [0.38, 0.1, 0.1], a: [[0.3, 1, 0.3], [0, 0, -1]], L: [-0.05, 0.27, -0.24], s: [[0.1, 1, -0.15], [0.15, 0.25, -1]] });
const HURT = pose({ p: [0, 0.87, 0.1, 0.12, 0.2, 0], c: [0.24, 0.28, 0.12], h: [-0.35, -0.2], R: [0.46, 0.1, -0.02], a: [[0.5, -0.2, -0.8], [0, -1, 0]], L: [-0.4, 0.2, -0.2], s: [[0, 1, 0.3], [-1, 0.2, -0.3]] });
const BROKEN = pose({ p: [0, 0.68, 0.08, -0.25, 0.1, 0], c: [-0.5, 0.1, 0.1], h: [-0.35, 0.1], R: [0.34, -0.1, -0.22], a: [[0.3, -0.75, -0.6], [0, -0.6, 0.8]], L: [-0.36, -0.08, -0.16], s: [[-0.3, 1, -0.5], [-0.8, -0.4, -0.4]] });
const EAT = [0.04, 0.53, -0.24]; // rechte Hand am Mund
const TREAD = pose({ p: [0, 0.98, 0, -0.22, 0, 0], c: [0.02, 0, 0], h: [0.22, 0], R: [0.46, 0.22, -0.26], L: [-0.46, 0.22, -0.26], fl: [-0.17, -0.7, -0.1], fr: [0.17, -0.7, -0.1] });
const SWIM = pose({ p: [0, 1.2, 0, -1.22, 0, 0], c: [0.12, 0, 0], h: [0.85, 0], R: [0.1, 0.9, -0.1], L: [-0.1, 0.9, -0.1], fl: [-0.12, -0.84, 0.03], fr: [0.12, -0.84, 0.03] });
const SIT = pose({ p: [0, 0.13, 0, 0.06, 0, 0], c: [-0.06, 0.05, 0], h: [0, 0], R: [0.33, 0.05, 0.14], L: [-0.14, 0.2, -0.38], fl: [-0.15, -0.55, -0.4], fr: [0.15, -0.55, -0.36] });
const ROW = pose({ p: [0, 0.13, 0, 0, 0, 0], c: [-0.1, 0, 0], h: [0.05, 0], R: [0.22, 0.2, -0.45], L: [-0.22, 0.2, -0.45], fl: [-0.15, -0.53, -0.44], fr: [0.15, -0.53, -0.44] });
const DEAD = pose({ p: [0, 0.15, 0.25, 1.5, 0.12, 0.1], c: [0.05, 0.12, 0], h: [0.1, 0.5], R: [0.62, 0.3, -0.02], a: [[0.9, 0.5, 0.1], [0.2, -1, 0]], L: [-0.58, 0.1, 0.0], s: [[0, 1, 0], [-0.2, 0, -1]], fl: [-0.2, -0.82, 0.02], fr: [0.16, -0.78, -0.12] });
const st = (o) => pose({ ...SH, ...o });
const SWINGS = [[ // 1: von rechts nach links
  [0, st({ p: [0, 0.89, 0.03, 0, -0.35, 0], c: [0, -0.35, 0], h: [0.05, 0.5], R: [0.45, 0.42, 0.1], a: [[0.5, 0.9, 0.35], [0.4, 0, -1]] })],
  [0.85, st({ p: [0, 0.87, 0.06, 0, -0.5, 0], c: [0.03, -0.62, 0.05], h: [0.02, 0.95], R: [0.46, 0.5, 0.2], a: [[0.55, 0.55, 0.8], [0.85, 0, -0.55]] })],
  [1.42, st({ p: [0, 0.8, -0.06, -0.08, 0, 0], c: [-0.14, 0.02, 0], h: [0.12, 0], R: [0.16, 0.36, -0.55], a: [[0.1, 0.02, -1], [-1, -0.12, 0]], L: [-0.36, 0.2, -0.12], s: [[0.1, 1, 0.1], [-1, 0, -0.3]] }), 'lin'],
  [2, st({ p: [0, 0.8, -0.08, -0.08, 0.35, 0], c: [-0.14, 0.6, -0.04], h: [0.1, -0.75], R: [-0.16, 0.26, -0.5], a: [[-0.9, -0.12, -0.5], [-0.4, -0.2, 0.9]], L: [-0.42, 0.16, 0.05], s: [[0, 1, 0.1], [-1, 0, 0]] }), 'aus'],
  [2.35, st({ p: [0, 0.86, -0.06, -0.06, 0.38, 0], c: [-0.12, 0.68, -0.04], h: [0.08, -0.85], R: [-0.24, 0.24, -0.4], a: [[-0.9, -0.1, 0.1], [0, -0.3, 1]], L: [-0.42, 0.14, 0.05], s: [[0, 1, 0.1], [-1, 0, 0]] })],
  [3, st({ p: [0, 0.92, 0, 0, 0, 0], R: [0.3, 0.08, -0.2], a: [[0, 0.1, -1], [0, -1, 0]] })]],
[ // 2: Rückhand von links nach rechts
  [0, st({ p: [0, 0.88, 0, -0.04, 0.3, 0], c: [-0.08, 0.45, 0], h: [0.05, -0.6], R: [-0.12, 0.34, -0.42], a: [[-0.8, 0.4, -0.3], [0.2, 0, 1]], L: [-0.4, 0.1, 0.02], s: [[0, 1, 0.1], [-1, 0, 0]] })],
  [0.85, st({ p: [0, 0.86, 0.03, -0.02, 0.4, 0], c: [-0.05, 0.72, 0.05], h: [0.02, -0.95], R: [-0.24, 0.42, -0.34], a: [[-0.7, 0.45, 0.7], [-0.8, 0, -0.7]], L: [-0.42, 0.06, 0.06], s: [[0, 1, 0.1], [-1, 0, 0]] })],
  [1.45, st({ p: [0, 0.8, -0.06, -0.08, 0, 0], c: [-0.14, -0.05, 0], h: [0.12, 0], R: [0.2, 0.36, -0.54], a: [[0.05, 0.02, -1], [1, -0.1, 0]], L: [-0.38, 0.12, -0.05], s: [[0, 1, 0.1], [-1, 0, -0.2]] }), 'lin'],
  [2, st({ p: [0, 0.8, -0.05, -0.05, -0.35, 0], c: [-0.08, -0.6, 0.05], h: [0.08, 0.8], R: [0.6, 0.36, -0.2], a: [[0.95, 0.1, -0.3], [0.3, -0.1, 1]] }), 'aus'],
  [2.35, st({ p: [0, 0.87, -0.03, -0.04, -0.36, 0], c: [-0.05, -0.66, 0.05], h: [0.06, 0.85], R: [0.6, 0.36, -0.05], a: [[0.9, 0.25, 0.4], [-0.2, 0, 1]] })],
  [3, st({ p: [0, 0.92, 0, 0, 0, 0], R: [0.3, 0.08, -0.2], a: [[0, 0.1, -1], [0, -1, 0]] })]],
[ // 3: Überkopf
  [0, st({ p: [0, 0.91, 0.02, 0.02, -0.2, 0], c: [0.05, -0.2, 0], h: [0.1, 0.3], R: [0.36, 0.62, -0.05], a: [[0.15, 1, 0.3], [0, 0.3, -1]] })],
  [0.85, st({ p: [0, 0.92, 0.07, 0.1, -0.16, 0], c: [0.22, -0.24, 0], h: [-0.02, 0.3], R: [0.16, 0.9, 0.08], a: [[-0.05, 0.35, 0.95], [0, 1, -0.3]], L: [-0.3, 0.35, -0.3] })],
  [1.5, st({ p: [0, 0.8, -0.08, -0.14, 0, 0], c: [-0.26, 0, 0], h: [0.2, 0], R: [0.06, 0.52, -0.5], a: [[0, 0.35, -1], [0, -1, -0.35]], L: [-0.36, 0.14, -0.1], s: [[0, 1, 0.1], [-1, 0, -0.2]] }), 'lin'],
  [2, st({ p: [0, 0.7, -0.12, -0.22, 0.12, 0], c: [-0.46, 0.12, 0], h: [0.38, 0], R: [0.03, 0.12, -0.5], a: [[0, -0.55, -0.85], [0, -0.85, 0.55]], L: [-0.42, 0.08, 0.05], s: [[0, 1, -0.3], [-1, 0, 0]] }), 'aus'],
  [2.4, st({ p: [0, 0.7, -0.12, -0.22, 0.12, 0], c: [-0.48, 0.12, 0], h: [0.38, 0], R: [0.03, 0.08, -0.47], a: [[0, -0.6, -0.8], [0, -0.8, 0.6]], L: [-0.42, 0.08, 0.05], s: [[0, 1, -0.3], [-1, 0, 0]] })],
  [3, st({ p: [0, 0.92, 0, 0, 0, 0], R: [0.3, 0.08, -0.2], a: [[0, 0.1, -1], [0, -1, 0]] })]]];

// ---------------------------------------------------------------- Modell
const COLORS = { tunika: 0x3d5c6b, saum: 0xc08a3e, hose: 0x4b4238, wickel: 0x9c8a6c, stiefel: 0x4a3222, leder: 0x6b452a, haut: 0xd9a27c, haar: 0x9a4a22, haar2: 0xb35a28, fell: 0x6e6258, fell2: 0x8d8072, umhang: 0x9a3a2c, eisen: 0x8b949a, holz: 0x7a5230, messing: 0xc79a4b };
const THIGH = 0.43, SHIN = 0.42, ARM = 0.29, FORE = 0.27, ANKLE = 0.085;
function shieldTexture(paint) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#d8c7a0'; g.fillRect(0, 0, 256, 256);
  if (paint) paint(g); else { g.translate(128, 128); // Wirbel aus vier Armen auf Kalkgrund
  for (let k = 0; k < 4; k++) { g.save(); g.rotate(k * Math.PI / 2); g.beginPath(); g.moveTo(0, 0); for (let i = 0; i <= 20; i++) { const r = i / 20 * 130, a = i / 20 * 1.15; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } for (let i = 20; i >= 0; i--) { const r = i / 20 * 130, a = i / 20 * 1.15 + 0.78; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fillStyle = k % 2 ? '#2f5a68' : '#8e3527'; g.fill(); g.restore(); } }
  g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = 'rgba(40,24,12,.55)'; g.lineWidth = 3; for (let x = 36; x < 256; x += 37) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 1.5, 256); g.stroke(); }
  for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < 0.6 ? 'rgba(50,32,18,.16)' : 'rgba(240,225,190,.14)'; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 6 + Math.random() * 26); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function buildWanderer(look = {}) { // look: Nummer des Designs (figuren.js) oder { design: Nummer, tunika: Farbe, ... }
  const F = figur(typeof look === 'number' ? look : look?.design), COL = { ...COLORS, ...F.farben, ...Object(look) }, B = F.bau, hueter = F.name === 'Hüter';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 });
  const grp = (par, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; }, mesh = (par, parts, m = mat, j) => { const o = new THREE.Mesh(bake(parts, j, parts.length), m); o.castShadow = true; o.receiveShadow = true; par.add(o); return o; };
  const root = new THREE.Group(), spin = grp(root, 0, 0, 0), pelvis = grp(spin, 0, 0.9, 0), chest = grp(pelvis, 0, 0.1, 0), head = grp(chest, 0, 0.52, -0.01);
  mesh(pelvis, [[cyl(0.165, 0.175, 0.2, 10), COL.tunika, [0, 0.02, 0], [0, 0, 0], [B, 1, 0.78 * B]], [cyl(0.176, 0.18, 0.055, 10), COL.leder, [0, 0.085, 0], [0, 0, 0], [B, 1, 0.8 * B]], [new THREE.BoxGeometry(0.06, 0.06, 0.02), COL.messing, [0, 0.085, -0.148 * B]], [new THREE.BoxGeometry(0.1, 0.1, 0.06), COL.leder, [0.165 * B, 0.02, 0.02], [0, 1.4, 0]], [new THREE.BoxGeometry(0.105, 0.04, 0.066), 0x54341f, [0.167 * B, 0.06, 0.02], [0, 1.4, 0]], [cyl(0.018, 0.03, 0.16, 6), 0x3a2a1e, [-0.165 * B, 0, 0.03], [0.25, 0, 0]]]);
  const flap = (a0) => { const g = grp(pelvis, 0, 0.04, 0), f = (r1, r2, y, h) => { const q = new THREE.CylinderGeometry(r1, r2, h, 7, 1, true, a0, Math.PI); q.translate(0, y, 0); return q; }; const m = mesh(g, [[f(0.176, 0.235, -0.13, 0.26), COL.tunika, [0, 0, 0], [0, 0, 0], [B, 1, 0.84 * B]], [f(0.236, 0.248, -0.28, 0.045), COL.saum, [0, 0, 0], [0, 0, 0], [B, 1, 0.84 * B]]]); m.material = mat.clone(); m.material.side = THREE.DoubleSide; return g; };
  const flapB = flap(-Math.PI / 2), flapF = flap(Math.PI / 2);
  // Brust
  mesh(chest, [[cyl(0.2, 0.16, 0.3, 10), COL.tunika, [0, 0.13, 0], [0, 0, 0], [B, 1, 0.72 * B]], [cyl(0.13, 0.202, 0.17, 10), COL.tunika, [0, 0.36, 0], [0, 0, 0], [1.05 * B, 1, 0.74 * B]], [cyl(0.055, 0.07, 0.14, 8), COL.haut, [0, 0.47, -0.005]], [cyl(0.085, 0.105, 0.04, 9), COL.saum, [0, 0.445, -0.005], [0.1, 0, 0], [1, 1, 0.9]],
    [new THREE.BoxGeometry(0.05, 0.52, 0.02), COL.leder, [0.0, 0.2, -0.151 * B], [-0.02, 0, 0.62]], [cyl(0.026, 0.026, 0.02, 8), COL.messing, [-0.13, 0.36, -0.135], [1.35, 0, 0]]]);
  if (hueter) hueterFell(chest, mesh, mat, COL); else { const f = []; for (let i = 0; i < 17; i++) { const a = -2.35 + i / 16 * 4.7, r = 0.205 + (i % 2) * 0.02; f.push([new THREE.ConeGeometry(0.075, 0.17, 5), i % 3 ? COL.fell : COL.fell2, [Math.sin(a) * r, 0.385 - 0.035 * (i % 2), Math.cos(a) * r * 0.7 + 0.01], [Math.cos(a) * -2.35, 0, Math.sin(a) * 2.35]], [ball(0.066, 0), i % 2 ? COL.fell2 : COL.fell, [Math.sin(a) * 0.145, 0.43, Math.cos(a) * 0.115 + 0.01], [i, i, 0]]); } mesh(chest, f, mat, 0.12); }
  // Kopf
  mesh(head, [[ball(0.118, 2), COL.haut, [0, 0.12, 0], [0, 0, 0], [0.88, 1.06, 0.94]], [ball(0.075, 1), COL.haut, [0, 0.052, -0.045], [0, 0, 0], [0.9, 0.72, 0.85]], [new THREE.ConeGeometry(0.022, 0.06, 4), 0xcf9570, [0, 0.112, -0.118], [0.35, 0.78, 0]], [ball(0.015, 1), 0x1d2a30, [0.042, 0.135, -0.101]], [ball(0.015, 1), 0x1d2a30, [-0.042, 0.135, -0.101]], [new THREE.BoxGeometry(0.045, 0.012, 0.016), COL.haar, [0.043, 0.163, -0.103], [0, -0.35, -0.1]], [new THREE.BoxGeometry(0.045, 0.012, 0.016), COL.haar, [-0.043, 0.163, -0.103], [0, 0.35, 0.1]], [new THREE.BoxGeometry(0.045, 0.008, 0.01), 0xa9654f, [0, 0.07, -0.106]], [ball(0.026, 0), COL.haut, [0.104, 0.12, 0.005], [0, 0, 0], [0.5, 1, 0.8]], [ball(0.026, 0), COL.haut, [-0.104, 0.12, 0.005], [0, 0, 0], [0.5, 1, 0.8]]], mat, 0.025);
  if (!hueter) { const h = [[ball(0.121, 2), COL.haar, [0, 0.147, 0.022], [0, 0, 0], [0.93, 1.02, 0.95]], [cyl(0.122, 0.12, 0.02, 12), COL.leder, [0, 0.172, -0.004], [0.2, 0, 0], [0.93, 1, 0.99]], [cyl(0.017, 0.017, 0.014, 6), COL.messing, [0, 0.194, -0.122], [1.45, 0, 0]]];
    const lock = (pts, r, c) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), 6, 1, 5), q = g.attributes.position, cv = g.parameters.path, m = V(), v = V(); for (let i = 0; i <= 6; i++) { cv.getPointAt(i / 6, m); const k = r * (0.45 + 0.85 * Math.sin(Math.PI * (0.18 + 0.72 * i / 6))); for (let j = 0; j <= 5; j++) { v.fromBufferAttribute(q, i * 6 + j).sub(m).multiplyScalar(k).add(m); q.setXYZ(i * 6 + j, v.x, v.y, v.z); } } h.push([g, c]); }; // Strähnen von der Stirn nach hinten zum Zopf
    for (let i = 0; i < 9; i++) { const u = (i - 4) / 4, x = u * 0.1, e = 1 - u * u * 0.55; lock([[x * 0.75, 0.2 + 0.018 * e, -0.103 * Math.sqrt(1 - u * u * 0.6)], [x * 1.0, 0.218 + 0.03 * e, -0.03], [x * 1.08, 0.17 + 0.055 * e, 0.08], [x * 0.75, 0.13 + 0.02 * e, 0.128], [x * 0.25, 0.075, 0.118]], 0.026, i % 2 ? COL.haar : COL.haar2); }
    for (const s of [-1, 1]) lock([[s * 0.09, 0.19, -0.05], [s * 0.112, 0.15, 0.0], [s * 0.1, 0.1, 0.06], [s * 0.04, 0.06, 0.105]], 0.027, COL.haar);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) h.push([ball(0.027 - i * 0.003, 0), i % 2 ? COL.haar : COL.haar2, [s * (0.1 - i * 0.002), 0.09 - i * 0.042, -0.048 - i * 0.004], [i, s, 0]]); h.push([cyl(0.014, 0.014, 0.018, 6), COL.messing, [0.092, -0.07, -0.063]], [cyl(0.014, 0.014, 0.018, 6), COL.messing, [-0.092, -0.07, -0.063]]); mesh(head, h, mat, 0.1); }
  const braid = grp(head, 0, 0.08, 0.11), bart = hueter ? hueterKopf(head, mesh, mat, metal, COL) : null; if (!hueter) { const b = []; for (let i = 0; i < 7; i++) b.push([ball(0.044 - i * 0.004, 0), i % 2 ? COL.haar : COL.haar2, [i % 2 ? 0.01 : -0.01, -0.03 - i * 0.052, 0.01], [i, i * 2, 0], [1, 1.15, 0.8]]); b.push([cyl(0.022, 0.022, 0.026, 6), COL.messing, [0, -0.36, 0.01]], [new THREE.ConeGeometry(0.02, 0.06, 5), COL.haar2, [0, -0.4, 0.01], [Math.PI, 0, 0]]); mesh(braid, b, mat, 0.1); }
  const arm = s => { const up = grp(chest, s * F.schulter, 0.37, 0), low = grp(up, 0, -ARM, 0), hand = grp(low, 0, -FORE, 0); low.rotation.order = 'XYZ';
    mesh(up, [[limb(0.074 * B, 0.056 * B, ARM + 0.02, 8), COL.tunika], [ball(0.08 * B, 1), COL.tunika, [0, -0.01, 0]], [cyl(0.062 * B, 0.064 * B, 0.03, 8), COL.saum, [0, -ARM + 0.015, 0]]]);
    mesh(low, [[ball(0.05, 1), COL.hose], [limb(0.047 * B, 0.036 * B, FORE - 0.02, 8), COL.hose], [cyl(0.052 * B, 0.042 * B, 0.15, 8), COL.leder, [0, -0.145, 0]], [cyl(0.054 * B, 0.054 * B, 0.014, 8), 0x3f2a1a, [0, -0.085, 0]], [cyl(0.047 * B, 0.047 * B, 0.014, 8), 0x3f2a1a, [0, -0.2, 0]]]);
    mesh(hand, [[ball(0.046, 1), COL.haut, [0, 0, 0], [0, 0, 0], [0.85, 1, 1.05]], [cyl(0.014, 0.014, 0.05, 5), COL.haut, [s * -0.025, 0.02, -0.03], [1, 0, 0]]], mat, 0.03); return { up, low, hand }; };
  const leg = s => { const up = grp(pelvis, s * 0.095, -0.03, 0), low = grp(up, 0, -THIGH, 0), foot = grp(low, 0, -SHIN, 0);
    mesh(up, [[limb(0.092 * B, 0.064 * B, THIGH, 8), COL.hose], [ball(0.066 * B, 1), COL.hose, [0, -THIGH, 0]]]);
    const w = [[limb(0.062, 0.046, SHIN, 8), COL.wickel], [cyl(0.075, 0.066, 0.06, 8), COL.fell, [0, -0.09, 0]], [cyl(0.064, 0.068, 0.1, 8), COL.stiefel, [0, -SHIN + 0.05, 0]]]; for (let i = 0; i < 4; i++) w.push([cyl(0.064 - i * 0.003, 0.062 - i * 0.003, 0.02, 8), 0x6d5a40, [0, -0.15 - i * 0.05, 0], [0, 0, 0.22 * (i % 2 ? 1 : -1)]]); mesh(low, w);
    mesh(foot, [[ball(0.062, 1), COL.stiefel, [0, -0.02, 0.012]], [new THREE.BoxGeometry(0.098, 0.066, 0.2), COL.stiefel, [0, -0.045, -0.06]], [cyl(0.049, 0.049, 0.066, 7), COL.stiefel, [0, -0.045, -0.158]], [new THREE.BoxGeometry(0.108, 0.016, 0.27), 0x2b1e15, [0, -0.077, -0.068]]]); return { up, low, foot }; };
  const aR = arm(1), aL = arm(-1), lL = leg(-1), lR = leg(1);
  // Axt: Stiel entlang +y, Schneide -z
  const axe = new THREE.Group(); { const s = new THREE.Shape(); s.moveTo(-0.02, 0.05); s.lineTo(0.05, 0.055); s.quadraticCurveTo(0.12, 0.08, 0.17, 0.115); s.quadraticCurveTo(0.205, 0.0, 0.16, -0.13); s.quadraticCurveTo(0.13, -0.06, 0.05, -0.045); s.lineTo(-0.02, -0.045); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 1, curveSegments: 5 }); g.translate(0, 0, -0.011);
    mesh(axe, [[cyl(0.016, 0.019, 0.8, 7), COL.holz, [0, 0.22, 0]], [ball(0.026, 1), COL.leder, [0, -0.185, 0]], [cyl(0.022, 0.022, 0.15, 7), COL.leder, [0, 0, 0]], [cyl(0.021, 0.021, 0.02, 7), COL.leder, [0, 0.42, 0]]]);
    mesh(axe, [[g, (x, y, z) => z < -0.128 ? 0xdfe6ea : 0x6f787e, [0, 0.54, 0], [0, Math.PI / 2, 0]], [new THREE.BoxGeometry(0.036, 0.1, 0.06), 0x5d656b, [0, 0.54, 0.02]]], metal, 0.05); }
  // Rundschild: Fläche nach -z
  const shield = new THREE.Group(); { const g = new THREE.CylinderGeometry(0.33, 0.33, 0.026, 22), face = new THREE.MeshStandardMaterial({ map: shieldTexture(hueter ? hueterSchild : null), roughness: 0.85 }), wood = new THREE.MeshStandardMaterial({ color: 0x8a6642, roughness: 0.9 }), d = new THREE.Mesh(g, [wood, wood, face]); d.rotation.x = Math.PI / 2; d.rotation.order = 'YXZ'; d.position.z = -0.075; d.castShadow = d.receiveShadow = true; shield.add(d);
    const b = [[new THREE.TorusGeometry(0.328, 0.019, 5, 22), 0x5b4530, [0, 0, -0.075]], [new THREE.BoxGeometry(0.035, 0.6, 0.018), 0x5a3d24, [0.05, 0, -0.054]]]; mesh(shield, b);
    const m = [[new THREE.SphereGeometry(0.085, 10, 5, 0, TAU, 0, 1.4), COL.eisen, [0, 0, -0.082], [-Math.PI / 2, 0, 0], [1, 0.85, 1]], [new THREE.TorusGeometry(0.086, 0.012, 4, 12), 0x666e74, [0, 0, -0.092]]]; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.39; m.push([new THREE.BoxGeometry(0.07, 0.034, 0.014), 0x767f85, [Math.cos(a) * 0.312, Math.sin(a) * 0.312, -0.094], [0, 0, a]]); } mesh(shield, m, metal); }
  const back = grp(chest, 0, 0.2, 0.2); back.rotation.set(0.08, Math.PI, 0);
  aR.hand.add(axe); aL.hand.add(shield);
  // Umhang: Gitter, jedes Frame neu gebogen
  const CW = 9, CH = 9, cg = new THREE.PlaneGeometry(1, 1, CW - 1, CH - 1), cc = new Float32Array(CW * CH * 3), c1 = new THREE.Color(COL.umhang), c2 = new THREE.Color(COL.umhang2 ?? 0x6b2822), c3 = new THREE.Color(COL.umhang3 ?? COL.saum);
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { const c = j === CH - 1 ? c3 : j === CH - 2 ? c2 : c1, k = 1 - 0.16 * (i % 2); cc.set([c.r * k, c.g * k, c.b * k], (j * CW + i) * 3); } cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); cg.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const cape = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, flatShading: true })); cape.castShadow = cape.receiveShadow = true; cape.frustumCulled = false; chest.add(cape);
  return { root, spin, pelvis, chest, head, braid, bart, dick: (B - 1) * 0.22, aR, aL, lL, lR, axe, shield, back, flapF, flapB, cape, CW, CH, mats: [mat, metal] };
}

const POLE_R = V(0.45, -0.5, 0.85), POLE_L = V(-0.45, -0.5, 0.85), KNEE = V(0, 0, -1), BACK_R = V(0.3, -0.35, 0.9), BACK_L = V(-0.3, -0.35, 0.9), _pr = V();
const _m4b = new THREE.Matrix4(), _e3 = V(), _t = V(), _a = V(), _b = V(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _eu = new THREE.Euler(0, 0, 0, 'YXZ');
export function setHand(arm, o, i, pole) { // Handziel in Brustraum + Orientierung
  _t.set(o[i], o[i + 1], o[i + 2]).sub(arm.up.position); ik2(arm.up, arm.low, ARM, FORE, _t, pole);
  arm.hand.quaternion.copy(_q1.copy(arm.up.quaternion).multiply(arm.low.quaternion)).invert().multiply(_q2.set(o[i + 3], o[i + 4], o[i + 5], o[i + 6]));
}

// ---------------------------------------------------------------- Figur
export class Player {
  constructor(ctx, look) {
    this.look = look; this.ctx = ctx; this.pos = V(); this.vel = V(); this.heading = 0; this.yaw = 0; this.pitch = -0.18; this.dist = 3.9; this.mode = 'land';
    this.maxHp = C.hp; this.maxStamina = C.stamina; this.hp = C.hp; this.stamina = C.stamina; this.food = 0; this.wood = 0; this.t = 0;
    this.def = new Defender(C.hp); this.postureMax = this.def.posture.max; this.sensitivity = 0.0023;
    this.m = buildWanderer(look); ctx.scene.add(this.m.root); this.trail = new Trail(ctx.scene, 0xe9efe9, 16, 0.55);
    this.o = new Float32Array(REST); this.tmp = new Float32Array(NP); this.w = { run: 0, sprint: 0, air: 0, block: 0, atk: 0, roll: 0, swim: 0, move: 0, dead: 0, broken: 0, eat: 0, leg: 0, step: 0 };
    this.phase = 0; this.dip = 0; this.dipV = 0; this.capeA = 0.1; this.capeV = 0; this.sideA = 0; this.gy = [0, 0]; this.ws = { y: 0 }; this.cam = { p: V(), d: 3.9, fov: 60, init: false }; this.off = V();
    this.wurf = new Wurf(this); this._reset(); this.camera = ctx.camera;
  }
  _reset() { this.wurf?.end(); this.deck = this.ride = null; this.leaning = this.bailing = false;
    this.clash ||= new Clash(this.ctx); this.imp = new Impact(0.8); this.lastBlow = null; if (this.rag) this._rise();
    this.vel.set(0, 0, 0); this.grounded = true; this.airT = 0; this.atk = null; this.roll = null; this.combo = 0; this.comboT = -9; this.buf = null; this.regenAt = 0; this.heal = 0; this.hurtT = -9; this.guardT = -9; this.parryT = -9; this.eatT = -9; this.deadT = -9; this.knock = 0; this.climb = null;
    this.jumpBuf = -9; this.stepSide = [false, false]; this.smoothY = 0; this.exhausted = false; this.def.guard.reset(); this.def.posture.value = 0; this.def.chain.clear(); this.def.brokenUntil = -99; this.sliding = false; this.wasHeld = false; this.gear(true);
  }
  get wp() { return this.ctx.loot?.weapon || weaponStats('axt', 1); } // Waffe in der Hand (core/gear.js)
  // Design wechseln (z. B. wenn der Gastgeber den Platz vergibt); Zustand und Haltung bleiben
  setLook(look) {
    if (look === this.look) return; if (this.rag) this._rise(); const old = this.m, par = old.root.parent; this.look = look; this.m = buildWanderer(look); const m = this.m;
    m.root.position.copy(old.root.position); m.root.quaternion.copy(old.root.quaternion); m.root.visible = old.root.visible; par?.add(m.root); old.root.removeFromParent();
    for (const g of [old.root, old.axe, old.shield]) { g.removeFromParent(); g.traverse(o => { o.geometry?.dispose(); for (const x of [].concat(o.material || [])) { x.map?.dispose(); x.dispose(); } }); }
    if (this.stowed && par) this._stow(par); else { const h = this.inHand; this.inHand = undefined; this.gear(h); }
    this.ctx.loot?.wear();
  }
  get posture() { return this.def.posture.value; }
  get chain() { return this.def.chain.count(this.t); }
  get blocking() { return this.def.guard.up; }
  get iframes() { return !!this.roll && this.roll.t < evadeSpec(this.roll).iframes; }
  get alive() { return this.mode !== 'tot'; }
  gear(hands) { const m = this.m; if (this.inHand === hands && !this.stowed) return; this.stowed = false; this.inHand = hands; this._axe(hands); (hands ? m.aL.hand : m.back).add(m.shield); m.shield.position.set(0, 0, 0); m.shield.quaternion.identity(); }

  _axe(hand) { const m = this.m; if (hand) { m.aR.hand.add(m.axe); m.axe.position.set(0, 0, 0); m.axe.rotation.set(0, 0, 0); } else { m.back.add(m.axe); m.axe.position.set(0.17, -0.2, 0.035); m.axe.rotation.set(0, 0, 0.62); } this.axeHand = hand; }

  respawn(x, z, heading = 0) { this._reset(); this._detach(); this.mode = 'land'; this.hp = this.maxHp; this.stamina = this.maxStamina; this._place(x, z, heading); }
  _place(x, z, heading) { this.inertia?.reset(); this.pos.set(x, this._ground(x, z), z); this.heading = this.yaw = heading; this.pitch = -0.18; this.cam.init = this.camReady = false; }
  get hull() { return this.mode === 'gast' ? this.ride?.boat : this.ctx.boat; } // das Schiff, auf dem die Figur sitzt
  _floor(x, z) { return this.ctx.aboard ? this.ctx.aboard.floor(this, x, z) : this._ground(x, z); } // wie _ground, dazu Schiffsdecks
  _ground(x, z) { return this.ctx.terrain?.groundAt?.(x, z) ?? this.ctx.world?.heightAt?.(x, z) ?? 0; }
  board() { this._reset(); this.mode = 'boot'; this.gear(false); this.boatYaw = this.ctx.boat?.heading?.() ?? 0; this.pitch = -0.3; const s = this.ctx.boatView?.seat; if (s) { s.add(this.m.root); this.m.root.position.set(0, 0, 0); this.m.root.quaternion.identity(); this._stow(s); } }
  _stow(s) { const { axe, shield } = this.m; s.add(shield, axe); shield.position.set(0.26, -0.1, -0.98); basisQuat([0, 1, -0.32], [-0.15, 0.3, 1], shield.quaternion); axe.position.set(-0.2, -0.25, -0.95); basisQuat([-0.55, 0.5, -0.5], [0.3, 0, 1], axe.quaternion); this.axeHand = false; this.stowed = true; } // Gerät lehnt an der Ducht
  _detach() { if (this.m.root.parent !== this.ctx.scene) this.ctx.scene.add(this.m.root); this.m.root.quaternion.identity(); this.m.root.visible = true; }
  leave(x, z) { this._reset(); this._detach(); this.mode = 'land'; const g = this._ground(x, z), wy = this._water(x, z); this.pos.set(x, Math.max(g, wy - 1.35), z); this.heading = this.ctx.boat?.heading?.() ?? this.heading; if (wy - g > 1.3) { this.mode = 'schwimmen'; this.gear(false); } }
  _water(x, z) { const o = this.ctx.ocean; return Math.max(o?.sample ? o.sample(x, z, this.ctx.time ?? 0, this.ws).y : -99, this.ctx.terrain?.poolAt?.(x, z) ?? -99); }
  spend(c) { this.stamina = Math.max(0, this.stamina - c); this.regenAt = this.t + C.regenDelay; if (this.stamina <= 0) this.exhausted = true; }
  _sfx(n, o) { this.ctx.audio?.play(n, o); }

  // Schaden. Ohne opts.from: direkter Schaden (Ertrinken, Sturz, Umgebung). Sonst {class, from:{x,z}, knock}. Liefert das Ergebnis aus core/combat.
  damage(amount, opts = {}) {
    if (this.mode === 'tot') return null; const fx = this.ctx.fx, t = this.t; let r;
    if (!opts.from) { r = { result: 'treffer', damage: amount }; this.hp -= amount; if (!opts.silent) { this.hurtT = t; this._sfx('verletzt'); fx?.shake(0.35); } }
    else {
      const dx = opts.from.x - this.pos.x, dz = opts.from.z - this.pos.z, l = Math.hypot(dx, dz) || 1, angle = wrapAngle(this.heading - Math.atan2(-dx, -dz));
      r = this.def.receive({ damage: amount, class: opts.class || 'leicht', angle }, { t, stamina: this.stamina, iframes: this.iframes });
      const p = _a.set(this.pos.x + dx / l * 0.5, this.pos.y + 1.25, this.pos.z + dz / l * 0.5), top = _b.set(this.pos.x, this.pos.y + 2.15, this.pos.z); let push = 0;
      switch (r.result) {
        case 'ausgewichen': if (t - (this.evadeT ?? -9) > 0.4) { this.evadeT = t; fx?.text('Ausgewichen', top, { color: '#bfe6ee', size: 0.9 }); this._sfx('schwung', { pitch: 1.7, vol: 0.6 }); } break;
        case 'perfekt': this.parryT = t; fx?.sparks(p, { n: 34, color: [1, 0.8, 0.42], speed: 8, flash: 1.5 }); fx?.hitstop(120); fx?.shake(0.5); this._sfx('perfekt'); fx?.text(r.chain > 1 ? `Perfekt! ×${r.chain}` : 'Perfekt!', top, { color: '#ffd873', size: 1.2 }); push = 0.8; break;
        case 'pariert': this.parryT = t; fx?.sparks(p, { n: 18 }); fx?.hitstop(75); fx?.shake(0.35); this._sfx('parry'); fx?.text(r.chain > 1 ? `Pariert ×${r.chain}` : 'Pariert', top, { color: '#e8e2cf' }); push = 1.6; break;
        case 'block': this.guardT = t; fx?.splinters(p, { n: 4, size: 0.6 }); fx?.hitstop(50); fx?.shake(0.3); this._sfx('block'); if (r.tooEarly) fx?.text('Zu früh', top, { color: '#b9b2a4', size: 0.85 }); push = 3; break;
        case 'bruch': fx?.splinters(p, { n: 12 }); fx?.hitstop(110); fx?.shake(0.8); this._sfx('bruch'); fx?.text('Haltung gebrochen', top, { color: '#ff8a5c', size: 1 }); push = 5; break;
        default: fx?.hitstop(80); fx?.shake(0.6); this._sfx('verletzt'); if (r.tooEarly) fx?.text('Zu früh', top, { color: '#b9b2a4', size: 0.85 }); push = 4;
      }
      if (r.result === 'treffer' || r.result === 'bruch') { this.hurtT = t; this.atk = null; this.roll = null; this.buf = null; }
      { const d = { x: -dx / l, z: -dz / l }, k = { ausgewichen: 0, perfekt: 0.35, pariert: 0.5, block: 0.65, bruch: 1.5 }[r.result] ?? 1.15; if (k) this.imp.hit(d, this.heading, k * (opts.knock ?? 1), opts.side || 0); this.lastBlow = { dir: d, kick: 1.1 * (opts.knock ?? 1) }; }
      push *= opts.knock ?? 1; this.vel.x -= dx / l * push; this.vel.z -= dz / l * push; this.knock = Math.min(0.25, push * 0.06);
      this.hp -= r.damage; if (r.stamina < 0) this.spend(-r.stamina); else this.stamina = Math.min(this.maxStamina, this.stamina + r.stamina);
    }
    if (this.hp <= 0) this._die(); return r;
  }
  _die() { this.hp = 0; this.mode = 'tot'; this._detach(); this.deadT = this.t; this.atk = this.roll = null; this.def.guard.reset(); this._sfx('tot'); this.ctx.fx?.shake(0.7); }
  eat() { if (this.food <= 0 || this.hp >= this.maxHp || this.heal > 0 || this.atk || this.roll) return false; this.food--; this.heal = C.berryHeal; this.eatT = this.t; if (this.def.guard.up) this.def.guard.lower(this.t); this._sfx('beere'); return true; }

  update(dt) {
    dt = Math.min(dt, 0.05); const c = this.ctx, I = c.input, P = this.pos; this.t += dt; const t = this.t;
    if (I) { this.yaw = wrapAngle(this.yaw - (I.mdx || 0) * this.sensitivity); this.pitch = clamp(this.pitch - (I.mdy || 0) * this.sensitivity, -1.25, 1.4); if (I.wheel) this.dist = clamp(this.dist + Math.sign(I.wheel) * 0.45, 2.4, 7); }
    this.def.update(t, dt);
    if (this.heal > 0 && this.alive) { const h = Math.min(this.heal, C.berryHeal / C.berryTime * dt); this.heal -= h; this.hp = Math.min(this.maxHp, this.hp + h); }
    if (this.mode === 'boot') this._boat(dt); else if (this.mode === 'gast') c.aboard.seat(this, dt); else if (this.mode === 'tot') this._dead(dt); else { c.aboard?.carry(this); this._control(dt, I); c.aboard?.settle(this); }
    this.wurf.update(dt, I);
    this._animate(dt);
  }
  _boat() { const s = this.ctx.boatView?.seat, b = this.ctx.boat; if (s) { s.updateWorldMatrix(true, false); s.getWorldPosition(this.pos); } else if (b) this.pos.fromArray(b.pos); const h = b?.heading?.() ?? 0; this.yaw = wrapAngle(this.yaw + wrapAngle(h - this.boatYaw)); this.boatYaw = this.heading = h; this.stamina = Math.min(this.maxStamina, this.stamina + C.staminaRegen * 0.016); this.speed = 0; }
  _dead(dt) { const w = this._water(this.pos.x, this.pos.z), g = this._ground(this.pos.x, this.pos.z), y = Math.max(g, w - 0.35); this.vel.y -= C.gravity * dt; this.pos.y = Math.max(y, this.pos.y + this.vel.y * dt); if (this.pos.y <= y) this.vel.y = 0; else if (w > this.pos.y) this.pos.y = damp(this.pos.y, y, 2, dt); const k = Math.exp(-5 * dt); this.vel.x *= k; this.vel.z *= k; this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.speed = 0; }

  _control(dt, I) {
    const c = this.ctx, P = this.pos, v = this.vel, t = this.t, G = this.def.guard, down = k => !!I?.down?.has(k), hit = k => !!I?.pressed?.has(k);
    // Eingaben
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw); let ix = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0), iz = (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0); const il = Math.hypot(ix, iz) || 1; ix /= il; iz /= il;
    if (I?.stick) { ix = I.stick.x; iz = I.stick.z; } // Touch: jede Richtung statt acht
    let wx = fx * iz - fz * ix, wz = fz * iz + fx * ix; const wish = Math.hypot(wx, wz) > 0.1, broken = this.def.broken(t), hurt = t - this.hurtT < C.hurtTime, swim = this.mode === 'schwimmen';
    if (this.climb) { const k = this.climb; k.t += dt / 0.5; const u = Math.min(1, k.t), e = smooth(0, 1, u); P.set(lerp(k.a.x, k.b.x, e * e), lerp(k.a.y, k.b.y, 1 - (1 - e) ** 2), lerp(k.a.z, k.b.z, e * e)); v.set(0, 0, 0); this.speed = 0; if (u >= 1) { this.climb = null; this.mode = 'land'; this.gear(true); this.grounded = true; } return; }
    const canAct = !broken && !hurt && !swim && t - this.eatT > 0.6;
    // Schild: Drücken öffnet das Parry-Fenster, auch mitten in der Erholung eines Schlags
    const held = !!I?.buttons?.right, press = !!I?.clicked?.right || (held && !this.wasHeld); this.wasHeld = held;
    const ph = this.atk ? attackPhase(this.wp, this.atk.t)[0] : null, free = !this.roll || this.roll.t > evadeSpec(this.roll).time * R.evadeFree, canGuard = canAct && free && (!this.atk || ph === 'recovery'), canEvade = free && (!this.atk || ph !== 'active');
    if (press && canGuard) { this.roll = null; if (this.atk) this._endAttack(); if (!G.press(t)) this._sfx('zu_frueh'); if (!held) G.release(t); }
    else if (held && canGuard && !this.roll && !G.up) { G.press(t); G.open = false; } // gehalten während Schlag/Rolle: nur Block, kein Parry
    if (!held) G.release(t); if (!canGuard && G.up) G.lower(t);
    if (I?.clicked?.left) this.buf = { k: 'axt', t }; if (hit('KeyC') || hit('AltLeft')) this.buf = { k: 'rolle', t }; if (!c.home?.placing) { if (hit('KeyQ')) this.buf = { k: 'schritt', t, s: -1 }; if (hit('KeyE')) this.buf = { k: 'schritt', t, s: 1 }; } if (hit('Space')) this.jumpBuf = t; if (hit('KeyR') && !swim) this.eat();
    if (this.stamina > 22) this.exhausted = false;
    // Gepufferte Aktionen
    if (this.buf && t - this.buf.t > 0.28) this.buf = null;
    if (this.buf && (canAct || (this.buf.k !== 'axt' && !broken && !swim && t - this.hurtT > R.hurtEvade)) && free) {
      if (this.buf.k === 'rolle' && this.grounded && this.stamina >= C.dodge.cost * 0.6 && canEvade) {
        this._endAttack(); if (G.up) G.lower(t); this.spend(C.dodge.cost); if (!wish) { wx = -fx; wz = -fz; } this.roll = { t: 0, x: wx, z: wz }; this.buf = null; this._sfx('rolle'); c.fx?.dust(P, 5);
      } else if (this.buf.k === 'schritt' && this.grounded && t > (this.stepT ?? -9) && this.stamina >= C.dodge.step.cost * 0.6 && canEvade) {
        this._endAttack(); if (G.up) G.lower(t); this.spend(C.dodge.step.cost); this.roll = { t: 0, x: -fz * this.buf.s, z: fx * this.buf.s, step: true }; this.stepT = t + C.dodge.step.time + C.dodge.step.pause; this.buf = null; this._sfx('rolle', { vol: 0.55, pitch: 1.5 }); c.fx?.dust(P, 3);
      } else if (this.buf?.k === 'axt' && !this.wurf.on && this.stamina >= this.wp.cost * 0.5 && (!this.atk || this.atk.t > this.wp.startup + this.wp.active + this.wp.recovery * R.comboFrom)) {
        this.roll = null; c.loot?.beforeSwing(); const cont = t - this.comboT < 0.45 || this.atk; this.combo = cont ? (this.combo + 1) % 3 : 0; this.atk = { t: 0, p: 0, i: this.combo, hit: new Set(), tree: false, snd: false }; this.spend(this.wp.cost); this.buf = null; if (G.up) G.lower(t); this.aim = this._aim();
      }
    }
    if (this.atk && wish && !this.buf && canAct && this.atk.t > this.wp.startup + this.wp.active + this.wp.recovery * R.moveFrom) this._endAttack(); // Loslaufen bricht das Ausklingen ab
    // Zieltempo
    const depth = this.surf = this.deck ? -99 : this._water(P.x, P.z), blocking = G.up, moving = wish && !broken && !hurt; let sp = C.walk; const sprint = this.sprinting = moving && down('ShiftLeft') | down('ShiftRight') && !blocking && !this.atk && !this.exhausted && this.stamina > 0 && !swim;
    if (sprint) { sp = C.sprint; this.stamina = Math.max(0, this.stamina - C.sprintCost * dt); this.regenAt = t + 0.35; if (this.stamina <= 0) this.exhausted = true; }
    if (blocking) sp *= C.blockSpeed; if (this.atk) sp *= C.attackSpeed; const wade = clamp((depth - P.y - 0.35) / 0.9, 0, 1); if (!swim) sp *= 1 - 0.5 * wade;
    if (swim) { sp = C.swim * (this.stamina > 0 ? 1 : 0.5); this.stamina = Math.max(0, this.stamina - C.swimCost * (moving ? 1 : 0.4) * dt); this.regenAt = t + C.regenDelay; if (this.stamina <= 0) { this.drown = (this.drown || 0) + dt; if (this.drown > 1) { this.drown = 0; this.damage(C.drownDamage, { silent: false }); if (this.mode === 'tot') return; } } }
    if (I?.stick) sp *= I.stick.m;
    if (t > this.regenAt) this.stamina = Math.min(this.maxStamina, this.stamina + C.staminaRegen * (blocking ? 0.45 : 1) * dt);
    // Hang
    const w = c.world, nrm = !swim && this.grounded && w?.normalAt && this._floor(P.x, P.z) - w.heightAt(P.x, P.z) < 0.05 ? w.normalAt(P.x, P.z) : null; let slide = false, tx = moving ? wx * sp : 0, tz = moving ? wz * sp : 0;
    const steep = nrm && nrm[1] < 0.643, sl = steep ? Math.hypot(nrm[0], nrm[2]) || 1 : 1, rise = steep ? -(tx * nrm[0] + tz * nrm[2]) / sl : 0; // rise: Tempo hangaufwärts
    if (steep && sprint && rise > -0.2 * sp) { const hx = nrm[0] / sl, hz = nrm[2] / sl, cut = rise - Math.min(rise, C.climbSpeed * nrm[1] / sl); tx += hx * cut; tz += hz * cut; } // Sprint trägt auch steile Hänge hinauf, ohne Ausdauer rutscht man ab
    else if (steep) { slide = true; const hx = nrm[0] / sl, hz = nrm[2] / sl, up = tx * hx + tz * hz; if (up < 0) { tx -= hx * up; tz -= hz * up; } tx = tx * 0.5 + hx * 6.5 * (1 - nrm[1]) * 1.6; tz = tz * 0.5 + hz * 6.5 * (1 - nrm[1]) * 1.6; }
    else if (nrm) { const up = -(tx * nrm[0] + tz * nrm[2]); if (up > 0) { const k = 1 - 0.45 * clamp(up / (sp + 0.01), 0, 1); tx *= k; tz *= k; } }
    this.sliding = slide; if (slide && Math.random() < dt * 9) c.fx?.dust(P, 1);
    if (this.roll) { const r = this.roll; r.t += dt; const u = r.t / evadeSpec(r).time, k = evadeSpeed(r, u), e = moving ? smooth(R.evadeFree, 1, u) : 0; if (!slide) { tx = lerp(r.x * k, tx, e); tz = lerp(r.z * k, tz, e); } v.x = damp(v.x, tx, 30, dt); v.z = damp(v.z, tz, 30, dt); if (u >= 1) this.roll = null; }
    else { this.knock = Math.max(0, this.knock - dt); const acc = (this.grounded ? (this.atk ? R.attackBrake : moving ? R.accel : R.brake) : swim ? 8 : R.airAccel) * (this.knock > 0 ? 0.25 : 1), dx = tx - v.x, dz = tz - v.z, l = Math.hypot(dx, dz), s = Math.min(1, acc * dt / (l || 1)); v.x += dx * s; v.z += dz * s; }
    // Schlag: Vorrücken, Sweep
    if (this.atk) this._attack(dt, fx, fz); if (this.mode === 'tot') return;
    // Drehung
    let goal = this.heading, rate = 13; if (this.roll) { goal = this.roll.step ? this.yaw : Math.atan2(-this.roll.x, -this.roll.z); rate = 26; } else if (this.atk) { goal = this.aim ?? this.yaw; rate = ph === 'recovery' ? 6 : 24; } else if (blocking) { goal = this.yaw; rate = 22; } else if (moving) { goal = Math.atan2(-wx, -wz); rate = swim ? 5 : sprint ? R.turnSprint : R.turn; }
    const dh = wrapAngle(goal - this.heading), nh = dh * (1 - Math.exp(-rate * dt)); this.heading = wrapAngle(this.heading + nh); this.turn = damp(this.turn || 0, dt ? nh / dt : 0, 12, dt);
    // Bewegen + Hindernisse
    let nx = P.x + v.x * dt, nz = P.z + v.z * dt; { const e = w?.edge ?? 740, q = Math.hypot(nx, nz); if (q > e) { nx *= e / q; nz *= e / q; } } if (c.terrain?.collide) { const q = c.terrain.collide(nx, nz, 0.36); nx = q[0]; nz = q[1]; } if (this.deck) [nx, nz] = c.aboard.fence(this, nx, nz);
    let g = this._floor(nx, nz); const land = w?.heightAt ? w.heightAt(nx, nz) : g; if (g - P.y > 0.95 && g - land > 0.4) g = land; // Steg über dem Kopf zählt nicht als Boden
    if (this.grounded && !swim && g - P.y > 0.95) { nx = P.x; nz = P.z; v.x *= 0.2; v.z *= 0.2; g = Math.min(this._floor(nx, nz), P.y); }
    P.x = nx; P.z = nz;
    if (swim) {
      const sy = depth; P.y = Math.max(g, damp(P.y, sy - 1.42, 7, dt)); v.y = 0; this.grounded = false; this.speed = Math.hypot(v.x, v.z);
      if (hit('Space')) { const hx = -Math.sin(this.heading), hz = -Math.cos(this.heading); for (const d of [0.7, 1.2, 1.7]) { const x = P.x + hx * d, z = P.z + hz * d, q = c.aboard?.grab(x, z, sy); if (q) { this.climb = { t: 0, a: P.clone(), b: V(x, sy, z), s: q.s, l: q.l }; this._sfx('platsch', { vol: 0.5 }); c.fx?.splash(_a.set(P.x, sy, P.z), 14); break; } const top = this._floor(x, z); if (top > sy - 0.6 && top < sy + 1.9) { this.climb = { t: 0, a: P.clone(), b: V(x, top, z) }; this._sfx('platsch', { vol: 0.5 }); c.fx?.splash(_a.set(P.x, sy, P.z), 14); break; } } }
      if (sy - g < 1.2) { this.mode = 'land'; this.grounded = true; P.y = Math.max(g, P.y); this.gear(true); }
      this.strokeS = (this.strokeS || 0) + dt * (0.55 + this.speed * 0.3); if (this.strokeS > 1) { this.strokeS -= 1; if (this.speed > 0.6) { this._sfx('schritt', { surface: 'wasser', vol: 0.8 }); c.fx?.splash(_a.set(P.x - Math.sin(this.heading) * 0.7, sy, P.z - Math.cos(this.heading) * 0.7), 5, 0.6); } } return;
    }
    if (this.grounded) {
      if (t - this.jumpBuf < 0.13 && !slide && free && (!this.atk || ph === 'recovery') && !broken && !hurt && this.stamina >= C.jumpCost * 0.5) { this.roll = null; this._endAttack(); v.y = C.jump * (1 - 0.4 * wade); this.grounded = false; this.airT = 0; this.jumpBuf = -9; this.spend(C.jumpCost); this._sfx('sprung'); c.fx?.dust(P, 3); this.jumped = true; }
      else if (P.y - g > 0.35 + this.speed * dt * 1.4) { this.grounded = false; v.y = 0; this.airT = 0; this.jumped = false; }
      else { const d = g - P.y; if (Math.abs(d) > 0.14 + this.speed * dt * 1.3) this.smoothY -= d; P.y = g; v.y = 0; } // Stufe: Modell gleitet weich nach
    }
    if (!this.grounded) {
      this.airT += dt; v.y -= C.gravity * (v.y < 0 ? 1.25 : 1) * dt; P.y += v.y * dt;
      if (!this.jumped && this.airT < 0.1 && t - this.jumpBuf < 0.13) { v.y = C.jump; this.jumped = true; this.jumpBuf = -9; this.spend(C.jumpCost); this._sfx('sprung'); }
      if (P.y <= g) { const s = -v.y; P.y = g; v.y = 0; this.grounded = true; this.dipV -= Math.min(3.2, s * 0.28); if (s > 3) { this._sfx('landung', { vol: clamp(s / 11, 0.25, 1) }); c.fx?.dust(P, clamp(s, 3, 10) | 0); } if (s > 13 && depth - g < 0.8) this.damage((s - 13) * 7); }
    }
    this.speed = Math.hypot(v.x, v.z); this.smoothY *= Math.exp(-14 * dt);
    if (depth - g > 1.3 && depth - P.y > 1.28) { this.mode = 'schwimmen'; if (v.y < -3 || !this.grounded) { this._sfx('platsch'); c.fx?.splash(_a.set(P.x, depth, P.z), 26, 1.5); } this.grounded = false; this._endAttack(); this.roll = null; if (G.up) G.lower(t); this.gear(false); }
    else if (depth - P.y > 0.1 && this.speed > 1 && Math.random() < dt * 8) c.fx?.splash(_a.set(P.x + v.x * 0.06, depth, P.z + v.z * 0.06), 3, 0.55);
  }
  _aim() { // sanfte Zielhilfe: nächster Gegner im 40°-Kegel der Kamera
    const hand = this.ctx.input?.touch, from = hand ? this.heading : this.yaw, cone = !hand ? 0.7 : this.ctx.input.stick ? 1.3 : 3.2; let best = null, bd = 3.6; for (const e of this.ctx.enemies?.list || []) { if (e.dead) continue; const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z, d = Math.hypot(dx, dz), a = Math.atan2(-dx, -dz); if (d < bd && Math.abs(wrapAngle(a - from)) < cone) { bd = d; best = a; } } return best ?? from;
  }
  _endAttack() { if (this.atk) { this.comboT = this.t; this.atk = null; } }
  _attack(dt) {
    const A = this.wp, k = this.atk, c = this.ctx, v = this.vel, before = k.t; k.t += dt; const hx = -Math.sin(this.heading), hz = -Math.cos(this.heading);
    if (!k.snd && k.t > A.startup * 0.6) { k.snd = true; this._sfx('schwung', { pitch: A.pitch * (k.i === 2 ? 0.8 : 1), weapon: A.kind, tier: A.tier }); if (this.speed < 3 && !this._foeNear(1.3)) { v.x += hx * R.lunge; v.z += hz * R.lunge; } }
    const p0 = (before - A.startup) / A.active, p1 = (k.t - A.startup) / A.active;
    if (p1 > 0 && p0 < 1) {
      for (const e of c.enemies?.list || []) {
        if (e.dead || k.hit.has(e) || Math.abs(e.pos.y - this.pos.y) > 1.9 || !sweepHit(this.pos.x, this.pos.z, this.heading, A.arcs[k.i], p0, p1, A.range, e.pos.x, e.pos.z, 0.45)) continue;
        k.hit.add(e); const bonus = this.def.chain.bonus(this.t); this.def.chain.clear(); e.takeHit({ damage: A.damage * A.combo[k.i], posture: A.posture * A.combo[k.i], ambush: A.ambush, bonus, weapon: A.kind, tier: A.tier, from: this.pos, dir: { x: hx, z: hz }, side: clamp((A.arcs[k.i][1] - A.arcs[k.i][0]) / 140, -1, 1) }); this.clash.foe(this, e);
      }
      if (A.chop && !k.tree && p1 >= 0.45 && !k.hit.size && c.terrain?.hitTree) {
        k.tree = true; const r = c.terrain.hitTree(this.pos.x, this.pos.z, hx, hz, A.range, A.chop); if (r) { const p = _a.set(r.x, r.y ?? this.pos.y + 1, r.z); if (Math.abs(p.y - this.pos.y) < 0.3) p.y = this.pos.y + 1; c.fx?.splinters(p, { n: r.felled ? 16 : 8, color2: 0xe0c08a }); c.fx?.hitstop(r.felled ? 90 : 60); c.fx?.shake(r.felled ? 0.4 : 0.22); this._sfx('hack'); if (!r.felled) this.clash.recoil(this, k, 0.45); if (r.felled) { this.wood += C.woodPerTree; this._sfx('baum'); c.fx?.text(`+${C.woodPerTree} Holz`, _b.set(this.pos.x, this.pos.y + 2.1, this.pos.z), { color: '#e6c58c', size: 0.9 }); } else c.fx?.leaves(_b.set(p.x, p.y + 1.6, p.z), 4); }
      }
    }
    if (k.t >= A.startup + A.active + A.recovery) this._endAttack();
  }
  _foeNear(r) { return (this.ctx.enemies?.list || []).some(e => !e.dead && Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z) < r); }

  // -------------------------------------------------------------- Animation
  _animate(dt) {
    if (this.rag) { if (this.mode === 'tot') return this._fallen(dt); this._rise(); this.gear(this.mode === 'land'); }
    const m = this.m, o = this.o, W = this.w, t = this.t, T = this.tmp, sp = this.speed || 0, swim = this.mode === 'schwimmen', boot = this.mode === 'boot' || this.mode === 'gast', dead = this.mode === 'tot', air = !this.grounded && !swim && !boot && !dead;
    const to = (k, v, r) => W[k] = damp(W[k], v, r, dt); to('move', clamp(sp / 1.2, 0, 1), 14); to('run', smooth(1, 4.4, sp), 12); to('sprint', smooth(5, 7.4, sp) * (this.sprinting ? 1 : 0.5), 9); W.air = air ? 1 : 0; W.block = this.def.guard.up ? 1 : 0; W.swim = swim ? 1 : 0; W.atk = this.atk ? 1 : 0; const step = this.roll?.step, ru = this.roll ? clamp(this.roll.t / evadeSpec(this.roll).time, 0, 1) : 1; W.roll = this.roll && !step ? 1 : 0; W.step = step ? 1 : 0; W.broken = this.def.broken(t) ? 1 : 0; to('dead', dead ? 1 : 0, 5); to('eat', t - this.eatT < 0.75 ? 1 : 0, 12); to('leg', 0, 1);
    W.tuck = damp(W.tuck || 0, W.roll, 22, dt); W.sail = damp(W.sail || 0, W.air, 12, dt); this._transition(dead, boot, step);
    const axeH = this.inHand && t - this.eatT > 0.72; if (axeH !== this.axeHand) this._axe(axeH);
    const local = this.heading, cs = Math.cos(local), sn = Math.sin(local), vx = this.vel.x, vz = this.vel.z, lx = sp > 0.05 ? (vx * cs - vz * sn) / sp : 0, lz = sp > 0.05 ? (vx * sn + vz * cs) / sp : -1; // Laufrichtung im Figurraum
    o.set(REST);
    const br = Math.sin(t * 1.7); o[1] += br * 0.004; o[6] += br * 0.015; o[12] += br * 0.006; o[19] += br * 0.006;
    // Gangzyklus: Standfuß bewegt sich exakt gegen die Laufgeschwindigkeit, dadurch kein Rutschen
    const vf = -(vx * sn + vz * cs), onG = this.grounded && !this.roll && !boot && !dead; this.acc = damp(this.acc || 0, dt > 0 && onG ? clamp((vf - (this.vf ?? vf)) / dt, -40, 40) : 0, 11, dt); this.vf = vf;
    this.grade = damp(this.grade || 0, onG && sp > 0.5 ? clamp((this._floor(this.pos.x + vx / sp * 0.4, this.pos.z + vz / sp * 0.4) - this._floor(this.pos.x - vx / sp * 0.4, this.pos.z - vz / sp * 0.4)) / 0.8, -1.3, 1.3) : 0, 10, dt);
    const { L, duty } = stride(sp, W.sprint, this.grade), turnStep = !this.atk && sp < 0.4 ? clamp(Math.abs(this.turn || 0) / 4, 0, 1) : 0; if (onG) this.phase = (this.phase + (sp / L + turnStep * 1.6) * dt) % 1;
    if (air) { if (!this.wasAir) this.lead = Math.cos((this.phase - duty / 2) * TAU) < 0 ? 1 : 0; } else if (this.wasAir && sp > 2) this.phase = this.lead * 0.5; this.wasAir = air;
    const mv = W.move * (1 - W.air), run = W.run; bodyGait(o, { phase: this.phase, duty, mv, run, sprint: W.sprint, lz, acc: this.acc * (1 - W.air) * (1 - W.atk), g: this.grade, idle: (1 - W.move) * (1 - W.block) * (1 - W.atk) * (1 - W.air), t });
    { const k = Math.max(W.block, W.atk) * mv * -lx * 0.5 * (lz > 0.3 ? -1 : 1); o[4] += k; o[7] -= k; }
    o[3] += clamp(-lz * sp * -0.004, -0.03, 0.03); o[5] += clamp((this.turn || 0) * sp * 0.006, -0.16, 0.16) * (1 - W.atk);
    if (W.air > 0.01) { const f = clamp(-this.vel.y / 7, 0, 1); T.set(AIR); blend(T, FALL, f); leapPose(T, this.lead || 0, f, smooth(3, 6, sp)); blend(o, T, W.air); }
    if (this.wp?.long) steadyLong(o, Math.max(run * W.move, W.air)); // Speer
    if (W.block > 0.01) { T.set(BLOCK); const g = clamp(1 - (t - this.guardT) / 0.28, 0, 1); blend(T, GUARDHIT, g * g * (3 - 2 * g)); T[1] += (o[1] - REST[1]) * 0.6; blend(o, T, W.block); }
    { const g = t - this.parryT; if (g < 0.42) blend(o, PARRY, smooth(0, 0.05, g) * (1 - smooth(0.16, 0.42, g))); }
    if (this.atk || W.atk > 0.01) { if (this.atk) { const [p, u] = attackPhase(this.wp, this.atk.t); this.akT = p === 'startup' ? u : p === 'active' ? 1 + u : p === 'recovery' ? 2 + u : 3; this.akI = this.atk.i; } this.durs ||= [0, 0, 0]; this.durs[0] = this.wp.startup; this.durs[1] = this.wp.active; this.durs[2] = this.wp.recovery; this.clash.back.step(dt, this.atk); this.clash.back.sample(T, this.akT ?? 3, (q, a) => sampleCurve(q, swingKeys(this.wp, this.akI || 0, SWINGS), a, this.durs), blend); blend(o, T, W.atk); }
    { const g = t - this.hurtT; if (g < 0.4 && !dead) blend(o, HURT, 0.55 * smooth(0, 0.08, g) * (1 - smooth(0.12, 0.4, g))); }
    if (W.broken > 0.01) { T.set(BROKEN); T[8] += Math.sin(t * 5) * 0.06; T[1] += Math.sin(t * 4) * 0.015; blend(o, T, W.broken); }
    if (W.eat > 0.01) { const k = W.eat; for (let i = 0; i < 3; i++) o[11 + i] += (EAT[i] + (i === 1 ? Math.sin(t * 16) * 0.015 : 0) - o[11 + i]) * k; o[9] -= 0.1 * k; }
    if (W.roll > 0.01) rollPose(o, ru, W.roll);
    if (step) { this.sdx = this.roll.x * cs - this.roll.z * sn; this.sdz = this.roll.x * sn + this.roll.z * cs; this.su = ru; } else if (W.step > 0.01) this.su = 1; if (W.step > 0.01) stepPose(o, this.su, this.sdx || 0, this.sdz || 0, W.step);
    if (W.swim > 0.01) { // Brustzug: strecken, ziehen, sammeln
      const f = smooth(0.4, 1.8, sp), s = this.strokeS || 0, pull = smooth(0.12, 0.5, s) * (1 - smooth(0.62, 0.92, s)), kick = smooth(0.5, 0.75, s) * (1 - smooth(0.78, 0.95, s)); T.set(TREAD); const a = t * 3.2; T[11] += Math.cos(a) * 0.1; T[13] += Math.sin(a) * 0.12; T[18] -= Math.cos(a) * 0.1; T[20] += Math.sin(a) * 0.12; T[27] += Math.sin(a * 1.1) * 0.2; T[30] -= Math.sin(a * 1.1) * 0.2; T[1] += Math.sin(a * 0.5) * 0.02;
      blend(T, SWIM, f); T[11] += pull * 0.4 * f; T[18] -= pull * 0.4 * f; T[12] -= (pull * 0.35 + kick * 0.4) * f; T[19] -= (pull * 0.35 + kick * 0.4) * f; T[13] -= (pull * 0.16 + kick * 0.14) * f; T[20] -= (pull * 0.16 + kick * 0.14) * f; T[26] += kick * 0.36 * f; T[29] += kick * 0.36 * f; T[25] -= kick * 0.16 * f; T[28] += kick * 0.16 * f; T[27] -= kick * 0.12 * f; T[30] -= kick * 0.12 * f; T[1] += pull * 0.05 * f; T[3] += pull * 0.1 * f; blend(o, T, W.swim);
    }
    if (boot) { const b = this.hull, gast = this.mode === 'gast', row = gast ? 0 : b?.pull ?? b?.row ?? 0; to('leg', 1, 40); W.rowing = damp(W.rowing || 0, row ? 1 : 0, 8, dt); T.set(SIT); const r = gast ? 0 : b?.rudder || 0; if (gast) { T[11] -= 0.12; T[13] -= 0.2; if (this.bailing) { const q = Math.sin(t * 8); T[11] = 0.12; T[12] = 0.05 + q * 0.2; T[13] = -0.42; T[6] -= 0.45 - q * 0.12; } } T[11] += clamp(-r * 0.3, -0.18, 0.18); T[7] += r * 0.12; const heel = clamp((b?.tel?.heel || 0) * Math.PI / 180, -0.5, 0.5); T[8] += heel * 0.55; T[5] += heel * 0.15; T[10] += clamp(wrapAngle(this.yaw - this.heading), -0.8, 0.8) * 0.6; T[9] += 0.02 * br;
      if (W.rowing > 0.01) { const q = this.tmp2 ||= new Float32Array(NP); q.set(ROW); const a = (b?.stroke ?? (this.ctx.time ?? t) * 4) * (row < 0 ? -1 : 1), s = Math.sin(a), k = Math.cos(a); q[6] += 0.06 + s * 0.28; q[3] += s * 0.1; q[13] += 0.13 + s * 0.16; q[20] += 0.13 + s * 0.16; q[12] += k * 0.05; q[19] += k * 0.05; blend(T, q, W.rowing); } o.set(T); { const k = 1 - W.rowing; o[4] -= 0.4 * k; o[7] -= 0.35 * k; o[10] += 0.6 * k; for (const i of [25, 28]) { const x = o[i], z = o[i + 2], a = 0.4 * k; o[i] = x * Math.cos(a) + z * Math.sin(a); o[i + 2] = z * Math.cos(a) - x * Math.sin(a); } } o[0] -= 0.27 * (1 - W.rowing); o[2] -= 0.24 * (1 - W.rowing) + 1.3 * W.rowing; o[1] += 0.12 * Math.sin(Math.PI * clamp(W.rowing, 0, 1)); }
    if (W.dead > 0.001) { const g = clamp((t - this.deadT) / 0.75, 0, 1); T.set(BROKEN); T[1] = 0.55; blend(T, DEAD, g * g); blend(o, T, clamp((t - this.deadT) / 0.18, 0, 1)); }
    this.dipV += (-this.dip * 190 - this.dipV * 19) * dt; this.dip += this.dipV * dt; if (onG) o[1] += clamp(this.dip, -0.3, 0.05);
    this.imp.step(dt); if (!boot) this.imp.pose(o); // Treffer schwingen im Körper nach
    if (this.wurf.on) this._throw(o, boot, swim);
    // Knochen setzen
    if (!boot) { m.root.position.set(this.pos.x, this.pos.y + this.smoothY, this.pos.z); m.root.rotation.set(0, this.heading, 0); }
    const spin = this.roll && !step ? rollSpin(ru) : 0; m.spin.position.set(0, 0, 0); m.spin.rotation.x = 0;
    // Bodenanpassung der Füße
    const legW = Math.max(W.air, W.swim, W.roll, boot ? 1 : 0, dead ? W.dead : 0); let low = 0; const tz = 0.13 * Math.max(W.block * (1 - W.atk), W.broken) * (1 - W.move * 0.5), wide = 0.105 + 0.035 * Math.max(W.block, W.atk, W.broken) - 0.03 * W.sprint;
    const brk = this.brk = damp(this.brk || 0, clamp((-this.acc - 6) / 16, 0, 1) * (1 - W.air) * run, 16, dt);
    const F = this.feet ||= [{ x: 0, y: 0, z: 0, r: 0 }, { x: 0, y: 0, z: 0, r: 0 }], amp = W.move;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, f = (this.phase + i * 0.5) % 1, q = F[i], fw = clamp(-lz, 0, 1); footPath(f, L, duty, { run, sprint: W.sprint, fw }, this.grade, q); const off = q.z; let up = q.up;
      if (f < duty) { if (!this.stepSide[i]) { this.stepSide[i] = true; if (onG && sp > 0.6) this._step(s); } } else { this.stepSide[i] = false; if (sp < 0.4) up *= 0.35 * turnStep / Math.max(0.01, amp + turnStep); }
      q.x = s * wide + lx * off * amp; q.z = 0.02 + lz * off * amp + (i ? tz : -tz); q.r = q.r * amp * (lz < 0.2 ? 1 : 0.4) + Math.atan(this.grade) * -lz * 0.8 * (f < duty ? 1 : 0.5) * amp; q.up = up * Math.min(1, amp + turnStep) * (1 - 0.85 * brk); q.r *= 1 - 0.7 * brk;
      if (W.atk) { const front = (this.akI !== 1) === !!i, u = smooth(0.35, 1.4, this.akT), k = 1 - amp; q.z += (front ? lerp(0.16, -0.27, u) : lerp(-0.14, 0.2, u)) * k; if (front) q.up += 0.09 * Math.sin(Math.PI * u) * k; } // Ausfallschritt, je Schlag wechselt das Bein
      if (W.step > 0.01) { const a = this.sq ||= {}; stepFoot(i, this.su, this.sdx || 0, this.sdz || 0, wide + 0.06, a); q.x = lerp(q.x, a.x, W.step); q.z = lerp(q.z, a.z, W.step); q.up = lerp(q.up, a.up, W.step); q.r = lerp(q.r, a.r, W.step); }
      let gy = 0; if (legW < 0.99) { const wx = this.pos.x + q.x * cs + q.z * sn, wz = this.pos.z - q.x * sn + q.z * cs; gy = clamp(this._floor(wx, wz) - this.pos.y - this.smoothY, -0.38, 0.38); } this.gy[i] = damp(this.gy[i], gy, 30, dt); low = Math.min(low, this.gy[i]); q.y = this.gy[i] + ANKLE + q.up;
    }
    o[1] += low * (0.9 - 0.4 * run) * (1 - legW);
    const yHip = o[1], rw = this.roll && !step ? 1 : W.roll; if (rw > 0.01) { m.spin.rotation.x = spin; m.spin.position.set(0, yHip + 0.1 * W.roll, -0.2 * W.roll); m.pelvis.position.set(o[0], -0.1 * W.roll, o[2] + 0.2 * W.roll); } else m.pelvis.position.set(o[0], yHip, o[2]);
    m.pelvis.quaternion.setFromEuler(_eu.set(o[3], o[4], o[5])); m.chest.quaternion.setFromEuler(_eu.set(o[6], o[7], o[8])); m.head.quaternion.setFromEuler(_eu.set(o[9], o[10], 0));
    if (boot && this.mode === 'boot') { this._boatHands(o, W.rowing || 0); if (this.wurf.on) this._throw(o, boot, true); }
    { const k = Math.max(run, W.sprint) * (1 - Math.max(W.atk, W.block, W.air, legW)) * 0.75; setHand(m.aR, o, 11, _pr.copy(POLE_R).lerp(BACK_R, k)); setHand(m.aL, o, 18, _pr.copy(POLE_L).lerp(BACK_L, k)); }
    const qp = _q1.copy(m.pelvis.quaternion).invert(); let back = 0, a0 = 0, a1 = 0;
    for (let i = 0; i < 2; i++) {
      const leg = i ? m.lR : m.lL, q = F[i]; _t.set(q.x, q.y, q.z).sub(_e3.copy(m.pelvis.position).add(m.spin.position)).applyQuaternion(qp); _a.set(o[25 + i * 3], o[26 + i * 3], o[27 + i * 3]); _t.lerp(_a, legW).sub(leg.up.position); _b.copy(KNEE); _b.x = (i ? 1 : -1) * 0.12; ik2(leg.up, leg.low, THIGH, SHIN, _t, _b);
      _q2.copy(m.pelvis.quaternion).multiply(leg.up.quaternion).multiply(leg.low.quaternion).invert(); if (legW < 1) { _eu.set(q.r, (i ? -1 : 1) * 0.12, 0); leg.foot.quaternion.copy(_q2).multiply(_q.setFromEuler(_eu)); } if (legW > 0) { _eu.set(boot ? 0.25 : swim ? -1.1 : -0.35, 0, 0); leg.foot.quaternion.slerp(_q.setFromEuler(_eu), legW); }
      _a.set(0, -1, 0).applyQuaternion(leg.up.quaternion); const th = Math.atan2(_a.z, -_a.y); a0 = Math.min(a0, th); a1 = Math.max(a1, th); back = Math.max(back, _a.z * THIGH, _t.z * 0.8);
    }
    m.spin.rotation.z = W.roll ? Math.sin(ru * Math.PI) * -0.32 : 0; (this.inertia?.m === m ? this.inertia : this.inertia = this._inertia()).apply(dt); if (W.tuck > 0.02) groundRoll(m, W.roll || W.tuck, ru);
    m.flapF.rotation.x = clamp(-a0 * 0.95, 0, 1.6); m.flapB.rotation.x = clamp(-a1 * 0.85, -1.1, 0); const sit = Math.max(boot ? 1 : 0, W.roll); if (sit) m.flapB.rotation.x = lerp(m.flapB.rotation.x, 0.3, sit);
    if (m.bart) m.bart.rotation.set(clamp(-(o[9] + o[6] + o[3]) * 0.8 - Math.min(0.25, sp * 0.02) + Math.sin(this.phase * TAU * 2) * 0.09 * W.run, -0.35, 0.9) * (1 - W.roll), 0, clamp((this.turn || 0) * -0.03, -0.25, 0.25)); // Bartzöpfe hängen lotrecht
    // Umhang und Zopf
    const fwd = -(vx * -sn + vz * -cs), wind = this.ctx.wind?.speed ?? 5, pitchC = o[3] + o[6]; let goal = 0.06 + clamp(-fwd * 0.075, -0.05, 0.44) + clamp(-this.vel.y * 0.07, 0, 1.2) * W.sail - pitchC * (swim || dead ? 0.15 : 0.85) * (1 - W.roll) + (boot ? 0.25 : 0);
    if (this.atk) goal += 0.12; if (this.roll) goal = step ? 0.16 : 0.1; this.capeV += ((goal - this.capeA) * 85 - this.capeV * 13) * dt; this.capeA = clamp(this.capeA + this.capeV * dt, -0.05, 1.9); this.sideA = damp(this.sideA, clamp((this.turn || 0) * 0.05, -0.35, 0.35) - (step ? this.sdx * 0.8 : 0), step ? 18 : 8, dt);
    this._cape(dt, boot ? this.pos.y + o[1] - 0.14 : null); m.braid.rotation.set(clamp(-(this.capeA * 0.45) - o[9] * 0.7 * (1 - W.roll) + 0.05, -1, 0.1), 0, this.sideA * -0.8);
    if (this.trail.mesh.visible || this.atk) { const on = !!this.atk && this.akT > 0.9 && this.akT < 2.12 && !this.atk.clash; if (on) { m.root.updateMatrixWorld(true); const [i, e] = TRAIL[this.wp.kind]; _a.fromArray(i).applyMatrix4(m.axe.matrixWorld); _b.fromArray(e).applyMatrix4(m.axe.matrixWorld); } this.trail.update(dt, on, _a, _b); if (on) this.clash.blade(this, _a, _b); }
    if (dead && t - this.deadT < 1) { const b = this.lastBlow || {}; this.rag = new Ragdoll(this.ctx, m.root, BAU.mensch(m), { vel: this.vel, dir: b.dir, kick: b.kick, density: 0.95, loose: this.inHand ? [m.axe, m.shield] : [], water: (x, z) => this._water(x, z) }); }
  }
  _throw(o, boot, hand = false) { // Wurf über die Schulter: nur Oberkörper und rechter Arm, die Beine laufen weiter
    const w = this.wurf, k = w.weight * (1 - w.haul), q = this.tmpW ||= new Float32Array(NP); if (w.haul > 0.01) this._haul(o, w.haul, w.reach, boot, hand); if (k < 0.01) return; sampleCurve(q, SWINGS[2], w.stroke, [1, 1, 1]); if (!hand) for (let i = 6; i < 11; i++) o[i] += (q[i] - o[i]) * k * (boot ? 0.8 : 1); if (hand || !boot) for (let i = 11; i < 18; i++) o[i] += (q[i] - o[i]) * k; if (boot && !hand) o[7] += clamp(wrapAngle(this.yaw - this.heading), -1.2, 1.2) * 0.8 * k;
  }
  _haul(o, k, u, boot, hand) { // Seil einholen: die rechte Hand zieht vom Greifen weit vorn bis an die Hüfte, die linke greift derweil vor, der Rumpf dreht mit
    const to = (i, v, w = k) => { o[i] += (v - o[i]) * w; }, l = 1 - u; to(11, lerp(0.1, 0.36, u)); to(12, lerp(0.34, 0.06, u) + 0.1 * Math.sin(Math.PI * u)); to(13, lerp(-0.6, 0.1, u)); if (hand) return; if (!boot) { to(18, lerp(-0.12, -0.34, l), k * 0.8); to(19, lerp(0.3, 0.12, l), k * 0.8); to(20, lerp(-0.52, -0.12, l), k * 0.8); to(3, lerp(-0.12, 0.1, u), k * 0.7); }
    const turn = clamp(wrapAngle(Math.atan2(this.pos.x - this.wurf.pos.x, this.pos.z - this.wurf.pos.z) - this.heading), -1.1, 1.1); to(6, lerp(-0.16, 0.1, u), k * 0.8); to(7, turn * (boot ? 1 : 0.6) + lerp(0.34, -0.42, u), k * 0.85); to(10, turn * 0.3 - lerp(0.25, -0.3, u), k * 0.8);
  }
  // Wechsel der Bewegung: je schneller die Eingabe wirken muss, desto kürzer klingt der alte Schwung nach
  _transition(dead, boot, step) {
    const W = this.w, k = (dead ? 1 : 0) | (boot ? 2 : 0) | (W.swim ? 4 : 0) | (W.broken ? 8 : 0) | (W.roll ? 16 : 0) | (step ? 32 : 0) | (W.air ? 64 : 0) | (W.atk ? 128 : 0) | (W.block ? 256 : 0), old = this.state ?? k, on = k & ~old, B = R.blend; this.state = k;
    const again = (this.atk && this.atk !== this.atkRef) || (this.roll && this.roll.t < (this.rollT ?? 9) - 0.04 && !on); this.atkRef = this.atk; this.rollT = this.roll ? this.roll.t : 9; if (k === old && !again) return;
    this.inertia?.start(on & 48 ? B.evade : (on & 128) || again ? clamp(5.5 / this.wp.startup, B.attack, 48) : on & 256 ? B.block : on & 8 ? B.hit : on & 64 ? B.jump : on & 5 ? B.slow : old & 64 ? B.land : old & 48 ? B.evadeEnd : B.free);
  }
  _inertia() { const m = this.m, I = new Inertia([m.spin, m.pelvis, m.chest, m.head, m.aR.up, m.aR.low, m.aR.hand, m.aL.up, m.aL.low, m.aL.hand, m.lL.up, m.lL.low, m.lL.foot, m.lR.up, m.lR.low, m.lR.foot], [m.spin, m.pelvis]); I.m = m; return I; }
  // Hände greifen Pinne bzw. Riemen des sichtbaren Boots (Bootsraum -> Brustraum)
  _boatHands(o, row) {
    const bv = this.ctx.boatView, m = this.m, sp = bv?.seat?.position; if (!sp) return; m.root.updateMatrixWorld(true); _m4b.copy(m.chest.matrix).premultiply(m.pelvis.matrix).invert();
    const put = (i, w) => { _t.sub(sp).applyMatrix4(_m4b); o[i] += (_t.x - o[i]) * w; o[i + 1] += (_t.y - o[i + 1]) * w; o[i + 2] += (_t.z - o[i + 2]) * w; };
    if (bv.rudder && row < 0.99) { bv.rudder.updateMatrix(); _t.copy(bv.tiller).applyMatrix4(bv.rudder.matrix); _t.sub(sp).applyMatrix4(_m4b); _t.x = Math.max(_t.x, 0.16); _t.z = Math.min(_t.z, 0.3); for (let k = 0; k < 3; k++) o[11 + k] += (_t.getComponent(k) - o[11 + k]) * (1 - row); }
    if (bv.oars && row > 0.01) for (const { o: g, s, grip } of bv.oars) { g.updateMatrix(); _t.set(-s * grip, 0, 0).applyMatrix4(g.matrix); put(s > 0 ? 11 : 18, row); }
    this.ctx.shanty?.pose(this, o, row);
  }
  _step(s) { const P = this.pos, c = this.ctx, g = this.surf ?? -9; let surface = P.y < 1.1 ? 'sand' : 'gras'; if (g - P.y > 0.05) surface = 'wasser'; else if (c.world?.heightAt && P.y - c.world.heightAt(P.x, P.z) > 0.15) surface = 'holz'; else if (c.world?.riverAt?.(P.x, P.z) > 0.75) surface = 'wasser'; this._sfx('schritt', { surface, vol: this.sprinting ? 1 : 0.65 }); if (surface === 'wasser') c.fx?.splash(_a.set(P.x, Math.max(P.y, g) + 0.05, P.z), 5, 0.6); else if (this.sprinting && surface !== 'holz') c.fx?.dust(P, 2, { a: 0.2, size: 0.15 }); }
  // Umhang als Stoff (ragdoll.js): Fahrtwind, Wetter und der eigene Körper bewegen ihn
  _cape(dt, seat = null) {
    const m = this.m, c = this.ctx, C = c.camera?.position; if (this.cloth?.m !== m) this.cloth = new Cape(m); if (!m.root.visible || (C && C.distanceToSquared(this.pos) > 2500)) return this.cloth.reset(); this.cloth.step(dt, c, (x, z) => this._ground(x, z), seat);
  }
  // Tod: Körper, Waffe und Schild fallen nach Physik
  _fallen(dt) { const r = this.rag, p = r.pos; r.step(dt); if (!this.ages) { this.pos.x = p[0]; this.pos.z = p[2]; } const m = this.m; m.flapF.rotation.x = damp(m.flapF.rotation.x, 0.08, 7, dt); m.flapB.rotation.x = damp(m.flapB.rotation.x, 0, 7, dt); this.trail.update(dt, false, _a, _b); this._cape(dt); }
  _rise() { this.rag.free(); this.rag = null; this.inHand = undefined; this.inertia?.reset(); this.cloth?.reset(); }

  // -------------------------------------------------------------- Kamera
  // Unter der Erde (terrain.clear = Luft bis zum Fels in Metern, etwa): wie weit kommt man von p aus in Richtung d, ohne dem Fels zu nahe zu kommen
  _reach(clear, x, y, z, dx, dy, dz, want, gap = 0.6) { let t = 0; for (let i = 0; i < 60; i++) { const c = clear(x + dx * t, y + dy * t, z + dz * t) - gap; if (c < 0) return Math.max(0, t - 0.15); if (t >= want) return want; t = Math.min(want, t + clamp(c * 0.6, 0.15, 1.5)); } return t; }
  updateCamera(dt) {
    const cam = this.ctx.camera, K = this.cam, clear = this.ctx.terrain?.clear; if (!cam) return; const boot = this.mode === 'boot' || this.mode === 'gast', swim = this.mode === 'schwimmen', P = this.pos;
    const bp = boot && this.hull?.pos, py = boot ? (bp ? bp[1] : P.y) + 1.5 : P.y + (swim ? 1.75 : 1.55); _a.set(bp ? bp[0] : P.x, py, bp ? bp[2] : P.z);
    if (!K.init || K.p.distanceToSquared(_a) > 400) { K.p.copy(_a); K.d = this.dist; K.init = true; K.m = boot ? 1 : 0; } const kh = boot ? 14 : 22; K.p.x = damp(K.p.x, _a.x, kh, dt); K.p.z = damp(K.p.z, _a.z, kh, dt); K.p.y = damp(K.p.y, _a.y, boot ? 4 : 11, dt); K.m = damp(K.m, boot ? 1 : 0, 3, dt);
    const hx = -Math.sin(this.yaw), hz = -Math.cos(this.yaw), rx = -hz, rz = hx, side = 0.7 * (1 - K.m) * clamp(this.dist / 4, 0.7, 1.1), sh = clear && side > 0.01 ? this._reach(clear, K.p.x, K.p.y, K.p.z, rx, 0, rz, side) : side, ground = clear ? (x, z) => { const h = this._ground(x, z); return h > 5 ? -99 : h; } : (x, z) => this._ground(x, z), /* Wände zählen unten nicht als Hang, sie prüft clear */ sx = K.p.x + rx * sh, sz = K.p.z + rz * sh, look = smooth(0.05, 0.35, this.pitch), sy = K.p.y + K.m * look, want = lerp(this.dist, (this.hull?.d?.look.view ?? 11) + (this.dist - 3.9) * 1.6, K.m), N = 12;
    // Hang hinter der Figur: die Kamera steigt darüber (bis 50°), erst wenn das nicht reicht, rückt sie heran
    let el = -this.pitch; for (let i = 1; i <= N; i++) { const d = want * i / N; el = Math.max(el, Math.atan((ground(sx - hx * d, sz - hz * d) + 0.35 - sy) / d)); }
    el = Math.min(el, Math.max(0.87, -this.pitch)); el = lerp(el, -this.pitch, look); // Blick nach oben: nicht über den Boden steigen, sondern heranrücken (unten bei free)
    if (look < 1) for (; el < 1.05; el += 0.09) { const c = Math.cos(el) * want, tx = sx - hx * c, tz = sz - hz * c, ty = sy + Math.sin(el) * want; let ok = true; for (let i = 1; i <= N && ok; i++) { const u = i / N; ok = lerp(K.p.y - 0.75, ty, u) > ground(lerp(K.p.x, tx, u), lerp(K.p.z, tz, u)); } if (ok) break; } // Figur bleibt sichtbar
    K.lift = K.lift === undefined || !this.camReady ? el + this.pitch : damp(K.lift, el + this.pitch, el + this.pitch > K.lift ? 14 : 4, dt); this.camReady = true;
    const pitch = this.pitch - K.lift, cp = Math.cos(pitch), sp = Math.sin(pitch), fx = hx * cp, fz = hz * cp; let free = want; for (let i = 1; i <= N; i++) { const d = want * i / N; if (sy - sp * d < ground(sx - fx * d, sz - fz * d) + 0.2) { free = Math.max(0.5, want * (i - 0.75) / N); break; } }
    if (sp > 0.05) { const over = add => Math.max(0.5, (sy - Math.max(ground(sx, sz) + 0.3, this._water(sx, sz) + 0.42 + add)) / sp), out = over(0); free = Math.min(free, K.m > 0.5 && out < 5.2 ? over(K.m * 0.85) : out); } // im Boot über der Bordwand bleiben
    if (clear) free = Math.min(free, Math.max(0.12, this._reach(clear, sx, sy, sz, -fx, -sp, -fz, want))); // Fels hält die Kamera sofort auf, nie erst verzögert
    K.d = clear && free < K.d ? free : free < K.d ? damp(K.d, free, 30, dt) : damp(K.d, free, 3.5, dt); if (dt === 0) K.d = free;
    let cx = sx - fx * K.d, cy = sy - sp * K.d, cz = sz - fz * K.d; if (boot) cy += K.m * clamp((this.ctx.wind?.sea ?? 0) - 1, 0, 3) * 0.8; /* über die Sturmwellen hinwegsehen */ cy = Math.max(cy, ground(cx, cz) + 0.28, this._water(cx, cz) + 0.4);
    cam.position.set(cx, cy, cz); _b.set(sx + fx * 6, sy + sp * 6, sz + fz * 6); cam.up.set(0, 1, 0); cam.lookAt(_b);
    if (this.ctx.fx?.shakeOffset) { this.ctx.fx.shakeOffset(this.off); cam.position.addScaledVector(_a.set(rx, 0, rz), this.off.x); cam.position.y += this.off.y; cam.rotation.z += this.off.z * 0.12; }
    if (clear && clear(cam.position.x, cam.position.y, cam.position.z) < 0.45) { const q = cam.position, l = Math.hypot(q.x - sx, q.y - sy, q.z - sz) || 1, r = this._reach(clear, sx, sy, sz, (q.x - sx) / l, (q.y - sy) / l, (q.z - sz) / l, l, 0.45); q.set(lerp(sx, q.x, r / l), lerp(sy, q.y, r / l), lerp(sz, q.z, r / l)); if (clear(q.x, q.y, q.z) < 0.4) q.copy(K.p); } // auch angehoben oder im Beben nicht in den Fels
    const fov = 60 + (this.sprinting ? 5 : 0) + K.m * 4 + (boot && this.ctx.boat?.schub?.on ? 5 : 0); if (Math.abs(K.fov - fov) > 0.02) { K.fov = damp(K.fov, fov, 5, dt); if (cam.isPerspectiveCamera) { cam.fov = K.fov; cam.updateProjectionMatrix(); } }
    if (!boot) this.m.root.visible = Math.hypot(cx - K.p.x, cy - K.p.y, cz - K.p.z) > 0.85; else this.m.root.visible = true; cam.updateMatrixWorld();
  }
}
