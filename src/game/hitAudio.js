// Kampfklänge auf eigenem Weg am Ambiente-Kompressor vorbei: Einschläge behalten ihre Spitze, die Umgebung macht kurz Platz.
import { renderHit, HIT_NAMES, VARIANTS } from './hitSynth.js';
const LEITER = [0, 4, 7]; // Dur-Dreiklang: jede weitere Parade der Serie (höchstens 3) klirrt eine Stufe höher
// Schichten je Klang: [Klang, Lautstärke, folgt der Serie], dazu wie tief und wie lange (s) die Umgebung zurücktritt
const REZEPT = {
  parry: { l: [['klirr', 0.58, 1], ['wuchtParry', 0.5]], duck: 0.45, hold: 0.06, back: 0.12, wet: 0.2 },
  perfekt: { l: [['klirrPerfekt', 0.62, 1], ['wuchtPerfekt', 0.62]], duck: 0.18, hold: 0.14, back: 0.22, wet: 0.35 },
  treffer: { l: [['treffer', 1.05]], duck: 0.5, hold: 0.05, back: 0.1, wet: 0.1 },
  schwer: { l: [['schwer', 1.15]], duck: 0.3, hold: 0.1, back: 0.16, wet: 0.2 },
  verletzt: { l: [['verletzt', 0.75]], duck: 0.45, hold: 0.07, back: 0.14, wet: 0.08 },
  block: { l: [['block', 0.5]], duck: 0.65, hold: 0.04, back: 0.1, wet: 0.1 },
  bruch: { l: [['bruch', 0.85]], duck: 0.3, hold: 0.12, back: 0.2, wet: 0.25 },
};
// Waffe, falls angegeben: [Tonhöhe des Einschlags, Metallanteil]. Metall erst ab Stufe 2 (Bronze).
const WAFFE = { keule: [0.8, 0.25], axt: [0.94, 0.7], speer: [1.08, 0.8], schwert: [1.12, 1], messer: [1.28, 0.8] };
export class HitAudio {
  constructor(ac) {
    this.ac = ac; this.last = {}; this.turn = 0; this.buf = {};
    this.gain = ac.createGain(); this.gain.gain.value = 0; this.duck = ac.createGain();
    const lim = ac.createWaveShaper(), n = 4097, c = new Float32Array(n); // bis 0,55 unverändert, darüber weich bis höchstens 0,87
    for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.55 ? a : 0.55 + 0.32 * Math.tanh((a - 0.55) / 0.32)); }
    lim.curve = c; const pre = ac.createGain(); pre.gain.value = 0.25; this.gain.connect(pre); pre.connect(lim); lim.connect(ac.destination); // Kurve deckt ±4 ab
    for (const name of HIT_NAMES) this.buf[name] = Array.from({ length: VARIANTS }, (_, v) => { const d = renderHit(name, ac.sampleRate, v), b = ac.createBuffer(1, d.length, ac.sampleRate); b.copyToChannel(d, 0); return b; });
  }
  has(name) { return !!REZEPT[name]; }
  wet(name) { return REZEPT[name].wet; }
  play(name, out, { chain = 1, pitch = 1, big = false, weapon, tier = 1 } = {}) {
    if (name === 'treffer' && big) { name = 'schwer'; pitch = 1; }
    const [wp, wm] = WAFFE[weapon] || [1, 0], metall = name === 'treffer' || name === 'schwer' ? wm * Math.min(3, tier - 1) : 0; pitch *= wp;
    const ac = this.ac, R = REZEPT[name], t = ac.currentTime, soon = t - (this.last[name] ?? -1) < 0.04; this.last[name] = t; const v = this.turn++ % VARIANTS;
    for (const [b, vol, serie] of metall > 0 ? [...R.l, ['klinge', 0.13 + 0.07 * metall]] : R.l) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.buf[b][v]; s.playbackRate.value = serie ? 2 ** (LEITER[Math.min(LEITER.length, Math.max(1, chain)) - 1] / 12) : pitch * (0.96 + Math.random() * 0.08); g.gain.value = vol * (soon ? 0.5 : 1); s.connect(g); g.connect(out); s.start(t); }
    const p = this.duck.gain; p.cancelScheduledValues(t); p.setTargetAtTime(R.duck, t, 0.006); p.setTargetAtTime(1, t + R.hold, R.back);
  }
}
