// Kampfklänge als reine Berechnung (kein WebAudio, läuft auch in Node). Jede Funktion liefert Mono-Samples.
// Bausteine: Schwingungsmoden (Metall, Holz), Druckwelle mit fallender Tonhöhe, gefiltertes Rauschen für den Knack.
const TAU = Math.PI * 2;
const rng = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

class Clip {
  constructor(sr, dur, seed) { this.sr = sr; this.d = new Float32Array(Math.ceil(sr * dur)); this.r = rng(seed); }
  rnd(a, b) { return a + this.r() * (b - a); }
  // Mode: Sinus mit exponentiellem Abklingen; t60 = Zeit bis -60 dB
  mode(f, amp, t60, at = 0, att = 0.0004) {
    const { sr, d } = this; if (f > sr * 0.45) return; const i0 = Math.round(at * sr), n = Math.min(d.length - i0, Math.ceil(t60 * 1.15 * sr)), k = Math.exp(-6.91 / (t60 * sr)), w = TAU * f / sr, a = Math.max(1, att * sr), ph = this.r() * TAU; let e = amp;
    for (let i = 0; i < n; i++) { d[i0 + i] += Math.sin(w * i + ph) * e * (i < a ? i / a : 1); e *= k; }
  }
  // Druckwelle: Tonhöhe fällt schnell von f0 auf f1, das ergibt den Schlag in die Magengrube
  punch(f0, f1, drop, t60, amp, drive = 1.6, at = 0) {
    const { sr, d } = this, i0 = Math.round(at * sr), n = Math.min(d.length - i0, Math.ceil(t60 * 1.15 * sr)), norm = Math.tanh(drive); let ph = 0.35;
    for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / drop)) / sr; d[i0 + i] += Math.tanh(Math.sin(ph) * drive) / norm * amp * Math.exp(-6.91 * t / t60) * Math.min(1, t / 0.0008); }
  }
  // Rauschen im Band lo..hi (je zwei einfache Pole)
  noise(lo, hi, amp, t60, at = 0, att = 0.0002) {
    const { sr, d } = this, i0 = Math.round(at * sr), n = Math.min(d.length - i0, Math.ceil(t60 * 1.15 * sr)), a = 1 - Math.exp(-TAU * hi / sr), b = 1 - Math.exp(-TAU * lo / sr); let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; l1 += a * (this.r() * 2 - 1 - l1); l2 += a * (l1 - l2); h1 += b * (l2 - h1); const y = l2 - h1; h2 += b * (y - h2); d[i0 + i] += (y - h2) * amp * Math.exp(-6.91 * t / t60) * Math.min(1, t / att); }
  }
  // Körper sättigen und auf 1 bringen; was danach kommt (Knack), sitzt unverzerrt obenauf
  body(drive) { return this.done(1, drive, 0); }
  // Sättigen, auf Spitze bringen, Ende ausblenden
  done(peak = 0.9, drive = 0, fade = 0.03) {
    const d = this.d; let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] = drive ? Math.tanh(d[i] / m * drive) / Math.tanh(drive) * peak : d[i] / m * peak;
    const n = Math.min(d.length, this.sr * fade | 0); for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n; return d;
  }
}

// Klingenmoden: unharmonisch wie ein freier Metallstab, jede doppelt mit kleiner Verstimmung, damit es schimmert
const blade = (c, f0, amp, t60, bright, beat) => { for (const [r, a, l] of [[1, 0.55, 1], [1.506, 0.8, 0.85], [2.0, 1, 0.8], [2.756, 0.9, 0.62], [3.37, 0.6, 0.5], [4.12, 0.5, 0.4], [5.404, 0.36, 0.3]]) { const f = f0 * r * c.rnd(0.994, 1.006), v = amp * a * (r > 2 ? bright : 1); c.mode(f, v * 0.6, t60 * l); c.mode(f + c.rnd(0.6, 1.4) * beat, v * 0.4, t60 * l * 0.9); } };

const S = {
  // helles Klirren, eigene Schicht, damit die Serie nur das Klirren höher stimmt und nicht den Schlag
  klirr(sr, v) { const c = new Clip(sr, 1, 101 + v); c.noise(2500, 11000, 1.5, 0.035); blade(c, 1480, 0.5, 0.9, 1, 5); return c.done(0.9, 1.1); },
  klirrPerfekt(sr, v) {
    const c = new Clip(sr, 1.5, 211 + v); c.noise(3000, 13000, 1.9, 0.04); blade(c, 1568, 0.5, 1.15, 1.15, 6);
    for (const [f, a, l] of [[1568, 0.3, 1.4], [2349, 0.26, 1.25], [3136, 0.16, 1]]) c.mode(f, a, l, 0.012, 0.006); // g, d, g: klarer Glockenton über dem Klirren
    for (let i = 0; i < 9; i++) { const at = 0.035 + i * 0.026 + c.rnd(0, 0.018), f = c.rnd(3400, 7600), a = 0.34 * (1 - i / 11); c.mode(f, a, c.rnd(0.09, 0.2), at); c.mode(f * 1.47, a * 0.5, 0.08, at); } // Splitter
    return c.done(0.9, 1.1);
  },
  wuchtParry(sr, v) { const c = new Clip(sr, 0.3, 307 + v); c.punch(330, 92, 0.018, 0.2, 1, 1.8); c.noise(500, 3500, 1.3, 0.03); for (const f of [410, 655, 930]) c.mode(f * c.rnd(0.97, 1.03), 0.28, 0.1); return c.done(0.9, 1.6); },
  wuchtPerfekt(sr, v) { const c = new Clip(sr, 0.5, 401 + v); c.punch(420, 62, 0.024, 0.4, 1, 2.1); c.noise(400, 4500, 1.8, 0.04); for (const f of [380, 610, 905]) c.mode(f * c.rnd(0.97, 1.03), 0.3, 0.12); return c.done(0.95, 2); },
  // Treffer: Knack, berstendes Holz, Druckwelle
  treffer(sr, v) { const c = new Clip(sr, 0.36, 503 + v); c.noise(250, 1800, 1.6, 0.09, 0.002); c.punch(300, 64, 0.02, 0.24, 1, 1.8); c.body(1.8); c.noise(1100, 7500, 4.5, 0.05); for (const f of [620, 990, 1540, 2300]) c.mode(f * c.rnd(0.93, 1.07), 0.3, c.rnd(0.06, 0.12)); for (let i = 0; i < 4; i++) c.noise(1200, 6000, 2.4 - i * 0.4, 0.025, 0.022 + i * 0.024 + c.rnd(0, 0.012)); return c.done(0.95, 2); },
  schwer(sr, v) { const c = new Clip(sr, 0.6, 601 + v); c.noise(180, 1500, 2, 0.16, 0.002); c.punch(340, 48, 0.028, 0.46, 1.15, 2.2); c.body(2.2); c.noise(900, 7500, 5.5, 0.07); for (const f of [480, 790, 1260, 1950]) c.mode(f * c.rnd(0.93, 1.07), 0.32, c.rnd(0.09, 0.17)); for (let i = 0; i < 7; i++) c.noise(1000, 6000, 3 - i * 0.32, 0.03, 0.025 + i * 0.026 + c.rnd(0, 0.014)); return c.done(0.97, 2.1); },
  // Metallanteil für Waffen ab Bronze: kurz und mitteltief, damit er nicht nach Parade klingt
  klinge(sr, v) { const c = new Clip(sr, 0.3, 659 + v); c.noise(2000, 8000, 1.2, 0.03); for (const [f, a, l] of [[870, 1, 0.2], [1310, 0.8, 0.17], [2130, 0.55, 0.12], [3050, 0.3, 0.08]]) c.mode(f * c.rnd(0.98, 1.02), a, l); return c.done(0.9, 1.2); },
  // eigener Schaden: dumpf und nah, ohne Glanz, damit er nie mit einem Erfolg verwechselt wird
  verletzt(sr, v) { const c = new Clip(sr, 0.45, 701 + v); c.noise(150, 1100, 2.4, 0.11); c.punch(210, 50, 0.03, 0.36, 1.1, 2); c.mode(178, 0.3, 0.2); return c.done(0.95, 2); },
  block(sr, v) { const c = new Clip(sr, 0.3, 809 + v); c.noise(400, 2600, 1.8, 0.035); c.punch(240, 88, 0.02, 0.2, 0.9, 1.6); for (const f of [285, 455, 720]) c.mode(f * c.rnd(0.95, 1.05), 0.36, 0.11); return c.done(0.9, 1.6); },
  bruch(sr, v) { const c = new Clip(sr, 0.75, 907 + v); c.punch(300, 42, 0.035, 0.55, 1.2, 2.2); c.body(2); c.noise(500, 6000, 4.5, 0.07); for (let i = 0; i < 8; i++) { const at = 0.02 + i * i * 0.0065 + c.rnd(0, 0.01); c.noise(600, 4500, 2.8 - i * 0.22, 0.04, at); c.mode(c.rnd(300, 1100), 0.3, 0.08, at); } return c.done(0.97, 1.2); },
};
export const HIT_NAMES = Object.keys(S), VARIANTS = 3;
export const renderHit = (name, sampleRate, variant = 0) => S[name](sampleRate, variant);
