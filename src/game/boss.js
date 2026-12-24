// Tjalvar, der Ankertote: Kampfablauf, Kampfplatz und Anzeige. Er schläft, bis alle drei Runensteine leuchten; dann lässt sich sein Anker ziehen.
// Figur in bossFigur.js, Klang in bossKlang.js, Werte in data/boss.json, Platzsuche in core/arena.js. Im Koop läuft er über den Gegnerabgleich (Kennung NID).
import * as THREE from 'three';
import data from '../data/boss.json';
import { attackPhase, sweepHit, wrapAngle } from '../core/combat.js';
import { clamp, lerp, smooth } from '../core/noise.js';
import { findArena, shipStones } from '../core/arena.js';
import { bake } from './player.js';
import { SHOT, TYPES, Wurzling } from './enemies.js';
import { Trail } from './fx.js';
import { HEART, Leib, SCALE, WUT, anchorGeometry, linkGeometry } from './bossFigur.js';
import { Trommeln, klang } from './bossKlang.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, D = data.foe, AR = data.arena, PO = data.posture, ATK = Object.fromEntries(D.attacks.map(a => [a.id, a]));
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), rnd = (a, b) => a + Math.random() * (b - a), hyp = Math.hypot, _a = V(), _b = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V(1, 1, 1);
export const NID = 5000001, TYP = 'ankertoter';
const ROT = [1, 0.07, 0.025], KALT = [0.35, 1, 0.92];
SHOT.boe = { geo: 'boe', core: 0xe9fffb, halo: 0x6ff0e2, trail: [0.4, 1, 0.92], bits: [0xbdf5ee, 0x7fd8cf] };

// Leuchtende Bänder auf dem Boden: Kreis, Welle oder Bahn
class Mal {
  constructor(ctx, n = 72) { this.ctx = ctx; this.n = n; const g = this.g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((n + 1) * 8), 4)); for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx);
    this.m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, toneMapped: false })); this.m.frustumCulled = false; this.m.renderOrder = 2; this.m.visible = false; ctx.scene.add(this.m); }
  put(i, x, z, c, k, up = 0.09) { this.g.attributes.position.setXYZ(i, x, this.ctx.terrain.groundAt(x, z) + up, z); this.g.attributes.color.setXYZW(i, ...c, Math.min(0.92, k)); }
  done() { this.g.attributes.position.needsUpdate = this.g.attributes.color.needsUpdate = true; this.m.visible = true; }
  ring(x, z, r0, r1, c, k0, k1, up) { for (let i = 0; i <= this.n; i++) { const a = i / this.n * TAU, s = Math.sin(a), o = Math.cos(a); this.put(i * 2, x + o * r0, z + s * r0, c, k0, up); this.put(i * 2 + 1, x + o * r1, z + s * r1, c, k1, up); } this.done(); }
  bahn(x, z, hx, hz, len, w, c, k) { for (let i = 0; i <= this.n; i++) { const u = i / this.n * len, e = k * (0.45 + 0.55 * (i / this.n)); this.put(i * 2, x + hx * u - hz * w, z + hz * u + hx * w, c, e); this.put(i * 2 + 1, x + hx * u + hz * w, z + hz * u - hx * w, c, e); } this.done(); }
  hide() { this.m.visible = false; }
  free() { this.ctx.scene.remove(this.m); this.g.dispose(); this.m.material.dispose(); }
}

class Tjalvar extends Wurzling {
  constructor(mgr, x, z, i) {
    super(mgr, x, z, i, { ...D, hp: mgr.ctx.boss?.hpMax || D.hp }); this.scale = 1; this.dry = true; this.debris = [0x685a49, 0x8f8169, 0x39434a]; this.foe.posture.d = { decayTime: PO.decay }; this.state = 'bemerkt'; this.pause = 0.6; this.waves = []; this.atkSeq = 0; this.wut = 0; this.recentPerfect = -9;
  }
  get arena() { return this.ctx.boss.arena; }
  get zwei() { return this.foe.hp <= this.d.hp * this.d.phase2; }
  get tempo() { return this.wut ? this.d.tempo2 : 1; }
  build() {
    const c = this.ctx, m = this.model = {}; m.leib = new Leib(c.scene, this.mgr.halo); m.root = m.leib.root; m.bar = { visible: false }; m.trail = new Trail(c.scene, 0x9fe9e2, 44, 0.6); m.ziel = new Mal(c, 56); m.welle = [new Mal(c, 96), new Mal(c, 96)];
    m.fly = new THREE.Mesh(anchorGeometry(), m.leib.mat); m.fly.scale.setScalar(SCALE); m.fly.castShadow = true; m.fly.visible = false; m.fly.frustumCulled = false; m.kette = new THREE.InstancedMesh(linkGeometry(), m.leib.mat, 46); m.kette.count = 0; m.kette.frustumCulled = false; m.kette.castShadow = true; c.scene.add(m.fly, m.kette);
  }
  free() { const m = this.model; if (!m) return; m.leib.free(this.ctx.scene); this.ctx.scene.remove(m.trail.mesh, m.fly, m.kette); m.trail.g.dispose(); m.trail.mesh.material.dispose(); m.kette.dispose(); for (const x of [m.ziel, ...m.welle]) x.free(); this.model = null; this.vis = false; }
  show(v) { super.show(v); const m = this.model; if (m && !v) { m.trail.mesh.visible = m.fly.visible = m.kette.visible = false; for (const x of [m.ziel, ...m.welle]) x.hide(); } }
  drawBar() {}
  cue(A) { if (A.class === 'ruf') klang(this.ctx, 'ruf', this.pos, 1.3); else if (A.id === 'sprung' || A.id === 'kette') klang(this.ctx, A.id, this.pos); else if (A.class !== 'leicht' || A.id === 'pendel1' || A.id === 'stoss' || A.id === 'wirbel1') this.sfx('cue_' + A.class, { vol: 1.25, pitch: 0.75 }); }

  takeHit(hit) {
    if (this.dead || this.state === 'bemerkt' || this.state === 'wandern' || this.state === 'heimkehr') return null;
    const vx = this.vel.x, vz = this.vel.z, roar = this.attack?.a.class === 'ruf'; this.flinchT = this.mgr.t; // schwerer Körper: zuckt nicht, lässt sich nicht schieben
    const r = super.takeHit(this.far ? { ...hit, ambush: 1 } : { ...hit, damage: hit.damage * (roar ? 0.25 : 1), posture: Math.min(40, (hit.posture || 0) * PO.hit), ambush: 1 }); // im Koop rechnet der Besitzer
    this.vel.x = lerp(vx, this.vel.x, 0.12); this.vel.z = lerp(vz, this.vel.z, 0.12); return r;
  }
  stagger() { super.stagger(); this.waves.length = 0; klang(this.ctx, 'brechen', this.pos); this.ctx.fx?.text('Haltung gebrochen!', _b.set(this.pos.x, this.pos.y + 3.5, this.pos.z), { color: '#ffd873', size: 1.4, life: 1.5 }); this.ctx.fx?.shake(0.7); }
  parried(r) {
    const k = this.attack, A = k?.a, perfect = !!r.foeStagger; this.recoilT = this.mgr.t; const hx = -Math.sin(this.heading), hz = -Math.cos(this.heading); this.vel.x -= hx * (perfect ? 2.6 : 1.2); this.vel.z -= hz * (perfect ? 2.6 : 1.2);
    if (this.foe.addPosture((perfect ? PO.perfekt : PO.pariert) * (A?.class === 'schwer' ? 1.3 : 1), this.mgr.t)) { this.stagger(); return true; } if (k) k.done = true; return false; // eine Kombo läuft weiter: Schlag für Schlag parieren
  }
  land(A, knock = 1, from = this.pos) { // Treffer an der eigenen Figur auflösen
    const r = this.ctx.player.damage(A.damage, { class: A.class, from, attacker: this, knock }); if (r && (r.result === 'perfekt' || r.result === 'pariert')) { if (this.far) { this.mgr.net.parried(this, r); this.recoilT = this.mgr.t; } else this.parried(r); } return r;
  }
  die(dir) {
    if (this.dead) return; this.dead = true; this.attack = null; this.waves.length = 0; this.set('tot'); const c = this.ctx; c.fx?.hitstop(160); c.fx?.shake(1); klang(c, 'ende', this.pos, 1.2); klang(c, 'brechen', this.pos); c.boss.win(this);
  }

  // ---------- Entscheiden ----------
  think(dt) {
    const c = this.ctx, B = c.boss, T = this.mgr.target(this), P = this.pos, t = this.mgr.t, C = this.arena, dx = T.pos.x - P.x, dz = T.pos.z - P.z, d = hyp(dx, dz) || 1e-3, toT = Math.atan2(-dx, -dz), all = [c.player, ...(this.mgr.net?.figures() || [])], live = all.some(q => q.mode === 'land' && hyp(q.pos.x - C.x, q.pos.z - C.z) < AR.leash), ok = T.mode === 'land' && hyp(T.pos.x - C.x, T.pos.z - C.z) < AR.leash; this.st += dt; this.foe.update(dt); this.combatT = t;
    if (this.state === 'bemerkt') { this.move(0, 0, 0, dt, toT, 3); if (this.st > D.rise) { this.set('verfolgen'); this.pause = 0.5; } return; }
    if (this.foe.staggered(t)) { if (this.state !== 'taumeln') this.set('taumeln'); this.move(0, 0, 0, dt); return; } if (this.state === 'taumeln') { this.set('umkreisen'); this.pause = this.wantRoar ? 0 : 0.45; }
    if (this.state === 'wandern') this.set('heimkehr'); this.lost = live ? 0 : (this.lost || 0) + dt; if (this.lost > 2.5 && this.state !== 'angriff' && this.state !== 'heimkehr') this.set('heimkehr');
    if (this.state === 'heimkehr') { this.attack = null; const x = C.x - P.x, z = C.z - P.z; if (live && this.st > 1 && hyp(x, z) > 2) { this.set('verfolgen'); return; } if (hyp(x, z) > 1.6 && this.st < 9) this.move(x, z, D.speed, dt); else { this.move(0, 0, 0, dt); B.retire(); } return; }
    if (this.state === 'angriff') return this.strike(dt, dx, dz, d, toT); if (!ok) { this.move(C.x - P.x, C.z - P.z, hyp(P.x - C.x, P.z - C.z) > 3 ? 2 : 0, dt, toT); return; }
    if (this.zwei && !this.wut) return this.go('ruf'); this.pause -= dt;
    const far = d > D.circle + 1.2, out = hyp(P.x - C.x, P.z - C.z) > AR.radius && hyp(T.pos.x - C.x, T.pos.z - C.z) > AR.radius + 2; if (far && !out) { if (this.state !== 'verfolgen') this.set('verfolgen'); this.move(dx, dz, d > 8 ? D.rush : D.speed, dt, toT, 5); } else { if (this.state !== 'umkreisen') this.set('umkreisen'); if (Math.random() < dt * 0.4) this.orbit *= -1; const q = clamp((d - D.circle + 0.4) * 0.8, -0.8, 1), s = this.orbit * 0.55, ux = dx / d, uz = dz / d; this.move(ux * q - uz * s, uz * q + ux * s, 1.7, dt, toT, 5); }
    if (this.pause <= 0) { const A = this.pick2(d); if (A) this.go(A.id); }
  }
  pick2(d) {
    const L = D.attacks.filter(a => a.weight && (a.phase || 1) <= (this.wut ? 2 : 1) && d >= a.near && d <= a.far && (a.class !== 'projektil' || this.seesT())), w = a => a.weight * (a === this.last ? 0.2 : a === this.last2 ? 0.6 : 1) * (this.wut && a.id === 'pendel1' ? 0.6 : 1); let s = L.reduce((n, a) => n + w(a), 0) * Math.random(); for (const a of L) if ((s -= w(a)) <= 0) { this.last2 = this.last; return this.last = a; } return null;
  }
  seesT() { const T = (this.T || this.ctx.player).pos, P = this.pos; for (let i = 1; i < 6; i++) { const u = i / 6; if (this.mgr.ground(lerp(P.x, T.x, u), lerp(P.z, T.z, u)) > lerp(P.y, T.y, u) + 1.5) return false; } return true; }
  go(id) { const A = ATK[id], a = this.d.attacks.find(q => q.id === id) || A; this.attack = { a, t: 0, p: 0, done: false, left: a.shots || 0 }; this.set('angriff'); this.cue(a); }
  rest() { const r = this.wut ? D.ruhe2 : D.ruhe; this.attack = null; this.set('umkreisen'); this.pause = rnd(...r); if (Math.random() < 0.5) this.orbit *= -1; }
  move(dx, dz, sp, dt, face = null, turn = 7) {
    super.move(dx, dz, sp, dt, face, Math.min(turn, D.turn)); if (this.far) return; const T = this.ctx.player, C = this.arena, P = this.pos, r = hyp(P.x - C.x, P.z - C.z), m = AR.radius + 3; if (r > m) { P.x = C.x + (P.x - C.x) / r * m; P.z = C.z + (P.z - C.z) / r * m; }
    this.shove(T);
  }
  shove(T) { if (!T || T.mode !== 'land' || T.iframes || this.leapY > 0.4) return; const x = T.pos.x - this.pos.x, z = T.pos.z - this.pos.z, d = hyp(x, z), b = D.body; if (d < b && d > 1e-4) { const c = this.ctx.terrain?.collide?.(this.pos.x + x / d * b, this.pos.z + z / d * b, 0.35); if (c) { T.pos.x = lerp(T.pos.x, c[0], 0.5); T.pos.z = lerp(T.pos.z, c[1], 0.5); } } }

  // ---------- Angriffe ----------
  strike(dt, dx, dz, d, toT) {
    const k = this.attack, A = k.a, fx = this.ctx.fx, T = this.ctx.player, P = this.pos, before = k.t; k.t += dt * this.tempo; const [ph, u] = attackPhase(A, k.t), hx = -Math.sin(this.heading), hz = -Math.cos(this.heading), p0 = (before - A.startup) / A.active, p1 = (k.t - A.startup) / A.active, near = clamp(1.5 - d / 14, 0, 1), on = T && T.mode === 'land'; let sp = 0, face = ph === 'startup' && u < 0.86 ? toT : this.heading;
    switch (A.id) {
      case 'ruf': if (u > 0.45 && !k.snd && ph === 'startup') { k.snd = true; this.wut = 1; fx?.shake(0.9); this.ctx.boss.storm(this); for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; fx?.dust(_a.set(P.x + Math.cos(a) * 2, P.y + 0.2, P.z + Math.sin(a) * 2), 2, { size: 0.5, speed: 3 }); } } if (k.snd && on && d < 7 && ph === 'startup') { T.vel.x += dx / d * 26 * dt; T.vel.z += dz / d * 26 * dt; } break;
      case 'sprung': this.leap(k, A, ph, u, p0, p1, dt, on); break;
      case 'kette': this.chain(k, A, ph, u, p1, dt, hx, hz, on); if (ph === 'startup' && u > 0.72) face = this.heading; break;
      case 'boeen': if (this.far) break; if (k.t >= A.startup + A.active * 0.5 && !k.fired) { k.fired = true; k.left--; this.blow(A); } if (k.fired && k.left > 0 && k.t >= A.startup + A.active) { k.fired = false; k.t = A.startup + A.active * 1.5 - A.rhythm; } if (ph !== 'recovery') face = toT; break;
      case 'flut': case 'beben2': if (p1 >= 0.6 && !k.snd) { k.snd = true; this.slam(P.x + hx * 1.2, P.z + hz * 1.2, near, 1.3); this.waves.push({ x: P.x, z: P.z, r: 1.2, a: A, hit: false }); } break;
      default: {
        if (ph === 'startup' && u > 0.55 && d > 2.6 && A.lunge) sp = A.lunge; if (ph === 'active' && d > 2) sp = (A.lunge || 0) * 0.8; if (p1 >= -0.35 && !k.snd) { k.snd = true; klang(this.ctx, 'hieb', P, A.class === 'schwer' ? 1.2 : 0.9); }
        if (A.slam && p1 >= 0.85 && !k.dust) { k.dust = true; this.slam(P.x + hx * 3.4, P.z + hz * 3.4, near, 0.9); }
        if (p1 > 0 && p0 < 1 && !k.done && on && Math.abs(T.pos.y - P.y) < 2.2 && sweepHit(P.x, P.z, this.heading, A.arc, p0, p1, A.range, T.pos.x, T.pos.z, 0.34)) { k.done = true; const r = this.land(A, A.class === 'schwer' ? 1.6 : 1.1); if (r?.result === 'ausgewichen') k.done = false; }
      }
    }
    if (this.attack !== k) return; if (A.id !== 'sprung' || ph !== 'active') this.move(hx, hz, sp, dt, face, ph === 'startup' ? 5 : 1.5); if (this.far) { if (ph === 'ende') this.attack = null; return; }
    if (A.next && k.t > A.startup + A.active + A.link && (d < A.range + 3 || k.done)) return this.go(A.next); if (A.next2 && this.wut && k.t > A.startup + A.active + 0.35) return this.go(A.next2); if (ph === 'ende') this.rest();
  }
  slam(x, z, near, s) { const fx = this.ctx.fx, y = this.mgr.ground(x, z); klang(this.ctx, 'aufschlag', this.pos, 0.6 + 0.4 * s); fx?.shake(0.8 * near * s); _a.set(x, y + 0.1, z); fx?.dust(_a, 12, { size: 0.45, speed: 2.4 }); fx?.splinters(_a, { n: 12, color: 0x5b5a50, color2: 0x7c7a6c, speed: 5 * s, size: 1.5 }); fx?.sparks(_a, { n: 10, speed: 6, flash: 0.8 }); }
  landing() { // Ziel des Sprungs: wo die Figur gleich steht, nie weit außerhalb des Steinschiffs
    const T = this.T || this.ctx.player, C = this.arena, x = T.pos.x + clamp(T.vel?.x || 0, -5, 5) * 0.35, z = T.pos.z + clamp(T.vel?.z || 0, -5, 5) * 0.35, r = hyp(x - C.x, z - C.z), m = AR.radius + 2.5, q = r > m ? m / r : 1, X = C.x + (x - C.x) * q, Z = C.z + (z - C.z) * q; return [X, Z];
  }
  // Zusatzzahl für den Koop: Landepunkt relativ zum Kampfplatz, gerastert
  get extra() { const k = this.attack, C = this.arena; return k?.tx === undefined ? 0 : (Math.round((k.tx - C.x + 64) * 8) * 1024 + Math.round((k.tz - C.z + 64) * 8)); }
  leap(k, A, ph, u, p0, p1, dt, on) {
    const P = this.pos, T = this.ctx.player, fx = this.ctx.fx, C = this.arena; if (this.far && k.tx === undefined && this.net?.extra) { const e = this.net.extra; k.tx = Math.floor(e / 1024) / 8 - 64 + C.x; k.tz = (e % 1024) / 8 - 64 + C.z; k.sx = P.x; k.sz = P.z; }
    if (!this.far && ph === 'startup' && u > 0.72 && k.tx === undefined) { [k.tx, k.tz] = this.landing(); k.sx = P.x; k.sz = P.z; const d = hyp(k.tx - P.x, k.tz - P.z); if (d > 1.6) { k.tx -= (k.tx - P.x) / d * 1.3; k.tz -= (k.tz - P.z) / d * 1.3; } }
    if (k.tx !== undefined && p1 < 1) this.markLeap = { x: k.tx, z: k.tz, r: A.radius, u: clamp((k.t - A.startup * 0.72) / (A.startup * 0.28 + A.active), 0, 1) };
    if (ph === 'active' && k.tx !== undefined) { if (!k.jump) { k.jump = true; klang(this.ctx, 'hieb', P, 1.1); fx?.dust(P, 10, { size: 0.4 }); k.sx = P.x; k.sz = P.z; } if (!this.far) { const e = u * u * (3 - 2 * u) * 0.5 + u * 0.5; P.x = lerp(k.sx, k.tx, e); P.z = lerp(k.sz, k.tz, e); P.y = this.mgr.ground(P.x, P.z); this.vel.x = this.vel.z = 0; } this.leapY = Math.sin(u * Math.PI) * 3.1; }
    if (p1 >= 1 && !k.snd) { k.snd = true; this.leapY = 0; this.markLeap = null; const X = k.tx ?? P.x, Z = k.tz ?? P.z, d = hyp(T.pos.x - X, T.pos.z - Z); this.slam(X, Z, clamp(1.6 - d / 13, 0, 1), 1.2); if (on && d < A.radius && Math.abs(T.pos.y - this.mgr.ground(X, Z)) < 2.6) this.land(A, 1.7, d > 0.4 ? { x: X, z: Z } : P); }
  }
  chain(k, A, ph, u, p1, dt, hx, hz, on) {
    const P = this.pos, T = this.ctx.player; if (ph === 'startup') { if (u > 0.3) this.bahn = smooth(0.3, 0.72, u); return; } if (!k.snd) { k.snd = true; klang(this.ctx, 'wurf', P); this.ctx.fx?.shake(0.25); } this.bahn = 0; const rec = (k.t - A.startup - A.active) / 0.5; this.reach = p1 < 1 ? p1 * A.range : A.range * (1 - smooth(0.25, 1, rec)); if (this.reach < 0.3) this.reach = 0;
    if (!on) { k.pull = 0; return; } const x = T.pos.x - P.x, z = T.pos.z - P.z, f = x * hx + z * hz, s = Math.abs(x * hz - z * hx);
    if (p1 <= 1.1 && !k.done && f > 0.8 && f < this.reach + 0.9 && s < A.width + 0.3 && Math.abs(T.pos.y - P.y) < 2.4) { k.done = true; const r = this.land(A, 0.1); if (r?.result === 'ausgewichen') k.done = false; else if (r && (r.result === 'treffer' || r.result === 'bruch')) k.pull = 0.55; else if (r) k.gone = true; }
    if (k.pull > 0) { k.pull -= dt; const d = hyp(x, z); if (d > 2.6) { const v = Math.min(d - 2.6, 21 * dt), c = this.ctx.terrain?.collide?.(T.pos.x - x / d * v, T.pos.z - z / d * v, 0.35) || [T.pos.x, T.pos.z]; T.pos.x = c[0]; T.pos.z = c[1]; T.vel.x = T.vel.z = 0; } else k.pull = 0; }
  }
  blow(A) { // Windböen: parierbar, fliegen zu ihm zurück
    const s = this.mgr.shots.find(s => !s.on), T = this.T || this.ctx.player; if (!s) return; const hx = -Math.sin(this.heading), hz = -Math.cos(this.heading); s.m.position.set(this.pos.x + hx * 1.5, this.pos.y + 2, this.pos.z + hz * 1.5); const l = s.m.position.distanceTo(T.pos) / A.speed * 0.45; s.dir.set(T.pos.x + (T.vel?.x || 0) * l, T.pos.y + 1.15, T.pos.z + (T.vel?.z || 0) * l).sub(s.m.position).normalize(); this.mgr.launch(s, this, A); this.mgr.net?.shot(this, s, this.d.attacks.indexOf(A));
  }
  follow(dt) { super.follow(dt); if (!this.dead) { this.shove(this.ctx.player); if (this.zwei && this.attack?.a.phase === 2) this.wut = 1; } }

  // ---------- Bild ----------
  animate(dt) {
    const m = this.model, mt = this.mgr.t, c = this.ctx, fx = c.fx, P = this.pos; if (!m) return; const L = m.leib, k = this.attack, A = this.state === 'angriff' && k ? k.a : null; if (this.dead) this.st += dt;
    let ap = -1; if (A) { const [p, u] = attackPhase(A, k.t); ap = p === 'startup' ? u : p === 'active' ? 1 + u : p === 'recovery' ? 2 + u : 3; if (k.anim === undefined) { k.anim = 1; L.begin(A.id); if (A.id !== 'sprung') this.leapY = 0; } } else if (this.state !== 'angriff') this.leapY = 0;
    const red = A && (A.class === 'unblockbar') && ap < 2 ? smooth(0, 0.3, ap) * (0.75 + 0.25 * Math.sin(mt * 26)) : 0, hot = A && ap < 1 ? smooth(0, 0.6, ap) : 0, rise = this.state === 'bemerkt' ? smooth(0.1, D.rise - 0.5, this.st) : 1, rg = mt - this.recoilT;
    if (rise < 1) { if (Math.random() < dt * 30) { const a = rnd(0, TAU), r = rnd(0.4, 1.6); fx?.dust(_a.set(P.x + Math.cos(a) * r, P.y, P.z + Math.sin(a) * r), 2, { size: 0.4, speed: 1.6 }); } if (Math.random() < dt * 9) fx?.splinters(_a.set(P.x + rnd(-1, 1), P.y + 0.1, P.z + rnd(-1, 1)), { n: 3, color: 0x4b4335, color2: 0x6d6350, speed: 4 }); fx?.shake(0.22); }
    L.lift = this.leapY || 0; L.pose(dt, { pos: P, heading: this.heading, speed: A ? Math.min(this.speed, 5) : this.speed, vel: this.vel, k: ap, staggered: this.foe.staggered(mt), recoil: rg < 0.45 ? (rg < 0.05 ? rg / 0.05 : 1 - smooth(0.12, 0.45, rg)) : 0, flash: clamp(1 - (mt - this.hitT) / 0.13, 0, 1), rise, dead: this.dead ? clamp(this.st / 3.4, 0, 1) : 0, wut: this.wut, hot, red, t: mt, ground: (x, z) => this.mgr.ground(x, z), step: () => { this.sfx('stampf', { vol: 0.3 }); fx?.shake(clamp(0.24 - this.cd * 0.012, 0, 0.2)); fx?.dust(P, 3, { size: 0.3 }); } });
    const swing = A && !this.dead && ap >= 0.93 && ap <= 2.05 && !['kette', 'boeen', 'ruf'].includes(A.id); m.trail.mesh.material.uniforms.c.value.setRGB(...(red ? [1, 0.25, 0.1] : this.wut ? [1, 0.62, 0.35] : [0.68, 0.95, 0.92])); this.spur(dt, swing, L);
    if (!A && !this.dead && this.speed > 0.8 && rise === 1 && Math.random() < dt * 12) { _a.copy(L.tip); _a.y = this.mgr.ground(_a.x, _a.z); fx?.dust(_a, 1, { size: 0.2 }); if (Math.random() < 0.25) fx?.sparks(_a, { n: 2, speed: 2, flash: 0 }); } // Anker schleift
    // Bodenzeichen
    const Z = this.markLeap; if (Z && A?.id === 'sprung') m.ziel.ring(Z.x, Z.z, Math.max(0.05, Z.r * Z.u - 0.55), Z.r * (0.35 + 0.65 * Z.u), ROT, 0.05, 0.5 + 0.7 * Z.u); else if (A?.id === 'kette' && this.bahn > 0) m.ziel.bahn(P.x - Math.sin(this.heading), P.z - Math.cos(this.heading), -Math.sin(this.heading), -Math.cos(this.heading), A.range * this.bahn, A.width * 0.8, ROT, 0.3 + 0.35 * red); else if ((A?.id === 'flut' || A?.id === 'beben2') && ap < 1) m.ziel.ring(P.x, P.z, 0.9 + 1.4 * (1 - ap), 1.3 + 1.7 * (1 - ap), ROT, 0.05, 0.9 * ap); else m.ziel.hide(); if (A?.id !== 'sprung') this.markLeap = null;
    this.runWaves(dt); const R = A?.id === 'kette' && ap >= 1 ? this.reach || 0 : 0, hx = -Math.sin(this.heading), hz = -Math.cos(this.heading); m.fly.visible = R > 0; L.ankerMesh.visible = !(R > 0); m.kette.visible = R > 0;
    if (R > 0) { L.arms[0].hand.getWorldPosition(_b); const tx = P.x + hx * (R + 0.4), tz = P.z + hz * (R + 0.4), ty = Math.max(this.mgr.ground(tx, tz) + 0.55, P.y + 0.9), n = m.kette.instanceMatrix.count; m.fly.position.set(tx - hx * 1.6, ty, tz - hz * 1.6); m.fly.quaternion.setFromUnitVectors(_a.set(0, 1, 0), _s.set(hx, 0, hz)); const ex = m.fly.position.x - hx * 1.04, ez = m.fly.position.z - hz * 1.04, N = Math.min(n, Math.ceil(hyp(ex - _b.x, ez - _b.z) / 0.3)); for (let i = 0; i < N; i++) { const u = (i + 0.5) / N; _a.set(lerp(_b.x, ex, u), lerp(_b.y, ty, u) - Math.sin(u * Math.PI) * 0.25 * (1 + Math.sin(mt * 30 + i) * 0.1), lerp(_b.z, ez, u)); _q.setFromEuler(_E.set(Math.PI / 2, i % 2 ? Math.PI / 2 : 0, 0)); _q.premultiply(_q2.setFromAxisAngle(_Y, this.heading)); m.kette.setMatrixAt(i, _m.compose(_a, _q, _s.setScalar(1.5))); } m.kette.count = N; m.kette.instanceMatrix.needsUpdate = true; }
    if (this.dead) this.dissolve(dt);
  }
  spur(dt, on, L) { // Klingenspur mit Zwischenlagen, sonst wird der schnelle Bogen eckig
    const m = this.model, S = this.sp ||= { on: false, a: V(), b: V(), c: V(), x: V(), y: V() }, c = S.c.set(this.pos.x, this.pos.y + 1.7 + (this.leapY || 0), this.pos.z), mid = (o, p, q, u) => { const lp = p.distanceTo(c), lq = q.distanceTo(c); o.lerpVectors(p, q, u).sub(c).setLength(lerp(lp, lq, u)).add(c); return o; };
    if (on && S.on) for (let i = 1; i < 4; i++) m.trail.update(dt / 4, true, mid(S.x, S.a, L.tipIn, i / 4), mid(S.y, S.b, L.tip, i / 4)); m.trail.update(dt, on, L.tipIn, L.tip); S.on = on; S.a.copy(L.tipIn); S.b.copy(L.tip);
  }
  runWaves(dt) {
    const m = this.model, T = this.ctx.player, fx = this.ctx.fx; for (let i = this.waves.length - 1; i >= 0; i--) { const w = this.waves[i], W = w.a.wave, r0 = w.r; w.r += W.speed * dt; if (w.r > W.max) { this.waves.splice(i, 1); continue; }
      const d = hyp(T.pos.x - w.x, T.pos.z - w.z); if (!w.hit && T.mode === 'land' && d > r0 - 0.7 && d < w.r + 0.3 && Math.abs(T.pos.y - this.mgr.ground(w.x, w.z)) < 3.5) { if (T.pos.y - this.mgr.ground(T.pos.x, T.pos.z) > 0.3) { w.hit = true; fx?.text('Übersprungen!', _a.set(T.pos.x, T.pos.y + 2.1, T.pos.z), { color: '#c9e08a' }); } else { const r = this.land(w.a, 1.4, { x: w.x, z: w.z }); if (r && r.result !== 'ausgewichen') w.hit = true; } if (this.dead || !this.waves.length) break; }
      for (let q = 0; q < 3; q++) { const a = rnd(0, TAU), x = w.x + Math.cos(a) * w.r, z = w.z + Math.sin(a) * w.r; fx?.dust(_a.set(x, this.mgr.ground(x, z), z), 1, { size: 0.35, speed: 1.4 }); } }
    m.welle.forEach((M, i) => { const w = this.waves[i]; if (!w) return M.hide(); const f = 1 - smooth(w.a.wave.max * 0.7, w.a.wave.max, w.r); M.ring(w.x, w.z, Math.max(0, w.r - 1.5), w.r, ROT, 0, 1.5 * f, 0.14 + 0.5 * f); });
  }
  dissolve(dt) { // zerfällt von oben zu Treibholz und freiem Wind
    const m = this.model, u = clamp(this.st / 3.4, 0, 1), fx = this.ctx.fx, P = this.pos; m.kette.visible = m.fly.visible = false; const q = smooth(0.35, 1, u); m.root.scale.set(SCALE * (1 - q * 0.25), SCALE * Math.max(0.02, 1 - q), SCALE * (1 - q * 0.25));
    if (u > 0.15 && u < 0.97) { if (Math.random() < dt * 26) fx?.splinters(_a.set(P.x + rnd(-0.7, 0.7), P.y + rnd(0.3, 2.6 * (1 - q) + 0.4), P.z + rnd(-0.7, 0.7)), { n: 4, color: this.debris[0], color2: this.debris[1], size: 1.8, speed: 3 }); if (Math.random() < dt * 22) fx?.glow(_a.set(P.x + rnd(-0.8, 0.8), P.y + rnd(0.6, 2.8), P.z + rnd(-0.8, 0.8)), KALT, 0.22, 0.7); } if (u >= 1) this.show(false);
  }
}
const _E = new THREE.Euler(), _q2 = new THREE.Quaternion(), _Y = V(0, 1, 0);
TYPES[TYP] = Tjalvar;

// ---------- Kampfplatz, Ablauf und Anzeige ----------
export class Boss {
  constructor(ctx, saved) {
    this.ctx = ctx; this.won = false; this.hpMax = D.hp; this.busy = 0; this.quiet = 0; this.dark = 0; this.lootT = 0; this.musik = new Trommeln(ctx); this.zoom = null; const w = ctx.world, E = ctx.enemies; this.arena = w.arena = findArena(w, ctx.home?.sites || []); if (!this.arena) return; const A = this.arena;
    const g = new THREE.IcosahedronGeometry(0.42, 1); E.shotGeo.boe = g;
    for (const o of ctx.terrain.objs) if (hyp(o.x - A.x, o.z - A.z) < AR.clear && !o.gone) ctx.terrain.remove(o); for (const s of E.spawns) if (hyp(s.x - A.x, s.z - A.z) < 48) s.dead = true;
    this.stones = shipStones(A).filter(s => w.heightAt(s.x, s.z) > 0.2); this.build(); const T = ctx.terrain, base = T.collide.bind(T); T.collide = (x, z, rad) => { const q = base(x, z, rad); if (hyp(q[0] - A.x, q[1] - A.z) > AR.long + 4) return q; for (const s of this.stones) { const dx = q[0] - s.x, dz = q[1] - s.z, m = (s.stem ? 0.75 : 0.5) + rad, d = hyp(dx, dz) || 1e-3; if (d < m) { q[0] = s.x + dx / d * m; q[1] = s.z + dz / d * m; } } if (!this.foe) { const dx = q[0] - A.x, dz = q[1] - A.z, m = 0.4 + rad, d = hyp(dx, dz) || 1e-3; if (d < m) { q[0] = A.x + dx / d * m; q[1] = A.z + dz / d * m; } } return q; };
    this.el = document.getElementById('boss'); if (this.el) this.el.hidden = true; if (saved?.w) this.win(null, true);
  }
  get foe() { return this.ctx.enemies.list.find(e => e.type === TYP && !e.dead) || null; }
  get awake() { return this.ctx.terrain.runes.every(r => r.active); }
  build() {
    const c = this.ctx, A = this.arena, w = c.world, grp = this.group = new THREE.Group(), stone = (x, y, z) => y > 0.6 && Math.sin(x * 9 + z * 7 + y * 3) > 0.35 ? 0x5f7a42 : Math.sin(x * 5 + y * 4) + Math.sin(z * 7) > 0.4 ? 0x7d807c : 0x63686a, parts = [], gl = []; c.scene.add(grp);
    this.stones.forEach((s, n) => { const y = w.heightAt(s.x, s.z), H = s.h + 0.9, wd = s.stem ? 0.72 : 0.48 + 0.1 * Math.sin(n * 3.1), g = new THREE.CylinderGeometry(wd * 0.5, wd, H, 7, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const Y = p.getY(i), q = Math.sin(p.getX(i) * 6 + n * 5 + Y * 3) * 0.07; p.setXYZ(i, p.getX(i) * (1 + q) + (Y / H + 0.5) * 0.18 * Math.sin(n * 1.9), Y + (Y > H * 0.49 ? p.getX(i) * 0.45 : 0), p.getZ(i) * (0.62 + q)); } const rot = [0, s.a, 0.05 * Math.sin(n * 2.7)]; parts.push([g, stone, [s.x - A.x, y - A.y + H / 2 - 0.9, s.z - A.z], rot]);
      const ix = -Math.sin(s.a), iz = -Math.cos(s.a), th = wd * 0.62 * 0.86; for (let i = 0; i < 3; i++) { const Y = y - A.y + s.h * (0.42 + i * 0.16), q = 1 - i * 0.12, o = [s.x - A.x + ix * th * q, Y, s.z - A.z + iz * th * q]; gl.push([new THREE.BoxGeometry(0.035, s.h * 0.12, 0.1), 0xffffff, o, [0, s.a, (n + i) % 3 === 0 ? 0.7 : (n + i) % 3 === 1 ? -0.7 : 0]], [new THREE.BoxGeometry(0.03, s.h * 0.07, 0.1), 0xffffff, [o[0], Y + 0.03, o[2]], [0, s.a, i % 2 ? 1.5 : -0.5]]); } });
    const sm = new THREE.Mesh(bake(parts, 0.09), new THREE.MeshLambertMaterial({ vertexColors: true })); sm.castShadow = sm.receiveShadow = true; this.glyph = new THREE.MeshBasicMaterial({ color: 0x223a3a, toneMapped: false }); const gm = new THREE.Mesh(bake(gl, 0), this.glyph); grp.position.set(A.x, A.y, A.z); grp.add(sm, gm);
    this.anker = new THREE.Mesh(anchorGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })); this.anker.castShadow = true; this.anker.scale.setScalar(SCALE); this.anker.rotation.set(Math.PI + 0.16, 0.6, 0.12); this.anker.position.y = 1.55; grp.add(this.anker); // steckt mit den Flunken im Boden
    this.hm = new THREE.SpriteMaterial({ map: c.enemies.halo, color: HEART, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }); const h = new THREE.Sprite(this.hm); h.position.y = 1.6; h.scale.setScalar(4.5); grp.add(h);
    this.kreis = new Mal(c, 120); this.rune = c.terrain.runes[0]; if (this.rune?.beam) { this.bm = this.rune.bm.clone(); this.bm.uniforms.uT = this.rune.bm.uniforms.uT; this.beam = new THREE.Mesh(this.rune.beam.geometry, this.bm); this.beam.scale.set(2.4, 150, 2.4); this.beam.renderOrder = 5; this.beam.visible = false; this.beam.frustumCulled = false; grp.add(this.beam); }
    const near = o => o.traverse(q => { q.frustumCulled = q !== this.beam; }); near(grp);
  }

  // ---------- Ablauf ----------
  interact(x, z) {
    const A = this.arena; if (!A || this.foe || this.busy > 0 || this.quiet > 0 || hyp(x - A.x, z - A.z) > 2.7) return null; const n = this.ctx.terrain.runes.filter(r => r.active).length, all = this.ctx.terrain.runes.length;
    if (n < all) return { label: `Der Anker sitzt fest. Noch ${all - n === 1 ? 'ein Runenstein schläft' : `${all - n} Runensteine schlafen`}`, act: null }; return { label: this.won ? 'Tjalvar noch einmal herausfordern' : 'Den Anker aus dem Boden ziehen', act: () => this.start() };
  }
  start() {
    const c = this.ctx, A = this.arena, p = c.player, n = 1 + (c.enemies.net?.figures() || []).filter(f => hyp(f.pos.x - A.x, f.pos.z - A.z) < 80).length; this.hpMax = Math.round(D.hp * (1 + data.coopHp * (n - 1))); c.enemies.net?.op('boss', [1, this.hpMax]); const l = hyp(p.pos.x - A.x, p.pos.z - A.z) || 1, bx = A.x - (p.pos.x - A.x) / l * 2.6, bz = A.z - (p.pos.z - A.z) / l * 2.6, e = c.enemies.spawn(bx, bz, TYP); e.nid = NID; e.home = { x: A.x, z: A.z }; e.heading = Math.atan2(-(p.pos.x - bx), -(p.pos.z - bz)); this.begin();
  }
  begin() { const c = this.ctx, A = this.arena; this.busy = 0; this.loot = false; klang(c, 'erheben', { x: A.x, y: A.y + 1, z: A.z }, 1.3); if (this.near(70)) c.toast?.('Tjalvar, der Ankertote, erhebt sich.', 3); }
  near(r) { const p = this.ctx.player.pos, A = this.arena; return !!A && hyp(p.x - A.x, p.z - A.z) < r; }
  storm(e) { const c = this.ctx; c.audio?.play('donner', { vol: 1, near: 1 }); if (c.sky) c.sky.flash = 1; this.blitz = 0.45; if (this.near(70)) c.toast?.('Der Wind reißt sich los!', 2.5); }
  retire(tell = true) { const E = this.ctx.enemies; if (tell) E.net?.op('boss', [0, 0]); this.quiet = 2.5; this.busy = 0; this.clear(); if (this.near(90) && this.ctx.player.mode !== 'tot') this.ctx.toast?.('Tjalvar sinkt zurück unter seinen Anker.', 4); }
  clear() { const E = this.ctx.enemies; for (let i = E.list.length - 1; i >= 0; i--) if (E.list[i].type === TYP && !E.list[i].dead) { E.list[i].free(); E.list.splice(i, 1); } }
  win(e, still = false) {
    const c = this.ctx, A = this.arena, first = !this.won; if (!A) return; this.busy = 0; if (first) { this.won = true; c.player.maxHp += data.reward.life; if (!still) c.player.hp = c.player.maxHp; } if (still || this.loot) return; this.loot = true; if (e && !e.far) c.enemies.net?.op('boss', [2, 0]); this.lootT = 3.3; this.finale = 1;
    c.toast?.(first ? `Tjalvar ist gefallen, der Heimwind ist frei! Dein Leben wächst um ${data.reward.life}, und auf See gibt es für dich keine Flaute mehr.` : 'Tjalvar ist wieder gefallen.', 9); this.onWin?.();
  }
  act(a, name) { // Nachricht eines Mitspielers
    if (!this.arena) return; if (a[0] === 1) { this.hpMax = clamp(a[1], D.hp, D.hp * 5); this.quiet = 0; if (!this.foe) { this.begin(); this.busy = 6; } } else if (a[0] === 2) { const f = this.foe; if (f) f.die({ x: 0, z: 0 }); else this.win(null); } else { this.retire(false); }
  }
  save() { return { w: this.won ? 1 : 0, m: this.hpMax }; }
  load(s) { if (!s) return; if (s.w && !this.won) { if (this.foe) this.foe.die({ x: 0, z: 0 }); else this.win(null, true); } if (Number.isFinite(s.m) && !this.foe) this.hpMax = clamp(s.m, D.hp, D.hp * 5); }
  goal() { // Zielzeile, sobald alle Runensteine leuchten
    const p = this.ctx.player.pos, A = this.arena; if (!A) return 'Alle Runensteine erweckt'; if (this.foe && this.near(60)) return ''; if (this.won) return 'Der Heimwind ist frei'; const d = Math.round(hyp(p.x - A.x, p.z - A.z)); return d > 25 ? `Folge dem Licht zum Steinschiff: ${d} m` : 'Zieh den Anker in der Mitte des Steinschiffs';
  }
  get marker() { return this.arena && this.awake ? { x: this.arena.x, z: this.arena.z, active: this.won } : null; }
  wind(o) { if (!this.won) return o; const k = 1 + data.reward.tailwind * clamp((data.reward.calm - o.speed) / 4, 0, 1); o.x *= k; o.z *= k; o.speed *= k; return o; } // Heimwind: füllt flaue Winde auf, Sturm bleibt wie er ist

  update(dt) {
    const c = this.ctx, A = this.arena; if (!A) return; if (this.quiet > 0) { this.quiet -= dt; if (this.foe) this.clear(); } const e = this.foe, P = c.player, d = hyp(P.pos.x - A.x, P.pos.z - A.z), fight = !!e && d < 60; if (this.busy > 0 && (this.busy -= dt) <= 0) this.busy = d > 110 && c.enemies.net ? 6 : 0; if (this.finale > 0) this.finale = Math.max(0, this.finale - dt * 0.12);
    const wut = fight && e.wut, awake = this.awake; this.dark = damp(this.dark, wut ? 0.95 : fight ? 0.55 : 0, wut ? 2 : 0.7, dt); if (c.sky && this.dark > 0.01) c.sky.stormBoost = Math.max(c.sky.stormBoost, this.dark);
    if (this.blitz > 0) { this.blitz -= dt; if (c.sky) c.sky.flash = Math.max(0, this.blitz > 0.3 || this.blitz < 0.18 && this.blitz > 0.1 ? 1 : 0.15); }
    if (this.lootT > 0 && (this.lootT -= dt) <= 0) c.loot?.drop?.(TYP, 4, A.x, A.z, { sure: true });
    this.musik.update(fight && e.state !== 'bemerkt' ? (wut ? 2 : 1) : 0); // Trommeln erst, wenn er steht
    if (fight) { if (this.zoom === null) this.zoom = P.dist; if (P.dist < 5.4) P.dist = Math.min(5.4, P.dist + dt * 1.2); } else if (this.zoom !== null) { P.dist = this.zoom; this.zoom = null; }
    this.group.visible = d < (c.wind.clear > 0.1 ? 950 : 420); const t = c.time ?? 0; if (this.group.visible) {
      const glow = awake ? 1 : 0.14, warm = this.won && !e ? 1 : 0, r = wut ? 1.5 : lerp(0.3, 1.25, warm), g = wut ? 0.35 : lerp(1.05, 0.72, warm), b = wut ? 0.12 : lerp(0.98, 0.3, warm), q = glow * (0.72 + 0.28 * Math.sin(t * (fight ? 4 : 1.4))) * (1 + this.dark * 0.5); this.glyph.color.setRGB(r * q, g * q, b * q);
      this.anker.visible = !e || (e.state === 'bemerkt' && e.st < 1.1); this.hm.opacity = !e && awake && !warm ? 0.32 + 0.12 * Math.sin(t * 2) : 0; if (this.beam) { this.beam.visible = awake && !e; this.bm.uniforms.uC.value.setRGB(warm ? 1 : 0.35, warm ? 0.72 : 0.95, warm ? 0.32 : 0.9); this.bm.uniforms.uA.value = warm ? 0.3 : 0.75; this.bm.uniforms.uD.value.copy(this.rune.bm.uniforms.uD.value); }
      if (fight) { const k = 0.35 + 0.12 * Math.sin(t * 3); this.kreis.ring(A.x, A.z, AR.radius + 2.6, AR.radius + 3, wut ? ROT : KALT, 0, k); this.wehen(dt, wut); } else this.kreis.hide(); }
    this.hud(dt, fight || (c.enemies.list.some(q => q.type === TYP && q.dead && q.st < 1.6)) ? e : null);
  }
  wehen(dt, wut) { // Wind kreist um das Steinschiff
    const A = this.arena, fx = this.ctx.fx; if (!fx?.soft || Math.random() > dt * (wut ? 45 : 20)) return; const a = rnd(0, TAU), r = rnd(6, AR.radius + 3), x = A.x + Math.cos(a) * r, z = A.z + Math.sin(a) * r, v = (wut ? 11 : 6) * (0.6 + r / 20); fx.soft.add(x, this.ctx.terrain.groundAt(x, z) + rnd(0.3, 4), z, -Math.sin(a) * v, rnd(0, 0.8), Math.cos(a) * v, rnd(0.6, 1.2), 0.02, 0, 0.055, 0.86, 0.95, 0.95, 0.45, 0, 0.2, 0);
  }
  hud(dt, e) {
    const el = this.el; if (!el) return; if (el.hidden === !!e) { el.hidden = !e; document.body.classList.toggle('bossfight', !!e); if (e) { this.shown = 1; el.querySelector('span').textContent = D.name; } } if (!e) return; const v = clamp(e.foe.hp / e.d.hp, 0, 1), st = e.foe.staggered(e.mgr.t); this.shown = v > this.shown ? v : e.mgr.t - e.hitT > 0.7 ? damp(this.shown, v, 6, dt) : this.shown; const [a, b, h] = this.bars ||= [...el.querySelectorAll('b')]; a.style.transform = `scaleX(${this.shown})`; b.style.transform = `scaleX(${v})`; h.style.transform = `scaleX(${st ? 1 : e.foe.posture.share})`; el.classList.toggle('offen', st);
  }
}
