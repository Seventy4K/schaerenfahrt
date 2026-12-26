// Die große Halle hinter dem Bogentor: Land aus dem Seed, drei alte Feuer, Nebel mit Durchblicken. Fels, Licht und Ferne stehen in hoehle.js, Form und Plätze in core/hohlraum.js.
import * as THREE from 'three';
import { landing, stage, lands, peak, spots } from '../core/hohlraum.js'; import { hashString, rng } from '../core/noise.js'; import { Build } from './terrain.js'; import { Tiere } from './tiere.js'; import D from '../data/hoehle.json';
const H = D.halle, hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, STONE = hex('#767c7d'), DARK = hex('#3d4243'), IRON = hex('#2b2826'), RUNE = hex('#5fd6d8');

function bowl(seed) { // Feuerschale auf Steinsockel zwischen zwei Runensteinen
  const b = new Build(seed), R = b.r, tone = () => { const t = R(), k = 0.9 + R() * 0.25; return STONE.map((v, i) => (v + (DARK[i] - v) * t) * k); };
  for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { const a = (i + k * 0.5) / 9 * 6.283, r = 1.25 - k * 0.16; b.blob(Math.cos(a) * r, -0.25 + k * 0.32, Math.sin(a) * r, 0.42, 0.22, 0.36, 1, 0.28, tone); } b.box(0, 0.3, 0, 1.3, 1.1, 1.3, DARK);
  b.tube([{ x: 0, y: 0.95, z: 0, r: 0.35 }, { x: 0, y: 1.15, z: 0, r: 0.75 }, { x: 0, y: 1.5, z: 0, r: 1.0 }, { x: 0, y: 1.56, z: 0, r: 0.92 }, { x: 0, y: 1.3, z: 0, r: 0.6 }], 14, () => IRON); for (let i = 0; i < 6; i++) { const a = i * 1.05; b.limb([Math.cos(a) * 0.55, 1.38, Math.sin(a) * 0.55], [-Math.cos(a) * 0.3, 1.75, -Math.sin(a) * 0.3], 0.09, 0.06, 6, hex('#5a4634')); }
  for (const s of [-1, 1]) { const h = 4.2 + R() * 1.2; for (let k = 0; k < 6; k++) { const t = k / 6; b.box(s * 2.6 + (R() - 0.5) * 0.08, -0.6 + (h + 0.6) * (t + 1 / 12), 0.2, 1.15 - t * 0.35, (h + 0.6) / 6 + 0.02, 0.62 - t * 0.12, tone(), s * 0.25, 0); } for (let k = 0; k < 4; k++) { const y = 1 + k * 0.62; b.box(s * 2.55, y, -0.13, 0.07, 0.42, 0.05, RUNE, s * 0.25); b.box(s * 2.55 + 0.12, y + 0.1, -0.12, 0.26, 0.07, 0.05, RUNE, s * 0.25, k & 1 ? 0.7 : -0.7); } }
  return b.done();
}
const FLAME_V = 'attribute vec3 aC; varying vec2 vU; varying float vI; uniform float uScale; void main(){ vU=uv*2.-1.; vI=aC.x; vec4 p=viewMatrix*modelMatrix*vec4(0.,aC.y,0.,1.); p.xy+=position.xy*aC.z*mix(1.,uScale,step(.5,aC.x)); gl_Position=projectionMatrix*p; }';
const FLAME_F = 'uniform sampler2D uNoise; uniform float uTime,uK,uSeed; varying vec2 vU; varying float vI; void main(){ vec3 c; if(vI>.5){ float r=length(vU); c=vec3(1.,.42,.12)*pow(max(1.-r,0.),2.6)*.55; } else { float y=vU.y*.5+.5, n=texture2D(uNoise,vec2(vU.x*.22+uSeed,y*.30-uTime*.55)).r-.5, m=texture2D(uNoise,vec2(vU.x*.5-uSeed,y*.55-uTime*.95)).g-.5; float x=vU.x+(n*.9+m*.5)*y*1.2, w=.62*pow(1.-y,.75)*smoothstep(-.06,.16,y); float f=smoothstep(w,w*.25,abs(x))*smoothstep(1.,.5,y+m*.7); c=mix(vec3(1.,.22,.03),vec3(1.,.78,.36),f*(1.-y*.8))*f*2.2; } gl_FragColor=vec4(c*uK,1.); }';

export class Halle {
  // cave = Abstieg. feuer = Set der schon brennenden Feuer (wird gespeichert)
  constructor(cave, cav, feuer) {
    this.cave = cave; this.light0 = stage(cave.seed).light; this.feuer = feuer; this.t = 0; this.in = false; this.group = new THREE.Group(); this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); const c = cave.ctx, L = lands(cave.seed), y = cav.heightAt;
    this.fires = L.filter(l => l.id).map((l, i) => { const s = landing(cav, l), q = peak(cav, s, l), m = new THREE.Mesh(bowl(80 + i), this.mat), F = this.flame(i); m.position.set(q.x, y(q.x, q.z), q.z); m.rotation.y = Math.atan2(q.x - this.light0[0], q.z - this.light0[1]); m.castShadow = m.receiveShadow = true; F.position.copy(m.position); F.position.y += 1.4; this.group.add(m, F); return { id: l.id, name: H.names[l.id], x: q.x, z: q.z, y: m.position.y, start: s, F, k: feuer.has(l.id) ? 1 : 0 }; });
    // Baustoffe liegen auf den ersten beiden Ländern verstreut
    const r = rng(hashString(cave.seed + '|stoffe')), at = [this.fires[0], this.fires[1]].map(f => ({ f, list: [] })); D.hut.mats.forEach((m, i) => { const q = at[i % 3 === 2 ? 1 : 0], a = r() * 6.283, d = 8 + r() * 26; q.list.push({ i, kind: m.kind, x: q.f.start.x + Math.cos(a) * d, z: q.f.start.z + Math.sin(a) * d }); });
    this.mats = at.flatMap(({ f, list }) => spots(cav, f.start, list, [{ x: f.x, z: f.z, r: 4 }])).sort((a, b) => a.i - b.i); this.keep = this.fires.map(f => ({ x: f.x, z: f.z, r: 6.5 }));
    this.tiere = new Tiere(this, cav, L.filter(l => l.id).map((l, i) => ({ id: l.id, x: l.x, z: l.z, r: l.r, start: this.fires[i].start, fire: { x: this.fires[i].x, z: this.fires[i].z } })));
  }
  flame(i) {
    const P = [], U = [], C = [], quad = (kind, y, s, w, h0, h1) => { for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { P.push((u * 2 - 1) * w, h0 + (h1 - h0) * v, 0); U.push(u, v); C.push(kind, y, s); } }; quad(1, 1.2, 1, 7, -7, 7); quad(0, 0, 1, 1.15, 0, 3.4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); const u = this.cave.hole.uniforms;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uNoise: u.uNoise, uTime: u.uTime, uK: { value: 0 }, uSeed: { value: i * 0.37 }, uScale: { value: 1 } }, vertexShader: FLAME_V, fragmentShader: FLAME_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.frustumCulled = false; m.visible = false; m.renderOrder = 6; return m;
  }
  get lit() { return this.feuer.size; } get all() { return this.lit >= this.fires.length; }
  prompt(p) { for (const f of this.fires) if (!this.feuer.has(f.id) && Math.hypot(p.x - f.x, p.z - f.z) < 3.6) return { label: 'Feuer entzünden', act: () => this.light(f) }; return null; }
  light(f) {
    const c = this.cave.ctx; this.feuer.add(f.id); c.audio.play('rune', { vol: 0.9 }); c.fx.sparks({ x: f.x, y: f.y + 1.8, z: f.z }, { n: 50, speed: 6 }); c.fx.shake(0.3); this.cave.roar(0.35, 0.55); this.open = H.fog.open; // der Nebel reißt auf
    this.cave.api.save();
  }
  enter() { this.in = true; const c = this.cave; if (!this.seen) { this.seen = true; this.open = 0; this.wait = 5; c.sound(1.5, (A, d, t) => { A._n(d, t, 7, 'lowpass', 90, 420, 0.5, 0.8, 3, A.brown); for (const [f, k] of [[55, 0.35], [82.5, 0.22], [110, 0.12]]) A._o(d, t + 0.4, 7, 'sine', f, f * 1.01, k, 2.4); }); } }
  collide(x, z, r = 0.4) { for (const f of this.fires) for (const [ox, rad] of [[0, 1.45], [-2.6, 0.6], [2.6, 0.6]]) { const a = Math.atan2(f.x - this.light0[0], f.z - this.light0[1]), X = f.x + Math.cos(a) * ox, Z = f.z - Math.sin(a) * ox, dx = x - X, dz = z - Z, d = Math.hypot(dx, dz), m = rad + r; if (d < m && d > 1e-4) { x = X + dx / d * m; z = Z + dz / d * m; } } return [x, z]; }
  update(dt, u) {
    if (this.cave.hole.zones.kaverne.visible) this.tiere.update(dt);
    // Nebel: lange offen, dazwischen kurz dichter; jedes Feuer drängt ihn weiter zurück
    const P = this.cave.ctx.player.pos, now = this.cave.plan.enter(P.x, P.z); if (now && !this.in) this.enter(); else if (this.cave.plan.canal ? !now && Math.hypot(P.x - this.cave.plan.entry[0], P.z - this.cave.plan.entry[1]) > 32 && this.cave.plan.hull(P.x, 1, P.z) < -8 : P.z > 92) this.in = false; if (!this.in) return;
    if (this.open > 0) this.open -= dt; else if ((this.wait -= dt) < 0) { this.open = H.fog.open; this.wait = H.fog.closed * (0.8 + 0.4 * Math.random()); } const goal = Math.max(this.open > 0 ? 1 : 0, Math.min(1, H.fog.least + 0.2 * this.lit)); this.k = (this.k ?? 0) + (goal - (this.k ?? 0)) * Math.min(1, dt * 0.45); u.uVeil.value = 1 - this.k;
    this.fires.forEach((f, i) => { const on = this.feuer.has(f.id); f.k += ((on ? 1 : 0) - f.k) * Math.min(1, dt * 1.2); const v = f.k * (0.9 + 0.1 * Math.sin(this.cave.ctx.time * 8 + i * 2) * Math.sin(this.cave.ctx.time * 5.3)); f.F.visible = f.k > 0.02; f.F.material.uniforms.uK.value = v; f.F.material.uniforms.uScale.value = 1 + Math.min(2.5, this.cave.ctx.camera.position.distanceTo(f.F.position) / 90); u.uFire.value[i].set(f.x, f.y + 3, f.z, v * 3.4); });
  }
}
