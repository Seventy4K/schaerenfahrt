// Nistplätze an Decke, Wänden und Säulen der großen Halle. Deterministisch aus dem Seed, ohne Grafik: Strahlen durch die Raumfunktion finden den Fels.
import D from '../data/flieger.json'; import T from '../data/tiere.json';
import { hashString, rng } from './noise.js';
// Erster Fels auf dem Weg von o in Richtung d (Einheitsvektor) -> { x, y, z, n, dist } oder null. n zeigt vom Fels weg
export function ray(cav, o, d, max) {
  const S = cav.sample, B = cav.box, at = t => S(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (at(0) < 0.5) return null; let a = 0, t = 0; while (t < max) { a = t; t += Math.max(0.8, Math.min(3, at(t) * 0.5)); if (at(t) < 0) break; } if (t >= max) return null;
  for (let i = 0; i < 10; i++) { const m = (a + t) / 2; if (at(m) < 0) t = m; else a = m; } const p = o.map((v, k) => v + d[k] * a), e = 1.5, g = [0, 1, 2].map(k => { const u = [...p], v = [...p]; u[k] += e; v[k] -= e; return S(...u) - S(...v); }), l = Math.hypot(...g) || 1;
  if (p[0] < B.x[0] + 8 || p[0] > B.x[1] - 8 || p[1] > B.y[1] - 8 || p[2] < T.south + (cav.plan?.rim ?? -248) + 248 || p[2] > 30) return null; return { x: p[0], y: p[1], z: p[2], n: g.map(v => v / l), dist: a };
}
const dir = (a, up) => { const c = Math.sqrt(1 - up * up); return [Math.cos(a) * c, up, Math.sin(a) * c]; };
// Kolonien der Glimmflügler: hoch genug für den Überblick, nah genug, dass man sie hängen sieht. -> [{ x, y, z, n, spots: [{ x, y, z, n }] }]
export function colonies(cav, seed) {
  const r = rng(hashString(seed + '|nester')), out = []; const neu = cav.plan?.form > 1; /* enge Hallen brauchen mehr Versuche */ for (let k = 0; k < (neu ? 3000 : 900) && out.length < D.schwarm.colonies; k++) {
    const o = [4 + (r() - 0.5) * 60, 12 + r() * 10, 0 - r() * (cav.plan?.K > 1 ? 525 : 215)]; if (neu) o[0] = cav.plan.lane(o[2]) + (o[0] - 4) * cav.plan.fly * cav.plan.K; const c = ray(cav, o, dir(r() * 6.283, 0.2 + 0.55 * r()), 130 * (cav.plan?.K || 1)); if (!c || c.y < 22 || c.y > 78 || c.n[1] > 0.15 || out.some(q => Math.hypot(q.x - c.x, q.z - c.z) < (k < 900 ? 48 : 32))) continue;
    const f = [c.x + c.n[0] * 7, c.y + c.n[1] * 7, c.z + c.n[2] * 7], spots = []; for (let i = 0; i < 260 && spots.length < D.schwarm.each; i++) { const q = 8 * Math.sqrt(r()), a = r() * 6.283, b = r() * 2 - 1, v = [Math.cos(a) * q, b * q * 0.7, Math.sin(a) * q], s = v[0] * c.n[0] + v[1] * c.n[1] + v[2] * c.n[2], p = ray(cav, f.map((w, j) => w + v[j] - c.n[j] * s), c.n.map(w => -w), 15); if (p && p.n[1] < 0.35) spots.push({ x: p.x, y: p.y, z: p.z, n: p.n }); }
    if (spots.length > D.schwarm.each * 0.6) out.push({ ...c, spots });
  }
  return out;
}
// Schlafplätze der Nachtschwingen: Fels, zu dem vom Land aus freie Luft führt. lands wie bei herd()
export function roosts(cav, seed, lands, huts = []) {
  const r = rng(hashString(seed + '|horste')), out = [], C = T.clear; for (const l of lands) { let n = D.roost[l.id] || 0; for (let k = 0; k < (cav.plan?.form > 1 ? 1800 : 700) && n; k++) {
    const a = r() * 6.283, q = l.r * Math.sqrt(r()), x = l.x + Math.cos(a) * q, z = l.z + Math.sin(a) * q, h = cav.heightAt(x, z); if (h < 0.7 || h > 6.4 || Math.hypot(x - l.start.x, z - l.start.z) < C.start + 6 || Math.hypot(x - l.fire.x, z - l.fire.z) < C.fire || huts.some(t => Math.hypot(t.x - x, t.z - z) < C.hut + 8)) continue;
    const p = ray(cav, [x, h + 3, z], dir(r() * 6.283, k < 450 ? 0.25 + 0.5 * r() : 0.2 + 0.75 * r()), k < 450 ? 34 : 75); if (!p || p.y < h + 8 || p.y > h + (k < 450 ? 24 : 60) || p.n[1] > 0.3 || out.some(o => Math.hypot(o.x - x, o.z - z) < 16)) continue; out.push({ type: 'nachtschwinge', x, z, land: l.id, nest: { x: p.x, y: p.y, z: p.z, n: p.n } }); n--;
  } } return out;
}
// Runde des großen Dunstseglers: vom See hinaus über den Abgrund und wieder herein. u: 0 bis 1, i: welcher
export function bahn(u, i, P) { const a = u * Math.PI * 2, neu = P?.form > 1, x = 30 * Math.sin(a) + 7 * Math.sin(a * 2 + i), h = 19 * Math.sin(a * 2 + 0.9 + i * 1.3) + 6 * Math.sin(a * 3 + i * 2); if (!neu) return [4 + x, 47 + h, -150 + 158 * Math.cos(a)];
  const z = P.lap[0] + P.lap[1] * Math.cos(a); return [P.lane(z) + x * P.fly, 42 + h * 0.68, z]; } // in erzeugten Hallen folgt die Runde der Biegung und bleibt von der Rückwand weg
