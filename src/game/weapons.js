// Waffen- und Schildmodelle in vier Stufen, Stich-Bewegungen, Beute in der Welt, Anlegen und Anzeige. Regeln in core/gear.js, Werte in data/weapons.json.
// Modelle: Griff bei 0/0/0, Stiel entlang +y, Schneide nach -z. Alles wird erst beim ersten Zugriff gebaut (player.js importiert diese Datei).
import * as THREE from 'three';
import W from '../data/weapons.json';
import { Gear, KINDS, TIERS, weaponStats, itemName, tierColor, packGear, unpackGear, shieldBlock } from '../core/gear.js';
import { bake, ball, cyl } from './player.js'; import { pose } from './rigmath.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

// ---------------------------------------------------------------- Modelle
// Je Stufe: Grundton, Schneide, Zierrat, Holz, Wicklung
const PAL = [
  { base: 0x7d7f79, edge: 0xb4b3a6, trim: 0x6b452a, wood: 0x7a5230, wrap: 0x8a6a46 },
  { base: 0xa06a30, edge: 0xe9bd74, trim: 0xc79a4b, wood: 0x6f4a2c, wrap: 0x5d3a22 },
  { base: 0x6f787e, edge: 0xdfe6ea, trim: 0xc79a4b, wood: 0x5a3f28, wrap: 0x7a2f26 },
  { base: 0x35465a, edge: 0xb9e4f0, trim: 0xdfe6ea, wood: 0x2f2620, wrap: 0x25424f }
];
// Fläche aus Umriss [Richtung Schneide, Höhe], dünn, mit Fase
function plate(pts, d = 0.018, bevel = 0.006) {
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 }); g.translate(0, 0, -d / 2); g.rotateY(Math.PI / 2); return g;
}
const arcPts = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
const grip = (P, y0, y1, r = 0.02) => { const o = [[cyl(r, r, y1 - y0, 7), P.wrap, [0, (y0 + y1) / 2, 0]]]; for (let y = y0 + 0.02; y < y1; y += 0.035) o.push([cyl(r + 0.0035, r + 0.0035, 0.01, 7), P.trim, [0, y, 0], [0.18, 0, 0.12]]); return o; };
// Runen: kleine leuchtende Striche beidseitig, entlang der Höhe
const runes = (x, z, y0, y1, n, s = 1) => { const o = []; for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * (n > 1 ? i / (n - 1) : 0); for (const k of [-1, 1]) o.push([box(0.004, 0.036 * s, 0.007 * s), 0xffffff, [k * x, y, z]], [box(0.004, 0.02 * s, 0.006 * s), 0xffffff, [k * x, y + 0.008 * s, z - 0.007 * s], [i % 2 ? 0.9 : -0.9, 0, 0]]); } return o; };

// -> { matt, metall, licht } Teilelisten
const BUILD = {
  axt(t, P) {
    const m = [[cyl(0.016, 0.019, 0.8, 7), P.wood, [0, 0.22, 0]], [ball(0.026, 1), P.wrap, [0, -0.185, 0]], ...grip(P, -0.09, 0.08, 0.021)], h = [], l = [], edge = z => z < -(0.09 + t * 0.013);
    const head = [ // Umriss je Stufe: Keil, Fächer, Bartaxt, geschwungene Bartaxt
      [[-0.05, 0.03], [0.04, 0.045], [0.13, 0.05], [0.16, 0.0], [0.13, -0.05], [0.04, -0.045], [-0.05, -0.03]],
      [[-0.02, 0.04], [0.05, 0.045], [0.12, 0.085], ...arcPts(0.055, 0, 0.125, 0.75, -0.75, 4), [0.12, -0.085], [0.05, -0.045], [-0.02, -0.04]],
      [[-0.02, 0.05], [0.05, 0.055], [0.17, 0.115], [0.192, 0.03], [0.185, -0.06], [0.16, -0.13], [0.11, -0.075], [0.05, -0.045], [-0.02, -0.045]],
      [[-0.03, 0.055], [0.05, 0.06], [0.14, 0.12], [0.2, 0.18], [0.232, 0.07], [0.225, -0.05], [0.18, -0.19], [0.13, -0.09], [0.05, -0.045], [-0.03, -0.045]]][t - 1];
    h.push([plate(head, t === 1 ? 0.034 : 0.022, t === 1 ? 0.012 : 0.007), (x, y, z) => edge(z) ? P.edge : P.base, [0, 0.54, 0]]);
    if (t === 1) for (const [y, r] of [[0.5, 0.3], [0.58, -0.3], [0.54, 0]]) m.push([cyl(0.026, 0.026, 0.018, 7), P.wrap, [0, y, 0], [r, 0, 0]]); else h.push([box(0.036, 0.1, 0.06), P.base, [0, 0.54, 0.02]]);
    if (t >= 3) h.push([new THREE.ConeGeometry(0.018, t === 4 ? 0.13 : 0.06, 4), P.trim, [0, 0.54, t === 4 ? 0.105 : 0.07], [Math.PI / 2, 0, 0]], [cyl(0.022, 0.022, 0.02, 7), P.trim, [0, 0.44, 0]]);
    if (t === 4) l.push(...runes(0.019, -0.11, 0.49, 0.59, 3)); return { m, h, l };
  },
  schwert(t, P) {
    const L = [0.66, 0.68, 0.78, 0.84][t - 1], w = [0.034, 0.036, 0.03, 0.036][t - 1], y0 = 0.115, m = [...grip(P, -0.085, 0.085)], h = [], l = [];
    if (t === 1) { // Holzklinge mit Steinzähnen
      m.push([plate([[-w, y0 - 0.03], [w, y0 - 0.03], [w + 0.006, y0 + L * 0.9], [0, y0 + L], [-w - 0.006, y0 + L * 0.9]], 0.02), P.wood], [ball(0.028, 0), P.wood, [0, -0.1, 0]]);
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) h.push([new THREE.ConeGeometry(0.036, 0.045, 4), i % 2 ? P.edge : P.base, [0, y0 + 0.06 + i * 0.085, s * (w + 0.02)], [s * Math.PI / 2, 0, 0], [0.35, 1, 1]]);
    } else {
      const leaf = t === 2 ? [[w * 0.8, y0], [w * 0.7, y0 + L * 0.3], [w * 1.25, y0 + L * 0.66], [w * 0.8, y0 + L * 0.88]] : [[w, y0], [w * 0.92, y0 + L * 0.5], [w * 0.8, y0 + L * 0.88]];
      h.push([plate([...leaf, [0, y0 + L], ...leaf.slice().reverse().map(([x, y]) => [-x, y])], 0.008, 0.008), (x, y, z) => Math.abs(z) > w * 0.62 || y > y0 + L * 0.93 ? P.edge : P.base]);
      h.push([box(0.034, 0.028, t === 2 ? 0.13 : 0.19), P.trim, [0, 0.1, 0]], [ball(0.03, 1), P.trim, [0, -0.105, 0], [0, 0, 0], [0.75, 0.8, 1.1]]);
      if (t >= 3) for (const s of [-1, 1]) h.push([box(0.036, 0.04, 0.026), P.trim, [0, 0.108, s * 0.095], [s * 0.4, 0, 0]]);
      if (t === 4) l.push(...runes(0.0135, 0, y0 + 0.08, y0 + L * 0.72, 7, 1.1));
    } return { m, h, l };
  },
  speer(t, P) {
    const m = [[cyl(0.015, 0.018, 1.72, 7), P.wood, [0, 0.18, 0]], ...grip(P, -0.12, 0.12, 0.02)], h = [], l = [], y = 1.0, w = [0.04, 0.045, 0.045, 0.055][t - 1], L = [0.2, 0.24, 0.3, 0.36][t - 1];
    h.push([plate([[0.014, y], [w, y + L * 0.28], [w * 0.7, y + L * 0.62], [0, y + L], [-w * 0.7, y + L * 0.62], [-w, y + L * 0.28], [-0.014, y]], t === 1 ? 0.016 : 0.008, 0.007), (x, q, z) => Math.abs(z) > w * 0.5 || q > y + L * 0.8 ? P.edge : P.base]);
    if (t === 1) for (const q of [0.98, 1.005, 1.03]) m.push([cyl(0.023, 0.023, 0.016, 7), P.wrap, [0, q, 0], [0.25, 0, 0]]); else h.push([cyl(0.017, 0.024, 0.13, 7), P.base, [0, 0.97, 0]], [cyl(0.026, 0.026, 0.016, 7), P.trim, [0, 0.905, 0]], [new THREE.ConeGeometry(0.018, 0.08, 6), P.base, [0, -0.71, 0], [Math.PI, 0, 0]]);
    if (t >= 3) h.push([plate([[0.09, 0.985], [0.1, 1.03], [0.015, 0.96], [-0.015, 0.96], [-0.1, 1.03], [-0.09, 0.985], [0, 0.92]], 0.008, 0.004), P.trim]);
    if (t === 2) m.push([new THREE.ConeGeometry(0.035, 0.14, 6), 0x9a3a2c, [0, 0.84, 0]]); if (t === 4) l.push(...runes(0.0125, 0, y + 0.07, y + L * 0.72, 4)); return { m, h, l };
  },
  keule(t, P) {
    const m = [[cyl(0.022, 0.019, 0.66, 7), P.wood, [0, 0.2, 0]], [ball(0.03, 1), P.wrap, [0, -0.14, 0]], ...grip(P, -0.09, 0.09, 0.024)], h = [], l = [], y = 0.58;
    if (t === 1) { m.push([cyl(0.075, 0.03, 0.34, 8), P.wood, [0, 0.47, 0]], [ball(0.078, 1), 0x8a6038, [0, 0.645, 0], [0, 0, 0], [1, 0.6, 1]]); for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.47 + (i % 3) * 0.075; h.push([ball(0.034, 0), i % 2 ? P.edge : P.base, [Math.sin(a) * 0.066, q, Math.cos(a) * 0.066], [i, i * 2, 0]]); } }
    else if (t < 4) { h.push([cyl(0.045, 0.045, 0.2, 8), P.base, [0, y, 0]], [cyl(0.034, 0.034, 0.03, 8), P.trim, [0, y - 0.12, 0]], [new THREE.ConeGeometry(0.035, t === 3 ? 0.11 : 0.06, 6), P.edge, [0, y + (t === 3 ? 0.155 : 0.13), 0]]); const n = t === 2 ? 6 : 7; for (let i = 0; i < n; i++) h.push([plate([[0.03, y - 0.09], [t === 2 ? 0.095 : 0.115, y - 0.035], [t === 2 ? 0.095 : 0.125, y + 0.025], [0.03, y + 0.09]], 0.016, 0.005), (a, b, c) => Math.hypot(a, c) > 0.084 ? P.edge : P.base, [0, 0, 0], [0, i / n * TAU, 0]]); }
    else { h.push([box(0.13, 0.15, 0.24), P.base, [0, y, 0]], [box(0.142, 0.162, 0.035), P.trim, [0, y, -0.105]], [box(0.142, 0.162, 0.035), P.trim, [0, y, 0.105]], [new THREE.ConeGeometry(0.075, 0.05, 4), P.edge, [0, y + 0.1, 0], [0, Math.PI / 4, 0]], [cyl(0.034, 0.034, 0.05, 8), P.trim, [0, y - 0.1, 0]]); l.push(...runes(0.066, 0.045, y, y, 1, 2.4), ...runes(0.066, -0.035, y, y, 1, 2.4)); }
    return { m, h, l };
  },
  messer(t, P) {
    const L = [0.24, 0.28, 0.33, 0.38][t - 1], w = 0.022 + t * 0.002, y = 0.08, m = [...grip(P, -0.075, 0.07, 0.018)], h = [], l = [];
    h.push([plate([[w, y], [w * 1.2, y + L * 0.45], [w * 0.75, y + L * 0.8], [-w * 0.3, y + L], [-w * 0.8, y + L * 0.6], [-w * 0.8, y]], t === 1 ? 0.012 : 0.006, 0.006), (x, q, z) => z < -w * 0.45 || q > y + L * 0.86 ? P.edge : P.base]);
    if (t > 1) h.push([box(0.03, 0.02, 0.075), P.trim, [0, 0.076, 0]], [ball(0.022, 1), P.trim, [0, -0.085, 0]]); else m.push([ball(0.022, 0), 0xd8d0b8, [0, -0.085, 0]]); if (t === 4) l.push(...runes(0.0115, 0.002, y + 0.05, y + L * 0.68, 4, 0.8)); return { m, h, l };
  },
  schild(t, P) { // Zusätze auf dem vorhandenen Rundschild (Fläche nach -z)
    const m = [], h = [], l = [], ring = (r, k, c) => h.push([new THREE.TorusGeometry(r, k, 5, 24), c, [0, 0, -0.082]]); if (t === 1) return { m, h, l };
    ring(0.33, 0.021, P.base); if (t >= 3) ring(0.2, 0.009, P.trim); const n = t === 2 ? 4 : t === 3 ? 6 : 8;
    for (let i = 0; i < n; i++) { const a = i / n * TAU + (t === 3 ? 0.26 : 0); h.push([box(0.23, t === 2 ? 0.03 : 0.036, 0.012), P.base, [Math.cos(a) * 0.205, Math.sin(a) * 0.205, -0.096], [0, 0, a]], [ball(0.016, 0), P.edge, [Math.cos(a) * 0.3, Math.sin(a) * 0.3, -0.104]]); }
    h.push([new THREE.SphereGeometry(0.094, 10, 5, 0, TAU, 0, 1.35), P.base, [0, 0, -0.088], [-Math.PI / 2, 0, 0], [1, 1, 1]]); if (t >= 3) h.push([new THREE.ConeGeometry(0.03, 0.09, 6), P.edge, [0, 0, -0.21], [-Math.PI / 2, 0, 0]]);
    if (t === 4) for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; l.push([box(0.06, 0.011, 0.006), 0xffffff, [Math.cos(a) * 0.255, Math.sin(a) * 0.255, -0.093], [0, 0, a]], [box(0.028, 0.01, 0.006), 0xffffff, [Math.cos(a + 0.06) * 0.262, Math.sin(a + 0.06) * 0.262, -0.093], [0, 0, a + 0.9]]); } return { m, h, l };
  }
};
const GEO = new Map(); let MAT = null;
const mats = () => MAT ||= { m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), stein: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), h: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55 }), l: new THREE.MeshBasicMaterial({ color: 0x7deaff, toneMapped: false }) };
export function itemModel(kind, tier) { // neue Gruppe, Geometrie und Material sind geteilt und bleiben über Weltwechsel erhalten
  const key = kind + tier; let g = GEO.get(key); if (!g) { const b = BUILD[kind](tier, PAL[tier - 1]); g = {}; for (const k of ['m', 'h', 'l']) if (b[k].length) g[k] = bake(b[k], k === 'l' ? 0 : 0.06, tier * 5 + b[k].length); GEO.set(key, g); }
  const M = mats(), out = new THREE.Group(); for (const k in g) { const o = new THREE.Mesh(g[k], k === 'h' && tier === 1 ? M.stein : M[k]); o.castShadow = o.receiveShadow = k !== 'l'; out.add(o); } out.name = key; return out;
}
// Figur aus buildWanderer() anziehen. code: core/gear.js packGear. Auch für Mitspieler, nur bei Änderung aufrufen.
export function dressGear(model, code) {
  const { kind, tier, shield } = unpackGear(code); model.axe.clear(); model.axe.add(itemModel(kind, tier));
  if (model.shieldGear) model.shield.remove(model.shieldGear); model.shieldGear = shield > 1 ? itemModel('schild', shield) : null; if (model.shieldGear) model.shield.add(model.shieldGear);
}
// Klingenspur: innerer und äußerer Punkt
export const TRAIL = { axt: [[0, 0.38, -0.02], [0, 0.6, -0.17]], schwert: [[0, 0.32, 0], [0, 0.86, -0.02]], speer: [[0, 0.8, 0], [0, 1.28, 0]], keule: [[0, 0.42, 0], [0, 0.66, -0.1]], messer: [[0, 0.14, 0], [0, 0.4, -0.01]] };

// ---------------------------------------------------------------- Stiche: Schlüsselbilder wie SWINGS in player.js
let STICH = null;
function stiche() {
  if (STICH) return STICH; const guard = { L: [-0.2, 0.2, -0.3], s: [[0.1, 1, 0.1], [-0.55, 0, -1]] };
  // py/cy Drehung Becken/Brust, px/cx Neigung, ext Streckung des Arms, up Handhöhe, tilt Spitze auf/ab
  const k = (py, cy, px, cx, ext, up, y, z, tilt = 0) => { const a = py + cy, f = [Math.sin(a), -(px + cx) + tilt, -Math.cos(a)]; return pose({ ...guard, p: [0, y, z, px, py, 0], c: [cx, cy, 0], h: [-(px + cx) * 0.8, -a * 0.85], R: [0.25 + f[0] * ext, up + f[1] * Math.max(0, ext), f[2] * ext], a: [f, [0, -1, 0]] }); };
  const end = pose({ ...guard, p: [0, 0.92, 0, 0, 0, 0], R: [0.3, 0.08, -0.2], a: [[0, 0.1, -1], [0, -1, 0]] });
  const mk = (up, tilt, deep) => [[0, k(-0.25, -0.3, 0, -0.04, 0.05, up - 0.08, 0.9, 0.02, tilt * 0.4)], [0.85, k(-0.4, -0.6, 0.03, 0, -0.16, up - 0.04, 0.87, 0.09, tilt)], [1.5, k(0.05, 0.12, -0.1, -0.14, 0.47, up + 0.06, 0.8 - deep, -0.1, tilt), 'lin'], [2, k(0.16, 0.3, -0.12, -0.17, 0.52, up + 0.06, 0.79 - deep, -0.14, tilt), 'aus'], [2.35, k(0.14, 0.26, -0.1, -0.15, 0.46, up + 0.04, 0.81 - deep, -0.12, tilt)], [3, end]];
  return STICH = { stich: mk(0.2, 0, 0.04), stichhoch: mk(0.4, -0.12, 0) };
}
const BASE = { rechts: 0, links: 1, hoch: 2 };
export const swingKeys = (wp, i, SWINGS) => { const m = wp.moves[i] || wp.moves[0]; return m in BASE ? SWINGS[BASE[m]] : stiche()[m]; };

// ---------------------------------------------------------------- Beute, Besitz, Anzeige (ctx.loot)
const _p = V();
let glowTex = null;
function beamTexture() { if (glowTex) return glowTex; const c = document.createElement('canvas'); c.width = 32; c.height = 128; const g = c.getContext('2d'), a = g.createLinearGradient(0, 0, 0, 128); a.addColorStop(0, 'rgba(255,255,255,0)'); a.addColorStop(1, 'rgba(255,255,255,.75)'); g.fillStyle = a; g.fillRect(0, 0, 32, 128); g.globalCompositeOperation = 'destination-in'; const b = g.createLinearGradient(0, 0, 32, 0); b.addColorStop(0, 'rgba(0,0,0,0)'); b.addColorStop(0.5, '#000'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(0, 0, 32, 128); return glowTex = new THREE.CanvasTexture(c); }

export class Loot {
  constructor(ctx) { this.ctx = ctx; this.gear = new Gear(); this.items = []; this.tool = null; this.toolT = 0; ctx.dressGear = dressGear; this.wear(); }
  get weapon() { return this.stats; }
  get code() { return packGear(this.tool || this.gear.kind, this.gear.owned[this.tool || this.gear.kind], this.gear.shield); }
  wear() {
    const g = this.gear, k = this.tool || g.kind, p = this.ctx.player; this.stats = weaponStats(k, g.owned[k]); this.seen = this.code; if (!p) return;
    dressGear(p.m, this.code); if (p.def) p.def.block = shieldBlock(g.shield); if (p.trail) p.trail.mesh.material.uniforms.c.value.set(this.stats.tier === 4 ? 0x9fefff : 0xe9efe9);
  }
  // Vor dem ersten Schlag: Steht ein Baum vor der Figur und kein Gegner nahe, nimmt sie von selbst die Axt in die Hand
  beforeSwing() {
    const c = this.ctx, p = c.player; let tool = null;
    if (this.gear.kind !== 'axt' && !(c.enemies?.list || []).some(e => !e.dead && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 7) && c.terrain?.hitTree?.(p.pos.x, p.pos.z, -Math.sin(p.yaw), -Math.cos(p.yaw), W.kinds.axt.range, 0)) tool = 'axt';
    this.toolT = 2.2; if (tool !== this.tool) { this.tool = tool; this.wear(); }
  }
  choose(kind) { if (!this.gear.choose(kind) && !this.tool) return false; this.tool = null; this.wear(); this.ctx.audio?.play('schwung', { pitch: 1.3, vol: 0.5 }); return true; }

  // Schnittstelle für Gegner: einmal beim Tod aufrufen. typ = Schlüssel in combat.json, stufe 1..4
  drop(typ, stufe, x, z, { sure = false } = {}) {
    const w = this.ctx.world, s = w?.start, far = s ? Math.min(1, Math.hypot(x - s.x, z - s.z) / ((w.half || 768) * 1.1)) : 0;
    const waiting = this.items.map(i => [i.kind, i.tier]), known = this.gear; let it = known.roll(typ, stufe, { far, sure }); if (it && waiting.some(([k, t]) => k === it.kind && t >= it.tier)) it = known.roll(typ, stufe, { far, sure });
    return it ? this.place(it.kind, it.tier, x, z) : null;
  }
  place(kind, tier, x, z) {
    if (this.items.length >= W.loot.max) this._remove(this.items[0]);
    const g = new THREE.Group(), turn = new THREE.Group(), m = itemModel(kind, tier), col = tierColor(tier), own = []; g.add(turn); turn.add(m); m.scale.setScalar(1.15);
    if (kind === 'schild') { m.add(own[1] = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.026, 22).rotateX(Math.PI / 2).translate(0, 0, -0.07), new THREE.MeshStandardMaterial({ color: 0x8a6642, roughness: 0.9 }))); m.position.y = 0.4; } else { m.position.y = { axt: 0.18, schwert: 0.12, speer: 0.75, keule: 0.12, messer: 0.1 }[kind]; m.rotation.z = 0.22; }
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.5 + tier * 0.06, 2.4 + tier * 0.6).translate(0, 1.2 + tier * 0.3, 0), new THREE.MeshBasicMaterial({ map: beamTexture(), color: col, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); g.add(beam); own[0] = beam;
    const it = { kind, tier, x, z, t: 0, g, turn, beam, own, y: this._floor(x, z) }; g.position.set(x, it.y, z); this.ctx.scene.add(g); this.items.push(it); this.ctx.fx?.glow?.(_p.set(x, it.y + 0.6, z), new THREE.Color(col).toArray(), 0.35, 0.5); return it;
  }
  _floor(x, z) { const c = this.ctx, g = c.terrain?.groundAt?.(x, z) ?? 0, o = this._o ||= { y: 0 }; if (g < 0.4 && c.ocean?.sample) { const w = c.ocean.sample(x, z, c.time ?? 0, o).y; if (w > g) return w; } return g; }
  _remove(it) { for (const o of it.own) { o.geometry.dispose(); o.material.dispose(); } this.ctx.scene.remove(it.g); this.items.splice(this.items.indexOf(it), 1); }
  take(it) {
    const c = this.ctx, r = this.gear.take(it.kind, it.tier), name = itemName(it.kind, it.tier), k = KINDS.indexOf(it.kind) + 1; this._remove(it); if (!r.fresh) return;
    if (r.equipped) this.tool = null; this.wear(); c.audio?.play('beute', { pitch: 0.9 + it.tier * 0.08 });
    c.fx?.text(name, _p.set(it.x, it.y + 1.9, it.z), { color: tierColor(it.tier), size: 1.1, life: 1.4 });
    c.toast?.(it.kind === 'schild' ? `${name} angelegt. Blockt mehr Schaden.` : r.equipped ? `${name} angelegt: ${W.kinds[it.kind].hint}.` : `${name} gefunden: ${W.kinds[it.kind].hint}. Taste ${k} nimmt die Waffe in die Hand.`, 5);
  }
  update(dt) {
    const c = this.ctx, p = c.player, I = c.input; if (!p) return; const boat = p.mode === 'boot', reach = boat ? W.loot.pickupBoat : W.loot.pickup;
    if (p.mode === 'land' && !p.atk && !p.roll && !p.wurf?.on) KINDS.forEach((k, i) => { if (I?.pressed?.has('Digit' + (i + 1))) this.choose(k); });
    if (this.tool && !p.atk && !p.wurf?.on && (this.toolT -= dt) < 0) { this.tool = null; this.wear(); }
    const cam = c.camera;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.t += dt; const d = Math.hypot(it.x - p.pos.x, it.z - p.pos.z); it.g.visible = d < 140; if (it.g.visible) { it.y = this._floor(it.x, it.z); const u = Math.min(1, it.t / 0.55); it.g.position.y = it.y; it.turn.position.y = 0.32 + Math.sin(u * Math.PI) * 0.9 + Math.sin(it.t * 2.1) * 0.05; it.turn.rotation.y += dt * (1.1 + 9 * (1 - u)); it.beam.material.opacity = u * (0.38 + 0.1 * Math.sin(it.t * 2.7)); if (cam) it.beam.rotation.y = Math.atan2(cam.position.x - it.x, cam.position.z - it.z); }
      if (it.t > 0.6 && d < reach && p.mode !== 'tot' && Math.abs(it.y - p.pos.y) < 4) this.take(it);
    }
    this.hud(boat);
  }
  hud(boat) {
    const root = this.el ||= globalThis.document?.getElementById('gear'); if (!root) return; if (root.hidden !== boat) root.hidden = boat; const g = this.gear, key = this.code + JSON.stringify(g.owned); if (boat || this.hudKey === key) return; this.hudKey = key;
    const s = this.stats, pips = t => '<u></u>'.repeat(t) + '<s></s>'.repeat(TIERS - t);
    root.innerHTML = `<div id="gearNow" style="--c:${tierColor(s.tier)}"><b>${s.name}</b><i>${pips(s.tier)}</i><span>Schaden ${s.damage}</span></div><div id="gearShield" style="--c:${tierColor(g.shield)}">${itemName('schild', g.shield)}<i>${pips(g.shield)}</i></div><div id="gearBelt">` + KINDS.map((k, i) => { const t = g.owned[k]; return `<span class="${t ? '' : 'leer'}${k === s.kind ? ' an' : ''}" style="--c:${t ? tierColor(t) : '#667'}"><kbd>${i + 1}</kbd>${W.kinds[k].label}</span>`; }).join('') + '</div>';
  }
  give(tier) { for (const k of [...KINDS, 'schild']) this.gear.take(k, tier); this.wear(); }
  save() { return this.gear.save(); }
  load(s) { this.gear.load(s); this.tool = null; this.wear(); }
}
