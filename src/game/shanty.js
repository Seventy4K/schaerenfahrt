// Trommellied: Q öffnet die Liedwahl, 1 2 3 wählen das Lied und schlagen dann die drei Trommeln. Klang, Notenbahn und Haltung der Figur, dazu das Hören und Sehen beim Handtrimm. Regeln in core/takt.js.
import * as THREE from 'three';
import data from '../data/takt.json';
import { Takt, SONGS } from '../core/takt.js';
import { clamp } from '../core/noise.js';
const $ = id => document.getElementById(id), _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const COL = ['#e8743f', '#f0c75e', '#7fe0dc'], KEYS = ['Digit1', 'Digit2', 'Digit3'], FONT = '"Segoe UI",sans-serif'; // tiefe, mittlere, helle Trommel
const DRUM = [-0.5, 0.12, -0.42], W = 520, H = 92, RING = 84, SPEED = 170; // Trommel im Sitzraum; Notenbahn in Punkten, Punkte je Sekunde

export class Shanty {
  constructor(ctx) {
    this.ctx = ctx; this.takt = new Takt(); this.step = 0; this.flash = { t: 9, c: '#fff', s: '' }; this.beatHit = 9; this.wahl = false; this.sheet0 = null; this.flapT = 0; 
    this.drum = drumMesh(); this.drum.visible = false; if ($('takt')) $('takt').hidden = true;
  }
  // Steuermann oder sitzender Mitfahrer (game/aboard.js) auf einem aufrechten Boot
  get aboard() { const p = this.ctx.player; return p.mode === 'boot' ? !this.ctx.boat.capsized : p.mode === 'gast' && !p.ride?.boat?.capsized; }
  get playing() { return this.aboard && this.takt.singing; }
  // ---- Eingabe, aus sailing(): Q öffnet und schließt die Liedwahl oder beendet das Lied
  input(I) {
    if (!this.aboard) return; const T = this.takt;
    if (I.pressed.delete('KeyQ')) { if (T.singing) T.stop(); else this.wahl = !this.wahl; }
    KEYS.forEach((code, i) => { if (!I.pressed.delete(code)) return; if (this.wahl) this.begin(i); else if (T.singing && i < T.S.trommeln) this.hit(i); });
  }
  begin(song) {
    const T = this.takt, m = this.near().find(m => m.lied.song === song); this.wahl = false; T.start(song, m && { song, pos: m.lied.pos + (performance.now() - m.lied.at) / 1000 }); this.step = null; this.flash.t = 9; this.sched(); this.tell(3);
  }
  hit(k) {
    const T = this.takt; T.slack = this.ctx.input?.touch ? data.fenster.touch : 0; const r = T.press(k), good = r.q === 'perfekt' || r.q === 'gut'; this.beatHit = 0; this.beat(k, good ? 1 : 0.5, r.q === 'perfekt');
    if (r.q !== 'leer' || T.pos > T.first * T.S.step) this.flash = { t: 0, c: { perfekt: '#ffe39a', gut: COL[k], falsch: '#ff8a76', leer: '#9aa5a8' }[r.q], s: r.q === 'perfekt' ? 'genau' : r.q === 'gut' ? (r.off < 0 ? 'früh' : 'spät') : r.q === 'falsch' ? 'falsch' : '' };
    this.tell(k);
  }
  tell(k) { const T = this.takt, r = x => Math.round(x * 1000) / 1000; this.told = 0; this.ctx.coop?.op('takt', [k, 0, T.song, r(T.pos), T.kn ? 1 : 0]); } // k 0 bis 2: Trommel, 3: nur der Stand. Letzter Wert: Bonus aktiv
  // ---- Mitspieler: hören und im selben Takt einsteigen
  heard(mate, [k, , song, pos, power]) {
    if (!SONGS[song]) return; mate.lied = { song, pos, power: power > 0 ? 1 : 0, at: performance.now() }; const P = mate.fig?.pos, cam = this.ctx.camera?.position; if (!P || !cam || k > 2) return;
    const d = P.distanceTo(cam); if (d > 160) return; this.beat(k, (1 + (Math.max(0, d - 4) / 9) ** 2) / (1 + (d / 40) ** 2) * 0.7, false, { pos: { x: P.x, y: P.y, z: P.z } }); // Trommeln tragen über Wasser weiter als Schritte
  }
  near() { const me = this.ctx.player.pos, t = performance.now(); return (this.ctx.coop?.list || []).filter(m => m.lied && m.fig && t - m.lied.at < data.chor.frisch * 1000 && (m.fig.mode === 'boot' || m.fig.mode === 'gast') && m.fig.pos.distanceTo(me) < data.chor.nah); }

  // ---- je Bild
  update(dt) {
    const c = this.ctx, b = c.boat, T = this.takt, on = this.aboard, helm = on && c.player.mode === 'boot'; if (on && !helm && c.input) this.input(c.input); this.flash.t += dt; this.beatHit += dt;
    if (!on || c.cave?.on) { this.wahl = false; T.stop(); T.carry = 0; } const N = on ? this.near() : []; T.choir = T.phase !== 'still' && N.length ? 1 : 0; T.guest = helm ? Math.max(0, ...N.filter(m => m.fig.mode === 'gast' && m.fig.pos.distanceTo(c.player.pos) < data.chor.anBord).map(m => m.lied.power * SONGS[m.lied.song].kn)) : 0; T.update(dt); this.told = (this.told || 0) + dt; if (on && T.phase !== 'still' && this.told > 2) this.tell(3); b.ease = helm ? T.trim(b, dt) : (T.zug = 0); b.song = helm ? T.pace(b, dt) : 0; b.beat = helm && T.phase !== 'still' ? T.stroke : null;
    for (const e of T.events.splice(0)) {
      if (e.type === 'traegt') [0, 0.11, 0.22].forEach((t, i) => this.ac && this.beat(i, 0.9, i === 2, null, this.now + t));
      if (e.type === 'boee') { this.boee = 2.5; const A = c.audio, d = this.ac && A._out({ vol: 1 }, 0.3); if (d) A._n(d, this.now, 1.5, 'bandpass', 420, 1500, 0.7, 0.34, 0.5); }
    }
    this.boee = Math.max(0, (this.boee || 0) - dt); this.sched(); this.feel(dt, helm); this.prop(helm); this.draw(on);
  }
  // Schot und Segel hören: Knarren beim Holen, Flattern beim Killen, leises Summen „im Zug“
  feel(dt, on) {
    const c = this.ctx, b = c.boat, A = c.audio; if (!this.ac) return; const t = this.now;
    if (!this.hum) { const o = A.ac.createOscillator(), o2 = A.ac.createOscillator(), g = A.ac.createGain(); o.type = o2.type = 'triangle'; o.frequency.value = 73.4; o2.frequency.value = 110.3; g.gain.value = 0; o.connect(g); o2.connect(g); g.connect(A.master); o.start(); o2.start(); this.hum = g.gain; this.humOff = () => { o.stop(); o2.stop(); g.disconnect(); }; }
    this.hum.setTargetAtTime(on && b.stage ? 0.05 * this.takt.zug ** 2 : 0, t, 0.25);
    if (!on || b.autoTrim || !b.stage) { this.sheet0 = null; return; } this.sheet0 ??= b.sheet;
    if (Math.abs(b.sheet - this.sheet0) > 3.5) { const up = b.sheet < this.sheet0; this.sheet0 = b.sheet; const d = A._out({ vol: 0.6 }, 0.05); if (d) A._n(d, t, 0.05, 'bandpass', up ? 900 : 620, up ? 1300 : 420, 5, 0.3, 0.008); }
    if (b.tel.luff && (this.flapT -= dt) <= 0) { this.flapT = 0.09 + Math.random() * 0.08; const d = A._out({ vol: clamp(b.tel.aw / 14, 0.25, 1) }, 0.05); if (d) A._n(d, t, 0.07, 'lowpass', 1100, 300, 0.7, 0.3, 0.01); }
  }

  // ---- Klang
  get ac() { const a = this.ctx.audio?.ac; return a && a.state === 'running' ? a : null; }
  get now() { return this.ac.currentTime + 0.001; }
  // k 0 tiefe Kesseltrommel, 1 mittlere, 2 helle Rahmentrommel mit hartem Fell. Fell (zwei Schwingungen), Schlägel (Rauschen) und bei genauem Schlag Nachhall aus dem Rumpf
  beat(k, vol = 1, deep = false, o = null, at = 0) {
    if (!this.ac) return; const A = this.ctx.audio, t = Math.max(at, this.now), d = A._out({ vol: vol * 0.62, ...o }, 0.24); if (!d) return; const [f0, f1, len, slap, hz] = [[118, 54, 0.52, 0.2, 900], [205, 106, 0.34, 0.26, 1700], [390, 236, 0.17, 0.42, 3400]][k];
    A._o(d, t, len, 'sine', f0, f1, 0.55, 0.002); A._o(d, t, len * 0.5, 'triangle', f0 * 1.59, f1 * 1.59, 0.16, 0.002); A._n(d, t, 0.05 + 0.02 * (2 - k), 'lowpass', hz, hz * 0.25, 0.7, slap); if (k === 2) A._n(d, t, 0.04, 'bandpass', 2600, 1900, 2, 0.25);
    if (deep) A._o(d, t, 0.6, 'sine', 70, 40, 0.28, 0.004);
  }
  // Begleitung kurz im Voraus einplanen: Taktgeber und, sobald der Bonus läuft, eine leise zweite Trommel. Trägt das Lied, spielt es sich selbst
  sched() {
    const T = this.takt; if (T.phase === 'still') { this.step = null; return; } const s = T.S.step, solo = T.phase === 'traegt'; if (this.step == null || Math.abs(this.step * s - T.pos) > 1) this.step = Math.ceil(T.pos / s);
    for (; this.step * s < T.pos + 0.14; this.step++) {
      if (!this.ac) continue; const i = this.step, k = ((i % 8) + 8) % 8, at = this.now + Math.max(0, i * s - T.pos), A = this.ctx.audio, n = T.noteAt(i), fade = solo ? clamp(T.carry / 4, 0.15, 1) : 1;
      if (k % 2 === 0) { const d = A._out({ vol: 1 }, 0.1); if (d) A._o(d, at, 0.05, 'triangle', k ? 520 : 780, k ? 380 : 560, i < 0 ? 0.16 : 0.08 * fade, 0.003); } // Holz auf Holz, auch zum Einzählen
      if (i < 0) continue; if (T.S.wucht && k % 4 === 0) this.beat(0, T.S.wucht * fade, k === 0, null, at); if (n && solo) this.beat(n.k, 0.6 * fade, k === 0, null, at); else if (!n && T.kn && k % 2 === 0) this.beat(k % 4 ? 1 : 0, 0.16 * fade, false, null, at);
    }
  }
  dispose() { this.humOff?.(); }

  // ---- Trommel an Bord, Hand und Oberkörper
  prop(on) {
    const seat = this.ctx.boatView?.seat, D = this.drum; if (!seat) return; if (D.parent !== seat) seat.add(D); D.visible = on && this.takt.phase !== 'still'; if (D.visible) D.children[1].position.y = 0.155 - 0.02 * Math.exp(-this.beatHit * 14);
  }
  pose(p, o, row) { // aus player._boatHands: linke Hand schlägt, die rechte bleibt an der Pinne
    if (p !== this.ctx.player || !this.drum.visible) { this.armW = 0; return; } this.armW = Math.min(1, (this.armW || 0) + 0.06); const w = this.armW * (1 - row), m = p.m, up = 0.05 + 0.26 * (1 - Math.exp(-Math.max(0, this.beatHit - 0.05) * 9)), T = this.takt, beat = Math.sin(T.pos / T.S.step * Math.PI / 2);
    _m.copy(m.chest.matrix).premultiply(m.pelvis.matrix).invert(); _v.set(DRUM[0] + 0.04, DRUM[1] + 0.17 + up, DRUM[2] + 0.04).applyMatrix4(_m); for (let i = 0; i < 3; i++) o[18 + i] += (_v.getComponent(i) - o[18 + i]) * w;
    o[6] += 0.05 * beat * w; o[9] += 0.04 * beat * w; // wiegen
  }

  // ---- Liedwahl und Notenbahn
  draw(on) {
    const el = $('takt'), T = this.takt, touch = !!this.ctx.input?.touch; if (!el) return; const wahl = this.wahl && !touch, show = on && (T.phase !== 'still' || wahl) && !(touch && this.wahl) && !this.ctx.spy; if (el.hidden === show) el.hidden = !show; // am Handy sind die Knöpfe die Liedwahl
    if (touch) this.pads(); if (!show) return;
    const c = this.cv ||= el.querySelector('canvas'), g = c.getContext('2d'), s = T.S.step; c.width !== W * 2 && (c.width = W * 2, c.height = H * 2); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (wahl) return this.choice(g);
    const y = 34, grad = g.createLinearGradient(0, 0, W, 0); for (const [q, a] of [[0, 0], [0.08, 0.66], [0.85, 0.66], [1, 0]]) grad.addColorStop(q, `rgba(11,26,31,${a})`); g.fillStyle = grad; g.fillRect(0, 2, W, H - 2);
    if (T.singing) {
      const from = Math.floor((T.pos - 0.45) / s), to = (T.pos + (W - RING) / SPEED) / s; g.strokeStyle = '#f3ead62e'; g.lineWidth = 1.5; for (let i = Math.ceil(from / 8) * 8; i <= to; i += 8) { const x = RING + (i * s - T.pos) * SPEED; g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 60); g.stroke(); }
      for (let i = Math.max(from, T.first); i <= to; i++) {
        const n = T.noteAt(i), r = T.done.get(i); if (!n || r === 'perfekt' || r === 'gut') continue; const x = RING + (i * s - T.pos) * SPEED;
        g.globalAlpha = clamp((W - x) / 90, 0, 1) * (r || x < RING - 20 ? 0.3 : 1); g.fillStyle = COL[n.k]; g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); g.fillStyle = '#10262d'; g.font = `700 20px ${FONT}`; g.fillText(n.k + 1, x, y + 1); g.globalAlpha = 1;
      }
      const f = Math.max(0, 1 - this.flash.t * 4); g.strokeStyle = f ? this.flash.c : '#f3ead6'; g.lineWidth = 3 + 4 * f; g.beginPath(); g.arc(RING, y, 23 + 5 * f, 0, 7); g.stroke();
      if (T.pos < 0) { g.fillStyle = '#f3ead6'; g.font = `600 17px ${FONT}`; g.fillText(Math.ceil(-T.pos / s / 2), RING - 44, y); }
      if (this.flash.s && this.flash.t < 0.5) { g.fillStyle = this.flash.c; g.globalAlpha = 1 - this.flash.t * 2; g.font = `600 13px ${FONT}`; g.textAlign = 'right'; g.fillText(this.flash.s, RING - 32, y); g.globalAlpha = 1; g.textAlign = 'center'; }
    } else { g.fillStyle = '#ffe39a'; g.font = `600 17px ${FONT}`; g.fillText(`Das Lied trägt, noch ${Math.ceil(T.carry)} s`, W / 2, y); }
    const x0 = W * 0.16, w = W * 0.68, k = T.power; g.fillStyle = '#0b1a1fc0'; g.fillRect(x0, 64, w, 6); g.fillStyle = T.kn ? '#ffe39a' : '#a98a55'; g.fillRect(x0, 64, w * k, 6); g.fillStyle = '#f3ead6aa'; for (const q of [data.schub.an, data.traegtAb]) g.fillRect(x0 + w * q, 61, 2, 12); // erste Marke: Bonus, zweite: Lied trägt
    g.fillStyle = T.kn ? '#ffe39a' : '#f3ead680'; g.font = `600 14px ${FONT}`; g.fillText(`+${T.S.kn} kn`, W / 2, 83);
  }
  choice(g) { // drei Lieder für die Tasten 1 bis 3, darunter ihr Rhythmus
    SONGS.forEach((S, i) => { const x = 8 + i * 171, w = 162; g.fillStyle = '#0b1a1fd0'; g.strokeStyle = COL[i]; g.lineWidth = 2; g.beginPath(); g.roundRect(x, 4, w, 82, 8); g.fill(); g.stroke(); g.fillStyle = '#f3ead6'; g.font = `700 28px ${FONT}`; g.fillText(i + 1, x + 36, 34); g.font = `600 19px ${FONT}`; g.fillText(`+${S.kn} kn`, x + 102, 34);
      S.verses[0].slice(0, 16).forEach((n, j) => { if (!n) return; g.fillStyle = COL[n.k]; g.beginPath(); g.arc(x + 14 + j * 9, 67, 4, 0, 7); g.fill(); }); });
  }
  pads() { // der Knopf der nächsten Note bekommt einen Ring, der sich bis zum Schlag zuzieht
    const T = this.takt, B = this.btn ||= [1, 2, 3].map(i => document.querySelector(`[data-b=pad${i}]`)), s = T.S.step, near = [1, 1, 1], now = [false, false, false], ahead = 0.6;
    if (this.playing) for (let i = Math.max(T.next, T.first); i * s < T.pos + ahead; i++) { const n = T.noteAt(i); if (!n || T.done.has(i)) continue; const d = i * s - T.pos; near[n.k] = Math.min(near[n.k], Math.max(0, d) / ahead); if (Math.abs(d) < 0.11) now[n.k] = true; }
    B.forEach((b, i) => { if (!b) return; b.style.setProperty('--n', near[i].toFixed(2)); b.classList.toggle('dran', now[i]); });
  }
}
function drumMesh() {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x7a4524, flatShading: true, roughness: 0.9 })), skin = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.02, 12), new THREE.MeshStandardMaterial({ color: 0xe2cfa4, roughness: 0.8 })), band = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.014, 5, 14), new THREE.MeshStandardMaterial({ color: 0xb8392b, roughness: 0.9 }));
  skin.position.y = 0.155; band.rotation.x = Math.PI / 2; band.position.y = 0.09; g.add(body, skin, band); g.position.set(...DRUM); g.traverse(o => { o.castShadow = true; }); return g;
}
