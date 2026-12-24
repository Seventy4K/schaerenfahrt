// Ausrüstung ohne three/DOM: Waffenwerte je Art und Stufe, Besitz, automatisches Anlegen, Beutewahl. Werte in data/weapons.json.
import W from '../data/weapons.json';
export const KINDS = Object.keys(W.kinds), TIERS = W.tiers.length;
const clampTier = t => Math.min(TIERS, Math.max(1, Math.round(t) || 1));

const cache = new Map();
export function weaponStats(kind, tier = 1) {
  const key = kind + tier; if (cache.has(key)) return cache.get(key);
  const k = W.kinds[kind], t = W.tiers[tier - 1], s = { ...k, kind, tier, name: k.names[tier - 1], damage: Math.round(k.damage * t.damage), posture: Math.round(k.posture * t.posture), chop: k.chop ? t.chop : 0, arcs: k.moves.map(m => W.moves[m]) };
  cache.set(key, s); return s;
}
export const shieldBlock = tier => W.tiers[tier - 1].block;
export const itemName = (kind, tier) => kind === 'schild' ? W.shields[tier - 1] : W.kinds[kind].names[tier - 1];
export const tierColor = tier => W.tiers[tier - 1].color;
// Eine Zahl für Waffe und Schild (Multiplayer): Waffe 0..19 plus 20 je Schildstufe
export const packGear = (kind, tier, shield) => KINDS.indexOf(kind) * TIERS + tier - 1 + (shield - 1) * KINDS.length * TIERS;
export function unpackGear(code) { const n = KINDS.length * TIERS, c = Math.min(n * TIERS - 1, Math.max(0, code | 0)), w = c % n; return { kind: KINDS[w / TIERS | 0], tier: w % TIERS + 1, shield: (c / n | 0) + 1 }; }

export class Gear {
  constructor() { this.owned = { axt: 1 }; this.kind = 'axt'; this.shield = 1; this.miss = 0; this.found = 0; }
  get tier() { return this.owned[this.kind]; }
  has(kind) { return kind === 'schild' ? this.shield : this.owned[kind] || 0; }
  // Aufheben. Angelegt wird, was höher ist als die Waffe in der Hand; die erste Fundwaffe löst die Startaxt immer ab.
  take(kind, tier) {
    if (tier <= this.has(kind)) return { fresh: false, equipped: false };
    if (kind === 'schild') { this.shield = tier; return { fresh: true, equipped: true }; }
    const starter = this.kind === 'axt' && this.tier === 1, equipped = kind === this.kind || tier > this.tier || starter; this.owned[kind] = tier; if (equipped) this.kind = kind; return { fresh: true, equipped };
  }
  choose(kind) { if (!this.owned[kind] || kind === this.kind) return false; this.kind = kind; return true; }
  // Beute eines Gegners: nur Dinge, die die Figur noch nicht so gut hat. far = 0..1 Entfernung vom Start. -> null | {kind, tier}
  roll(id, stufe, { far = 0, sure = false, rnd = Math.random } = {}) {
    const L = W.loot, base = clampTier(stufe ?? 1 + far * TIERS * 0.99), must = sure || !this.found || base >= L.sureFrom || this.miss >= L.maxMiss;
    if (rnd() >= L.chance && !must) { this.miss++; return null; }
    let tier = base; if (base < TIERS && rnd() < L.better + L.betterFar * far) tier++;
    const pick = t => { const c = [...KINDS, 'schild'].filter(k => this.has(k) < t); if (!c.length) return null; const w = c.map(k => k === L.likes[id] ? L.likeWeight : 1); let r = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < c.length; i++) if ((r -= w[i]) < 0) return c[i]; return c.at(-1); };
    let kind = pick(tier); if (!kind && tier < TIERS && tier === base && rnd() < L.better + L.betterFar * far) kind = pick(++tier); // alles dieser Stufe vorhanden
    if (!kind) return null; this.miss = 0; this.found++; return { kind, tier };
  }
  save() { return { o: { ...this.owned }, k: this.kind, s: this.shield, f: this.found }; }
  load(s) { if (!s?.o) return; this.owned = { axt: 1 }; for (const k of KINDS) if (s.o[k]) this.owned[k] = clampTier(s.o[k]); this.kind = this.owned[s.k] ? s.k : 'axt'; this.shield = clampTier(s.s); this.found = s.f || 0; }
}
