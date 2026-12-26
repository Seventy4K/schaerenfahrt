// Waffenwurf (Taste G, Touch-Knopf „Werfen“): Die Waffe fliegt dorthin, wohin man schaut, trifft oder verfehlt, fällt zu Boden und bleibt liegen. Derselbe Knopf holt sie am Seil (seil.js) wieder ein, wie bei einer Angel.
// Sie macht nur wenig Schaden und tötet nie. Ein getroffenes Tier wird gereizt, zeigt seine Lebensleiste und kommt heran, gekämpft wird danach im Nahkampf. Unter Tage geht das auch vom Ruderboot aus.
import * as THREE from 'three';
import W from '../data/weapons.json'; import { clamp, smooth } from '../core/noise.js'; import { itemModel } from './weapons.js'; import { Seil } from './seil.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _a = V(), _b = V(), _c = V(), _d = V(), D = W.wurf, UP = V(0, 1, 0), _q = new THREE.Quaternion(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Wurf {
  constructor(p) { this.p = p; this.phase = null; this.t = 0; this.k = 0; this.pos = V(); this.vel = V(); this.from = V(); this.turn = 0; this.model = null; this.zug = 0; this.seil = new Seil(); this.grip = V(); (this.group = new THREE.Group()).add(this.seil.mesh); p.ctx.scene.add(this.group); }
  get on() { return !!this.phase; }
  get ready() { const p = this.p, b = p.mode === 'boot'; return !this.on && (p.mode === 'land' || b && !!p.ctx.terrain?.clear) && !p.atk && !p.roll && !p.climb && !p.def.broken(p.t) && p.t - p.hurtT > 0.3 && p.t - p.eatT > 0.75 && !p.ctx.home?.placing && p.stamina >= D.cost * 0.5; }
  hand(o) { const p = this.p; p.m.root.updateMatrixWorld(true); return p.m.aR.hand.getWorldPosition(o); }
  start() {
    const p = this.p; this.phase = 'holen'; this.t = 0; this.k = 0; p.spend(D.cost); if (p.def.guard.up) p.def.guard.lower(p.t);
    if (p.mode === 'boot') { const a = p.m.axe; this.stowed = true; p.m.aR.hand.add(a); a.position.set(0, 0, 0); a.rotation.set(0, 0, 0); }
  }
  end() { // Waffe ist wieder da, auch wenn der Wurf abgebrochen wird (Sturz, Einsteigen, Wechsel nach oben)
    if (!this.on) return; const p = this.p; this.phase = null; this.seil.end(); this.model?.removeFromParent(); this.model = null; p.m.axe.visible = true; if (this.stowed) { this.stowed = false; const s = p.mode === 'boot' && p.ctx.boatView?.seat; if (s) p._stow(s); }
  }
  // Ziele: alles, was eine Klinge treffen kann, dazu die Rochen hoch oben
  targets() { const E = this.p.ctx.enemies; return [...(E?.list || []), ...(E?.luft?.seg || [])].filter(e => !e.dead && !e.gone); }
  mid(e, o) { return e.wide ? o.copy(e.pos) : o.set(e.pos.x, e.pos.y + (e.air === 'hang' ? 0.2 : 1), e.pos.z); }
  aim() { // Punkt unter dem Zielpunkt der Kamera, mit sanfter Hilfe zum nächsten Tier an der Blicklinie. Bewegte Ziele bekommen Vorhalt
    const p = this.p, cam = p.ctx.camera, touch = p.ctx.input?.touch, speed = D.speed, reach = D.range[p.wp.kind] || D.range.sonst; cam.getWorldDirection(_d); this.hand(this.from); let best = null, bs = touch ? D.assistTouch : D.assist;
    for (const e of this.targets()) { this.mid(e, _a); const far = _a.distanceTo(this.from); if (far > reach) continue; _b.copy(_a).sub(cam.position); const l = _b.length() || 1, off = Math.acos(clamp(_b.dot(_d) / l, -1, 1)) - Math.atan((e.wide || 0.7) / l); if (off < bs) { bs = off; best = e; } }
    let T; if (best) { this.mid(best, _a); T = _a.distanceTo(this.from) / speed; if (best.vel) { _a.addScaledVector(best.vel, T); T = _a.distanceTo(this.from) / speed; } } else { _a.copy(cam.position).addScaledVector(_d, reach + 8); T = _a.distanceTo(this.from) / speed; }
    T = Math.max(T, 0.08); this.vel.copy(_a).sub(this.from).divideScalar(T); this.vel.y += 0.5 * D.gravity * T; this.life = Math.max(0.3, reach / speed);
  }
  loose() {
    const p = this.p, c = p.ctx; this.aim(); this.phase = 'flug'; this.t = 0; this.turn = p.wp.long ? Math.PI / 2 : 0; this.dir = Math.atan2(-this.vel.x, -this.vel.z); this.pos.copy(this.from); this.kind = p.wp.kind; this.model = new THREE.Group(); const m = itemModel(p.wp.kind, p.wp.tier); m.position.y = p.wp.long ? -0.35 : -0.2; this.model.add(m); this.model.scale.setScalar(1.25); this.group.add(this.model); this.model.position.copy(this.pos); this.seil.start(this.pos, this.pos); p.m.axe.visible = false; p._sfx('schwung', { pitch: 0.8, weapon: p.wp.kind, tier: p.wp.tier });
  }
  hit(a, b) { // trifft das Stück von a nach b ein Tier?
    _c.copy(b).sub(a); const L = _c.lengthSq() || 1e-6; for (const e of this.targets()) { if (e.vis === false && !e.wide) continue; if (e.wide) { if (e.touches(a, b)) return e; continue; } this.mid(e, _b); const u = clamp(_d.copy(_b).sub(a).dot(_c) / L, 0, 1); _d.copy(a).addScaledVector(_c, u).sub(_b); if (Math.hypot(_d.x, _d.z) < 0.85 && Math.abs(_d.y) < 1.4) return e; } return null;
  }
  // Das Tier verliert ein wenig und kommt allein, der Rest der Gruppe bleibt ruhig
  lure(e) {
    const c = this.p.ctx, l = Math.hypot(this.vel.x, this.vel.z) || 1, dir = { x: this.vel.x / l, z: this.vel.z / l }; c.fx?.sparks(this.pos, { n: 10, speed: 4, flash: 0.6 }); c.fx?.hitstop(45); c.audio?.play('treffer', { pos: this.pos, vol: 0.8, weapon: this.kind }); const w = e.e || e, dmg = Math.min(D.damage * W.tiers[this.p.wp.tier - 1].damage, w.foe.hp - 1); w.barT = w.mgr.t;
    if (e.far || e.type === 'ankertoter' || e.l) return void (dmg > 0 && e.takeHit({ damage: dmg, posture: 0, ambush: 1, wurf: true, dir })); w.foe.hp -= Math.max(0, dmg); if (e.provoke) return e.provoke(); const t = e.mgr.t; e.hitT = e.combatT = t; e.imp?.hit(dir, e.heading, 0.6, 0); e.lureT = t + 9; if (e.air === 'hang') { e.nap = -1; e.notice = 1.2; return; } if (!e.aware && !e.attack) { e.set('verfolgen'); e.sfx('knurren'); }
  }
  get out() { return this.phase === 'fall' || this.phase === 'liegt'; }
  // Nach Treffer, Fehlwurf oder am Ende des Seils: senkrecht hinunter
  drop() { this.phase = 'fall'; this.t = 0; this.vel.multiplyScalar(-0.03); this.vel.y = 0; this.spin = 7; this.wet = false; this.line = this.pos.distanceTo(this.hand(_a)) + 1; }
  pull() { this.phase = 'zurueck'; this.t = 0; this.zug = 0; this.tug = false; this.force = 0; this.v0 = this.pos.distanceTo(this.p.pos); }
  floor = (x, z) => Math.max(this.p._ground(x, z), this.p._water(x, z));
  rope(dt) { // Das Seil hängt am Griffende, die Waffe zieht es beim Wurf aus der Hand und liegt beim Einholen an ihm
    const m = this.model, long = this.p.wp.long; m.updateMatrix(); this.grip.set(0, long ? -0.95 : -0.3, 0).applyMatrix4(m.matrix); const h = this.hand(_a), L = h.distanceTo(this.grip) || 1; this.slack = this.phase === 'flug' ? D.seil.slackOut : this.out ? clamp((this.line = Math.max(this.line, L)) / L - 1, D.seil.slackOut * 0.4, 0.2) : this.slack + (D.seil.slackPull + 0.004 * (1 - this.force) - this.slack) * (1 - Math.exp(-30 * dt)); this.seil.update(dt, h, this.grip, this.slack, this.floor, this.p.ctx.camera);
  }
  update(dt, I) {
    const p = this.p, c = p.ctx; if (!this.on) { if (I?.pressed?.has('KeyG') && this.ready) this.start(); else return; } if (p.mode !== 'land' && p.mode !== 'boot' && p.mode !== 'schwimmen') return this.end(); this.t += dt;
    if (this.phase === 'holen') { this.k = this.t / D.windup; if (p.mode === 'land') p.heading = wrap(p.heading + wrap(p.yaw - p.heading) * (1 - Math.exp(-22 * dt))); if (p.t - p.hurtT < 0.1) return this.end(); if (this.k >= 1) this.loose(); return; }
    if (this.phase === 'flug') this.k += dt / 0.2; const m = this.model, P = this.pos, long = p.wp.long;
    if (this.phase === 'flug') {
      _a.copy(P); this.vel.y -= D.gravity * dt; P.addScaledVector(this.vel, dt); this.turn += dt * 24; const e = this.hit(_a, P); if (e) { this.lure(e); return this.drop(); }
      const g = p._ground(P.x, P.z), w = p._water(P.x, P.z), air = c.terrain?.clear ? c.terrain.clear(P.x, P.y, P.z) : 9, q = P.y - g < 3 ? c.terrain?.collide?.(P.x, P.z, 0.05) : null; if (P.y < Math.max(g, w) || air < 0 || q && Math.hypot(q[0] - P.x, q[1] - P.z) > 0.02) { if (w <= g || P.y >= w) { c.fx?.dust(P, 4); c.fx?.sparks(P, { n: 6, speed: 3, flash: 0.4 }); p._sfx('hack', { pos: P, vol: 0.5 }); } P.copy(_a); return this.drop(); }
      if (this.t > this.life) return this.drop(); _b.copy(this.vel);
    } else if (this.out) { // fällt, taucht ein oder schlägt auf und bleibt liegen. Wer weitergeht, zieht sie am gestrafften Seil hinter sich her
      const g = p._ground(P.x, P.z) + 0.1, w = p._water(P.x, P.z), wet = w > g && P.y < w; _b.copy(P).sub(this.hand(_a)); const d = _b.length(), max = (D.range[this.kind] || D.range.sonst) + 6;
      if (d > max) { P.addScaledVector(_b, max / d - 1); if (P.y < g) P.y = g; }
      if (this.phase === 'fall') {
        if (wet && !this.wet) { this.wet = true; c.fx?.splash(_a.set(P.x, w, P.z), 10, 0.9); p._sfx('platsch', { pos: P, vol: 0.5 }); } this.vel.y -= D.fall * dt; if (wet) this.vel.multiplyScalar(Math.exp(-6 * dt)); P.addScaledVector(this.vel, dt); this.turn += this.spin * dt;
        if (P.y <= g) { P.y = g; const v = -this.vel.y; if (v > 5 && !wet) { this.vel.y = v * 0.22; this.vel.x *= 0.5; this.vel.z *= 0.5; this.spin *= -0.5; c.fx?.dust(P, 4); p._sfx('hack', { pos: P, vol: clamp(v / 26, 0.15, 0.6) }); } else this.phase = 'liegt'; } else if (this.t > 8) this.phase = 'liegt';
      } else if (P.y > g + 0.05) P.y = Math.max(g, P.y - 3 * dt);
      if (I?.pressed?.has('KeyG') || p.buf?.k === 'axt') { p.buf = null; return this.pull(); }
    } else { // eingeholt: Zug um Zug am Seil heran. Sie schleift über den Boden und kommt an die Oberfläche
      const h = this.hand(_a), d = P.distanceTo(h), T = this.t - D.hang; if (T >= 0) { if (!this.tug) { this.tug = true; p._sfx('schwung', { pitch: 1.1, vol: 0.5 }); } const n = Math.floor(this.zug); this.zug += dt / D.pull; if (Math.floor(this.zug) > n) p._sfx('schwung', { pitch: 1.2, vol: 0.35 }); }
      const s = Math.sin(Math.PI * (this.zug % 1)); this.force = T < 0 ? 0 : s * s; const v = T < 0 ? 0 : Math.max(D.back, this.v0 / D.backTime) * (0.45 + 1.1 * this.force); _b.copy(h).sub(P); if (T > 0 && d < v * dt + 0.35 || this.t > 3.5) { p._sfx('schwung', { pitch: 1.6, vol: 0.55 }); p.imp.hit({ x: Math.sin(p.yaw), z: Math.cos(p.yaw) }, p.heading, 0.25, 0.3); return this.end(); } _b.normalize(); P.addScaledVector(_b, v * dt); const g = p._ground(P.x, P.z), w = p._water(P.x, P.z), y = Math.max(g, w) + 0.08; if (P.y < y) { P.y = Math.max(g + 0.08, P.y + (y - P.y) * (1 - Math.exp(-14 * dt))); if ((this.skip = (this.skip || 0) - dt) < 0) { this.skip = 0.09; if (w > g) c.fx?.splash(P, 5, 0.5); else c.fx?.dust(P, 2); } }
    }
    if (this.phase === 'flug' && (this.tr = (this.tr || 0) + dt) > 0.03) { this.tr = 0; c.fx?.glow?.(P, p.wp.tier === 4 ? [0.3, 0.8, 0.9] : [0.5, 0.45, 0.35], 0.09, 0.22); }
    m.position.copy(P); m.quaternion.setFromUnitVectors(UP, _c.copy(_b).normalize()); if (!long || this.phase === 'fall') { if (this.phase === 'flug') this.dir = Math.atan2(-this.vel.x, -this.vel.z); m.rotation.set(0, this.dir, 0, 'YXZ'); m.rotateX(-this.turn); }
    if (this.phase === 'zurueck' || this.phase === 'liegt') { const lie = this.phase === 'liegt'; _d.copy(_b).normalize(); if (lie) _d.y = 0.04; else { _d.negate(); _d.x += Math.sin(this.t * 17) * 0.12; _d.y += Math.cos(this.t * 13) * 0.1; } m.quaternion.copy(this.back ||= m.quaternion.clone()).slerp(_q.setFromUnitVectors(UP, _d.normalize()), 1 - Math.exp(-14 * dt)); this.back.copy(m.quaternion); } else this.back = null;
    this.rope(dt);
  }
  // Haltung: Ausholen über die Schulter, Wurf, dann gehört der Arm wieder der Figur. a = Stelle im Überkopfschlag (0 bis 3)
  get stroke() { const k = this.k; return k < 1 ? 0.85 * smooth(0, 0.8, k) : Math.min(2, 0.85 + (k - 1) * 0.9); }
  get weight() { return !this.on ? 0 : this.k < 1 ? smooth(0, 0.35, this.k) : 1 - smooth(2.4, 4.2, this.k); }
  // Einholen: weit nach vorn greifen (0), bis an die Hüfte durchziehen (1), schnell nachgreifen
  get haul() { return this.phase === 'zurueck' ? smooth(0, 0.14, this.t) : 0; }
  get reach() { const u = this.zug % 1; return u < 0.7 ? smooth(0, 0.7, u) : 1 - smooth(0.7, 1, u); }
}
