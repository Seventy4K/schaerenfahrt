// Verteilt die Gegnerarten auf die Plätze aus der Weltgenerierung: Art nach Landschaft, Schwierigkeit nach Entfernung vom Start.
// Dazu kommen Krabben an den Stränden. Deterministisch aus dem Seed, die Welt selbst bleibt unverändert.
import data from '../data/foes.json';
import { hashString, rng } from './noise.js';
const S = data.spawn;
export function assignFoes(world) {
  const list = (world?.enemySpawns || []).map(s => ({ ...s })); if (!world?.start || !world.half) return list;
  const r = rng(hashString(world.seed + '|arten')), st = world.start, far = p => Math.hypot(p.x - st.x, p.z - st.z), near = (a, p, d) => a.some(o => Math.hypot(o.x - p.x, o.z - p.z) < d);
  for (const s of list) {
    const u = r(), v = r(); if (far(s) < S.calm) continue; const h = world.heightAt(s.x, s.z), f = world.forestAt(s.x, s.z);
    if (h > S.mountain) { if (u < S.stone) s.type = 'felsling'; } else if (u < (world.moorAt?.(s.x, s.z) > 0.5 ? S.wolfForest : world.dryAt?.(s.x, s.z) > 0.5 ? S.wolfSteppe : f < 0.45 ? S.wolfMeadow : S.wolfForest)) s.type = 'fahlwolf';
    s.rank = v;
  }
  // Urwurze: die abgelegensten Waldplätze, nie direkt am Runenstein
  const old = list.filter(s => s.rank !== undefined && s.type !== 'felsling' && far(s) > S.elderDistance && world.forestAt(s.x, s.z) > 0.5 && !near(world.runes, s, S.elderRune)).sort((a, b) => a.rank - b.rank), elders = [];
  for (const s of old) if (elders.length < S.elders && !near(elders, s, 150)) { s.type = 'urwurz'; elders.push(s); }
  // Krabben: flacher Strand mit Meer in der Nähe
  const crabs = [], w = (world.core || world.half) - 40; for (let k = 0; k < 9000 && crabs.length < S.crabs; k++) {
    const p = { x: (r() * 2 - 1) * w, z: (r() * 2 - 1) * w, type: 'klippenkrabbe' }, h = world.heightAt(p.x, p.z);
    if (Math.hypot(p.x, p.z) > w || h < 0.5 || h > 2.4 || world.normalAt(p.x, p.z)[1] < 0.93 || world.riverAt(p.x, p.z) > 0.15 || far(p) < 140 || near(list, p, 45) || near(crabs, p, S.crabGap)) continue;
    let sea = 0; for (let i = 0; i < 12; i++) if (world.heightAt(p.x + Math.cos(i * 0.5236) * 20, p.z + Math.sin(i * 0.5236) * 20) < -1) sea++; if (sea < 3 || sea > 8) continue; crabs.push(p);
  }
  return list.concat(crabs);
}
