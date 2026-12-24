// Seelied: Trommel (Q) und Gesang (E) im Takt. Klang, Notenbahn und Haltung der Figur, dazu das Hören und Sehen beim Handtrimm. Regeln in core/takt.js.
import * as THREE from 'three';
import data from '../data/takt.json';
import { Takt, SONGS } from '../core/takt.js';
import { clamp } from '../core/noise.js';
const $ = id => document.getElementById(id), _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const VOWELS = [[[700, 1], [1120, 0.55], [2600, 0.22]], [[440, 1], [820, 0.6], [2600, 0.14]], [[480, 1], [1700, 0.35], [2500, 0.2]]]; // a, o, e: Resonanzen des Mundraums
const DRUM = [-0.5, 0.12, -0.42], W = 520, H = 92, RING = 84, SPEED = 170; // Trommel im Sitzraum; Notenbahn in Punkten, Punkte je Sekunde

export class Shanty {
  constructor(ctx) {
    this.ctx = ctx; this.takt = new Takt(); this.step = 0; this.flash = { t: 9, c: '#fff', s: '' }; this.beatHit = 9; this.sang = 9; this.sheet0 = null; this.flapT = 0; this.sailT = 0; this.hints = new Set(); this.word = 0;
    this.drum = drumMesh(); this.drum.visible = false; if ($('takt')) $('takt').hidden = true;
  }
  // Steuermann oder sitzender Mitfahrer (game/aboard.js) auf einem aufrechten Boot
  get aboard() { const p = this.ctx.player; return p.mode === 'boot' ? !this.ctx.boat.capsized : p.mode === 'gast' && !p.ride?.boat?.capsized; }
  // ---- Eingabe, aus sailing(): Q Trommel, E Gesang
  input(I) {
    if (!this.aboard) return;
    for (const [code, k] of [['KeyQ', 'T'], ['KeyE', 'S']]) if (I.pressed.has(code)) { I.pressed.delete(code); this.hit(k); }
  }
  hit(k) {
    const T = this.takt, c = this.ctx; T.slack = c.input?.touch ? data.fenster.touch : 0; this.hints.add('lied');
    if (!T.singing) { const m = this.near()[0]; T.start(c.wind.speed, m && { song: m.lied.song, pos: m.lied.pos + (performance.now() - m.lied.at) / 1000 }); this.sched(); }
    const r = T.press(k), n = r.i == null ? null : T.noteAt(r.i), good = r.q === 'perfekt' || r.q === 'gut', semi = k === 'S' ? (good ? n.semi : 0) : 0;
    if (k === 'T') { this.beatHit = 0; this.beat(good ? 1 : 0.55, r.q === 'perfekt'); } else { this.sang = 0; this.voice(T.S.grund * 2 ** (semi / 12), good ? T.lengthOf(r.i) * 0.95 : 0.16, good ? 0.5 : 0.25, this.word++); }
    if (r.q !== 'leer' || T.pos > T.first * T.S.step) this.flash = { t: 0, c: { perfekt: '#ffe39a', gut: '#7fe0dc', falsch: '#ff8a76', leer: '#9aa5a8' }[r.q], s: r.q === 'perfekt' ? 'genau' : r.q === 'gut' ? (r.off < 0 ? 'etwas früh' : 'etwas spät') : r.q === 'falsch' ? (k === 'T' ? 'Gesang war dran' : 'Trommel war dran') : '' };
    this.tell(k === 'T' ? 0 : 1, semi);
  }
  tell(k, semi = 0) { const T = this.takt, r = x => Math.round(x * 1000) / 1000; this.told = 0; this.ctx.coop?.op('takt', [k, semi, T.song, r(T.pos), r(T.power)]); } // k 2: kein Anschlag, nur der Stand
  // ---- Mitspieler: hören und im selben Takt einsteigen
  heard(mate, [k, semi, song, pos, power]) {
    if (!SONGS[song]) return; mate.lied = { song, pos, power: clamp(power, 0, 1), at: performance.now() }; const P = mate.fig?.pos, cam = this.ctx.camera?.position; if (!P || !cam) return;
    const d = P.distanceTo(cam), vol = (1 + (Math.max(0, d - 4) / 9) ** 2) / (1 + (d / 40) ** 2) * 0.7, o = { pos: { x: P.x, y: P.y, z: P.z }, vol }; if (d > 160 || k > 1) return; // Lieder tragen über Wasser weiter als Schritte
    if (k) this.voice(SONGS[song].grund * 2 ** (clamp(semi, 0, 12) / 12), 0.4, 0.5, this.word++, o); else this.beat(1, false, o);
  }
  near() { const me = this.ctx.player.pos, t = performance.now(); return (this.ctx.coop?.list || []).filter(m => m.lied && m.fig && t - m.lied.at < data.chor.frisch * 1000 && (m.fig.mode === 'boot' || m.fig.mode === 'gast') && m.fig.pos.distanceTo(me) < data.chor.nah); }

  // ---- je Bild
  update(dt) {
    const c = this.ctx, b = c.boat, T = this.takt, on = this.aboard, helm = on && c.player.mode === 'boot'; if (on && !helm && c.input) this.input(c.input); this.flash.t += dt; this.beatHit += dt; this.sang += dt;
    if (!on && T.phase !== 'still') T.stop(); if (!on) T.carry = 0; const N = on ? this.near() : []; T.choir = T.phase !== 'still' && N.length ? 1 : 0; T.guest = helm ? Math.max(0, ...N.filter(m => m.fig.mode === 'gast' && m.fig.pos.distanceTo(c.player.pos) < data.chor.anBord).map(m => m.lied.power)) : 0; T.update(dt); this.told = (this.told || 0) + dt; if (on && T.phase === 'traegt' && this.told > 2) this.tell(2); b.ease = helm ? T.trim(b, dt) : (T.zug = 0); b.song = helm ? T.pace(b, dt) : 0; b.beat = helm && T.phase !== 'still' ? T.stroke : null;
    for (const e of T.events.splice(0)) {
      if (e.type === 'traegt') { c.toast('Das Lied trägt! Es läuft jetzt von allein weiter.', 3); if (this.ac) [0, 7, 12].forEach((s, i) => this.voice(T.S.grund * 2 ** (s / 12), 1.6, 0.3, i, null, this.now + i * 0.04)); }
      if (e.type === 'boee') { this.boee = 2.5; const A = c.audio, d = this.ac && A._out({ vol: 1 }, 0.3); if (d) A._n(d, this.now, 1.5, 'bandpass', 420, 1500, 0.7, 0.34, 0.5); }
    }
    this.boee = Math.max(0, (this.boee || 0) - dt); this.sched(); this.feel(dt, helm); this.prop(helm); this.draw(on); this.hint(dt, helm);
  }
  hint(dt, on) { // jeder Hinweis einmal je Sitzung
    const b = this.ctx.boat, H = this.hints; const say = (k, s) => { if (!H.has(k)) { H.add(k); this.ctx.toast(s, 7); } }; if (on && b.row > 0 && (this.rowT = (this.rowT || 0) + dt) > 4 && !H.has('lied')) say('lied', 'Ruder im Takt: Q trommelt, E singt. So ruderst du bis zu 50 % schneller.');
    if (!on || !b.stage || b.tel.speed < 2) return; this.sailT += dt;
    if (this.sailT > 12) say('lied', 'Stimm ein Seelied an: Q trommelt, E singt. Das macht dich unter Segel bis zu 20 % schneller, beim Rudern sogar 50 %.');
    if (this.sailT > 60 && b.autoTrim) say('hand', 'Von Hand getrimmt kommt das Boot in Zug und wird noch schneller: linke Maus holt die Schot dicht, rechte lässt sie aus.');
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
  beat(vol = 1, deep = false, o = null, at = 0) {
    if (!this.ac) return; const A = this.ctx.audio, t = Math.max(at, this.now), d = A._out({ vol, ...o }, 0.22); if (!d) return;
    A._o(d, t, 0.3, 'sine', 124, 56, 0.5, 0.003); A._n(d, t, 0.07, 'lowpass', 1300, 260, 0.6, 0.3); if (deep) A._o(d, t, 0.5, 'sine', 74, 41, 0.3, 0.004);
  }
  voice(f, dur, vol, word = 0, o = null, at = 0) {
    if (!this.ac) return; const ac = this.ac, t = Math.max(at, this.now), d = this.ctx.audio._out({ vol, ...o }, 0.45); if (!d) return; const end = t + dur, V = VOWELS[word % 3], src = ac.createGain(), env = ac.createGain();
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 4.8 + Math.random() * 0.8; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.011, t + 0.35); lfo.connect(lg); lfo.start(t); lfo.stop(end + 0.2);
    for (const c of [-5, 6]) { const s = ac.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(f * 0.955, t); s.frequency.exponentialRampToValueAtTime(f, t + 0.06); s.detune.value = c + Math.random() * 4 - 2; lg.connect(s.frequency); s.connect(src); s.start(t); s.stop(end + 0.2); }
    src.gain.value = 0.36; for (const [hz, g] of V) { const b = ac.createBiquadFilter(), v = ac.createGain(); b.type = 'bandpass'; b.frequency.value = hz; b.Q.value = 6; v.gain.value = g * 1.5; src.connect(b); b.connect(v); v.connect(env); }
    const low = ac.createBiquadFilter(), lv = ac.createGain(); low.type = 'lowpass'; low.frequency.value = 320; lv.gain.value = 0.28; src.connect(low); low.connect(lv); lv.connect(env); // Brustton
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.05); env.gain.setValueAtTime(1, Math.max(t + 0.05, end - 0.05)); env.gain.exponentialRampToValueAtTime(0.0001, end + 0.15); env.connect(d);
  }
  // Begleitung kurz im Voraus einplanen: Taktgeber, tiefe Trommel, Brummen, Chor. Je besser der Takt, desto voller
  sched() {
    const T = this.takt; if (T.phase === 'still') { this.step = null; return; } const s = T.S.step, solo = T.phase === 'traegt', p = T.power; if (this.step == null || Math.abs(this.step * s - T.pos) > 1) this.step = Math.ceil(T.pos / s);
    for (; this.step * s < T.pos + 0.14; this.step++) {
      if (!this.ac) continue; const i = this.step, k = ((i % 8) + 8) % 8, at = this.now + Math.max(0, i * s - T.pos), A = this.ctx.audio, n = T.noteAt(i), root = T.S.grund;
      const fade = solo ? clamp(T.carry / 4, 0.15, 1) : 1; if (k % 2 === 0) { const d = A._out({ vol: 1 }, 0.1); if (d) A._o(d, at, 0.05, 'triangle', k ? 520 : 780, k ? 380 : 560, i < 0 ? 0.16 : 0.08 * fade, 0.003); } // Holz auf Holz, auch zum Einzählen
      if (i < 0) continue; if (p > 0.35 && k % 4 === 0) this.beat(0.3 * fade, true, null, at); if (p > 0.55 && k === 0) { this.voice(root / 2, s * 7.4, 0.14 * fade, 1, null, at); this.voice(root * 0.749, s * 7.4, 0.1 * fade, 1, null, at); }
      if (n?.k === 'S' && (solo || p > 0.7)) { const f = root * 2 ** (n.semi / 12), len = T.lengthOf(i) * 0.95; this.voice(f, len, (solo ? 0.3 : 0.12) * fade, i, null, at + 0.012); this.voice(f / 2, len, (solo ? 0.24 : 0.14) * fade, i + 1, null, at + 0.02); } if (n?.k === 'T' && solo) this.beat(0.45 * fade, false, null, at);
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
    o[6] += 0.05 * beat * w; o[9] += (0.04 * beat + 0.2 * Math.exp(-this.sang * 3)) * w; // wiegen, beim Singen Kopf heben
  }

  // ---- Notenbahn
  draw(on) {
    const el = $('takt'), T = this.takt, b = this.ctx.boat; if (!el) return; const show = on && (T.phase !== 'still' || T.level > 0.02) && !this.ctx.spy; if (el.hidden === show) el.hidden = !show; const touch = !!this.ctx.input?.touch;
    if (touch) for (const [id, k] of [['trommel', 'T'], ['gesang', 'S']]) { const b = document.querySelector(`[data-b=${id}]`), i = Math.round(T.pos / T.S.step), n = show && T.singing && !T.done.has(i) && Math.abs(T.pos - i * T.S.step) < 0.11 && T.noteAt(i); b?.classList.toggle('dran', !!n && n.k === k); }
    if (!show) return; const c = this.cv ||= el.querySelector('canvas'), g = c.getContext('2d'), s = T.S.step, solo = !T.singing; c.width !== W * 2 && (c.width = W * 2, c.height = H * 2); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H);
    const y = 34, grad = g.createLinearGradient(0, 0, W, 0); for (const [q, a] of [[0, 0], [0.08, 0.66], [0.85, 0.66], [1, 0]]) grad.addColorStop(q, `rgba(11,26,31,${a})`); g.fillStyle = grad; g.fillRect(0, 2, W, H - 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!solo) {
      const from = Math.floor((T.pos - 0.45) / s), to = (T.pos + (W - RING) / SPEED) / s; g.strokeStyle = '#f3ead62e'; g.lineWidth = 1.5; for (let i = Math.ceil(from / 8) * 8; i <= to; i += 8) { const x = RING + (i * s - T.pos) * SPEED; g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 60); g.stroke(); }
      for (let i = Math.max(from, T.first); i <= to; i++) {
        const n = T.noteAt(i), r = T.done.get(i); if (!n || r === 'perfekt' || r === 'gut') continue; const x = RING + (i * s - T.pos) * SPEED, drum = n.k === 'T', ny = drum ? y + 8 : y + 6 - n.semi * 1.6, col = drum ? '#e8743f' : '#7fe0dc'; g.globalAlpha = clamp((W - x) / 90, 0, 1) * (r || x < RING - 20 ? 0.3 : 1);
        if (!drum) { g.strokeStyle = col + '77'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, ny); g.lineTo(x + T.lengthOf(i) * SPEED * 0.72, ny); g.stroke(); }
        g.fillStyle = col; g.beginPath(); if (drum) g.arc(x, ny, 13, 0, 7); else { g.moveTo(x, ny - 14); g.lineTo(x + 14, ny); g.lineTo(x, ny + 14); g.lineTo(x - 14, ny); } g.fill(); if (!touch) { g.fillStyle = '#10262d'; g.font = '700 14px "Segoe UI",sans-serif'; g.fillText(drum ? 'Q' : 'E', x, ny + 0.5); } g.globalAlpha = 1;
      }
      const f = Math.max(0, 1 - this.flash.t * 4); g.strokeStyle = f ? this.flash.c : '#f3ead6'; g.lineWidth = 3 + 4 * f; g.beginPath(); g.arc(RING, y + 2, 21 + 5 * f, 0, 7); g.stroke();
      if (T.pos < 0) { g.fillStyle = '#f3ead6'; g.font = '600 15px "Segoe UI",sans-serif'; g.fillText(String(Math.ceil(-T.pos / s / 2)), RING, y + 2); }
      if (this.flash.s && this.flash.t < 0.5) { g.fillStyle = this.flash.c; g.globalAlpha = 1 - this.flash.t * 2; g.font = '600 13px "Segoe UI",sans-serif'; g.textAlign = 'right'; g.fillText(this.flash.s.split(' ').pop() === 'dran' ? 'falsch' : this.flash.s.replace('etwas ', ''), RING - 30, y + 2); g.globalAlpha = 1; }
    } else { g.fillStyle = '#ffe39a'; g.font = '600 17px "Segoe UI",sans-serif'; g.fillText(T.phase === 'traegt' ? `Das Lied trägt, noch ${Math.ceil(T.carry)} s` : 'Das Lied verklingt', W / 2, 24); g.fillStyle = '#f3ead6'; g.font = '14px "Segoe UI",sans-serif'; g.fillText(touch ? 'Trommel oder Gesang: weitersingen' : 'Q oder E: weitersingen', W / 2, 47); }
    const x0 = W * 0.16, w = W * 0.68, k = T.power; g.fillStyle = '#0b1a1fc0'; g.fillRect(x0, 70, w, 6); g.fillStyle = k >= data.traegtAb ? '#ffe39a' : '#e6b45a'; g.fillRect(x0, 70, w * k, 6); g.fillStyle = '#f3ead6aa'; g.fillRect(x0 + w * data.traegtAb, 67, 2, 12);
    const line = `${T.S.name}${T.choir ? ', ihr singt zusammen' : ''}${b.song > 0.01 ? `, ${Math.round(b.song * 100)} % schneller` : ''}`; g.fillStyle = '#f3ead6'; g.font = '13px "Segoe UI",sans-serif'; g.textAlign = 'center'; g.fillText(line, W / 2, 85);
  }
}
function drumMesh() {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x7a4524, flatShading: true, roughness: 0.9 })), skin = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.02, 12), new THREE.MeshStandardMaterial({ color: 0xe2cfa4, roughness: 0.8 })), band = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.014, 5, 14), new THREE.MeshStandardMaterial({ color: 0xb8392b, roughness: 0.9 }));
  skin.position.y = 0.155; band.rotation.x = Math.PI / 2; band.position.y = 0.09; g.add(body, skin, band); g.position.set(...DRUM); g.traverse(o => { o.castShadow = true; }); return g;
}
