// Meer als reine Funktion von (Seegang, Zeit). Dieselben Wellen laufen in JS (Physik) und GLSL (Optik).
// Richtungen und Längen sind fest, nur die Amplituden folgen der Dünung: so springt nie eine Phase.
// Gerstner-Wellen: jeder Ruhepunkt p wandert nach p + offset(p)·att(p); att dämpft im Flachwasser.
import { clamp } from './noise.js';
const L = [38, 12, 24, 9, 31, 15, 41, 11, 27, 10, 34, 17];
const G = 9.81, STEEP = 0.75, SHOAL = 6, ATT_MIN = 0.08;
export const WAVES = L.map((len, i) => {
  const a = (i / 12) * Math.PI * 2 + 0.13, k = Math.PI * 2 / len;
  return { dx: Math.cos(a), dz: Math.sin(a), k, w: Math.sqrt(G * k), len, amp: 0, ph: i * 1.7 };
});
export class Ocean {
  constructor(depthAt) { this.depthAt = depthAt; this.height = 0.5; this.dirX = 1; this.dirZ = 0; this.update(); }
  setSea(height, dirX, dirZ) { this.height = height; this.dirX = dirX; this.dirZ = dirZ; this.update(); }
  update() {
    let sum = 0;
    for (const w of WAVES) {
      const c = Math.max(0, w.dx * this.dirX + w.dz * this.dirZ);
      // Ruhiges Meer: kurze Wellen. Sturm: lange Dünung dominiert.
      const long = clamp((w.len - 8) / 34, 0, 1), s = clamp(this.height / 2, 0, 1);
      w.amp = c * c * (0.25 + 0.75 * (long * (0.35 + 0.65 * s) + (1 - long) * (0.5 - 0.3 * s)));
      sum += w.amp * w.amp;
    }
    // Signifikante Wellenhöhe Hs = 4·σ, σ² = Σ a²/2
    const f = this.height / (4 * Math.sqrt(sum / 2) || 1);
    for (const w of WAVES) w.amp = Math.min(w.amp * f, 0.09 * w.len / 2);
  }
  attenuation(x, z) { return ATT_MIN + (1 - ATT_MIN) * clamp(-this.depthAt(x, z) / SHOAL, 0, 1); }
  // out: { y, nx, ny, nz } und Wasserteilchen-Geschwindigkeit an der Oberfläche { vx, vy, vz }
  sample(x, z, t, out) {
    // Weit draußen ist die Dämpfung überall 1, nur nahe der Küste folgt sie dem Ruhepunkt (wie im Shader)
    const deep = this.depthAt(x, z) < -SHOAL * 2; let att = deep ? 1 : this.attenuation(x, z);
    let px = x, pz = z;
    for (let it = 0; it < 6; it++) {
      let ox = 0, oz = 0;
      for (const w of WAVES) {
        if (w.amp < 1e-3) continue;
        const c = Math.cos(w.k * (w.dx * px + w.dz * pz) - w.w * t + w.ph) * w.amp * STEEP;
        ox += c * w.dx; oz += c * w.dz;
      }
      const nx = x - ox * att, nz = z - oz * att, e = Math.abs(nx - px) + Math.abs(nz - pz);
      px = nx; pz = nz; if (e < 0.004) break;
      if (!deep) att = this.attenuation(px, pz);
    }
    let y = 0, sx = 0, sz = 0, sq = 0, vx = 0, vy = 0, vz = 0;
    for (const w of WAVES) {
      if (w.amp < 1e-3) continue;
      const a = w.k * (w.dx * px + w.dz * pz) - w.w * t + w.ph, S = Math.sin(a) * w.amp, C = Math.cos(a) * w.amp;
      y += S; sx += C * w.k * w.dx; sz += C * w.k * w.dz; sq += S * w.k * STEEP;
      vx += S * w.w * STEEP * w.dx; vz += S * w.w * STEEP * w.dz; vy -= C * w.w;
    }
    const e = Math.max(0.3, 1 - sq * att); sx *= att / e; sz *= att / e; // Kämme werden spitzer
    const n = 1 / Math.sqrt(1 + sx * sx + sz * sz);
    out.y = y * att; out.nx = -sx * n; out.ny = n; out.nz = -sz * n; out.vx = vx * att; out.vy = vy * att; out.vz = vz * att;
    return out;
  }
}
// Uniforms für WAVE_GLSL füllen: waves = Vector4[12], phases = Float32Array(12)
export function fillWaveUniforms(t, waves, phases) {
  WAVES.forEach((w, i) => { waves[i].set(w.dx, w.dz, w.k, w.amp < 1e-3 ? 0 : w.amp); phases[i] = (w.ph - w.w * t) % (Math.PI * 2); });
}
// GLSL-Zwilling. uWave[i] = (dx, dz, k, amp), uWaveP[i] = (Phase − ω·t) mod 2π (in JS reduziert, bleibt genau). p ist immer der Ruhepunkt.
export const WAVE_GLSL = `
uniform vec4 uWave[12]; uniform float uWaveP[12];
float waveAtt(float ground){ return ${ATT_MIN}+${1 - ATT_MIN}*clamp(-ground/${SHOAL.toFixed(1)},0.,1.); }
// minLen: Wellen kürzer als das blenden weich aus (grobes Gitter bzw. Pixelgröße), 0 = alle
float waveFade(float k, float minLen){ return minLen<=0.?1.:1.-smoothstep(.5,1.,minLen*k*.1591549); }
vec3 waveOffset(vec2 p, float minLen){ vec3 o=vec3(0.);
  for(int i=0;i<12;i++){ vec4 w=uWave[i]; float a=w.z*dot(w.xy,p)+uWaveP[i], A=w.w*waveFade(w.z,minLen);
    o.xz+=cos(a)*A*${STEEP}*w.xy; o.y+=sin(a)*A; } return o; }
// xy = Neigung der Oberfläche, z = Stauchung (groß auf brechenden Kämmen)
vec3 waveSlope(vec2 p, float att, float minLen){ vec3 s=vec3(0.);
  for(int i=0;i<12;i++){ vec4 w=uWave[i]; float a=w.z*dot(w.xy,p)+uWaveP[i], A=w.w*w.z*waveFade(w.z,minLen);
    s.xy+=cos(a)*A*w.xy; s.z+=sin(a)*A*${STEEP}; }
  s*=att; s.xy/=max(.3,1.-s.z); return s; }
`;
