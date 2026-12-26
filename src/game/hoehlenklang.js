// Klang unter dem Meer: kein Wind, sondern Raum. Langer Höhlenhall für alles, was unten klingt, Wasserfall nach Nähe, Tropfen, glucksendes Ufer, fallende Steinchen.
// Beim Hinausfahren in die große Halle setzen die Streicher ein (data/streicher.mp3, gesetzt und gemischt von tools/streicher/streicher.py). Solange A.tief gesetzt ist, schweigen in audio.js Wind, Brandung und Vögel.
import noten from '../data/streicher.mp3';
import D from '../data/hoehle.json';
const K = D.klang, rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], clamp = (x, a, b) => x < a ? a : x > b ? b : x;

export class Hoehlenklang {
  constructor(cave) { this.cave = cave; this.A = null; }
  start(A) { // erst wenn der Ton läuft; nach dem Laden kann das später sein als die Höhle selbst
    const ac = A.ac, g = v => { const n = ac.createGain(); n.gain.value = v; return n; }; this.A = A; this.t = 0; this.next = { tropf: 0.5, stelle: 4, fern: 2, ufer: 2, stein: 14 }; this.stelle = null; this.v = 0; this.last = -1e9;
    this.out = g(0); this.out.connect(A.master); this.out.gain.setTargetAtTime(1, ac.currentTime, 0.8);
    const n = ac.sampleRate * K.hall | 0, ir = ac.createBuffer(2, n, ac.sampleRate), pre = ac.sampleRate * 0.024 | 0; // Hall: hohe Töne verklingen schneller, als liefe der Klang die Wände entlang
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0, m = 0; for (let i = pre; i < n; i++) { const u = (i - pre) / (n - pre), k = 0.42 * (1 - u) ** 2 + 0.05; l += k * (Math.random() * 2 - 1 - l); m += 0.012 * (l - m); d[i] = (l - m) / Math.sqrt(k) * Math.exp(-6.5 * u); } }
    this.rev = ac.createConvolver(); this.rev.buffer = ir; this.back = g(0.6); this.rev.connect(this.back); this.back.connect(A.master); this.dry = A.rev; A.rev = this.rev;
    this.src = []; const loop = (buf, type, f, q) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), o = g(0); s.buffer = buf; s.loop = true; s.loopEnd = buf.loopLen; fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(o); o.connect(this.out); s.start(0, Math.random() * 2); this.src.push(s); return { f: fl.frequency, g: o.gain }; };
    this.fall = loop(A.brown, 'lowpass', 500, 0.3); this.gischt = loop(A.white, 'bandpass', 1900, 0.5);
    this.raum = [55, 82.6, 110.4, 164.6].map((f, i) => { const o = ac.createOscillator(), v = g(0); o.frequency.value = f; o.connect(v); v.connect(this.out); o.start(); this.src.push(o); return { g: v.gain, k: [1, 0.7, 0.45, 0.2][i], w: 0.05 + i * 0.023 }; }); // der Raum selbst, kaum hörbar
    this.lied = null; this.want = 0; try { const b = Uint8Array.from(atob(noten.slice(noten.indexOf(',') + 1)), c => c.charCodeAt(0)); ac.decodeAudioData(b.buffer, q => { if (this.A) this.buf = q; }, () => {}); } catch { /* dann ohne Streicher */ }
    A.tief = this;
  }
  stop() { // nach oben oder neue Welt: alles ausklingen lassen und abhängen
    const A = this.A; if (!A) return; this.A = null; A.tief = null; A.rev = this.dry; this.buf = null; if (!A.ac) return; const t = A.ac.currentTime; this.out.gain.setTargetAtTime(0, t, 0.5); this.lied?.g.setTargetAtTime(0, t, 0.7);
    for (const s of [...this.src, ...(this.lied ? [this.lied.s] : [])]) try { s.stop(t + 4); } catch {} const { out, back, rev } = this; setTimeout(() => { out.disconnect(); rev.disconnect(); back.disconnect(); }, 8000); this.lied = null;
  }
  streicher() { this.want = 5; } // einsetzen, sobald die Aufnahme bereit ist
  mix(quiet) { // jedes Bild aus audio.js, auch in der Pause
    const A = this.A, now = A.ac.currentTime, set = (p, v, k = 0.4) => p.setTargetAtTime(v, now, k), v = this.v, L = this.lied, duck = L ? K.weichen : 1; // unter den Streichern tritt das Wasser zurück
    set(this.fall.g, K.fall * v * quiet * duck, 0.6); set(this.fall.f, 170 + 700 * v, 0.6); set(this.gischt.g, K.gischt * v * v * quiet * duck, 0.6);
    for (const r of this.raum) set(r.g, K.raum * r.k * (0.6 + 0.4 * Math.sin(A.t * r.w * 6.283)) * quiet, 1); if (L) set(L.g, K.streicher * quiet, 0.2);
  }
  // falls = Wasserfälle [x, z, Reichweite]
  update(dt, cam, falls) {
    const A0 = this.cave.ctx.audio; if (!A0?.ac || A0.ac.state !== 'running') return; if (!this.A) this.start(A0); const A = this.A, ac = A.ac, N = this.next, due = (k, a, b) => { if ((N[k] -= dt) > 0) return false; N[k] = rnd(a, b); return true; };
    if (this.want > 0) { this.want -= dt; if (this.buf && ac.currentTime - this.last > K.pause) { this.want = 0; this.last = ac.currentTime; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.buf; g.gain.value = K.streicher; s.connect(g); g.connect(A.master); s.start(); const L = this.lied = { s, g: g.gain }; s.onended = () => { if (this.lied === L) this.lied = null; }; } }
    this.v = Math.min(1, falls.reduce((q, [x, z, r]) => q + 1 / (1 + (Math.hypot(cam.x - x, cam.y, cam.z - z) / r) ** 2) ** 1.4, 0));
    if (Math.random() < dt * 14 * this.v * this.v) { const f = rnd(420, 1500); this.ton(rnd(0.1, 0.4) * this.v, 0.4, (d, t) => A._o(d, t, rnd(0.03, 0.08), 'sine', f, f * rnd(1.1, 1.7), 0.09, 0.006)); } // einzelne Spritzer, damit es Wasser bleibt und kein Rauschen
    if (due('tropf', 0.4, 2.4)) this.tropfen(rnd(900, 2100), rnd(0.28, 0.8), 1, rnd(-0.6, 0.6));
    if (due('stelle', 9, 22)) this.stelle = { n: rnd(5, 13) | 0, t: 0, takt: rnd(0.6, 1.5), f: rnd(800, 1700), v: rnd(0.15, 0.4), pan: rnd(-0.9, 0.9) }; // eine Stelle, die eine Weile gleichmäßig tropft
    const S = this.stelle; if (S && (S.t -= dt) <= 0) { S.t = S.takt * rnd(0.94, 1.06); this.tropfen(S.f * rnd(0.97, 1.03), S.v, 0.8, S.pan); if (--S.n <= 0) this.stelle = null; }
    if (due('fern', 3, 9)) { const f = rnd(260, 620), p = rnd(-0.9, 0.9); this.ton(rnd(0.25, 0.6), 2.2, (d, t) => { A._o(d, t, 0.05, 'sine', f * 1.5, f, 0.05, 0.004); A._o(d, t + 0.05, 0.13, 'sine', f, f * 1.9, 0.13, 0.012); }, p); } // tiefes Plopp in ein fernes Becken
    if (due('ufer', 1.2, 4.5) && A.near > 0.25) { const p = rnd(-0.7, 0.7); this.ton(rnd(0.3, 0.8) * A.near, 0.5, (d, t) => { for (let i = 0, n = 1 + (Math.random() * 3 | 0); i < n; i++) { const f = rnd(190, 420); A._o(d, t + i * rnd(0.1, 0.2), rnd(0.09, 0.16), 'sine', f, f * rnd(1.3, 1.8), 0.09, 0.03); } }, p); }
    if (due('stein', 18, 45)) { if (Math.random() < 0.4) this.ton(0.5, 1.2, (d, t) => { const f = pick([36.7, 41.2, 49]); A._o(d, t, 5, 'sine', f, f * 0.94, 0.5, 1.6); A._o(d, t + 0.3, 4.4, 'triangle', f * 2, f * 1.9, 0.09, 1.6); }); // der Berg arbeitet
      else { const p = rnd(-0.9, 0.9), k = rnd(0.8, 1.3); this.ton(rnd(0.4, 0.9), 1.4, (d, t) => { let u = 0; for (let i = 0, n = rnd(4, 10) | 0; i < n; i++) { const f = rnd(1100, 2400) * k; A._n(d, t + u, 0.025, 'bandpass', f, f * 0.8, 4, 0.5 * (1 - i / n * 0.7), 0.002); A._o(d, t + u, 0.03, 'triangle', f * 0.45, f * 0.4, 0.05, 0.002); u += rnd(0.05, 0.3) * (1 - i / n * 0.5); } }, p); } } // Steinchen kullern
  }
  tropfen(f, vol, wet, pan) { const A = this.A; this.ton(vol, wet, (d, t) => { A._o(d, t, 0.09, 'sine', f, f * 1.5, 0.12, 0.004); A._o(d, t + 0.32, 0.09, 'sine', f, f * 1.5, 0.03, 0.004); }, pan); }
  ton(vol, wet, f, pan = 0) { const A = this.A, ac = A.ac, g = ac.createGain(), p = ac.createStereoPanner(), s = ac.createGain(); g.gain.value = vol; p.pan.value = pan; s.gain.value = wet; g.connect(p); p.connect(this.out); p.connect(s); s.connect(this.rev); f(g, ac.currentTime + 0.001); }
}
