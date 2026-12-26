// Gegner "Wurzling": Modell, Animation, KI. Kampfregeln in core/combat.js, Werte in data/combat.json.
import * as THREE from 'three';
import data from '../data/combat.json';
import { Foe, attackPhase, sweepHit, wrapAngle } from '../core/combat.js';
import { clamp, lerp, smooth } from '../core/noise.js';
import { bake, ball, cyl, ik2 } from './player.js';
import { assignFoes } from '../core/foes.js';
import { BAU, Impact, Ragdoll, SINK, crowd, movers, stay } from './ragdoll.js'; import { Rebound } from './clash.js'; import phys from '../data/physics.json';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, AI = data.ai, W0 = data.enemies.wurzling;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), rnd = (a, b) => a + Math.random() * (b - a);
const UP = 0.42, FO = 0.44, TH = 0.38, SN = 0.38, ANK = 0.07, HIP = 0.74;

// Wurzelstrang mit wechselnder Dicke
export function root(pts, radii, sides = 6, bump = 0.16, seed = 1) {
  const cv = new THREE.CatmullRomCurve3(pts.map(p => V(...p))), seg = Math.max(4, pts.length * 3), g = new THREE.TubeGeometry(cv, seg, 1, sides, false), p = g.attributes.position, c = V(), v = V();
  for (let i = 0; i <= seg; i++) { const u = i / seg, f = u * (radii.length - 1), k = Math.min(radii.length - 2, f | 0), r = lerp(radii[k], radii[k + 1], f - k); cv.getPointAt(u, c); for (let j = 0; j <= sides; j++) { const n = i * (sides + 1) + j; v.fromBufferAttribute(p, n).sub(c).multiplyScalar(r * (1 + bump * Math.sin((j % sides) * 2.4 + i * 1.7 + seed * 3))).add(c); p.setXYZ(n, v.x, v.y, v.z); } }
  return g;
}
function lump(r) { const g = ball(r, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 1 + 0.2 * Math.sin(x * 7 + 1) * Math.sin(z * 8 + y * 3) + 0.1 * Math.sin(y * 13 + x * 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } return g; }
const R = { rinde: 0x54412f, rinde2: 0x6e573d, dunkel: 0x382b20, holz: 0xb08a58, moos: 0x64802f, moos2: 0x86a040, pilz: 0xc99a62 };
let GEO = null;
function geos() {
  if (GEO) return GEO; const bark = (x, y, z) => Math.sin(x * 31 + y * 9) + Math.sin(z * 27 - y * 13) > 0.35 ? R.rinde2 : R.rinde, moss = (p, r, c = R.moos, s = [1.15, 0.6, 1]) => [lump(r), (x, y, z) => Math.sin(x * 70) + Math.sin(z * 60 + y * 40) > 0.5 ? R.moos2 : c, p, [r * 40, p[0] * 9, 0], s];
  const body = [[root([[0, -0.08, 0], [0, 0.06, 0.02], [0, 0.18, 0.02]], [0.13, 0.15, 0.13], 8), bark]]; // Becken
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; body.push([root([[Math.sin(a) * 0.08, 0.14, Math.cos(a) * 0.08], [Math.sin(a) * 0.15, 0.0, Math.cos(a) * 0.13], [Math.sin(a) * 0.13, -0.15, Math.cos(a) * 0.12], [Math.sin(a + 0.4) * 0.17, -0.27 - (i % 2) * 0.07, Math.cos(a + 0.4) * 0.15]], [0.05, 0.045, 0.03, 0.006], 5, 0.2, i), i % 2 ? R.dunkel : R.rinde2]); }
  const chest = [[root([[0, -0.02, 0.02], [0, 0.18, 0.045], [0, 0.36, 0.03], [0, 0.5, -0.03]], [0.13, 0.2, 0.225, 0.12], 9, 0.13), bark, [0, 0, 0], [0, 0, 0], [1.12, 1, 0.88]]];
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, q = (t, r) => [Math.sin(a + t) * r * 1.12, 0, Math.cos(a + t) * r * 0.9 + 0.03]; const [A, B, C, D] = [q(0, 0.13), q(0.5, 0.215), q(1.05, 0.235), q(1.5, 0.13)]; A[1] = -0.06; B[1] = 0.14; C[1] = 0.34; D[1] = 0.5; chest.push([root([A, B, C, D], [0.03, 0.048, 0.045, 0.028], 5, 0.2, i), [R.rinde2, R.dunkel, R.rinde][i % 3]]); }
  chest.push(moss([0.24, 0.47, 0.03], 0.13), moss([0.15, 0.53, 0.09], 0.11, R.moos2), moss([-0.2, 0.5, 0.06], 0.11), moss([0.02, 0.5, 0.15], 0.12), moss([-0.07, 0.36, 0.22], 0.1, R.moos2, [1.2, 1, 0.5]), moss([0.12, 0.3, 0.225], 0.08, R.moos, [1.1, 1.2, 0.5]), moss([0.33, 0.4, 0.02], 0.08, R.moos2));
  for (const [x, y, z, r] of [[-0.225, 0.3, 0.1, 0.075], [-0.235, 0.21, 0.07, 0.055], [-0.2, 0.14, 0.12, 0.04]]) chest.push([cyl(r, r * 0.55, 0.022, 9), R.pilz, [x, y, z], [0.1, 0, 0.12]]);
  chest.push([root([[0.18, 0.44, 0.1], [0.27, 0.6, 0.17], [0.24, 0.74, 0.25]], [0.04, 0.026, 0.006], 5), R.rinde2], [root([[-0.14, 0.46, 0.12], [-0.23, 0.62, 0.24], [-0.33, 0.68, 0.27]], [0.035, 0.022, 0.005], 5), R.dunkel]);
  // Kopf: Knorren mit Augenhöhlen, Maulspalt und Astkrone
  const head = [[root([[0, 0.24, 0.05], [0, 0.14, 0.01], [0, 0.01, -0.03], [0, -0.13, -0.09]], [0.1, 0.15, 0.135, 0.045], 8, 0.12), bark, [0, 0, 0], [0, 0, 0], [1, 1, 0.95]], [ball(0.05, 1), 0x15100c, [0.066, 0.075, -0.115], [0, 0, 0], [1.1, 0.8, 0.7]], [ball(0.05, 1), 0x15100c, [-0.066, 0.075, -0.115], [0, 0, 0], [1.1, 0.8, 0.7]], [new THREE.BoxGeometry(0.13, 0.022, 0.05), 0x15100c, [0, -0.035, -0.135], [0.3, 0, 0.07]],
    [root([[-0.15, 0.13, -0.05], [-0.06, 0.125, -0.15], [0, 0.085, -0.17]], [0.02, 0.034, 0.02], 5), R.rinde2], [root([[0.15, 0.13, -0.05], [0.06, 0.125, -0.15], [0, 0.085, -0.17]], [0.02, 0.034, 0.02], 5), R.rinde2], [root([[0, 0.1, -0.16], [0, 0.03, -0.185], [0, -0.01, -0.165]], [0.018, 0.026, 0.02], 5), R.rinde2]];
  for (let i = 0; i < 5; i++) { const x = -0.075 + i * 0.037; head.push([root([[x, -0.06, -0.12], [x * 1.15, -0.15, -0.14], [x * 1.0 + 0.012 * (i % 2 ? 1 : -1), -0.21 - 0.06 * ((i * 2) % 3), -0.11]], [0.02, 0.015, 0.003], 4, 0.1, i), i % 2 ? R.dunkel : R.rinde]); }
  head.push([root([[0.07, 0.2, 0.02], [0.15, 0.33, 0.06], [0.14, 0.47, 0.02], [0.2, 0.58, 0.04]], [0.045, 0.032, 0.022, 0.004], 5), R.rinde], [root([[0.145, 0.37, 0.05], [0.25, 0.43, 0.02], [0.29, 0.51, -0.02]], [0.022, 0.015, 0.003], 4), R.rinde2], [root([[-0.07, 0.2, 0.03], [-0.14, 0.31, 0.09], [-0.24, 0.38, 0.1]], [0.045, 0.034, 0.018], 5), R.rinde], [cyl(0.02, 0.022, 0.02, 6), R.holz, [-0.25, 0.386, 0.101], [0, 0, 1.15]], [root([[-0.13, 0.3, 0.08], [-0.13, 0.42, 0.12], [-0.09, 0.5, 0.1]], [0.02, 0.013, 0.003], 4), R.rinde2], moss([0, 0.235, 0.045], 0.1, R.moos2, [1.2, 0.55, 1.1]), moss([-0.09, 0.2, 0.08], 0.07), moss([0.1, 0.17, 0.09], 0.06));
  for (const [x, y, z] of [[0.21, 0.59, 0.04], [0.3, 0.52, -0.02], [0.17, 0.5, 0.03], [-0.085, 0.51, 0.1], [0.26, 0.45, 0.03]]) head.push([ball(0.034, 0), R.moos2, [x, y, z], [x * 9, y * 9, 0], [1, 0.35, 1.5]]);
  const eyes = [[ball(0.024, 1), 0xffffff, [0.063, 0.075, -0.143], [0, 0, 0.3], [1.15, 0.8, 0.6]], [ball(0.024, 1), 0xffffff, [-0.063, 0.075, -0.143], [0, 0, -0.3], [1.15, 0.8, 0.6]]];
  const upper = s => [[root([[0, 0.03, 0], [s * 0.03, -0.13, 0.02], [s * -0.015, -0.28, 0], [0, -UP, 0]], [0.085, 0.065, 0.052, 0.062], 7, 0.18, s), bark], [root([[s * 0.05, 0.04, 0.03], [s * 0.065, -0.15, -0.04], [s * -0.04, -0.3, -0.045], [0, -UP + 0.02, 0.03]], [0.035, 0.026, 0.024, 0.014], 5, 0.2, 3), R.rinde2], moss([s * 0.04, 0.02, 0.02], 0.09, s > 0 ? R.moos : R.moos2, [1, 0.6, 1])];
  const fore = s => { const q = [[root([[0, 0, 0], [s * 0.02, -0.14, 0.01], [0, -0.3, 0], [0, -FO, 0]], [0.06, 0.066, 0.058, 0.066], 7, 0.18, 5), bark], [root([[0.03, -0.02, 0.04], [-0.055, -0.18, 0.03], [0.04, -0.34, 0.045]], [0.022, 0.026, 0.01], 5, 0.2, 2), R.dunkel], [root([[0, -0.03, 0.05], [0, 0.05, 0.12], [0.01, 0.07, 0.18]], [0.03, 0.018, 0.003], 4), R.rinde2], moss([s * 0.04, -0.13, 0.04], 0.05)]; return q; };
  const hand = s => { const q = [[ball(0.072, 1), R.rinde, [0, -0.02, 0], [0, 0, 0], [1.1, 0.9, 0.8]]]; for (const [x, l, z] of [[-0.055, 0.25, -0.03], [-0.012, 0.31, -0.045], [0.035, 0.27, -0.035], [0.075, 0.18, 0.02]]) q.push([root([[x * 0.8, -0.03, 0], [x * 1.7, -0.03 - l * 0.45, 0.02 - z * -0.4], [x * 1.6, -0.03 - l * 0.8, z * 1.4], [x * 1.2, -0.03 - l, z * 2.8]], [0.029, 0.024, 0.016, 0.003], 5, 0.12, x * 50), (X, Y) => Y < -0.2 ? R.holz : R.rinde2]); return q; };
  const thigh = s => [[root([[0, 0.03, 0], [s * 0.03, -0.12, -0.01], [0, -0.26, 0.01], [0, -TH, 0]], [0.09, 0.075, 0.056, 0.066], 7, 0.18, s + 4), bark], [root([[s * 0.05, 0, 0.03], [s * -0.03, -0.17, 0.05], [s * 0.035, -0.34, -0.03]], [0.03, 0.026, 0.012], 5), R.rinde2]];
  const shin = s => [[root([[0, 0, 0], [0, -0.13, 0.025], [0, -0.26, 0.01], [0, -SN, 0]], [0.066, 0.056, 0.048, 0.062], 7, 0.18, 6), bark], [root([[0, 0.03, -0.045], [s * 0.04, -0.16, -0.04], [s * -0.03, -0.33, -0.03]], [0.024, 0.022, 0.012], 5), R.dunkel], moss([0, -0.02, -0.03], 0.055)];
  const foot = [[ball(0.075, 1), R.rinde, [0, -0.015, 0], [0, 0, 0], [1, 0.8, 1]]]; for (const [a, l] of [[-0.55, 0.24], [0, 0.28], [0.55, 0.24], [2.5, 0.16], [-2.5, 0.16]]) foot.push([root([[0, 0, 0], [Math.sin(a) * l * 0.5, -0.025, -Math.cos(a) * l * 0.5], [Math.sin(a) * l, -0.062, -Math.cos(a) * l]], [0.045, 0.034, 0.008], 5, 0.15, a), R.rinde2]);
  const spikes = []; for (let i = 0; i < 11; i++) { const z = -0.7 - i * 0.235, x = Math.sin(i * 2.6) * 0.27, h = 0.55 + 0.45 * Math.sin(i * 1.3 + 1) ** 2 + i * 0.03, l = x * 0.8; spikes.push([root([[x, -0.4, z], [x * 1.25, h * 0.3, z - 0.03], [x + l * 0.5, h * 0.7, z + 0.05], [x + l * 0.2, h, z - 0.1]], [0.09, 0.075, 0.045, 0.004], 6, 0.2, i), (X, Y) => Y > h * 0.72 ? R.holz : i % 2 ? R.rinde2 : R.dunkel]); }
  const both = f => [bake(f(1), 0.1), bake(f(-1), 0.1)];
  GEO = { body: bake(body, 0.1), chest: bake(chest, 0.12), head: bake(head, 0.1), eyes: bake(eyes, 0), upper: both(upper), fore: both(fore), hand: both(hand), thigh: both(thigh), shin: both(shin), foot: bake(foot, 0.1), spikes: bake(spikes, 0.12) }; return GEO;
}
function crackTexture() { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d'); g.lineCap = 'round'; g.shadowColor = '#ff3010'; g.shadowBlur = 9; for (let k = 0; k < 5; k++) { let x = 32 + (k - 2) * 5; g.strokeStyle = k === 2 ? '#ffd0a0' : '#ff5a30'; g.lineWidth = k === 2 ? 5 : 2.4; g.beginPath(); g.moveTo(32, 256); for (let y = 240; y >= 8 + Math.abs(k - 2) * 22; y -= 15) { x += (Math.sin(y * 2.7 + k * 5) + (k - 2) * 0.1) * 6; x = clamp(x, 8, 56); g.lineTo(x, y); } g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function haloTexture() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.85)'); r.addColorStop(0.25, 'rgba(255,255,255,.28)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }

// Pose: 0-5 Becken, 6-8 Brust, 9-10 Kopf, 11-13 Hand R, 14-16 Hand L (Brustraum), 17 Krallen
const pose = (p, c, h, r, l, k = 0.2) => Float32Array.from([...p, ...c, ...h, ...r, ...l, k]), NP = 18;
const mix = (o, b, w) => { if (w > 0) { if (w > 1) w = 1; for (let i = 0; i < NP; i++) o[i] += (b[i] - o[i]) * w; } return o; };
const IDLE = pose([0, 0.68, 0.02, -0.1, 0, 0], [-0.32, 0, 0], [0.34, 0], [0.45, -0.24, -0.2], [-0.45, -0.24, -0.2]);
const RUN = pose([0, 0.62, 0, -0.2, 0, 0], [-0.5, 0, 0], [0.62, 0], [0.5, -0.12, -0.25], [-0.5, -0.12, -0.25], 0.5);
const STALK = pose([0, 0.6, 0, -0.12, 0, 0], [-0.3, 0, 0], [0.34, 0], [0.55, 0.08, -0.42], [-0.55, 0.08, -0.42], 0.6);
const ALERT = pose([0, 0.72, 0.03, 0.05, 0, 0], [0.12, 0, 0], [-0.1, 0], [0.7, 0.2, -0.15], [-0.7, 0.2, -0.15], -0.3);
const FLINCH = pose([0, 0.62, 0.1, 0.1, 0.2, 0], [0.2, 0.3, 0.1], [0.2, -0.3], [0.6, 0, 0.05], [-0.55, 0.1, -0.1], 0.1);
const LIMP = pose([0, 0.52, 0.04, -0.12, 0, 0], [-0.55, 0.1, 0.12], [-0.45, 0.2], [0.42, -0.36, -0.12], [-0.44, -0.36, -0.08], 0);
const RECOIL = pose([0, 0.66, 0.14, 0.2, -0.3, 0], [0.34, -0.45, -0.1], [-0.25, 0.2], [0.72, 0.62, 0.2], [-0.62, 0.1, 0.1], -0.4);
export const KEYS = {
  leicht: [[0, STALK], [0.55, pose([0, 0.6, 0.08, -0.05, -0.45, 0.05], [-0.05, -0.75, -0.12], [0.25, 0.95], [0.86, 0.72, 0.3], [-0.42, 0.16, -0.5], -0.45)], [0.92, pose([0, 0.58, 0.12, -0.04, -0.5, 0.05], [-0.02, -0.88, -0.14], [0.22, 1.05], [0.88, 0.8, 0.42], [-0.42, 0.18, -0.52], -0.6)], [1.5, pose([0, 0.6, -0.12, -0.2, 0, 0], [-0.3, 0, 0], [0.42, 0], [0.42, 0.3, -0.72], [-0.56, 0.04, -0.1], 0.35), 1], [2.05, pose([0, 0.58, -0.14, -0.2, 0.45, 0], [-0.32, 0.75, 0.1], [0.4, -0.85], [-0.3, 0.12, -0.66], [-0.62, -0.02, 0.2], 0.8), 1], [2.45, pose([0, 0.58, -0.12, -0.2, 0.45, 0], [-0.36, 0.8, 0.1], [0.4, -0.8], [-0.34, 0.02, -0.56], [-0.62, -0.05, 0.2], 0.8)], [3, STALK]],
  wurf: [[0, STALK], [0.45, pose([0, 0.68, 0.1, 0.06, -0.4, 0.03], [0.1, -0.55, -0.1], [0.05, 0.75], [0.42, 1.0, 0.34], [-0.4, 0.42, -0.6], -0.3)], [0.94, pose([0, 0.69, 0.13, 0.12, -0.5, 0.03], [0.18, -0.7, -0.12], [0, 0.95], [0.42, 1.08, 0.42], [-0.38, 0.46, -0.64], -0.5)], [1.4, pose([0, 0.62, -0.1, -0.2, 0.25, 0], [-0.35, 0.4, 0.05], [0.4, -0.4], [0.16, 0.42, -0.8], [-0.55, 0.0, 0.05], 0.5), 1], [2.3, pose([0, 0.6, -0.1, -0.22, 0.35, 0], [-0.4, 0.5, 0.05], [0.42, -0.5], [0.0, 0.1, -0.72], [-0.58, -0.05, 0.12], 0.5)], [3, STALK]],
  schwer: [[0, STALK], [0.5, pose([0, 0.73, 0.06, 0.14, 0, 0], [0.22, 0, 0], [-0.2, 0], [0.42, 1.02, 0.1], [-0.42, 1.02, 0.1], -0.2)], [0.93, pose([0, 0.75, 0.1, 0.2, 0, 0], [0.34, 0, 0], [-0.35, 0], [0.24, 1.2, 0.26], [-0.24, 1.2, 0.26], -0.35)], [1.55, pose([0, 0.6, -0.12, -0.24, 0, 0], [-0.55, 0, 0], [0.55, 0], [0.2, 0.62, -0.76], [-0.2, 0.62, -0.76], 0.2), 1], [2, pose([0, 0.44, -0.14, -0.4, 0, 0], [-0.75, 0, 0], [0.75, 0], [0.2, 0.18, -0.8], [-0.2, 0.18, -0.8], 0.3), 1], [2.5, pose([0, 0.44, -0.14, -0.4, 0, 0], [-0.78, 0, 0], [0.7, 0], [0.22, 0.15, -0.76], [-0.22, 0.15, -0.76], 0.3)], [3, STALK]],
  wurzelstoss: [[0, STALK], [0.4, pose([0, 0.42, 0.12, -0.3, 0, 0], [-0.62, 0, 0], [0.72, 0], [0.4, 0.05, -0.62], [-0.4, 0.05, -0.62], 0.1)], [0.95, pose([0, 0.34, 0.16, -0.32, 0, 0], [-0.7, 0, 0], [0.85, 0], [0.38, -0.02, -0.5], [-0.38, -0.02, -0.5], 0.1)], [1.4, pose([0, 0.44, 0.0, -0.1, 0, 0], [-0.2, 0, 0], [0.1, 0], [0.55, 0.55, -0.6], [-0.55, 0.55, -0.6], -0.5), 1], [2.3, pose([0, 0.46, 0, -0.08, 0, 0], [-0.15, 0, 0], [0.1, 0], [0.58, 0.62, -0.58], [-0.58, 0.62, -0.58], -0.6)], [3, STALK]]
};
function sample(o, keys, t) { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++; const [a, A] = keys[i], [b, B, lin] = keys[i + 1]; let u = clamp((t - a) / (b - a), 0, 1); if (!lin) u = u * u * (3 - 2 * u); o.set(A); return mix(o, B, u); }

const _a = V(), _b = V(), _t = V(), _p = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
export class Wurzling {
  constructor(mgr, x, z, i, D = W0) {
    this.mgr = mgr; this.ctx = mgr.ctx; this.d = D; this.name = D.name; this.id = i; this.home = { x, z }; this.pos = V(x, mgr.ground(x, z), z); this.vel = V(); this.heading = Math.random() * TAU; this.foe = new Foe(D); this.scale = 0.94 + (i * 7 % 5) * 0.035;
    this.state = 'wandern'; this.st = 0; this.wait = Math.random() * 3; this.goal = { x, z }; this.dead = false; this.notice = 0; this.phase = Math.random(); this.orbit = i % 2 ? 1 : -1; this.attack = null; this.pause = 1; this.combatT = -99; this.hitT = -9; this.flinchT = -9; this.recoilT = -9; this.speed = 0; this.o = new Float32Array(IDLE); this.tmp = new Float32Array(NP); this.w = { run: 0, stalk: 0, atk: 0, limp: 0, alert: 0 }; this.gy = [0, 0]; this.ps = 0; this.barKey = ''; this.seed = i * 1.37; this.model = null; this.vis = false; this.debris = [R.rinde2, R.holz, R.rinde]; this.barY = 2.0; this.bau = 'mensch'; this.imp = new Impact();
  }
  get hp() { return this.foe.hp; } get maxHp() { return this.d.hp; } get aware() { return !['wandern', 'heimkehr', 'tot'].includes(this.state) && this.state !== 'bemerkt'; }
  get attacking() { return this.state === 'anlauf' || this.state === 'angriff'; }

  build() {
    const G = geos(), m = this.model = {}, mat = m.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, emissive: 0x000000 }), eye = m.eye = new THREE.MeshBasicMaterial({ color: 0xffb03a, toneMapped: false });
    const grp = (p, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; }, mesh = (p, g, q = mat) => { const o = new THREE.Mesh(g, q); o.castShadow = q === mat; o.receiveShadow = q === mat; p.add(o); return o; };
    m.root = new THREE.Group(); m.root.scale.setScalar(this.scale); m.pelvis = grp(m.root, 0, HIP, 0); mesh(m.pelvis, G.body); m.chest = grp(m.pelvis, 0, 0.12, 0); mesh(m.chest, G.chest); m.head = grp(m.chest, 0, 0.47, -0.14); mesh(m.head, G.head); mesh(m.head, G.eyes, eye);
    m.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mgr.halo, color: 0xff9a2a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.4 })); m.halo.position.set(0, 0.075, -0.18); m.halo.scale.set(0.42, 0.24, 1); m.head.add(m.halo);
    m.arms = [1, -1].map((s, i) => { const up = grp(m.chest, s * 0.27, 0.4, 0), low = grp(up, 0, -UP, 0), hand = grp(low, 0, -FO, 0); mesh(up, G.upper[i]); mesh(low, G.fore[i]); mesh(hand, G.hand[i]); return { up, low, hand }; });
    m.legs = [1, -1].map((s, i) => { const up = grp(m.pelvis, s * 0.12, -0.02, 0), low = grp(up, 0, -TH, 0), foot = grp(low, 0, -SN, 0); mesh(up, G.thigh[i]); mesh(low, G.shin[i]); mesh(foot, G.foot); return { up, low, foot }; });
    this.makeBar();
  }
  makeBar() {
    const m = this.model, c = document.createElement('canvas'); c.width = 160; c.height = 34; m.cv = c; m.tex = new THREE.CanvasTexture(c); m.tex.colorSpace = THREE.SRGBColorSpace; m.bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: m.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); m.bar.renderOrder = 18; m.bar.visible = false; this.ctx.scene.add(m.bar); this.ctx.scene.add(m.root);
  }
  show(v) { if (v && !this.model) this.build(); if (this.model && this.vis !== v) { this.vis = v; this.model.root.visible = v; if (!v) this.model.bar.visible = false; } }
  free() { const m = this.model; if (!m) return; this.ctx.scene.remove(m.root, m.bar); m.root.traverse(o => { if (o.material) o.material.dispose(); }); m.bar.material.dispose(); m.tex.dispose(); this.model = null; this.vis = false; }
  set(s) { this.state = s; this.st = 0; }
  sfx(n, o) { this.ctx.audio?.play(n, { pos: this.pos, ...o }); }

  // Treffer durch die Figur. hit: {damage, posture, ambush, bonus, dir:{x,z}}
  takeHit(hit) {
    if (this.dead) return null; const t = this.mgr.t, fx = this.ctx.fx, unaware = !hit.wurf && !this.aware && this.state !== 'heimkehr', r = this.foe.receive(hit, t, unaware); this.combatT = t; this.hitT = t; const dir = hit.dir || { x: 0, z: 0 };
    const p = _p.set(this.pos.x - dir.x * 0.25, this.pos.y + 1.05, this.pos.z - dir.z * 0.25), big = r.kind !== 'treffer', top = _b.set(this.pos.x, this.pos.y + 2.05, this.pos.z);
    fx?.splinters(p, { n: big ? 15 : 8, color: this.debris[0], color2: this.debris[1], dir }); if (!this.dry) fx?.leaves(p, big ? 7 : 3); if (!hit.by) { fx?.hitstop(r.killed ? 120 : big ? 95 : 62); fx?.shake(r.killed ? 0.55 : big ? 0.45 : 0.25); } this.sfx('treffer', { pitch: big ? 0.8 : 1, big: big || r.killed || r.broke, weapon: hit.weapon, tier: hit.tier });
    if (r.kind === 'hinterhalt') fx?.text('Hinterhalt!', top, { color: '#c9e08a', size: 1.1 }); else if (r.kind === 'konter' && (hit.bonus || 1) > 1) fx?.text('Konter!', top, { color: '#ffd873' });
    const heft = (hit.damage || 0) / 24; this.imp.hit(dir, this.heading, clamp(0.55 + heft * 0.45, 0.6, 1.6) * (big ? phys.impact.big : 1), hit.side || 0); this.lastBlow = { dir, side: hit.side || 0, kick: clamp(0.75 + heft * 0.25, 0.8, 1.35) * (big ? phys.ragdoll.kickBig : phys.ragdoll.kick) };
    if (this.far) { this.mgr.net.hit(this, hit); return r; } // der Besitzer entscheidet, was daraus wird
    if (hit.by) { this.T = hit.by; this.lockT = t + 4; }
    this.vel.x += dir.x * (big ? 3 : 2); this.vel.z += dir.z * (big ? 3 : 2);
    if (r.killed) { this.die(dir); return r; }
    if (r.broke) this.stagger(); else if (t - this.flinchT > 1.4 && !(this.attack && this.attack.a.class !== 'leicht' && this.state === 'angriff') && !this.foe.staggered(t)) { this.flinchT = t; if (this.state === 'angriff' && attackPhase(this.attack.a, this.attack.t)[0] === 'startup') { this.attack = null; this.set('umkreisen'); this.pause = rnd(0.5, 1); } }
    if (!this.aware) this.set('verfolgen'); this.mgr.alarm(this); return r;
  }
  stagger() { this.attack = null; this.foe.stagger(this.mgr.t); this.set('taumeln'); this.sfx('taumeln'); this.combatT = this.mgr.t; }
  die(dir) { const fx = this.ctx.fx, P = this.pos; this.dead = true; this.ctx.loot?.drop(this.type, this.d.tier || 1, P.x, P.z, { sure: this.d.tier === 4 }); this.attack = null; this.set('tot'); this.sfx('zerfall'); fx?.splinters(_a.set(P.x, P.y + 1.1, P.z), { n: 14, color: this.debris[2], color2: this.debris[0], size: 1.4, speed: 3.4, dir }); if (!this.dry) fx?.leaves(_a, 8); if (this.model) this.model.bar.visible = false; }
  // Der Besiegte fällt als Körper mit Gewicht, bleibt liegen und versinkt später im Boden
  corpse(dt) {
    const m = this.model, c = this.ctx; this.st += dt; if (!m) return; if (this.gone) return this.show(false);
    if (!this.rag) { const L = this.mgr.list.filter(e => e.rag && !e.rag.sinking).sort((a, b) => b.st - a.st); if (L.length >= crowd(c)) L[0].rag.sinking = 1e-3; const b = this.lastBlow || {}; this.rag = new Ragdoll(c, m.root, BAU[this.bau](m), { vel: this.vel, dir: b.dir, side: b.side, kick: b.kick, topple: this.bau === 'wolf' ? 4.5 : 0, at: this.barY * this.scale * 0.55, density: this.bau === 'fels' ? 2.6 : 0.8, water: c.player?._water ? (x, z) => c.player._water(x, z) : null }); m.mat.emissive.setRGB(0, 0, 0); }
    if (this.st > stay(c) && !this.rag.sinking) this.rag.sinking = 1e-3; this.rag.step(dt, movers(c)); const k = clamp(1 - this.st / 0.9, 0, 1); m.eye.color.multiplyScalar(Math.exp(-4 * dt)); if (m.halo) { m.halo.material.opacity = 0.3 * k; m.halo.visible = k > 0; } if (m.seed) m.seed.visible = false; if (m.stone) m.stone.visible = false;
    if (this.rag.sinking > SINK) { this.gone = true; this.rag = null; this.show(false); }
  }

  walkable(x, z) { const w = this.ctx.world; if (!w?.heightAt) return true; if (w.heightAt(x, z) < -0.5) return false; const n = w.normalAt?.(x, z); return !n || n[1] > 0.62; }
  // Stamm, Fels oder Mauer an dieser Stelle?
  solid(x, z, r) { const q = this.ctx.terrain?.collide?.(x, z, r); return !!q && Math.hypot(q[0] - x, q[1] - z) > 0.02; }
  // gewünschte Geschwindigkeit; weicht Wasser, Steilhang und Stämmen seitlich aus
  move(dx, dz, sp, dt, face = null, turn = 7) {
    if (this.far) return;
    const l = Math.hypot(dx, dz); if (l > 1e-4) { dx /= l; dz /= l; } else sp = 0;
    if (sp > 0) { const P = this.pos; let ok = this.walkable(P.x + dx * 1.1, P.z + dz * 1.1); if (!ok) for (const a of [0.8, -0.8, 1.5, -1.5]) { const c = Math.cos(a), s = Math.sin(a), x = dx * c - dz * s, z = dx * s + dz * c; if (this.walkable(P.x + x * 1.1, P.z + z * 1.1)) { dx = x; dz = z; ok = true; break; } } if (!ok) sp = 0; this.blocked = !ok;
      if (ok && this.solid(P.x + dx, P.z + dz, 0.42)) for (const a of [0.5, 1, 1.5, -0.5, -1, -1.5]) { const c = Math.cos(a), s = Math.sin(a) * this.orbit, x = dx * c - dz * s, z = dx * s + dz * c; if (!this.solid(P.x + x, P.z + z, 0.42) && this.walkable(P.x + x * 1.1, P.z + z * 1.1)) { dx = x; dz = z; break; } } }
    for (const e of this.mgr.list) { if (e === this || e.dead) continue; const x = this.pos.x - e.pos.x, z = this.pos.z - e.pos.z, d = x * x + z * z; if (d < 1.7 && d > 1e-5) { const k = (1.3 - Math.sqrt(d)) * 5 * dt / Math.sqrt(d); this.vel.x += x * k; this.vel.z += z * k; } }
    const ax = dx * sp - this.vel.x, az = dz * sp - this.vel.z, al = Math.hypot(ax, az), k = Math.min(1, 16 * dt / (al || 1)); this.vel.x += ax * k; this.vel.z += az * k;
    const goal = face ?? (sp > 0.2 ? Math.atan2(-dx, -dz) : null); if (goal !== null) this.heading = wrapAngle(this.heading + wrapAngle(goal - this.heading) * (1 - Math.exp(-turn * dt)));
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt; const c = this.ctx.terrain?.collide?.(nx, nz, 0.42); if (c) { nx = c[0]; nz = c[1]; } if (!this.walkable(nx, nz) && this.walkable(this.pos.x, this.pos.z)) { this.vel.x *= 0.2; this.vel.z *= 0.2; } else { this.pos.x = nx; this.pos.z = nz; }
    const T = this.ctx.player; if (T && T.mode === 'land') { const x = this.pos.x - T.pos.x, z = this.pos.z - T.pos.z, d = Math.hypot(x, z); if (d < 0.75 && d > 1e-4 && !T.iframes) { this.pos.x += x / d * (0.75 - d); this.pos.z += z / d * (0.75 - d); } }
    this.pos.y = damp(this.pos.y, this.mgr.ground(this.pos.x, this.pos.z), 25, dt); this.speed = Math.hypot(this.vel.x, this.vel.z);
  }

  think(dt) {
    const T = this.mgr.target(this), P = this.pos, t = this.mgr.t, dx = T ? T.pos.x - P.x : 999, dz = T ? T.pos.z - P.z : 0, d = Math.hypot(dx, dz) || 1e-3, live = !!T && (T.mode === 'land' || T.mode === 'schwimmen'), toT = Math.atan2(-dx, -dz), home = Math.hypot(P.x - this.home.x, P.z - this.home.z); this.st += dt; this.foe.update(dt);
    if (this.foe.staggered(t)) { if (this.state !== 'taumeln') this.set('taumeln'); this.move(0, 0, 0, dt); return; }
    if (this.aware && this.state !== 'angriff' && (!live || home > this.d.leash || d > this.d.sight * 2) && t > (this.lureT || -9)) { this.set('heimkehr'); this.attack = null; }
    switch (this.state) {
      case 'wandern': case 'heimkehr': {
        const back = this.state === 'heimkehr', gx = back ? this.home.x : this.goal.x, gz = back ? this.home.z : this.goal.z, gd = Math.hypot(gx - P.x, gz - P.z);
        if (back) { this.foe.hp = Math.min(this.d.hp, this.foe.hp + 9 * dt); if (gd < 2 || this.st > 40) { this.set('wandern'); this.wait = 2; this.goal = { ...this.home }; } }
        if (gd < 0.8 || (this.blocked && !back)) { this.wait -= dt; this.move(0, 0, 0, dt); if (this.wait <= 0) { const a = Math.random() * TAU, r = rnd(2, 9); this.goal = { x: this.home.x + Math.cos(a) * r, z: this.home.z + Math.sin(a) * r }; this.wait = rnd(1.5, 5); this.blocked = false; } } else this.move(gx - P.x, gz - P.z, back ? 3.2 : 1.15, dt, null, 3);
        // Bemerken: Sichtkegel vorn, Schritte im Nahbereich
        const see = live && d < this.d.sight && Math.abs(wrapAngle(toT - this.heading)) < 1.15, hear = live && d < (T.speed > 6 ? 9 : T.speed > 3.2 ? 4 : 1.6); if ((see || hear) && Math.abs(T.pos.y - P.y) < 9 && !(back && this.st < 3) && Math.hypot(T.pos.x - this.home.x, T.pos.z - this.home.z) < this.d.leash) { this.notice += dt * (d < 7 ? 2.6 : 1.3); if (this.notice > 0.7) { this.set('bemerkt'); this.notice = 0; this.sfx('knurren'); } } else this.notice = Math.max(0, this.notice - dt); break;
      }
      case 'bemerkt': this.move(0, 0, 0, dt, toT, 9); if (this.st > 0.65) { this.set('verfolgen'); this.mgr.alarm(this); } break;
      case 'taumeln': this.set('umkreisen'); this.pause = rnd(0.4, 0.9); break;
      case 'verfolgen': this.combatT = t; this.move(dx, dz, this.d.speed, dt); if (d < AI.circle + 0.8) { this.set('umkreisen'); this.pause = rnd(0.15, 0.8); } break;
      case 'umkreisen': {
        this.combatT = t; if (d > AI.circle + 3) { this.set('verfolgen'); break; } if (this.blocked) { this.orbit *= -1; this.blocked = false; } if (Math.random() < dt * 0.25) this.orbit *= -1;
        const r = clamp((d - AI.circle) * 0.9, -1, 1), ux = dx / d, uz = dz / d; this.move(ux * r - uz * this.orbit * 0.75, uz * r + ux * this.orbit * 0.75, lerp(1.5, 3, Math.abs(r)), dt, toT, 9);
        this.pause -= dt; if (this.pause <= 0 && T.mode === 'land' && this.mgr.attackers() < AI.maxAttackers) { const A = this.pick(); this.attack = { a: A, t: 0, p: 0, done: false, cue: false }; this.set('anlauf'); } break;
      }
      case 'anlauf': { this.combatT = t; const A = this.attack.a; this.move(dx, dz, this.d.speed * 0.95, dt, toT, 10); if (d < A.range * 0.82) { this.set('angriff'); this.cue(A); } else if (this.st > 2.2 || T.mode !== 'land') { this.attack = null; this.set('umkreisen'); this.pause = 0.6; } break; }
      case 'angriff': this.strike(dt, dx, dz, d, toT); break;
    }
  }
  pick() { const A = this.d.attacks; let s = 0; for (const a of A) s += a === this.last ? a.weight * 0.4 : a.weight; let r = Math.random() * s; for (const a of A) { r -= a === this.last ? a.weight * 0.4 : a.weight; if (r <= 0) return this.last = a; } return A[0]; }
  cue(A) { this.sfx('cue_' + A.class); }
  strike(dt, dx, dz, d, toT) {
    const k = this.attack, A = k.a, fx = this.ctx.fx, before = k.t; k.t += dt; const [ph, u] = attackPhase(A, k.t), hx = -Math.sin(this.heading), hz = -Math.cos(this.heading); this.combatT = this.mgr.t;
    let sp = 0; if (A.class === 'leicht' && ph === 'startup' && u > 0.7 && d > 1.2) sp = 3.4; if (A.class === 'schwer' && ph === 'startup' && u > 0.75 && d > 1.3) sp = 3;
    this.move(hx, hz, sp, dt, ph === 'startup' && u < 0.78 ? toT : this.heading, 6);
    if (A.class === 'unblockbar' && ph === 'startup') { if (!k.crack && u > 0.25) { k.crack = this.mgr.crack(this); fx?.glow(_a.set(this.pos.x + hx * 0.35, this.pos.y + 0.75, this.pos.z + hz * 0.35), [1, 0.13, 0.05], 0.3); } if (Math.random() < dt * 14) fx?.dust(_a.set(this.pos.x + hx * rnd(0.6, 0.6 + 2.4 * u), this.pos.y, this.pos.z + hz * rnd(0.6, 0.6 + 2.4 * u)), 1, { size: 0.12 }); }
    const p0 = (before - A.startup) / A.active, p1 = (k.t - A.startup) / A.active;
    if (p1 >= 0 && !k.snd) { k.snd = true; if (A.class === 'unblockbar') { this.mgr.burst(this, k.crack); this.sfx('stampf'); fx?.shake(0.25 * clamp(1.6 - d / 8, 0, 1)); } else this.sfx('schlag', { pitch: A.class === 'schwer' ? 0.7 : 1 }); }
    if (p1 >= 0.95 && A.class === 'schwer' && !k.dust) { k.dust = true; this.sfx('stampf', { vol: 0.7 }); fx?.dust(_a.set(this.pos.x + hx * 1.3, this.pos.y, this.pos.z + hz * 1.3), 9, { size: 0.28 }); }
    const T = this.ctx.player; if (p1 > 0 && p0 < 1 && !k.done && T && T.alive !== false && T.mode === 'land' && Math.abs(T.pos.y - this.pos.y) < (A.class === 'unblockbar' ? 0.9 : 1.7) && sweepHit(this.pos.x, this.pos.z, this.heading, A.arc, p0, p1, A.range, T.pos.x, T.pos.z, 0.32)) {
      k.done = true; const r = T.damage(A.damage, { class: A.class, from: this.pos, attacker: this, knock: A.class === 'schwer' ? 1.5 : 1 });
      if (r && (r.result === 'perfekt' || r.result === 'pariert')) { if (this.far) { this.mgr.net.parried(this, r); this.recoilT = this.mgr.t; } else if (this.parried(r)) return; }
      else if (r && r.result === 'ausgewichen') k.done = false; else if (r?.result === 'block') this.bounce();
    }
    if (ph === 'ende') { this.attack = null; this.set('umkreisen'); this.pause = rnd(...AI.attackPause); if (Math.random() < 0.4) this.orbit *= -1; }
  }

  bounce() { this.imp.hit({ x: Math.sin(this.heading), z: Math.cos(this.heading) }, this.heading, phys.clash.block, -0.5); (this.back ||= new Rebound()).start(this.attack, this.ak ?? 1.5, 0.8); } // Der Schlag prallt am Schild ab, nur sichtbar
  parried(r) { // true: taumelt
    const hx = -Math.sin(this.heading), hz = -Math.cos(this.heading), k = this.attack; this.vel.x -= hx * 3; this.vel.z -= hz * 3; this.imp.hit({ x: -hx, z: -hz }, this.heading, r.result === 'perfekt' ? 1.5 : 0.9, -0.6); if (r.foeStagger || this.foe.addPosture(r.foePosture, this.mgr.t)) { this.stagger(); return true; }
    this.recoilT = this.mgr.t; if (k) { const A = k.a; k.t = A.startup + A.active + A.recovery * 0.25; k.done = true; } return false;
  }
  // Koop: Gegner eines Mitspielers. Lage und Angriff kommen von dort, Treffer auf die eigene Figur werden hier geprüft, damit Parieren ohne Verzögerung klappt.
  follow(dt) {
    const n = this.net, P = this.pos, t = this.mgr.t; if (!n) return; this.st += dt; n.age += dt; const u = Math.min(n.age, 0.25), k = 1 - Math.exp(-12 * dt), ox = P.x, oz = P.z;
    P.x += (n.x + n.vx * u - P.x) * k; P.z += (n.z + n.vz * u - P.z) * k; P.y = damp(P.y, this.mgr.ground(P.x, P.z), 25, dt); if (Math.hypot(n.x - P.x, n.z - P.z) > 8) { P.x = n.x; P.z = n.z; }
    this.heading = wrapAngle(this.heading + wrapAngle(n.heading - this.heading) * k); if (dt > 0) { this.vel.x = damp(this.vel.x, clamp((P.x - ox) / dt, -9, 9), 14, dt); this.vel.z = damp(this.vel.z, clamp((P.z - oz) / dt, -9, 9), 14, dt); } this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (n.fresh) { n.fresh = false; this.foe.hp = n.hp; this.foe.posture.value = n.posture;
      if (n.state === 'tot') return this.die({ x: 0, z: 0 });
      if (n.state !== this.state) { if (n.state === 'taumeln') { this.foe.staggerUntil = t + this.d.stagger; this.sfx('taumeln'); } else if (this.state === 'taumeln') this.foe.staggerUntil = -99; if (n.state === 'bemerkt') this.sfx('knurren'); this.set(n.state); if (n.state !== 'angriff') this.attack = null; }
      const a = this.d.attacks[n.atk]; if (a && n.state === 'angriff' && n.atkN !== this.atkN) { this.atkN = n.atkN; this.attack = { a, t: n.atkT, p: 0, done: false }; this.cue(a); } }
    if (this.aware) this.combatT = t; const T = this.ctx.player, dx = T.pos.x - P.x, dz = T.pos.z - P.z; if (this.state === 'angriff' && this.attack) this.strike(dt, dx, dz, Math.hypot(dx, dz) || 1e-3, this.heading);
  }

  animate(dt) {
    const m = this.model, o = this.o, T = this.tmp, w = this.w, t = this.mgr.t + this.seed, P = this.pos, sp = this.speed, mt = this.mgr.t; if (!m) return;
    if (this.dead) return this.corpse(dt);
    const to = (k, v, r) => w[k] = damp(w[k], v, r, dt), stag = this.foe.staggered(mt); to('run', smooth(1.4, 3.8, sp), 9); to('stalk', this.state === 'umkreisen' || this.state === 'anlauf' ? 1 : 0, 7); to('atk', this.state === 'angriff' ? 1 : 0, this.state === 'angriff' ? 18 : 9); to('limp', stag ? 1 : 0, 13); to('alert', this.state === 'bemerkt' ? 1 : 0, 12);
    const br = Math.sin(t * 1.9), L = 0.7 + 0.36 * sp, duty = Math.min(0.64, 0.72 / L); this.phase = (this.phase + sp / L * dt) % 1; const mv = clamp(sp / 0.9, 0, 1), sw = Math.sin((this.phase - duty / 2) * TAU + Math.PI / 2);
    o.set(IDLE); mix(o, STALK, w.stalk); mix(o, RUN, w.run); o[6] += br * 0.03; o[12] += br * 0.015; o[15] += br * 0.015; o[8] += Math.sin(t * 0.8) * 0.04 + sw * 0.07 * mv; o[10] += Math.sin(t * 0.53) * 0.25 * (1 - w.stalk) * (1 - w.run); o[7] += sw * -0.18 * mv; o[4] += sw * 0.1 * mv; o[13] += sw * 0.22 * mv; o[16] -= sw * 0.22 * mv; o[1] -= Math.cos((this.phase - duty / 2) * 2 * TAU) * 0.022 * mv;
    if (w.alert > 0.01) mix(o, ALERT, w.alert);
    if (w.atk > 0.01) { if (this.attack && this.state === 'angriff') { const [p, u] = attackPhase(this.attack.a, this.attack.t); this.ak = p === 'startup' ? u : p === 'active' ? 1 + u : p === 'recovery' ? 2 + u : 3; this.aid = this.attack.a.id; } { const K = KEYS[this.aid] || KEYS.leicht; this.back?.step(dt, this.attack); if (this.back) this.back.sample(T, this.ak ?? 3, (q, a) => sample(q, K, a), mix); else sample(T, K, this.ak ?? 3); } if (this.attack && this.ak < 1) { const q = this.ak * this.ak * 0.014; T[11] += Math.sin(t * 47) * q; T[14] += Math.sin(t * 43) * q; T[8] += Math.sin(t * 39) * q; } mix(o, T, w.atk); }
    { const g = mt - this.recoilT; if (g < 0.6) mix(o, RECOIL, g < 0.06 ? g / 0.06 : 1 - smooth(0.25, 0.6, g)); } { const g = mt - this.flinchT; if (g < 0.35) mix(o, FLINCH, 0.45 * (g < 0.05 ? g / 0.05 : 1 - smooth(0.12, 0.35, g))); }
    if (w.limp > 0.01) { T.set(LIMP); const s = mt - (this.foe.staggerUntil - this.d.stagger); mix(T, RECOIL, 1 - smooth(0.12, 0.45, s)); T[8] += Math.sin(t * 3.4) * 0.12; T[5] += Math.sin(t * 3.4 + 1) * 0.05; T[10] += Math.sin(t * 2.6) * 0.3; mix(o, T, w.limp); }
    this.imp.step(dt); this.imp.pose(o);
    m.root.position.copy(P); m.root.rotation.y = this.heading; const cs = Math.cos(this.heading), sn = Math.sin(this.heading), lx = sp > 0.05 ? (this.vel.x * cs - this.vel.z * sn) / sp : 0, lz = sp > 0.05 ? (this.vel.x * sn + this.vel.z * cs) / sp : -1, near = this.cd < 40; let low = 0; const F = this.F ||= [{}, {}], sc = this.scale;
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, f = (this.phase + i * 0.5) % 1, S = L * duty / sc; let off, up = 0; if (f < duty) off = 0.5 - f / duty; else { const u = (f - duty) / (1 - duty); off = -0.5 + u * u * (3 - 2 * u); up = Math.sin(Math.PI * u) * (0.1 + 0.08 * w.run) * mv; } const q = F[i], st = (w.atk + w.stalk * 0.6) * 0.1; q.x = s * (0.19 + 0.05 * w.atk) + lx * off * S * mv; q.z = 0.02 + lz * off * S * mv + s * st * (1 - mv); if (near) { const X = q.x * sc, Z = q.z * sc; this.gy[i] = damp(this.gy[i], clamp((this.mgr.ground(P.x + X * cs + Z * sn, P.z - X * sn + Z * cs) - P.y) / sc, -0.35, 0.35), 25, dt); } low = Math.min(low, this.gy[i]); q.y = this.gy[i] + ANK + up; q.r = up * -2; }
    m.pelvis.position.set(o[0], o[1] + low * 0.9, o[2]); m.pelvis.quaternion.setFromEuler(_e.set(o[3], o[4], o[5])); m.chest.quaternion.setFromEuler(_e.set(o[6], o[7], o[8])); m.head.quaternion.setFromEuler(_e.set(o[9], o[10], 0)); _q.copy(m.pelvis.quaternion).invert();
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, g = m.legs[i], q = F[i]; _t.set(q.x, q.y, q.z).sub(m.pelvis.position).applyQuaternion(_q).sub(g.up.position); ik2(g.up, g.low, TH, SN, _t, _a.set(s * 0.45, 0, -1)); g.foot.quaternion.copy(_q2.copy(m.pelvis.quaternion).multiply(g.up.quaternion).multiply(g.low.quaternion).invert()).multiply(_q2.setFromEuler(_e.set(q.r, -s * 0.25, 0))); const a = m.arms[i], j = 11 + i * 3; _t.set(o[j], o[j + 1], o[j + 2]).sub(a.up.position); ik2(a.up, a.low, UP, FO, _t, _a.set(s * 0.8, 0.1, 0.55)); a.hand.rotation.x = o[17]; }
    // Augen und Glut: bernstein, bei unblockbar rot, beim Taumeln matt
    const A = this.state === 'angriff' ? this.attack?.a : null, red = A?.class === 'unblockbar' && this.ak < 2 ? smooth(0, 0.3, this.ak) * (0.75 + 0.25 * Math.sin(mt * 26)) : 0, fl = clamp(1 - (mt - this.hitT) / 0.13, 0, 1), hot = A && this.ak < 1 ? smooth(0, 0.6, this.ak) : 0, dim = stag ? 0.35 : this.aware ? 1 : 0.7;
    m.eye.color.setRGB(lerp(1, 1.3, hot) * dim, lerp(0.48, 0.06, red) * dim * (1 + hot * 0.25), lerp(0.06, 0.03, red) * dim); m.mat.emissive.setRGB(red * 0.13 + fl * 0.17, red * 0.008 + fl * 0.13, red * 0.004 + fl * 0.09); m.halo.material.color.setRGB(1, lerp(0.5, 0.08, red), lerp(0.12, 0.03, red)); m.halo.material.opacity = (0.3 + hot * 0.35 + red * 0.35) * dim; const hs = 1 + hot * 0.6 + red * 1.6; m.halo.scale.set(0.42 * hs, 0.24 * hs, 1);
    this.drawBar();
  }
  drawBar() {
    const m = this.model, mt = this.mgr.t, P = this.pos, sc = this.scale, stag = this.foe.staggered(mt), bar = m.bar, far = mt - (this.barT ?? -9) < 7, on = mt - this.combatT < 5 && (this.cd < 32 || far); bar.visible = on; if (on) { const a = Math.round(this.foe.hp / this.d.hp * 100), b = stag ? 100 : Math.round(this.foe.posture.share * 50) * 2, key = a + '|' + b + stag; if (key !== this.barKey) { this.barKey = key; const g = m.cv.getContext('2d'); g.clearRect(0, 0, 160, 34); g.fillStyle = 'rgba(18,15,12,.78)'; g.beginPath(); g.roundRect(2, 3, 156, 17, 5); g.fill(); g.fillStyle = '#b8402f'; g.fillRect(6, 7, 148 * a / 100, 9); g.fillStyle = 'rgba(255,220,190,.28)'; g.fillRect(6, 7, 148 * a / 100, 3); if (b) { g.fillStyle = 'rgba(18,15,12,.7)'; g.beginPath(); g.roundRect(20, 22, 120, 9, 4); g.fill(); g.fillStyle = stag ? '#ffd873' : '#e0a03c'; const q = 114 * b / 100; g.fillRect(80 - q / 2, 24, q, 5); } m.tex.needsUpdate = true; } const s = 0.058 * clamp(this.cd, 4, far ? 14 + Math.max(0, this.cd - 14) * 0.8 : 14) ** 0.8; bar.position.set(P.x, P.y + this.barY * sc + 0.1, P.z); bar.scale.set(s * 4.7, s, 1); }
  }
}

// Fernkämpfer: hält Abstand, wirft leuchtende Dornen. Ein Parry schickt sie zurück.
const D1 = data.enemies.dornspucker, PJ = data.projectile; KEYS.schuss = KEYS.salve = KEYS.wurf; let BLOOM = null;
function bloom() { // Blütenkragen hinter dem Kopf
  if (BLOOM) return BLOOM; const parts = [];
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 9; i++) { const l = ring ? 0.3 : 0.44, g = ball(0.5, 1); g.scale(0.17, l, 0.05); g.translate(0, l * 0.5 + 0.12, 0); g.rotateX(ring ? -0.62 : -0.32); g.rotateZ((i + ring * 0.5) / 9 * TAU + Math.sin(i * 5) * 0.06); g.translate(0, 0.06, 0.09 - ring * 0.05); parts.push([g, (x, y) => Math.hypot(x, y - 0.06) > (ring ? 0.27 : 0.4) ? 0xe58fb0 : ring ? 0xb04a86 : 0x7c2f68]); }
  return BLOOM = bake(parts, 0.1);
}
class Dornspucker extends Wurzling {
  constructor(mgr, x, z, i) { super(mgr, x, z, i, D1); this.scale *= 0.92; this.ranged = true; }
  build() {
    super.build(); const m = this.model; m.mat.color.set(0xc3cf9c); const f = new THREE.Mesh(bloom(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })); f.castShadow = true; m.head.add(f);
    m.seed = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mgr.halo, color: 0xc8ff5a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })); m.seed.position.set(0, -0.2, -0.05); m.seed.visible = false; m.arms[0].hand.add(m.seed);
  }
  sees() { // freie Schusslinie: kein Hügel, kein Stamm; fünfmal je Sekunde geprüft
    if (this.mgr.t < (this.seeT || 0)) return this.seen; this.seeT = this.mgr.t + 0.2; return this.seen = this.clearShot(); }
  clearShot() { const T = (this.T || this.ctx.player).pos, P = this.pos, L = Math.hypot(T.x - P.x, T.z - P.z); for (let s = 0.9; s < L - 0.5; s += 0.4) if (this.solid(lerp(P.x, T.x, s / L), lerp(P.z, T.z, s / L), 0.25)) return false; for (let i = 1; i < 8; i++) { const u = i / 8; if (this.mgr.ground(lerp(P.x, T.x, u), lerp(P.z, T.z, u)) > lerp(P.y, T.y, u) + 1.25) return false; } return true; }
  think(dt) {
    if (this.state !== 'umkreisen' && this.state !== 'verfolgen') return super.think(dt);
    const T = this.mgr.target(this), P = this.pos, dx = T.pos.x - P.x, dz = T.pos.z - P.z, d = Math.hypot(dx, dz) || 1e-3, home = Math.hypot(P.x - this.home.x, P.z - this.home.z), t = this.mgr.t;
    if (this.foe.staggered(t) || T.mode !== 'land' && T.mode !== 'schwimmen' || home > this.d.leash || d > this.d.sight * 2) return super.think(dt);
    this.st += dt; this.foe.update(dt); this.combatT = t; const toT = Math.atan2(-dx, -dz), ux = dx / d, uz = dz / d, see = this.sees();
    if (this.blocked) { this.orbit *= -1; this.blocked = false; } if (Math.random() < dt * 0.2) this.orbit *= -1;
    const r = d < this.d.tooClose ? -1 : !see ? 1 : clamp((d - this.d.distance) * 0.35, -0.7, 1), side = this.orbit * (Math.abs(r) > 0.8 ? 0.35 : 0.7); this.move(ux * r - uz * side, uz * r + ux * side, d < this.d.tooClose ? 3.3 : lerp(1.3, this.d.speed, Math.abs(r)), dt, toT, 8);
    this.pause -= dt; if (this.pause > 0 || T.mode !== 'land') return; const A = this.d.attacks;
    if (d < this.d.meleeRange) { if (this.mgr.attackers() < AI.maxAttackers) { this.attack = { a: A[0], t: 0, p: 0, done: false }; this.set('angriff'); this.cue(A[0]); } }
    else if (see && d < A[1].range && this.mgr.shooters() < AI.maxShooters) { const a = Math.random() * (A[1].weight + A[2].weight) < A[1].weight ? A[1] : A[2]; this.attack = { a, t: 0, left: a.shots }; this.set('angriff'); this.cue(a); }
  }
  strike(dt, dx, dz, d, toT) {
    const k = this.attack, A = k.a; if (A.class !== 'projektil') return super.strike(dt, dx, dz, d, toT);
    k.t += dt; this.combatT = this.mgr.t; if (this.far) { if (k.t >= A.startup + A.active * 0.5) k.fired = true; return; } const ph = attackPhase(A, k.t)[0]; this.move(0, 0, 0, dt, toT, ph === 'startup' ? 9 : 3);
    if ((this.T || this.ctx.player).mode !== 'land' && ph === 'startup') { this.attack = null; this.set('umkreisen'); return; }
    if (k.t >= A.startup + A.active * 0.5 && !k.fired) { k.fired = true; k.left--; this.mgr.shoot(this, A); }
    if (k.fired && k.left > 0 && k.t >= A.startup + A.active) { k.fired = false; k.t = A.startup + A.active * 1.5 - A.rhythm; }
    if (ph === 'ende') { this.attack = null; this.set('umkreisen'); this.pause = rnd(1.1, 2.4); }
  }
  animate(dt) {
    super.animate(dt); const m = this.model; if (!m || this.dead) return; const k = this.state === 'angriff' && this.attack?.a.class === 'projektil' ? this.attack : null, on = k && !k.fired, u = on ? clamp(k.t / k.a.startup, 0, 1) : 0, stag = this.foe.staggered(this.mgr.t), g = stag ? 0.35 : 1;
    m.eye.color.setRGB(0.55 * g * (1 + u), 1.0 * g * (1 + u), 0.25 * g); m.halo.material.color.setRGB(0.55, 1, 0.25); m.seed.visible = !!on; if (on) m.seed.scale.setScalar(0.25 + u * 0.75 + Math.sin(this.mgr.t * 40) * 0.05 * u);
  }
}
export const SHOT = { dorn: { geo: 'dorn', core: 0xf2ffc0, halo: 0xb8ff4a, trail: [0.6, 1, 0.2], bits: [0x8fae3c, 0xd9f08a] }, fels: { geo: 'fels', core: 0x6b6a62, halo: 0xff8a3a, trail: [1, 0.45, 0.12], bits: [0x6b6a62, 0x8d8b80] } };
export const TYPES = { wurzling: Wurzling, dornspucker: Dornspucker };

export class Enemies {
  constructor(ctx) {
    this.ctx = ctx; this.t = 0; this.halo = haloTexture(); this.list = []; this.spawns = assignFoes(ctx.world).map((s, i) => ({ ...s, i, live: false, dead: false })); this.scan = 0;
    const G = geos(), ct = crackTexture(), pg = new THREE.PlaneGeometry(0.9, 1); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, -0.5); this.fxs = Array.from({ length: 3 }, () => { const g = new THREE.Group(), crack = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: ct, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false })), sp = new THREE.Mesh(G.spikes, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); sp.castShadow = true; g.add(crack, sp); g.visible = false; ctx.scene.add(g); return { g, crack, sp, t: 0, on: false, up: false, owner: null }; });
    const tg = new THREE.ConeGeometry(0.075, 0.62, 5); tg.rotateX(-Math.PI / 2); this.shotGeo = { dorn: tg, fels: new THREE.DodecahedronGeometry(0.34) }; // Spitze zeigt nach -z
    this.shots = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xf2ffc0, toneMapped: false })), h = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.halo, color: 0xb8ff4a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })); h.scale.setScalar(1.5); m.add(h); m.visible = false; ctx.scene.add(m); return { m, h, on: false, dir: V(), t: 0, speed: 0, back: null, owner: null, a: null }; });
  }
  reshape(d) { // Wandelring: überstrichene Gegner verschwinden, neue warten im frischen Land
    const out = s => s.slice !== undefined && !d.live(s.slice); for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].src && out(this.list[i].src)) { this.list[i].free(); this.list.splice(i, 1); }
    if (this.spawns.some(out)) this.spawns = this.spawns.filter(s => !out(s)); for (const s of d.foes) this.spawns.push({ ...s, live: false, dead: false });
  }
  get alive() { let n = 0; for (const e of this.list) if (!e.dead) n++; return n; }
  ground(x, z) { return this.ctx.terrain?.groundAt?.(x, z) ?? this.ctx.world?.heightAt?.(x, z) ?? 0; }
  make(x, z, i, type) { const T = TYPES[type] ? type : 'wurzling', e = new TYPES[T](this, x, z, i); e.type = T; return e; }
  spawn(x, z, type) { const e = this.make(x, z, this.list.length, type); this.list.push(e); return e; }
  // Gegner entstehen erst, wenn die Figur näher kommt, und verschwinden weit weg wieder. Besiegte bleiben besiegt.
  populate(dt, P) {
    if ((this.scan -= dt) > 0) return; this.scan = 0.1; let near = null, nd = AI.spawnRange;
    for (const s of this.spawns) if (!s.live && !s.dead && !this.net?.claimed(s.i)) { const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < nd) { nd = d; near = s; } }
    if (near) { const e = this.make(near.x, near.z, near.i, near.type); e.src = near; e.nid = near.i; near.live = true; this.list.push(e); }
    for (let i = this.list.length - 1; i >= 0; i--) { const e = this.list[i], d = Math.hypot(e.pos.x - P.x, e.pos.z - P.z); if (e.dead && e.src) e.src.dead = true; if ((e.dead && (e.gone || e.st > (e.rag ? 30 : 4))) || d > AI.despawnRange) { e.free(); if (e.src) e.src.live = false; this.list.splice(i, 1); } }
  }
  target(e) { // nächster Spieler; wer zuschlägt, zieht den Gegner kurz auf sich
    const me = this.ctx.player, all = this.net?.figures(); if (!all?.length) return e.T = me; const ok = T => T.mode === 'land' || T.mode === 'schwimmen', D = T => Math.hypot(T.pos.x - e.pos.x, T.pos.z - e.pos.z);
    if (e.T !== me && !all.includes(e.T)) e.T = null; if (e.T && ok(e.T) && this.t < (e.lockT || 0)) return e.T;
    let b = e.T && ok(e.T) ? e.T : null, bd = b ? D(b) * 0.75 : 1e9; for (const T of [me, ...all]) if (T !== b && ok(T)) { const d = D(T); if (d < bd) { bd = d; b = T; } } return e.T = b || me;
  }
  attackers() { let n = 0; for (const e of this.list) if (e.attacking && e.attack?.a.class !== 'projektil') n++; return n; }
  shooters() { let n = 0; for (const e of this.list) if (e.state === 'angriff' && e.attack?.a.class === 'projektil') n++; return n; }
  alarm(src) { for (const e of this.list) if (e !== src && !e.far && !e.dead && !e.aware && e.state !== 'bemerkt' && Math.hypot(e.pos.x - src.pos.x, e.pos.z - src.pos.z) < AI.alarmRange) { e.set('bemerkt'); e.st = -rnd(0, 0.4); } }
  shoot(e, A) {
    const s = this.shots.find(s => !s.on), T = e.T || this.ctx.player; if (!s) return; const hx = -Math.sin(e.heading), hz = -Math.cos(e.heading), rx = -hz, rz = hx;
    s.m.position.set(e.pos.x + hx * 0.8 + rx * 0.2, e.pos.y + 1.35, e.pos.z + hz * 0.8 + rz * 0.2); const d = s.m.position.distanceTo(T.pos), k = d / (A.speed || PJ.speed) * PJ.lead;
    s.dir.set(T.pos.x + (T.vel?.x || 0) * k, T.pos.y + 1.15, T.pos.z + (T.vel?.z || 0) * k).sub(s.m.position).normalize(); this.launch(s, e, A); this.net?.shot(e, s, e.d.attacks.indexOf(A));
  }
  launch(s, e, A) {
    const L = SHOT[A.look] || SHOT.dorn; Object.assign(s, { on: true, t: 0, speed: A.speed || PJ.speed, back: null, owner: e, a: A, look: L }); s.m.geometry = this.shotGeo[L.geo]; s.m.material.color.set(L.core); s.h.material.color.set(L.halo); s.m.visible = true; s.m.lookAt(_a.copy(s.m.position).sub(s.dir)); e.sfx('schuss'); this.ctx.fx?.leaves(s.m.position, 2);
  }
  endShot(s, n = 5) { s.on = s.m.visible = false; if (n) this.ctx.fx?.splinters(s.m.position, { n, color: s.look.bits[0], color2: s.look.bits[1], size: s.look.geo === 'fels' ? 1.5 : 0.7 }); }
  updateShots(dt) {
    const T = this.ctx.player, fx = this.ctx.fx;
    for (const s of this.shots) {
      if (!s.on) continue; s.t += dt; if (s.t > PJ.life) { this.endShot(s, 0); continue; } const p = s.m.position, before = _p.copy(p);
      if (s.back && !s.owner.dead) { s.dir.set(s.owner.pos.x, s.owner.pos.y + 1.15, s.owner.pos.z).sub(p).normalize(); } // zurückgeschickte Dornen finden den Schützen
      p.addScaledVector(s.dir, s.speed * dt); s.m.lookAt(_a.copy(p).sub(s.dir)); s.trail = (s.trail || 0) + dt; if (s.trail > 0.045) { s.trail = 0; fx?.glow?.(before, s.back ? [1, 0.75, 0.25] : s.look.trail, 0.16); }
      const g = this.ground(p.x, p.z); if (p.y < g + 0.05) { this.endShot(s); fx?.dust(p, 3); continue; }
      const c = p.y - g < 3 ? this.ctx.terrain?.collide?.(p.x, p.z, 0.05) : null; if (c && Math.hypot(c[0] - p.x, c[1] - p.z) > 0.01) { this.endShot(s, 8); this.ctx.audio?.play('hack', { pos: p, vol: 0.5 }); continue; }
      if (s.back) { for (const e of this.list) if (!e.dead && e.vis && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 0.6 && p.y > e.pos.y - 0.2 && p.y < e.pos.y + 2.2) { e.takeHit({ damage: s.a.damage * s.back.damage, posture: s.back.posture, ambush: 1, dir: { x: s.dir.x, z: s.dir.z } }); this.endShot(s, 10); break; } continue; }
      if (T.mode !== 'land' && T.mode !== 'schwimmen' || Math.hypot(T.pos.x - p.x, T.pos.z - p.z) > PJ.radius || p.y < T.pos.y - 0.1 || p.y > T.pos.y + 2) continue;
      const r = T.damage(s.a.damage, { class: 'projektil', from: { x: T.pos.x - s.dir.x * 2, z: T.pos.z - s.dir.z * 2 }, knock: 0.6 }); if (!r || r.result === 'ausgewichen') continue;
      const b = PJ.reflect[r.result]; if (!b) { this.endShot(s); continue; }
      s.back = b; s.t = 0; s.speed = b.speed; p.y = T.pos.y + 1.3; s.dir.multiplyScalar(-1); p.addScaledVector(s.dir, 0.5); s.m.material.color.set(0xfff0c0); s.h.material.color.set(r.result === 'perfekt' ? 0xffc030 : 0xffe0a0); this.ctx.audio?.play('schuss', { pitch: 1.3 });
    }
  }
  crack(e) { const f = this.fxs.find(f => !f.on); if (!f) return null; f.on = true; f.up = false; f.t = 0; f.owner = e; f.g.position.copy(e.pos); f.g.rotation.y = e.heading; f.g.scale.setScalar(e.d.scale ? 1.4 : 1); const s = 2.6, gy = this.ground(e.pos.x - Math.sin(e.heading) * s, e.pos.z - Math.cos(e.heading) * s) - e.pos.y; f.g.rotation.order = 'YXZ'; f.g.rotation.x = Math.atan2(gy, s); f.g.visible = true; f.sp.visible = false; f.crack.visible = true; f.crack.position.set(0, 0.03, -0.45); return f; }
  burst(e, f) { if (!f) f = this.crack(e); if (!f) return; f.up = true; f.t = 0; f.sp.visible = true; const x = -Math.sin(e.heading), z = -Math.cos(e.heading); for (let i = 1; i < 5; i++) { _a.set(e.pos.x + x * i * 0.75, e.pos.y + 0.1, e.pos.z + z * i * 0.75); this.ctx.fx?.dust(_a, 3, { size: 0.24 }); this.ctx.fx?.splinters(_a, { n: 3, color: 0x4b3a28, color2: 0x5d4a33, speed: 3 }); } }
  update(dt) {
    dt = Math.min(dt, 0.05); this.t += dt; const P = this.ctx.player?.pos, C = this.ctx.camera?.position; if (!P) return; this.populate(dt, P);
    for (const e of this.list) {
      const d = e.pd = Math.hypot(e.pos.x - P.x, e.pos.z - P.z), near = this.net ? this.net.nearest(e.pos, d) : d;
      if (d > AI.drawRange) { e.show(false); if (e.dead) e.st += dt; else if (e.far) e.follow(dt); else if (near <= AI.activeRange) e.think(dt); continue; } if (e.dead) { if (e.vis) e.animate(dt); else e.st += dt; continue; }
      if (!e.vis) { e.pos.y = this.ground(e.pos.x, e.pos.z); e.show(true); e.cd = d; e.animate(0.016); } e.cd = C ? Math.hypot(e.pos.x - C.x, e.pos.y - C.y, e.pos.z - C.z) : d; if (e.far) e.follow(dt); else if (near > AI.activeRange) continue; else e.think(dt); if (!(d > 45 && (e.skip = !e.skip))) e.animate(d > 45 ? dt * 2 : dt);
    }
    this.updateShots(dt);
    for (const f of this.fxs) if (f.on) { f.t += dt; const m = f.crack.material; if (!f.up) { const o = f.owner; if (o.state !== 'angriff' || f.t > 1.5) { f.on = f.g.visible = false; continue; } if (f.t < 0.42) f.g.position.copy(o.pos), f.g.rotation.y = o.heading; f.crack.scale.set(1, 1, 0.4 + 2.35 * smooth(0, 0.6, f.t)); m.opacity = 0.55 + 0.35 * Math.sin(this.t * 24); } else { const u = f.t; f.sp.position.y = u < 0.09 ? lerp(-1.1, 0.05, u / 0.09) : -1.35 * smooth(0.5, 1.1, u); m.opacity = Math.max(0, 0.9 - u * 1.6); if (u > 1.1) f.on = f.g.visible = false; } }
  }
}
