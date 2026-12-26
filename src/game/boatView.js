// Sichtbares Boot: geklinkerter Rumpf, Luggersegel, Riemen, Pinne, Wimpel, Kielwasser, Gischt, Kraftpfeile.
import * as THREE from 'three';
import { clamp, lerp, smooth, rng } from '../core/noise.js';
import { hullOf, shipOf } from '../core/ships.js';
import { Build, buildHull, FLOOR, DARK, IRON, OAK, PALE, ROPE } from './shipHull.js';

export { Build };
export const HULL_CUT_GLSL = `
uniform mat4 uHullInv[HULLS]; uniform float uHullOn[HULLS]; // on: 1 trocken, 0 voll Wasser, -1 kein Boot
uniform vec4 uHullA[HULLS], uHullB[HULLS]; // Rumpfform wie hullOf: hl, hb, p, q und Bordhöhe, Sprung vorn, Sprung achtern, Kiel
float hullOne(mat4 inv,float on,vec4 A,vec4 B,vec3 w){ vec3 p=(inv*vec4(w,1.)).xyz; float t=abs(p.z)/A.x; if(t>1.8||abs(p.x)>A.y+3.) return 9.;
  float tc=min(t,1.), b=A.y*pow(max(0.,1.-pow(tc,A.z)),A.w), ys=B.x+(p.z<0.?B.y:B.z)*tc*tc*tc, yk=B.w-1.55*B.w*pow(tc,6.);
  float v=clamp((p.y-yk)/(ys-yk),0.,1.), x=b*pow(sqrt(max(0.,1.-(1.-v)*(1.-v))),.85);
  float d=max(abs(p.x)-x,0.)+max(t-1.,0.)*A.x;
  if(on>.5&&t<1.&&p.y>yk&&p.y<ys+1.1&&abs(p.x)<x-.012) return -1.;
  return d+max(p.y-ys-.6,0.); }
// <0 im Boot (dort kein Wasser zeichnen), sonst ungefährer Abstand zum nächsten Rumpf in m
float hullField(vec3 w){ float d=9.; for(int i=0;i<HULLS;i++) if(uHullOn[i]>-.5) d=min(d,hullOne(uHullInv[i],uHullOn[i],uHullA[i],uHullB[i],w)); return d; }`;

const NU = 12, NV = 9; // Segelraster
const BOOM_A = [0.07, 0.98, -0.42], BOOM_B = [0.07, 1.14, 2.42]; // Luggersegel der Jolle im Rigg-Raum (Ursprung am Mastfuß)
function sailTexture(R) {
  const S = 256, px = new Uint8Array(S * S * 4), r = rng(3), hex = c => [16, 8, 0].map(k => parseInt(c.slice(1), 16) >> k & 255), [red, lin] = (R.colors || ['#8e3428', '#dbcba8']).map(hex), NP = R.panels || 7, n = Float32Array.from({ length: 1024 }, () => r());
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S, st = u * NP, k = Math.floor(st), f = st - k, c = k % 2 ? red : lin; let m = 1 - 0.05 * n[(i * 7 + j * 3) % 1024] - 0.05 * n[((i >> 3) + (j >> 4) * 32) % 1024] - 0.1 * n[((i >> 5) + (j >> 5) * 8) % 1024];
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
  constructor(low, kl = 1, kb = 1) {
    this.kl = kl; this.kb = kb; // Länge und Breite im Verhältnis zur Jolle
    this.pts = []; this.rt = new THREE.WebGLRenderTarget(low ? 256 : WAKE_PX, low ? 256 : WAKE_PX, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.box = new THREE.Vector3(0, 0, 0); this.dist = 0; const g = this.geo = new THREE.BufferGeometry(), n = (TRAIL + 2) * 2, idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i <= TRAIL; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide, uniforms: { uBox: { value: this.box }, uK: { value: new THREE.Vector2(kl, kb) } },
      vertexShader: `attribute vec4 aA; attribute vec2 aD; uniform vec3 uBox; varying vec4 vA; varying vec2 vD; varying vec2 vP; void main(){ vA=aA; vD=aD; vP=position.xz; gl_Position=vec4((position.xz-uBox.xy)*uBox.z*2.,0.,1.); }`,
      // vA: Querabstand (m), Weg hinter dem Bug (m), Alter (s), Fahrt (m/s); vD: Fahrtrichtung
      fragmentShader: `uniform vec2 uK; varying vec4 vA; varying vec2 vD,vP; void main(){ float l=abs(vA.x)/uK.y,d=vA.y/uK.x,age=vA.z,v=vA.w,sg=sign(vA.x);
        float p=smoothstep(.5,4.5,v), stern=smoothstep(4.8,6.4,d);
        float w=.30+.075*max(d-5.,0.); float core=exp(-pow(l/w,2.))*stern*exp(-age*.26)*p*1.25; core*=.8+.2*sin(vP.x*2.3+sin(vP.y*1.9)*2.);
        float c=.10+min(d,3.)*.36+max(d-3.,0.)*.30, aw=.20+.055*d; float arm=exp(-pow((l-c)/aw,2.)); // Bugwelle und ihre Arme
        float foam=arm*p*p*(exp(-d*.30)*1.15+exp(-age*.55)*.22);
        float L=clamp(.64*v*v,1.4,7.), ph=6.2832*(l*uK.y*.82+d*uK.x*.57)/L, a=arm*p*exp(-age*.13)*smoothstep(.0,2.,d);
        vec2 side=vec2(-vD.y,vD.x)*sg, dir=normalize(side*.82-vD*.57); vec2 sl=dir*cos(ph)*a*.38;
        float LT=max(.64*v*v,2.); sl+=vD*cos(6.2832*(d-5.)*uK.x/LT)*exp(-pow(l/(1.+.22*d),2.))*stern*p*exp(-age*.2)*.16; // Heckwellen
        gl_FragColor=vec4(core+foam,sl,1.); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
  }
  update(r, t, bow, dir, speed) { // aufgezeichnet wird das Heck, davor liegen noch Heck- und Bugpunkt von jetzt
    const LEN = 5.9 * this.kl, st = { x: bow.x - dir.x * LEN, z: bow.z - dir.z * LEN };
    const P = this.pts, last = P[P.length - 1];
    if (last && (Math.hypot(st.x - last.x, st.z - last.z) > 8 || t < last.t)) P.length = 0;
    if (!last || Math.hypot(st.x - last.x, st.z - last.z) > 0.7) { if (last && P.length) this.dist += Math.hypot(st.x - last.x, st.z - last.z); P.push({ x: st.x, z: st.z, t, d: this.dist, v: Math.max(0, speed), dx: dir.x, dz: dir.z }); if (P.length > TRAIL) P.shift(); }
    while (P.length && t - P[0].t > 26) P.shift();
    const n = P.length, dn = n ? this.dist + Math.hypot(st.x - P[n - 1].x, st.z - P[n - 1].z) : 0, head = dn + LEN, texel = WAKE_SIZE / this.rt.width;
    this.box.set(Math.round((bow.x - dir.x * 22) / texel) * texel, Math.round((bow.z - dir.z * 22) / texel) * texel, 1 / WAKE_SIZE);
    const a = this.geo.attributes, pa = a.position.array, aa = a.aA.array, da = a.aD.array;
    for (let i = 0; i <= n + 1; i++) {
      const q = i < n ? P[i] : { x: i > n ? bow.x + dir.x * 0.3 : st.x, z: i > n ? bow.z + dir.z * 0.3 : st.z, t, d: i > n ? head : dn, v: Math.max(0, speed), dx: dir.x, dz: dir.z }, tx = q.dx, tz = q.dz; // Bugrichtung statt Wegtangente: ändert sich stetig, Bänder überlappen nicht
      const d = head - q.d, w = 2.2 * this.kb + 0.48 * d;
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
    const ship = this.ship = shipOf(ctx.boat?.ship ?? 0), H = this.shape = hullOf(ship), LK = ship.look, [sy, sz] = LK.seat, mz = LK.mast.z, S = this.rigS = LK.rig.scale || 1; this.kl = H.hl / 3.06; this.kb = H.hb / 1.06; this.sq = LK.rig.type === 'rah';
    const parts = this.parts = buildHull(wood, ship, H); this.hull = parts.mesh; this.stemHead = parts.stemHead; this.sternHead = parts.sternHead || null; g.add(this.hull, this.stemHead); if (this.sternHead) g.add(this.sternHead); this.hullDry = true;
    this.seat = new THREE.Object3D(); this.seat.position.set(0, sy, sz); g.add(this.seat);
    // Wasser im Boot
    const bl = this.bilge = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#0c3338', roughness: 0.55, transparent: true, opacity: 0.86, side: THREE.DoubleSide })), NB = this.nb = 18, ix = []; bl.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NB + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage)); bl.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((NB + 1) * 6).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    for (let i = 0; i < NB; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); bl.geometry.setIndex(ix); bl.frustumCulled = false; bl.visible = false; bl.receiveShadow = true; g.add(bl);
    // Mast
    let b = new Build(8); b.color('#8c6640', 0.03); const mh = LK.mast.h, mr = mh / 4.55, mf = sy + FLOOR; b.tube([[0, mf - 0.065, 0], [0, mh * 0.35, 0], [0, mh * 0.75, 0], [0, mh, 0]], [0.075 * mr, 0.07 * mr, 0.055 * mr, 0.035 * mr], 8); b.color(IRON, 0); b.tube([[0, sy + 0.04, 0], [0, sy + 0.14, 0]], 0.095 * mr, 8); b.color('#b08a3e', 0); b.tube([[0, mh - 0.05, 0], [0, mh + 0.05, 0], [0, mh + 0.13, 0]], [0.03, 0.055, 0.015], 6);
    const mast = this.mast = b.mesh(wood); mast.position.z = mz; g.add(mast);
    // Stage (Tauwerk)
    b = new Build(9); b.color(ROPE, 0.02); const top = mh * 0.95, st = parts.stem[3]; b.tube([[0, top, mz], [0, st[1] + 0.23, st[2] + 0.06]], 0.012, 4); if (this.sq) { const q = parts.post[3]; b.tube([[0, top, mz], [0, q[1] + 0.1, q[2] - 0.06]], 0.012, 4); }
    for (const d of this.sq ? [0.35, 1.0] : [0.28]) for (const e of [-1, 1]) { const q = H.point((mz + d) / H.hl, 1, e); b.tube([[0, top - 0.05, mz], q], 0.012, 4); b.color(DARK, 0); const f = 0.2 / Math.hypot(q[0], top - q[1]); b.tube([[q[0] * (1 - f), lerp(q[1], top, f), lerp(q[2], mz, f)], q], 0.03, 5); b.color(ROPE, 0.02); } this.stays = b.mesh(wood); g.add(this.stays);
    // Rigg: dreht um den Mast, Sehne lokal +z
    const rig = this.rig = new THREE.Group(); rig.position.z = mz; rig.scale.setScalar(S); g.add(rig); this.side = 0; this.psi = 0;
    if (this.sq) this.squareRig(LK.rig, wood); else { b = new Build(10); b.color('#8c6640', 0.03); b.tube([BOOM_A, [0.07, 1.06, 1], BOOM_B], [0.035, 0.045, 0.03], 7); this.boom = b.mesh(wood); rig.add(this.boom);
    b = new Build(11); b.color('#8c6640', 0.03); b.tube([[0, 0, -0.55], [0, 0.42, 0.5], [0, 0.98, 1.95]], [0.03, 0.045, 0.026], 7); this.yard = b.mesh(wood); this.yard.position.x = 0.07; rig.add(this.yard); }
    const sg = this.sailGeo = new THREE.PlaneGeometry(1, 1, NU, NV); sg.attributes.position.setUsage(THREE.DynamicDrawUsage); const tex = sailTexture(LK.rig); this.sailSize = this.sq ? [LK.rig.w, LK.rig.top - LK.rig.foot] : [2.65 * S, 2.6 * S]; this.showSail = false;
    this.sailMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0x000000, roughness: 0.92, side: THREE.DoubleSide }); this.sail = new THREE.Mesh(sg, this.sailMat); this.sail.castShadow = this.sail.receiveShadow = true; this.sail.frustumCulled = false; rig.add(this.sail);
    if (!this.sq) { b = new Build(12); const CL = LK.rig.colors || ['#8e3428', '#dbcba8']; for (let i = 0; i < 9; i++) { b.tag = i % 2 ? 3 : 4; b.color(CL[i % 2 ? 0 : 1], 0.05); const z0 = -0.3 + i * 0.28, r0 = 0.1 + 0.025 * Math.sin(i * 2.1), y = z => 1.1 + (z + 0.42) * 0.056; b.tube([[0.07, y(z0), z0], [0.07, y(z0 + 0.14), z0 + 0.14], [0.07, y(z0 + 0.28), z0 + 0.28]], [r0 * 0.88, r0 * 1.12, r0 * 0.88], 7); b.tag = 0; b.color(ROPE, 0); b.tube([[0.07, y(z0) - 0.005, z0 - 0.015], [0.07, y(z0), z0 + 0.015]], r0 * 1.02, 7); }
    this.furl = b.mesh(wood); rig.add(this.furl); }
    // Schot vom Baum zum Heck
    this.sheetLine = this.line(ROPE); this.sheetLine2 = this.sq ? this.line(ROPE) : null; this.moor = this.line(ROPE); this.moor.visible = false;
    // Ruder mit Pinne
    const rd = this.rudder = new THREE.Group(); this.tiller = new THREE.Vector3(0.03, 0.66, -0.9); if (LK.rudder === 'heck') rd.position.set(0, sy - 0.2, H.hl + 0.07); else rd.position.set(H.beamAt(sz / H.hl) + 0.16, sy, sz + 0.05); rd.rotation.order = 'YXZ'; g.add(rd); b = new Build(13); if (LK.rudder === 'heck') { b.color(OAK, 0.05); b.beam([0, -0.6 - (sy - 0.2), 0.0], [0, 0.0, 0.1], 0.045, 0.38, 0.05, 0.3, [0, 0, 1]); b.beam([0, 0.0, 0.1], [0, 0.4, 0.17], 0.05, 0.3, 0.055, 0.2, [0, 0, 1]); b.beam([0, 0.4, 0.17], [0, 0.8, 0.12], 0.055, 0.2, 0.05, 0.1, [0, 0, 1]); b.color(IRON, 0); for (const y of [0.05, 0.45]) b.beam([0, y, -0.02], [0, y, 0.2], 0.07, 0.04); b.color(PALE, 0); b.tube([[0.0, 0.74, 0.1], [0.1, 0.76, -0.1], [0.1, 0.7, -0.45], [0.02, 0.62, -0.98]], [0.028, 0.03, 0.026, 0.022], 6); } else { // Seitenruder an Steuerbord, die Pinne reicht quer herein
      const x = -(rd.position.x - 0.12), y = sy; this.tiller.set(x, 0.46, 0); b.color(OAK, 0.05); b.tube([[0, -0.35 - y * 0.6, 0], [0, 0.62, 0]], [0.06, 0.05], 7); b.beam([0, -0.85 - y, 0.1], [0, -0.25 - y * 0.6, 0.04], 0.05, 0.52, 0.065, 0.2, [0, 0, 1]); b.color(PALE, 0); b.tube([[0.02, 0.56, 0], [x * 0.5, 0.52, 0], [x - 0.1, 0.45, 0]], [0.034, 0.03, 0.024], 6); b.color(ROPE, 0); b.tube([[0, -0.02, 0], [0, 0.06, 0]], 0.085, 7); }
    rd.add(b.mesh(wood));
    // Riemen: Drehpunkt an der Dolle
    const oz = sz - 1.91, oy = H.sheerAt(oz / H.hl) + 0.1, ox = H.beamAt(oz / H.hl), inn = ox - 0.2, ol = Math.min(3.1, 2.15 * oy / 0.6), grip = ox - 0.28; this.oarDip = Math.asin(Math.min(0.6, (oy + 0.16) / ol)); this.oarRest = [sy + 0.12, sz - 1.87];
    this.oars = [-1, 1].map(s => { const o = new THREE.Group(); o.position.set(s * ox, oy, oz); o.rotation.order = 'YZX'; const q = new Build(14 + s); q.color(PALE, 0.04); q.tube([[-s * inn, 0, 0], [s * (ol - 0.65), 0, 0]], [0.022, 0.03], 6); q.beam([s * (ol - 0.7), 0, 0], [s * ol, 0, 0], 0.13, 0.025, 0.16, 0.018); q.color(ROPE, 0); q.tube([[-s * 0.05, 0, 0], [s * 0.06, 0, 0]], 0.042, 6); o.add(q.mesh(wood)); g.add(o); return { o, s, grip, base: o.position.clone() }; }); this.rowT = 0;
    // Wimpel zeigt den scheinbaren Wind
    const pg = this.penGeo = new THREE.PlaneGeometry(1, 0.2, 8, 1); this.pennant = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: '#b8432e', side: THREE.DoubleSide, roughness: 0.9, emissive: '#5a1c12', emissiveIntensity: 0.35 })); this.pennant.castShadow = true; this.pennant.position.set(0, mh - 0.13, mz); g.add(this.pennant); this.penA = 0;
    // Gischt
    this.sprN = 0; this.spr = { n: 260, p: new Float32Array(780), a: new Float32Array(520), v: new Float32Array(780) }; const pgm = new THREE.BufferGeometry(); pgm.setAttribute('position', new THREE.BufferAttribute(this.spr.p, 3)); pgm.setAttribute('aS', new THREE.BufferAttribute(this.spr.a, 2));
    this.sprMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uH: { value: 800 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec2 aS; uniform float uH; varying float vA; varying float vR; \n#include <fog_pars_vertex>\nvoid main(){ vA=aS.x; vR=aS.y*37.; vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition; gl_PointSize=clamp(aS.y*uH*projectionMatrix[1][1]*.5/max(-mvPosition.z,.1),0.,160.); if(aS.x<=0.) gl_Position=vec4(2.,2.,2.,1.);\n#include <fog_vertex>\n}`,
      fragmentShader: `uniform vec3 uLight; varying float vA; varying float vR; \n#include <fog_pars_fragment>\nvoid main(){ vec2 q=gl_PointCoord-.5; float a=atan(q.y,q.x), r=length(q)*(1.+.10*sin(a*3.+vR)+.08*sin(a*5.+vR*2.)); float s=smoothstep(.46,.12,r)*vA*.7; if(s<.01) discard; gl_FragColor=vec4(vec3(.86,.92,.93)*uLight,s);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
    this.spray = new THREE.Points(pgm, this.sprMat); this.spray.frustumCulled = false; this.spray.renderOrder = 2; ctx.scene.add(this.spray); this.sprK = 0; this.acc = 0;
    this.wake = new Wake(ctx.quality === 'niedrig', this.kl, this.kb); this.wakeTexture = this.wake.rt.texture; this.wakeBox = this.wake.box;
    this.set = 0; this.bulge = 0; this.flut = 0; this.arrows = {}; this.rnd = rng(77); this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._o = {}; this.t = 0;
    this.addMounts(); this.update(0); ctx.styleShip?.(this);
  }
  // Ansatzpunkte für die Gestaltung (game/shipStyle.js): -z nach vorn, y nach oben, userData.size = empfohlene Höhe in m
  addMounts() {
    const { group: g, shape: H, ship, parts } = this, L = ship.look, k = L.stem, mz = L.mast.z, floor = L.seat[0] + FLOOR, st = parts.stem[3], po = parts.post[3], gz = [-2.05, -2.15, -5.25, -4.35][ship.nr] ?? -H.hl * 0.65, lz = (L.seat[1] + 0.75) / H.hl, lp = H.point(lz, 1, -1); this.mounts = {};
    for (const [n, x, y, z, size, turn = 0] of [['bug', 0, st[1], st[2], 0.75 * (1 + (k - 1) * 0.8)], ['heck', 0, po[1], po[2], 0.55 * (1 + (k - 1) * 0.8), Math.PI], ['goetze', 0, floor + 0.02, gz, 0.8 + 0.35 * (this.kl - 1)], ['laterne', lp[0], lp[1] + 0.03, lp[2], 0.4], ['masttop', 0, L.mast.h + 0.13, mz, 0.4]]) { const o = this.mounts[n] = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = turn; o.userData.size = size; g.add(o); }
  }
  // Rahsegel: Rahe, Reffrolle; die Eckpunkte setzt updateSail
  squareRig(R, wood) {
    let b = new Build(10); b.color('#8c6640', 0.03); const w = R.w / 2 + 0.25; b.tube([[0, 0, -w], [0, 0, -w / 2], [0, 0, 0], [0, 0, w / 2], [0, 0, w]], [0.035, 0.06, 0.075, 0.06, 0.035], 7); b.color(IRON, 0); b.tube([[-0.02, 0, -0.1], [-0.02, 0, 0.1]], 0.1, 7); this.yard = b.mesh(wood); this.yard.position.x = 0.2; this.rig.add(this.yard);
    b = new Build(12); const n = R.panels * 2, d = R.w / n; for (let i = 0; i < n; i++) { b.tag = i % 2 ? 3 : 4; b.color(R.colors[i % 2 ? 0 : 1], 0.05); const z = -R.w / 2 + i * d, r = 0.13 + 0.02 * Math.sin(i * 2.1), y = -0.17; b.tube([[0.02, y, z], [0.02, y - 0.02, z + d / 2], [0.02, y, z + d]], [r * 0.88, r * 1.15, r * 0.88], 7); b.tag = 0; b.color(ROPE, 0); b.tube([[0.02, y, z - 0.02], [0.02, y, z + 0.02]], r * 1.02, 7); } this.furl = b.mesh(wood); this.yard.add(this.furl);
  }
  dispose() { const S = this.ctx.scene, all = [this.group, this.spray, ...Object.values(this.arrows)]; for (const o of all) { o.removeFromParent(); o.traverse(q => { q.geometry?.dispose?.(); for (const m of [].concat(q.material || [])) { m.map?.dispose?.(); m.dispose?.(); } }); } this.wake.rt.dispose(); this.wake.geo.dispose(); this.wake.mat.dispose(); }
  line(color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 13), 3)); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color })); l.frustumCulled = false; this.group.add(l); return l; }
  drawLine(l, ax, ay, az, bx, by, bz, sag) { const p = l.geometry.attributes.position; for (let i = 0; i < 13; i++) { const f = i / 12; p.setXYZ(i, lerp(ax, bx, f), lerp(ay, by, f) - sag * 4 * f * (1 - f), lerp(az, bz, f)); } p.needsUpdate = true; }
  updateSail(dt, tel, boom) {
    const b = this.ctx.boat, t = this.t, v = dt / this.ship.sail.stageTime, st = b.stage ?? 0; this.hoist = b.hoist ?? (dt && this.hoist !== undefined && !b.capsized ? this.hoist + clamp(st - this.hoist, -v, v) : st); // Mitspielerboote senden nur die Stufe
    const target = this.showSail ? 1 : this.hoist < 1 ? this.hoist * 0.6 : 0.6 + (this.hoist - 1) * 0.4; this.set += clamp(target - this.set, -dt * 0.9, dt * 0.9); if (!dt) this.set = target;
    const on = this.set > 0.04, h = Math.max(0.02, this.set); this.sail.visible = on; this.furl.visible = this.set < 0.97; this.furl.scale.set(1, 1, 1);
    // Rahe: gerefft tiefer, geborgen liegt sie auf dem Baum
    const R = this.ship.look.rig, yA0 = this.sq ? lerp(R.foot + 0.75, R.top, h) : 0; if (this.sq) this.yard.position.y = yA0; const yA = lerp(1.24, 3.2, h), slope = lerp(0.08, 1, smooth(0, 0.6, h)); if (!this.sq) this.yard.position.y = yA + 0.02, this.yard.rotation.x = (1 - slope) * 0.42;
    // Kraft quer zum Tuch: baucht nach Lee; bei kleinem Anstellwinkel killt es
    const fx = tel.side || 0, fz = -(tel.drive || 0), fn = fx * Math.cos(boom) - fz * Math.sin(boom), k = Math.min(1, dt * 6) || 1;
    const goal = Math.sign(fn) * Math.min(1, Math.pow(Math.abs(fn) / (420 * this.ship.sail.area * this.ship.sail.forceScale / 21.85), 0.6)), al = Math.abs(tel.alpha || 0), luff = on ? (1 - smooth(3, 13, al)) * smooth(0.5, 4, tel.aw || 0) : 0;
    this.bulge += (goal * (1 - luff * 0.8) - this.bulge) * k; this.flut += (luff - this.flut) * k; if (!on) return;
    const p = this.sailGeo.attributes.position, amp = this.bulge * 0.66 * Math.sqrt(h), fl = this.flut * 0.15, sp = 9 + (tel.aw || 0) * 0.9;
    if (this.sq) for (let j = 0, i = 0; j <= NV; j++) for (let q = 0; q <= NU; q++, i++) { // oben an der Rahe fest, unten an den beiden Schothörnern
      const u = q / NU, v = 1 - j / NV, c = 2 * u - 1, W = R.w / 2, mid = Math.pow(Math.sin(Math.PI * u), 0.8), belly = (0.16 + 0.84 * mid) * Math.sin(Math.PI * (0.22 + 0.78 * v)), w = this.bulge * R.w * 0.19 * Math.sqrt(h) * belly + fl * 1.6 * (1 - v) * (0.4 + Math.abs(c)) * Math.sin(u * 8 - t * sp + v * 4) + 0.015 * Math.sin(u * 44 + v * 5) * (1 - Math.abs(this.bulge)) * v * (1 - v) * 4;
      p.setXYZ(i, 0.24 + w, lerp(R.foot + 0.28 * mid, yA0 - 0.05, v) + Math.abs(w) * 0.08 * (1 - v), c * W * (1 - 0.05 * (1 - v) * Math.abs(this.bulge)));
    } else for (let j = 0, i = 0; j <= NV; j++) for (let q = 0; q <= NU; q++, i++) {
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
    const w = b.water, m = this.bilge; m.visible = w > 8 && !b.capsized; if (!m.visible) return; const p = m.geometry.attributes.position, h = b.tel.heel * Math.PI / 180, tx = Math.tan(clamp(h, -0.6, 0.6)), tz = clamp((b.slosh[1] || 0) * 0.12, -0.12, 0.12), { keelAt, sheerAt, beamAt, hl: HL } = this.shape, lvl = this.ship.look.seat[0] + FLOOR - 0.035 + this.kb * (0.3 * Math.sqrt(b.full) + 0.25 * b.full), t = this.t;
    for (let i = 0; i <= this.nb; i++) { const u = -0.86 + 1.72 * i / this.nb; for (const s of [0, 1]) { const sg = s ? 1 : -1; let x = 0.5, y = 0; for (let k = 0; k < 4; k++) { y = clamp(lvl + sg * x * tx + u * tz * 3 + 0.012 * Math.sin(t * 5 + u * 9 + s), keelAt(u) + 0.03, sheerAt(u) - 0.03); const v = clamp((y - keelAt(u)) / (sheerAt(u) - keelAt(u)), 0, 1); x = beamAt(u) * Math.pow(Math.sqrt(1 - (1 - v) ** 2), 0.85) - 0.02; } p.setXYZ(i * 2 + s, sg * Math.max(0, x), y, u * HL); } }
    p.needsUpdate = true;
  }
  splash(side, power) { // Brecher schlägt auf die Bordwand
    const r = this.rnd, g = this.group, wx = this.ctx.boat.vel; for (let i = 0, n = 26 + 40 * power; i < n; i++) { const q = this._w.set(-side * (0.9 + r() * 0.4) * this.kb, 0.2 + r() * 0.5, (r() - 0.5) * 4.6 * this.kl).applyQuaternion(g.quaternion).add(g.position), d = this._v.set(side * (0.6 + r() * 2.6), 0, (r() - 0.5) * 2).applyQuaternion(g.quaternion); this.emit(q.x, q.y, q.z, d.x + wx[0], 1.6 + r() * 3.2 * power, d.z + wx[2], 0.16 + r() * 0.34, 0.95); }
  }
  updateSpray(dt, b, dir) {
    const s = this.spr, r = this.rnd, v = b.tel.speed || 0, oc = this.ctx.ocean, t = this.ctx.time ?? 0;
    if (dt && oc && !b.capsized) {
      const bow = this._v.set(0, 0.05, -2.75 * this.kl).applyQuaternion(this.group.quaternion).add(this.group.position), o = oc.sample(bow.x, bow.z, t, this._o), dig = o.y - bow.y, rel = clamp(dig - (this.dig ?? dig), -1, 1) / dt; this.dig = dig;
      this.acc += dt * (dig > -0.25 ? smooth(2.2, 6, v / this.ship.pace) * (b.schub?.on ? 60 : 26) : 0) + (rel > 1.2 && dig > -0.1 ? dt * rel * 45 * smooth(0.8, 3, v / this.ship.pace) : 0); const big = clamp(rel * 0.35, 0, 1.3);
      for (; this.acc > 1; this.acc--) { const sd = r() < 0.5 ? -1 : 1, q = this._w.set(sd * (0.25 + r() * 0.5) * this.kb, 0, -2.75 * this.kl + r() * 1.1 * this.kl).applyQuaternion(this.group.quaternion).add(this.group.position), sx = -dir.z * sd, sz = dir.x * sd, k = 0.6 + r() * 1.1 + big; this.emit(q.x, o.y + 0.03, q.z, dir.x * v * 0.55 + sx * k, 0.7 + r() * 1.2 + big * 1.8, dir.z * v * 0.55 + sz * k, 0.09 + r() * 0.17 + big * 0.12, 0.75); }
    }
    const wx = b.tel.wind?.[0] || 0, wz = b.tel.wind?.[1] || 0;
    for (let k = 0; k < s.n; k++) if (s.a[k * 2] > 0) { s.a[k * 2] = Math.max(0, s.a[k * 2] - dt * 0.85); s.v[k * 3 + 1] -= 6.5 * dt; s.v[k * 3] += (wx - s.v[k * 3]) * dt * 0.7; s.v[k * 3 + 2] += (wz - s.v[k * 3 + 2]) * dt * 0.7; for (let a = 0; a < 3; a++) s.p[k * 3 + a] += s.v[k * 3 + a] * dt; s.a[k * 2 + 1] += dt * 0.12; }
    this.spray.geometry.attributes.position.needsUpdate = this.spray.geometry.attributes.aS.needsUpdate = true;
    const u = this.sprMat.uniforms, sk = this.ctx.sky?.uniforms; u.uH.value = this.ctx.renderer?.domElement.height ?? 800; if (sk) u.uLight.value.copy(sk.uSunColor.value).multiplyScalar(0.2).add(this._col ??= new THREE.Color()).add(sk.uAmbient ? sk.uAmbient.value : this._col);
    u.uLight.value.multiplyScalar(0.55);
  }
  updateForces(b) {
    const on = !!this.ctx.debug?.forces, A = this.arrows; if (!on) { for (const k in A) A[k].visible = false; return; }
    const list = [...b.tel.forces, { name: 'Fahrt', f: [b.vel[0] * 200 / this.ship.pace, 0, b.vel[2] * 200 / this.ship.pace], p: [0, 1.4, 0] }, { name: 'Wind', f: [(b.tel.wind?.[0] || 0) * 130, 0, (b.tel.wind?.[1] || 0) * 130], p: [0, this.ship.look.mast.h + 0.35, this.ship.look.mast.z] }], C = { Segel: 0xffc040, Kiel: 0x40c0ff, Ruder: 0xff5a7a, Fahrt: 0xffffff, Wind: 0x8affc0 };
    for (const k in A) A[k].visible = false;
    for (const f of list) { let a = A[f.name]; if (!a) { a = A[f.name] = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, C[f.name] ?? 0xffffff); a.line.material.depthTest = a.cone.material.depthTest = false; a.line.renderOrder = a.cone.renderOrder = 50; a.line.material.transparent = a.cone.material.transparent = true; this.ctx.scene.add(a); }
      const v = this._v.set(...f.f), l = v.length(); if (l < 15) continue; a.visible = true; a.setDirection(v.divideScalar(l)); a.setLength(clamp(l / 260, 0.3, 6), 0.32, 0.18); a.position.set(...f.p).applyQuaternion(this.group.quaternion).add(this.group.position); }
  }
  update(dt) {
    const { ctx, group: g } = this, b = ctx.boat; if (!b) return; this.t += dt; const tel = b.tel, t = this.t;
    g.position.set(b.pos[0], b.pos[1], b.pos[2]); g.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]); const L = this.ship.look, [sy, sz] = L.seat, mz = L.mast.z, S = this.rigS;
    if (this.sq) { // Die Rahe schwenkt quer über das Schiff: das Segel zeigt immer dieselbe Seite nach achtern
      const y = b.boom < -Math.PI / 2 ? b.boom + Math.PI : b.boom > Math.PI / 2 ? b.boom - Math.PI : b.boom; if (!this.side || Math.abs(y) > 0.2) this.side = y < 0 ? -1 : 1; const goal = this.side > 0 ? y : y + Math.PI; this.psi = dt ? this.psi + clamp(goal - this.psi, -dt * 2.4, dt * 2.4) : goal; } else this.psi = b.boom;
    this.rig.rotation.y = this.psi; this.rudder.rotation.y = b.rudder; g.updateMatrixWorld(true);
    const up = this._v.set(0, 1, 0).applyQuaternion(g.quaternion).y; this.hullDry = !b.capsized && !b.sunk && up > 0.35;
    { const k = (b.hike || 0) * clamp(tel.heel / 8, -1, 1), s = this.seat; s.position.x += (-k * (0.62 + (this.kb - 1) * 0.5) - s.position.x) * Math.min(1, dt * 7); s.position.y = sy + Math.abs(s.position.x) * 0.42; s.rotation.z = -s.position.x * 0.75; } // nach Luv hinauslehnen
    this.updateBilge(b); this.updateSail(dt, tel, this.psi);
    // Schot: vom Baumende zur Heckducht
    const cb = Math.cos(this.psi), sb = Math.sin(this.psi); this.sheetLine.visible = !b.capsized;
    if (this.sq) { this.sheetLine2.visible = !b.capsized; const W = L.rig.w / 2, y = this.sail.visible ? L.rig.foot : this.yard.position.y, x = this.sail.visible ? 0.24 + this.bulge * L.rig.w * 0.02 : 0.2; for (const e of [-1, 1]) { const px = x * cb + sb * W * e, pz = mz - x * sb + cb * W * e, a = this.shape.point(clamp((pz + 2.2) / this.shape.hl, -0.7, (sz + 0.5) / this.shape.hl), 1, px < 0 ? -1 : 1); this.drawLine(e < 0 ? this.sheetLine : this.sheetLine2, px, y, pz, a[0], a[1], a[2], 0.05 + 0.2 * this.flut); } }
    else this.drawLine(this.sheetLine, (0.07 * cb + sb * 1.9) * S, 1.05 * S, mz + cb * 1.9 * S, 0.12, sy + 0.14, sz - 0.14, 0.06 + 0.2 * this.flut);
    // Festmacher zum Steg
    const pier = ctx.world?.pier; this.moor.visible = !!(b.moored && pier); if (this.moor.visible) { const dx = pier.x1 - pier.x0, dz = pier.z1 - pier.z0, l2 = dx * dx + dz * dz || 1, st = this.parts.stem[3], w = this._v.set(0, 0.9, -this.shape.hl).applyQuaternion(g.quaternion).add(g.position), f = clamp(((w.x - pier.x0) * dx + (w.z - pier.z0) * dz) / l2, 0, 1), px = pier.x0 + dx * f, pz = pier.z0 + dz * f, e = Math.hypot(w.x - px, w.z - pz) || 1, k = Math.min(1, (pier.width || 2) * 0.45 / e), q = g.worldToLocal(this._w.set(px + (w.x - px) * k, (pier.y ?? 1) + 0.05, pz + (w.z - pz) * k)); this.drawLine(this.moor, 0, st[1] - 0.07, st[2] + 0.03, q.x, q.y, q.z, 0.22); }
    // Riemen: Schlag passend zum Kraftpuls der Physik (sin 4t), sonst längs im Boot verstaut
    const pull = b.pull ?? b.row, row = b.crew && !b.capsized ? pull : 0; this.rowT += clamp((row ? 1 : 0) - this.rowT, -dt * 2.5, dt * 2.5); const ph = b.stroke ?? (ctx.time ?? 0) * 4, m = smooth(0, 1, this.rowT);
    for (const { o, s, base } of this.oars) { const turn = row && b.steer ? s * b.steer < 0 ? 1.15 : 0.55 : 1, sweep = -Math.cos(ph) * 0.5 * (row || 1) * turn, dip = Math.sin(ph) > 0 ? -0.36 : -0.02; this.dip = this.dip ?? dip; const dd = lerp(0.34 - this.oarDip, -this.oarDip, smooth(-0.45, 0.35, Math.sin(ph)));
      o.rotation.y = lerp(s * Math.PI / 2, -s * sweep, m); o.rotation.z = lerp(0, s * dd, m); o.position.set(lerp(s * 0.4, base.x, m), lerp(this.oarRest[0], base.y, m), lerp(this.oarRest[1], base.z, m)); o.rotation.x = Math.PI / 2 * m * (0.5 - 0.5 * Math.sin(ph)); }
    // Wimpel
    const awa = tel.awa * Math.PI / 180, dA = Math.atan2(Math.sin(awa - this.penA), Math.cos(awa - this.penA)), aw = tel.aw || 0; this.penA += dA * Math.min(1, dt * 5 || 1); this.pennant.rotation.y = this.penA - Math.PI / 2;
    const pp = this.penGeo.attributes.position, li = smooth(0.5, 5, aw); for (let i = 0; i < pp.count; i++) { const f = (i % 9) / 8, sg = i < 9 ? 1 : -1, x = f * lerp(0.55, 1.05, li); pp.setXYZ(i, x, sg * 0.11 * (1 - f * 0.85) - (1 - li) * f * f * 0.85, Math.sin(f * 7 - t * (5 + aw)) * 0.09 * f * (0.3 + li)); } pp.needsUpdate = true; this.penGeo.computeVertexNormals();
    // Kielwasser
    const dir = this._w.set(0, 0, -1).applyQuaternion(g.quaternion); dir.y = 0; dir.normalize(); const d = { x: dir.x, z: dir.z }, bow = { x: g.position.x + d.x * 2.9 * this.kl, z: g.position.z + d.z * 2.9 * this.kl };
    const pace = this.ship.pace; this.wake.update(ctx.renderer, (ctx.time ?? 0) * pace, bow, d, b.capsized || tel.grounded ? 0 : Math.max(tel.speed / pace, 0)) /* Form und Länge der Spur wie in Rechenfahrt */; this.updateSpray(dt, b, d); this.updateForces(b);
  }
}
