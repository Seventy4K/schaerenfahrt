// node test/hitsynth.test.mjs: Kampfklänge ohne Browser prüfen (sauber, sofortiger Einsatz, Parade hell, Treffer tief)
import assert from 'node:assert/strict'; import { renderHit, HIT_NAMES, VARIANTS } from '../src/game/hitSynth.js';
const band = (d, sr, lo, hi) => { const n = Math.min(d.length, sr * 0.25 | 0); let s = 0; for (let f = lo; f < hi; f += 20) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * f * i / sr; re += d[i] * Math.cos(a); im += d[i] * Math.sin(a); } s += re * re + im * im; } return s; };
for (const sr of [44100, 48000]) for (const n of HIT_NAMES) for (let v = 0; v < VARIANTS; v++) {
  const d = renderHit(n, sr, v); let m = 0; for (const x of d) { assert(Number.isFinite(x), n); m = Math.max(m, Math.abs(x)); }
  assert(m > 0.5 && m <= 1, `${n} Spitze ${m}`); assert(d.findIndex(x => Math.abs(x) > m * 0.5) / sr < 0.006, `${n} setzt zu spät ein`); assert(Math.abs(d.at(-1)) < 1e-3, `${n} endet mit Knacks`);
}
const sr = 44100, share = n => { const d = renderHit(n, sr), h = band(d, sr, 2000, 8000); return h / (h + band(d, sr, 40, 2000)); };
const s = Object.fromEntries(HIT_NAMES.map(n => [n, +share(n).toFixed(2)])); console.log('Anteil 2-8 kHz', s);
assert(s.klirr > 0.5 && s.klirrPerfekt > 0.4); for (const n of ['treffer', 'schwer', 'verletzt', 'block', 'bruch']) assert(s[n] < 0.3, n); assert(s.verletzt < 0.05 && s.block < 0.05); console.log('ok');
