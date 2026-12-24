// Wind als räumliches Feld: Großwetterlage (vier Zyklen) × Böen × Windschatten hinter Land.
import data from '../data/weather.json';
import { clamp } from './noise.js';
const TAU = Math.PI * 2, D = Math.PI / 180;
export class Wind {
  constructor(heightAt, prevailing) {
    this.heightAt = heightAt; this.prevailing = prevailing; // Richtung, in die der Wind weht (rad, x/z)
    this.mode = 'auto'; this.manualDir = null; this.manualSpeed = null;
    this.speed = 7; this.dir = prevailing; this.gustAmp = 0.3; this.sea = 0.5; this.seaDir = prevailing;
    this.update(0, 0); this.sea = this.targetSea(); this.seaDir = this.dir;
  }
  targetSea() { const s = data.sea; return clamp(this.speed ** 2 * s.perWind2, s.min, s.max); }
  update(t, dt) {
    let s = 0, d = 0;
    data.cycles.forEach((c, i) => { const a = Math.sin(t / c.period * TAU + i * 1.9); s += a * c.speed; d += Math.sin(t / c.period * TAU * 0.83 + i * 2.7) * c.dir; });
    const p = data.presets[this.mode];
    let speed = p ? p.speed * (1 + s * 0.12) : data.auto.mean + data.auto.range * s;
    if (this.manualSpeed != null) speed = this.manualSpeed;
    const dir = this.manualDir != null ? this.manualDir : this.prevailing + d * D;
    const k = dt ? 1 - Math.exp(-dt / 4) : 1;
    this.speed += (speed - this.speed) * k;
    let dd = Math.atan2(Math.sin(dir - this.dir), Math.cos(dir - this.dir)); this.dir += dd * k;
    this.gustAmp = p ? p.gust : 0.3;
    if (dt) { // Dünung folgt verzögert
      const l = 1 - Math.exp(-dt / data.sea.lag);
      this.sea += (this.targetSea() - this.sea) * l;
      dd = Math.atan2(Math.sin(this.dir - this.seaDir), Math.cos(this.dir - this.seaDir)); this.seaDir += dd * l;
    }
    this.gx = (this.gx || 0) + Math.cos(this.dir) * this.speed * 0.8 * dt; // Böen wandern mit dem Wind
    this.gz = (this.gz || 0) + Math.sin(this.dir) * this.speed * 0.8 * dt;
  }
  settle() { this.sea = this.targetSea(); this.seaDir = this.dir; }
  gust(x, z) { // -1..1, identisch in GLSL
    const a = x - this.gx, b = z - this.gz;
    return 0.5 * (Math.sin(a * 0.031 + 1.7 * Math.sin(b * 0.017)) + Math.sin(b * 0.043 + 1.3 * Math.sin(a * 0.023 + 2)));
  }
  shelter(x, z) {
    const s = data.shelter, cx = Math.cos(this.dir), cz = Math.sin(this.dir);
    let m = 0;
    for (const d of s.distances) m = Math.max(m, (this.heightAt(x - cx * d, z - cz * d) - 3 - d * s.slope) / s.height);
    return 1 - clamp(m, 0, s.max);
  }
  at(x, z, out) {
    const v = this.speed * (1 + this.gust(x, z) * this.gustAmp) * this.shelter(x, z);
    out.x = Math.cos(this.dir) * v; out.z = Math.sin(this.dir) * v; out.speed = v; return out;
  }
}
export const GUST_GLSL = `uniform vec2 uGust;
float gustAt(vec2 p){ vec2 q=p-uGust; return .5*(sin(q.x*.031+1.7*sin(q.y*.017))+sin(q.y*.043+1.3*sin(q.x*.023+2.))); }`;
