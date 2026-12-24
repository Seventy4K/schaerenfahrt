// Meer als reine Funktion von (Seegang, Zeit). Dieselben Wellen laufen in JS (Physik) und GLSL (Optik).
// Richtungen und Längen sind fest, nur die Amplituden folgen der Dünung: so springt nie eine Phase.
// Gerstner-Wellen: jeder Ruhepunkt p wandert nach p + offset(p)·att(p); att dämpft im Flachwasser.
import { clamp, smooth } from './noise.js';
const L = [38, 12, 24, 9, 31, 15, 41, 11, 27, 10, 34, 17], N0 = L.length;
const SWELL = [66, 54, 74, 58, 70, 62]; // lange Sturmseen, erst ab schwerem Seegang
const G = 9.81, STEEP = 0.75, SHOAL = 6, ATT_MIN = 0.08, BREAK = [0.2, 0.4];
export const WAVES = [...L, ...SWELL].map((len, i) => {
  const a = i < N0 ? (i / N0) * Math.PI * 2 + 0.13 : ((i - N0) / SWELL.length) * Math.PI * 2 + 0.4, k = Math.PI * 2 / len;
  return { dx: Math.cos(a), dz: Math.sin(a), k, w: Math.sqrt(G * k), len, amp: 0, ph: i * 1.7 };
});
// Örtliche, wandernde Wellen (Bugwelle eines Wals): η = amp · exp(−s²/long² − l²/wide²) · cos(k·s), s längs zur Laufrichtung und mit curve nach hinten gepfeilt, l quer
export const PACKETS = 6;
// Zwei schräg zueinander laufende Wellen löschen sich quer zur Laufrichtung in festen Abständen aus: Gassen bei 0, ±gap, ±2 gap, Kämme dazwischen. m = Kammhöhe -1..1 an der Stelle l (Nachbarkämme laufen eine halbe Welle versetzt), d = Ableitung nach l.
// LANE verbreitert die Auslöschung zu einer Gasse, durch die ein Boot passt.
const LANE = 0.34, W = { m: 1, d: 0 };
export function lanes(l, gap, out = {}) {
  if (!gap) { out.m = 1; out.d = 0; return out; } const q = Math.PI / gap, c = Math.sin(q * Math.abs(l)), t = Math.min(1, Math.max(0, (Math.abs(c) - LANE) / (1 - LANE)));
  out.m = Math.sign(c) * t * t * (3 - 2 * t); out.d = 6 * t * (1 - t) / (1 - LANE) * q * Math.cos(q * l) * Math.sign(l); return out;
}
export class Ocean {
  constructor(depthAt) { this.depthAt = depthAt; this.height = 0.5; this.dirX = 1; this.dirZ = 0; this.packets = []; this.update(); }
  setPackets(list) { this.packets.length = 0; for (const p of list) if ((Math.abs(p.amp) > 1e-3 || p.flow) && this.packets.length < PACKETS) this.packets.push(p); }
  setSea(height, dirX, dirZ) { this.height = height; this.dirX = dirX; this.dirZ = dirZ; this.update(); }
  update() {
    let sum = 0; const heavy = smooth(1.4, 3.6, this.height);
    for (const w of WAVES) {
      const c = Math.max(0, w.dx * this.dirX + w.dz * this.dirZ);
      if (w.len > 45) { w.amp = c * c * heavy * 1.15; sum += w.amp * w.amp; continue; }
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
  // out: { y, nx, ny, nz, br (0..1 brechender Kamm) } und Wasserteilchen-Geschwindigkeit an der Oberfläche { vx, vy, vz }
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
    for (const p of this.packets) { // p.gap: Abstand der Kämme quer, dazwischen ruhige Gassen (siehe lanes)
      const ax = px - p.x, az = pz - p.z, l = az * p.dx - ax * p.dz, r = Math.sqrt(l * l + 1), c = p.curve || 0, s = ax * p.dx + az * p.dz + c * (r - 1), il = 1 / (p.long * p.long), iw = 1 / (p.wide * p.wide), q = s * s * il + l * l * iw; if (q > 9) continue;
      lanes(l, p.gap, W); const g = Math.exp(-q), k = Math.PI * 2 / p.len, G = p.amp * g, C = Math.cos(k * s), h = G * C * W.m, hs = -G * W.m * (2 * s * il * C + k * Math.sin(k * s)), hl = hs * c * l / r - 2 * l * iw * h + G * C * W.d;
      y += h; sx += hs * p.dx - hl * p.dz; sz += hs * p.dz + hl * p.dx; const f = h * k * p.v + (p.flow || 0) * g * Math.abs(W.m); vx += f * p.dx; vz += f * p.dz; vy -= hs * p.v;
    }
    const e = Math.max(0.3, 1 - sq * att); sx *= att / e; sz *= att / e; // Kämme werden spitzer
    out.br = smooth(BREAK[0], BREAK[1], sq * att); const n = 1 / Math.sqrt(1 + sx * sx + sz * sz);
    out.y = y * att; out.nx = -sx * n; out.ny = n; out.nz = -sz * n; out.vx = vx * att; out.vy = vy * att; out.vz = vz * att;
    return out;
  }
}
// Uniforms für WAVE_GLSL füllen: waves = Vector4[WAVE_N], phases = Float32Array(WAVE_N). Aktive Wellen zuerst, danach Amplitude 0.
export const WAVE_N = WAVES.length;
export function fillWaveUniforms(t, waves, phases) {
  let i = 0; for (const w of WAVES) if (w.amp >= 1e-3) { waves[i].set(w.dx, w.dz, w.k, w.amp); phases[i++] = (w.ph - w.w * t) % (Math.PI * 2); }
  for (; i < WAVE_N; i++) waves[i].set(0, 0, 1, 0);
}
// vec4[PACKETS * 3]: (x, z, dx, dz), (amp, k, 1/long², 1/wide²), (curve, π/gap oder 0, 0, 0); erstes Paket mit Amplitude 0 beendet die Liste
export function fillPacketUniforms(ocean, out) {
  let i = 0; for (const p of ocean?.packets || []) if (p.amp) { out[i * 3].set(p.x, p.z, p.dx, p.dz); out[i * 3 + 1].set(p.amp, Math.PI * 2 / p.len, 1 / (p.long * p.long), 1 / (p.wide * p.wide)); out[i * 3 + 2].set(p.curve || 0, p.gap ? Math.PI / p.gap : 0, 0, 0); i++; }
  for (; i < PACKETS; i++) out[i * 3 + 1].set(0, 1, 1, 1);
}
// GLSL-Zwilling. uWave[i] = (dx, dz, k, amp), uWaveP[i] = (Phase − ω·t) mod 2π (in JS reduziert, bleibt genau). p ist immer der Ruhepunkt.
export const WAVE_GLSL = `
uniform vec4 uWave[${WAVE_N}]; uniform float uWaveP[${WAVE_N}]; uniform vec4 uPacket[${PACKETS * 3}];
// xy = Neigung, z = Höhe der örtlichen Wellen
float packetCrest; // Kammhöhe in m, für den Schaum
vec3 packets(vec2 p){ vec3 o=vec3(0.); packetCrest=0.; for(int i=0;i<${PACKETS};i++){ vec4 B=uPacket[i*3+1]; if(B.x==0.) break; vec4 A=uPacket[i*3]; float c=uPacket[i*3+2].x, w=uPacket[i*3+2].y;
  vec2 a=p-A.xy; float l=a.y*A.z-a.x*A.w, r=sqrt(l*l+1.), s=dot(a,A.zw)+c*(r-1.), q=s*s*B.z+l*l*B.w; if(q>9.) continue;
  float lc=w>0.?sin(w*abs(l)):1., t=clamp((abs(lc)-${LANE})/(1.-${LANE}),0.,1.), m=sign(lc)*t*t*(3.-2.*t), md=6.*t*(1.-t)/(1.-${LANE})*w*cos(w*l)*sign(l);
  float g=B.x*exp(-q), C=cos(B.y*s), h=g*C*m, hs=-g*m*(2.*s*B.z*C+B.y*sin(B.y*s)), hl=hs*c*l/r-2.*l*B.w*h+g*C*md; packetCrest=max(packetCrest,h); o+=vec3(hs*A.zw+hl*vec2(-A.w,A.z),h); } return o; }
float waveAtt(float ground){ return ${ATT_MIN}+${1 - ATT_MIN}*clamp(-ground/${SHOAL.toFixed(1)},0.,1.); }
// minLen: Wellen kürzer als das blenden weich aus (grobes Gitter bzw. Pixelgröße), 0 = alle
float waveFade(float k, float minLen){ return minLen<=0.?1.:1.-smoothstep(.5,1.,minLen*k*.1591549); }
vec3 waveOffset(vec2 p, float minLen){ vec3 o=vec3(0.);
  for(int i=0;i<${WAVE_N};i++){ vec4 w=uWave[i]; if(w.w<=0.) break; float a=w.z*dot(w.xy,p)+uWaveP[i], A=w.w*waveFade(w.z,minLen);
    o.xz+=cos(a)*A*${STEEP}*w.xy; o.y+=sin(a)*A; } o.y+=packets(p).z; return o; }
// xy = Neigung der Oberfläche, z = Stauchung (groß auf brechenden Kämmen)
vec3 waveSlope(vec2 p, float att, float minLen){ vec3 s=vec3(0.);
  for(int i=0;i<${WAVE_N};i++){ vec4 w=uWave[i]; if(w.w<=0.) break; float a=w.z*dot(w.xy,p)+uWaveP[i], A=w.w*w.z*waveFade(w.z,minLen);
    s.xy+=cos(a)*A*w.xy; s.z+=sin(a)*A*${STEEP}; }
  s.xy+=packets(p).xy; s*=att; s.xy/=max(.3,1.-s.z); return s; }
`;
