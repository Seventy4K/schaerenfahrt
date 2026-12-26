// Alle Klänge synthetisiert (WebAudio), bewusst weich gefiltert. Startet erst mit unlock() nach einer Nutzereingabe.
// Treffer, Parade und Block kommen aus hitAudio.js: hell, hart und auf eigenem Ausgang.
import { HitAudio } from './hitAudio.js';
import { spielton, wachhalten, wecken } from './tonwache.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const rnd = (a, b) => a + Math.random() * (b - a);

const BOOST = { schritt: 1.6, schwung: 2.2, schlag: 2.4, rolle: 1.7, cue_leicht: 2.6, cue_schwer: 1.3, baum: 2, rune: 1.6, tot: 1.6, zerfall: 1.6, stampf: 0.8 }; // Lautheitsausgleich
export class Audio {
  constructor(ctx) { this.ctx = ctx; this.ac = null; this._vol = 0.7; this.muted = false; this.near = 0; this.probe = 0; this.birdAt = 6; this.t = 0; }
  get volume() { return this._vol; }
  set volume(v) { this._vol = clamp(v, 0, 1); this._applyVol(); }
  setMuted(m) { this.muted = m; this._applyVol(); }
  _applyVol() { if (this.ac) for (const g of [this.master, this.hits.gain]) g.gain.setTargetAtTime(this.muted ? 0 : this._vol * this._vol * 2, this.ac.currentTime, 0.05); }

  unlock() {
    if (this.ac) { wecken(this.ac); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return; spielton();
    let ac; try { ac = this.ac = new AC(); } catch { return; }
    this.master = ac.createGain(); this.master.gain.value = 0; const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    const top = ac.createBiquadFilter(); top.type = 'highshelf'; top.frequency.value = 6000; top.gain.value = -7; // nimmt Schärfe
    this.hits = new HitAudio(ac); this.master.connect(this.hits.duck); this.hits.duck.connect(comp); comp.connect(top); top.connect(ac.destination);
    const len = ac.sampleRate * 3, mk = f => { const b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0); f(d); const x = 4000; for (let i = 0; i < x; i++) { const u = i / x; d[i] = d[i] * u + d[len - x + i] * (1 - u); } b.loopLen = (len - x) / ac.sampleRate; return b; };
    this.white = mk(d => { for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; });
    this.brown = mk(d => { let l = 0; for (let i = 0; i < len; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } });
    // kurzer, dunkler Hall
    const ir = ac.createBuffer(2, ac.sampleRate * 1.3, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < d.length; i++) { l += 0.25 * ((Math.random() * 2 - 1) - l); d[i] = l * Math.pow(1 - i / d.length, 3.2); } }
    this.rev = ac.createConvolver(); this.rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = 0.55; this.rev.connect(rg); rg.connect(this.master);
    const loop = (buf, type, f, q) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.loopLen; s.playbackRate.value = rnd(0.94, 1.06); const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ac.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(0, Math.random() * 2); return { f: fl.frequency, g: g.gain }; };
    this.loops = { wind: loop(this.brown, 'lowpass', 420, 0.3), pfeif: loop(this.white, 'bandpass', 520, 2.2), meer: loop(this.brown, 'lowpass', 700, 0.2), schaum: loop(this.white, 'bandpass', 1500, 0.5), rumpf: loop(this.white, 'bandpass', 700, 0.6), wald: loop(this.white, 'bandpass', 2300, 0.7), regen: loop(this.white, 'highpass', 2600, 0.3), prassel: loop(this.white, 'bandpass', 900, 0.4), orgel: loop(this.brown, 'bandpass', 190, 1.6) };
    this._applyVol(); wecken(ac); wachhalten(this);
  }

  update(dt) {
    if (!this.ac) return; this.t += dt; const c = this.ctx, L = this.loops, now = this.ac.currentTime, set = (p, v, k = 0.25) => p.setTargetAtTime(v, now, k);
    const P = c.player?.pos, w = c.wind?.speed ?? 5; this.probe -= dt;
    if (P && c.world?.heightAt && this.probe <= 0) { // Nähe zum Wasser: Anteil der Proben unter dem Meeresspiegel
      this.probe = 0.5; let n = 0; for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 6 + i * 4; if (c.world.heightAt(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r) < 0) n += r < 26 ? 1.4 : 0.8; }
      this.near = clamp(n / 9, 0, 1); this.river = c.world.riverAt ? clamp(c.world.riverAt(P.x, P.z), 0, 1) : 0; this.forest = c.world.forestAt ? c.world.forestAt(P.x, P.z) : 0; this.dry = c.world.dryAt?.(P.x, P.z) ?? 0; this.moor = c.world.moorAt?.(P.x, P.z) ?? 0; if (!c.paused) wecken(this.ac);
    }
    const quiet = c.paused ? 0.35 : 1, t = this.t, gust = this.tief ? 0 : 0.75 + 0.25 * Math.sin(t * 0.43 + 1.3 * Math.sin(t * 0.17)), s = clamp(w / 14, 0, 1.45), rain = c.wind?.rain ?? 0, off = this.tief ? 0 : 1; this.tief?.mix(quiet); // unter dem Meer weht nichts und brandet nichts (hoehlenklang.js)
    set(L.regen.g, 0.055 * rain * rain * quiet, 0.8); set(L.prassel.g, 0.075 * rain * (0.85 + 0.15 * gust) * quiet, 0.8); set(L.orgel.g, 0.5 * clamp(s - 0.95, 0, 0.5) * gust * quiet, 0.5); set(L.orgel.f, 150 + 90 * gust, 0.4);
    set(L.wind.g, (0.05 + 0.34 * s * s) * gust * quiet); set(L.wind.f, 260 + 520 * s * gust);
    set(L.pfeif.g, 0.05 * clamp(s - 0.45, 0, 1) * gust * quiet); set(L.pfeif.f, 420 + 260 * gust * s);
    const roll = 0.55 + 0.45 * Math.sin(t * 0.72 + Math.sin(t * 0.31) * 1.4), sea = clamp((c.ocean?.height ?? 0.5) / 2, 0.15, 1);
    set(L.meer.g, off * this.near * (0.12 + 0.3 * sea) * (0.5 + 0.5 * roll) * quiet, 0.4); set(L.meer.f, 380 + 500 * roll);
    set(L.schaum.g, off * (this.near * (0.012 + 0.03 * sea) * roll * roll + (this.river || 0) * 0.022) * quiet, 0.3);
    const v = c.player?.mode === 'boot' || c.player?.ride || c.player?.deck ? Math.abs((c.player.ride || c.player.deck || c).boat?.tel?.speed ?? 0) / (c.boat?.d?.pace || 1) : 0; set(L.rumpf.g, clamp(v / 7, 0, 1) * 0.085 * (0.8 + 0.2 * Math.sin(t * 2.3)) * quiet, 0.2); set(L.rumpf.f, 420 + v * 105);
    set(L.wald.g, (this.forest || 0) * 0.016 * (0.4 + s) * gust * quiet * (1 - this.near * 0.5), 0.5);
    const day = c.day ?? 0.5; if (!c.paused && w < 12 && c.player?.mode !== 'boot' && (this.moor > 0.5 || this.dry > 0.6) && (this.croakAt = (this.croakAt ?? 1) - dt) <= 0) { if (this.moor > 0.5) { this.croakAt = rnd(1.5, 5); this._frog(); } else { this.croakAt = rnd(1.2, 3.5); this._cricket(); } }
    if (off && !c.paused && (this.birdAt -= dt) <= 0) { this.birdAt = rnd(5, 14); if (day > 0.25 && day < 0.75 && w < 11 && this.near < 0.9 && c.player?.mode !== 'boot') this._bird(); }
  }

  _out(o, wet = 0, bus = this.master) { // Lautstärke, Entfernung und Seite relativ zur Kamera
    const ac = this.ac; let v = o.vol ?? 1, pan = 0;
    if (o.pos && this.ctx.camera) { const cam = this.ctx.camera, dx = o.pos.x - cam.position.x, dy = o.pos.y - cam.position.y, dz = o.pos.z - cam.position.z, d = Math.hypot(dx, dy, dz); v *= 1 / (1 + (Math.max(0, d - 4) / 9) ** 2); if (v < 0.012) return null; const e = cam.matrixWorld.elements; pan = clamp((dx * e[0] + dz * e[2]) / (d + 2), -1, 1) * 0.7; }
    const g = ac.createGain(), p = ac.createStereoPanner(); g.gain.value = v; p.pan.value = pan; g.connect(p); p.connect(bus); if (wet) { const s = ac.createGain(); s.gain.value = wet; p.connect(s); s.connect(this.rev); } return g;
  }
  _n(out, t, dur, type, f0, f1, q, vol, att = 0.003, buf = this.white) { const ac = this.ac, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 2); s.stop(t + dur + 0.02); }
  _o(out, t, dur, type, f0, f1, vol, att = 0.004) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02); }
  _frog() { const out = this._out({ vol: rnd(0.25, 0.7) }, 0.7); if (!out) return; let t = this.ac.currentTime; const f = rnd(150, 260), n = 1 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) { for (let k = 0; k < 5; k++) this._o(out, t + k * 0.028, 0.035, 'triangle', f * (1 + k * 0.05), f * 0.9, 0.05, 0.006); t += rnd(0.22, 0.4); } }
  _cricket() { const out = this._out({ vol: rnd(0.15, 0.45) }, 0.2); if (!out) return; let t = this.ac.currentTime; const f = rnd(4100, 4900), n = 3 + (Math.random() * 5 | 0); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) this._o(out, t + k * 0.018, 0.014, 'sine', f, f * 1.02, 0.018, 0.003); t += 0.095; } }
  _bird() { const out = this._out({ vol: rnd(0.25, 0.6) }, 0.9); if (!out) return; let t = this.ac.currentTime; const f = rnd(1900, 2700), n = 2 + (Math.random() * 4 | 0); for (let i = 0; i < n; i++) { this._o(out, t, rnd(0.07, 0.16), 'sine', f * rnd(0.9, 1.15), f * rnd(0.85, 1.3), 0.035, 0.02); t += rnd(0.11, 0.24); } }

  play(name, o = {}) {
    if (!this.ac || this.ac.state !== 'running') return; const t = this.ac.currentTime + 0.001, k = (o.pitch ?? 1) * rnd(0.95, 1.05), N = (...a) => this._n(...a), O = (...a) => this._o(...a);
    if (this.hits.has(name)) { const d = this._out(o, this.hits.wet(name), this.hits.gain); if (d) this.hits.play(name, d, { chain: this.ctx.player?.def?.chain.stacks, ...o }); return; }
    const wet = { donner: 0.8, rune: 1, baum: 0.5, tot: 0.6, cue_unblockbar: 0.6, cue_schwer: 0.4 }[name] ?? 0.12, d = this._out(BOOST[name] ? { ...o, vol: (o.vol ?? 1) * BOOST[name] } : o, wet); if (!d) return;
    switch (name) {
      case 'schritt': { const s = o.surface; if (s === 'wasser') { N(d, t, 0.22, 'bandpass', 900 * k, 420, 0.8, 0.12, 0.02); break; } if (s === 'holz') { O(d, t, 0.09, 'triangle', 170 * k, 95, 0.16); N(d, t, 0.05, 'lowpass', 900, 300, 0.5, 0.1); break; } N(d, t, 0.1, 'lowpass', (s === 'sand' ? 700 : 520) * k, 180, 0.4, 0.2, 0.008); N(d, t + 0.02, 0.09, 'bandpass', (s === 'sand' ? 2600 : 1900) * k, 1200, 0.6, 0.025, 0.02); break; }
      case 'sprung': N(d, t, 0.16, 'bandpass', 500, 900, 0.8, 0.07, 0.04); break;
      case 'landung': O(d, t, 0.14, 'sine', 110 * k, 50, 0.3); N(d, t, 0.14, 'lowpass', 700, 200, 0.4, 0.2); break;
      case 'rolle': N(d, t, 0.34, 'bandpass', 420, 750, 0.6, 0.16, 0.12); break;
      case 'schwung': N(d, t, 0.2, 'bandpass', 480 * k, 1500 * k, 1.4, 0.2, 0.09); break;
      case 'platsch': N(d, t, 0.45, 'bandpass', 1100 * k, 350, 0.6, 0.28, 0.01); N(d, t + 0.05, 0.3, 'lowpass', 500, 180, 0.5, 0.25); break;
      case 'hack': O(d, t, 0.1, 'triangle', 235 * k, 95, 0.45); N(d, t, 0.06, 'bandpass', 1500 * k, 700, 1, 0.35); N(d, t + 0.03, 0.12, 'lowpass', 700, 220, 0.5, 0.15); break;
      case 'klirr': { const m = 0.7 + 0.12 * (o.tier || 1); N(d, t, 0.03, 'highpass', 3200, 1800, 0.8, 0.3); O(d, t, 0.16 * m, 'triangle', 2350 * k, 2280 * k, 0.1 * m); O(d, t, 0.11 * m, 'sine', 3720 * k, 3650 * k, 0.07 * m); O(d, t, 0.07, 'triangle', 190 * k, 90, 0.35); N(d, t + 0.04, 0.16, 'bandpass', 1900, 900, 0.8, 0.09); break; } // Klinge auf Fels
      case 'donner': { const q = o.near ?? 0.5; if (q > 0.55) { N(d, t, 0.35, 'highpass', 1800, 700, 0.4, 0.5 * q, 0.004); N(d, t + 0.05, 0.5, 'bandpass', 1300, 300, 0.6, 0.6 * q); } O(d, t + 0.03, 1.1, 'sine', 62, 30, 0.5 * (0.4 + q), 0.05); for (let i = 0; i < 6; i++) N(d, t + 0.1 + i * rnd(0.22, 0.42), rnd(0.8, 1.7), 'lowpass', rnd(140, 320) + 260 * q, 60, 0.5, rnd(0.35, 0.8) * (0.55 + 0.6 * q), rnd(0.08, 0.3), this.brown); break; }
      case 'brecher': N(d, t, 0.18, 'lowpass', 420, 90, 0.7, 0.8, 0.004); O(d, t, 0.3, 'sine', 88, 36, 0.6); N(d, t + 0.03, 1.3, 'bandpass', 1500 * k, 420, 0.4, 0.34, 0.07); N(d, t + 0.35, 1.1, 'highpass', 2600, 1500, 0.3, 0.07, 0.2); break;
      case 'halse': O(d, t, 0.16, 'triangle', 150 * k, 52, 0.75); N(d, t, 0.07, 'bandpass', 1100, 500, 1, 0.5); N(d, t + 0.02, 0.3, 'bandpass', 620, 260, 0.8, 0.4); for (let i = 0; i < 3; i++) N(d, t + 0.16 + i * 0.07, 0.06, 'lowpass', 1500, 500, 0.6, 0.18); break;
      case 'baum': for (let i = 0; i < 7; i++) N(d, t + i * i * 0.022, 0.06, 'bandpass', rnd(600, 1500), 400, 2, 0.22); N(d, t + 0.4, 0.9, 'bandpass', 500, 1300, 0.5, 0.16, 0.6); O(d, t + 1.25, 0.4, 'sine', 85, 34, 0.7); N(d, t + 1.25, 0.6, 'lowpass', 700, 120, 0.4, 0.45); break;
      case 'tot': [293, 246, 196, 146].forEach((f, i) => O(d, t + i * 0.28, 1.3, 'triangle', f, f * 0.985, 0.16, 0.05)); break;
      case 'zerfall': for (let i = 0; i < 9; i++) N(d, t + rnd(0, 0.4), 0.07, 'bandpass', rnd(500, 1700), 400, 2, 0.24); N(d, t, 0.6, 'lowpass', 900, 150, 0.4, 0.3); O(d, t, 0.7, 'sine', 190, 55, 0.22, 0.03); break;
      case 'taumeln': O(d, t, 0.45, 'triangle', 130 * k, 72, 0.25, 0.03); N(d, t + 0.02, 0.2, 'bandpass', 650, 380, 3, 0.2); break;
      case 'rune': [293.7, 440, 587.3, 880].forEach((f, i) => O(d, t + i * 0.16, 2.6 - i * 0.3, 'sine', f, f, 0.14 - i * 0.02, 0.09)); break;
      case 'proviant': O(d, t, 0.1, 'triangle', 190 * k, 120, 0.3); N(d, t, 0.08, 'bandpass', 900, 500, 1, 0.25); [523, 784].forEach((f, i) => O(d, t + 0.08 + i * 0.09, 0.4, 'sine', f, f, 0.12, 0.02)); break;
      case 'schub': O(d, t, 0.9, 'triangle', 147, 220, 0.24, 0.12); O(d, t + 0.05, 0.9, 'triangle', 220, 330, 0.16, 0.15); N(d, t, 1.4, 'bandpass', 380, 1500, 0.6, 0.4, 0.3); for (let i = 0; i < 3; i++) O(d, t + i * 0.16, 0.16, 'sine', 105, 52, 0.45); break;
      case 'beere': for (let i = 0; i < 2; i++) N(d, t + i * 0.13, 0.07, 'bandpass', 1300 * k, 650, 1.5, 0.16, 0.01); O(d, t + 0.1, 0.35, 'sine', 392, 523, 0.07, 0.05); break;
      case 'knurren': O(d, t, 0.5, 'triangle', 82 * k, 58, 0.24, 0.12); N(d, t, 0.5, 'bandpass', 260, 170, 2.5, 0.34, 0.15, this.brown); break;
      case 'schlag': N(d, t, 0.2, 'bandpass', 330 * k, 950 * k, 1.1, 0.24, 0.08); break;
      case 'stampf': O(d, t, 0.32, 'sine', 95, 34, 0.75); N(d, t, 0.3, 'lowpass', 850, 130, 0.5, 0.45); break;
      // Ankündigungen: leicht = kurzes Knarzen, schwer = tiefes Anschwellen, unblockbar = Tritonus-Doppelton
      case 'cue_leicht': N(d, t, 0.2, 'bandpass', 480 * k, 950 * k, 5, 0.6, 0.12); O(d, t, 0.2, 'triangle', 210 * k, 300 * k, 0.11, 0.1); break;
      case 'cue_schwer': O(d, t, 0.75, 'triangle', 72, 128, 0.36, 0.5); N(d, t, 0.75, 'bandpass', 220, 520, 3, 0.6, 0.5, this.brown); for (let i = 0; i < 4; i++) N(d, t + i * 0.14, 0.05, 'bandpass', 620 + i * 90, 420, 4, 0.3); break;
      case 'cue_unblockbar': for (const s of [0, 0.17]) { O(d, t + s, 0.42, 'triangle', 311, 305, 0.2, 0.015); O(d, t + s, 0.42, 'sine', 440, 431, 0.17, 0.015); } O(d, t, 0.8, 'sine', 55, 68, 0.4, 0.3); break;
      case 'cue_projektil': O(d, t, 0.55, 'sine', 330 * k, 620 * k, 0.2, 0.3); N(d, t, 0.5, 'bandpass', 700, 1500, 4, 0.22, 0.3); break;
      case 'schuss': N(d, t, 0.22, 'bandpass', 1500 * k, 450, 1.6, 0.4, 0.01); O(d, t, 0.14, 'triangle', 420 * k, 160, 0.22); break;
      case 'beute': N(d, t, 0.06, 'bandpass', 2600 * k, 1500, 1.2, 0.18); [440, 659, 988].forEach((f, i) => O(d, t + 0.04 + i * 0.075, 0.55 - i * 0.08, 'sine', f * k, f * k * 0.998, 0.13 - i * 0.025, 0.006)); break;
      case 'zu_frueh': O(d, t, 0.12, 'triangle', 160, 120, 0.12); break;
    }
  }
  dispose() { this.ac?.close(); this.ac = null; }
}
