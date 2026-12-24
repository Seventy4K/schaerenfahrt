// Darstellung von Steppe und Moor: Modelle, Tümpel, Schilf, Irrlichter und der Hinweis beim ersten Betreten.
import * as THREE from 'three';
import data from '../data/biomes.json';
import { rng, clamp, lerp, smooth, hash2 } from '../core/noise.js';
import { Build } from './terrain.js';

const _c = new THREE.Color(), hex = h => { _c.set(h); return [_c.r, _c.g, _c.b]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], TAU = Math.PI * 2;

// Schirmkiefer: schiefer, kahler Stamm in warmem Rot, flache Krone in Etagen
function umbrella(seed, far) {
  const b = new Build(seed), r = b.r, B1 = hex('#8a5434'), B2 = hex('#a8683f'), D = hex('#3c5230'), M = hex('#66793a'), T = hex('#a7a04e'), a0 = r() * TAU, lean = 0.7 + r() * 0.7, H = 5.4 + r() * 0.8, X = t => Math.cos(a0) * lean * t * t, Z = t => Math.sin(a0) * lean * t * t;
  b.tube([[-0.1, 0.44], [0.04, 0.3], [0.35, 0.22], [0.7, 0.17], [1, 0.09]].map(([t, q]) => ({ x: X(Math.max(0, t)), y: t * H, z: Z(Math.max(0, t)), r: q })), far ? 4 : 7, (t, i) => mul(i % 2 ? B1 : B2, 0.85 + 0.1 * (i % 3)), false);
  const top = far ? [[0, 0, 0, 2.7]] : [[0, 0.35, 0, 1.7], [1.5, -0.1, 0.4, 1.35], [-1.3, 0, 0.8, 1.4], [0.1, -0.25, -1.55, 1.3], [-0.7, -0.75, -0.9, 1.0]];
  for (const [x, y, z, s] of top) { const cx = X(1) + x, cy = H + y + 0.2, cz = Z(1) + z; if (!far) b.limb([X(0.72), H * 0.72, Z(0.72)], [cx, cy - 0.1, cz], 0.09, 0.035, 4, B1); b.blob(cx, cy, cz, s, far ? 0.95 : s * 0.42, s, far ? 0 : 1, 0.34, (n, q) => { const t = clamp(0.42 + n * 0.52 + (q - 0.5) * 0.3, 0, 1); return t < 0.5 ? mix(D, M, t * 2) : mix(M, T, t * 2 - 1); }); }
  return b.done();
}
function thorn(seed, far) { // sparriger, trockener Strauch
  const b = new Build(seed), r = b.r, w = hex('#8b7350'), l = hex('#b09a55'), g = hex('#7f8148');
  if (far) { b.blob(0, 0.35, 0, 0.6, 0.42, 0.6, 0, 0.5, (n, q) => mix(g, l, q)); return b.done(); }
  for (let i = 0; i < 9; i++) { const a = i * 2.4 + r(), d = 0.35 + r() * 0.45, h = 0.45 + r() * 0.5, e = [Math.cos(a) * d, h, Math.sin(a) * d]; b.limb([0, 0, 0], e, 0.03, 0.012, 3, mul(w, 0.8 + r() * 0.3)); b.blob(e[0], e[1], e[2], 0.2 + r() * 0.12, 0.13, 0.2 + r() * 0.12, 0, 0.6, (n, q) => mix(g, l, clamp(q * 0.7 + n * 0.4, 0, 1))); }
  return b.done();
}
function hoodoo(seed, far) { // Felsturm: vom Wind abgeschliffene Schichten mit Deckstein
  const b = new Build(seed), r = b.r, A = hex('#9c5f3b'), B = hex('#c58d58'), C = hex('#dcb27a'), n = far ? 6 : 10, L = 9, P = []; let x = 0, z = 0;
  for (let k = 0; k <= L; k++) { const t = k / L, neck = 1.45 - 1.0 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) + (k >= L - 2 ? 0.62 : 0) + (k === L ? -0.35 : 0) + (k % 2 ? 0.1 : -0.05); x += (r() - 0.5) * 0.18; z += (r() - 0.5) * 0.18; const ring = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, q = neck * (0.86 + r() * 0.28); ring.push([x + Math.cos(a) * q, -0.7 + t * 6.6 + (r() - 0.5) * 0.2, z + Math.sin(a) * q]); } P.push(ring); }
  for (let k = 0; k < L; k++) { const band = mix([A, B, C, B][(k + seed) % 4], B, 0.25); for (let i = 0; i < n; i++) { const j = (i + 1) % n, c = mul(band, 0.86 + r() * 0.22); b.tri(P[k][i], P[k + 1][i], P[k + 1][j], c); b.tri(P[k][i], P[k + 1][j], P[k][j], mul(c, 0.95)); } }
  for (let i = 0; i < n; i++) b.tri(P[L][i], [x, 6.15, z], P[L][(i + 1) % n], mul(C, 0.95 + r() * 0.1));
  if (!far) for (let i = 0; i < 4; i++) { const a = r() * TAU, d = 1.7 + r() * 0.8, s = 0.25 + r() * 0.35; b.blob(Math.cos(a) * d, s * 0.2, Math.sin(a) * d, s, s * 0.7, s, 0, 0.5, (q, u) => mix(A, B, u)); }
  return b.done();
}
function willow(seed, far) { // Moorweide: knorriger Stamm, hängende graugrüne Schleier
  const b = new Build(seed), r = b.r, W = hex('#4b4438'), W2 = hex('#5f5746'), D = hex('#39482f'), L = hex('#7d8a58'), lx = (r() - 0.5) * 0.9, lz = (r() - 0.5) * 0.9;
  b.tube([{ x: 0, y: -0.6, z: 0, r: 0.75 }, { x: 0, y: 0.25, z: 0, r: 0.46 }, { x: lx * 0.4, y: 1.5, z: lz * 0.2, r: 0.34 }, { x: lx, y: 2.9, z: lz, r: 0.3 }], far ? 4 : 8, (t, i) => mul(i % 2 ? W : W2, 0.8 + 0.12 * (i % 3)), true);
  const n = far ? 7 : 15; for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * 0.3, d = 1.1 + r() * 0.8, top = [lx + Math.cos(a) * d * 0.55, 3.7 + r() * 0.8, lz + Math.sin(a) * d * 0.55], mid = [lx + Math.cos(a) * d * 1.15, 3.1 + r() * 0.5, lz + Math.sin(a) * d * 1.15], low = [lx + Math.cos(a) * d * 1.35, 1.0 + r() * 1.0, lz + Math.sin(a) * d * 1.35], w = far ? 0.75 : 0.42, px = -Math.sin(a) * w, pz = Math.cos(a) * w, c0 = mul(mix(D, L, 0.55 + r() * 0.3), 1), c1 = mix(D, L, r() * 0.5);
    if (!far) b.limb([lx, 2.8, lz], top, 0.12, 0.03, 4, W); b.quad([top[0] - px, top[1], top[2] - pz], [top[0] + px, top[1], top[2] + pz], [mid[0] + px, mid[1], mid[2] + pz], [mid[0] - px, mid[1], mid[2] - pz], c0); b.tri([mid[0] - px, mid[1], mid[2] - pz], [mid[0] + px, mid[1], mid[2] + pz], low, c0, c0, c1);
    if (!far) b.tri([mid[0] - px * 1.5, mid[1] + 0.1, mid[2] - pz * 1.5], [mid[0] - px * 0.2, mid[1], mid[2] - pz * 0.2], [low[0] - px * 1.4, low[1] + 0.5, low[2] - pz * 1.4], c0, c0, c1);
  }
  b.blob(lx, 3.75, lz, 1.35, 0.75, 1.35, far ? 0 : 1, 0.4, (q, u) => mix(D, L, clamp(0.4 + q * 0.45 + (u - 0.5) * 0.3, 0, 1))); return b.done();
}
function dwarfPine(seed, far) { // Krummholz: niederliegende Bergkiefer
  const b = new Build(seed), r = b.r, D = hex('#24432f'), L = hex('#5d7f4a'), f = (n, q) => mix(D, L, clamp(0.35 + n * 0.5 + (q - 0.5) * 0.3, 0, 1));
  for (const [x, y, z, s] of far ? [[0, 0.4, 0, 1.15]] : [[0, 0.5, 0, 0.8], [0.9, 0.38, 0.3, 0.62], [-0.8, 0.4, -0.35, 0.66], [0.2, 0.36, -0.85, 0.55], [-0.3, 0.75, 0.2, 0.42]]) b.blob(x, y, z, s, s * 0.6, s, far ? 0 : 1, 0.5, f);
  return b.done();
}
function ribs(seed, far) { // Gerippe eines Riesen, halb im Boden: Rippenbogen, Wirbel, Schädel
  const b = new Build(seed), r = b.r, B1 = hex('#d9cfb4'), B2 = hex('#b7a988'), n = far ? 5 : 9;
  for (let i = 0; i < 8; i++) { const z = -5.6 + i * 1.6, k = Math.sin((i + 1.2) / 9.2 * Math.PI), h = 1.2 + 3.6 * k, w = 0.9 + 1.9 * k, broken = i === 5 ? 0.55 : 1;
    for (const s of [-1, 1]) { const pt = t => [s * w * Math.sin(t * Math.PI * 0.92), -0.5 + (h + 0.5) * Math.cos(t * Math.PI * 0.5) ** 0.8, z + 0.5 * t]; const m = (s > 0 ? broken : 1) * (i === 2 && s < 0 ? 0.7 : 1), from = 1 - m; for (let q = 0; q < n; q++) { const u = lerp(from * (s > 0 ? 1 : 0), 1, q / n), v = lerp(from * (s > 0 ? 1 : 0), 1, (q + 1) / n); b.limb(pt(u), pt(v), 0.17 - 0.08 * u, 0.17 - 0.08 * v, far ? 3 : 5, mix(B1, B2, r() * 0.8)); } }
    b.blob(0, h, z, 0.3, 0.34, 0.42, 0, 0.35, (q, u) => mix(B2, B1, u)); if (!far) b.limb([0, h, z], [0, h + 0.7, z - 0.25], 0.12, 0.04, 4, B2); }
  for (let i = 0; i < 4; i++) b.blob((i + 1) * 0.35, 0.75 - i * 0.22, 7.6 + i * 0.95, 0.26, 0.26, 0.36, 0, 0.3, (q, u) => mix(B2, B1, u));
  b.blob(0.3, 0.85, -8.6, 1.05, 0.95, 1.5, far ? 0 : 1, 0.18, (q, u) => mix(B2, B1, clamp(0.5 + q * 0.5, 0, 1))); b.blob(0.3, 0.35, -10.1, 0.62, 0.5, 1.1, far ? 0 : 1, 0.2, (q, u) => mix(B2, B1, u));
  if (!far) { const dark = hex('#3a3024'); for (const s of [-1, 1]) { b.blob(0.3 + s * 0.68, 1.1, -9.35, 0.32, 0.3, 0.34, 0, 0.1, () => dark); b.limb([0.3 + s * 0.8, 1.45, -8.1], [0.3 + s * 2.1, 2.0, -8.6], 0.24, 0.17, 6, B2); b.limb([0.3 + s * 2.1, 2.0, -8.6], [0.3 + s * 2.6, 2.9, -9.6], 0.17, 0.03, 6, B1); } }
  return b.done();
}
function pool() { const g = new THREE.CircleGeometry(1, 28); g.rotateX(-Math.PI / 2); g.computeBoundingSphere(); return g; }

export const MODELS2 = { schirmkiefer: [[umbrella, 4], [umbrella, 12], [umbrella, 29]], dornbusch: [[thorn, 6]], felsturm: [[hoodoo, 1], [hoodoo, 6]], weide: [[willow, 5], [willow, 14]], latsche: [[dwarfPine, 3]], gerippe: [[ribs, 8]], tuempel: [[pool, 0]] };
export const CAPS2 = { schirmkiefer: 160, dornbusch: 220, felsturm: 60, weide: 110, latsche: 260, gerippe: 4 };
export const FULL = { felsturm: 1, gerippe: 1 }; // Stämme und Steine ohne Wiegen im Wind

// Schwarzes Moorwasser: Himmel am flachen Blickwinkel, Torfbraun in der Tiefe, weicher Rand, träge Ringe
export function poolMaterial(U) {
  const m = new THREE.MeshPhongMaterial({ color: '#141c17', specular: '#8fa6a0', shininess: 90, transparent: true, depthWrite: false });
  m.onBeforeCompile = s => {
    s.uniforms.uT = U.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec3 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position.xz; vQ=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec3 vQ; uniform float uT;').replace('#include <normal_fragment_begin>', `
 float w1=sin(vQ.x*1.7+uT*.5+sin(vQ.z*1.3))*.5+sin(vQ.z*2.3-uT*.4+vQ.x*.6)*.5; vec3 wn=normalize(vec3(.035*w1,1.,.035*cos(vQ.x*1.9-vQ.z*1.4+uT*.45)));
 vec3 normal=normalize((viewMatrix*vec4(wn,0.)).xyz); vec3 nonPerturbedNormal=normal;`)
      .replace('#include <opaque_fragment>', `float fr=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.); outgoingLight+=mix(vec3(.0),fogColor,fr*.62);
 diffuseColor.a=(.80+.18*fr)*(1.-smoothstep(.9,1.,length(vP)));
 #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'tuempel'; return m;
}
export function reedTuft() { // Rohr mit braunen Kolben
  const p = [], c = [], n = [], r = rng(41), v = (a, k) => { p.push(...a); c.push(...k); n.push(0, 1, 0); }, G0 = [0.55, 0.62, 0.42], G1 = [1.2, 1.2, 0.75], K = [0.42, 0.2, 0.08];
  for (let i = 0; i < 8; i++) { const a = i * 2.4, d = 0.32 * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, h = 1.0 + r() * 0.8, l = 0.12 + r() * 0.22, w = 0.022, px = -Math.sin(a) * w, pz = Math.cos(a) * w, T = [x + Math.cos(a) * l, h, z + Math.sin(a) * l]; v([x - px, 0, z - pz], G0); v([x + px, 0, z + pz], G0); v(T, G1);
    if (i % 3 === 0) { const k = 0.017, y = h * 0.86, X = x + Math.cos(a) * l * 0.86, Z = z + Math.sin(a) * l * 0.86; for (const [q, s] of [[k, 0], [0, k]]) { v([X - q, y, Z - s], K); v([X + q, y, Z + s], K); v([X + q, y + 0.17, Z + s], K); v([X - q, y, Z - s], K); v([X + q, y + 0.17, Z + s], K); v([X - q, y + 0.17, Z - s], K); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}

const TEXT = { steppe: 'Bernsteinsteppe. Die Berge fangen den Regen ab, hier wächst nur noch goldenes Gras.', moor: 'Irrlichtmoor. Das Wasser steht still. Nachts tanzen Lichter über den Tümpeln.' };
export class Lebensraum {
  constructor(ctx, seen) {
    this.ctx = ctx; this.seen = { ...seen }; this.moor = 0; this.wait = 1; this.near = []; const n = this.n = data.lights.count, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 700 } }, vertexShader: 'attribute float aL; varying float vL; uniform float uH; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); vL=aL*(1.-smoothstep(60.,95.,-p.z)); gl_Position=projectionMatrix*p; gl_PointSize=clamp(uH*2./max(1.,-p.z),8.,170.); }', fragmentShader: 'varying float vL; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=exp(-d*d*9.)*.8+exp(-d*d*110.)*3.; gl_FragColor=vec4(vec3(.42,1.,.72)*a*vL*(1.-smoothstep(.8,1.,d)),1.); }' });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.visible = false; ctx.scene.add(this.points);
  }
  update(dt) {
    const c = this.ctx, f = c.focus, w = c.world; if (!f || !w.moorAt) return; const m = c.player?.mode === 'boot' ? 0 : w.moorAt(f.x, f.z);
    this.moor += (m - this.moor) * (1 - Math.exp(-dt * 0.8)); if (this.moor > 0.01) { const F = c.scene.fog; F.near *= 1 - 0.45 * this.moor; F.far *= 1 - 0.18 * this.moor; } // Moordunst
    if ((this.wait -= dt) < 0) { this.wait = 0.7; this.near = c.terrain.poolsNear(f.x, f.z, data.lights.reach);
      if (c.playing && c.player?.mode === 'land') for (const [k, v] of [['moor', m], ['steppe', w.dryAt(f.x, f.z)]]) if (v > 0.75 && !this.seen[k]) { this.seen[k] = 1; c.toast?.(TEXT[k], 6); } }
    const night = smooth(0.17, 0.27, Math.abs((c.day ?? 0.5) - 0.5)), on = this.points.visible = night > 0.01 && this.near.length > 0; if (!on) return;
    const P = this.points.geometry.attributes.position, L = this.points.geometry.attributes.aL, t = c.time ?? 0; this.mat.uniforms.uH.value = c.renderer.domElement.height;
    for (let i = 0; i < this.n; i++) { const k = this.near.length, q = this.near[i % k], h = hash2(5, q.id, (i / k) | 0), a = h * TAU + t * (0.1 + h * 0.13), d = (q.s + 1) * (0.35 + 0.65 * Math.abs(Math.sin(t * 0.07 + h * 40))); const lone = i >= k * 4; // höchstens vier Lichter je Tümpel
      const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; P.setXYZ(i, x, Math.max(q.y, w.heightAt(x, z)) + 0.75 + 0.4 * Math.sin(t * 0.6 + h * 30), z); L.setX(i, lone ? 0 : night * clamp(0.6 + 0.6 * Math.sin(t * (0.4 + h * 0.3) + h * 50), 0, 1)); }
    P.needsUpdate = L.needsUpdate = true;
  }
  save() { return this.seen; }
}
