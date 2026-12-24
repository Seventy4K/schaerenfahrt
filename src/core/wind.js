// Wind als räumliches Feld: Wetterlage × langsame Zyklen × Böen und Böenwalzen × Windschatten hinter Land.
// Ohne Eingriff im Testpanel hängt alles nur von Seed und Zeit ab (feste Rechenschritte ab 0), also gleich bei allen Mitspielern.
import data from '../data/weather.json';
import { clamp } from './noise.js';
import { Weather, FIELDS } from './weather.js';
const TAU = Math.PI * 2, D = Math.PI / 180, H = 1; // H: Rechenschritt für Dünung und Böenzug in s
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), KEYS = ['speed', 'dir', 'gustAmp', 'squall', 'rain', 'dark', 'thunder', 'clear', 'sea', 'seaDir', 'gx', 'gz'], ANG = new Set(['dir', 'seaDir']);
const targetSea = v => clamp(v * v * data.sea.perWind2, data.sea.min, data.sea.max);
export class Wind {
  constructor(heightAt, prevailing, seed = '') {
    this.heightAt = heightAt; this.prevailing = prevailing; // Richtung, in die der Wind weht (rad, x/z)
    this.weather = new Weather(seed); this.mode = 'auto'; this.manualDir = null; this.manualSpeed = null; this.local = null; // local(x, z, out): Eingriff von außen, z. B. Wandelsturm
    this.p = {}; this._w = {}; this.free = false; this.key = ''; const k = TAU / data.squall.length; this.sq = [Math.cos(prevailing) * k, Math.sin(prevailing) * k];
    this.restart(); this.update(0, 0);
  }
  targetSea() { return targetSea(this.speed); }
  air(t, mode, o) { // Wind und Himmel ohne Gedächtnis
    let s = 0, d = 0; data.cycles.forEach((c, i) => { s += Math.sin(t / c.period * TAU + i * 1.9) * c.speed; d += Math.sin(t / c.period * TAU * 0.83 + i * 2.7) * c.dir; });
    const p = data.presets[mode], w = this.weather.at(t, this._w); for (const f of FIELDS) o[f === 'gust' ? 'gustAmp' : f] = p ? p[f] || 0 : w[f];
    o.speed *= 1 + s * (p ? 0.12 : data.vary); o.dir = this.prevailing + d * D; return o;
  }
  restart() { const o = this.air(0, 'auto', { t: 0, gx: 0, gz: 0 }); o.sea = targetSea(o.speed); o.seaDir = o.dir; this.A = o; this.B = this.next(o, {}); }
  next(a, o) { this.air(a.t + H, 'auto', o); o.t = a.t + H; this.lag(a, o, H); return o; }
  lag(a, o, dt) { // Dünung folgt verzögert, Böen wandern mit dem Wind
    const l = 1 - Math.exp(-dt / data.sea.lag); o.sea = a.sea + (targetSea(o.speed) - a.sea) * l; o.seaDir = a.seaDir + wrap(o.dir - a.seaDir) * l;
    o.gx = a.gx + Math.cos(o.dir) * o.speed * 0.8 * dt; o.gz = a.gz + Math.sin(o.dir) * o.speed * 0.8 * dt;
  }
  update(t, dt) {
    if (t < this.A.t - 3) this.restart(); // kleine Rücksprünge der Uhr (Koop) werden nur zurückgerechnet
    while (this.B.t <= t) { const a = this.A; this.A = this.B; this.B = this.next(this.A, a); }
    const { A, B, p } = this, f = (t - A.t) / H; for (const k of KEYS) p[k] = A[k] + (ANG.has(k) ? wrap(B[k] - A[k]) : B[k] - A[k]) * f;
    const forced = this.mode !== 'auto' || this.manualDir != null || this.manualSpeed != null, key = `${this.mode}|${this.manualDir}|${this.manualSpeed}`, snap = !dt && key !== this.key; if (!dt) this.key = key;
    this.kind = this.mode === 'auto' ? this._w.kind : this.mode; this.until = this.mode === 'auto' ? this._w.until : 1e9; this.coming = this.mode === 'auto' ? this._w.next : this.mode;
    if (!forced && !this.free) { for (const k of KEYS) this[k] = p[k]; return; }
    // Testpanel: weicher Übergang zur gewählten Lage und später zurück zum echten Wetter
    this.free = true; const g = this._g ??= {}; this.air(t, this.mode, g); if (this.manualSpeed != null) g.speed = this.manualSpeed; if (this.manualDir != null) g.dir = this.manualDir;
    const q = snap ? 1 : 1 - Math.exp(-dt / 4); for (const k of KEYS.slice(0, 8)) this[k] += (k === 'dir' ? wrap(g.dir - this.dir) : g[k] - this[k]) * q; this.lag(this, this, dt);
    if (!forced && Math.abs(this.sea - p.sea) < 0.03 && Math.abs(this.speed - p.speed) < 0.1 && Math.abs(wrap(this.seaDir - p.seaDir)) < 0.02) this.free = false;
  }
  settle() { this.sea = this.targetSea(); this.seaDir = this.dir; }
  save() { const o = { mode: this.mode, manualDir: this.manualDir, manualSpeed: this.manualSpeed, free: this.free }; if (this.free) for (const k of KEYS) o[k] = this[k]; return o; }
  load(o) { // darf oft kommen: kleine Abweichungen gleiten, nur große springen
    this.mode = o.mode; this.manualDir = o.manualDir; this.manualSpeed = o.manualSpeed; if (!o.free) return; const hard = !this.free || Math.abs(o.sea - this.sea) > 0.6 || Math.hypot(o.gx - this.gx, o.gz - this.gz) > 60; this.free = true;
    for (const k of KEYS) if (Number.isFinite(o[k])) this[k] += (ANG.has(k) ? wrap(o[k] - this[k]) : o[k] - this[k]) * (hard ? 1 : 0.15);
  }
  // Nächste gefährliche Lage: { kind, inS } oder null
  forecast() { const bad = k => k === 'sturm' || k === 'unwetter'; return bad(this.coming) && !bad(this.kind) ? { kind: this.coming, inS: this.until } : null; }
  gust(x, z) { // -1..1, Böenwalzen darüber; identisch in GLSL
    const a = x - this.gx, b = z - this.gz, g = 0.5 * (Math.sin(a * 0.031 + 1.7 * Math.sin(b * 0.017)) + Math.sin(b * 0.043 + 1.3 * Math.sin(a * 0.023 + 2)));
    return this.squall > 0 ? g + this.squall * Math.pow(Math.max(0, Math.sin(a * this.sq[0] + b * this.sq[1] + Math.sin((b * this.sq[0] - a * this.sq[1]) * 0.8))), data.squall.sharp) : g;
  }
  shelter(x, z) {
    const s = data.shelter, cx = Math.cos(this.dir), cz = Math.sin(this.dir);
    let m = 0;
    for (const d of s.distances) m = Math.max(m, (this.heightAt(x - cx * d, z - cz * d) - 3 - d * s.slope) / s.height);
    return 1 - clamp(m, 0, s.max);
  }
  at(x, z, out) {
    const v = this.speed * Math.max(0.1, 1 + this.gust(x, z) * this.gustAmp) * this.shelter(x, z);
    out.x = Math.cos(this.dir) * v; out.z = Math.sin(this.dir) * v; out.speed = v;
    if (this.local) { this.local(x, z, out); out.speed = Math.hypot(out.x, out.z); } return out;
  }
}
export const GUST_GLSL = `uniform vec2 uGust; uniform vec3 uSquall;
float gustAt(vec2 p){ vec2 q=p-uGust; float g=.5*(sin(q.x*.031+1.7*sin(q.y*.017))+sin(q.y*.043+1.3*sin(q.x*.023+2.)));
  return uSquall.z>0.?g+uSquall.z*pow(max(0.,sin(dot(q,uSquall.xy)+sin((q.y*uSquall.x-q.x*uSquall.y)*.8))),${data.squall.sharp.toFixed(1)}):g; }`;
