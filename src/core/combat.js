// Kampfregeln ohne three/DOM. Zeiten in Sekunden (Spielzeit), alle Werte in data/combat.json.
import data from '../data/combat.json';
const D = Math.PI / 180, EPS = 1e-6;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// Block mit abnehmendem Ertrag: durchgelassener Schaden
export function blockedDamage(damage, power) {
  if (damage <= 0) return 0;
  return power >= damage / 2 ? damage * damage / (4 * power) : damage - power;
}

// Schildhaltung mit Parry-Fenster. Fenster öffnet beim Drücken: ≤perfect perfekt, ≤window normal, danach Block.
// Wer ins Leere pariert oder zu früh loslässt, kann earlyPenalty lang nicht parieren (blocken geht). Drücken in der Sperre verlängert sie.
export class Guard {
  constructor(d = data.shield) { this.d = d; this.reset(); }
  reset() { this.up = false; this.open = false; this.since = -99; this.releaseAt = Infinity; this.lockUntil = -99; this.success = false; }
  press(t) {
    this.update(t);
    if (this.up && this.releaseAt < Infinity) this.lower(t); // Doppeltipp innerhalb der Mindesthaltezeit
    this.up = true; this.since = t; this.releaseAt = Infinity; this.success = false;
    if (t < this.lockUntil - EPS) { this.open = false; this.lockUntil = t + this.d.earlyPenalty; return false; }
    this.open = true; return true;
  }
  release(t) { if (this.up && this.releaseAt === Infinity) { this.releaseAt = Math.max(t, this.since + this.d.minHold); this.update(t); } }
  lower(t) {
    if (this.open && !this.success) this.lockUntil = Math.max(this.lockUntil, t + this.d.earlyPenalty);
    this.up = this.open = false; this.releaseAt = Infinity;
  }
  update(t) {
    const end = this.since + this.d.window;
    if (this.open && t > end + EPS && this.releaseAt > end) { this.open = false; if (!this.success) this.lockUntil = Math.max(this.lockUntil, end + this.d.earlyPenalty); }
    if (this.up && t >= this.releaseAt - EPS) this.lower(this.releaseAt);
  }
  locked(t) { return t < this.lockUntil - EPS; }
  grade(t) { // null | 'perfekt' | 'normal' | 'block'
    this.update(t); if (!this.up) return null; if (!this.open) return 'block';
    return t - this.since <= this.d.perfect + EPS ? 'perfekt' : 'normal';
  }
  // Schlag kam kurz nach einem verpassten Fenster oder während der Sperre
  tooEarly(t) { return this.up && !this.open && t - this.since < this.d.window + 0.35; }
}

// Haltung: füllt sich durch Schaden, leert sich vollständig in decayTime, bricht bei max.
export class Posture {
  constructor(max, d = data.posture) { this.max = max; this.d = d; this.value = 0; }
  add(v) { this.value += v; if (this.value >= this.max - EPS) { this.value = 0; return true; } return false; }
  update(dt) { this.value = Math.max(0, this.value - this.max / this.d.decayTime * dt); }
  get share() { return this.value / this.max; }
}

export class ParryChain {
  constructor(d = data.chain) { this.d = d; this.stacks = 0; this.until = -99; }
  add(t) { this.stacks = Math.min(this.d.max, this.count(t) + 1); this.until = t + this.d.time; return this.stacks; }
  count(t) { if (t > this.until + EPS) this.stacks = 0; return this.stacks; }
  bonus(t) { return 1 + this.count(t) * this.d.counterBonus; }
  clear() { this.stacks = 0; this.until = -99; }
}

// Verteidigung der Spielfigur
export class Defender {
  constructor(maxHp = data.player.hp) { this.guard = new Guard(); this.posture = new Posture(maxHp * data.posture.playerShare); this.chain = new ParryChain(); this.brokenUntil = -99; this.block = data.shield.block; }
  broken(t) { return t < this.brokenUntil - EPS; }
  update(t, dt) { this.guard.update(t); this.posture.update(dt); this.chain.count(t); }
  // hit: {damage, class:'leicht'|'schwer'|'unblockbar', angle (rad, 0 = von vorn)}, st: {t, stamina, iframes}
  // -> {result:'ausgewichen'|'perfekt'|'pariert'|'block'|'bruch'|'treffer', damage, stamina (±), foePosture, foeStagger, chain, tooEarly}
  receive(hit, { t, stamina = 100, iframes = false } = {}) {
    const out = { result: 'treffer', damage: hit.damage, stamina: 0, foePosture: 0, foeStagger: false, chain: 0, tooEarly: false };
    if (iframes) { out.result = 'ausgewichen'; out.damage = 0; out.chain = this.chain.count(t); return out; }
    const s = data.shield, front = Math.abs(wrapAngle(hit.angle || 0)) <= s.arc * D;
    const grade = front && !this.broken(t) ? this.guard.grade(t) : null, unblockable = hit.class === 'unblockbar';
    if (grade === 'perfekt' || (grade === 'normal' && !unblockable)) {
      const perfect = grade === 'perfekt';
      this.guard.success = true;
      out.result = perfect ? 'perfekt' : 'pariert';
      out.damage = perfect || hit.class !== 'schwer' ? 0 : blockedDamage(hit.damage, this.block * s.parryBonus);
      out.foeStagger = perfect; out.foePosture = hit.damage * s.parryPosture;
      out.chain = this.chain.add(t); out.stamina = data.chain.stamina; // Parry kostet nichts, die Kette gibt etwas zurück
      return out;
    }
    out.tooEarly = !!grade && this.guard.tooEarly(t);
    this.chain.clear();
    if (grade === 'block' && !unblockable) {
      const through = blockedDamage(hit.damage, this.block), cost = (hit.damage - through) * s.blockStamina;
      const broke = this.posture.add(through * (hit.class === 'schwer' ? data.posture.heavyFactor : 1));
      out.stamina = -Math.min(cost, stamina);
      if (broke || cost > stamina + EPS) return this._break(t, out); // voller Treffer
      out.result = 'block'; out.damage = through; return out;
    }
    if (this.posture.add(hit.damage)) return this._break(t, out);
    if (grade) this.guard.lower(t);
    return out;
  }
  _break(t, out) { out.result = 'bruch'; this.posture.value = 0; this.guard.lower(t); this.brokenUntil = t + data.posture.breakTime; return out; }
}

// Gegnerseite: Leben, Haltung, Taumeln
export class Foe {
  constructor(d) { this.d = d; this.hp = d.hp; this.posture = new Posture(d.postureMax); this.staggerUntil = -99; }
  staggered(t) { return t < this.staggerUntil - EPS; }
  stagger(t) { this.staggerUntil = t + this.d.stagger; this.posture.value = 0; }
  addPosture(v, t) { if (this.staggered(t)) return false; if (this.posture.add(v)) { this.stagger(t); return true; } return false; }
  // hit: {damage, posture, ambush (Faktor), bonus (Parry-Kette)}
  receive(hit, t, unaware = false) {
    let f = hit.bonus || 1, kind = 'treffer';
    if (this.staggered(t)) { f *= data.stagger.damage; kind = 'konter'; } else if (unaware) { f *= hit.ambush || 1; kind = 'hinterhalt'; }
    const damage = hit.damage * f; this.hp = Math.max(0, this.hp - damage);
    const broke = this.hp > 0 && this.addPosture(hit.posture || 0, t);
    return { damage, kind, broke, killed: this.hp <= 0 };
  }
  update(dt) { this.posture.update(dt); }
}

export function attackPhase(a, t) { // -> [phase, 0..1]
  if (t < a.startup) return ['startup', t / a.startup]; t -= a.startup;
  if (t < a.active) return ['active', t / a.active]; t -= a.active;
  return t < a.recovery ? ['recovery', t / a.recovery] : ['ende', 1];
}

// Waffen-Sweep: überstreicht von Phase p0 bis p1 (0..1 der aktiven Frames) den Bogen arc=[von,bis] in Grad (+ = rechts) vor der Figur.
export function sweepHit(x, z, heading, arc, p0, p1, range, tx, tz, tr = 0.4) {
  const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz); if (d - tr > range) return false; if (d < tr + 0.25) return true;
  const ang = wrapAngle(heading - Math.atan2(-dx, -dz)); // + = Ziel rechts
  const a = (arc[0] + (arc[1] - arc[0]) * clamp(p0, 0, 1)) * D, b = (arc[0] + (arc[1] - arc[0]) * clamp(p1, 0, 1)) * D, pad = Math.asin(Math.min(1, tr / d));
  return ang >= Math.min(a, b) - pad && ang <= Math.max(a, b) + pad;
}
