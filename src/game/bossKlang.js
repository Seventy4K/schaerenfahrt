// Klänge und Trommeln für Tjalvar. Nutzt die Bausteine aus audio.js (_out, _n, _o), alles synthetisiert.
const rnd = (a, b) => a + Math.random() * (b - a);
const ready = A => A?.ac && A.ac.state === 'running';
const KL = {
  // Ansagen der Angriffe: je Klasse ein eigener Ton, tiefer und größer als bei kleinen Gegnern
  sprung: (A, d, t) => { A._n(d, t, 0.9, 'bandpass', 180, 520, 2.5, 0.9, 0.6, A.brown); A._o(d, t, 0.9, 'triangle', 58, 150, 0.4, 0.7); },
  kette: (A, d, t) => { for (let i = 0; i < 9; i++) { A._n(d, t + i * 0.105, 0.07, 'bandpass', 2300 + (i % 3) * 500, 1500, 5, 0.5); A._o(d, t + i * 0.105, 0.06, 'triangle', 720 + (i % 2) * 190, 610, 0.07); } A._o(d, t, 1.0, 'triangle', 311, 330, 0.16, 0.3); },
  wurf: (A, d, t) => { A._n(d, t, 0.35, 'bandpass', 500, 2400, 1.2, 0.7, 0.05); for (let i = 0; i < 12; i++) A._n(d, t + i * 0.028, 0.05, 'bandpass', 2600 + rnd(-300, 300), 1700, 6, 0.4); },
  hieb: (A, d, t) => { A._n(d, t, 0.42, 'bandpass', 150, 620, 1.1, 1.3, 0.16, A.brown); A._n(d, t + 0.03, 0.3, 'bandpass', 420, 1300, 1.6, 0.3, 0.12); },
  aufschlag: (A, d, t) => { A._o(d, t, 0.7, 'sine', 92, 27, 1.3, 0.003); A._n(d, t, 0.5, 'lowpass', 900, 90, 0.6, 1.1, 0.003); [196, 311, 523, 797].forEach((f, i) => A._o(d, t + 0.004, 1.5 - i * 0.28, 'sine', f, f * 0.994, 0.13 - i * 0.026, 0.003)); }, // Eisen läutet nach
  erheben: (A, d, t) => { A._o(d, t, 3.0, 'triangle', 34, 62, 0.8, 1.6); A._n(d, t, 3.2, 'lowpass', 120, 420, 0.8, 1.6, 2.0, A.brown); for (let i = 0; i < 12; i++) A._n(d, t + 0.4 + i * rnd(0.17, 0.24), 0.09, 'bandpass', rnd(350, 900), 260, 3, 0.55); },
  ruf: (A, d, t) => { for (const [f, v] of [[73, 0.55], [110, 0.42], [146.8, 0.3], [155.6, 0.24]]) { A._o(d, t, 2.4, 'sawtooth', f * 0.92, f * 1.03, v * 0.32, 0.5); A._o(d, t, 2.4, 'triangle', f, f * 0.96, v, 0.4); } A._n(d, t, 2.2, 'bandpass', 300, 900, 0.8, 1.0, 0.7, A.brown); },
  brechen: (A, d, t) => { A._o(d, t, 0.9, 'triangle', 150, 38, 0.8); for (let i = 0; i < 8; i++) A._n(d, t + rnd(0, 0.3), 0.08, 'bandpass', rnd(500, 1500), 300, 2.4, 0.6); [523, 784].forEach((f, i) => A._o(d, t + 0.06 + i * 0.07, 1.3, 'sine', f, f, 0.12, 0.004)); },
  ende: (A, d, t) => { [146.8, 220, 293.7, 440, 587.3, 740, 880].forEach((f, i) => A._o(d, t + 0.5 + i * 0.24, 3.6 - i * 0.25, 'sine', f, f, 0.17 - i * 0.012, 0.12)); A._n(d, t, 4.5, 'bandpass', 260, 1100, 0.7, 0.8, 2.2, A.brown); },
};
export function klang(ctx, name, pos, vol = 1) { const A = ctx.audio; if (!ready(A) || !KL[name]) return; const d = A._out({ pos, vol: vol * 1.7 }, name === 'aufschlag' || name === 'ruf' || name === 'ende' ? 0.8 : 0.35); if (d) KL[name](A, d, A.ac.currentTime + 0.001); }

// Trommeln: 16tel-Raster mit etwas Vorlauf. stufe 0 aus, 1 ruhig drohend, 2 zweite Hälfte
const MUSTER = [[], ['x..x..x.x..x..o.', 'x..x..x.x.ooo.o.'], ['x.ox.ox.x.ox.oxo', 'x.ox.oxxx.oxooxo']], BPM = [0, 88, 112], BASS = [55, 55, 65.4, 49];
export class Trommeln {
  constructor(ctx) { this.ctx = ctx; this.next = 0; this.i = 0; this.stufe = 0; }
  update(stufe) {
    const A = this.ctx.audio; if (!ready(A) || this.ctx.paused) return; const now = A.ac.currentTime; if (stufe !== this.stufe) { this.stufe = stufe; this.i = 0; this.next = now + 0.05; } if (!stufe) return; if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + 0.12) {
      const t = this.next, n = this.i++, bar = n >> 4, s = MUSTER[stufe][bar % 2][n & 15], out = A._out({ vol: 0.55 }, 0.35); this.next += 15 / BPM[stufe];
      if (s === 'x') { const acc = (n & 15) === 0 ? 1.3 : 0.9; A._o(out, t, 0.34, 'sine', 108, 46, 0.62 * acc, 0.003); A._n(out, t, 0.07, 'lowpass', 700, 200, 0.6, 0.3 * acc); } else if (s === 'o') { A._o(out, t, 0.2, 'sine', 176, 98, 0.24, 0.003); A._n(out, t, 0.05, 'bandpass', 900, 500, 1, 0.12); }
      if ((n & 15) === 0) { const f = BASS[bar % 4], len = 16 * 15 / BPM[stufe]; A._o(out, t, len, 'triangle', f, f, 0.2, 0.4); A._o(out, t, len, 'sine', f * 1.5, f * 1.5, 0.07, 0.8); if (stufe === 2) A._o(out, t, len, 'sawtooth', f * 2, f * 2.02, 0.022, 0.6); }
    }
  }
}
