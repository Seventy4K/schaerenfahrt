// Wetterlagen als reine Funktion von (Seed, Zeit): gleiche Uhr = gleiches Wetter bei allen Mitspielern.
import data from '../data/weather.json';
import { clamp } from './noise.js';
export const FIELDS = ['speed', 'gust', 'squall', 'rain', 'dark', 'thunder', 'clear']; // clear 0..1: klare Luft, weite Sicht
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rand = (seed, i) => { let h = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

export class Weather {
  constructor(seed = '') { this.seed = hash('wetter:' + seed); this.slots = [...data.opening]; this.a = {}; }
  state(i) { // Kette von Lagen: es zieht immer erst zu, bevor es kracht
    for (const s = this.slots; s.length <= i;) { let r = rand(this.seed, s.length), k = s[s.length - 1]; const calm = s.slice(-data.maxCalm).every(q => q === 'heiter' || q === 'brise'), quiet = !s.slice(-data.maxQuiet).some(q => q === 'sturm' || q === 'unwetter');
      if (calm && s.length >= data.maxCalm) { s.push('regen'); continue; } if (quiet && k === 'regen') { s.push('sturm'); continue; } // Flaute und Dauerregen haben ein Ende
      for (const [n, p] of Object.entries(data.next[k])) { k = n; if ((r -= p) <= 0) break; } s.push(k); }
    return this.slots[Math.max(0, i)];
  }
  kindAt(i) { const k = this.state(i); return i >= data.opening.length && (k === 'heiter' || k === 'brise') && rand(this.seed ^ 4049, i) < data.clearShare ? 'klar' : k; }
  // Lage zur Zeit t; am Ende eines Abschnitts geht sie weich in die nächste über
  at(t, out = {}) {
    const i = Math.max(0, Math.floor(t / data.slot)), u = clamp((t - (i + 1) * data.slot + data.blend) / data.blend, 0, 1), k = u * u * (3 - 2 * u), ka = this.kindAt(i), kb = this.kindAt(i + 1), A = data.presets[ka], B = data.presets[kb];
    for (const f of FIELDS) { const a = A[f] || 0; out[f] = a + ((B[f] || 0) - a) * k; }
    out.kind = k < 0.5 ? ka : kb; out.next = kb; out.until = (i + 1) * data.slot - data.blend - t; return out;
  }
  // Blitz Nummer i (einer je Zeitfenster) oder null. Der Ort gilt auf einem Kachelraster, so sehen alle in der Nähe denselben.
  strike(i, thunder) {
    if (i < 0 || rand(this.seed ^ 77, i) > thunder * 0.85) return null; const e = data.lightning, r = k => rand(this.seed ^ (k * 1013), i);
    return { i, t: (i + r(1) * 0.9) * e.every, x: r(2) * e.tile, z: r(3) * e.tile, power: 0.55 + 0.45 * r(4), shape: r(5) };
  }
}
