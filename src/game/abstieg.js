// Der Weg nach unten: Kraken packt das Boot, zieht es hinab, unten wartet der Schacht. Hier läuft nur der Ablauf; Fels und Licht stehen in hoehle.js, der Kraken in kraken.js, der Schleier in schleier.js.
// Trick: Die Höhle liegt in derselben Szene. Ab dem ersten Griff wird sie in kleinen Häppchen gerechnet; hinter dem geschlossenen Schleier werden oben alle Objekte unsichtbar und ihre Rechnungen ausgesetzt.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Boat } from '../core/boat.js'; import { hullOf } from '../core/ships.js'; import { buildCavity, HEIGHTS, SHAFT, spots } from '../core/hohlraum.js'; import { clamp, lerp, smooth } from '../core/noise.js';
import { BoatView } from './boatView.js'; import { Hoehle } from './hoehle.js'; import { Kraken } from './kraken.js'; import { Schleier } from './schleier.js'; import D from '../data/hoehle.json';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), _a = V(), _b = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(1, 1, 1), UP = V(0, 1, 0), T = D.kraken.times, N = 30;
const GOALS = { ufer: k => `Sammle die Wrackteile am Ufer: ${k.found.size} von ${D.parts.length}`, dock: () => 'Bau dir am Wasser ein neues Boot', boot: () => 'Paddle durch das Bogentor' };

export class Abstieg {
  // api: setGear(n), board(), home() bringt Figur und Schiff nach Hause, save()
  constructor(ctx, api) {
    this.ctx = ctx; this.api = api; this.state = null; this.t = 0; this.on = false; this.stay = 0; this.found = new Set(); this.kraken = new Kraken(ctx); this.veil = new Schleier(ctx); this.open = 0;
  }
  get busy() { return !!this.state; } get drives() { return this.state === 'griff'; } get scene() { return this.busy && !this.free && this.state !== 'auf'; } get free() { return ['ufer', 'dock', 'boot'].includes(this.state); }
  get air() { return this.on ? this.hole.air : null; } get goal() { return this.on ? GOALS[this.state]?.(this) || ' ' : this.drives ? 'Der Kraken hat dich' : null; }
  go(state) { this.state = state; this.t = 0; }

  // ---------- oben ----------
  watch(dt) { // wer zu lange über den Fangarmen bleibt, wird geholt
    const c = this.ctx, b = c.boat; if (!c.playing || c.player.mode !== 'boot' || b.capsized || b.sunk || b.moored) { this.stay = 0; return; }
    const l = c.seaMonsters.lairs.find(l => (l.kraken || 0) < c.time && !(l.rest > 0) && Math.hypot(l.x - b.pos[0], l.z - b.pos[2]) < D.kraken.reach); if (!l) { this.stay = Math.max(0, this.stay - dt); return; }
    this.stay += dt; if (this.stay > D.kraken.hold) this.grab(l);
  }
  call() { // Testpanel: Schiff an die nächste Lauerstelle setzen, kurz darauf greift er zu
    const c = this.ctx, L = c.seaMonsters.lairs, b = c.boat; if (!L.length) return c.toast('In dieser Welt lauern keine Fangarme.'); this.abort(); const p = c.player.pos, l = [...L].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (c.player.mode === 'boot') this.api.setGear(0); b.place(l.x, l.z, b.heading()); if (c.player.mode !== 'boot') this.api.board(); b.moored = null; c.player.yaw = b.heading() + 0.5; c.player.pitch = -0.12; c.player.cam.init = false; this.stay = D.kraken.hold - 2; l.rest = 0; l.kraken = 0;
  }
  grab(l) {
    const c = this.ctx, b = c.boat, S = c.seaMonsters; this.api.setGear(0); b.schub.stop(); this.stay = 0; this.lair = l; l.kraken = c.time + D.kraken.rest; l.rest = D.kraken.rest; l.awake = false; S.arms.length = 0; S.hunter = null; this.go('griff'); this.cue = {};
    const y = c.player.yaw + 0.25; this.hold = { x: b.pos[0], y: b.pos[1], z: b.pos[2], h: b.heading(), q: [...b.q], dir: [-Math.sin(y), -Math.cos(y)] }; this.from = null; this.gen = this.build(); this.done = false; c.toast('Etwas Riesiges packt dein Schiff!', 5);
  }
  * build() {
    const c = this.ctx, q = { niedrig: D.cell.niedrig, hoch: D.cell.hoch }[c.quality] || D.cell.mittel; this.heights = HEIGHTS(); const cav = yield* buildCavity(c.world.seed, q, 'schacht', this.heights); this.parts = spots(cav, D.start, D.parts); this.hole = new Hoehle(c, { ...D, parts: this.parts }); yield; yield* this.hole.add('schacht', cav);
  }
  work(ms) { if (this.done) return; const end = performance.now() + ms; do if (this.gen.next().done) { this.done = true; this.gen = null; return; } while (performance.now() < end); }
  once(k, at, f) { if (this.t >= at && !this.cue[k]) { this.cue[k] = true; f(); } }
  roar(vol = 1, low = 1) { this.sound(vol, (A, d, t) => { A._o(d, t, 2.6, 'sawtooth', 58 * low, 31 * low, 0.2, 0.5); A._o(d, t, 3.0, 'sine', 44 * low, 27 * low, 0.7, 0.4); A._n(d, t, 2.4, 'bandpass', 210 * low, 90 * low, 1.4, 0.9, 0.5, A.brown); A._n(d, t + 0.5, 1.6, 'bandpass', 560 * low, 190 * low, 5, 0.35, 0.4); }); }
  sound(vol, f, pos) { const A = this.ctx.audio; if (!A?.ac || A.ac.state !== 'running') return; const d = A._out({ vol, pos }, 0.9); if (d) f(A, d, A.ac.currentTime + 0.001); }

  griff(dt) {
    const c = this.ctx, b = c.boat, H = this.hold, t = this.t, fx = c.fx, hl = b.d.length / 2, at = () => _a.set(b.pos[0] + rnd(-1.5, 1.5), b.pos[1] + 0.8, b.pos[2] + rnd(-hl, hl)); this.work(D.veil.budget);
    const pull = smooth(T.halt, T.tief, t) ** 1.4, sink = D.kraken.sink * pull, grip = smooth(T.griff - 0.9, T.griff + 0.5, t), w = c.ocean.sample(H.x, H.z, c.time, this._w ||= {}).y, jolt = Math.exp(-Math.max(0, t - T.griff) * 1.8) * (t > T.griff ? 1 : 0) + 0.5 * Math.exp(-Math.max(0, t - T.zug) * 2) * (t > T.zug ? 1 : 0);
    H.y = lerp(H.y, w, Math.min(1, dt * 3)); b.pos[0] = H.x + Math.sin(t * 21) * 0.12 * jolt; b.pos[1] = H.y - 0.05 - sink - 0.35 * grip * (1 - pull); b.pos[2] = H.z + Math.cos(t * 18) * 0.12 * jolt; b.vel = [0, 0, 0]; b.w = [0, 0, 0]; b.steer = 0; b.row = 0;
    const e = new THREE.Euler(0.42 * pull + 0.05 * Math.sin(t * 2.3) * grip, H.h, 0.10 * Math.sin(t * 1.7) * (1 - pull) + 0.16 * grip * Math.sin(t * 0.9) + 0.12 * jolt * Math.sin(t * 19), 'YXZ'); _q.set(...b.q).slerp(new THREE.Quaternion().setFromEuler(e), Math.min(1, dt * 7)); b.q = [_q.x, _q.y, _q.z, _q.w]; b.sunk = sink > 0.9 ? 0.01 : 0;
    this.kraken.group.visible = true; this.kraken.update(dt, { x: b.pos[0], y: b.pos[1], z: b.pos[2], h: H.h, len: hl, beam: b.d.beam / 2, water: H.y, rise: smooth(0.3, T.griff - 0.4, t), grip, head: smooth(T.kopf - 0.9, T.griff + 0.7, t), dir: H.dir, sink: sink * 0.9, glow: smooth(0, 0.8, t) * smooth(T.kopf + 0.6, T.kopf - 0.4, t), dark: smooth(0, 1, t) * smooth(T.zug + 1, T.zug, t), under: { x: H.x + H.dir[0] * 6, z: H.z + H.dir[1] * 6, h: Math.atan2(H.dir[0], H.dir[1]) + Math.PI } });
    this.once('grollen', 0.05, () => { this.roar(0.8, 0.7); fx.shake(0.4); }); this.once('arme', T.arme - 0.9, () => { c.audio.play('brecher', { vol: 1 }); fx.shake(0.5); }); this.once('kopf', T.kopf, () => { this.roar(1.6); c.audio.play('brecher', { vol: 0.8 }); });
    this.once('griff', T.griff, () => { fx.shake(1); c.audio.play('halse', { vol: 1.4 }); c.audio.play('baum', { vol: 0.9 }); for (let i = 0; i < 5; i++) fx.splinters(at(), { n: 8, size: 1.4, speed: 4.5 }); }); this.once('zug', T.halt + 0.4, () => { this.roar(1.8, 0.85); fx.shake(0.9); c.audio.play('zerfall', { vol: 1 }); });
    if (t > 0.6 && t < T.tief && (this.sp = (this.sp || 0) - dt) < 0) { this.sp = 0.05; for (const a of this.kraken.arm) if (Math.random() < 0.45) fx.splash(_a.set(a.x + rnd(-1, 1), H.y, a.z + rnd(-1, 1)), 5, 1.3 + 0.8 * a.up); if (t > T.griff && Math.random() < 0.3) { fx.splinters(at(), { n: 3, size: 1.2 }); fx.shake(0.32 + 0.4 * pull); } if (t > T.halt) for (let i = 0; i < 3; i++) fx.splash(_a.set(H.x + rnd(-3, 3), H.y, H.z + rnd(-hl, hl)), 9, 1.5); }
    const k = smooth(T.zug - 0.5, T.tief, t); if (k > 0) this.once('unten', T.zug + 0.6, () => this.sound(1.3, (A, d, t) => { A._n(d, t, 4.5, 'lowpass', 900, 70, 0.5, 0.9, 0.3, A.brown); A._o(d, t, 4, 'sine', 70, 24, 0.5, 0.8); })); this.veil.set(k, smooth(T.zug, T.tief + 0.6, t), 0, smooth(T.tief - 0.2, T.tief + 0.8, t));
    if (t >= T.tief) { this.work(28); if (this.done && t > T.tief + 1.1) this.enter(); }
  }
  camera() { // Blick während der Szenen; sonst führt player.updateCamera
    const c = this.ctx, cam = c.camera, t = this.t, tall = cam.aspect < 1 ? 1.45 : 1; let k = 0, fov = 60;
    if (this.state === 'griff') { const H = this.hold, b = c.boat, L = b.d.length; k = smooth(0.1, 1.7, t); const dive = smooth(T.halt + 0.3, T.tief - 0.4, t), a = 0.42 - 0.07 * t, D0 = (L * 1.25 + 8.5) * tall * (1 - 0.32 * dive), ca = Math.cos(a), sa = Math.sin(a), dx = -(H.dir[0] * ca - H.dir[1] * sa), dz = -(H.dir[0] * sa + H.dir[1] * ca); _a.set(H.x + dx * D0, H.y + lerp(6.2, 1.5, dive), H.z + dz * D0); _b.set(H.x + H.dir[0] * 4, H.y + lerp(5.4, 2.6, dive), H.z + H.dir[1] * 4); fov = 62; }
    else if (this.state === 'sturz') { const p = c.player.pos, u = t / this.fall; k = 1; const a = 0.6 + t * 0.32, h = lerp(5.5, -4.5, smooth(0.42, 0.95, u)); _a.set(clamp(p.x + Math.cos(a) * 4.2, 56, 88), Math.max(1.2, p.y + h), p.z - Math.abs(Math.sin(a)) * 4.6); _b.set(p.x, p.y, p.z); fov = 72; }
    else if (this.state === 'erwachen') { const p = c.player.pos, u = t / this.wake, up = smooth(0.14, 0.5, u) * smooth(0.98, 0.7, u); k = smooth(1, 0.84, u); let dx = p.x - SHAFT.fall[0], dz = p.z - SHAFT.fall[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l; const R = 2.5 * tall; _a.set(p.x + dx * R - dz * 0.75, p.y + 0.42, p.z + dz * R + dx * 0.75); _b.set(SHAFT.fall[0] + 3, 0, SHAFT.fall[1] - 3); // dicht hinter der Figur am Boden: sie steht als Maßstab vor der ganzen Höhe
      const flat = Math.hypot(_b.x - _a.x, _b.z - _a.z); _b.y = _a.y + flat * Math.tan(lerp(0.12, 0.86, up)); fov = 84; }
    if (!k) return; const P = this.cp ||= V(), Q = this.cq ||= new THREE.Quaternion(); P.copy(cam.position); Q.copy(cam.quaternion); const sh = c.fx.shakeOffset(this._o ||= V()); cam.position.copy(_a).add(sh); _m.lookAt(cam.position, _b, UP); cam.quaternion.setFromRotationMatrix(_m); if (k < 1) { cam.position.lerp(P, 1 - k); cam.quaternion.slerp(Q, 1 - k); } cam.fov = lerp(c.player.cam.fov, fov, k); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); c.player.m.root.visible = true;
  }

  // ---------- Wechsel, verdeckt vom Schleier ----------
  enter() {
    const c = this.ctx, p = c.player, h = this.heights, real = { boat: c.boat, view: c.boatView, terrain: c.terrain, depth: c.ocean.depthAt, fog: [c.scene.fog.near, c.scene.fog.far], far: c.camera.far, uni: {} }; this.real = real; for (const k in c.sky.uniforms) { const v = c.sky.uniforms[k].value; if (v?.clone && !v.isTexture) real.uni[k] = v.clone(); else if (typeof v === 'number') real.uni[k] = v; }
    c.boat.sunk = 0; this.api.home(); real.boat = c.boat; const tex = this.tex = new THREE.DataTexture(h.H, h.N, h.N, THREE.RedFormat, THREE.FloatType); tex.needsUpdate = true;
    const zero = () => 0, world = Object.assign(Object.create(c.world), { H: h.H, N: h.N, cell: h.cell, half: h.half, edge: 400, pier: null, heightAt: h.heightAt, normalAt: h.normalAt, riverAt: zero, forestAt: zero, moorAt: zero, dryAt: zero });
    const keep = (x, z, r = 0.4) => { for (let i = 0; i < 8; i++) { const a = i * 0.785, u = Math.cos(a) * (r + 0.3), v = Math.sin(a) * (r + 0.3); if (h.heightAt(x + u, z + v) > 7) { x -= u * 0.35; z -= v * 0.35; } } return [x, z]; };
    this.terrain = { heightTexture: tex, groundAt: h.heightAt, collide: keep, poolAt: () => null, hitTree: () => null, structures: null }; const still = { x: 0, z: 0, speed: 0, dir: 0 }, wind = { speed: 1.2, dir: 1.3, gustAmp: 0.05, sea: 0.14, rain: 0, gx: 0, gz: 0, sq: [0, 0], squall: 0, at: (x, z, o) => Object.assign(o || {}, still) };
    const inner = this.inner = Object.create(c, Object.fromEntries(Object.entries({ world, terrain: this.terrain, wind, styleShip: null, home: null, aboard: null, enemies: { list: [] }, shanty: null, coop: null, otherBoats: [] }).map(([k, value]) => [k, { value, writable: true }])));
    this.on = true; c.ocean.depthAt = h.heightAt; c.ocean.setPackets([]); c.ocean.setSea(0.14, 1, 0); const b = new Boat({ rain: 0, ocean: c.ocean, heightAt: h.heightAt, windAt: (x, z, o) => wind.at(x, z, o) }, 0), d = D.dock; b.place(d.x - d.boat, d.z, d.heading); b.crew = false; b.moored = { x: d.x - d.boat, z: d.z, heading: d.heading }; b.safe = true; c.boat = b;
    const v = c.boatView = new BoatView(inner); for (const o of [v.rig, v.sail, v.yard, v.sheetLine, v.sheetLine2, v.pennant]) if (o) o.visible = false; v.group.visible = false; v.hullDry = false; this.built = false; this.found.clear(); this.lamp = new THREE.PointLight(0xffa45a, 0, D.light.range, 1.6); this.lampAt = V(0, -50, 0); this.things();
    for (const o of [p, c.water, c.fx, c.audio]) o.ctx = inner; p.clash.ctx = inner; c.scene.add(this.hole.group, this.lamp); this.hole.zones.schacht.visible = true; const s = D.start; p.respawn(s.x, s.z, s.heading); this.kraken.group.visible = false; this.white = null; this.hide(); this.hole.update(0, this.lampAt, 0, 1); c.water.update(0);
    this.ready = false; const R = c.renderer, go = () => { this.ready = true; }; try { Promise.all([this.hole.group, p.m.root, v.group, this.stuff].map(o => R.compileAsync(o, c.camera, c.scene))).then(go, go); } catch { go(); } this.go('warten');
  }
  hide() { // alles von oben unsichtbar halten, auch was später dazukommt (Mitspieler, Tiere)
    const c = this.ctx, f = c.fx, v = c.boatView, w = this.white ||= new Set([this.hole.group, this.lamp, this.stuff, this.veil.mesh, v.group, v.spray, c.player.m.root, c.player.trail.mesh, f.add.mesh, f.soft.mesh, f.sm, ...f.texts.map(t => t.s), c.water.mesh, c.sky.sun, c.sky.sun.target, c.sky.hemi]), H = this.hidden ||= new Set();
    for (const o of c.scene.children) if (o.visible && !w.has(o)) { H.add(o); o.visible = false; }
  }
  leave() { // zurück nach oben, Figur steht danach zu Hause
    if (!this.on) return; const c = this.ctx, r = this.real, p = c.player; this.api.setGear(0); if (p.mode === 'boot') p._detach(); for (const o of [p, c.water, c.fx, c.audio]) o.ctx = c; p.clash.ctx = c; c.boatView.dispose(); c.boat = r.boat; c.boatView = r.view; c.ocean.depthAt = r.depth; for (const o of this.hidden) o.visible = true; this.hidden.clear();
    for (const k in r.uni) { const u = c.sky.uniforms[k]; if (typeof r.uni[k] === 'number') u.value = r.uni[k]; else u.value.copy(r.uni[k]); } [c.scene.fog.near, c.scene.fog.far] = r.fog; c.camera.far = r.far; c.camera.updateProjectionMatrix(); this.hole.dispose(); this.lamp.removeFromParent(); this.lamp.dispose(); this.stuff.removeFromParent(); this.stuff.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.tex.dispose(); this.hole = this.white = this.real = this.inner = null; this.on = false; this.api.home(); this.kraken.group.visible = false; c.sky.haze.dt = 9; this.api.save();
  }
  abort() { if (this.on) this.leave(); else if (this.state === 'griff') { const b = this.ctx.boat; b.place(this.hold.x, this.hold.z, this.hold.h); this.gen = null; this.hole?.dispose(); this.hole = null; this.kraken.group.visible = false; } this.state = null; this.veil.set(0, 0); }
  dispose() { this.hole?.dispose(); this.tex?.dispose(); }

  things() { // Planken, Riemen, Laterne; dieselben 30 Planken stürzen mit, treiben im Becken und werden das neue Boot
    const g = this.stuff = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.8 }), iron = new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: 0.6, metalness: 0.4 }), glow = new THREE.MeshBasicMaterial({ color: 0xffb060, toneMapped: false }); this.ctx.scene.add(g); const P = this.planks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.045, 1.7), wood, N); P.frustumCulled = false; P.castShadow = true; g.add(P);
    this.pl = Array.from({ length: N }, (_, i) => ({ x: rnd(-5, 5), y: rnd(-16, 14), z: rnd(-5, 5), ax: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), w: rnd(1.5, 5), a: rnd(0, 6), fx: SHAFT.x - rnd(-4, 16), fz: SHAFT.z + rnd(-16, 12), l: rnd(0.6, 1.2) }));
    const shine = new THREE.CylinderGeometry(0.7, 0.32, 9, 18, 1, true).translate(0, 4.5, 0); // warmer Schein über jedem Teil, von überall am Ufer zu sehen
    this.shine = new THREE.ShaderMaterial({ uniforms: { uK: { value: 0.5 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec3 vN,vP; varying float vH; void main(){ vec4 p=viewMatrix*modelMatrix*vec4(position,1.); vP=p.xyz; vN=normalMatrix*normal; vH=uv.y; gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform float uK; varying vec3 vN,vP; varying float vH; void main(){ float e=abs(dot(normalize(vN),normalize(vP))); gl_FragColor=vec4(vec3(1.,.60,.24)*uK*pow(e,2.6)*pow(1.-vH,1.7)*smoothstep(0.,.04,vH),1.); }' }); this.items = {}; for (const q of this.parts) { const o = new THREE.Group(), M = (geo, m, x, y, z, ry = 0, rx = 0) => { const e = new THREE.Mesh(geo, m); e.position.set(x, y, z); e.rotation.set(rx, ry, 0); e.castShadow = true; o.add(e); }; const h = this.heights.heightAt(q.x, q.z); o.position.set(q.x, h, q.z);
      if (q.id === 'planken') for (let i = 0; i < 6; i++) M(new THREE.BoxGeometry(0.22, 0.05, 2.1), wood, rnd(-0.3, 0.3), 0.06 + i * 0.05, rnd(-0.2, 0.2), rnd(-0.5, 0.5)); else if (q.id === 'paddel') { M(new THREE.CylinderGeometry(0.03, 0.035, 2.6, 7), wood, 0, 0.35, 0, 0, 1.35); M(new THREE.BoxGeometry(0.18, 0.7, 0.03), wood, 0, 0.62, -1.35, 0, 1.35); }
      else { M(new THREE.CylinderGeometry(0.13, 0.15, 0.05, 8), iron, 0, 0.05, 0); M(new THREE.CylinderGeometry(0.09, 0.11, 0.2, 8), glow, 0, 0.17, 0); M(new THREE.ConeGeometry(0.15, 0.12, 8), iron, 0, 0.33, 0); } const s = new THREE.Mesh(shine, this.shine); s.position.y = 0.1; o.add(s); g.add(o); this.items[q.id] = o; }
    const L = this.lantern = new THREE.Group(); for (const [ge, m, y] of [[new THREE.CylinderGeometry(0.13, 0.15, 0.05, 8), iron, -0.12], [new THREE.CylinderGeometry(0.09, 0.11, 0.2, 8), glow, 0], [new THREE.ConeGeometry(0.15, 0.12, 8), iron, 0.16]]) { const e = new THREE.Mesh(ge, m); e.position.y = y; L.add(e); } L.visible = false; g.add(L);
  }

  // ---------- unten ----------
  prompt() { // F an Wrackteil oder Bauplatz
    const c = this.ctx, p = c.player; if (p.mode === 'boot' || !this.free) return null; if (this.state === 'ufer') for (const q of this.parts) if (!this.found.has(q.id) && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < 3.2) return { label: `${q.name} nehmen`, act: () => this.take(q) };
    const d = D.dock; if (this.state === 'dock' && Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < d.reach) return { label: 'Boot bauen', act: () => { this.go('bau'); this.cue = {}; this.start = this.pl.map(() => [d.x + rnd(-1, 1), this.heights.heightAt(d.x, d.z) + rnd(0.1, 0.8), d.z + rnd(-1.5, 1.5)]); } };
    if (this.built && Math.hypot(p.pos.x - c.boat.pos[0], p.pos.z - c.boat.pos[2]) < 5) return { label: 'Ins Boot steigen', act: () => { this.api.board(); if (!this.cue.los) { this.cue.los = 1; c.toast('Hier unten weht kein Wind. W rudert, A und D steuern.', 6); } } }; return null;
  }
  take(q) { const c = this.ctx; this.found.add(q.id); this.items[q.id].visible = false; c.audio.play('beute'); if (this.found.size === D.parts.length) { this.go('dock'); c.toast('Das reicht für ein kleines Boot. Bau es unten am Wasser.', 6); } else c.toast(`${q.name}: ${this.found.size} von ${D.parts.length}.`, 3); }
  dockAgain() { const c = this.ctx, d = D.dock; if (this.built && c.player.mode !== 'boot') { c.boat.place(d.x - d.boat, d.z, d.heading); c.boat.moored = { x: d.x - d.boat, z: d.z, heading: d.heading }; } }
  update(dt) {
    this.t += dt; const c = this.ctx, p = c.player, t = this.t; this.veil.update(dt); if (!this.state) { this.watch(dt); return this.camera(); } if (this.state === 'griff') { this.griff(dt); if (this.state === 'griff') this.camera(); return; }
    if (this.state === 'auf') { this.veil.set(1 - smooth(0, 1.8, t), 0.6, 1); if (t > 1.8) this.abort(); return; }
    this.hide(); const fx = c.fx, O = this.pl, water = (x, z) => c.ocean.sample(x, z, c.time, this._w ||= {}).y; let on = 0, guide = this.state === 'dock' || this.state === 'ufer' ? 1 : 0.25;
    if (this.state === 'warten') { this.veil.set(1, 1, 0, smooth(1.6, 0.6, t)); if ((this.ready && t > 0.9) || t > 4) { this.go('sturz'); this.cue = {}; this.fall = 5.2; } }
    if (this.state === 'sturz') { const y = 288 - 26 * this.t - 11.4 * this.t * this.t; p.pos.set(lerp(74, 67, this.t / this.fall), Math.max(y, -1), lerp(168, 173, this.t / this.fall)); p.vel.set(0, -20, 0); p.grounded = false; p.mode = 'land'; p.t += dt; p._animate(dt); p.m.root.rotation.set(0.5 * Math.sin(this.t * 1.3), 1 + this.t * 0.9, 0.7 * Math.sin(this.t * 0.9)); this.veil.set(1 - smooth(0, 0.7, this.t), 0.8, 1); this.once('wind', 0.05, () => this.sound(1.2, (A, d, t) => { A._n(d, t, 5.4, 'bandpass', 300, 1500, 0.7, 0.8, 2.5); A._n(d, t, 5.4, 'lowpass', 500, 900, 0.5, 0.8, 2, A.brown); })); this.once('ruf', 1.2, () => this.roar(0.5, 1.2));
      if (this.t >= this.fall) { fx.splash(_a.set(p.pos.x, 0, p.pos.z), 60, 3); fx.shake(1); c.audio.play('brecher', { vol: 1.5 }); c.audio.play('zerfall', { vol: 1 }); this.go('aufprall'); } }
    if (this.state === 'aufprall') { this.veil.set(1, 0.9 * smooth(0, 0.8, this.t), 0, 0); if (this.t > 1.5) { const s = D.start; p.respawn(s.x, s.z, s.heading); p.yaw = s.heading; p.pitch = 0.34; p.vel.set(0, 0, 0); this.wake = 8; this.go('erwachen'); c.toast('Du lebst. Dein Schiff ist zerschellt, das Wrack treibt am Ufer.', 7); } }
    if (this.state === 'erwachen' || this.state === 'bau') { p.t += dt; p._animate(dt); }
    if (this.state === 'erwachen') { this.veil.set(1 - smooth(0, 1.4, this.t), 0.9, 0); if (c.input.pressed.has('KeyF') || c.input.pressed.has('Space')) this.t = Math.max(this.t, this.wake * 0.85); if (this.t > this.wake) this.go('ufer'); }
    // Planken: stürzen, treiben, bauen
    const B = this.state === 'bau', b = c.boat; if (B) { const H = this.hl ||= hullOf(b.d); for (let i = 0; i < N; i++) { const q = O[i], u = smooth(0.1 + i / N * 2.4, 0.9 + i / N * 2.4, this.t), s = this.start[i], z = ((i / 2 | 0) % 5 - 2) / 2.6, lv = 0.25 + 0.7 * (i / 10 | 0) / 2, L = H.point(z, lv, i % 2 ? 1 : -1), W = b.rot(L); _a.set(lerp(s[0], b.pos[0] + W[0], u), lerp(s[1], b.pos[1] + W[1], u) + Math.sin(Math.PI * u) * 2.4, lerp(s[2], b.pos[2] + W[2], u)); _q.setFromAxisAngle(q.ax, (1 - u) * 5); _q.premultiply(new THREE.Quaternion(...b.q)); this.planks.setMatrixAt(i, _m.compose(_a, _q, _s.set(1, 1, 0.75))); if (u > 0.98 && !q.hit) { q.hit = true; if (i % 3 === 0) c.audio.play('hack', { vol: 0.7, pitch: 1.1, pos: _a }); } }
      if (this.t > D.build) { this.built = true; c.boatView.group.visible = true; this.planks.visible = false; this.lantern.visible = true; c.audio.play('rune', { vol: 0.5 }); fx.sparks(_a.set(b.pos[0], b.pos[1] + 0.8, b.pos[2]), { n: 30, speed: 4 }); this.go('boot'); this.cue = {}; c.toast('Dein neues Boot schwimmt. Steig ein und paddle durch das Bogentor.', 6); } }
    else if (!this.built) for (let i = 0; i < N; i++) { const q = O[i]; if (this.state === 'sturz') { _a.set(p.pos.x + q.x, p.pos.y + q.y - this.t * q.w * 0.6, p.pos.z + q.z); _q.setFromAxisAngle(q.ax, q.a + this.t * q.w); } else { const r = i * 1.7 + c.time * 0.05; _a.set(q.fx + Math.sin(r), 0, q.fz + Math.cos(r)); _a.y = Math.max(water(_a.x, _a.z) + 0.02, this.heights.heightAt(_a.x, _a.z) + 0.05); _q.setFromAxisAngle(UP, q.a + c.time * 0.03 * (q.w - 3)); } this.planks.setMatrixAt(i, _m.compose(_a, _q, _s.set(1, 1, q.l))); } this.planks.instanceMatrix.needsUpdate = true;
    if (this.built) { on = 1; const z = b.d.look.mast.z; this.lantern.position.set(0.0, 2.1, z - 0.22).applyQuaternion(c.boatView.group.quaternion).add(c.boatView.group.position); this.lampAt.copy(this.lantern.position); const v = c.boatView; for (const o of [v.rig, v.sail, v.yard, v.sheetLine, v.sheetLine2, v.pennant]) if (o) o.visible = false; }
    else if (!this.found.has('laterne')) { const q = this.items.laterne.position; this.lampAt.set(q.x, q.y + 0.5, q.z); on = 0.55; } else { this.lampAt.set(p.pos.x - Math.sin(p.heading) * 0.9, p.pos.y + 1.9, p.pos.z - Math.cos(p.heading) * 0.9); on = 0.22; }
    const flick = 0.92 + 0.08 * Math.sin(c.time * 11) * Math.sin(c.time * 7.3); this.lamp.position.copy(this.lampAt); this.lamp.intensity = D.light.lamp * on * flick;
    if (this.state === 'boot') { const g = D.gate; if (p.mode === 'boot' && Math.hypot(b.pos[0] - g.x, b.pos[2] - g.z) < 8) this.go('tor'); }
    if (this.state === 'tor') { this.veil.set(smooth(0, 1.7, this.t), 0.3, 1); if (this.t > 2) { this.leave(); this.go('auf'); c.toast('Hinter dem Bogentor liegt die große Kaverne. Sie entsteht als Nächstes. Dein Schiff wartet heil zu Hause.', 9); return; } }
    this.shine.uniforms.uK.value = 0.42 + 0.14 * Math.sin(c.time * 2.2); this.ambience(dt); this.camera(); this.hole.update(dt, this.lampAt, on * flick, guide);
  }
  ambience(dt) { // Fall nah und fern, Tropfen mit langem Hall, selten ein tiefes Grollen
    const A = this.ctx.audio, p = this.ctx.camera.position; if ((this.wet = (this.wet || 0) - dt) < 0) { this.wet = 1.1; const v = 1 / (1 + (Math.hypot(p.x - SHAFT.fall[0], p.y, p.z - SHAFT.fall[1]) / 26) ** 2); this.sound(1, (a, d, t) => { a._n(d, t, 2.6, 'lowpass', 620, 560, 0.4, 0.34 * v + 0.05, 1.1, a.brown); a._n(d, t, 2.6, 'bandpass', 1700, 1500, 0.4, 0.05 * v, 1.1); }); }
    if ((this.drip = (this.drip || 0) - dt) < 0) { this.drip = rnd(0.4, 2.4); const f = rnd(900, 2100); this.sound(rnd(0.2, 0.6), (a, d, t) => { a._o(d, t, 0.09, 'sine', f, f * 1.5, 0.12, 0.004); a._o(d, t + 0.32, 0.09, 'sine', f, f * 1.5, 0.03, 0.004); }); } if ((this.groan = (this.groan ?? 25) - dt) < 0) { this.groan = rnd(22, 45); this.roar(0.22, 0.6); }
  }
}
