// Trommeln im Takt und Handtrimm „im Zug“: reine Regeln ohne Grafik und Ton. Ergebnis: boat.song (m/s zusätzlich durch das Lied) und boat.ease (Anteil Rumpfwiderstand, den guter Trimm abnimmt).
import data from '../data/takt.json';
import { clamp, smooth } from './noise.js';
const KN = 1 / 1.944, BAR = 8; // m/s je Knoten; Achtel je Takt
export const SONGS = data.lieder.map(l => { const verses = l.strophen.map(s => s.trim().split(/\s+/).map(x => x === '.' ? null : { k: x - 1 })), all = verses.flat(); return { ...l, step: 30 / l.bpm, verses, dense: all.filter(Boolean).length / all.length * BAR }; }); // dense: Schläge je Takt

export class Takt {
  constructor() { this.level = 0; this.carry = 0; this.zug = 0; this.gust = 0; this.gustWait = 0; this.avg = 0; this.choir = 0; this.guest = 0; this.song = 0; this.slack = 0; this.im = false; this.events = []; this.clear(); }
  clear() { this.phase = 'still'; this.pos = 0; this.done = new Map(); this.next = 0; this.first = 0; this.run = 0; this.missed = 0; this.im = false; } // phase: still, lied (mitmachen), traegt (Lied läuft allein weiter)
  get S() { return SONGS[this.song]; }
  get singing() { return this.phase === 'lied'; }
  get power() { return this.carry > 0 ? Math.max(this.level, data.traegtAb) : this.level; } // solange das Lied trägt, geht nichts verloren
  get kn() { return this.phase !== 'still' && (this.im || this.carry > 0) ? this.S.kn : 0; } // eigener Bonus: ganz oder gar nicht
  noteAt(i) { const V = this.S.verses, n = V[0].length; return i < 0 ? null : V[Math.floor(i / n) % V.length][i % n]; }
  emit(type, o) { if (this.events.length < 12) this.events.push({ type, ...o }); }
  // song: Nummer des Lieds. at: { song, pos } eines trommelnden Mitspielers in der Nähe, beim selben Lied dann im selben Takt einsteigen
  start(song, at) {
    const rejoin = this.phase !== 'still' && this.song === song, pos = this.pos; if (!rejoin) { this.level = this.carry = 0; this.clear(); this.song = song; } if (at?.song !== song) at = null; this.missed = 0; this.run = 0; this.done.clear();
    const s = this.S.step, bar = s * BAR; if (rejoin || at) { const p = at ? at.pos : pos, start = Math.ceil((p + s * data.vorlauf) / bar) * bar; this.pos = p; this.next = Math.max(0, Math.round(start / s)); } else { this.pos = -s * 2 * data.vorlauf; this.next = 0; }
    this.first = this.next; this.phase = 'lied'; this.emit('start');
  }
  stop() { if (this.phase !== 'still') { this.emit('ende'); this.clear(); } }
  gain(v) { this.level = clamp(this.level + v, 0, 1); if (this.level >= data.schub.an) this.im = true; else if (this.level < data.schub.aus) this.im = false; }
  // Anschlag einer der drei Trommeln (k 0 bis 2). Liefert { q: 'perfekt'|'gut'|'falsch'|'leer', i, off }
  press(k) {
    const s = this.S.step, g = data.gewinn, F = data.fenster, n1 = this.S.dense, win = Math.min(F.gut + this.slack, s * 0.62); let best = -1, off = 9;
    for (let i = Math.max(this.next, Math.floor((this.pos - win) / s)); i * s <= this.pos + win; i++) { const n = this.noteAt(i); if (!n || this.done.has(i)) continue; const d = this.pos - i * s; if (Math.abs(d) > win) continue; const w = Math.abs(d) + (n.k === k ? 0 : win); if (w < off) { off = w; best = i; } }
    if (best < 0) { if (this.pos > (this.first - 1) * s) this.gain(g.leer); return { q: 'leer' }; }
    const d = this.pos - best * s, n = this.noteAt(best); this.missed = 0;
    if (n.k !== k) { this.done.set(best, 'falsch'); this.run = 0; this.gain(g.falsch / n1); return { q: 'falsch', i: best, off: d }; }
    const q = Math.abs(d) <= F.perfekt + this.slack ? 'perfekt' : 'gut'; this.done.set(best, q); this.run++; this.gain(g[q] / n1); return { q, i: best, off: d };
  }
  update(dt) {
    this.carry = Math.max(0, this.carry - dt); if (!this.singing && !this.carry) this.level = Math.max(0, this.level - data.abklingen * dt);
    if (this.phase === 'still') return; this.pos += dt; const s = this.S.step;
    if (this.phase === 'traegt') { if (!this.carry) this.stop(); return; }
    while (this.next * s < this.pos - Math.min(data.fenster.gut + this.slack, s * 0.62)) { // vorbei
      const i = this.next++; if (this.noteAt(i) && !this.done.has(i)) { this.run = 0; this.missed++; this.gain(data.gewinn.daneben / this.S.dense); this.emit('daneben', { i }); } this.done.delete(i - 16);
      if (this.missed >= data.aufhoeren * this.S.dense) { if (this.carry) { this.phase = 'traegt'; this.missed = 0; } else this.stop(); return; }
      if (i % BAR === BAR - 1 && this.level >= data.traegtAb) { this.level = 1; this.carry = data.traegt; this.phase = 'traegt'; this.done.clear(); this.emit('traegt'); return; }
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
  // Fester Bonus in m/s, um den das Boot voraus läuft (boat.song). Gilt beim Rudern und unter Segel, sobald das Boot Fahrt macht. guest: Knoten durch das Lied eines Mitfahrers
  pace(b, dt) {
    const Z = data.schub, t = b.tel, kn = Math.max(this.kn, this.guest), stop = b.capsized || b.sunk || t.grounded, on = stop ? 0 : b.row > 0 ? 1 : b.stage > 0 ? smooth(Z.fahrt[0], Z.fahrt[1], t.speed - b.song) * this.calm(b) : 0;
    return b.song + (kn * KN * on - b.song) * (1 - Math.exp(-dt / (stop ? Z.bremst : Z.folgt)));
  }
  // Riemenschlag im Lied: zwei Züge je Takt, jeder beginnt auf einer Zählzeit
  get stroke() { const T = this.S.step * 4; return { rate: 2 * Math.PI / T, phase: this.pos / T * 2 * Math.PI }; }
}
