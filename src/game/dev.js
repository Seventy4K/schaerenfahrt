// Dev-Modus: im Menü einschaltbar, merkt sich der Browser (store.dev). Aus: kein Panel, keine Taste P, keine technischen Anzeigen, alle Eingriffe zurückgenommen.
// Neue Anzeigen: Zeile in SHOW und Text in lines(). Neue Knöpfe wie bisher ins Panel in main.js, Schalter mit Eingriff ins Spiel zusätzlich in off().
import { windName } from './hud.js'; import { BUILD } from './version.js';
const $ = id => document.getElementById(id), n = (v, d = 0) => (+v || 0).toFixed(d).replace(/^-(?=[0.]+$)/, '').replace('.', ','), WEATHER = { flaute: 'Ruhig', klar: 'Klar', heiter: 'Heiter', brise: 'Brise', regen: 'Regen', sturm: 'Sturm', unwetter: 'Unwetter' }, MODE = { land: 'An Land', boot: 'Im Boot', gast: 'Mitfahrer', schwimmen: 'Schwimmt', tot: 'Gefallen' };
const SHOW = [['bild', 'Bildrate und Verlauf', true], ['leistung', 'Leistung', true], ['welt', 'Ort, Wind und Welt', true], ['segel', 'Segel-Messwerte', false]], N = 120;
export class Dev {
  constructor({ store, persist, ctx, coop, close }) {
    Object.assign(this, { store, persist, ctx, coop, close }); const s = this.s = store.dev ||= {}; for (const [k, , d] of SHOW) s[k] ??= k === 'bild' ? store.fps !== false : d;
    this.ms = new Float32Array(N); this.i = 0; this.cpu = 0; this.t = 0; this.worst = 0; this.sum = 0; this.count = 0;
    const box = $('devShow'); box.innerHTML = SHOW.map(([k, t]) => `<label>${t}<input type="checkbox" data-k="${k}"></label>`).join(''); for (const e of box.querySelectorAll('input')) { e.checked = s[e.dataset.k]; e.onchange = () => { s[e.dataset.k] = e.checked; persist(); this.apply(); }; }
    this.tidy(); $('dev').checked = this.on; $('dev').onchange = e => this.set(e.target.checked); this.apply();
  }
  get on() { return !!this.s.an; }
  get key() { return this.on ? [['P', 'Dev']] : []; } // Eintrag in der Tastenleiste
  set(on) { this.s.an = on; this.persist(); if (!on) this.off(); $('dev').checked = on; this.apply(); }
  apply() { const s = this.s; document.body.classList.toggle('dev', this.on); $('devBox').hidden = !this.on; $('fps').hidden = $('devGraph').hidden = !s.bild; $('devText').hidden = !s.leistung && !s.welt; $('tele').hidden = !this.on || !s.segel; $('keys').dataset.m = ''; this.t = 0; }
  off() { // nichts bleibt heimlich an
    this.close(); for (const id of ['pf', 'pa', 'pg', 'pdOn']) { const e = $(id); if (e.checked) { e.checked = false; e.onchange({ target: e }); } }
    const c = this.ctx(); if (!c) return; c.wandel.fast = 1; if (!this.coop.guest) c.wind.mode = 'auto'; for (const b of [...$('pw').children, ...$('psz').children]) b.className = '';
  }
  tidy() { // Knöpfe ordnen: Springen, Kreaturen, Geben und messen
    const P = $('panel'), beasts = [...P.querySelectorAll('.btns')].at(-1), box = document.createElement('div'), h = document.createElement('div'), head = document.createElement('header'), out = document.createElement('button');
    beasts.prepend($('pk'), $('pe'), $('pq')); h.textContent = 'Geben und messen'; box.className = 'btns'; box.append($('pp5'), $('pw4'), $('pp')); beasts.after(h, box);
    head.append(P.querySelector('h2'), $('px')); P.prepend(head); out.id = 'devOff'; out.textContent = 'Dev-Modus ausschalten'; out.onclick = () => this.set(false); P.append(out);
  }
  frame(raw, cpu) { // je Bild, Zeiten in ms. cpu: Rechenzeit des Bildes ohne Warten auf die Grafikkarte
    if (!this.on || !(raw > 0) || raw > 2000) return; this.ms[this.i = (this.i + 1) % N] = raw; this.cpu += (cpu - this.cpu) * 0.05; this.sum += raw; this.count++; if (raw > this.worst) this.worst = raw;
    if ((this.t -= raw) > 0 || $('hud').hidden) return; this.t = 500; const s = this.s;
    if (s.bild) { $('fps').textContent = `${Math.round(1000 / (this.sum / this.count))} FPS, max. ${n(this.worst)} ms`; this.graph(); } this.sum = this.count = this.worst = 0;
    if (s.leistung || s.welt) $('devText').textContent = this.lines().join('\n');
  }
  graph() { // letzte 120 Bilder, Linien bei 60 und 30 FPS
    const v = $('devGraph'), g = v.getContext('2d'), W = v.width, H = v.height, y = ms => H - Math.min(1, ms / 50) * H; g.clearRect(0, 0, W, H); g.fillStyle = '#f3ead655'; g.fillRect(0, y(16.7), W, 1); g.fillRect(0, y(33.3), W, 1);
    for (let k = 0; k < N; k++) { const m = this.ms[(this.i + 1 + k) % N]; g.fillStyle = m < 20 ? '#7fc46a' : m < 36 ? '#e6b45a' : '#e2604f'; g.fillRect(k * W / N, y(m), W / N, H - y(m)); }
  }
  lines() {
    const c = this.ctx(), L = [], r = c.renderer, cv = r.domElement, p = c.player, w = c.wind, x = p.pos.x, z = p.pos.z;
    if (this.s.leistung) L.push(`Rechenzeit ${n(this.cpu, 1)} ms`, `${c.calls || 0} Aufrufe, ${n(c.tris / 1000)}k Dreiecke`, `${r.info.memory.geometries} Formen, ${r.info.memory.textures} Texturen`, `${cv.width} × ${cv.height}, ${c.quality}`); { const b = this.s.leistung && c.cave.hole?.bild; if (b) L.push(`Höhlenbild ${b.ready || 'rechnet'}${(b.times || []).map(([W, t]) => `, ${W}: ${n(t / 1000)} s`).join('')}`); }
    if (this.s.welt) {
      const boat = p.mode === 'boot', v = boat ? c.boat.tel.speed : p.speed, h = c.day * 24, foes = (c.cave.inner || c).enemies?.list?.filter(e => !e.dead).length || 0, below = c.cave.on;
      L.push(`${MODE[p.mode] || p.mode}, ${n(v, 1)} m/s${boat ? ` (${n(v * 1.944)} kn)` : ''}`, `x ${n(x)}, z ${n(z)}, Höhe ${n(p.pos.y, 1)}`, below ? `Höhle: ${c.cave.state}` : `Wind ${windName(w.dir)} ${n(w.speed, 1)} m/s`);
      if (!below) L.push(`${WEATHER[w.kind] || w.kind}, Welle ${n(w.sea, 1)} m`, `Wandelsturm ${n(c.wandel.dist)} m`); L.push(`${String(h | 0).padStart(2, '0')}:${String((h % 1) * 60 | 0).padStart(2, '0')} Uhr, ${foes} Gegner`, `${c.world.seed}`, `Version ${BUILD}`);
    }
    return L;
  }
}
