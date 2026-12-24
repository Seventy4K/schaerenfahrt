// Sichtbares Boot: geklinkerter Rumpf, Luggersegel, Riemen, Pinne, Wimpel, Kielwasser, Gischt, Kraftpfeile.
import * as THREE from 'three';
import { clamp, lerp, smooth, rng } from '../core/noise.js';

// --- Rumpfform (gemeinsam mit dem Wasser-Ausschnitt in GLSL) ---
const HL = 3.06, HB = 1.06;
const beamAt = t => HB * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.5)), 0.72);
const sheerAt = t => 0.5 + (t < 0 ? 0.5 : 0.34) * Math.pow(Math.abs(t), 3);
const keelAt = t => -0.4 + 0.62 * Math.pow(Math.abs(t), 6);
// s = 0 Kiel … 1 Bordkante, side ±1, off = Abstand nach außen
function hullPoint(t, s, side, off = 0) {
  const a = s * Math.PI / 2, yk = keelAt(t), ys = sheerAt(t), x = beamAt(t) * Math.pow(Math.sin(a), 0.85), y = yk + (ys - yk) * (1 - Math.cos(a));
  return [side * (x + off * Math.max(0.35, Math.sin(a))), y - off * Math.cos(a), t * HL];
}
export const HULL_CUT_GLSL = `
uniform mat4 uHullInv[HULLS]; uniform float uHullOn[HULLS]; // on: 1 trocken, 0 voll Wasser, -1 kein Boot
float hullOne(mat4 inv,float on,vec3 w){ vec3 p=(inv*vec4(w,1.)).xyz; float t=abs(p.z)/${HL.toFixed(3)}; if(t>1.8||abs(p.x)>4.) return 9.;
  float tc=min(t,1.), b=${HB.toFixed(3)}*pow(max(0.,1.-pow(tc,2.5)),.72), ys=.5+(p.z<0.?.5:.34)*tc*tc*tc, yk=-.4+.62*pow(tc,6.);
  float v=clamp((p.y-yk)/(ys-yk),0.,1.), x=b*pow(sqrt(max(0.,1.-(1.-v)*(1.-v))),.85);
  float d=max(abs(p.x)-x,0.)+max(t-1.,0.)*${HL.toFixed(3)};
  if(on>.5&&t<1.&&p.y>yk&&p.y<ys+1.1&&abs(p.x)<x-.012) return -1.;
  return d+max(p.y-ys-.6,0.); }
// <0 im Boot (dort kein Wasser zeichnen), sonst ungefährer Abstand zum nächsten Rumpf in m
float hullField(vec3 w){ float d=9.; for(int i=0;i<HULLS;i++) if(uHullOn[i]>-.5) d=min(d,hullOne(uHullInv[i],uHullOn[i],w)); return d; }`;

// --- kleiner Sammler für Dreiecke mit Eckfarben ---
class Build {
  constructor(seed = 1) { this.p = []; this.c = []; this.r = rng(seed); this.col = new THREE.Color(); }
  color(hex, vary = 0.08) { this.col.set(hex); const k = 1 + (this.r() - 0.5) * 2 * vary; this.col.multiplyScalar(k); return this; }
  tri(a, b, c) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(this.col.r, this.col.g, this.col.b); }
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
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; }
}
const TAR = '#5a3a24', OAK = '#8a5f3a', PALE = '#b58a58', DARK = '#3f2a1c', ROPE = '#a8926a', IRON = '#4a4d50';

function buildHull(mat) {
  const b = new Build(5), NT = 26, NS = 6, T = i => -1 + 2 * i / NT;
  // Planken: jede Reihe liegt außen über der unteren, die Kante wirft einen Schatten
  for (const side of [-1, 1]) for (let k = 0; k < NS; k++) {
    const s0 = k / NS - (k ? 0.012 : 0), s1 = (k + 1) / NS, tone = k === NS - 1 ? '#7b3a2a' : [TAR, '#6b472c', '#61402a'][k % 3];
    for (let i = 0; i < NT; i++) {
      const t0 = T(i), t1 = T(i + 1); if (i % 5 === (k * 2) % 5 || i === 0) b.color(tone, 0.13); const o0 = 0.034, o1 = 0.012;
      const a = hullPoint(t0, s0, side, o0), c = hullPoint(t1, s0, side, o0), d = hullPoint(t1, s1, side, o1), e = hullPoint(t0, s1, side, o1), a2 = hullPoint(t0, s0, side, 0), c2 = hullPoint(t1, s0, side, 0);
      if (side > 0) { b.quad(a, e, d, c); b.quad(a2, a, c, c2); } else { b.quad(a, c, d, e); b.quad(a2, c2, c, a); }
    }
    // Innenhaut
    for (let i = 0; i < NT; i++) { if (i % 6 === k % 6) b.color(PALE, 0.1).col.multiplyScalar(0.72); const a = hullPoint(T(i), k / NS, side, -0.012), c = hullPoint(T(i + 1), k / NS, side, -0.012), d = hullPoint(T(i + 1), s1, side, -0.012), e = hullPoint(T(i), s1, side, -0.012); if (side > 0) b.quad(a, c, d, e); else b.quad(a, e, d, c); }
    if (k === NS - 1) for (let i = 0; i < NT; i++) { // Dollbord
      b.color(PALE, 0.05); const p = hullPoint(T(i), 1, side), q = hullPoint(T(i + 1), 1, side); p[1] += 0.015; q[1] += 0.015; b.beam(p, q, 0.075, 0.05); }
  }
  // Spanten
  for (const t of [-0.78, -0.58, -0.38, -0.05, 0.16, 0.37, 0.58, 0.78]) for (const side of [-1, 1]) for (let k = 0; k < 6; k++) { b.color(OAK, 0.07); b.beam(hullPoint(t, k / 6, side, -0.035), hullPoint(t, (k + 1) / 6, side, -0.035), 0.055, 0.05, 0.055, 0.05, [0, 0, 1]); }
  // Bodenbretter
  for (let j = -2; j <= 2; j++) { b.color(PALE, 0.13); const z = 1.75 - Math.abs(j) * 0.28; b.beam([j * 0.15, -0.235 + Math.abs(j) * 0.018, -z], [j * 0.15, -0.235 + Math.abs(j) * 0.018, z], 0.135, 0.03); }
  // Kiel und hochgezogene Steven: vorn weit geschwungen mit eingerollter Spitze, achtern schlicht
  b.color(DARK, 0.04); for (let i = 0; i < NT; i++) { const p = [0, keelAt(T(i)) - 0.05, T(i) * HL], q = [0, keelAt(T(i + 1)) - 0.05, T(i + 1) * HL]; b.beam(p, q, 0.075, 0.12); }
  const stem = [[0, -0.2, -2.86], [0, 0.2, -3.08], [0, 0.62, -3.2], [0, 1.02, -3.3], [0, 1.36, -3.32], [0, 1.6, -3.22], [0, 1.7, -3.04], [0, 1.62, -2.89], [0, 1.49, -2.9], [0, 1.47, -2.98]], sw = [0.1, 0.12, 0.13, 0.12, 0.115, 0.11, 0.1, 0.085, 0.07, 0.05], sh = [0.2, 0.24, 0.26, 0.23, 0.2, 0.17, 0.14, 0.11, 0.09, 0.06];
  for (let i = 0; i < stem.length - 1; i++) { b.color(i > 4 ? '#6d4a2c' : DARK, 0.04); b.beam(stem[i], stem[i + 1], sw[i], sh[i], sw[i + 1], sh[i + 1], [0, 0.3, 1]); }
  b.color('#b08a3e', 0); for (const y of [0.98, 1.12]) b.beam([0, y, -3.3], [0, y + 0.045, -3.305], 0.145, 0.25, 0.145, 0.25, [0, 0, 1]);
  const post = [[0, -0.2, 2.86], [0, 0.25, 3.06], [0, 0.62, 3.13], [0, 0.98, 3.17], [0, 1.16, 3.1]]; b.color(DARK, 0.04); for (let i = 0; i < 4; i++) b.beam(post[i], post[i + 1], 0.12 - i * 0.01, 0.22 - i * 0.03, 0.11 - i * 0.01, 0.19 - i * 0.03, [0, 0.2, 1]);
  // Duchten (Sitzbänke), Mastducht mit Spur
  for (const [z, w, y] of [[-1.55, 0.26, 0.24], [-0.6, 0.32, 0.27], [0.75, 0.28, 0.2], [2.18, 0.42, 0.17]]) { const t = (Math.abs(z) + w / 2) / HL * Math.sign(z), ys = sheerAt(t), yk = keelAt(t), v = clamp((y - yk) / (ys - yk), 0, 1), x = beamAt(t) * Math.pow(Math.sqrt(1 - (1 - v) ** 2), 0.85) - 0.03; b.color(PALE, 0.09); b.beam([-x, y, z], [x, y, z], w, 0.045); b.color(OAK); b.beam([0, -0.22, z], [0, y, z], 0.07, 0.07); }
  b.color(DARK); b.beam([0, -0.27, -0.85], [0, -0.27, -0.35], 0.2, 0.12);
  // Dollen
  for (const side of [-1, 1]) { b.color(DARK, 0); for (const z of [0.12, 0.3]) { const p = hullPoint(z / HL, 1, side); b.beam([p[0], p[1], z], [p[0] + side * 0.02, p[1] + 0.15, z], 0.035, 0.035); } }
  // Ladung: Kiste, Fass, Seilrolle vor dem Mast
  b.color('#7d5c3a', 0.06); b.beam([-0.28, -0.05, -1.32], [-0.28, -0.05, -0.92], 0.4, 0.32); b.color('#a37b4c', 0); b.beam([-0.28, 0.12, -1.33], [-0.28, 0.12, -0.91], 0.43, 0.03);
  b.color(ROPE, 0.05); for (let k = 0; k < 3; k++) { const r = 0.17 - k * 0.012, y = -0.19 + k * 0.045; b.tube(Array.from({ length: 13 }, (_, i) => [0.3 + Math.cos(i / 12 * 6.283) * r, y, -1.1 + Math.sin(i / 12 * 6.283) * r]), 0.026, 5); }
  return b.mesh(mat);
}

const NU = 12, NV = 9; // Segelraster
const BOOM_A = [0.07, 0.98, -0.42], BOOM_B = [0.07, 1.14, 2.42]; // im Rigg-Raum (Ursprung am Mastfuß)
function sailTexture() {
  const S = 256, px = new Uint8Array(S * S * 4), r = rng(3), red = [142, 52, 40], lin = [219, 203, 168], n = Float32Array.from({ length: 1024 }, () => r());
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S, st = u * 7, k = Math.floor(st), f = st - k, c = k % 2 ? red : lin; let m = 1 - 0.05 * n[(i * 7 + j * 3) % 1024] - 0.05 * n[((i >> 3) + (j >> 4) * 32) % 1024] - 0.1 * n[((i >> 5) + (j >> 5) * 8) % 1024];
    if (f < 0.045 || f > 0.955) m *= 0.8; // Nähte
    if (u < 0.018 || u > 0.982 || v < 0.02 || v > 0.98) m *= 0.68; // Liektau
    for (const rv of [0.36, 0.38]) if (Math.abs(v - rv) < 0.006) m *= 0.8; // Reffband
    if (Math.abs(v - 0.37) < 0.012 && (st * 2) % 1 > 0.42 && (st * 2) % 1 < 0.58) m *= 0.45;
    m *= lerp(0.86, 1, smooth(0, 0.25, v)); for (let q = 0; q < 3; q++) px[(j * S + i) * 4 + q] = c[q] * m; px[(j * S + i) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(px, S, S); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// --- Kielwasser: Spur als Band in eine Draufsicht-Textur gezeichnet, das Wasser liest sie (r Schaum, gb Neigung) ---
const TRAIL = 110, WAKE_SIZE = 96, WAKE_PX = 512;
class Wake {
  constructor(low) {
    this.pts = []; this.rt = new THREE.WebGLRenderTarget(low ? 256 : WAKE_PX, low ? 256 : WAKE_PX, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.box = new THREE.Vector3(0, 0, 0); this.dist = 0; const g = this.geo = new THREE.BufferGeometry(), n = (TRAIL + 2) * 2, idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i <= TRAIL; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide, uniforms: { uBox: { value: this.box } },
      vertexShader: `attribute vec4 aA; attribute vec2 aD; uniform vec3 uBox; varying vec4 vA; varying vec2 vD; varying vec2 vP; void main(){ vA=aA; vD=aD; vP=position.xz; gl_Position=vec4((position.xz-uBox.xy)*uBox.z*2.,0.,1.); }`,
      // vA: Querabstand (m), Weg hinter dem Bug (m), Alter (s), Fahrt (m/s); vD: Fahrtrichtung
      fragmentShader: `varying vec4 vA; varying vec2 vD,vP; void main(){ float l=abs(vA.x),d=vA.y,age=vA.z,v=vA.w,sg=sign(vA.x);
        float p=smoothstep(.5,4.5,v), stern=smoothstep(4.8,6.4,d);
        float w=.30+.075*max(d-5.,0.); float core=exp(-pow(l/w,2.))*stern*exp(-age*.26)*p*1.25; core*=.8+.2*sin(vP.x*2.3+sin(vP.y*1.9)*2.);
        float c=.10+min(d,3.)*.36+max(d-3.,0.)*.30, aw=.20+.055*d; float arm=exp(-pow((l-c)/aw,2.)); // Bugwelle und ihre Arme
        float foam=arm*p*p*(exp(-d*.30)*1.15+exp(-age*.55)*.22);
        float L=clamp(.64*v*v,1.4,7.), ph=6.2832*(l*.82+d*.57)/L, a=arm*p*exp(-age*.13)*smoothstep(.0,2.,d);
        vec2 side=vec2(-vD.y,vD.x)*sg, dir=normalize(side*.82-vD*.57); vec2 sl=dir*cos(ph)*a*.38;
        float LT=max(.64*v*v,2.); sl+=vD*cos(6.2832*(d-5.)/LT)*exp(-pow(l/(1.+.22*d),2.))*stern*p*exp(-age*.2)*.16; // Heckwellen
        gl_FragColor=vec4(core+foam,sl,1.); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
  }
  update(r, t, bow, dir, speed) { // aufgezeichnet wird das Heck, davor liegen noch Heck- und Bugpunkt von jetzt
    const LEN = 5.9, st = { x: bow.x - dir.x * LEN, z: bow.z - dir.z * LEN };
    const P = this.pts, last = P[P.length - 1];
    if (last && (Math.hypot(st.x - last.x, st.z - last.z) > 8 || t < last.t)) P.length = 0;
    if (!last || Math.hypot(st.x - last.x, st.z - last.z) > 0.7) { if (last && P.length) this.dist += Math.hypot(st.x - last.x, st.z - last.z); P.push({ x: st.x, z: st.z, t, d: this.dist, v: Math.max(0, speed), dx: dir.x, dz: dir.z }); if (P.length > TRAIL) P.shift(); }
    while (P.length && t - P[0].t > 26) P.shift();
    const n = P.length, dn = n ? this.dist + Math.hypot(st.x - P[n - 1].x, st.z - P[n - 1].z) : 0, head = dn + LEN, texel = WAKE_SIZE / this.rt.width;
    this.box.set(Math.round((bow.x - dir.x * 22) / texel) * texel, Math.round((bow.z - dir.z * 22) / texel) * texel, 1 / WAKE_SIZE);
    const a = this.geo.attributes, pa = a.position.array, aa = a.aA.array, da = a.aD.array;
    for (let i = 0; i <= n + 1; i++) {
      const q = i < n ? P[i] : { x: i > n ? bow.x + dir.x * 0.3 : st.x, z: i > n ? bow.z + dir.z * 0.3 : st.z, t, d: i > n ? head : dn, v: Math.max(0, speed), dx: dir.x, dz: dir.z }, tx = q.dx, tz = q.dz; // Bugrichtung statt Wegtangente: ändert sich stetig, Bänder überlappen nicht
      const d = head - q.d, w = 2.2 + 0.48 * d;
      for (let s = 0; s < 2; s++) { const k = i * 2 + s, S = s ? w : -w; pa[k * 3] = q.x - tz * S; pa[k * 3 + 2] = q.z + tx * S; aa[k * 4] = S; aa[k * 4 + 1] = d; aa[k * 4 + 2] = t - q.t; aa[k * 4 + 3] = q.v; da[k * 2] = tx; da[k * 2 + 1] = tz; }
    }
    a.position.needsUpdate = a.aA.needsUpdate = a.aD.needsUpdate = true; this.geo.setDrawRange(0, (n + 1) * 6);
    if (!r) return; const old = r.getRenderTarget(), oa = r.getClearAlpha(), oc = this._c ??= new THREE.Color(), am = r.shadowMap.autoUpdate; r.getClearColor(oc); r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(old); r.setClearColor(oc, oa); r.shadowMap.autoUpdate = am;
  }
}

export class BoatView {
  constructor(ctx) {
    this.ctx = ctx; const g = this.group = new THREE.Group(); ctx.scene.add(g);
    const wood = this.wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, flatShading: true, side: THREE.DoubleSide });
    this.hull = buildHull(wood); g.add(this.hull); this.hullDry = true;
    this.seat = new THREE.Object3D(); this.seat.position.set(0, 0.2, 2.12); g.add(this.seat);
    // Wasser im Boot
    const bl = this.bilge = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#0c3338', roughness: 0.55, transparent: true, opacity: 0.86, side: THREE.DoubleSide })), NB = this.nb = 18, ix = []; bl.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NB + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); bl.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((NB + 1) * 6).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    for (let i = 0; i < NB; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); bl.geometry.setIndex(ix); bl.frustumCulled = false; bl.visible = false; bl.receiveShadow = true; g.add(bl);
    // Mast
    let b = new Build(8); b.color('#8c6640', 0.03); b.tube([[0, -0.3, 0], [0, 1.6, 0], [0, 3.4, 0], [0, 4.55, 0]], [0.075, 0.07, 0.055, 0.035], 8); b.color(IRON, 0); b.tube([[0, 0.24, 0], [0, 0.34, 0]], 0.095, 8); b.color('#b08a3e', 0); b.tube([[0, 4.5, 0], [0, 4.6, 0], [0, 4.68, 0]], [0.03, 0.055, 0.015], 6);
    const mast = b.mesh(wood); mast.position.z = -0.6; g.add(mast);
    // Stage (Tauwerk)
    b = new Build(9); b.color(ROPE, 0.02); b.tube([[0, 4.35, -0.6], [0, 1.25, -3.24]], 0.012, 4); for (const s of [-1, 1]) { b.tube([[0, 4.3, -0.6], [s * 0.98, 0.52, -0.32]], 0.012, 4); b.color(DARK, 0); b.tube([[s * 0.93, 0.7, -0.335], [s * 0.985, 0.5, -0.32]], 0.03, 5); b.color(ROPE, 0.02); } g.add(b.mesh(wood));
    // Rigg: dreht um den Mast, Sehne lokal +z
    const rig = this.rig = new THREE.Group(); rig.position.z = -0.6; g.add(rig);
    b = new Build(10); b.color('#8c6640', 0.03); b.tube([BOOM_A, [0.07, 1.06, 1], BOOM_B], [0.035, 0.045, 0.03], 7); this.boom = b.mesh(wood); rig.add(this.boom);
    b = new Build(11); b.color('#8c6640', 0.03); b.tube([[0, 0, -0.55], [0, 0.42, 0.5], [0, 0.98, 1.95]], [0.03, 0.045, 0.026], 7); this.yard = b.mesh(wood); this.yard.position.x = 0.07; rig.add(this.yard);
    const sg = this.sailGeo = new THREE.PlaneGeometry(1, 1, NU, NV); sg.attributes.position.setUsage(THREE.DynamicDrawUsage); const tex = sailTexture();
    this.sailMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0x000000, roughness: 0.92, side: THREE.DoubleSide }); this.sail = new THREE.Mesh(sg, this.sailMat); this.sail.castShadow = this.sail.receiveShadow = true; this.sail.frustumCulled = false; rig.add(this.sail);
    b = new Build(12); for (let i = 0; i < 9; i++) { b.color(i % 2 ? '#8e3428' : '#dbcba8', 0.05); const z0 = -0.3 + i * 0.28, r0 = 0.1 + 0.025 * Math.sin(i * 2.1), y = z => 1.1 + (z + 0.42) * 0.056; b.tube([[0.07, y(z0), z0], [0.07, y(z0 + 0.14), z0 + 0.14], [0.07, y(z0 + 0.28), z0 + 0.28]], [r0 * 0.88, r0 * 1.12, r0 * 0.88], 7); b.color(ROPE, 0); b.tube([[0.07, y(z0) - 0.005, z0 - 0.015], [0.07, y(z0), z0 + 0.015]], r0 * 1.02, 7); }
    this.furl = b.mesh(wood); rig.add(this.furl);
    // Schot vom Baum zum Heck
    this.sheetLine = this.line(ROPE); this.moor = this.line(ROPE); this.moor.visible = false;
    // Ruder mit Pinne
    const rd = this.rudder = new THREE.Group(); rd.position.set(0, 0, 3.13); rd.rotation.order = 'YXZ'; g.add(rd); b = new Build(13); b.color(OAK, 0.05); b.beam([0, -0.6, 0.0], [0, 0.0, 0.1], 0.045, 0.38, 0.05, 0.3, [0, 0, 1]); b.beam([0, 0.0, 0.1], [0, 0.4, 0.17], 0.05, 0.3, 0.055, 0.2, [0, 0, 1]); b.beam([0, 0.4, 0.17], [0, 0.8, 0.12], 0.055, 0.2, 0.05, 0.1, [0, 0, 1]); b.color(IRON, 0); for (const y of [0.05, 0.45]) b.beam([0, y, -0.02], [0, y, 0.2], 0.07, 0.04); b.color(PALE, 0); b.tube([[0.0, 0.74, 0.1], [0.1, 0.76, -0.1], [0.1, 0.7, -0.45], [0.02, 0.62, -0.98]], [0.028, 0.03, 0.026, 0.022], 6); rd.add(b.mesh(wood));
    // Riemen: Drehpunkt an der Dolle
    this.oars = [-1, 1].map(s => { const o = new THREE.Group(), p = hullPoint(0.21 / HL, 1, s); o.position.set(p[0], p[1] + 0.1, 0.21); o.rotation.order = 'YZX'; const q = new Build(14 + s); q.color(PALE, 0.04); q.tube([[-s * 0.86, 0, 0], [s * 1.5, 0, 0]], [0.022, 0.03], 6); q.beam([s * 1.45, 0, 0], [s * 2.15, 0, 0], 0.13, 0.025, 0.16, 0.018); q.color(ROPE, 0); q.tube([[-s * 0.05, 0, 0], [s * 0.06, 0, 0]], 0.042, 6); o.add(q.mesh(wood)); g.add(o); return { o, s, base: o.position.clone() }; }); this.rowT = 0;
    // Wimpel zeigt den scheinbaren Wind
    const pg = this.penGeo = new THREE.PlaneGeometry(1, 0.2, 8, 1); this.pennant = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: '#b8432e', side: THREE.DoubleSide, roughness: 0.9, emissive: '#5a1c12', emissiveIntensity: 0.35 })); this.pennant.castShadow = true; this.pennant.position.set(0, 4.42, -0.6); g.add(this.pennant); this.penA = 0;
    // Gischt
    this.sprN = 0; this.spr = { n: 260, p: new Float32Array(780), a: new Float32Array(520), v: new Float32Array(780) }; const pgm = new THREE.BufferGeometry(); pgm.setAttribute('position', new THREE.BufferAttribute(this.spr.p, 3)); pgm.setAttribute('aS', new THREE.BufferAttribute(this.spr.a, 2));
    this.sprMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uH: { value: 800 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec2 aS; uniform float uH; varying float vA; varying float vR; \n#include <fog_pars_vertex>\nvoid main(){ vA=aS.x; vR=aS.y*37.; vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition; gl_PointSize=clamp(aS.y*uH*projectionMatrix[1][1]*.5/max(-mvPosition.z,.1),0.,160.); if(aS.x<=0.) gl_Position=vec4(2.,2.,2.,1.);\n#include <fog_vertex>\n}`,
      fragmentShader: `uniform vec3 uLight; varying float vA; varying float vR; \n#include <fog_pars_fragment>\nvoid main(){ vec2 q=gl_PointCoord-.5; float a=atan(q.y,q.x), r=length(q)*(1.+.10*sin(a*3.+vR)+.08*sin(a*5.+vR*2.)); float s=smoothstep(.46,.12,r)*vA*.7; if(s<.01) discard; gl_FragColor=vec4(vec3(.86,.92,.93)*uLight,s);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
    this.spray = new THREE.Points(pgm, this.sprMat); this.spray.frustumCulled = false; this.spray.renderOrder = 2; ctx.scene.add(this.spray); this.sprK = 0; this.acc = 0;
    this.wake = new Wake(ctx.quality === 'niedrig'); this.wakeTexture = this.wake.rt.texture; this.wakeBox = this.wake.box;
    this.set = 0; this.bulge = 0; this.flut = 0; this.arrows = {}; this.rnd = rng(77); this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._o = {}; this.t = 0;
    this.update(0);
  }
  line(color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 13), 3)); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color })); l.frustumCulled = false; this.group.add(l); return l; }
  drawLine(l, ax, ay, az, bx, by, bz, sag) { const p = l.geometry.attributes.position; for (let i = 0; i < 13; i++) { const f = i / 12; p.setXYZ(i, lerp(ax, bx, f), lerp(ay, by, f) - sag * 4 * f * (1 - f), lerp(az, bz, f)); } p.needsUpdate = true; }
  updateSail(dt, tel, boom) {
    const b = this.ctx.boat, t = this.t, target = [0, 0.6, 1][b.stage ?? 0] ?? 1; this.set += clamp(target - this.set, -dt * 0.9, dt * 0.9); if (!dt) this.set = target;
    const on = this.set > 0.04, h = Math.max(0.02, this.set); this.sail.visible = on; this.furl.visible = this.set < 0.97; this.furl.scale.set(1, 1, 1);
    // Rahe: gerefft tiefer, geborgen liegt sie auf dem Baum
    const yA = lerp(1.24, 3.2, h), slope = lerp(0.08, 1, smooth(0, 0.6, h)); this.yard.position.y = yA + 0.02; this.yard.rotation.x = (1 - slope) * 0.42;
    // Kraft quer zum Tuch: baucht nach Lee; bei kleinem Anstellwinkel killt es
    const fx = tel.side || 0, fz = -(tel.drive || 0), fn = fx * Math.cos(boom) - fz * Math.sin(boom), k = Math.min(1, dt * 6) || 1;
    const goal = Math.sign(fn) * Math.min(1, Math.pow(Math.abs(fn) / 420, 0.6)), al = Math.abs(tel.alpha || 0), luff = on ? (1 - smooth(3, 13, al)) * smooth(0.5, 4, tel.aw || 0) : 0;
    this.bulge += (goal * (1 - luff * 0.8) - this.bulge) * k; this.flut += (luff - this.flut) * k; if (!on) return;
    const p = this.sailGeo.attributes.position, amp = this.bulge * 0.66 * Math.sqrt(h), fl = this.flut * 0.15, sp = 9 + (tel.aw || 0) * 0.9;
    for (let j = 0, i = 0; j <= NV; j++) for (let q = 0; q <= NU; q++, i++) {
      const u = q / NU, v = 1 - j / NV, zb = lerp(BOOM_A[2], BOOM_B[2], u), yb = lerp(BOOM_A[1], BOOM_B[1], u) + 0.05, c = Math.cos(this.yard.rotation.x), s = Math.sin(this.yard.rotation.x), y0 = u < 0.42 ? lerp(0, 0.42, u / 0.42) : lerp(0.42, 0.98, (u - 0.42) / 0.58), z0 = lerp(-0.55, 1.95, u), zt = z0 * c + y0 * s, yt = yA + y0 * c - z0 * s - 0.03;
      const belly = Math.sin(Math.PI * Math.pow(u, 0.72)) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, v * 0.88 + 0.12))) * (0.3 + 0.7 * Math.sqrt(Math.max(0, 1 - v * v * 0.8))) , edge = u * (1 - u) * 2.2 + u * 0.35;
      const wrinkle = 0.012 * Math.sin(u * 40 + v * 6) * (1 - Math.abs(this.bulge)) , w = amp * belly * 1.15 + fl * edge * Math.sin(v) * 1.3 * Math.sin(u * 9 - t * sp + v * 4) + fl * 0.5 * u * v * Math.sin(t * sp * 0.7 + v * 7) + 0.05 * amp * u * (1 - v) + wrinkle * v * (1 - v) * 4;
      p.setXYZ(i, 0.07 + w, lerp(yb, yt, v) - Math.abs(w) * 0.06, lerp(zb, zt, v) - Math.abs(w) * 0.12 * u);
    }
    p.needsUpdate = true; this.sailGeo.computeVertexNormals();
    // Gegenlicht scheint durchs Tuch
    const sun = this.ctx.sky?.uniforms?.uSunColor?.value; if (sun) this.sailMat.emissive.copy(sun).multiplyScalar(0.055);
  }
  emit(x, y, z, vx, vy, vz, size, life) { const s = this.spr, k = this.sprK = (this.sprK + 1) % s.n; s.p[k * 3] = x; s.p[k * 3 + 1] = y; s.p[k * 3 + 2] = z; s.v[k * 3] = vx; s.v[k * 3 + 1] = vy; s.v[k * 3 + 2] = vz; s.a[k * 2] = life; s.a[k * 2 + 1] = size; }
  updateBilge(b) {
    const w = b.water, m = this.bilge; m.visible = w > 8 && !b.capsized; if (!m.visible) return; const p = m.geometry.attributes.position, h = b.tel.heel * Math.PI / 180, tx = Math.tan(clamp(h, -0.6, 0.6)), tz = clamp((b.slosh[1] || 0) * 0.12, -0.12, 0.12), lvl = -0.27 + 0.42 * Math.sqrt(w / b.d.flood.max), t = this.t;
    for (let i = 0; i <= this.nb; i++) { const u = -0.86 + 1.72 * i / this.nb; for (const s of [0, 1]) { const sg = s ? 1 : -1; let x = 0.5, y = 0; for (let k = 0; k < 4; k++) { y = clamp(lvl + sg * x * tx + u * tz * 3 + 0.012 * Math.sin(t * 5 + u * 9 + s), keelAt(u) + 0.03, sheerAt(u) - 0.03); const v = clamp((y - keelAt(u)) / (sheerAt(u) - keelAt(u)), 0, 1); x = beamAt(u) * Math.pow(Math.sqrt(1 - (1 - v) ** 2), 0.85) - 0.02; } p.setXYZ(i * 2 + s, sg * Math.max(0, x), y, u * HL); } }
    p.needsUpdate = true;
  }
  splash(side, power) { // Brecher schlägt auf die Bordwand
    const r = this.rnd, g = this.group, wx = this.ctx.boat.vel; for (let i = 0, n = 26 + 40 * power; i < n; i++) { const q = this._w.set(-side * (0.9 + r() * 0.4), 0.2 + r() * 0.5, (r() - 0.5) * 4.6).applyQuaternion(g.quaternion).add(g.position), d = this._v.set(side * (0.6 + r() * 2.6), 0, (r() - 0.5) * 2).applyQuaternion(g.quaternion); this.emit(q.x, q.y, q.z, d.x + wx[0], 1.6 + r() * 3.2 * power, d.z + wx[2], 0.16 + r() * 0.34, 0.95); }
  }
  updateSpray(dt, b, dir) {
    const s = this.spr, r = this.rnd, v = b.tel.speed || 0, oc = this.ctx.ocean, t = this.ctx.time ?? 0;
    if (dt && oc && !b.capsized) {
      const bow = this._v.set(0, 0.05, -2.75).applyQuaternion(this.group.quaternion).add(this.group.position), o = oc.sample(bow.x, bow.z, t, this._o), dig = o.y - bow.y, rel = clamp(dig - (this.dig ?? dig), -1, 1) / dt; this.dig = dig;
      this.acc += dt * (dig > -0.25 ? smooth(2.2, 6, v) * 26 : 0) + (rel > 1.2 && dig > -0.1 ? dt * rel * 45 * smooth(0.8, 3, v) : 0); const big = clamp(rel * 0.35, 0, 1.3);
      for (; this.acc > 1; this.acc--) { const sd = r() < 0.5 ? -1 : 1, q = this._w.set(sd * (0.25 + r() * 0.5), 0, -2.75 + r() * 1.1).applyQuaternion(this.group.quaternion).add(this.group.position), sx = -dir.z * sd, sz = dir.x * sd, k = 0.6 + r() * 1.1 + big; this.emit(q.x, o.y + 0.03, q.z, dir.x * v * 0.55 + sx * k, 0.7 + r() * 1.2 + big * 1.8, dir.z * v * 0.55 + sz * k, 0.09 + r() * 0.17 + big * 0.12, 0.75); }
    }
    const wx = b.tel.wind?.[0] || 0, wz = b.tel.wind?.[1] || 0;
    for (let k = 0; k < s.n; k++) if (s.a[k * 2] > 0) { s.a[k * 2] = Math.max(0, s.a[k * 2] - dt * 0.85); s.v[k * 3 + 1] -= 6.5 * dt; s.v[k * 3] += (wx - s.v[k * 3]) * dt * 0.7; s.v[k * 3 + 2] += (wz - s.v[k * 3 + 2]) * dt * 0.7; for (let a = 0; a < 3; a++) s.p[k * 3 + a] += s.v[k * 3 + a] * dt; s.a[k * 2 + 1] += dt * 0.12; }
    this.spray.geometry.attributes.position.needsUpdate = this.spray.geometry.attributes.aS.needsUpdate = true;
    const u = this.sprMat.uniforms, sk = this.ctx.sky?.uniforms; u.uH.value = this.ctx.renderer?.domElement.height ?? 800; if (sk) u.uLight.value.copy(sk.uSunColor.value).multiplyScalar(0.2).add(this._col ??= new THREE.Color()).add(sk.uAmbient ? sk.uAmbient.value : this._col);
    u.uLight.value.multiplyScalar(0.55);
  }
  updateForces(b) {
    const on = !!this.ctx.debug?.forces, A = this.arrows; if (!on) { for (const k in A) A[k].visible = false; return; }
    const list = [...b.tel.forces, { name: 'Fahrt', f: [b.vel[0] * 200, 0, b.vel[2] * 200], p: [0, 1.4, 0] }, { name: 'Wind', f: [(b.tel.wind?.[0] || 0) * 130, 0, (b.tel.wind?.[1] || 0) * 130], p: [0, 4.9, -0.6] }], C = { Segel: 0xffc040, Kiel: 0x40c0ff, Ruder: 0xff5a7a, Fahrt: 0xffffff, Wind: 0x8affc0 };
    for (const k in A) A[k].visible = false;
    for (const f of list) { let a = A[f.name]; if (!a) { a = A[f.name] = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, C[f.name] ?? 0xffffff); a.line.material.depthTest = a.cone.material.depthTest = false; a.line.renderOrder = a.cone.renderOrder = 50; a.line.material.transparent = a.cone.material.transparent = true; this.ctx.scene.add(a); }
      const v = this._v.set(...f.f), l = v.length(); if (l < 15) continue; a.visible = true; a.setDirection(v.divideScalar(l)); a.setLength(clamp(l / 260, 0.3, 6), 0.32, 0.18); a.position.set(...f.p).applyQuaternion(this.group.quaternion).add(this.group.position); }
  }
  update(dt) {
    const { ctx, group: g } = this, b = ctx.boat; if (!b) return; this.t += dt; const tel = b.tel, t = this.t;
    g.position.set(b.pos[0], b.pos[1], b.pos[2]); g.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]); this.rig.rotation.y = b.boom; this.rudder.rotation.y = b.rudder; g.updateMatrixWorld(true);
    const up = this._v.set(0, 1, 0).applyQuaternion(g.quaternion).y; this.hullDry = !b.capsized && up > 0.35;
    { const k = (b.hike || 0) * clamp(tel.heel / 8, -1, 1), s = this.seat; s.position.x += (-k * 0.62 - s.position.x) * Math.min(1, dt * 7); s.position.y = 0.2 + Math.abs(s.position.x) * 0.42; s.rotation.z = -s.position.x * 0.75; } // nach Luv hinauslehnen
    this.updateBilge(b); this.updateSail(dt, tel, b.boom);
    // Schot: vom Baumende zur Heckducht
    const cb = Math.cos(b.boom), sb = Math.sin(b.boom), L = 1.9; this.sheetLine.visible = !b.capsized; this.drawLine(this.sheetLine, 0.07 * cb + sb * L, 1.05, -0.6 + cb * L, 0.12, 0.34, 1.98, 0.06 + 0.2 * this.flut);
    // Festmacher zum Steg
    const pier = ctx.world?.pier; this.moor.visible = !!(b.moored && pier); if (this.moor.visible) { const dx = pier.x1 - pier.x0, dz = pier.z1 - pier.z0, l2 = dx * dx + dz * dz || 1, w = this._v.set(0, 0.9, -3).applyQuaternion(g.quaternion).add(g.position), f = clamp(((w.x - pier.x0) * dx + (w.z - pier.z0) * dz) / l2, 0, 1), px = pier.x0 + dx * f, pz = pier.z0 + dz * f, e = Math.hypot(w.x - px, w.z - pz) || 1, k = Math.min(1, (pier.width || 2) * 0.45 / e), q = g.worldToLocal(this._w.set(px + (w.x - px) * k, (pier.y ?? 1) + 0.05, pz + (w.z - pz) * k)); this.drawLine(this.moor, 0, 0.95, -3.27, q.x, q.y, q.z, 0.22); }
    // Riemen: Schlag passend zum Kraftpuls der Physik (sin 4t), sonst längs im Boot verstaut
    const row = b.row && b.crew && !b.capsized ? b.row : 0; this.rowT += clamp((row ? 1 : 0) - this.rowT, -dt * 2.5, dt * 2.5); const ph = (ctx.time ?? 0) * 4, m = smooth(0, 1, this.rowT);
    for (const { o, s, base } of this.oars) { const turn = row && b.steer ? s * b.steer < 0 ? 1.15 : 0.55 : 1, sweep = -Math.cos(ph) * 0.5 * (row || 1) * turn, dip = Math.sin(ph) > 0 ? -0.36 : -0.02; this.dip = this.dip ?? dip; const dd = lerp(-0.02, -0.36, smooth(-0.45, 0.35, Math.sin(ph)));
      o.rotation.y = lerp(s * Math.PI / 2, -s * sweep, m); o.rotation.z = lerp(0, s * dd, m); o.position.set(lerp(s * 0.4, base.x, m), lerp(0.32, base.y, m), lerp(0.25, base.z, m)); o.rotation.x = Math.PI / 2 * m * (0.5 - 0.5 * Math.sin(ph)); }
    // Wimpel
    const awa = tel.awa * Math.PI / 180, dA = Math.atan2(Math.sin(awa - this.penA), Math.cos(awa - this.penA)), aw = tel.aw || 0; this.penA += dA * Math.min(1, dt * 5 || 1); this.pennant.rotation.y = this.penA - Math.PI / 2;
    const pp = this.penGeo.attributes.position, li = smooth(0.5, 5, aw); for (let i = 0; i < pp.count; i++) { const f = (i % 9) / 8, sg = i < 9 ? 1 : -1, x = f * lerp(0.55, 1.05, li); pp.setXYZ(i, x, sg * 0.11 * (1 - f * 0.85) - (1 - li) * f * f * 0.85, Math.sin(f * 7 - t * (5 + aw)) * 0.09 * f * (0.3 + li)); } pp.needsUpdate = true; this.penGeo.computeVertexNormals();
    // Kielwasser
    const dir = this._w.set(0, 0, -1).applyQuaternion(g.quaternion); dir.y = 0; dir.normalize(); const d = { x: dir.x, z: dir.z }, bow = { x: g.position.x + d.x * 2.9, z: g.position.z + d.z * 2.9 };
    this.wake.update(ctx.renderer, ctx.time ?? 0, bow, d, b.capsized || tel.grounded ? 0 : Math.max(tel.speed, 0)); this.updateSpray(dt, b, d); this.updateForces(b);
  }
}
