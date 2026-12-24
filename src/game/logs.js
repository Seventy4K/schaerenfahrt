// Gefällte Bäume (ctx.terrain.logs): kippen um die Schnittkante wie ein Stab, reißen dann ab und fallen, rollen, lehnen oder treiben als Stamm (core/timber.js). Rein sichtbar, jeder Mitspieler rechnet für sich.
import * as THREE from 'three';
import data from '../data/physics.json';
import { CM, Log } from '../core/timber.js';
import { clamp, lerp, rng } from '../core/noise.js';
import { movers } from './ragdoll.js';
const T = data.timber, D = data.ragdoll, CUT = 0.5, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), _v = V(), _w = V(), _q = Q(), _t = Q(), UP = new THREE.Vector3(0, 1, 0), hex = s => { const c = new THREE.Color(s); return [c.r, c.g, c.b]; }, WOOD = hex('#c9a26b'), RING = hex('#9a7444');
// Je Baumart im Modellmaß: Höhe des Stamms, Radius unten und oben, Rinde, Dicke der Krone und ab welchem Anteil sie beginnt, Laubfarbe, Aststümpfe. lean(r) wiederholt die Neigung aus dem Baumodell
const ART = {
  fichte: { top: 8.4, r: [0.26, 0.07], bark: ['#5a4231', '#6d5340'], soft: 0.75, crown: 0.12, leaf: [0.16, 0.3, 0.18], twigs: 13 },
  birke: { top: 6.9, r: [0.19, 0.065], bark: ['#e6e1d3', '#cfc9ba', '#34302c'], soft: 0.6, crown: 0.45, leaf: [0.5, 0.6, 0.2], twigs: 6, lean: r => [(r() - 0.5) * 0.95, 0] },
  laubbaum: { top: 5.0, r: [0.36, 0.17], bark: ['#6d5340', '#5a4231'], soft: 0.9, crown: 0.45, leaf: [0.32, 0.46, 0.18], twigs: 7 },
  totholz: { top: 5.4, r: [0.26, 0.05], bark: ['#8b857b', '#746e65'], soft: 0, crown: 1, leaf: null, twigs: 8 },
  schirmkiefer: { top: 5.6, r: [0.25, 0.1], bark: ['#8a5434', '#a8683f'], soft: 0.6, crown: 0.6, leaf: [0.4, 0.46, 0.2], twigs: 5, lean: r => { const a = r() * Math.PI * 2, l = 0.7 + r() * 0.7; return [Math.cos(a) * l * 0.9, Math.sin(a) * l * 0.9]; } },
  weide: { top: 4.2, r: [0.44, 0.24], bark: ['#4b4438', '#5f5746'], soft: 0.7, crown: 0.45, leaf: [0.4, 0.46, 0.28], twigs: 6, lean: r => [(r() - 0.5) * 1.2, (r() - 0.5) * 1.2] },
};
const cache = new Map();
function stamm(type, v, near, seed) { // Netze je Baumart und Form: Stamm mit Schnittflächen und Aststümpfen, dazu das Baumodell ab der Schnittkante
  const key = type + v; if (cache.has(key)) return cache.get(key); const A = ART[type], [lx, lz] = A.lean ? A.lean(rng(seed)) : [0, 0], h = A.top - CUT, L = Math.hypot(lx, h, lz), r = rng(seed * 7 + 5), bark = A.bark.map(hex), P = [], C = [], n = 10, K = 9;
  const tri = (a, b, c, q, m = 1) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(q[0] * m, q[1] * m, q[2] * m); }, wob = Array.from({ length: (K + 1) * n }, () => 0.94 + r() * 0.12), pt = (k, i) => { i %= n; const t = k / K, a = i / n * Math.PI * 2, q = lerp(A.r[0], A.r[1], t) * wob[k * n + i]; return [Math.cos(a) * q, (t - CM) * L, Math.sin(a) * q]; };
  for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) { const q = bark[r() < 0.12 ? bark.length - 1 : (i % 2) % bark.length], m = 0.82 + r() * 0.24; tri(pt(k, i), pt(k + 1, i), pt(k + 1, i + 1), q, m); tri(pt(k, i), pt(k + 1, i + 1), pt(k, i + 1), q, m); }
  for (const [k, s] of [[0, -1], [K, 1]]) { const c = [0, pt(k, 0)[1] - (s < 0 ? 0.06 : -0.02), 0], mid = i => pt(k, i).map((x, j) => j === 1 ? lerp(x, c[1], 0.45) : x * 0.55); for (let i = 0; i < n; i++) { const a = pt(k, i), b = pt(k, i + 1), d = mid(i), e = mid(i + 1); for (const f of s < 0 ? [[a, b, e, RING], [a, e, d, RING], [d, e, c, WOOD]] : [[b, a, e, RING], [e, a, d, RING], [e, d, c, WOOD]]) tri(f[0], f[1], f[2], f[3], 0.95 + (i % 2) * 0.1); } }
  for (let i = 0; i < A.twigs; i++) { const t = lerp(Math.max(0.2, A.crown), 0.95, (i + r() * 0.7) / A.twigs), a = i * 2.4 + r(), R = lerp(A.r[0], A.r[1], t), l = R + 0.12 + r() * 0.3, y = (t - CM) * L, w = 0.022 + R * 0.12, c = Math.cos(a), s = Math.sin(a), up = 0.1 + r() * 0.2, q = [[-s * w, -w, c * w], [s * w, -w, -c * w], [0, w * 1.3, 0]], o = p => [c * R * 0.7 + p[0], y + p[1], s * R * 0.7 + p[2]], e = p => [c * l + p[0] * 0.6, y + up + p[1] * 0.6, s * l + p[2] * 0.6]; for (let k = 0; k < 3; k++) { const a1 = o(q[k]), b1 = o(q[(k + 1) % 3]), a2 = e(q[k]), b2 = e(q[(k + 1) % 3]); tri(a1, a2, b2, bark[0], 0.8); tri(a1, b2, b1, bark[0], 0.8); } tri(e(q[0]), e(q[2]), e(q[1]), WOOD); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  const top = near.clone(), Y = top.attributes.position; for (let i = 0; i < Y.count; i++) if (Y.getY(i) < CUT) Y.setY(i, CUT); top.computeBoundingSphere(); const m = { g, top, L, lx, lz, h }; cache.set(key, m); return m;
}
export class Logs {
  constructor(terrain) { this.T = terrain; this.kinds = ART; this.ctx = terrain.ctx; this.list = []; this.stumps = []; const c = this.ctx, w = c.world, s = {}; this.env = { ground: (x, z) => w.heightAt(x, z), water: (x, z) => w.heightAt(x, z) > 2 ? -99 : c.ocean ? c.ocean.sample(x, z, c.time ?? 0, s).y : 0, wall: (x, z, r) => terrain.structures ? terrain.structures.collide(x, z, r) : [x, z] }; }
  solids(me, x, z, R) { // Hindernisse rund um einen Stamm
    const l = []; for (const o of this.T.around(x, z, R + 2)) if (o.r) l.push(o.type === 'fels' ? { x: o.x, z: o.z, y0: o.y0 + 0.06 * o.s, y1: o.y0 + 0.06 * o.s, r: 0.92 * o.s, kind: 'fels' } : { x: o.x, z: o.z, y0: o.y - 1, y1: o.y + (o.type === 'felsturm' ? 3 : 4.5) * o.s, r: o.r, kind: ART[o.type] ? 'holz' : 'fels' });
    for (const o of this.T.runes || []) if (Math.hypot(o.x - x, o.z - z) < R + 1) l.push({ x: o.x, z: o.z, y0: o.y - 1, y1: o.y + 3, r: 0.6, kind: 'fels' }); for (const s of this.stumps) if (s === me.stump || Math.hypot(s.x - x, s.z - z) < R + 1) l.push(s);
    for (const o of this.list) if (o !== me && o.R && !o.sink && Math.hypot(o.R.b.p[0] - x, o.R.b.p[2] - z) < R + 5) l.push({ a: o.R.at(0, [0, 0, 0]), b: o.R.at(1, [0, 0, 0]), r: (o.R.r0 + o.R.r1) / 2, log: o.R.motion > 0.3 ? null : o.R, kind: 'holz' }); return l;
  }
  fell(o, dx, dz) { // o: Baum aus terrain.objs, (dx,dz): Fallrichtung
    const t = this.T, M = t.models[o.type][o.v], m = stamm(o.type, o.v, M.near, M.seed), A = ART[o.type], root = new THREE.Group(), holder = new THREE.Group(), log = new THREE.Mesh(m.g, t.matRock), top = new THREE.Mesh(m.top, t.matRock); log.castShadow = log.receiveShadow = top.castShadow = true; root.add(log, holder); holder.add(top); t.root.add(root);
    // Lage des Stamms im aufrechten Baum: von der Schnittkante schräg zur Spitze
    const ax = _v.set(m.lx * o.s, m.h * o.sy, m.lz * o.s).applyAxisAngle(UP, o.rot).clone(), L = ax.length(), lie = Q().setFromUnitVectors(UP, ax.clone().normalize()).multiply(_q.setFromAxisAngle(UP, o.rot)), mid = ax.clone().multiplyScalar(CM), back = lie.clone().invert(); log.scale.set(o.s, L / m.L, o.s);
    top.quaternion.copy(back).multiply(_q.setFromAxisAngle(UP, o.rot)); top.position.set(0, -CUT * o.sy, 0).sub(mid).applyQuaternion(back); top.scale.set(o.s, o.sy, o.s);
    const cut = V().set(o.x, o.y0 + CUT * o.sy, o.z), e = { o, root, holder, log, L, lie, mid, cut, dx, dz, hinge: new THREE.Vector3(dz, 0, -dx).normalize(), a: 0.03, v: 0.1, t: 0, A, leafT: 0, stump: { x: o.x, z: o.z, y0: o.y - 0.5, y1: o.y0 + 0.42 * o.s, r: 0.27 * o.s, fresh: true, kind: 'holz' } }; this.stumps.push(e.stump);
    const env = { ...this.env, solids: (x, z, R) => this.solids(e, x, z, R) }; e.R = new Log(env, this.ctx.quality === 'niedrig' ? { ...D, substeps: 6 } : D, T, { L, r0: A.r[0] * o.s, r1: A.r[1] * o.s, p: [0, 0, 0], q: [0, 0, 0, 1], soft: A.soft * o.s, crown: A.crown }); this.list.push(e); this.tilt(e); const max = this.ctx.quality === 'niedrig' ? T.maxLow : T.max; let n = this.list.filter(q => !q.sink).length; for (const q of this.list) if (n > max && !q.sink) { q.sink = 1e-3; n--; }
  }
  tilt(e) { _q.setFromAxisAngle(e.hinge, e.a); const b = e.R.b; _t.copy(_q).multiply(e.lie); _w.copy(e.mid).applyQuaternion(_q).add(e.cut); b.p[0] = _w.x; b.p[1] = _w.y; b.p[2] = _w.z; b.q[0] = _t.x; b.q[1] = _t.y; b.q[2] = _t.z; b.q[3] = _t.w; this.show(e); }
  show(e) { const b = e.R.b, k = e.R.crush; e.root.position.fromArray(b.p); e.root.quaternion.fromArray(b.q); if (e.A.soft && k < 1) { e.holder.scale.set(k ** 0.8, 1, k ** 0.8); if (k < 0.12) e.holder.visible = false; } }
  near(p) { const f = this.ctx.player?.pos || this.ctx.focus; return f ? clamp(1.15 - Math.hypot(p.x - f.x, p.z - f.z) / 26, 0, 1) : 0; }
  step(dt) {
    if (!(dt > 0)) return; const c = this.ctx, mv = movers(c);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i], R = e.R, b = R.b; e.t += dt;
      if (e.sink) { e.sink += dt; b.p[1] -= dt * 0.3; this.show(e); if (e.sink > 3.2) { this.T.root.remove(e.root); this.list.splice(i, 1); } continue; }
      if (!e.free) { // Kippen um die Schnittkante: ein Stab mit dem Gewicht in der Mitte
        const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let k = 0; k < n && !e.free; k++) { e.v += (1.5 * D.gravity / e.L * Math.sin(e.a) - T.drag * e.v) * h; e.a += e.v * h; } this.tilt(e);
        if (e.a > T.snap || (e.a > 0.12 && R.blocked())) { e.free = true; _v.fromArray(b.p).sub(e.cut); _w.copy(e.hinge).multiplyScalar(e.v); _v.crossVectors(_w, _v); for (let k = 0; k < 3; k++) { b.v[k] = _v.getComponent(k); b.w[k] = _w.getComponent(k); } c.fx?.splinters?.(_v.copy(e.cut), { n: 10, color2: 0xe0c08a }); }
        continue;
      }
      const was = R.down; R.step(dt, mv); if (!R.asleep) this.show(e); if (!was && R.down) this.crash(e); this.noise(e, dt);
      if (e.t > (c.quality === 'niedrig' ? T.stayLow : T.stay) && (R.asleep || R.motion < 0.5 || e.t > 60)) e.sink = 1e-3;
    }
  }
  at(p) { // Stamm an dieser Stelle, sonst null
    for (const e of this.list) { if (!e.free || e.sink) continue; const b = e.R.b; _v.set(p.x - b.p[0], p.y - b.p[1], p.z - b.p[2]).applyQuaternion(_q.set(-b.q[0], -b.q[1], -b.q[2], b.q[3])); const t = _v.y / e.L + CM; if (t > 0 && t < 1 && Math.hypot(_v.x, _v.z) < lerp(e.R.r0, e.R.r1, t) + 0.02) return { shove: (at, x, z, v) => e.R.impulse(b, [at.x, at.y, at.z], x * v * b.m * 0.3, 0, z * v * b.m * 0.3) }; } return null;
  }
  crash(e) { // Die Krone schlägt auf
    const c = this.ctx, k = this.near(e.o); for (const t of [0.3, 0.5, 0.7, 0.9]) { e.R.at(t, _p); _v.fromArray(_p); if (e.A.leaf) for (let j = 0; j < 3; j++) c.fx?.leaves?.(_w.set(_v.x + (Math.random() - 0.5) * 1.6, _v.y + 0.2 + Math.random() * 0.8, _v.z + (Math.random() - 0.5) * 1.6), 7, e.A.leaf); c.fx?.splinters?.(_v, { n: 4 }); c.fx?.dust?.(_v.setY(c.world.heightAt(_v.x, _v.z) + 0.1), 5, { size: 0.45 }); }
    c.fx?.shake?.(0.35 * k); c.audio?.play?.('baum', { pos: { x: _v.x, y: _v.y, z: _v.z } }); e.quiet = 0.5;
  }
  noise(e, dt) { // Anschlagen, Splittern und Staub beim Rollen
    const c = this.ctx; e.quiet = Math.max(0, (e.quiet || 0) - dt); let h = null; for (const k of e.R.knocks) if (!h || k.v > h.v) h = k;
    if (h && !e.quiet && h.v > 2) { e.quiet = 0.16; const k = clamp(h.v / 8, 0.15, 1), p = _v.set(h.x, h.y, h.z); c.audio?.play?.(h.what === 'boden' ? 'landung' : 'hack', { pos: { x: p.x, y: p.y, z: p.z }, vol: k, pitch: 0.6 }); if (h.what === 'boden') c.fx?.dust?.(p, 2 + k * 5 | 0, { size: 0.2 + 0.2 * k }); else { c.fx?.splinters?.(p, { n: 3 + k * 7 | 0 }); c.fx?.shake?.(0.25 * k * this.near(p)); } }
    if (e.R.b.touch && e.R.motion > 1.5 && (e.leafT -= dt) < 0) { e.leafT = 0.12; e.R.at(Math.random(), _p); c.fx?.dust?.(_v.set(_p[0], c.world.heightAt(_p[0], _p[2]) + 0.05, _p[2]), 1, { size: 0.3 }); }
  }
}
const _p = [0, 0, 0];
