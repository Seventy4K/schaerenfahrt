// Seelied im Takt und Handtrimm „im Zug“: reine Regeln ohne Grafik und Ton. Ergebnis: boat.song (Tempo durch das Lied) und boat.ease (Anteil Rumpfwiderstand, den guter Trimm abnimmt).
import data from '../data/takt.json';
import { clamp } from './noise.js';
export const SONGS = data.lieder.map(l => ({ ...l, step: 30 / l.bpm, verses: l.strophen.map(s => s.trim().split(/\s+/).map(x => x === '.' ? null : x === 'T' ? { k: 'T' } : { k: 'S', semi: +x.slice(1) })) }));
export const songFor = wind => { const i = SONGS.findIndex(s => wind < s.bis); return i < 0 ? SONGS.length - 1 : i; };

export class Takt {
  constructor() { this.level = 0; this.carry = 0; this.zug = 0; this.gust = 0; this.gustWait = 0; this.avg = 0; this.choir = 0; this.guest = 0; this.song = 0; this.slack = 0; this.events = []; this.clear(); }
  clear() { this.phase = 'still'; this.pos = 0; this.done = new Map(); this.next = 0; this.run = 0; this.missed = 0; } // phase: still, lied (mitmachen), traegt (Lied läuft allein weiter)
  get S() { return SONGS[this.song]; }
  get singing() { return this.phase === 'lied'; }
  get power() { return this.carry > 0 ? Math.max(this.level, data.traegtAb) : this.level; } // solange das Lied trägt, geht nichts verloren
  noteAt(i) { const V = this.S.verses, n = V[0].length; return i < 0 ? null : V[Math.floor(i / n) % V.length][i % n]; }
  lengthOf(i) { let k = 1; while (k < 4 && !this.noteAt(i + k)) k++; return k * this.S.step; } // bis zur nächsten Note
  emit(type, o) { if (this.events.length < 12) this.events.push({ type, ...o }); }
  // at: { song, pos } eines singenden Mitspielers in der Nähe, dann im selben Takt einsteigen
  start(wind, at) {
    const rejoin = this.phase === 'traegt'; if (!rejoin) this.song = at ? at.song : songFor(wind); this.missed = 0; this.run = 0; this.done.clear();
    const bar = this.S.step * 8; if (rejoin || at) { const p = at ? at.pos : this.pos, start = Math.ceil((p + this.S.step * data.vorlauf) / bar) * bar; this.pos = p; this.next = Math.max(0, Math.round(start / this.S.step)); } else { this.pos = -this.S.step * 2 * data.vorlauf; this.next = 0; }
    this.first = this.next; this.phase = 'lied'; this.emit('start');
  }
  stop() { if (this.phase !== 'still') { this.emit('ende'); this.clear(); } }
  gain(v) { this.level = clamp(this.level + v, 0, 1); }
  // Anschlag von Trommel (T) oder Stimme (S). Liefert { q: 'perfekt'|'gut'|'falsch'|'leer', i, off }
  press(k) {
    const s = this.S.step, g = data.gewinn, F = data.fenster, win = Math.min(F.gut + this.slack, s * 0.62); let best = -1, off = 9;
    for (let i = Math.max(this.next, Math.floor((this.pos - win) / s)); i * s <= this.pos + win; i++) { const n = this.noteAt(i); if (!n || this.done.has(i)) continue; const d = this.pos - i * s; if (Math.abs(d) > win) continue; const w = Math.abs(d) + (n.k === k ? 0 : win); if (w < off) { off = w; best = i; } }
    if (best < 0) { if (this.pos > (this.first - 1) * s) this.gain(g.leer); return { q: 'leer' }; }
    const d = this.pos - best * s, n = this.noteAt(best); this.missed = 0;
    if (n.k !== k) { this.done.set(best, 'falsch'); this.run = 0; this.gain(g.falsch); return { q: 'falsch', i: best, off: d }; }
    const q = Math.abs(d) <= F.perfekt + this.slack ? 'perfekt' : 'gut'; this.done.set(best, q); this.run++; this.gain(g[q]); return { q, i: best, off: d };
  }
  update(dt) {
    this.carry = Math.max(0, this.carry - dt); if (!this.singing && !this.carry) this.level = Math.max(0, this.level - data.abklingen * dt);
    if (this.phase === 'still') return; this.pos += dt; const s = this.S.step, V = this.S.verses[0].length;
    if (this.phase === 'traegt') { if (!this.carry) this.stop(); return; }
    while (this.next * s < this.pos - Math.min(data.fenster.gut + this.slack, s * 0.62)) { // vorbei
      const i = this.next++; if (this.noteAt(i) && !this.done.has(i)) { this.run = 0; this.missed++; this.gain(data.gewinn.daneben); this.emit('daneben', { i }); } this.done.delete(i - 16);
      if (this.missed >= data.aufhoeren) { if (this.carry) { this.phase = 'traegt'; this.missed = 0; } else this.stop(); return; }
      if (i % V === V - 1 && this.level >= data.traegtAb) { this.level = 1; this.carry = data.traegt; this.phase = 'traegt'; this.done.clear(); this.emit('traegt'); return; }
    }
  }
  // Trimm von Hand: im schmalen Fenster kommt das Boot „in Zug“, eine Böe gibt dann einen Schub
  trim(b, dt) {
    const Z = data.zug, B = data.boee, t = b.tel, on = !b.autoTrim && b.stage > 0 && !b.capsized && t.drive > 0 && t.speed > Z.minFahrt, d = Math.abs(b.sheet - t.best); this.off = on ? b.sheet - t.best : 0;
    this.zug = clamp(this.zug + (on && d <= Z.fein ? dt / Z.auf : on && d <= Z.weit ? 0 : -dt / Z.ab), 0, 1);
    this.avg = this.avg ? this.avg + (t.tw - this.avg) * Math.min(1, dt / B.mittel) : t.tw; this.gust = Math.max(0, this.gust - dt); this.gustWait = Math.max(0, this.gustWait - dt);
    if (t.tw > this.avg * B.anstieg && !this.gustWait && on) { if (this.zug >= B.zug && d <= Z.weit) { this.gust = B.dauer; this.gustWait = B.pause; this.emit('boee'); } }
    const H = data.hilfe; return this.calm(b) * (this.zug * H.zug + (this.gust > 0 ? H.boee * Math.min(1, this.gust) : 0));
  }
  calm(b) { return clamp((data.hilfe.krank - Math.abs(b.tel.heel)) / 14, 0, 1); } // stark gekrängt schiebt nichts zusätzlich, sonst singt man sich in die Kenterung
  // Tempo durch das Lied: Anteil, um den das Boot schneller fährt. Rudern gewinnt am meisten, unter Segel hilft es weniger
  pace(b, dt) {
    const V = data.tempo, p = Math.max(this.power, this.guest), goal = b.capsized || !p ? 0 : (b.stage > 0 ? V.segel * this.calm(b) : b.row ? V.rudern : 0) * p + (this.choir && (b.stage > 0 || b.row) ? V.chor * p : 0); // guest: Takt eines Mitfahrers
    return b.song + (goal - b.song) * (1 - Math.exp(-dt / V.folgt));
  }
  // Riemenschlag im Lied: zwei Züge je Takt, jeder beginnt auf einer Zählzeit
  get stroke() { const T = this.S.step * 4; return { rate: 2 * Math.PI / T, phase: this.pos / T * 2 * Math.PI }; }
}
