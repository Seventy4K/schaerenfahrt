// Gerettete Bewohner: wo sie gefangen sind und wann sie einziehen. Reine Logik, ohne Grafik.
import { assignFoes } from './foes.js';
import data from '../data/folk.json';
const L = data.lager, TAU = Math.PI * 2, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const FOLK = data.leute;
export const GEFANGEN = 0, WARTET = 1, ZUHAUSE = 2;

function flat(world, x, z) { // ebener, trockener Fleck von etwa zwei Metern Radius
  const h = world.heightAt(x, z); if (h < 1.4 || world.riverAt(x, z) > 0.2) return false;
  for (let k = 0; k < 8; k++) if (Math.abs(world.heightAt(x + Math.cos(k / 8 * TAU) * 2, z + Math.sin(k / 8 * TAU) * 2) - h) > L.gefaelle) return false;
  return true;
}

/** Je Bewohner ein Lager neben einem Gegnerplatz, der es bewacht: { x, z, heading } oder null. Allein aus dem Seed */
export function findCamps(world, sites = []) {
  const foes = assignFoes(world), out = [], arena = world.arena, st = world.start;
  const free = p => Math.hypot(p.x, p.z) < (world.core ?? world.half) - L.rand && !sites.some(s => dist(s, p) < L.plaetze) && !world.runes.some(r => dist(r, p) < L.plaetze) && !(arena && dist(arena, p) < L.boss) && !world.pools?.some(q => dist(q, p) < q.r + 4) && !out.some(o => o && dist(o, p) < L.paar);
  for (const f of FOLK) {
    const [min, best] = f.abstand; let camp = null;
    const near = foes.filter(s => f.wachen.includes(s.type) && dist(s, st) >= min).sort((a, b) => Math.abs(dist(a, st) - best) - Math.abs(dist(b, st) - best));
    for (const s of near) {
      const h = world.heightAt(s.x, s.z);
      for (let r = L.wache[0]; !camp && r <= L.wache[1]; r += 2) for (let k = 0; !camp && k < 16; k++) {
        const x = s.x + Math.cos(k / 16 * TAU) * r, z = s.z + Math.sin(k / 16 * TAU) * r, p = { x, z };
        if (Math.abs(world.heightAt(x, z) - h) < r * 0.25 && free(p) && flat(world, x, z)) camp = { x, z, heading: Math.atan2(-(s.x - x), -(s.z - z)) }; // Blick zur Wache
      }
      if (camp) break;
    }
    out.push(camp);
  }
  return out;
}

/** Erfüllt dieses Haus den Wunsch? Fehlt die Platzart in der Welt ganz, genügt jedes Haus */
export const granted = (f, home, sites) => !!home && (sites.some(s => s.type === f.wunsch) ? sites[home.site]?.type === f.wunsch : true);
