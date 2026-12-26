// Wo die Tiere der großen Halle leben. Deterministisch aus dem Seed, ohne Grafik. Anlegeplätze, Feuer und Häuser bleiben frei, an der Einfahrt lebt nichts.
import D from '../data/tiere.json';
import { hashString, rng } from './noise.js';
import { spots } from './hohlraum.js';
export const south = cav => D.south + (cav.plan?.rim ?? -248) + 248; // dahinter liegt die Kante
// Nebelstelzer waten: tiefer als andere Tiere, aber nur dort, wo über ihnen Platz ist und das Fahrwasser frei bleibt
export const wade = (cav, x, z) => { const h = cav.heightAt(x, z); return h > -2.4 && h < 5 && z > south(cav) && Math.abs(x - (cav.plan?.lane(z) ?? 4)) > D.channel && cav.sample(x, h + 5, z) > 2 && cav.sample(x, h + 12, z) > 3; };
export const wadeLine = (cav, a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 2.5); for (let i = 0; i <= n; i++) if (!wade(cav, a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; };
// lands: [{ id, x, z, r, start, fire }] -> [{ type, x, z, land, cells? }]
export function herd(cav, seed, lands, huts = []) {
  const r = rng(hashString(seed + '|tiere')), out = [], C = D.clear;
  for (const l of lands) {
    const n = D.herd[l.id] || {}, wish = [], a0 = r() * 6.283, taken = [{ ...l.start, r: C.start }, { ...l.fire, r: C.fire }, ...huts.map(h => ({ ...h, r: C.hut })), { x: 0, z: south(cav) - 5000, r: 5000 }];
    for (let i = 0; i < (n.olm || 0); i++) { const a = a0 + i * 2.4 + r(); wish.push({ type: 'olm', x: l.x + Math.cos(a) * l.r * 0.85, z: l.z + Math.sin(a) * l.r * 0.85 }); }
    const b = a0 + 1.2 + r() * 2, q = l.r * 0.55; for (let i = 0; i < (n.schrecke || 0); i++) wish.push({ type: 'schrecke', x: l.x + Math.cos(b) * q + (r() - 0.5) * 8, z: l.z + Math.sin(b) * q + (r() - 0.5) * 8 });
    for (const s of spots(cav, { ...l.start, top: 6.4 }, wish, taken)) if (taken.every(t => Math.hypot(t.x - s.x, t.z - s.z) >= t.r - 0.01)) out.push({ ...s, land: l.id });
    for (let i = 0; i < (n.stelzer || 0); i++) { // steht am liebsten an dem Ufer, das man von der Einfahrt aus sieht
      const cells = [], G = 5, m = Math.ceil(l.r * 1.6 / G); for (let u = -m; u <= m; u++) for (let v = -m; v <= m; v++) { const x = l.x + u * G, z = l.z + v * G; if (wade(cav, x, z) && [0, 1, 2, 3].every(k => wade(cav, x + Math.cos(k * 1.571) * 3, z + Math.sin(k * 1.571) * 3)) && taken.every(t => Math.hypot(t.x - x, t.z - z) > Math.min(t.r, t.r > 99 ? 1e9 : 12))) cells.push({ x, z }); }
      if (!cells.length) continue; const tx = l.x + ((cav.plan?.lane(l.z) ?? 4) - l.x) * 0.35, tz = l.z + l.r * 0.9, d = c => Math.hypot(c.x - tx, c.z - tz), home = cells.reduce((p, c) => d(c) < d(p) ? c : p); out.push({ type: 'stelzer', ...home, land: l.id, cells });
    }
  }
  return out;
}
