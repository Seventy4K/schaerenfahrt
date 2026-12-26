// Weitere Landgegner: Klippenkrabbe, Fahlwolf, Felsling, Urwurz. Erben KI und Kampfregeln vom Wurzling, bringen eigene Modelle, Bewegungen und Angriffe mit.
// Werte in data/foes.json, Verteilung in core/foes.js. Trägt sich selbst in TYPES ein.
import * as THREE from 'three';
import data from '../data/foes.json';
import combat from '../data/combat.json';
import { attackPhase, wrapAngle } from '../core/combat.js';
import { clamp, lerp, smooth } from '../core/noise.js';
import { bake, ball, cyl, ik2 } from './player.js';
import { KEYS, TYPES, Wurzling, root } from './enemies.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, AI = combat.ai, D = data.enemies;
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), rnd = (a, b) => a + Math.random() * (b - a);
const _a = V(), _t = V(), _pl = V(), _q = new THREE.Quaternion();
const grp = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
// Kantiger Stein: Kugel mit abgeschlagenen Flächen
function rock(r, seed, detail = 1) { const g = ball(r, detail), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 1 + 0.16 * Math.sin(x * 5 + seed) * Math.sin(y * 6 + seed * 2.3) + 0.1 * Math.sin(z * 8 + seed * 1.7); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } return g; }

// ---------- Flächenangriff: roter Kreis wächst auf dem Boden, danach trifft er alles, was darin steht. Rollen, Weglaufen oder Springen hilft ----------
const SEG = 40;
function ringMesh(mgr) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array((SEG + 1) * 9), col = new Float32Array((SEG + 1) * 9), idx = []; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (let i = 0; i < SEG; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 2; mgr.ctx.scene.add(m); return m;
}
function drawRing(e, R, u, fade) { // u = Fortschritt 0..1
  const m = e.ring ||= ringMesh(e.mgr), P = m.geometry.attributes.position, C = m.geometry.attributes.color, r1 = R * smooth(0, 0.85, u), hot = fade * (0.55 + 0.45 * Math.sin(e.mgr.t * 22) * u); m.visible = true;
  for (let i = 0; i <= SEG; i++) { const a = i / SEG * TAU, wob = 1 + 0.03 * Math.sin(i * 5); for (let k = 0; k < 3; k++) { const r = (k === 0 ? 0.25 : k === 1 ? Math.max(0.3, r1 - 0.5) : r1) * wob, x = e.pos.x + Math.cos(a) * r, z = e.pos.z + Math.sin(a) * r, j = i * 3 + k; P.setXYZ(j, x, e.mgr.ground(x, z) + 0.07, z); const c = k === 2 ? hot : k === 1 ? hot * 0.07 : hot * 0.025; C.setXYZ(j, c, c * 0.16, c * 0.05); } }
  P.needsUpdate = C.needsUpdate = true;
}
function ringStrike(e, dt) { // gemeinsame Ausführung für Felsling und Urwurz
  const k = e.attack, A = k.a, fx = e.ctx.fx, T = e.ctx.player, P = e.pos; k.t += dt; e.combatT = e.mgr.t; const [ph, u] = attackPhase(A, k.t); e.move(0, 0, 0, dt, e.heading, 4);
  if (ph === 'startup') { drawRing(e, A.radius, u, 1); if (Math.random() < dt * 16) { const a = rnd(0, TAU), r = rnd(0.5, A.radius * u + 0.5), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; fx?.dust(_a.set(x, e.mgr.ground(x, z), z), 1, { size: 0.14 }); } }
  else if (e.ring) { const f = 1 - (k.t - A.startup) / 0.5; if (f > 0) drawRing(e, A.radius, 1, f); else e.ring.visible = false; }
  if (k.t >= A.startup && !k.snd) {
    k.snd = true; e.sfx('stampf'); e.sfx('zerfall', { vol: 0.5, pitch: 0.7 }); const d = Math.hypot(T.pos.x - P.x, T.pos.z - P.z); fx?.shake(0.75 * clamp(1.5 - d / 12, 0, 1));
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, r = A.radius * (i % 3 === 0 ? 0.5 : 0.88), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; _a.set(x, e.mgr.ground(x, z) + 0.05, z); fx?.dust(_a, 2, { size: 0.34 }); if (i % 2) fx?.splinters(_a, { n: 3, color: e.debris[0], color2: e.debris[2], speed: 4, size: 1.3 }); }
    const jump = T.pos.y - e.mgr.ground(T.pos.x, T.pos.z) > 0.35; // wer springt, dem geht das Beben unter den Füßen durch
    if (T.mode === 'land' && d < A.radius && Math.abs(T.pos.y - P.y) < 2.2) { if (jump) fx?.text('Übersprungen!', _a.set(T.pos.x, T.pos.y + 2.1, T.pos.z), { color: '#c9e08a' }); else e.land(A, 1.6); }
  }
  if (ph === 'ende') e.rest();
}

// Gemeinsames für Gegner mit eigenem Körperbau
class Beast extends Wurzling {
  constructor(mgr, x, z, i, d) { super(mgr, x, z, i, d); this.ak = 3; this.aid = ''; this.pw = { atk: 0, limp: 0, alert: 0, go: 0, low: 0 }; this.gait = Math.random(); this.lift = 0; this.gy4 = []; }
  start(G, eye) { // legt Wurzel, Materialien und Balken an, liefert Helfer
    const m = this.model = {}; m.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, emissive: 0 }); m.eye = new THREE.MeshBasicMaterial({ color: eye, toneMapped: false }); this.eyeC = new THREE.Color(eye); m.root = new THREE.Group(); m.root.scale.setScalar(this.scale);
    m.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mgr.halo, color: eye, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.4 })); this.makeBar();
    return (p, k, q = m.mat) => { const o = new THREE.Mesh(G[k], q); o.castShadow = o.receiveShadow = q === m.mat; p.add(o); return o; };
  }
  free() { super.free(); this.dropRing(); }
  dropRing() { if (this.ring) { this.ctx.scene.remove(this.ring); this.ring.geometry.dispose(); this.ring.material.dispose(); this.ring = null; } }
  die(dir) { this.dropRing(); super.die(dir); }
  stagger() { if (this.ring) this.ring.visible = false; super.stagger(); }
  // träge Tiere drehen langsamer: von der Seite angreifbar
  move(dx, dz, sp, dt, face = null, turn = 7) { super.move(dx, dz, sp, dt, face, Math.min(turn, this.d.turn || 99)); }
  land(A, knock = 1) { return land(this, A, knock); }
  rest() { this.attack = null; this.set('umkreisen'); this.pause = rnd(...AI.attackPause); if (Math.random() < 0.4) this.orbit *= -1; if (this.ring) this.ring.visible = false; }
  foot(leg, l1, l2, x, z, lx, lz, off, up, pole, i, near) { // Fuß im Körperraum setzen, Boden mitnehmen
    const cs = Math.cos(this.heading), sn = Math.sin(this.heading), sc = this.scale; let g = this.gy4[i] || 0; const X = (x + lx * off) * sc, Z = (z + lz * off) * sc;
    if (near) g = this.gy4[i] = lerp(g, clamp((this.mgr.ground(this.pos.x + X * cs + Z * sn, this.pos.z - X * sn + Z * cs) - this.pos.y) / sc, -0.4, 0.4), 0.35);
    _t.set(x + lx * off, g + up - this.lift / sc, z + lz * off); leg.up.parent.updateMatrix(); _t.sub(leg.up.parent.position).applyQuaternion(_q.copy(leg.up.parent.quaternion).invert()).sub(leg.up.position); ik2(leg.up, leg.low, l1, l2, _t, pole);
  }
  animate(dt) {
    const m = this.model, w = this.pw, mt = this.mgr.t, sp = this.speed; if (!m) return;
    if (this.dead) return this.corpse(dt);
    const stag = this.foe.staggered(mt), on = this.state === 'angriff' && this.attack; if (on) { const [p, u] = attackPhase(this.attack.a, this.attack.t); this.ak = p === 'startup' ? u : p === 'active' ? 1 + u : p === 'recovery' ? 2 + u : 3; this.aid = this.attack.a.id; }
    const to = (k, v, r) => w[k] = damp(w[k], v, r, dt); to('atk', on ? 1 : 0, on ? 20 : 8); to('limp', stag ? 1 : 0, 12); to('alert', this.state === 'bemerkt' ? 1 : 0, 12); to('go', clamp(sp / 1.2, 0, 1), 10); to('low', ['umkreisen', 'anlauf'].includes(this.state) ? 1 : 0, 6);
    const flinch = 0.5 - 0.5 * clamp((mt - Math.max(this.flinchT, this.recoilT)) / 0.4, 0, 1), cs = Math.cos(this.heading), sn = Math.sin(this.heading), lx = sp > 0.05 ? (this.vel.x * cs - this.vel.z * sn) / sp : 0, lz = sp > 0.05 ? (this.vel.x * sn + this.vel.z * cs) / sp : -1;
    m.root.position.set(this.pos.x, this.pos.y + this.lift, this.pos.z); m.root.rotation.y = this.heading; this.rig(dt, { m, w, sp, lx, lz, flinch, t: mt + this.seed, near: this.cd < 45 }); this.imp.step(dt); this.imp.joints(null, m.chest || m.body, m.head); // Stoß eines Treffers
    const A = on ? this.attack.a : null, red = A?.class === 'unblockbar' && this.ak < 2 ? smooth(0, 0.3, this.ak) * (0.75 + 0.25 * Math.sin(mt * 26)) : 0, hot = A && this.ak < 1 ? smooth(0, 0.6, this.ak) : 0, fl = clamp(1 - (mt - this.hitT) / 0.13, 0, 1), dim = stag ? 0.35 : this.aware ? 1 : 0.7, c = this.eyeC;
    m.eye.color.setRGB(lerp(c.r, 1.4, Math.max(red, hot * 0.4)) * dim * (1 + hot * 0.4), lerp(c.g, 0.07, red) * dim * (1 + hot * 0.3), lerp(c.b, 0.04, red) * dim); m.mat.emissive.setRGB(red * 0.14 + fl * 0.17, red * 0.01 + fl * 0.13, fl * 0.09); m.halo.material.color.copy(m.eye.color); m.halo.material.opacity = (0.28 + hot * 0.35 + red * 0.35) * dim; const hs = (this.haloS || 0.5) * (1 + hot * 0.6 + red * 1.4); m.halo.scale.set(hs, hs * 0.6, 1);
    this.drawBar();
  }
}
function land(e, A, knock) { // Treffer an der Figur auflösen; true = der Gegner taumelt
  const k = e.attack; k.done = true; const r = e.ctx.player.damage(A.damage, { class: A.class, from: e.pos, attacker: e, knock });
  if (r && (r.result === 'perfekt' || r.result === 'pariert')) { if (e.far) { e.mgr.net.parried(e, r); e.recoilT = e.mgr.t; } else return e.parried(r); } else if (r?.result === 'ausgewichen') k.done = false; else if (r?.result === 'block') e.bounce(); return false;
}
const target = e => e.mgr.target?.(e) || e.ctx.player;
const go = (e, A) => { e.attack = { a: A, t: 0, p: 0, done: false, left: A.shots || 0 }; e.last = A; e.set('angriff'); e.cue(A); };
const sees = e => { const T = (e.T || e.ctx.player).pos, P = e.pos; for (let i = 1; i < 8; i++) { const u = i / 8; if (e.mgr.ground(lerp(P.x, T.x, u), lerp(P.z, T.z, u)) > lerp(P.y, T.y, u) + 1.3) return false; } return true; };
const note = (e, f) => { const A = e.ctx.audio; if (!A?.ac || A.ac.state !== 'running') return; const d = A._out({ pos: e.pos, vol: 2 }, 0.8); if (d) f(A, d, A.ac.currentTime + 0.001); };

// ---------- Klippenkrabbe: Panzer vorn, läuft seitwärts, dreht langsam. Parieren oder um sie herumlaufen ----------
const K = { schale: 0x47606b, schale2: 0x5c7a80, hell: 0xc9b48f, rot: 0x9c4a35, dunkel: 0x2a363c, horn: 0xe3d3ae, moos: 0x6d7f3c };
let KG = null; const KL = [0.46, 0.5];
function krabbeGeo() {
  if (KG) return KG; const shell = (x, y, z) => y < -0.02 ? K.hell : Math.sin(x * 13) * Math.sin(z * 11 + 2) > 0.45 ? K.moos : Math.sin(x * 7 + z * 9) > 0.3 ? K.schale2 : K.schale, body = [[rock(0.62, 2, 2), shell, [0, 0.06, 0], [0, 0, 0], [1.3, 0.6, 0.92]], [rock(0.4, 5, 1), K.schale2, [0, 0.27, 0.1], [0, 0, 0], [1.25, 0.6, 1]], [rock(0.3, 4), K.hell, [0, -0.1, -0.36], [0, 0, 0], [1.5, 0.6, 0.8]]];
  for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.7; body.push([new THREE.ConeGeometry(0.075, 0.24, 5), K.horn, [Math.sin(a) * 0.8, 0.12, Math.cos(a) * 0.52], [Math.PI / 2 - 0.5, 0, 0].map((v, j) => j === 0 ? 1.15 * Math.cos(a) : j === 2 ? -1.15 * Math.sin(a) : 0)]); }
  for (const [x, z, r] of [[-0.35, 0.05, 0.1], [-0.24, 0.24, 0.075], [0.42, 0.16, 0.09], [0.12, 0.3, 0.07]]) body.push([cyl(r * 0.5, r, r * 1.3, 6), K.horn, [x, 0.42 - Math.abs(x) * 0.12, z], [0.1, 0, -x * 0.4]]); // Seepocken
  body.push([cyl(0.03, 0.045, 0.3, 5), K.rot, [0.17, 0.3, -0.46], [-0.35, 0, -0.15]], [cyl(0.03, 0.045, 0.3, 5), K.rot, [-0.17, 0.3, -0.46], [-0.35, 0, 0.15]]);
  for (let i = -2; i <= 2; i++) body.push([new THREE.ConeGeometry(0.035, 0.18, 4), K.dunkel, [i * 0.07, -0.08, -0.6], [Math.PI, 0, 0]]);
  const eyes = [[ball(0.062, 1), 0xffffff, [0.19, 0.46, -0.52]], [ball(0.062, 1), 0xffffff, [-0.19, 0.46, -0.52]]], limbG = (l, a, b, c) => [[root([[0, 0, 0], [0.02, -l * 0.5, 0.03], [0, -l, 0]], [a, (a + b) / 2, b], 6, 0.12), c]];
  const palm = s => [[rock(0.27, 7 + s, 2), (x, y) => y > -0.1 ? K.rot : K.schale2, [0, -0.14, 0], [0, 0, 0], [0.82, 1.05, 0.62]], [root([[s * -0.09, -0.32, 0], [s * -0.19, -0.52, 0], [s * -0.06, -0.72, 0]], [0.12, 0.085, 0.012], 6, 0.1), (x, y) => y < -0.55 ? K.horn : K.rot], [new THREE.ConeGeometry(0.04, 0.1, 4), K.horn, [s * -0.08, -0.46, 0], [0, 0, s * -1.5]]];
  const claw = s => [[root([[0, 0, 0], [s * 0.13, -0.18, 0], [s * -0.02, -0.4, 0]], [0.1, 0.075, 0.012], 6, 0.1), (x, y) => y < -0.26 ? K.horn : K.rot], [new THREE.ConeGeometry(0.035, 0.09, 4), K.horn, [s * 0.03, -0.17, 0], [0, 0, s * 1.5]]], both = f => [bake(f(1), 0.08), bake(f(-1), 0.08)];
  return KG = { body: bake(body, 0.09), eyes: bake(eyes, 0), thigh: bake(limbG(KL[0], 0.085, 0.06, K.rot), 0.1), shin: bake(limbG(KL[1], 0.06, 0.008, (x, y) => y < -0.36 ? K.dunkel : K.schale), 0.1), arm: bake(limbG(0.4, 0.09, 0.08, K.rot), 0.1), palm: both(palm), claw: both(claw) };
}
class Klippenkrabbe extends Beast {
  constructor(mgr, x, z, i) { super(mgr, x, z, i, D.klippenkrabbe); this.scale = 1.02 + (i % 4) * 0.05; this.debris = [K.schale, K.horn, K.rot]; this.dry = true; this.barY = 1.15; this.haloS = 0.45; this.bau = 'krabbe'; this.imp.soft = 0.4; }
  build() {
    const G = krabbeGeo(), M = this.start(G, 0xffd23a), m = this.model; m.body = grp(m.root, 0, 0.56, 0); M(m.body, 'body'); M(m.body, 'eyes', m.eye); m.halo.position.set(0, 0.46, -0.56); m.body.add(m.halo);
    m.legs = []; for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const up = grp(m.body, s * 0.6, -0.04, -0.1 + i * 0.27), low = grp(up, 0, -KL[0], 0); M(up, 'thigh'); M(low, 'shin'); m.legs.push({ up, low, s, i }); }
    m.arms = [1, -1].map((s, i) => { const up = grp(m.body, s * 0.55, 0.0, -0.36), low = grp(up, 0, -0.4, 0), palm = low; M(up, 'arm'); const q = new THREE.Mesh(G.palm[i], m.mat), c = new THREE.Mesh(G.claw[i], m.mat), h = grp(low, s * 0.12, -0.3, 0); q.castShadow = c.castShadow = true; low.add(q); h.add(c); return { up, low: palm, claw: h, s }; });
  }
  takeHit(hit) {
    const d = hit.dir, front = d && -(d.x * -Math.sin(this.heading) + d.z * -Math.cos(this.heading)) > 0.3;
    if (!this.dead && !hit.by && front && this.aware && !this.foe.staggered(this.mgr.t)) { hit = { ...hit, damage: hit.damage * this.d.armor }; const p = _a.set(this.pos.x - d.x * 0.6, this.pos.y + 0.8, this.pos.z - d.z * 0.6); this.ctx.fx?.sparks(p, { n: 8, speed: 4, flash: 0.6 }); this.rang = true; this.sfx('block'); if (this.mgr.t - (this.toldT ?? -9) > 2) { this.toldT = this.mgr.t; this.ctx.fx?.text('Panzer', _pl.set(p.x, p.y + 0.9, p.z), { color: '#b9c4c8', size: 0.85 }); } }
    return super.takeHit(hit);
  }
  rig(dt, { m, w, sp, lx, lz, flinch, t, near }) {
    const k = this.ak, heavy = this.aid === 'schere', wind = w.atk * (k < 1 ? smooth(0, 0.8, k) : k < 2 ? 1 - (k - 1) * 1.6 : 0), hit = w.atk * (k >= 1 && k < 2 ? k - 1 : k >= 2 ? 1 - smooth(2.2, 3, k) : 0), br = Math.sin(t * 2.1) * 0.02;
    m.body.position.set(0, 0.56 + br - w.limp * 0.26 + w.alert * 0.12 + wind * (heavy ? 0.16 : 0.03) - hit * 0.12, wind * 0.14 - hit * 0.3); m.body.rotation.set(w.limp * -0.1 + wind * (heavy ? 0.36 : 0.1) - hit * 0.22 + flinch * 0.25 + w.alert * 0.2, 0, Math.sin(this.gait * TAU) * 0.04 * w.go + w.limp * Math.sin(t * 3) * 0.1);
    this.gait = (this.gait + sp / 0.95 * dt) % 1; const S = 0.27 * w.go;
    for (const [n, L] of m.legs.entries()) { const f = (this.gait + ((L.i + (L.s > 0 ? 0 : 1)) % 2) * 0.5) % 1, sw = f < 0.6 ? 0.5 - f / 0.6 : -0.5 + (f - 0.6) / 0.4, up = f < 0.6 ? 0 : Math.sin((f - 0.6) / 0.4 * Math.PI) * 0.2 * w.go; this.foot(L, ...KL, L.s * (1.02 + (L.i === 1 ? 0.08 : 0)), -0.3 + L.i * 0.42, lx, lz, sw * S * 2, up, _pl.set(L.s * 0.5, 1, 0), n, near); }
    for (const a of m.arms) { const main = heavy || a.s > 0, W = main ? wind : wind * 0.3, H = main ? hit : 0; a.up.rotation.set(1.15 + W * (heavy ? 1.5 : 0.35) + H * 0.35 - w.limp * 0.5 + w.alert * 0.8, 0, a.s * (0.75 + W * (heavy ? -0.1 : 0.75) - H * (heavy ? 0.6 : 1.1))); a.low.rotation.set(0.55 + W * 0.3 - H * 0.5 + Math.sin(t * 1.7 + a.s) * 0.05, 0, a.s * (-1.15 + W * 0.5 + H * 0.9 + w.limp * 0.5)); a.claw.rotation.z = a.s * (0.12 + W * 0.6 + w.alert * 0.4 + 0.12 * Math.max(0, Math.sin(t * 2.6 + a.s)) - H * 0.12); }
  }
}

// ---------- Fahlwolf: schnell, umkreist weit, springt aus der Entfernung an ----------
const F = { fell: 0xb9bdb4, fell2: 0x8f968f, bauch: 0xd8d8cc, dunkel: 0x4a4f4c, geweih: 0x8a6d49, moos: 0x7d9148 };
let FG = null; const FL = [0.33, 0.35];
function wolfGeo() {
  if (FG) return FG; const fur = (x, y, z) => y < -0.1 ? F.bauch : Math.sin(x * 23 + z * 17) + Math.sin(y * 29) > 0.6 ? F.fell2 : F.fell, tuft = (x, y, z, l, rx, rz, c = F.fell2) => [new THREE.ConeGeometry(0.06, l, 4), c, [x, y, z], [rx, 0, rz]];
  const hip = [[rock(0.24, 3, 2), fur, [0, 0, 0.02], [0, 0, 0], [0.86, 0.95, 1.3]], [root([[0, 0.03, 0.05], [0, 0.03, -0.24], [0, 0.03, -0.5]], [0.2, 0.17, 0.22], 8, 0.08), fur]], chest = [[rock(0.28, 6, 2), fur, [0, 0, 0], [0, 0, 0], [0.86, 1.08, 1.15]]];
  for (let i = 0; i < 13; i++) { const a = (i / 12 - 0.5) * 3.6; chest.push(tuft(Math.sin(a) * 0.22, 0.05 + Math.cos(a) * 0.24, -0.1 + (i % 3) * 0.09, 0.32, 1.9, -a * 0.75, i % 4 === 0 ? F.moos : i % 2 ? F.fell : F.fell2)); } for (let i = 0; i < 4; i++) hip.push(tuft(0, 0.22, -0.38 + i * 0.15, 0.22, 2.0, 0, F.dunkel));
  const head = [[root([[0, 0.02, 0.2], [0, 0.03, 0.02], [0, 0.0, -0.12]], [0.17, 0.155, 0.1], 7, 0.08), fur], [root([[0, 0.0, -0.08], [0, -0.02, -0.22], [0, -0.03, -0.36]], [0.09, 0.066, 0.045], 6, 0.05), (x, y) => y > 0.01 ? F.fell2 : F.bauch], [ball(0.035, 1), 0x1b1d1c, [0, -0.005, -0.37]]];
  for (const s of [1, -1]) { head.push([new THREE.ConeGeometry(0.06, 0.2, 4), F.dunkel, [s * 0.1, 0.19, 0.05], [0.2, 0, -s * 0.3]], [root([[s * 0.06, 0.13, 0.03], [s * 0.15, 0.32, 0.12], [s * 0.13, 0.5, 0.08]], [0.028, 0.02, 0.004], 5), F.geweih], [root([[s * 0.13, 0.28, 0.1], [s * 0.25, 0.38, 0.04], [s * 0.3, 0.5, 0.02]], [0.018, 0.013, 0.003], 4), F.geweih], [new THREE.ConeGeometry(0.014, 0.07, 4), 0xf0ead8, [s * 0.035, -0.075, -0.32], [Math.PI, 0, 0]]); }
  const jaw = [[root([[0, 0, 0], [0, -0.01, -0.13], [0, 0.0, -0.24]], [0.06, 0.045, 0.028], 5, 0.05), F.bauch], [new THREE.ConeGeometry(0.012, 0.06, 4), 0xf0ead8, [0.028, 0.045, -0.2]], [new THREE.ConeGeometry(0.012, 0.06, 4), 0xf0ead8, [-0.028, 0.045, -0.2]]], tail = [[root([[0, 0, 0], [0, -0.03, 0.22], [0, 0.0, 0.46], [0, 0.03, 0.66]], [0.05, 0.095, 0.085, 0.006], 6, 0.14), (x, y, z) => z > 0.48 ? F.dunkel : F.fell]];
  return FG = { hip: bake(hip, 0.09), chest: bake(chest, 0.1), head: bake(head, 0.08), jaw: bake(jaw, 0.05), tail: bake(tail, 0.1), eyes: bake([[ball(0.026, 1), 0xffffff, [0.075, 0.065, -0.13]], [ball(0.026, 1), 0xffffff, [-0.075, 0.065, -0.13]]], 0),
    thigh: bake([[root([[0, 0.05, 0], [0, -0.12, 0.02], [0, -FL[0], 0]], [0.12, 0.088, 0.05], 6, 0.08), F.fell]], 0.1), shin: bake([[root([[0, 0, 0], [0, -0.18, 0.015], [0, -FL[1] + 0.03, 0]], [0.05, 0.036, 0.034], 5, 0.08), (x, y) => y < -0.2 ? F.dunkel : F.fell2], [ball(0.06, 1), F.dunkel, [0, -FL[1] + 0.035, -0.03], [0, 0, 0], [0.85, 0.6, 1.3]]], 0.08) };
}
class Fahlwolf extends Beast {
  constructor(mgr, x, z, i) { super(mgr, x, z, i, D.fahlwolf); this.scale = 1.12 + (i % 3) * 0.06; this.debris = [F.fell, F.bauch, F.fell2]; this.dry = true; this.barY = 1.2; this.haloS = 0.36; this.bau = 'wolf'; this.imp.soft = 0.8; }
  build() {
    const G = wolfGeo(), M = this.start(G, 0x7fe6ff), m = this.model; m.hip = grp(m.root, 0, 0.66, 0.36); M(m.hip, 'hip'); m.chest = grp(m.root, 0, 0.7, -0.26); M(m.chest, 'chest'); m.head = grp(m.chest, 0, 0.2, -0.3); M(m.head, 'head'); M(m.head, 'eyes', m.eye); m.jaw = grp(m.head, 0, -0.055, -0.08); M(m.jaw, 'jaw'); m.tail = grp(m.hip, 0, 0.1, 0.28); M(m.tail, 'tail'); m.halo.position.set(0, 0.065, -0.17); m.head.add(m.halo);
    m.legs = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([s, h]) => { const up = grp(h ? m.hip : m.chest, s * 0.13, -0.06, h ? 0.06 : 0.0), low = grp(up, 0, -FL[0], 0); M(up, 'thigh'); M(low, 'shin'); return { up, low, s, h }; });
  }
  think(dt) {
    const was = this.state; if (was !== 'umkreisen' && was !== 'verfolgen') { super.think(dt); if (this.state === 'bemerkt' && was !== 'bemerkt') note(this, (A, d, t) => { A._o(d, t, 0.5, 'triangle', 240, 420, 0.12, 0.2); A._o(d, t + 0.42, 1.2, 'triangle', 430, 300, 0.13, 0.1); A._o(d, t + 0.42, 1.1, 'sine', 862, 604, 0.03, 0.1); }); return; }
    const T = target(this), P = this.pos, dx = T.pos.x - P.x, dz = T.pos.z - P.z, d = Math.hypot(dx, dz) || 1e-3, t = this.mgr.t; if (this.foe.staggered(t) || T.mode !== 'land' || Math.hypot(P.x - this.home.x, P.z - this.home.z) > this.d.leash || d > this.d.sight * 2) return super.think(dt);
    this.st += dt; this.foe.update(dt); this.combatT = t; const toT = Math.atan2(-dx, -dz), ux = dx / d, uz = dz / d, R = this.d.distance; if (this.blocked) { this.orbit *= -1; this.blocked = false; }
    if (d > R + 5) { this.move(dx, dz, this.d.speed, dt); return; } const r = clamp((d - R) * 0.6, -1, 1), s = this.orbit * (1 - Math.abs(r) * 0.6), mx = ux * r - uz * s, mz = uz * r + ux * s; this.move(mx, mz, this.d.prowl, dt, lerpAngle(Math.atan2(-mx, -mz), toT, 0.6), 9);
    this.pause -= dt; if (this.pause > 0 || this.mgr.attackers() >= AI.maxAttackers) return; const [bite, leap] = this.d.attacks; if (d > 3.4 && d < leap.range && Math.random() < 0.6 && sees(this)) go(this, leap); else { this.attack = { a: bite, t: 0, p: 0, done: false }; this.set('anlauf'); }
  }
  strike(dt, dx, dz, d, toT) {
    const k = this.attack, A = k.a; if (A.id !== 'sprung') return super.strike(dt, dx, dz, d, toT); k.t += dt; this.combatT = this.mgr.t; const [ph, u] = attackPhase(A, k.t), hx = -Math.sin(this.heading), hz = -Math.cos(this.heading), T = this.ctx.player;
    if (ph === 'startup') this.move(-hx, -hz, u < 0.6 ? 0.7 : 0, dt, u < 0.85 ? toT : this.heading, 9);
    else if (ph === 'active') { if (!k.snd) { k.snd = true; this.sfx('schlag', { pitch: 0.8 }); this.ctx.fx?.dust(this.pos, 6, { size: 0.24 }); } if (!this.far) { this.vel.x = hx * A.speed; this.vel.z = hz * A.speed; } this.move(hx, hz, A.speed, dt, this.heading); this.lift = Math.sin(u * Math.PI) * 0.75; const q = Math.hypot(T.pos.x - this.pos.x, T.pos.z - this.pos.z); if (!k.done && q < A.radius && T.mode === 'land' && Math.abs(T.pos.y - this.pos.y) < 1.6 && this.land(A, 1.5)) this.lift = 0; }
    else { if (this.lift) { this.lift = 0; this.ctx.fx?.dust(this.pos, 8, { size: 0.26 }); this.sfx('landung'); } this.move(hx, hz, 0, dt, this.heading, 3); }
    if (ph === 'ende') this.rest();
  }
  stagger() { this.lift = 0; super.stagger(); }
  rig(dt, { m, w, sp, lx, lz, flinch, t, near }) {
    const k = this.ak, leap = this.aid === 'sprung', wind = w.atk * (k < 1 ? smooth(0, 0.7, k) : 0), air = w.atk * (k >= 1 && k < 2 ? 1 : 0), bite = w.atk * (!leap && k >= 1 ? 1 - smooth(2, 2.8, k) : 0), run = smooth(2.5, 6, sp), len = lerp(0.75, 2.1, run); this.gait = (this.gait + sp / len * dt) % 1; const g = this.gait * TAU, crouch = (leap ? 0.24 : 0.1) * wind + 0.07 * w.low + 0.34 * w.limp, bob = Math.sin(g * (run > 0.5 ? 1 : 2)) * 0.045 * w.go;
    m.hip.position.set(0, 0.66 - crouch * 0.8 + bob + Math.sin(t * 2) * 0.008, 0.36 - 0.06 * wind); m.hip.rotation.set(Math.cos(g) * 0.12 * run - air * 0.35 * (leap ? 1 : 0), 0, w.limp * 0.25); m.chest.position.set(0, 0.7 - crouch - bob * run + w.alert * 0.05, -0.26 + 0.1 * wind - bite * 0.16); m.chest.rotation.set(-Math.cos(g) * 0.14 * run + air * 0.3 * (leap ? 1 : 0) - wind * 0.1 + flinch * 0.3, flinch * 0.3, w.limp * 0.2);
    m.head.rotation.set(-0.14 * w.low - m.chest.rotation.x * 0.7 + w.alert * 0.75 + wind * 0.2 - bite * 0.25 - w.limp * 0.5 + Math.sin(t * 0.7) * 0.06, Math.sin(t * 0.47) * 0.35 * (1 - w.low) * (1 - w.go), w.limp * Math.sin(t * 3) * 0.25); m.head.position.set(0, 0.2 - 0.08 * w.low, -0.3 - bite * 0.1); m.jaw.rotation.x = -(0.08 + 0.1 * w.low + 0.5 * wind + 0.65 * air * (leap ? 1 : 0.4) + w.alert * 0.4); m.tail.rotation.set(-0.75 + 0.5 * run + w.low * 0.35 + air * 0.4, Math.sin(t * 3.2) * 0.22, 0);
    const S = (len * 0.32) * w.go; for (const [n, L] of m.legs.entries()) { const off = run > 0.5 ? (L.h ? 0.5 : 0) + (L.s > 0 ? 0.08 : 0) : (L.h ^ (L.s > 0 ? 1 : 0)) * 0.5, f = (this.gait + off) % 1, dy = 0.56, sw = f < dy ? 0.5 - f / dy : -0.5 + (f - dy) / (1 - dy), up = f < dy ? 0 : Math.sin((f - dy) / (1 - dy) * Math.PI) * (0.1 + 0.12 * run) * w.go; let z = L.h ? 0.42 : -0.26, y = 0.03 + up; if (air && leap) { z += L.h ? 0.42 : -0.42; y = 0.45; } else z += wind * (L.h ? -0.08 : -0.06); this.foot(L, ...FL, L.s * (0.14 + w.limp * 0.1), z, lx, lz, sw * S * 2 * (air ? 0 : 1), y, _pl.set(0, 0.1, L.h ? -1 : 1), n, near && !this.lift); }
  }
}
const lerpAngle = (a, b, u) => a + wrapAngle(b - a) * u;

// ---------- Felsling: langsam und zäh, wuchtige Fäuste, Beben, wirft Brocken (parierbar) ----------
const G0 = { stein: 0x6f706a, stein2: 0x86867c, dunkel: 0x4b4d4b, moos: 0x66792f, glut: 0xff7a2a };
let GG = null; const GA = [0.62, 0.62], GLg = [0.42, 0.44];
function felsGeo() {
  if (GG) return GG; const st = (x, y, z) => y > 0.3 && Math.sin(x * 9 + z * 7) > -0.3 ? G0.moos : Math.sin(x * 11 + y * 7) + Math.sin(z * 9) > 0.5 ? G0.stein2 : G0.stein, dk = (x, y, z) => Math.sin(x * 12 + y * 9 + z * 5) > 0.2 ? G0.stein : G0.dunkel, R3 = (r, s, c, p, sc = 1, d = 1) => [rock(r, s, d), c, p, [s, s * 2, s * 3], sc];
  const chest = [[rock(0.62, 1, 2), st, [0, 0.42, 0.04], [0, 0, 0], [1.12, 0.92, 0.82]], R3(0.34, 3, st, [0.55, 0.66, 0.05]), R3(0.36, 8, st, [-0.54, 0.62, 0.02]), R3(0.3, 5, st, [0.12, 0.86, 0.22]), R3(0.24, 9, dk, [-0.24, 0.14, -0.36]), R3(0.22, 12, dk, [0.26, 0.2, -0.38])];
  for (const [x, y, s] of [[0.5, 0.95, 0.3], [-0.36, 0.95, 0.34], [0.05, 1.08, 0.26]]) chest.push([new THREE.ConeGeometry(0.09, s * 1.5, 5), G0.dunkel, [x, y, 0.2], [0.5, 0, -x * 0.7]]);
  const crack = [[new THREE.BoxGeometry(0.05, 0.3, 0.05), 0xffffff, [0.02, 0.46, -0.52], [0.05, 0, 0.35]], [new THREE.BoxGeometry(0.045, 0.24, 0.05), 0xffffff, [-0.09, 0.3, -0.49], [0, 0, -0.6]], [new THREE.BoxGeometry(0.04, 0.2, 0.05), 0xffffff, [0.14, 0.62, -0.5], [0, 0, -0.75]]];
  return GG = { hip: bake([R3(0.36, 2, dk, [0, 0, 0], [1.15, 0.8, 0.9])], 0.08), chest: bake(chest, 0.09), crack: bake(crack, 0), head: bake([[rock(0.25, 4, 1), st, [0, 0.08, 0], [0, 0.4, 0], [1.1, 0.95, 1]], [new THREE.BoxGeometry(0.44, 0.1, 0.16), G0.dunkel, [0, 0.16, -0.19], [0.25, 0, 0]], [new THREE.BoxGeometry(0.34, 0.13, 0.2), G0.stein, [0, -0.1, -0.13], [-0.1, 0, 0.04]]], 0.08), eyes: bake([[ball(0.045, 1), 0xffffff, [0.1, 0.075, -0.235], [0, 0, 0.3], [1.3, 0.7, 0.6]], [ball(0.045, 1), 0xffffff, [-0.1, 0.075, -0.235], [0, 0, -0.3], [1.3, 0.7, 0.6]]], 0),
    arm: bake([R3(0.2, 6, st, [0, -0.12, 0], [1, 1.3, 1]), R3(0.17, 7, dk, [0, -0.42, 0], [1, 1.25, 1])], 0.08), fore: bake([R3(0.22, 10, dk, [0, -0.18, 0], [1, 1.35, 1]), R3(0.31, 11, st, [0, -0.55, 0], [1, 1, 1.05], 2), R3(0.13, 13, dk, [0.12, -0.72, -0.14]), R3(0.13, 14, dk, [-0.1, -0.74, -0.15])], 0.08), thigh: bake([R3(0.21, 15, dk, [0, -0.18, 0], [1, 1.3, 1])], 0.08), shin: bake([R3(0.21, 16, st, [0, -0.16, 0], [1, 1.2, 1]), [rock(0.26, 17, 1), dk, [0, -0.38, -0.06], [0, 0, 0], [1, 0.5, 1.25]]], 0.08), brocken: bake([R3(0.34, 18, dk, [0, 0, 0])], 0.08) };
}
class Felsling extends Beast {
  constructor(mgr, x, z, i) { super(mgr, x, z, i, D.felsling); this.scale = 1.08 + (i % 3) * 0.06; this.debris = [G0.stein, G0.stein2, G0.dunkel]; this.dry = true; this.barY = 2.45; this.haloS = 0.6; this.bau = 'fels'; this.imp.soft = 0.4; this.throwAt = 1.5; this.step = 0; }
  build() {
    const G = felsGeo(), M = this.start(G, G0.glut), m = this.model; m.hip = grp(m.root, 0, 0.86, 0); M(m.hip, 'hip'); m.chest = grp(m.hip, 0, 0.18, 0); M(m.chest, 'chest'); M(m.chest, 'crack', m.eye); m.head = grp(m.chest, 0, 0.82, -0.36); M(m.head, 'head'); M(m.head, 'eyes', m.eye); m.halo.position.set(0, 0.07, -0.3); m.head.add(m.halo);
    m.arms = [1, -1].map(s => { const up = grp(m.chest, s * 0.72, 0.62, 0), low = grp(up, 0, -GA[0], 0); M(up, 'arm'); M(low, 'fore'); return { up, low, s }; }); m.legs = [1, -1].map(s => { const up = grp(m.hip, s * 0.27, -0.06, 0), low = grp(up, 0, -GLg[0], 0); M(up, 'thigh'); M(low, 'shin'); return { up, low, s }; }); m.stone = M(m.arms[0].low, 'brocken'); m.stone.position.set(0, -0.95, -0.1); m.stone.visible = false;
  }
  think(dt) {
    this.throwAt -= dt; const T = target(this), A = this.d.attacks[2]; if ((this.state === 'umkreisen' || this.state === 'verfolgen') && this.throwAt <= 0 && T.mode === 'land' && !this.foe.staggered(this.mgr.t)) { const d = Math.hypot(T.pos.x - this.pos.x, T.pos.z - this.pos.z); if (d > A.minRange && d < A.range && this.mgr.shooters() < AI.maxShooters && sees(this)) { this.throwAt = rnd(...A.pause); return go(this, A); } }
    super.think(dt);
  }
  strike(dt, dx, dz, d, toT) {
    const k = this.attack, A = k.a; if (A.id === 'beben') return ringStrike(this, dt); if (A.class !== 'projektil') return super.strike(dt, dx, dz, d, toT);
    k.t += dt; this.combatT = this.mgr.t; if (this.far) return; const ph = attackPhase(A, k.t)[0]; this.move(0, 0, 0, dt, toT, ph === 'startup' ? 6 : 2); if (!k.fired && k.t >= A.startup + A.active * 0.5) { k.fired = true; this.mgr.shoot(this, A); this.sfx('schlag', { pitch: 0.6 }); } if (ph === 'ende') this.rest();
  }
  rig(dt, { m, w, sp, lx, lz, flinch, t, near }) {
    const k = this.ak, id = this.aid, up = w.atk * (k < 1 ? smooth(0, 0.85, k) : k < 2 ? 1 - (k - 1) * 1.5 : 0), hit = w.atk * (k >= 1 ? 1 - smooth(2.2, 3, k) : 0), beben = id === 'beben', wurf = id === 'brocken', faust = id === 'faust', h0 = this.gait; this.gait = (this.gait + sp / 1.5 * dt) % 1; if (((h0 * 2) | 0) !== ((this.gait * 2) | 0) && sp > 1 && this.cd < 22) { this.sfx('stampf', { vol: 0.22 }); this.ctx.fx?.dust(this.pos, 2, { size: 0.25 }); } const g = this.gait * TAU, sw = Math.sin(g) * w.go;
    m.hip.position.set(sw * 0.05, 0.86 - 0.05 * w.go * Math.abs(Math.cos(g)) - w.limp * 0.24 - hit * (beben ? 0.26 : 0.1) + up * 0.05, up * 0.08 - hit * 0.12); m.hip.rotation.set(0, sw * 0.15, sw * 0.05); const tw = faust ? up * -0.75 + hit * 0.7 : wurf ? up * -0.5 + hit * 0.5 : 0; m.chest.rotation.set(-0.16 - 0.06 * w.low + up * (beben ? 0.4 : 0.15) - hit * (beben ? 0.65 : 0.3) + flinch * 0.16 - w.limp * 0.4 + Math.sin(t * 1.5) * 0.015, tw - sw * 0.2, w.limp * Math.sin(t * 2.4) * 0.12); m.head.rotation.set(0.1 + hit * 0.3 - w.limp * 0.3 + w.alert * 0.35, -tw * 0.8 + Math.sin(t * 0.5) * 0.3 * (1 - w.low), 0);
    for (const a of m.arms) { const r = a.s > 0; let x = a.s * 0.84, y = -0.42, z = -0.18 + (r ? sw : -sw) * 0.35; const mix3 = (q, X, Y, Z) => { x = lerp(x, X, q); y = lerp(y, Y, q); z = lerp(z, Z, q); }; if (w.alert) mix3(w.alert, a.s * 1.15, 0.2, -0.3); if (beben) { mix3(up, a.s * 0.42, 1.65, -0.05); mix3(hit, a.s * 0.4, -0.35, -0.95); } else if (r) { if (faust) { mix3(up, 1.25, 0.7, 0.35); mix3(hit, -0.35, 0.05, -1.1); } if (wurf) { mix3(up, 0.8, 1.55, 0.3); mix3(hit, 0.1, 0.15, -1.1); } } else if (faust) mix3(up, -0.7, 0.35, -0.75); mix3(w.limp, a.s * 0.75, -0.55, -0.1); _t.set(x, y, z).sub(a.up.position); ik2(a.up, a.low, ...GA, _t, _pl.set(a.s * 0.9, -0.1, 0.6)); }
    m.stone.visible = wurf && this.state === 'angriff' && k < 1 && k > 0.2; if (m.stone.visible) m.stone.scale.setScalar(smooth(0.2, 0.5, k));
    for (const [n, L] of m.legs.entries()) { const f = (this.gait + n * 0.5) % 1, q = f < 0.6 ? 0.5 - f / 0.6 : -0.5 + (f - 0.6) / 0.4, u = f < 0.6 ? 0 : Math.sin((f - 0.6) / 0.4 * Math.PI) * 0.16 * w.go; this.foot(L, ...GLg, L.s * 0.31, 0.02, lx, lz, q * 0.8 * w.go, 0.05 + u, _pl.set(L.s * 0.3, 0, -1), n, near); }
  }
}

// ---------- Urwurz: seltener, riesiger Wurzling mit Wurzelring ----------
KEYS.wurzelring = KEYS.schwer;
class Urwurz extends Wurzling {
  constructor(mgr, x, z, i) { super(mgr, x, z, i, D.urwurz); this.scale = this.d.scale; this.imp.soft = 0.5; }
  build() { super.build(); const m = this.model; m.mat.color.set(0x9aa3a8); const moss = new THREE.MeshStandardMaterial({ color: 0x8e3b2c, roughness: 1, flatShading: true }); for (const [x, y, z, s] of [[0.25, 0.55, 0.02, 0.17], [-0.24, 0.56, 0.03, 0.19], [0, 0.58, 0.14, 0.2]]) { const o = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), moss); o.position.set(x, y, z); o.scale.y = 0.6; o.castShadow = true; m.chest.add(o); } for (const s of [1, -1]) { const o = new THREE.Mesh(root([[s * 0.1, 0.2, 0], [s * 0.34, 0.36, 0.05], [s * 0.42, 0.62, -0.04], [s * 0.32, 0.84, -0.1]], [0.055, 0.045, 0.03, 0.004], 6), moss); o.castShadow = true; m.head.add(o); } }
  land(A, knock) { return land(this, A, knock); }
  rest() { this.attack = null; this.set('umkreisen'); this.pause = rnd(...AI.attackPause); if (this.ring) this.ring.visible = false; }
  move(dx, dz, sp, dt, face = null, turn = 7) { super.move(dx, dz, sp, dt, face, Math.min(turn, this.d.turn)); }
  strike(dt, dx, dz, d, toT) { return this.attack.a.id === 'wurzelring' ? ringStrike(this, dt) : super.strike(dt, dx, dz, d, toT); }
  stagger() { if (this.ring) this.ring.visible = false; super.stagger(); }
  die(dir) { Beast.prototype.dropRing.call(this); super.die(dir); }
  free() { super.free(); Beast.prototype.dropRing.call(this); }
}
Object.assign(TYPES, { klippenkrabbe: Klippenkrabbe, fahlwolf: Fahlwolf, felsling: Felsling, urwurz: Urwurz });
export { Beast, Fahlwolf, drawRing, land };
