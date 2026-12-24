// Fertiges Haus: Vorschau und Platzierung, Modell, Ruinen und Buchten als Bauplätze, Ausruhen. Bauregeln in core/homesites.js.
import * as THREE from 'three';
import { clamp, lerp, smooth, rng, hashString } from '../core/noise.js';
import { checkSpot, findHomeSites, toLocal, toWorld } from '../core/homesites.js';
import { Build } from './terrain.js';
import D from '../data/home.json';
const _c = new THREE.Color(), hex = h => { _c.set(h); return [_c.r, _c.g, _c.b]; }, mul = (a, k) => a.map(v => v * k), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const LOG = hex('#7a5535'), LOG2 = hex('#94693f'), DARK = hex('#4a3222'), PLANK = hex('#8a6440'), STONE = hex('#6f7170'), STONE2 = hex('#8d8c84'), MOSS = hex('#5c7336'), TURF = hex('#5f7a35'), TURF2 = hex('#7d8f42'), RED = hex('#8f2f25');
const W = D.halfWidth, B = D.halfDepth, FRONT = -(B + D.porch), WALL = 2.5, RIDGE = 5.5, EAVE = 1.95, OUT = 0.75;
const KIND = { ruine: 'Ruine', bucht: 'Bucht' };

function houseGeometry(drop) { // drop: wie tief Sockel und Stufen nach unten reichen
  const b = new Build(77), R = b.r, tone = (a, c) => mul(mix(a, c, R()), 0.88 + R() * 0.2);
  // Steinsockel aus einzelnen Blöcken
  for (let y = -0.02, k = 0; y > -drop - 0.5; y -= 0.42, k++) {
    const row = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.8), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + 0.5 + (k & 1 ? 0.18 : -0.18)) / n; b.box(lerp(x0, x1, clamp(t, 0.04, 0.96)), y - 0.21, lerp(z0, z1, clamp(t, 0.04, 0.96)), l / n - 0.03, 0.4, 0.5 + R() * 0.1, R() < 0.2 ? tone(STONE, MOSS) : tone(STONE, STONE2), yaw); } };
    const x = W - 0.05, z = B - 0.05, f = FRONT + 0.15; row(-x, f, x, f); row(-x, z, x, z); row(-x, f, -x, z); row(x, f, x, z);
  }
  b.box(0, -0.06, (B + FRONT) / 2, W * 2 - 0.1, 0.1, B - FRONT - 0.1, DARK);
  for (let i = 0; i < 17; i++) b.box(-W + 0.21 + i * 0.41, 0.01, (FRONT - B) / 2, 0.38, 0.08, D.porch, tone(PLANK, LOG2)); // Dielen der Veranda
  const n = Math.max(1, Math.ceil((drop + 0.05) / 0.28)); // Stufen
  for (let i = 0; i < n; i++) { const top = -drop * (i + 0.5) / n; b.box(0, top - 0.5, FRONT - D.steps * (i + 0.5) / n, D.stepHalfWidth * 2, 1, D.steps / n + 0.04, tone(STONE, STONE2)); }
  // Blockwände: liegende Stämme mit Überstand an den Ecken, vorn Lücken für Tür und Fenster
  const holes = [[-0.62, 0.62, 0, 2.08], [-2.55, -1.45, 0.95, 1.8], [1.45, 2.55, 0.95, 1.8]], h = WALL / 9;
  const log = (x0, x1, y, z) => b.box((x0 + x1) / 2, y, z, x1 - x0, h * 0.94, 0.3, tone(LOG, LOG2));
  for (let k = 0; k < 9; k++) {
    const y = (k + 0.5) * h; let x = -W - 0.18; for (const [a, c] of holes.filter(q => y > q[2] && y < q[3]).sort((p, q) => p[0] - q[0])) { log(x, a, y, -B + 0.15); x = c; } log(x, W + 0.18, y, -B + 0.15); log(-W - 0.18, W + 0.18, y, B - 0.15);
    for (const s of [-1, 1]) b.box(s * (W - 0.15), y + h / 2 * (k < 8 ? 1 : 0), 0, 0.3, h * 0.94, B * 2 + 0.36, tone(LOG, LOG2));
  }
  // Giebel aus stehenden Brettern
  const roofY = x => RIDGE - 0.12 - (RIDGE - EAVE) * Math.abs(x) / (W + OUT);
  for (const z of [-B + 0.12, B - 0.12]) for (let i = 0; i < 18; i++) { const x = -W + (i + 0.5) * W / 9, top = roofY(x) - 0.05; if (top > WALL) b.box(x, (WALL + top) / 2, z, W / 9 - 0.02, top - WALL, 0.14, tone(PLANK, LOG)); }
  // Grasdach: zwei dicke Lagen je Seite, versetzt gefärbt
  const z0 = FRONT - 0.35, z1 = B + 0.5, nz = 9, nx = 5, slope = (RIDGE - EAVE) / (W + OUT);
  for (const s of [-1, 1]) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const xa = (W + OUT) * i / nx, xb = (W + OUT) * (i + 1) / nx, za = lerp(z0, z1, j / nz), zb = lerp(z0, z1, (j + 1) / nz), P = (x, z, o = 0) => [s * x, RIDGE - slope * x + o, z], bump = 0.05 + R() * 0.07, col = tone(TURF, R() < 0.3 ? MOSS : TURF2);
    const q = [P(xa, za, bump), P(xb, za, bump), P(xb, zb, bump), P(xa, zb, bump)]; s > 0 ? b.quad(q[0], q[3], q[2], q[1], col) : b.quad(q[0], q[1], q[2], q[3], col);
    if (i === nx - 1) { const u = [P(xb, za, -0.24), P(xb, zb, -0.24)]; s > 0 ? b.quad(q[2], u[1], u[0], q[1], DARK) : b.quad(q[1], u[0], u[1], q[2], DARK); }
  }
  const tilt = Math.atan(slope), len = Math.hypot(W + OUT, RIDGE - EAVE);
  for (const s of [-1, 1]) { // Unterseite und Ortgangbretter, vorn gekreuzt über dem First
    const a = [0, RIDGE - 0.14, z0 + 0.05], c = [s * (W + OUT), EAVE - 0.14, z0 + 0.05], d = [s * (W + OUT), EAVE - 0.14, z1 - 0.05], e = [0, RIDGE - 0.14, z1 - 0.05]; s > 0 ? b.quad(a, c, d, e, DARK) : b.quad(a, e, d, c, DARK);
    for (const z of [z0, z1]) { const ext = z === z0 ? 0.75 : 0.25, k = (len + ext) / 2 - ext, cx = s * Math.cos(tilt) * k, cy = RIDGE - Math.sin(tilt) * k; const p = []; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const l = u * (len + ext) / 2, w = v * 0.17; p.push([cx + s * (Math.cos(tilt) * l + Math.sin(tilt) * w), cy - Math.sin(tilt) * l + Math.cos(tilt) * w]); }
      for (const o of [-0.06, 0.06]) { const q = p.map(([x, y]) => [x, y, z + o]); (o > 0) === (s > 0) ? b.quad(q[0], q[1], q[2], q[3], RED) : b.quad(q[0], q[3], q[2], q[1], RED); } for (let i = 0; i < 4; i++) { const g = p[i], m = p[(i + 1) % 4], q = [[g[0], g[1], z - 0.06], [m[0], m[1], z - 0.06], [m[0], m[1], z + 0.06], [g[0], g[1], z + 0.06]]; s > 0 ? b.quad(q[0], q[1], q[2], q[3], mul(RED, 0.8)) : b.quad(q[0], q[3], q[2], q[1], mul(RED, 0.8)); } }
  }
  for (const x of [-W + 0.2, -1.45, 1.45, W - 0.2]) b.box(x, roofY(x) / 2 - 0.05, FRONT + 0.2, 0.22, roofY(x) - 0.1, 0.22, DARK); // Pfosten der Veranda
  b.box(0, WALL - 0.1, FRONT + 0.2, W * 2, 0.2, 0.2, DARK);
  for (const s of [-1, 1]) { b.box(s * 2.45, 0.85, FRONT + 0.2, 1.85, 0.1, 0.1, LOG2); b.box(s * 2.45, 0.45, FRONT + 0.2, 1.85, 0.08, 0.08, LOG2); }
  // Tür, Rahmen, Bank, Holzstapel, Schornstein
  for (let i = 0; i < 4; i++) b.box(-0.42 + i * 0.28, 1.0, -B + 0.12, 0.26, 1.96, 0.1, tone(DARK, LOG)); for (const y of [0.45, 1.55]) b.box(0, y, -B + 0.05, 1.0, 0.09, 0.05, hex('#2d2d2f'));
  for (const s of [-1, 1]) b.box(s * 0.64, 1.05, -B - 0.02, 0.16, 2.12, 0.2, RED); b.box(0, 2.14, -B - 0.02, 1.5, 0.16, 0.22, RED);
  for (const x of [-2, 2]) { for (const s of [-1, 1]) { b.box(x + s * 0.57, 1.37, -B - 0.02, 0.1, 0.95, 0.16, DARK); b.box(x, 1.37 + s * 0.45, -B - 0.02, 1.2, 0.1, 0.16, DARK); } b.box(x, 1.37, -B + 0.02, 0.06, 0.85, 0.08, DARK); b.box(x, 1.37, -B + 0.02, 1.0, 0.06, 0.08, DARK); }
  b.box(-2.1, 0.45, -B - 0.35, 1.7, 0.08, 0.42, LOG2); for (const s of [-1, 1]) b.box(-2.1 + s * 0.7, 0.22, -B - 0.35, 0.1, 0.42, 0.36, DARK);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) b.limb([1.5 + i * 0.27 + r * 0.135, 0.17 + r * 0.22, -B - 0.62], [1.5 + i * 0.27 + r * 0.135, 0.17 + r * 0.22, -B - 0.08], 0.12, 0.12, 6, tone(LOG, LOG2)); for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) b.box(1.5 + i * 0.27 + r * 0.135, 0.17 + r * 0.22, -B - 0.625, 0.17, 0.17, 0.02, hex('#c79a62'), 0);
  for (let y = 3.4; y < 6.5; y += 0.36) for (const [x, z] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) b.box(-1.5 + x, y + (R() - 0.5) * 0.04, 1.1 + z, 0.46, 0.34, 0.46, tone(STONE, STONE2));
  return b.done();
}

// Mauerreste rund um den freien Bauplatz; box = Kollision { x, z, hx, hz, heading }
function ruin(world, site, b, boxes) {
  const R = b.r, stone = () => R() < 0.28 ? mix(STONE, MOSS, 0.4 + R() * 0.5) : mul(mix(STONE, STONE2, R()), 0.85 + R() * 0.25);
  const wall = (x0, z0, x1, z1, h0, h1, gap) => {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.95), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, lx = lerp(x0, x1, t), lz = lerp(z0, z1, t), [wx, wz] = toWorld(site, lx, lz), y = world.heightAt(wx, wz) - site.y, top = lerp(h0, h1, t) * (0.75 + R() * 0.45); for (let k = -1; k * 0.45 < top; k++) { if (gap && k > 1 && k < 4 && i % 4 === 2) continue; b.box(lx + (R() - 0.5) * 0.08, y + k * 0.45 + 0.2, lz + (R() - 0.5) * 0.08, l / n * 0.98 + (k & 1 ? 0.06 : 0), 0.44, 0.72 + R() * 0.12, stone(), yaw + (R() - 0.5) * 0.05); } }
    const [cx, cz] = toWorld(site, (x0 + x1) / 2, (z0 + z1) / 2); boxes.push({ x: cx, z: cz, hx: l / 2, hz: 0.42, heading: site.heading + yaw });
  };
  wall(-6.2, 5.2, 6.2, 5.2, 4.6, 1.6, true); wall(-6.2, 5.2, -6.2, -1.5, 4.8, 0.9, true); wall(6.2, 5.2, 6.2, 1.4, 1.7, 0.7);
  for (const [x, z, h] of [[-6.2, -5.4, 4.4], [6.2, -5.4, 4.4], [6.2, -1.6, 1.3]]) { const [wx, wz] = toWorld(site, x, z), y = world.heightAt(wx, wz) - site.y; for (let k = -1; k * 0.5 < h; k++) b.box(x + (R() - 0.5) * 0.06, y + k * 0.5 + 0.22, z + (R() - 0.5) * 0.06, 1.0 - Math.max(0, k) * 0.02, 0.49, 1.0 - Math.max(0, k) * 0.02, stone(), (R() - 0.5) * 0.08); boxes.push({ x: wx, z: wz, hx: 0.55, hz: 0.55, heading: site.heading }); }
  for (let i = 0; i < 12; i++) { const a = R() * 6.283, d = 7.6 + R() * 4, x = Math.cos(a) * d, z = Math.sin(a) * d, [wx, wz] = toWorld(site, x, z), s = 0.25 + R() * 0.35; b.box(x, world.heightAt(wx, wz) - site.y + s * 0.2, z, s * 1.6, s, s * 1.2, stone(), R() * 3, (R() - 0.5) * 0.4); } // gestürzte Blöcke
}
function cove(world, site, b, boxes) { // alter Rastplatz: Pfahltor mit Wimpel, Netzgestell, Findlinge
  const R = b.r, at = (x, z) => { const [a, c] = toWorld(site, x, z); return [world.heightAt(a, c) - site.y, a, c]; }, wood = () => mul(mix(DARK, LOG2, R()), 0.9 + R() * 0.3);
  const post = (x, z, h, r = 0.13) => { const [y, a, c] = at(x, z); b.limb([x, y - 0.4, z], [x + (R() - 0.5) * 0.15, y + h, z + (R() - 0.5) * 0.15], r, r * 0.8, 6, wood()); boxes.push({ x: a, z: c, hx: r, hz: r, heading: site.heading }); return y + h; };
  const a = post(-1.7, -7.6, 3.5), c = post(1.7, -7.6, 3.5); b.limb([-2.2, a - 0.15, -7.6], [2.2, c - 0.15, -7.6], 0.11, 0.09, 6, wood()); for (let i = 0; i < 5; i++) { const x = -1.1 + i * 0.55, y = lerp(a, c, (x + 2.2) / 4.4) - 0.2; for (const s of [-1, 1]) { const q = [[x - 0.2, y, -7.6], [x + 0.2, y, -7.6], [x, y - 0.65, -7.6]]; s > 0 ? b.tri(q[0], q[1], q[2], i & 1 ? hex('#d8c79a') : RED) : b.tri(q[0], q[2], q[1], i & 1 ? hex('#d8c79a') : RED); } }
  const p = post(5.6, -4.2, 2), q = post(5.6, -1.2, 2); b.limb([5.6, p - 0.1, -4.5], [5.6, q - 0.1, -0.9], 0.07, 0.07, 5, wood()); for (let i = 0; i < 6; i++) b.limb([5.6, lerp(p, q, i / 5) - 0.12, -4 + i * 0.52], [5.6, lerp(p, q, i / 5) - 1.1 - R() * 0.4, -4 + i * 0.52], 0.02, 0.05, 4, hex('#b9ad8c'));
  for (const [x, z, s] of [[-5.6, 3.4, 1.1], [-6.4, 1.6, 0.7], [5.9, 3.9, 0.9], [-5.3, -5.6, 0.55]]) { const [y, wx, wz] = at(x, z); b.blob(x, y + s * 0.25, z, s, s * 0.8, s * 0.9, 1, 0.3, n => n > 0.6 ? MOSS : mul(mix(STONE, STONE2, R()), 0.95)); boxes.push({ x: wx, z: wz, hx: s * 0.75, hz: s * 0.7, heading: site.heading }); }
}

export class Homestead {
  constructor(ctx) {
    this.ctx = ctx; this.home = null; this.placing = null; this.rested = 0; this.smoke = 0; this.boxes = []; this.t = 0; this.baseStamina = ctx.player.maxStamina;
    this.root = new THREE.Group(); this.root.name = 'zuhause'; ctx.scene.add(this.root);
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); this.windowMat = new THREE.MeshBasicMaterial({ color: 0x2a3136 });
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x7fe0a0, transparent: true, opacity: 0.42, depthWrite: false });
    this.ghost = new THREE.Mesh(houseGeometry(0.8), this.ghostMat); this.ghost.visible = false; this.ghost.renderOrder = 6; this.root.add(this.ghost);
    this.light = new THREE.PointLight(0xffa552, 0, 15, 1.7); this.root.add(this.light); // von Anfang an da, sonst baut three beim Hausbau alle Shader neu
    this.sites = findHomeSites(ctx.world, (x, z, d) => !!ctx.seaLife?.L.solidNear(x, z, d)).map(s => ({ ...s, found: false }));
    for (const s of this.sites) { const b = new Build(hashString(s.name)); (s.type === 'ruine' ? ruin : cove)(ctx.world, s, b, this.boxes); const m = new THREE.Mesh(b.done(), this.mat); m.position.set(s.x, s.y, s.z); m.rotation.y = s.heading; m.castShadow = m.receiveShadow = true; this.root.add(m); this.clear(s, 9.5, 8, 34); }
    ctx.terrain.structures = this;
  }
  // räumt Bewuchs vom Bauplatz; view = Länge der freien Schneise vor der Tür
  clear(pose, hx, hz, view = hz + 2) { const T = this.ctx.terrain; for (const o of T.objs) if (!o.gone && Math.abs(o.x - pose.x) < view + 12 && Math.abs(o.z - pose.z) < view + 12) { const [x, z] = toLocal(pose, o.x, o.z); if (z < hz + o.r && z > -view - o.r && Math.abs(x) < hx + o.r + Math.max(0, -z - hz) * 0.3) T.remove(o); } }

  // ---- Haken für Terrain: Boden, Hindernisse, Gras
  groundAt(x, z) { // Veranda und Stufen, sonst null
    const h = this.home; if (!h || Math.abs(x - h.x) > 9 || Math.abs(z - h.z) > 9) return null; const [lx, lz] = toLocal(h, x, z);
    if (Math.abs(lx) <= W && lz >= FRONT && lz <= B) return h.floor + 0.05;
    if (Math.abs(lx) <= D.stepHalfWidth && lz < FRONT && lz > FRONT - D.steps) return Math.max(this.ctx.world.heightAt(x, z), lerp(h.floor + 0.05, h.floor - h.drop, (FRONT - lz) / D.steps));
    return null;
  }
  collide(x, z, r) {
    const push = b => { const [lx, lz] = toLocal(b, x, z), dx = b.hx + r - Math.abs(lx), dz = b.hz + r - Math.abs(lz); if (dx <= 0 || dz <= 0) return; [x, z] = dx < dz ? toWorld(b, lx + Math.sign(lx || 1) * dx, lz) : toWorld(b, lx, lz + Math.sign(lz || 1) * dz); };
    for (const b of this.boxes) if (Math.abs(x - b.x) < 9 && Math.abs(z - b.z) < 9) push(b); if (this.home) push(this.home); return [x, z];
  }
  covers(x, z) { const h = this.home; if (!h || Math.abs(x - h.x) > 9 || Math.abs(z - h.z) > 9) return false; const [lx, lz] = toLocal(h, x, z); return Math.abs(lx) < W + 0.3 && lz > FRONT - D.steps && lz < B + 0.3; }

  // ---- Platzieren
  get siteHere() { return this.home && this.home.site >= 0 ? this.sites[this.home.site] : null; }
  toggle() {
    const c = this.ctx, p = c.player; if (this.placing) return this.cancel(); if (p.mode !== 'land') return;
    if (!this.home && p.wood < D.wood) return c.toast(`Dein Haus braucht ${D.wood} Holz. Du hast ${p.wood}. Fälle Bäume mit der Axt.`);
    this.placing = { turn: 0, x: 0, z: 0, heading: 0, check: null, site: -1 }; c.toast(this.home ? 'Umziehen: Such einen Platz und klick. Das kostet nichts.' : 'Such einen Platz für dein Haus und klick.', 5);
  }
  cancel() { this.placing = null; this.ghost.visible = false; }
  aim(dt) { // Vorschau folgt dem Blick, rastet an freien Plätzen ein
    const c = this.ctx, p = c.player, g = this.placing, I = c.input; if (p.mode !== 'land') return this.cancel();
    g.turn += ((I.down.has('KeyQ') ? 1 : 0) - (I.down.has('KeyE') ? 1 : 0)) * 1.6 * dt; g.x = p.pos.x - Math.sin(p.yaw) * D.placeDistance; g.z = p.pos.z - Math.cos(p.yaw) * D.placeDistance; g.heading = p.yaw + Math.PI + g.turn;
    g.site = this.sites.findIndex(s => Math.hypot(s.x - g.x, s.z - g.z) < D.snap); if (g.site >= 0) { const s = this.sites[g.site]; g.x = s.x; g.z = s.z; g.heading = s.heading; }
    g.check = checkSpot(c.world, g); const [lx, lz] = toLocal(g, p.pos.x, p.pos.z); if (g.check.ok && Math.abs(lx) < W + 0.5 && lz > FRONT - 0.3 && lz < B + 0.5) { g.check.ok = false; g.check.reason = 'Geh ein Stück zurück'; }
    if (g.check.ok && g.site < 0 && this.boxes.some(b => { const [x, z] = toLocal(g, b.x, b.z); return Math.abs(x) < W + b.hx && z > FRONT - b.hx && z < B + b.hx; })) { g.check.ok = false; g.check.reason = 'Hier steht schon etwas'; }
    this.ghost.visible = true; this.ghost.position.set(g.x, g.check.floor, g.z); this.ghost.rotation.y = g.heading; this.ghostMat.color.set(!g.check.ok ? 0xe0604a : g.site >= 0 ? 0xffcf6a : 0x7fe0a0);
    const set = I.clicked.left || I.pressed.has('KeyF'), stop = I.clicked.right; I.clicked.left = I.clicked.right = false; I.pressed.delete('KeyF'); I.buttons.left = I.buttons.right = false;
    if (stop) return this.cancel(); if (!set) return; if (!g.check.ok) return c.toast(g.check.reason + '. Hier geht es nicht.', 2);
    const first = !this.home; if (first) p.wood -= D.wood; this.cancel(); this.settle(g.x, g.z, g.heading, g.site); this.arrive(first);
  }
  settle(x, z, heading, site = -1) {
    const c = this.ctx, k = checkSpot(c.world, { x, z, heading }); this.model?.traverse(o => { o.geometry?.dispose(); }); if (this.model) this.root.remove(this.model);
    const [sx, sz] = toWorld({ x, z, heading }, 0, FRONT - D.steps), h = this.home = { x, z, heading, hx: W + 0.1, hz: B + 0.1, floor: k.floor, drop: k.floor - c.world.heightAt(sx, sz), site };
    const g = this.model = new THREE.Group(); g.position.set(x, k.floor, z); g.rotation.y = heading; this.root.add(g);
    const m = new THREE.Mesh(houseGeometry(Math.max(h.drop, k.floor - k.low)), this.mat); m.castShadow = m.receiveShadow = true; g.add(m);
    if (Math.abs(k.floor - k.low - h.drop) > 0.02) { m.geometry.dispose(); m.geometry = houseGeometry(h.drop); const b = new Build(5); b.box(0, -1.6, (B + FRONT) / 2, W * 2 - 0.3, 3, B - FRONT - 0.3, mul(STONE, 0.8)); const s = new THREE.Mesh(b.done(), this.mat); s.receiveShadow = true; g.add(s); }
    for (const wx of [-2, 2]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.86), this.windowMat); w.position.set(wx, 1.37, -B + 0.08); w.rotation.y = Math.PI; g.add(w); }
    this.shields = c.world.runes.map((r, i) => { const b = new Build(40 + i), col = [hex('#c8962e'), hex('#2f6f86'), hex('#8f2f25')][i % 3], n = 12; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, d = (k + 1) / n * 6.2832, P = (q, r, z) => [Math.cos(q) * r, Math.sin(q) * r, z]; b.tri([0, 0, -0.1], P(d, 0.36, -0.04), P(a, 0.36, -0.04), k % 6 < 3 ? col : hex('#d9cba4')); b.quad(P(a, 0.36, -0.04), P(d, 0.36, -0.04), P(d, 0.42, 0), P(a, 0.42, 0), hex('#3a3a3c')); } b.blob(0, 0, -0.11, 0.1, 0.1, 0.06, 1, 0, () => hex('#8d9093')); const s = new THREE.Mesh(b.done(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); s.position.set((i - (c.world.runes.length - 1) / 2) * 1.05, 3.0 + (i === 1 ? 0.5 : 0), -B - 0.02); s.castShadow = true; s.visible = false; g.add(s); return s; }); // Fundstücke der Reise
    const [lx, lz] = toWorld(h, 0.95, -B - 0.6); this.light.position.set(lx, k.floor + 2, lz); this.clear(h, W + 0.8, B + 0.8); c.terrain.regrass?.();
  }
  arrive(first) {
    const c = this.ctx, s = this.siteHere, h = this.home; for (let i = 0; i < 26; i++) { const [x, z] = toWorld(h, (Math.random() * 2 - 1) * 4.2, FRONT + Math.random() * 7.5); c.fx?.dust({ x, y: h.floor - 0.2, z }, 2, { size: 0.5 }); } c.fx?.shake?.(0.3); c.audio?.play('baum', { x: h.x, z: h.z }); c.audio?.play('rune');
    let t = first ? 'Dein Haus steht. Hier wachst du künftig wieder auf.' : 'Umgezogen. Hier wachst du künftig wieder auf.';
    if (s?.type === 'ruine') { c.explore?.reveal(h.x, h.z, D.reveal); t += ` Von „${s.name}“ überblickst du das ganze Umland.`; }
    if (s?.type === 'bucht') { this.moor(); t += ` In „${s.name}“ liegt dein Boot ab jetzt nach jeder Rast bereit.`; } c.toast(t, 8);
  }
  moor() { const s = this.siteHere, b = this.ctx.boat; if (s?.boat && this.ctx.player.mode !== 'boot') { b.place(s.boat.x, s.boat.z, s.boat.heading); b.moored = { ...s.boat }; } }

  // ---- Nutzen
  interact(x, z) {
    if (this.placing || !this.home) return null; const [lx, lz] = toLocal(this.home, x, z); if (Math.abs(lx) > 1.3 || lz > -B || lz < FRONT - 0.2) return null;
    return { label: 'Ausruhen', act: () => this.rest() };
  }
  rest() {
    const c = this.ctx, p = c.player; if ((c.enemies?.list || []).some(e => !e.dead && e.pos.distanceTo(p.pos) < D.rest.foeRadius)) return c.toast('Hier sind Gegner in der Nähe. So findest du keine Ruhe.', 3);
    const night = Math.abs(c.day - 0.5) > 0.24; p.hp = p.maxHp; this.rested = D.rest.seconds; if (night) c.day = 0.3; p.maxStamina = this.baseStamina + D.rest.stamina; p.stamina = p.maxStamina; this.moor(); c.audio?.play('beere');
    c.toast(`${night ? 'Du hast bis zum Morgen geschlafen.' : 'Du hast dich ausgeruht.'} Volles Leben und ${D.rest.seconds / 60} Minuten lang mehr Ausdauer.`, 5);
  }
  spawn() { const h = this.home; if (!h) return null; this.moor(); const [x, z] = toWorld(h, 0, FRONT + 0.7); return { x, z, heading: h.heading }; } // vor der Tür, Blick nach draußen
  prompt() { const g = this.placing; return !g ? '' : g.check && !g.check.ok ? g.check.reason : g.site >= 0 ? `${KIND[this.sites[g.site].type]} „${this.sites[g.site].name}“: Haus hier errichten` : 'Haus hier errichten (Q/E drehen, N abbrechen)'; }
  get status() { return this.rested > 0 ? `, ausgeruht ${Math.floor(this.rested / 60)}:${String(Math.floor(this.rested % 60)).padStart(2, '0')}` : ''; }

  update(dt) {
    const c = this.ctx, p = c.player, h = this.home; this.t += dt; if (this.rested > 0) this.rested = Math.max(0, this.rested - dt); p.maxStamina = this.baseStamina + (this.rested > 0 ? D.rest.stamina : 0); p.stamina = Math.min(p.stamina, p.maxStamina);
    for (const s of this.sites) if (!s.found && Math.hypot(s.x - p.pos.x, s.z - p.pos.z) < D.discover) { s.found = true; c.toast(`${KIND[s.type]} „${s.name}“ entdeckt. Ein guter Platz für dein Haus (N).`, 6); }
    if (!h) return; const night = smooth(0.17, 0.27, Math.abs(c.day - 0.5)); this.windowMat.color.setRGB(lerp(0.03, 1.25, night), lerp(0.045, 0.52, night), lerp(0.055, 0.12, night)); this.light.intensity = night * (17 + Math.sin(this.t * 9) * 0.8 + Math.sin(this.t * 23) * 0.6);
    this.shields.forEach((s, i) => s.visible = !!c.terrain.runes[i]?.active);
    if (Math.hypot(h.x - c.focus.x, h.z - c.focus.z) < 220 && (this.smoke -= dt) < 0) { this.smoke = 0.35; const k = lerp(0.6, 0.12, night), [x, z] = toWorld(h, -1.5, 1.1), w = c.wind; c.fx?.soft?.add(x, h.floor + 6.7, z, Math.cos(w.dir) * w.speed * 0.12, 0.9, Math.sin(w.dir) * w.speed * 0.12, 4.5, 0.22, 0.45, 0, k, k, k, 0.13, 0, 0.05); }
  }
  camera() { // Kamera bleibt vor den Hauswänden
    const h = this.home, cam = this.ctx.camera, p = this.ctx.player; if (!h || p.mode === 'boot' || Math.hypot(cam.position.x - h.x, cam.position.z - h.z) > 14) return;
    const a = [p.pos.x, p.pos.y + 1.55, p.pos.z], b = cam.position.toArray(), [ax, az] = toLocal(h, a[0], a[2]), [bx, bz] = toLocal(h, b[0], b[2]), hit = (hx, z0, z1, y0, y1) => { let t0 = 0, t1 = 1; for (const [s, e, lo, hi] of [[ax, bx, -hx, hx], [az, bz, z0, z1], [a[1] - h.floor, b[1] - h.floor, y0, y1]]) { const d = e - s; if (Math.abs(d) < 1e-6) { if (s < lo || s > hi) return 1; continue; } const u = (lo - s) / d, v = (hi - s) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } return t0 < t1 ? t0 : 1; };
    const t = Math.min(hit(W + 0.25, -B - 0.25, B + 0.25, -3, WALL + 0.2), hit(W + OUT + 0.2, FRONT - 0.6, B + 0.8, WALL - 0.35, RIDGE)); if (t < 1) { const k = Math.max(0.12, t - 0.04); cam.position.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)); cam.updateMatrixWorld(); }
  }
  drawMap(cv) { // Symbole über der Seekarte
    const g = cv.getContext('2d'), S = Math.min(cv.width, cv.height), w = this.ctx.world, u = S / 700, X = this.ctx.explore; const at = (o, f) => { g.save(); g.translate((cv.width - S) / 2 + (o.x + w.half) / (2 * w.half) * S, (cv.height - S) / 2 + (o.z + w.half) / (2 * w.half) * S); g.scale(u, u); f(); g.restore(); };
    const ink = (path, fill) => { g.beginPath(); path(); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(245,236,210,.9)'; g.stroke(); g.fillStyle = fill; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#2a2018'; g.stroke(); };
    this.sites.forEach((s, i) => { if (this.home?.site === i || !(s.found || X?.all)) return; at(s, () => s.type === 'ruine' ? ink(() => { for (const [x, y] of [[-8, 7], [-8, -7], [-4, -7], [-4, -2], [0, -2], [0, -5], [4, -5], [4, 1], [8, 1], [8, 7]]) g.lineTo(x, y); }, '#8d8c84') : ink(() => { g.arc(0, 0, 8, 0.35, Math.PI - 0.35); g.arc(0, -4, 7, Math.PI - 0.6, 0.6, true); }, '#4d8398')); });
    if (this.home) at(this.home, () => ink(() => { for (const [x, y] of [[-10, 0], [0, -10], [10, 0], [7, 0], [7, 9], [-7, 9], [-7, 0]]) g.lineTo(x, y); }, '#b3261e'));
  }
  save() { const h = this.home; return { h: h && [h.x, h.z, h.heading, h.site], found: this.sites.map(s => s.found), rested: Math.round(this.rested) }; }
  load(s) { if (!s) return; s.found?.forEach((f, i) => { if (this.sites[i]) this.sites[i].found = f; }); this.rested = s.rested || 0; const k = s.h && checkSpot(this.ctx.world, { x: s.h[0], z: s.h[1], heading: s.h[2] }); if (k && (k.ok || k.boggy)) this.settle(...s.h); } // ein Haus von früher bleibt auch im neuen Moor stehen
}
