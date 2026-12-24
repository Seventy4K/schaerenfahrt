// Belebtes Meer, Darstellung und Ereignisse: Treibgut, Wracks, Riffe mit Brandung, Fischschwärme, Möwen, Nebelbänke, Delfine und ein Wal.
// Die Verteilung liegt in core/sealife.js. main.js ruft update() direkt nach sky.update() auf (Nebeldichte).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SeaLayout } from '../core/sealife.js';
import { WAVE_GLSL } from '../core/ocean.js';
import { GROUND_GLSL } from './water.js';
import { clamp, lerp, rng, smooth } from '../core/noise.js';
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();

// Teile einfärben und zu einer Geometrie verschmelzen
export function tint(g, hex, vary = 0, r = Math.random) { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(hex); for (let i = 0; i < n; i += 3) { const k = 1 + (r() - 0.5) * vary; for (let j = 0; j < 9; j += 3) { a[i * 3 + j] = c.r * k; a[i * 3 + j + 1] = c.g * k; a[i * 3 + j + 2] = c.b * k; } } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); return g; }
export const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(_e.set(rx, ry, rz)).setPosition(x, y, z));
const box = (w, h, d, hex, x, y, z, rx, ry, rz, vary = 0.12) => place(tint(new THREE.BoxGeometry(w, h, d), hex, vary), x, y, z, rx, ry, rz);
const cyl = (a, b, h, n, hex, x, y, z, rx, ry, rz, vary = 0.12) => place(tint(new THREE.CylinderGeometry(a, b, h, n), hex, vary), x, y, z, rx, ry, rz);
export const tri = (pts, hex) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pts.length * 2), 2)); return tint(g, hex); };

const flotsamGeo = {
  planken: () => mergeGeometries([[-0.42, 0.05, 2.3, 0.06], [0, 0.02, 2.0, -0.05], [0.44, 0.07, 1.7, 0.12]].map(([x, y, l, a]) => box(0.36, 0.09, l, '#8d6b47', x, y, a * 2, 0, a, 0)).concat(box(1.5, 0.08, 0.2, '#6b4d31', 0, 0.13, 0.55, 0, 0.1, 0), cyl(0.045, 0.045, 1.5, 5, '#c9b687', 0, 0.14, -0.5, 0, 0.1, Math.PI / 2))),
  fass: () => mergeGeometries([cyl(0.44, 0.35, 0.5, 10, '#8a5a34', 0, 0.02, -0.25, Math.PI / 2, 0, 0), cyl(0.35, 0.44, 0.5, 10, '#8a5a34', 0, 0.02, 0.25, Math.PI / 2, 0, 0), ...[-0.33, 0.33].map(z => cyl(0.42, 0.42, 0.07, 10, '#43474a', 0, 0.02, z, Math.PI / 2, 0, 0))]),
  kiste: () => mergeGeometries([box(0.95, 0.72, 0.8, '#9a7446', 0, 0.06, 0), ...[-0.3, 0.42].map(y => box(1.03, 0.11, 0.88, '#6b4d31', 0, y, 0)), ...[-1, 1].map(s => box(0.12, 0.82, 0.88, '#6b4d31', s * 0.46, 0.06, 0)), box(0.2, 0.2, 0.04, '#c79a45', 0, 0.2, 0.45), cyl(0.04, 0.055, 2.7, 5, '#d9c9a0', 0.3, 1.7, -0.25), tri([[0.32, 3.05, -0.25], [0.32, 2.1, -0.25], [1.9, 2.5, -0.1]], '#d2402c')]),
};
function wreckGeo() { // Rumpf entlang x, Kiel bei y = 0, aufgerissene Seite, gebrochener Mast mit Segelfetzen
  const r = rng(41), p = [], L = 5, sec = u => { const w = 1.75 * Math.sqrt(Math.max(0.03, 1 - u * u * 0.96)), lift = 0.75 * u * u * u * u; return [w, lift]; };
  const pt = (u, a) => { const [w, l] = sec(u); return [u * L, l + 2.3 * (1 - Math.cos(a)) * (1 + 0.28 * u * u), Math.sin(a) * w]; }, U = 14, A = 6;
  for (const s of [-1, 1]) for (let i = 0; i < U; i++) for (let j = 0; j < A; j++) {
    const u0 = i / U * 2 - 1, u1 = (i + 1) / U * 2 - 1, hole = s > 0 && u0 > -0.1 && u0 < 0.55 && j > 1; if (hole || r() < (j > 3 ? 0.3 : 0.1)) continue;
    const a0 = j / A * 1.5 * s, a1 = (j + 0.93) / A * 1.5 * s, a = pt(u0, a0), b = pt(u1, a0), c = pt(u0, a1), d = pt(u1, a1); p.push(tri([a, b, c, b, d, c], j % 2 ? '#7a634a' : '#8d7355'));
  }
  for (let i = 1; i < U; i += 1) for (const s of [-1, 1]) { const u = i / U * 2 - 1, n = 5; for (let j = 0; j < n; j++) { const a = pt(u, j / n * 1.56 * s), b = pt(u, (j + 1) / n * 1.56 * s), dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dy, dz); p.push(box(0.13, l + 0.05, 0.13, '#5f4a37', a[0], (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dz, dy), 0, 0)); } }
  p.push(box(2 * L + 0.4, 0.26, 0.24, '#3f3024', 0, 0, 0)); for (const s of [-1, 1]) for (let k = 0; k < 5; k++) p.push(box(0.24, 0.72, 0.2, '#5f4a37', s * (L + 0.05 + k * k * 0.055), 0.75 + k * 0.62, 0, 0, 0, -s * (0.1 + k * 0.11)));
  for (let i = 0; i < 5; i++) if (i !== 2) p.push(box(0.55, 0.08, 2.7 - Math.abs(i - 2) * 0.35, '#94775a', -2.7 + i * 1.2, 1.6, 0, 0, (r() - 0.5) * 0.2, 0));
  p.push(cyl(0.12, 0.17, 5.6, 7, '#6a4c30', -0.6, 3.9, 0, 0.12, 0, 0.16), cyl(0.07, 0.07, 3.4, 6, '#6a4c30', -0.9, 5.3, 0.4, Math.PI / 2 - 0.35, 0, 0)); // Mast und Rah
  p.push(tri([[-0.85, 5.9, -1.1], [-0.85, 5.35, 0.5], [-0.7, 3.9, -0.7], [-0.85, 5.35, 0.5], [-0.72, 4.3, 0.35], [-0.78, 4.7, -0.15], [-0.85, 5.3, 0.6], [-0.85, 4.85, 1.7], [-0.6, 3.5, 1.2]], '#b9a88a'));
  return mergeGeometries(p);
}
const chestGeo = () => mergeGeometries([box(0.95, 0.5, 0.62, '#7a4f2a', 0, 0.25, 0), cyl(0.31, 0.31, 0.95, 8, '#8a5a30', 0, 0.5, 0, 0, 0, Math.PI / 2), ...[-0.36, 0.36].map(x => box(0.09, 0.86, 0.68, '#c79a45', x, 0.4, 0)), box(0.17, 0.2, 0.06, '#e8c068', 0, 0.48, 0.33)]);
function gullGeo() { const p = []; const b = new THREE.OctahedronGeometry(1, 1); b.scale(0.11, 0.1, 0.36); p.push(tint(b, '#f2f1ec', 0.05)); p.push(tri([[-0.03, 0, -0.33], [0.03, 0, -0.33], [0, -0.01, -0.47]], '#d99a34'), tri([[-0.1, 0, 0.45], [0.1, 0, 0.45], [0, 0.02, 0.22]], '#f2f1ec'));
  for (const s of [-1, 1]) { p.push(tri([[0, 0.03, -0.15], [0, 0.03, 0.14], [s * 0.46, 0.03, -0.2], [s * 0.46, 0.03, -0.2], [0, 0.03, 0.14], [s * 0.46, 0.03, 0.05]], '#c9ced1'), tri([[s * 0.46, 0.03, -0.2], [s * 0.46, 0.03, 0.05], [s * 0.95, 0.03, 0.12]], '#80878c'), tri([[s * 0.95, 0.03, 0.12], [s * 0.72, 0.031, -0.02], [s * 0.76, 0.031, 0.1]], '#22282c')); } return mergeGeometries(p); }
function fishGeo() { const b = new THREE.OctahedronGeometry(1, 0); b.scale(0.06, 0.1, 0.27); return mergeGeometries([tint(b, '#a9c3cc', 0.3), tri([[0, 0, 0.2], [0, 0.11, 0.4], [0, -0.11, 0.4]], '#7f9aa6')]); }
export function lathe(prof, seg, top, belly, flat = 1) { // Tierkörper entlang z, Kopf bei −z, Bauch hell
  const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), seg).toNonIndexed(); g.rotateX(Math.PI / 2); g.scale(1, flat, 1); g.deleteAttribute('uv'); g.computeVertexNormals(); const P = g.attributes.position, a = new Float32Array(P.count * 3), A = new THREE.Color(top), B = new THREE.Color(belly);
  for (let i = 0; i < P.count; i += 3) { const y = P.getY(i) + P.getY(i + 1) + P.getY(i + 2), r = Math.hypot(P.getX(i), P.getY(i)) + 1e-3, c = y / 3 < -0.35 * r ? B : A; for (let j = 0; j < 3; j++) c.toArray(a, (i + j) * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
const dolphinGeo = () => mergeGeometries([lathe([[0.001, -1.12], [0.05, -1.08], [0.065, -0.9], [0.19, -0.74], [0.27, -0.3], [0.26, 0.1], [0.15, 0.6], [0.05, 0.98], [0.001, 1.02]], 9, '#4d6474', '#c6d0d2'),
  tri([[0, 0.22, -0.12], [0, 0.24, 0.24], [0, 0.55, 0.3], [0.03, 0.22, -0.1], [0, 0.55, 0.3], [0.03, 0.24, 0.24]], '#41566a'), tri([[0, 0.02, 0.86], [0.36, 0.02, 1.2], [0, 0.02, 1.1], [0, 0.02, 0.86], [0, 0.02, 1.1], [-0.36, 0.02, 1.2]], '#41566a'),
  ...[-1, 1].map(s => tri([[s * 0.2, -0.1, -0.42], [s * 0.2, -0.12, -0.16], [s * 0.5, -0.3, -0.05]], '#41566a'))]);
export const whaleGeo = () => mergeGeometries([lathe([[0.001, -5.9], [0.7, -5.6], [1.15, -4.6], [1.45, -2.6], [1.45, -0.6], [1.1, 1.8], [0.55, 4], [0.24, 5.3], [0.001, 5.4]], 12, '#2f3d48', '#8d989b', 0.88), tri([[0, 0.95, 1.6], [0, 1.45, 2.5], [0, 0.72, 2.7]], '#28343d'),
  ...[-1, 1].map(s => tri([[s * 1.1, -0.5, -3], [s * 1.1, -0.6, -2], [s * 3.1, -1.1, -1.2]], '#4a5963'))]);
export const flukeGeo = () => mergeGeometries([-1, 1].map(s => tri([[0, 0, -0.5], [s * 0.9, 0.04, 0.1], [0, 0, 0.55], [s * 0.9, 0.04, 0.1], [s * 1.9, 0.12, 0.95], [0, 0, 0.55]], '#2a3741')));

export class SeaLife {
  constructor(ctx, layout, saved) {
    this.ctx = ctx; this.L = layout; this.data = layout.data; const low = this.low = ctx.quality === 'niedrig', root = this.root = new THREE.Group(); ctx.scene.add(root); this.t = 0; this.hitAt = 0; this.cry = 4; this.near = null; this.tel = { fog: 0 };
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    const geo = {}; for (const k in flotsamGeo) geo[k] = flotsamGeo[k](); this.geo = geo;
    this.saved = saved; this.wg = wreckGeo(); this.cg = chestGeo(); this.pieces = layout.flotsam.map(f => this.addPiece(f)); for (const w of layout.wrecks) this.addWreck(w);
    this.buildReefs(); this.buildFish(); this.buildGulls(); this.buildFog();
    const D = this.data.dolphins, dg = dolphinGeo(); this.pod = { state: 'weg', wait: D.firstAfter, x: 0, z: 0, h: 0, list: Array.from({ length: D.count }, (_, i) => { const m = new THREE.Mesh(dg, this.mat); m.visible = false; m.castShadow = true; root.add(m); return { m, off: (i % 2 ? 1 : -1) * (3.4 + (i >> 1) * 2.1), lag: -(i >> 1) * 3 + (i % 2) * 1.6, ph: i * 0.83, up: false, k: rnd(0.9, 1.12) }; }) };
    const W = this.whale = { state: 'weg', wait: this.data.whale.firstAfter, x: 0, z: 0, h: 0, t: 0, g: new THREE.Group() }; W.g.rotation.order = 'YXZ'; W.g.add(new THREE.Mesh(whaleGeo(), this.mat)); W.fl = new THREE.Mesh(flukeGeo(), this.mat); W.fl.position.z = 5.2; W.g.add(W.fl); W.g.visible = false; root.add(W.g);
  }
  addPiece(f) { const m = new THREE.Mesh(this.geo[f.kind], this.mat); m.castShadow = true; m.visible = false; this.root.add(m); return { f, m, s: {}, sink: 0 }; }
  addWreck(w) {
    if (this.saved?.includes(w.id)) w.looted = true; const g = new THREE.Group(), hull = new THREE.Mesh(this.wg, this.mat); hull.castShadow = hull.receiveShadow = true; g.position.set(w.x, Math.max(w.y - 0.35, -2.1), w.z); g.rotation.set(w.roll, w.rot, w.pitch, 'YXZ'); g.add(hull);
      w.chest = new THREE.Mesh(this.cg, this.mat); w.chest.position.set(-1.5, 1.64, 0); w.chest.rotation.y = 0.3; w.chest.castShadow = true; w.chest.visible = !w.looted; g.add(w.chest); this.root.add(g); w.g = g;
  }
  reshape(d) { // Der Wandelsturm räumt den Ring ab und legt Neues hin
    const { old, neu } = this.L.reshape(d); for (const w of old.wrecks) this.root.remove(w.g); if (old.flotsam.length) { this.pieces = this.pieces.filter(p => { const x = old.flotsam.includes(p.f); if (x) this.root.remove(p.m); return !x; }); this.near = null; }
    for (const w of neu.wrecks) this.addWreck(w); for (const f of neu.flotsam) this.pieces.push(this.addPiece(f)); for (const r of old.reefs) { for (const m of this.reefSet.get(r) || []) { this.root.remove(m); m.geometry.dispose(); } this.reefSet.delete(r); } for (const r of neu.reefs) this.addReefs([r]);
  }
  save() { return this.L.wrecks.filter(w => w.looted).map(w => w.id); }

  buildReefs() {    this.reefSet = new Map(); this.addReefs(this.L.reefs); }
  addReefs(reefs) { // ein Netz je Aufruf, Ring-Riffe einzeln, damit der Wandelsturm sie austauschen kann
    const rocks = reefs.flatMap(r => r.rocks); if (!rocks.length) return; const parts = [], foam = [], uv = [], idx = [];
    for (const o of rocks) { // Felsform folgt der Höhenfunktion des Boots, damit man genau dort anstößt, wo man Stein sieht
      const r = rng(o.seed * 1e9), h = o.top - o.base, g = new THREE.IcosahedronGeometry(1, 3), P = g.attributes.position, d = Array.from({ length: 7 }, () => [r() * 2 - 1, r() * 1.4 - 0.4, r() * 2 - 1, 0.5 + r() * 0.35]), lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5; for (const q of d) { const l = Math.hypot(q[0], q[1], q[2]); q[0] /= l; q[1] /= l; q[2] /= l; }
      for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1.12; for (const q of d) { const e = x * q[0] + y * q[1] + z * q[2]; if (e > q[3]) k = Math.min(k, 1.12 * (q[3] + 0.12) / (e + 0.12)); } const w = 0.05 * Math.sin(x * 9 + o.seed * 50) * Math.sin(z * 8 + y * 11); k += w; P.setXYZ(i, (x * k + lx * Math.max(0, y)) * o.r, y * Math.min(1, k + 0.02) * h, (z * k + lz * Math.max(0, y)) * o.r); }
      const t = tint(g, '#59605f', 0.2, r), Q = t.attributes.position, C = t.attributes.color, wet = new THREE.Color('#2c3a34'), dry = new THREE.Color('#767b75'); t.translate(o.x, o.base, o.z);
      for (let i = 0; i < Q.count; i += 3) { const y = (Q.getY(i) + Q.getY(i + 1) + Q.getY(i + 2)) / 3, c = y < 0.45 ? wet : dry, k = 0.88 + r() * 0.24; for (let j = 0; j < 3; j++) C.setXYZ(i + j, c.r * k, c.g * k, c.b * k); } parts.push(t);
      const n = 20, R0 = o.top < 0 ? 0 : o.r * 0.3, R1 = o.r + 1.7, b = foam.length / 3; for (let i = 0; i <= n; i++) for (const [k, R] of [R0, (R0 + R1) / 2, R1].entries()) { const a = i / n * TAU; foam.push(o.x + Math.cos(a) * R, 0, o.z + Math.sin(a) * R); uv.push(k / 2, o.seed); }
      for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const a = b + i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    }
    const m = new THREE.Mesh(mergeGeometries(parts), this.mat); m.castShadow = m.receiveShadow = true; this.root.add(m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(foam, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const wu = this.ctx.water.uniforms, su = this.ctx.sky.uniforms;
    this.foamMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uWave: wu.uWave, uWaveP: wu.uWaveP, uPacket: wu.uPacket, uHeight: wu.uHeight, uGrid: wu.uGrid, uTime: wu.uTime, uHs: wu.uHs, uNoise: su.uNoise, uSunColor: su.uSunColor, uAmbient: su.uAmbient, uFog: su.uFog, uSight: { value: new THREE.Vector2(90, 205) } },
      vertexShader: `precision highp int;${WAVE_GLSL}${GROUND_GLSL}varying vec2 vU;varying vec2 vP;varying float vD;void main(){vU=uv;vec2 p=position.xz;vP=p;vec3 o=waveOffset(p,0.)*waveAtt(groundAt(p));vec4 v=viewMatrix*vec4(p.x+o.x,o.y+.05,p.y+o.z,1.);vD=length(v.xyz);gl_Position=projectionMatrix*v;}`,
      fragmentShader: `uniform sampler2D uNoise;uniform vec3 uSunColor,uAmbient,uFog;uniform float uTime,uHs;uniform vec2 uSight;varying vec2 vU,vP;varying float vD;void main(){
        float n=texture2D(uNoise,vP*.09+vec2(uTime*.012,-uTime*.009)).r*.6+texture2D(uNoise,vP*.31-uTime*.02).g*.4, s=sin(vU.x*9.-uTime*1.5+vU.y*40.)*.5+.5;
        float a=smoothstep(.30+.42*vU.x,.62+.42*vU.x,n+s*.22+min(uHs,1.6)*.09)*(1.-vU.x*vU.x); a*=.85; if(a<.01)discard;
        gl_FragColor=vec4(vec3(.82,.88,.88)*(uSunColor*.2+uAmbient*.3),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(uFog,1.)).rgb,smoothstep(uSight.x,uSight.y,vD));}` });
    const f = new THREE.Mesh(g, this.foamMat); f.frustumCulled = false; f.renderOrder = -4; this.root.add(f); for (const r of reefs) this.reefSet.set(r, [m, f]);
  }
  buildFish() { const n = this.low ? 14 : this.data.shoals.fish; this.fishN = n; this.fish = new THREE.InstancedMesh(fishGeo(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), n); this.fish.frustumCulled = false; this.fish.visible = false; this.root.add(this.fish); this.fp = Array.from({ length: n }, (_, i) => ({ a: rnd(0, TAU), r: rnd(1, 5.5), y: rnd(-1.4, -0.45), w: rnd(0.5, 1), jump: rnd(0, 9), u: -1 })); }
  buildGulls() {
    const per = this.low ? 4 : this.data.shoals.gulls, W = this.ctx.world, sites = [...this.L.shoals.map(s => ({ x: s.x, z: s.z, r: 11, y: 7, n: per })), ...this.L.wrecks.map(w => ({ x: w.x, z: w.z, r: 9, y: 9, n: 3 })), ...this.L.reefs.filter((_, i) => i % 2 === 0).map(w => ({ x: w.x, z: w.z, r: 15, y: 8, n: 3 })), { x: W.boatSpot.x, z: W.boatSpot.z, r: 17, y: 10, n: 3 }];
    this.birds = sites.flatMap(s => Array.from({ length: s.n }, (_, i) => ({ s, a: i / s.n * TAU + rnd(-0.4, 0.4), r: s.r * rnd(0.55, 1.35), y: s.y + rnd(-2.5, 4), w: rnd(0.75, 1.1) * (i % 4 ? 1 : -1), ph: rnd(0, 50), dive: rnd(6, 30), u: -1 })));
    const g = gullGeo(), n = this.birds.length; this.flap = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.flap.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFlap', this.flap);
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.vertexShader = 'attribute float aFlap;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ax=abs(position.x); transformed.y+=ax*aFlap*.75-max(ax-.46,0.)*(aFlap*.5+.35); transformed.x*=1.-abs(aFlap)*.18;'); };
    this.gulls = new THREE.InstancedMesh(g, m, n); this.gulls.frustumCulled = false; this.root.add(this.gulls);
  }
  buildFog() { // Nebelbank von außen: weiche Schwaden, die beim Näherkommen in den echten Nebel übergehen
    const per = this.low ? 14 : 26, B = this.L.banks, n = per * B.length, R = this.data.fog.radius, off = new Float32Array(n * 4), id = new Float32Array(n * 2); this.puffs = [];
    for (let i = 0; i < n; i++) { const b = i / per | 0, a = rnd(0, TAU), r = Math.sqrt(Math.random()) * R * 0.85, k = 1 - r / R; this.puffs.push({ b: B[b], ox: Math.cos(a) * r, oz: Math.sin(a) * r }); off.set([0, 2 + k * 6, 0, rnd(24, 38)], i * 4); id.set([Math.random(), rnd(9, 14) + k * 13], i * 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.puffPos = new THREE.InstancedBufferAttribute(off, 4); this.puffPos.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPos', this.puffPos); g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 2)); g.instanceCount = n; const su = this.ctx.sky.uniforms;
    this.fogMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uFog: su.uFog, uNoise: su.uNoise, uTime: this.ctx.water.uniforms.uTime, uA: { value: 1 }, uSight: { value: new THREE.Vector2(150, 230) } },
      vertexShader: 'attribute vec4 aPos;attribute vec2 aId;uniform vec2 uSight;varying vec2 vU;varying float vI,vF;void main(){vU=position.xy;vI=aId.x;vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vec3 w=aPos.xyz+r*position.x*aPos.w+vec3(0.,position.y*aId.y,0.);float d=distance(cameraPosition.xz,aPos.xz);vF=smoothstep(28.,85.,d)*(1.-smoothstep(uSight.x,uSight.y,d));gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);if(vF<=0.)gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: `uniform sampler2D uNoise;uniform vec3 uFog;uniform float uTime,uA;varying vec2 vU;varying float vI,vF;void main(){float n=texture2D(uNoise,vU*vec2(.16,.09)+vec2(vI*7.+uTime*.0025,vI*3.)).r;float r=length(vU*vec2(1.,.95));float a=smoothstep(1.,.15,r+(n-.5)*.75)*smoothstep(1.,.8,r)*.5*vF*uA;if(a<.004)discard;
        gl_FragColor=vec4(min(uFog*1.16+.03,1.),a);
        #include <colorspace_fragment>
      }` }));
    this.fogMesh.frustumCulled = false; this.fogMesh.renderOrder = 3; this.root.add(this.fogMesh);
  }

  sound(name, pos, vol = 1) { // eigene Klänge auf den Bausteinen von audio.js
    const A = this.ctx.audio; if (!A?.ac || A.ac.state !== 'running') return; const d = A._out({ pos, vol }, 0.5); if (!d) return; const t = A.ac.currentTime + 0.001;
    if (name === 'moewe') { const n = 2 + (Math.random() * 3 | 0), f = rnd(1050, 1350); for (let i = 0; i < n; i++) { A._o(d, t + i * 0.27, 0.22, 'triangle', f * 1.25, f * 0.8, 0.12, 0.04); A._o(d, t + i * 0.27, 0.2, 'sine', f * 2.4, f * 1.7, 0.03, 0.04); } }
    else if (name === 'blas') { A._n(d, t, 1.5, 'bandpass', 900, 380, 0.5, 0.5, 0.08); A._o(d, t + 0.1, 1.6, 'sine', 95, 62, 0.25, 0.4); }
    else if (name === 'delfin') for (let i = 0; i < 4; i++) A._o(d, t + i * 0.09, 0.09, 'sine', rnd(1900, 2600), rnd(2600, 3400), 0.05, 0.02);
  }

  // ---------- Bergen ----------
  target(x, z, boat) { // was gerade in Reichweite ist
    const F = this.data.flotsam; let best = null, bd = boat ? F.range + this.ctx.boat.d.length / 2 - 3 : 3; for (const p of this.pieces) { if (p.f.gone > 0 || p.sink) continue; const d = Math.hypot(p.f.x - x, p.f.z - z); if (d < bd) { bd = d; best = p; } }
    if (best) return { piece: best, label: `${this.data.loot[best.f.kind].name} bergen` };
    for (const w of this.L.wrecks) if (!w.looted && Math.hypot(w.x - x, w.z - z) < this.data.wrecks.range - (boat ? 0 : 2.5)) return { wreck: w, label: 'Truhe aus dem Wrack bergen' }; return null;
  }
  scan() { const { player: p, boat: b } = this.ctx, boat = p.mode === 'boot'; this.near = p.mode === 'tot' || (boat && (b.capsized || Math.abs(b.tel.speed) > this.data.flotsam.maxSpeed)) ? null : this.target(p.pos.x, p.pos.z, boat); return this.near; }
  take(it = this.near) {
    if (!it) return false; const c = this.ctx, p = c.player, l = this.data.loot[it.wreck ? 'wrack' : it.piece.f.kind]; p.wood += l.wood; p.food += l.food; const pv = l.proviant ? c.vorrat?.add(l.proviant) ?? 0 : 0, got = [pv && `${pv} Proviant`, l.wood && `${l.wood} Holz`, l.food && `${l.food} Beeren`].filter(Boolean).join(', ') + (l.proviant && !pv ? ' (Proviant ist voll)' : '');
    if (it.piece) { it.piece.sink = 0.001; it.piece.f.gone = this.data.flotsam.respawn; c.audio?.play?.('platsch', { vol: 0.5 }); c.audio?.play?.('beere'); c.fx?.splash?.(it.piece.m.position, 12, 0.8); c.toast(`${l.name} geborgen: ${got}.`, 2.5); }
    else { const w = it.wreck; w.looted = true; w.chest.visible = false; c.audio?.play?.('rune'); c.toast(`Truhe geborgen: ${got}. ${this.chart(w)}`, 7); }
    this.near = null; return true;
  }
  chart(w) { // Seekarte aus dem Wrack: zeigt den nächsten unbekannten Ort
    const E = this.ctx.explore; if (!E) return ''; const goal = [...this.ctx.terrain.runes.filter(r => !r.active).map(r => ({ x: r.x, z: r.z, n: 'ein Runenstein' })), ...this.L.wrecks.filter(o => !o.looted).map(o => ({ x: o.x, z: o.z, n: 'ein weiteres Wrack' }))].filter(o => !E.knows(o.x, o.z)).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    if (!goal) return ''; E.reveal(goal.x, goal.z, this.data.wrecks.chartRadius); return `Eine Seekarte lag dabei: ${goal.n} ist jetzt auf deiner Karte (M).`;
  }

  // ---------- Ablauf ----------
  update(dt) {
    const c = this.ctx, p = c.player.pos, cam = c.camera.position, t = c.time; this.t += dt; this.L.update(dt, t, p.x, p.z);
    this.moveFlotsam(dt, t, cam); this.moveFish(dt, t, p); this.moveGulls(dt, t, cam); this.moveDolphins(dt, t); if (!this.ctx.seaMonsters) this.moveWhale(dt, t); this.surf(dt, t, cam); this.fogUpdate(dt, cam); this.bump();
  }
  moveFlotsam(dt, t, cam) {
    const b = this.ctx.boat; for (const o of this.pieces) { const { f, m } = o;
      if (f.gone > 0 && !(o.sink > 0 && o.sink < 1)) { m.visible = false; o.sink = o.sink >= 1 ? 1 : 0; continue; } if (f.gone <= 0 && o.sink) { o.sink = 0; m.geometry = this.geo[f.kind]; }
      const d = Math.hypot(f.x - cam.x, f.z - cam.z); m.visible = d < (this.ctx.wind.clear > 0.1 ? 700 : 340); if (!m.visible) continue; if (!o.sink && m.geometry !== this.geo[f.kind]) m.geometry = this.geo[f.kind];
      const dx = f.x - b.pos[0], dz = f.z - b.pos[2], db = Math.hypot(dx, dz); if (db < 2.3 && db > 0.01) { const k = (2.3 - db) * 3 * dt; f.vx += dx / db * k * 4; f.vz += dz / db * k * 4; f.x += dx / db * k; f.z += dz / db * k; }
      const s = this.ctx.ocean.sample(f.x, f.z, t, o.s); if (o.sink > 0) { o.sink += dt * 2; m.scale.setScalar(Math.max(0.01, 1 - o.sink)); } else m.scale.setScalar(1);
      m.position.set(f.x, s.y - 0.06 + Math.sin(t * 1.3 + f.ph) * 0.04, f.z); _q.setFromUnitVectors(UP, _v.set(s.nx, s.ny, s.nz)); m.quaternion.copy(_q).multiply(_q2.setFromEuler(_e.set(Math.sin(t * 0.9 + f.ph) * 0.09, f.rot + Math.sin(t * 0.06 + f.ph) * 0.8, Math.cos(t * 1.1 + f.ph) * 0.11)));
    }
  }
  moveFish(dt, t, p) {
    let s = null, bd = 130; for (const o of this.L.shoals) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; s = o; } } this.fish.visible = !!s; if (!s) return;
    const cx = s.x + Math.sin(t * 0.07 + s.ph) * 7, cz = s.z + Math.cos(t * 0.06 + s.ph) * 7, y0 = this.ctx.ocean.sample(cx, cz, t, this._f ||= {}).y;
    this.fp.forEach((f, i) => { const a = f.a + t * f.w * 0.9, r = f.r + Math.sin(t * 0.5 + f.a * 3) * 0.7; let x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = y0 + f.y, pit = 0; const h = -a - Math.PI;
      if ((f.jump -= dt) < 0) { f.jump = rnd(3, 11); f.u = 0; } if (f.u >= 0) { const was = f.u; f.u += dt / 0.8; const u = f.u; y = y0 - 0.4 + 4.6 * u * (1 - u); pit = (1 - 2 * u) * 1.1; if ((was < 0.1 && u >= 0.1) || (was < 0.9 && u >= 0.9)) this.ctx.fx?.splash?.(_w.set(x, y0, z), 4, 0.5); if (u >= 1) f.u = -1; }
      this.fish.setMatrixAt(i, _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(pit, h, 0, 'YXZ')), _s.setScalar(1.25))); }); _s.setScalar(1); this.fish.instanceMatrix.needsUpdate = true;
  }
  moveGulls(dt, t, cam) {
    const night = this.ctx.day < 0.2 || this.ctx.day > 0.82, storm = this.ctx.sky.uniforms.uStorm.value; let k = 0, near = null, nd = 90;
    for (const b of this.birds) { const s = b.s, far = Math.hypot(s.x - cam.x, s.z - cam.z); if (far > 480 || night || storm > 0.7) continue;
      const a = b.a + t * b.w * 0.42, r = b.r * (1 + 0.22 * Math.sin(t * 0.23 + b.ph)); let x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, y = b.y + Math.sin(t * 0.37 + b.ph) * 1.4, pit = Math.cos(t * 0.37 + b.ph) * 0.12, fl = Math.sin(t * 0.5 + b.ph) > 0.1 ? Math.sin(t * 9 + b.ph) * 0.8 : 0.22 + Math.sin(t * 1.7 + b.ph) * 0.08;
      if ((b.dive -= dt) < 0 && s.y === 7) { b.dive = rnd(12, 40); b.u = 0; } if (b.u >= 0) { const was = b.u; b.u += dt / 3.2; const q = Math.sin(Math.min(1, b.u) * Math.PI), e = q * q * q; pit += (b.u < 0.5 ? -1 : 1) * 0.7 * Math.sin(Math.min(1, b.u) * TAU) * (b.u < 0.5 ? 1 : -1); y = lerp(y, 0.35, e); if (b.u < 0.4) fl = 0.75; else fl = Math.sin(t * 13) * 0.9; if (was < 0.5 && b.u >= 0.5 && far < 90) this.ctx.fx?.splash?.(_w.set(x, 0.2, z), 8, 0.7); if (b.u >= 1) b.u = -1; }
      const h = -a + (b.w > 0 ? Math.PI : 0); this.gulls.setMatrixAt(k, _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(pit, h, b.w > 0 ? 0.38 : -0.38, 'YXZ')), _s.setScalar(1.35))); this.flap.array[k++] = fl; if (far < nd) { nd = far; (near ||= new THREE.Vector3()).copy(_v); } }
    _s.setScalar(1); this.gulls.count = k; this.gulls.visible = k > 0; if (k) { this.gulls.instanceMatrix.needsUpdate = true; this.flap.needsUpdate = true; } if (dt && (this.cry -= dt) < 0) { this.cry = rnd(4, 12); if (near) this.sound('moewe', near, 5); }
  }
  deep(x, z, y) { return this.L.world.heightAt(x, z) < -y && !this.L.solidNear(x, z, 3); }
  moveDolphins(dt, t) {
    const D = this.data.dolphins, P = this.pod, b = this.ctx.boat, sail = this.ctx.player.mode === 'boot' && !b.capsized && b.tel.speed > D.minBoatSpeed, bx = b.pos[0], bz = b.pos[2];
    if (P.state === 'weg') { if (sail && this.deep(bx, bz, 4)) P.wait -= dt; if (P.wait > 0) return; const h = b.heading(); for (let k = 0; k < 10; k++) { const a = h + rnd(1.6, 4.7), x = bx - Math.sin(a) * 38, z = bz - Math.cos(a) * 38; if (!this.deep(x, z, 3)) continue; Object.assign(P, { state: 'mit', x, z, h, until: rnd(...D.stay), off: 0 }); this.ctx.toast('Delfine begleiten dein Boot.', 3); this.sound('delfin', _v.set(x, 0, z), 4); break; } if (P.state === 'weg') { P.wait = 5; return; } }
    if (P.state === 'mit' && ((P.until -= dt) < 0 || !sail || this.ctx.wind.speed > 13)) { P.state = 'ab'; P.until = 9; P.h = b.heading() + (Math.random() < 0.5 ? 1 : -1) * 0.8; }
    let tx, tz, v; if (P.state === 'mit') { const h = b.heading(); tx = bx - Math.sin(h) * 3; tz = bz - Math.cos(h) * 3; const d = Math.hypot(tx - P.x, tz - P.z); v = Math.min(11 * b.d.pace, Math.max(0, b.tel.speed) + d * 0.6); const q = Math.min(1, v * dt / (d + 1e-3)); P.x += (tx - P.x) * q; P.z += (tz - P.z) * q; const dh = d > 8 ? Math.atan2(-(tx - P.x), -(tz - P.z)) : h; P.h += Math.atan2(Math.sin(dh - P.h), Math.cos(dh - P.h)) * Math.min(1, dt * 1.6); }
    else { v = 6; P.x -= Math.sin(P.h) * v * dt; P.z -= Math.cos(P.h) * v * dt; if ((P.until -= dt) < 0) { P.state = 'weg'; P.wait = rnd(...D.pause); for (const d of P.list) d.m.visible = false; return; } }
    const T = 2.9, air = 0.4, sn = Math.sin(P.h), cs = Math.cos(P.h);
    P.list.forEach((d, i) => { const w = d.off + Math.sin(t * 0.4 + d.ph * 3) * 0.8, l = d.lag + Math.sin(t * 0.33 + d.ph * 5) * 1.4, x = P.x + cs * w - sn * l, z = P.z - sn * w - cs * l; d.m.visible = this.deep(x, z, 1.8); if (!d.m.visible) return;
      const u = ((t / T * d.k + d.ph) % 1 + 1) % 1, y0 = this.ctx.ocean.sample(x, z, t, this._d ||= {}).y; let y, pit; if (u < air) { const q = u / air; y = y0 - 0.45 + 7 * q * (1 - q); pit = (1 - 2 * q) * 0.95; } else { const q = (u - air) / (1 - air); y = y0 - 0.45 - 1.1 * Math.sin(q * Math.PI); pit = -Math.cos(q * Math.PI) * 0.6; }
      const up = y > y0 - 0.05; if (up !== d.up) { d.up = up; this.ctx.fx?.splash?.(_w.set(x, y0, z), up ? 8 : 16, up ? 0.8 : 1.1); if (!up) this.ctx.audio?.play?.('platsch', { pos: _w, vol: 0.45 }); }
      d.m.position.set(x, y, z); d.m.rotation.set(pit, P.h, 0, 'YXZ'); });
  }
  moveWhale(dt, t) { // taucht dreimal auf, bläst und verschwindet mit der Fluke voran
    const W = this.whale, D = this.data.whale, p = this.ctx.player; if (W.state === 'weg') { if (p.mode === 'boot') W.wait -= dt; if (W.wait > 0) return; W.wait = 6; const h = this.ctx.boat.heading();
      for (let k = 0; k < 12; k++) { const a = h + rnd(-1, 1), r = rnd(...D.distance), x = p.pos.x - Math.sin(a) * r, z = p.pos.z - Math.cos(a) * r, wh = a + (Math.random() < 0.5 ? 1 : -1) * rnd(1.2, 1.7); let ok = true; for (let s = -10; s <= 80 && ok; s += 10) ok = this.deep(x - Math.sin(wh) * s, z - Math.cos(wh) * s, D.depth); if (!ok) continue; Object.assign(W, { state: 'da', x, z, h: wh, t: 0, blow: -1 }); break; } if (W.state === 'weg') return; }
    W.t += dt; const T = 8, n = Math.floor(W.t / T), u = W.t / T - n, last = n === 2; W.x -= Math.sin(W.h) * 2.6 * dt; W.z -= Math.cos(W.h) * 2.6 * dt; if (n > 2) { W.state = 'weg'; W.wait = rnd(...D.pause); W.g.visible = false; return; } W.g.visible = true;
    const y0 = this.ctx.ocean.sample(W.x, W.z, t, this._h ||= {}).y; let y, pit; if (!last) { y = -3.4 + 3.5 * Math.sin(clamp(u * 1.25, 0, 1) * Math.PI); pit = 0.13 * Math.cos(clamp(u * 1.25, 0, 1) * Math.PI); } else { const q = smooth(0.4, 0.95, u); y = lerp(-3.4 + 3.5 * Math.sin(clamp(u * 1.2, 0, 0.5) * Math.PI), -6.5, q); pit = lerp(0.13 * Math.cos(clamp(u * 1.2, 0, 1) * Math.PI), -1.25, smooth(0.3, 0.75, u)); }
    W.g.position.set(W.x, y0 + y, W.z); W.g.rotation.set(pit, W.h, 0); W.fl.rotation.x = last ? 0.5 * Math.sin(u * 9) - 0.2 : 0.25 * Math.sin(W.t * 1.6);
    if (W.blow !== n && u > 0.27) { W.blow = n; const x = W.x - Math.sin(W.h) * 4, z = W.z - Math.cos(W.h) * 4, F = this.ctx.fx; this.sound('blas', _w.set(x, 1, z), 14); if (F?.soft) for (let i = 0; i < 26; i++) F.soft.add(x + rnd(-0.2, 0.2), y0 + 1.2, z + rnd(-0.2, 0.2), rnd(-0.7, 0.7), rnd(3.5, 8), rnd(-0.7, 0.7), rnd(1.1, 2.2), 0.25, 0.75, 0, 0.8, 0.88, 0.9, 0.3, 3.2, 0.9); if (!W.seen) { W.seen = true; this.ctx.toast('Ein Wal taucht auf!', 3); } }
  }
  surf(dt, t, cam) { // Gischt an nahen Riffen, wenn eine Welle aufläuft
    if ((this.surfT = (this.surfT || 0) - dt) > 0) return; this.surfT = 0.16; const hs = this.ctx.ocean.height; if (hs < 0.2 || !dt) return;
    for (const r of this.L.reefs) { if (Math.hypot(r.x - cam.x, r.z - cam.z) > 110) continue; const o = r.rocks[Math.random() * r.rocks.length | 0]; if (!o || o.top < 0) continue; const a = Math.atan2(-this.ctx.ocean.dirZ, -this.ctx.ocean.dirX) + rnd(-0.8, 0.8), x = o.x + Math.cos(a) * o.r, z = o.z + Math.sin(a) * o.r, s = this.ctx.ocean.sample(x, z, t, this._r ||= {}); if (s.y > hs * 0.12) { this.ctx.fx?.splash?.(_w.set(x, s.y, z), 9, 0.8 + hs * 0.7); if (Math.random() < 0.3) this.ctx.audio?.play?.('platsch', { pos: _w, vol: 0.5, pitch: 0.6 }); } }
  }
  bump() { // Aufprall auf Fels oder Wrack
    const b = this.ctx.boat, v = Math.hypot(b.vel[0], b.vel[2]), was = this.v0 || 0; this.v0 = v; if (!b.tel.grounded || this.t < this.hitAt || Math.max(v, was) < this.data.reefs.hitSpeed) return; const o = this.L.solidNear(b.pos[0], b.pos[2], 0.6 + b.d.length / 2); if (!o) return;
    this.hitAt = this.t + 1.6; const k = clamp(Math.max(v, was) / 5, 0.3, 1); _w.set(lerp(b.pos[0], o.x, 0.5), 0.4, lerp(b.pos[2], o.z, 0.5)); this.ctx.fx?.splinters?.(_w, { n: 10 * k | 0 }); this.ctx.fx?.shake?.(0.75 * k); this.ctx.audio?.play?.('bruch', { vol: k }); if (!this.told) { this.told = true; this.ctx.toast(o.wreck ? 'Du bist gegen das Wrack gefahren.' : 'Riff! Mit S rückwärts rudern bringt dich frei. Weiße Brandung verrät die Felsen.', 5); }
  }
  fogUpdate(dt, cam) {
    const c = this.ctx, F = this.data.fog, S = c.sky, calm = 1 - S.uniforms.uStorm.value; this.fogMesh.material.uniforms.uA.value = calm; const a = this.puffPos.array; this.puffs.forEach((p, i) => { a[i * 4] = p.b.x + p.ox; a[i * 4 + 2] = p.b.z + p.oz; }); this.puffPos.needsUpdate = true;
    const g = this.L.fogAt(cam.x, cam.z) * calm * (1 - smooth(14, 40, cam.y)); this.tel.fog = g; // sky.update setzt die Grundwerte jedes Bild neu
    const fog = c.scene.fog, sight = fog.far; if (g > 0) { fog.near = lerp(fog.near, F.near, Math.sqrt(g)); fog.far = lerp(fog.far, F.far, Math.sqrt(g)); S.own.uHaze.value = lerp(S.own.uHaze.value, 1.25, g); }
    this.fogMesh.material.uniforms.uSight.value.set(sight * 0.7, sight * 1.15); // Bänke tauchen erst am Rand der Sicht auf, im Fernrohr früher
    if (g > 0.5 && !this.inFog && c.player.mode === 'boot') { this.inFog = true; c.toast('Eine Nebelbank. Fahr langsam, hier treibt oft Strandgut.', 4); } else if (g < 0.05) this.inFog = false; if (this.foamMat) this.foamMat.uniforms.uSight.value.set(fog.near, fog.far);
  }
  drawMap(canvas) { // Wracks und Riffe auf der Karte, nur an entdeckten Orten
    const g = canvas.getContext('2d'), S = Math.min(canvas.width, canvas.height), ox = (canvas.width - S) / 2, oy = (canvas.height - S) / 2, H = this.L.world.half, u = S / 700, E = this.ctx.explore, at = (x, z, f) => { if (E && !E.knows(x, z)) return; g.save(); g.translate(ox + (x + H) / (2 * H) * S, oy + (z + H) / (2 * H) * S); g.scale(u, u); f(); g.restore(); };
    g.lineCap = g.lineJoin = 'round'; for (const r of this.L.reefs) at(r.x, r.z, () => { g.strokeStyle = '#4a3a2c'; g.lineWidth = 1.5; for (const [x, y] of [[-6, 2], [0, -3], [6, 3]]) { g.beginPath(); g.moveTo(x - 2.4, y); g.lineTo(x + 2.4, y); g.moveTo(x, y - 2.4); g.lineTo(x, y + 2.4); g.stroke(); } });
    for (const w of this.L.wrecks) at(w.x, w.z, () => { g.beginPath(); g.moveTo(-9, 1); g.quadraticCurveTo(0, 10, 9, 1); g.lineTo(-9, 1); g.moveTo(-1, 1); g.lineTo(3, -10); g.moveTo(-2, -5); g.lineTo(6, -3); g.strokeStyle = 'rgba(245,236,210,.9)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = w.looted ? '#7d7468' : '#8c2f1c'; g.lineWidth = 2; g.stroke(); });
  }
}
