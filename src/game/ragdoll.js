// Körper mit Gewicht: Aus den Gelenken einer Figur wird beim Tod ein System starrer Körper (core/rigid.js). Es übernimmt die letzte Haltung und fällt von da an nur noch nach Physik.
// Jede Körperform braucht nur eine Knochenliste (BAU). Ein Eintrag: {g: Gelenk, to: Nummer des Partners oder -1, lim: Anschlag, at?: Gelenkpunkt}
import * as THREE from 'three';
import data from '../data/physics.json';
import { Rigid } from '../core/rigid.js';
import { Cloth } from '../core/cloth.js';
import { clamp } from '../core/noise.js';
const D = data.ragdoll, V = () => new THREE.Vector3(), _v = V(), _s = V(), _p = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _w = new THREE.Matrix4();
const box = (x0, x1, y, z) => ({ box: [[x0, x1], [-y, y], [-z, z]] }), KNIE = box(-2.5, 0.05, 0.12, 0.12), cone = (x, y, z, max) => ({ cone: [x, y, z], max });
const zwei = (L, r, up, low) => L.forEach(l => { const s = Math.sign(l.up.position.x) || 1; r.push({ g: l.up, to: up(l), lim: low(s) }, { g: l.low, to: r.length, lim: KNIE }); });
export const BAU = {
  mensch(m) { const r = [{ g: m.pelvis, to: -1 }, { g: m.chest, to: 0, lim: box(-0.95, 0.5, 0.5, 0.45) }, { g: m.head, to: 1, lim: box(-0.7, 0.75, 0.9, 0.5) }]; zwei(m.arms || [m.aR, m.aL], r, () => 1, s => cone(s * 0.55, -0.7, -0.45, 1.65)); zwei(m.legs || [m.lR, m.lL], r, () => 0, s => cone(s * 0.2, -1, -0.45, 0.95)); return r; },
  krabbe(m) { const r = [{ g: m.body, to: -1 }]; zwei(m.legs, r, () => 0, s => cone(s, -0.1, 0, 1.0)); zwei(m.arms, r, () => 0, s => cone(s * 0.6, -0.4, -0.8, 1.1)); return r; },
  wolf(m) { const r = [{ g: m.hip, to: -1 }, { g: m.chest, to: 0, lim: box(-0.6, 0.6, 0.6, 0.4), mid: true }, { g: m.head, to: 1, lim: box(-0.9, 0.9, 0.8, 0.5) }, { g: m.tail, to: 0, lim: box(-1.1, 0.6, 0.9, 0.5) }]; for (const l of m.legs) r.push({ g: l.up, to: l.h ? 0 : 1, lim: cone(l.s * 0.3, -1, 0, 1.5) }, { g: l.low, to: r.length, lim: l.h ? box(-2.2, 0.1, 0.1, 0.1) : box(-0.1, 2.2, 0.1, 0.1) }); return r; },
  fels(m) { return [m.hip, m.chest, m.head, ...m.arms.flatMap(a => [a.up, a.low]), ...m.legs.flatMap(a => [a.up, a.low])].map(g => ({ g, to: -1 })); }, // Gestein hält ohne Leben nicht zusammen
};
const _set = new Set();
function hull(g, stop) { // Eckpunkte aller Netze am Knochen, im Knochenraum (Maßstab der Figur eingerechnet)
  const lo = [9, 9, 9], hi = [-9, -9, -9], P = []; _w.copy(g.matrixWorld).invert(); _s.setFromMatrixScale(g.matrixWorld);
  const go = o => { if (o !== g && stop.has(o)) return; if (o.isMesh && o.visible && !o.isSprite && o.geometry?.attributes.position && !o.userData.stoff) { const a = o.geometry.attributes.position; _m.multiplyMatrices(_w, o.matrixWorld); for (let i = 0; i < a.count; i += Math.max(1, (a.count / 160) | 0)) { _v.fromBufferAttribute(a, i).applyMatrix4(_m).multiply(_s); P.push([_v.x, _v.y, _v.z]); for (let k = 0; k < 3; k++) { const x = _v.getComponent(k); lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); } } } for (const c of o.children) go(c); }; go(g);
  if (!P.length) return null; const c = lo.map((x, k) => (x + hi[k]) / 2), h = lo.map((x, k) => Math.max(0.03, (hi[k] - x) / 2)), pts = []; // Berührpunkte: äußerste Ecken in 14 Richtungen
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]]) { let b = null, bd = -9; for (const p of P) { const e = (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1] + (p[2] - c[2]) * d[2]; if (e > bd) { bd = e; b = p; } } const q = b.map((x, k) => (x - c[k]) * 0.92); if (!pts.some(x => Math.hypot(x[0] - q[0], x[1] - q[1], x[2] - q[2]) < 0.04)) pts.push(q); }
  return { c, h, pts };
}
export class Ragdoll {
  // o: {vel, dir, kick, at (Höhe des Treffers), mass (Dichte im Wasser), loose: [Gegenstände]}
  constructor(ctx, root, bau, o = {}) {
    this.ctx = ctx; this.root = root; this.t = 0; root.updateMatrixWorld(true); const T = ctx.terrain, E = { ground: (x, z) => T?.groundAt?.(x, z) ?? ctx.world?.heightAt?.(x, z) ?? 0, wall: T?.collide ? (x, z, r) => T.collide(x, z, r) : null, water: o.water }; this.R = new Rigid(E, D); this.R.density = o.density ?? 0.85;
    const list = [...bau, ...(o.loose || []).map(g => ({ g, to: -1, loose: true }))]; _set.clear(); for (const e of list) _set.add(e.g); let M = 0; const H = list.map(e => { const h = hull(e.g, _set) || { c: [0, 0, 0], h: [0.05, 0.05, 0.05], pts: [[0, 0, 0]] }; h.m = Math.pow(8 * h.h[0] * h.h[1] * h.h[2], 0.8); if (!e.loose) M += h.m; return h; });
    this.B = list.map((e, i) => { const h = H[i]; e.g.matrixWorld.decompose(_p, _q, _s); const keep = { p: e.g.position.clone(), q: e.g.quaternion.clone() }; _v.fromArray(h.c).applyQuaternion(_q).add(_p); const b = this.R.body(_v.toArray(), _q.toArray(), h.h, Math.max(h.m / M, 0.035) * 60, h.pts); return { g: e.g, b, c: h.c, s: _s.x, keep, o: _p.clone(), loose: e.loose }; });
    list.forEach((e, i) => { if (e.to < 0) return; const b = this.B[i], at = b.o.clone(); if (e.mid) at.add(this.B[e.to].o).multiplyScalar(0.5); this.R.joint(this.B[e.to].b, b.b, at.toArray(), e.lim); }); this.R.collide();
    const roll = (o.topple || 0) * (o.side ? Math.sign(o.side) : Math.random() < 0.5 ? -1 : 1), hx = Math.sin(root.rotation.y) * roll, hz = Math.cos(root.rotation.y) * roll; const v = o.vel || { x: 0, z: 0 }, d = o.dir || { x: 0, z: 0 }, big = o.kick || 0; for (const { b } of this.B) { b.v[0] = clamp(v.x, -7, 7); b.v[1] = v.y || 0; b.v[2] = clamp(v.z, -7, 7); for (let k = 0; k < 3; k++) b.w[k] = (Math.random() - 0.5) * 1.2; b.w[0] += hx; b.w[2] += hz; }
    if (big && (d.x || d.z)) { const y = o.at ?? 1.1, s = this.B.filter(b => !b.loose).map(q => ({ b: q.b, w: Math.exp(-(((q.b.p[1] - root.position.y - y) / 0.35) ** 2)) * q.b.m })), W = s.reduce((a, q) => a + q.w, 0) || 1, side = o.side || 0; for (const { b, w } of s) { const J = Math.min(60 * big * w / W, b.m * 5.5); this.R.impulse(b, [b.p[0] - d.x * b.h[2], b.p[1] + b.h[1] * 0.3, b.p[2] - d.z * b.h[2]], d.x * J + d.z * side * J * 0.45, J * D.lift, d.z * J - d.x * side * J * 0.45); } }
  }
  get pos() { return this.B[0].b.p; }
  step(dt, movers) {
    this.t += dt; if (this.sinking) { this.sinking += dt; for (const { b } of this.B) b.p[1] -= dt * 0.32; this.write(); return; }
    this.R.step(dt, movers); if (!this.R.asleep) this.write(); this.thud = Math.max(0, (this.thud || 0) - dt); if (!this.thud) { let h = 0, w = null; for (const [b, v] of this.R.hits) if (b.m * v > h) { h = b.m * v; w = b; } if (h > 14) { this.thud = 0.13; const k = clamp(h / 70, 0.15, 0.9); this.ctx.audio?.play('landung', { pos: _p.fromArray(w.p), vol: k }); this.ctx.fx?.dust(_p.setY(w.gy + 0.05), 2 + k * 6 | 0, { size: 0.14 + 0.14 * k }); } }
  }
  write() { for (const { g, b, c, s } of this.B) { _q.fromArray(b.q); _v.fromArray(c).applyQuaternion(_q); _p.fromArray(b.p).sub(_v); _w.compose(_p, _q, _s.setScalar(s)); _m.copy(g.parent.matrixWorld).invert().multiply(_w).decompose(g.position, g.quaternion, _s); g.updateMatrix(); g.matrixWorld.copy(_w); } }
  free() { for (const { g, keep } of this.B) { g.position.copy(keep.p); g.quaternion.copy(keep.q); } } // Gelenke zurück an ihren Platz
}
export const stay = ctx => ctx.quality === 'niedrig' ? D.stayLow : D.stay, crowd = ctx => ctx.quality === 'niedrig' ? D.maxLow : D.max, SINK = D.sink;
const _mv = [{ x: 0, y: 0, z: 0, r: 0.34, h: 1.7 }];
export function movers(ctx) { const p = ctx.player; if (!p || p.mode !== 'land') return null; const m = _mv[0]; m.x = p.pos.x; m.y = p.pos.y; m.z = p.pos.z; return _mv; }

// ---------------------------------------------------------------- Treffer als Stoß: Hüfte, Brust und Kopf hängen an gedämpften Federn und schwingen je nach Richtung und Wucht aus
const I = data.impact;
export class Impact {
  constructor(soft = 1) { this.soft = soft; this.x = new Float32Array(8); this.v = new Float32Array(8); this.live = false; } // 0-1 Hüfte Nick/Roll, 2-4 Brust Nick/Dreh/Roll, 5-7 Kopf
  hit(dir, heading, power, side = 0) {
    const c = Math.cos(heading), s = Math.sin(heading), x = dir.x * c - dir.z * s, z = dir.x * s + dir.z * c, P = I.power * power * this.soft, v = this.v; this.live = true; // x = nach rechts, z = nach hinten
    v[0] += z * P * 0.35; v[1] -= x * P * 0.35; v[2] += z * P; v[3] -= side * 0.9 * P; v[4] -= x * P; v[5] -= z * P * 1.5; v[6] += side * P * 0.9; v[7] += x * P * 1.2; // Der Kopf bleibt erst zurück und peitscht nach
  }
  step(dt) {
    if (!this.live || !(dt > 0)) return this.live; let e = 0; const n = Math.ceil(dt / 0.009), h = dt / n; for (let k = 0; k < 8; k++) { const [w, z] = k < 2 ? I.hip : k < 5 ? I.chest : I.head; for (let i = 0; i < n; i++) { this.v[k] += (-w * w * this.x[k] - 2 * z * w * this.v[k]) * h; this.x[k] += this.v[k] * h; } this.x[k] = clamp(this.x[k], -I.limit, I.limit); e = Math.max(e, Math.abs(this.x[k]), Math.abs(this.v[k]) * 0.05); } if (e < 0.002) { this.live = false; this.x.fill(0); this.v.fill(0); } return true;
  }
  pose(o) { if (!this.live) return; const x = this.x; o[3] += x[0]; o[5] += x[1]; o[2] += x[0] * 0.25; o[0] -= x[1] * 0.25; o[1] -= Math.abs(x[2]) * 0.05; o[6] += x[2]; o[7] += x[3]; o[8] += x[4]; o[9] += x[5]; o[10] += x[6]; } // für Posenreihen (Mensch, Wurzling)
  joints(hip, chest, head) { if (!this.live) return; const x = this.x; if (hip) { hip.rotation.x += x[0]; hip.rotation.z += x[1]; } if (chest) { chest.rotation.x += x[2]; chest.rotation.y += x[3] * 0.7; chest.rotation.z += x[4]; } if (head) { head.rotation.x += x[5]; head.rotation.z += x[7]; } }
}

// ---------------------------------------------------------------- Umhang aus Stoff
const K = data.cloth, CAPS = Array.from({ length: 7 }, () => new Float32Array(7)), BACK = new Float32Array(6), WIND = [0, 0];
export class Cape {
  constructor(m) { this.m = m; const { CW: W, CH: H } = m, u = i => i / (W - 1) * 2 - 1; m.cape.userData.stoff = true; this.top = Array.from({ length: W }, (_, i) => V().set(u(i) * 0.225, 0.41 + 0.02 * (1 - u(i) ** 2), 0.165 + m.dick - 0.17 * u(i) ** 2)); this.pins = new Float32Array(W * 3); this.C = new Cloth(W, H, (i, j) => { const v = j / (H - 1); return [u(i) * (0.23 + 0.13 * v) * (j ? K.slack : 1), -0.96 * v, 0]; }, K); this.inv = new THREE.Matrix4(); }
  reset() { this.C.fresh = true; }
  step(dt, ctx, ground, seat) { // nach dem Setzen aller Gelenke; seat: Höhe der Sitzfläche oder null; der Saum hängt dahinter bis auf den Bootsboden
    const m = this.m, C = this.C, W = m.CW, H = m.CH, M = m.chest.matrixWorld, P = this.pins; m.root.updateWorldMatrix(true, true); this.top.forEach((t, i) => _v.copy(t).applyMatrix4(M).toArray(P, i * 3));
    const far = Math.hypot(P[0] - C.pin[0], P[1] - C.pin[1], P[2] - C.pin[2]) > 1.6; if (C.fresh || far) C.place((i, j, p, a) => { const v = j / (H - 1), u = i / (W - 1) * 2 - 1; _v.copy(this.top[i]); _v.x = u * (0.225 + 0.12 * v); _v.y -= 0.93 * v; _v.z += 0.05 + 0.1 * v; _v.applyMatrix4(M).toArray(p, a); });
    const cap = (k, a, ax, ay, az, b, bx, by, bz, r) => { const c = CAPS[k]; _v.set(ax, ay, az).applyMatrix4(a.matrixWorld).toArray(c, 0); _v.set(bx, by, bz).applyMatrix4(b.matrixWorld).toArray(c, 3); c[6] = r + m.dick * 0.6; };
    cap(0, m.chest, 0.07, 0.04, 0, m.chest, 0.09, 0.34, 0.01, 0.16); cap(1, m.chest, -0.07, 0.04, 0, m.chest, -0.09, 0.34, 0.01, 0.16); cap(2, m.pelvis, 0, -0.26, 0.015, m.pelvis, 0, 0.06, 0.01, 0.235); cap(3, m.lL.up, 0, -0.08, 0, m.lL.low, 0, 0, 0, 0.115); cap(4, m.lR.up, 0, -0.08, 0, m.lR.low, 0, 0, 0, 0.115); cap(5, m.lL.low, 0, 0, 0, m.lL.foot, 0, 0, 0, 0.09); cap(6, m.lR.low, 0, 0, 0, m.lR.foot, 0, 0, 0, 0.09);
    _v.set(0, 0.2, 0.05).applyMatrix4(M).toArray(BACK, 0); _v.set(0, 0, 1).transformDirection(M).toArray(BACK, 3); const w = ctx.wind, s = (w?.speed ?? 4) * K.wind; WIND[0] = Math.cos(w?.dir ?? 0) * s; WIND[1] = Math.sin(w?.dir ?? 0) * s;
    C.step(dt, P, { caps: CAPS, back: BACK, wind: WIND, fall: K.fall * clamp((M.elements[5] - 0.45) / 0.35, 0, 1), sub: ctx.quality === 'niedrig' ? K.substepsLow : K.substeps, ground: seat == null ? ground : () => seat - 0.36 }); const A = m.cape.geometry.attributes.position, p = C.p; this.inv.copy(M).invert(); for (let i = 0; i < W * H; i++) { _v.fromArray(p, i * 3).applyMatrix4(this.inv); A.setXYZ(i, _v.x, _v.y, _v.z); } A.needsUpdate = true;
  }
}
