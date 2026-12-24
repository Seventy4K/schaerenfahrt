// Belebtes Meer, reine Logik: verteilt Treibgut, Wracks, Riffe, Fischschwärme und Nebelbänke deterministisch aus dem Seed.
// Kennt von der Welt nur seed, half, heightAt, start, boatSpot und runes, ändert sie nicht.
import data from '../data/sealife.json';
import { clamp, hashString, rng, smooth } from './noise.js';
const S = 12, CELL = 16, KINDS = data.flotsam.kinds;

export class SeaLayout {
  constructor(world) {
    this.world = world; this.data = data; const r = this.r = rng(hashString(world.seed + '|meer'));
    this.findSea(); this.reefs = []; this.wrecks = []; this.shoals = []; this.banks = []; this.flotsam = []; this.grid = new Map();
    const s = world.boatSpot, h = world.heightAt, far = (list, x, z, d) => list.every(o => Math.hypot(o.x - x, o.z - z) >= d), toStart = (x, z) => Math.hypot(x - s.x, z - s.z);
    const pick = (n, list, ok, make, tries = 1500) => { for (let t = 0; t < tries && list.length < n; t++) { const q = this.sea[r() * this.sea.length | 0], x = q[0] + (r() - 0.5) * S, z = q[1] + (r() - 0.5) * S; if (ok(x, z, t / tries)) list.push(make(x, z)); } };

    // Wracks: flacher Grund, aber nah genug an tiefem Wasser, um heranzusegeln
    const W = data.wrecks, cand = []; const c = Math.floor(world.half / 6);
    for (let j = -c + 6; j < c - 6; j++) for (let i = -c + 6; i < c - 6; i++) { const x = i * 6, z = j * 6, y = h(x, z); if (y < -W.depth[0] && y > -W.depth[1] && this.isSea(x, z, 1) && toStart(x, z) > W.startDistance && far(world.runes, x, z, 25)) cand.push([x, z]); }
    for (let t = 0; t < 3000 && this.wrecks.length < W.count && cand.length; t++) {
      const [x, z] = cand[r() * cand.length | 0], first = !this.wrecks.length && t < 1200; // das erste Wrack liegt in Reichweite der ersten Fahrt
      if ((first && toStart(x, z) > 330) || !far(this.wrecks, x, z, W.distance)) continue;
      let a = 0, best = 0; for (let k = 0; k < 16; k++) { const b = k / 16 * Math.PI * 2, y = h(x + Math.cos(b) * 14, z + Math.sin(b) * 14); if (y < best) { best = y; a = b; } }
      if (best > -2.6) continue;
      const w = { id: `${Math.round(x)}_${Math.round(z)}`, x, z, y: h(x, z), rot: -a + (r() - 0.5) * 0.9, roll: (r() < 0.5 ? -1 : 1) * (0.2 + r() * 0.22), pitch: (r() - 0.5) * 0.16, looted: false };
      this.wrecks.push(w); const cx = Math.cos(w.rot), sz = -Math.sin(w.rot); // Längsachse des Rumpfs
      for (const u of [-3.4, -1.2, 1.2, 3.4]) this.addSolid({ x: x + cx * u, z: z + sz * u, r: Math.abs(u) > 2 ? 1.3 : 1.7, top: 0.9, wreck: true });
    }
    // Riffe: Felsgruppen in mäßig tiefem Wasser, immer mit offenem Wasser ringsum
    const R = data.reefs;
    pick(R.count, this.reefs, (x, z) => { const y = h(x, z); if (y > -R.depth[0] || y < -R.depth[1] || toStart(x, z) < R.startDistance || !far(this.reefs, x, z, R.distance) || !far(this.wrecks, x, z, 45)) return false;
      let open = 0; for (let k = 0; k < 16; k++) if (h(x + Math.cos(k * 0.3927) * 32, z + Math.sin(k * 0.3927) * 32) < -2) open++; return open >= 11; }, (x, z) => {
      const n = R.rocks[0] + (r() * (R.rocks[1] - R.rocks[0] + 1) | 0), dir = r() * 6.283, rocks = [];
      for (let i = 0; i < n; i++) { const u = (i / (n - 1) - 0.5) * 24 + (r() - 0.5) * 4, v = (r() - 0.5) * 9, q = { x: x + Math.cos(dir) * u - Math.sin(dir) * v, z: z + Math.sin(dir) * u + Math.cos(dir) * v, r: 1.2 + r() * 1.7, top: i % 3 === 0 ? -0.15 - r() * 0.35 : 0.5 + r() * 1.9, seed: r() }; if (h(q.x, q.z) > -1) continue; rocks.push(q); this.addSolid(q); }
      return { x, z, rocks }; }, 6000);
    const F = data.fog; pick(F.count, this.banks, (x, z, u) => toStart(x, z) > F.startDistance && far(this.banks, x, z, F.distance * (1 - u * 0.5)) && Math.max(Math.abs(x), Math.abs(z)) < world.half - 90, (x, z) => ({ x, z, hx: x, hz: z, ph: r() * 6.283 }));
    const C = data.shoals, clear = (x, z, d) => { for (let k = 0; k < 8; k++) if (h(x + Math.cos(k * 0.785) * d, z + Math.sin(k * 0.785) * d) > -2.5) return false; return h(x, z) < -3 && !this.solidNear(x, z, 4); };
    pick(1, this.shoals, (x, z) => { const d = toStart(x, z); return d > 70 && d < 190 && clear(x, z, 8); }, (x, z) => ({ x, z, ph: r() * 6.283 }));
    pick(C.count, this.shoals, (x, z, u) => far(this.shoals, x, z, C.distance * (1 - u * 0.5)) && clear(x, z, 8), (x, z) => ({ x, z, ph: r() * 6.283 }));
    // Treibgut: etwas nahe am Start, je zwei Teile bei Schwärmen und im Nebel, der Rest verstreut
    const G = data.flotsam, put = (ok, n) => pick(this.flotsam.length + n, this.flotsam, (x, z, u) => far(this.flotsam, x, z, 28 * (1 - u * 0.6)) && clear(x, z, 7) && ok(x, z), (x, z) => this.piece(x, z), 9000);
    put((x, z) => { const d = toStart(x, z); return d > 28 && d < 130; }, G.nearStart); if (this.flotsam[0]) this.flotsam[0].kind = 'kiste'; // Proviant gleich auf der ersten Fahrt
    for (const o of this.shoals) put((x, z) => Math.hypot(x - o.x, z - o.z) < 32, 1);
    for (const o of this.banks) put((x, z) => Math.hypot(x - o.x, z - o.z) < 62, 2);
    put(() => true, Math.max(0, G.count - this.flotsam.length));
  }
  piece(x, z) { const r = this.r; return { kind: KINDS[r() * KINDS.length | 0], x, z, hx: x, hz: z, rot: r() * 6.283, ph: r() * 6.283, vx: 0, vz: 0, gone: 0 }; }
  // Offenes Meer = alles, was vom Startsteg aus mit dem Boot erreichbar ist (keine Bergseen)
  findSea() {
    const w = this.world, n = this.n = Math.floor(2 * w.half / S), m = this.mask = new Uint8Array(n * n), q = []; this.sea = [];
    const at = v => clamp(Math.floor((v + w.half) / S), 1, n - 2), pos = i => (i + 0.5) * S - w.half, si = at(w.boatSpot.x), sj = at(w.boatSpot.z);
    let best = null; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const i = clamp(si + a, 1, n - 2), j = clamp(sj + b, 1, n - 2); if (w.heightAt(pos(i), pos(j)) < -2 && (!best || a * a + b * b < best[2])) best = [i, j, a * a + b * b]; }
    if (!best) return; m[best[1] * n + best[0]] = 1; q.push(best);
    for (let k = 0; k < q.length; k++) { const [i, j] = q[k]; this.sea.push([pos(i), pos(j)]); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x < 2 || y < 2 || x > n - 3 || y > n - 3 || m[y * n + x] || Math.hypot(pos(x), pos(y)) > (w.core ?? 1e9) - 22 || w.heightAt(pos(x), pos(y)) > -2) continue; m[y * n + x] = 1; q.push([x, y]); } }
  }
  isSea(x, z, pad = 0) { const n = this.n, h = this.world.half, i = Math.floor((x + h) / S), j = Math.floor((z + h) / S); for (let b = -pad; b <= pad; b++) for (let a = -pad; a <= pad; a++) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < n && v < n && this.mask[v * n + u]) return true; } return false; }
  addSolid(o) { o.base = this.world.heightAt(o.x, o.z); const e = o.r + 0.1; for (let j = Math.floor((o.z - e) / CELL); j <= Math.floor((o.z + e) / CELL); j++) for (let i = Math.floor((o.x - e) / CELL); i <= Math.floor((o.x + e) / CELL); i++) { const k = i * 4096 + j; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(o); } }
  // Wandelring (core/wandelsturm.js): überstrichenes verschwindet, Neues kommt dazu. Liefert, was sich an der Darstellung ändert
  reshape(d) {
    const out = o => o.slice !== undefined && !d.live(o.slice), old = { wrecks: this.wrecks.filter(out), reefs: this.reefs.filter(out), flotsam: this.flotsam.filter(out) }; for (const k in old) if (old[k].length) this[k] = this[k].filter(o => !out(o));
    const dead = new Set([...old.wrecks.flatMap(w => w.solids), ...old.reefs.flatMap(r => r.rocks)]); if (dead.size) for (const [k, l] of this.grid) if (l.some(o => dead.has(o))) this.grid.set(k, l.filter(o => !dead.has(o)));
    for (const w of d.wrecks) { const c = Math.cos(w.rot), s = -Math.sin(w.rot); w.solids = [-3.4, -1.2, 1.2, 3.4].map(u => ({ x: w.x + c * u, z: w.z + s * u, r: Math.abs(u) > 2 ? 1.3 : 1.7, top: 0.9, wreck: true })); w.solids.forEach(o => this.addSolid(o)); this.wrecks.push(w); }
    for (const r of d.reefs) { r.rocks.forEach(o => this.addSolid(o)); this.reefs.push(r); } this.flotsam.push(...d.flotsam); return { old, neu: d };
  }
  solidNear(x, z, d) { let best = null, bd = d; const c = Math.ceil(d / CELL), i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL); for (let j = j0 - c; j <= j0 + c; j++) for (let i = i0 - c; i <= i0 + c; i++) for (const o of this.grid.get(i * 4096 + j) || []) { const e = Math.hypot(o.x - x, o.z - z) - o.r; if (e < bd) { bd = e; best = o; } } return best; }
  // Grund für das Boot: Gelände plus Felsen und Wrackteile
  heightAt(x, z) {
    let y = this.world.heightAt(x, z); const l = this.grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)); if (!l) return y;
    for (const o of l) { const dx = x - o.x, dz = z - o.z, d2 = (dx * dx + dz * dz) / (o.r * o.r); if (d2 < 1) y = Math.max(y, o.base + (o.top - o.base) * (1 - d2 * d2)); } return y;
  }
  collide(x, z, radius) { // Figur beim Schwimmen: aus Felsen und Wrackteilen herausschieben
    const l = this.grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)); if (l) for (const o of l) { if (o.top < 0) continue; const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r * 0.92 + radius; if (d < m && d > 1e-4) { x = o.x + dx / d * m; z = o.z + dz / d * m; } } return [x, z];
  }
  fogAt(x, z) { let f = 0; for (const b of this.banks) f = Math.max(f, 1 - smooth(0.5, 1.05, Math.hypot(x - b.x, z - b.z) / data.fog.radius)); return f; }
  // Lässt Treibgut und Nebel wandern. px/pz: Figur, damit Nachschub nie vor den Augen auftaucht
  update(dt, t, px, pz) {
    for (const b of this.banks) { b.x = b.hx + Math.sin(t * 0.011 + b.ph) * data.fog.wander; b.z = b.hz + Math.cos(t * 0.008 + b.ph * 1.7) * data.fog.wander; }
    for (const f of this.flotsam) {
      if (f.gone > 0) { f.gone -= dt; if (f.gone <= 0) { let ok = false; for (let k = 0; k < 40 && !ok; k++) { const q = this.sea[this.r() * this.sea.length | 0]; if (Math.hypot(q[0] - px, q[1] - pz) > 170 && this.world.heightAt(q[0], q[1]) < -2 && !this.solidNear(q[0], q[1], 4)) { Object.assign(f, this.piece(q[0], q[1])); ok = true; } } if (!ok) f.gone = 5; } continue; }
      const k = Math.exp(-dt * 0.5), gx = f.hx + Math.sin(t * 0.05 + f.ph) * data.flotsam.drift, gz = f.hz + Math.cos(t * 0.037 + f.ph) * data.flotsam.drift;
      f.vx = f.vx * k + (gx - f.x) * 0.02 * dt; f.vz = f.vz * k + (gz - f.z) * 0.02 * dt; const x = f.x + f.vx * dt, z = f.z + f.vz * dt; if (this.world.heightAt(x, z) < -0.8) { f.x = x; f.z = z; } else f.vx = f.vz = 0;
    }
  }
}
