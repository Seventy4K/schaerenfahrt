// Kampfplatz des Bosses: ebener, erreichbarer Ort im festen Kern der Welt. Nur aus dem Seed, ohne die Welt zu verändern.
import data from '../data/boss.json';
import { reachable } from './homesites.js';
const A = data.arena, TAU = Math.PI * 2;

/** -> { x, z, y, heading, uneven }. avoid: [{x, z}] Plätze, die frei bleiben (Bauplätze). blocked(x, z, d) meldet Riffe und Wracks */
export function findArena(world, avoid = []) {
  const { N, H, cell, half, start, runes } = world, { reach } = reachable(world), rim = (world.core ?? half) - A.clear - 12, list = [], off = [];
  for (const r of [6, 11, 16, 19]) for (let i = 0; i < 12; i++) off.push([Math.cos(i / 12 * TAU) * r, Math.sin(i / 12 * TAU) * r]);
  const dist = (a, x, z) => Math.hypot(a.x - x, a.z - z), mx = runes.reduce((s, r) => s + r.x, 0) / runes.length, mz = runes.reduce((s, r) => s + r.z, 0) / runes.length;
  for (let j = 6; j < N - 6; j += 3) for (let i = 6; i < N - 6; i += 3) {
    const c = j * N + i, h = H[c]; if (!reach[c] || h < 1.8) continue; const x = -half + i * cell, z = -half + j * cell; if (Math.hypot(x, z) > rim || world.moorAt(x, z) > 0.05) continue;
    let lo = h, hi = h, river = 0; for (const [a, b] of off) { const y = world.heightAt(x + a, z + b); if (y < lo) lo = y; if (y > hi) hi = y; if (hi - lo > 9 || lo < 0.7) break; }
    if (hi - lo > 9 || lo < 0.7) continue; for (let k = 0; k < 12; k++) river = Math.max(river, world.riverAt(x + off[24 + k][0], z + off[24 + k][1])); if (Math.max(river, world.riverAt(x, z)) > 0.5) continue;
    list.push({ x, z, y: h, uneven: hi - lo, ds: dist(start, x, z), dr: Math.min(...runes.map(r => dist(r, x, z))), da: avoid.length ? Math.min(...avoid.map(s => dist(s, x, z))) : 999, dm: Math.hypot(x - mx, z - mz) });
  }
  // Möglichst eben und zwischen den Runensteinen; Bedingungen werden nur gelockert, wenn die Welt nichts Passendes hat
  for (const k of [1, 0.75, 0.5, 0.3, 0]) {
    let best = null, bs = 1e9; for (const q of list) { if (q.uneven > A.maxUneven + (1 - k) * 4 || q.ds < A.startDistance * k || q.dr < Math.max(22, A.runeDistance * k) || q.da < Math.max(24, A.siteDistance * k)) continue; const s = q.uneven * 3 + q.dm / 60; if (s < bs) { bs = s; best = q; } }
    if (best) { const h = Math.atan2(-(start.x - best.x), -(start.z - best.z)); return { x: best.x, z: best.z, y: best.y, uneven: best.uneven, heading: h }; }
  }
  return null;
}
/** Steine im Umriss eines Schiffs, Bug nach heading: [{ x, z, h (Höhe), a (Blick zur Mitte), stem }] */
export function shipStones(p) {
  const out = [], n = A.stones, c = Math.cos(p.heading), s = Math.sin(p.heading), put = (lx, lz, h, stem) => out.push({ x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, h, stem, a: p.heading + Math.atan2(-lx, -lz) });
  put(0, -A.long, 4.6, true); put(0, A.long, 3.7, true);
  for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, u = ((i >> 1) + 0.5) / (n / 2) * 2 - 1, lz = u * A.long * 0.86; put(side * A.wide * Math.sqrt(1 - Math.abs(u * 0.93) ** 2.4), lz, 1.7 + 1.2 * Math.abs(u) ** 1.5 + 0.25 * Math.sin(i * 7.3), false); }
  return out;
}
