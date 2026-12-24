// Klingen haben Widerstand: Trifft ein Schlag Fels, Mauer, Baum oder Stamm, federt die Waffe sichtbar zurück. Dauer, Schaden und Abbruchregeln des Schlags ändern sich dadurch nicht (die Uhr k.t läuft weiter).
import * as THREE from 'three';
import data from '../data/physics.json';
import { clamp, smooth } from '../core/noise.js';
import { NP } from './rigmath.js';
const C = data.clash, _p = new THREE.Vector3(), _t = [0, 0, 0], STEIN = { color: 0x8f918b, color2: 0x6b6f6f };
// Zurückfedern einer Schlagkurve: vom Kontaktpunkt c ein Stück rückwärts, dann ohne Umweg in die Endhaltung
export class Rebound {
  constructor() { this.t = 9; this.ref = null; this.U = new Float32Array(NP); }
  start(ref, ak, power = 1) { this.t = 0; this.ref = ref; this.c = clamp(ak, 1.02, 2); this.amp = C.back * power; }
  step(dt, ref) { this.t += dt; if (ref && ref !== this.ref) this.t = 9; }
  sample(out, ak, curve, mix) { if (this.t > 0.6) return curve(out, ak); const k = Math.max(0, this.t - C.stick); curve(out, Math.max(0.78, this.c - this.amp * (1 - Math.exp(-k / C.snap)))); return mix(out, curve(this.U, 3), smooth(C.hold, C.settle, this.t)); }
}
export class Clash {
  constructor(ctx) { this.ctx = ctx; this.back = new Rebound(); }
  // Steckt der Punkt in etwas Hartem? 'fels', 'holz' oder null
  solid(p, chop) {
    const T = this.ctx.terrain; if (!T?.around) return null; for (const o of T.around(p.x, p.z, 4)) {
      if (!o.r) continue; const dx = p.x - o.x, dz = p.z - o.z; if (o.type === 'fels') { const c = Math.cos(o.rot), s = Math.sin(o.rot), x = (dx * c - dz * s) / (1.12 * o.s), y = (p.y - o.y0 - 0.25 * o.s) / (0.78 * o.s), z = (dx * s + dz * c) / (0.95 * o.s); if (x * x + y * y + z * z < 0.92) return 'fels'; continue; }
      const tree = !!T.logs?.kinds[o.type]; if ((tree && chop) || p.y < o.y || p.y > o.y + 4 * o.s) continue; const r = tree ? Math.min(o.r, 0.3 * o.s) + 0.03 : o.r * 0.95; if (dx * dx + dz * dz < r * r) return tree ? 'holz' : 'fels';
    }
    for (const o of T.runes || []) if (Math.hypot(p.x - o.x, p.z - o.z) < 0.55 && p.y < o.y + 2.6) return 'fels';
    const log = T.logs?.at(p); if (log) { this.log = log; return 'stamm'; }
    if (T.structures) { const q = T.structures.collide(p.x, p.z, 0.02); if ((q[0] !== p.x || q[1] !== p.z) && p.y < this.ctx.world.heightAt(p.x, p.z) + 2.4) return 'holz'; } return null;
  }
  // Je Bild im aktiven Teil des Schlags: a innen, b Spitze der Klinge
  blade(P, a, b) {
    const k = P.atk, A = P.wp; if (!k || k.clash || k.hit.size || P.akT < 1 || P.akT > 2) return; if ((this.ctx.enemies?.list || []).some(e => !e.dead && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < A.range + 0.8)) return; // Im Kampf stört kein Fels den Schlag
    for (const u of [1, 0.66, 0.33, 0]) { _p.lerpVectors(a, b, u); const m = this.solid(_p, !!A.chop); if (m) return this.ring(P, k, m, _p); }
    if (!k.dirt && this.ctx.terrain?.groundAt && b.y < this.ctx.terrain.groundAt(b.x, b.z) - 0.02) { k.dirt = true; this.ctx.fx?.dust(b, 4, { size: 0.12 }); }
  }
  ring(P, k, m, p) {
    const fx = this.ctx.fx, A = P.wp, hx = -Math.sin(P.heading), hz = -Math.cos(P.heading), heavy = A.kind === 'keule' ? 1.35 : A.kind === 'messer' ? 0.7 : 1; k.clash = true; p.set(p.x - hx * 0.28, p.y + 0.12, p.z - hz * 0.28); /* vor die Oberfläche */ const at = { x: p.x, y: p.y, z: p.z };
    if (m === 'fels') { fx?.sparks(p, { n: 9 + 3 * A.tier, speed: 5, flash: 0.7 }); fx?.splinters(p, { n: 4, size: 0.5, ...STEIN }); this.ctx.audio?.play('klirr', { pos: at, pitch: A.pitch / heavy, tier: A.tier }); } else { fx?.splinters(p, { n: m === 'stamm' && A.chop ? 8 : 4, color2: 0xe0c08a }); this.ctx.audio?.play('hack', { pos: at, pitch: m === 'stamm' && A.chop ? 1 : 1.25 }); }
    if (m === 'stamm') this.log.shove(at, hx, hz, C.log * heavy); fx?.hitstop(m === 'fels' ? 45 : 35); fx?.shake(0.16 * heavy); this.recoil(P, k, m === 'fels' ? 1 : 0.6, heavy);
  }
  recoil(P, k, power, heavy = 1) { this.back.start(k, P.akT, power); const s = clamp((P.wp.arcs[k.i][1] - P.wp.arcs[k.i][0]) / 140, -1, 1); P.imp.hit({ x: Math.sin(P.heading), z: Math.cos(P.heading) }, P.heading, C.body * power * heavy, s); }
  foe(P, e) { if (!P.atk || P.atk.clash || !(e.rang || e.bau === 'fels')) return; e.rang = false; P.atk.clash = true; this.recoil(P, P.atk, 0.8); } // Panzer und Gestein: Der Treffer zählt, die Waffe prallt trotzdem ab
}
