// Dev-Modus: im Menü einschaltbar, merkt sich der Browser (store.dev). Aus: kein Panel, keine Taste P, keine technischen Anzeigen, alle Eingriffe zurückgenommen.
// Neue Anzeigen: Zeile in SHOW und Text in lines(). Neue Knöpfe wie bisher ins Panel in main.js, Schalter mit Eingriff ins Spiel zusätzlich in off().
import { windName } from './hud.js'; import { BUILD } from './version.js';
const $ = id => document.getElementById(id), n = (v, d = 0) => (+v || 0).toFixed(d).replace(/^-(?=[0.]+$)/, '').replace('.', ','), WEATHER = { flaute: 'Ruhig', klar: 'Klar', heiter: 'Heiter', brise: 'Brise', regen: 'Regen', sturm: 'Sturm', unwetter: 'Unwetter' }, MODE = { land: 'An Land', boot: 'Im Boot', gast: 'Mitfahrer', schwimmen: 'Schwimmt', tot: 'Gefallen' };
const SHOW = [['bild', 'Bildrate und Verlauf', true], ['leistung', 'Leistung', true], ['welt', 'Ort, Wind und Welt', true], ['segel', 'Segel-Messwerte', false]], N = 120;
const GROUPS = [['Anzeigen', ['devShow']], ['Ereignisse', ['pks', 'pk', 'pkk', 'pb']], ['Höhlen dieser Welt', ['devHoehlen']], ['Angriffe auf See', [], 'see'], ['Gegner an Land', ['pe', 'pq'], 'land'], ['Hinspringen', ['ptod', 'pr', 'ph', 'pv', 'pm', 'ps']], ['Wetter und Tageszeit', ['pw', 'pdOn', 'pd', 'pday']], ['Wandelsturm', ['psz']], ['Spieler und Boot', ['pg', 'pa', 'pf', 'pp5', 'pw4', 'pp']]]; // Name, Kennungen, dazu alle Knöpfe mit diesem data-g
export class Dev {
  constructor({ store, persist, ctx, coop, live, moved }) {
    Object.assign(this, { store, persist, ctx, coop, live, moved }); const s = this.s = store.dev ||= {}; for (const [k, , d] of SHOW) s[k] ??= k === 'bild' ? store.fps !== false : d;
    this.ms = new Float32Array(N); this.i = 0; this.cpu = 0; this.t = 0; this.worst = 0; this.sum = 0; this.count = 0;
    const box = $('devShow'); box.innerHTML = SHOW.map(([k, t]) => `<label>${t}<input type="checkbox" data-k="${k}"></label>`).join(''); for (const e of box.querySelectorAll('input')) { e.checked = s[e.dataset.k]; e.onchange = () => { s[e.dataset.k] = e.checked; persist(); this.apply(); }; }
    $('devCopy').onclick = async () => { const c = this.ctx(), b = $('devCopy'), t = `${c.cave.name || c.world.seed}, Version ${BUILD}`; try { await navigator.clipboard.writeText(t); b.textContent = 'Kopiert'; } catch { b.textContent = 'Geht hier nicht'; } setTimeout(() => { b.textContent = 'Kopieren'; }, 2000); }; // Version gehört dazu, weil spätere Fassungen aus demselben Seed anders bauen können
    this.tidy(); $('dev').checked = this.on; $('dev').onchange = e => this.set(e.target.checked); this.apply();
  }
  get on() { return !!this.s.an; }
  get key() { return this.on ? [['P', 'Dev']] : []; } // Eintrag in der Tastenleiste
  set(on) { this.s.an = this.s.offen = on; this.persist(); if (!on) this.off(); $('dev').checked = on; this.apply(); }
  apply() { const s = this.s; document.body.classList.toggle('dev', this.on); $('devBox').hidden = !this.on; $('fps').hidden = $('devGraph').hidden = !s.bild; $('devText').hidden = !s.leistung && !s.welt; $('tele').hidden = !this.on || !s.segel; $('keys').dataset.m = ''; this.t = 0; this.show(); }
  off() { // nichts bleibt heimlich an
    for (const id of ['pf', 'pa', 'pg', 'pdOn']) { const e = $(id); if (e.checked) { e.checked = false; e.onchange({ target: e }); } }
    const c = this.ctx(); if (!c) return; c.wandel.fast = 1; if (!this.coop.guest) c.wind.mode = 'auto'; for (const b of [...$('pw').children, ...$('psz').children]) b.className = '';
  }
  open(on) { this.s.offen = on; this.persist(); this.show(); }
  show() { // Panel neben (hochkant am Handy: unter) das Spiel legen, die Messwerte ziehen mit hinein. Im Menü ist es zu
    const P = $('panel'), open = this.on && !!this.s.offen && this.live(); if (open === !P.hidden) return; P.hidden = !open; if (open) $('devShow').before($('devBox')); else $('keys').before($('devBox')); this.t = 0; this.moved(open);
  }
  tidy() { // Gruppen nach GROUPS bauen; Knöpfe, die dort fehlen, bleiben unter „Weiteres“
    const P = $('panel'), zu = this.s.zu ||= {}, head = document.createElement('header'), out = document.createElement('button'), row = e => e.closest('label') || e; head.append(P.querySelector('h2'), $('px'));
    const groups = GROUPS.map(([name, ids, g]) => {
      const d = document.createElement('details'), t = document.createElement('summary'), box = document.createElement('div'); t.textContent = name; box.className = 'btns'; d.append(t); d.open = !zu[name]; d.ontoggle = () => { zu[name] = !d.open; this.persist(); };
      for (const id of ids) { const e = row($(id)); if (e.tagName === 'BUTTON') box.append(e); else d.append(e); } if (g) box.append(...P.querySelectorAll(`[data-g=${g}]`)); if (box.children.length) d.append(box); return d;
    });
    const rest = [...P.querySelectorAll(':scope > .btns')].flatMap(b => [...b.children]); for (const e of [...P.children]) if (e.id !== 'polar') e.remove(); P.append(head, ...groups); if (rest.length) { const h = document.createElement('div'), b = document.createElement('div'); h.textContent = 'Weiteres'; b.className = 'btns'; b.append(...rest); P.append(h, b); } $('pp').parentNode.after($('polar'));
    out.id = 'devOff'; out.textContent = 'Dev-Modus ausschalten'; out.onclick = () => this.set(false); P.append(out);
    for (const n of ['click', 'change']) P.addEventListener(n, e => { if (n === 'change' || e.target.tagName === 'BUTTON' || e.target.tagName === 'SUMMARY') document.activeElement?.blur(); }); // sonst drückt die Leertaste im Spiel den letzten Knopf noch einmal
  }
  tick() { // je Rechenschritt: Todesort merken, auch bei ausgeschaltetem Dev-Modus. Eine andere Welt macht ihn ungültig
    const c = this.ctx(), m = c.player.mode; if (m === 'tot') { if (this.mode !== 'tot') this.died(this.mode); } this.mode = m; const ok = this.tod?.seed === c.world.seed; if (this.tod && !ok) this.tod = null; if ($('ptod').disabled === ok) $('ptod').disabled = !ok; if (this.world !== c.world) { this.world = c.world; this.caves(); }
  }
  caves() { // je Krakenstelle ein Knopf in ihre große Halle; die Nummer ist dieselbe wie in cave.name
    const c = this.ctx(); $('devHoehlen').replaceChildren(...c.seaMonsters.lairs.filter(l => !l.probe).map((l, i) => { const b = document.createElement('button'); b.textContent = `Höhle ${i + 1}`; b.onclick = () => this.ctx().cave.jump(i); return b; }));
  }
  died(mode) { const c = this.ctx(), p = c.player, afloat = mode === 'boot', q = afloat ? c.boat.pos : [p.pos.x, 0, p.pos.z]; if (c.cave.busy && !c.cave.free) return; this.tod = { seed: c.world.seed, x: q[0], z: q[2], h: afloat ? c.boat.heading() : p.heading, afloat, tief: c.cave.mark() }; }
  frame(raw, cpu) { // je Bild, Zeiten in ms. cpu: Rechenzeit des Bildes ohne Warten auf die Grafikkarte
    if (!this.on || !(raw > 0) || raw > 2000) return; this.ms[this.i = (this.i + 1) % N] = raw; this.cpu += (cpu - this.cpu) * 0.05; this.sum += raw; this.count++; if (raw > this.worst) this.worst = raw;
    if ((this.t -= raw) > 0 || $('hud').hidden) return; this.t = 500; const s = this.s, c = this.ctx(); $('devName').textContent = c.cave.name || c.world.seed;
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
      if (!below) L.push(`${WEATHER[w.kind] || w.kind}, Welle ${n(w.sea, 1)} m`, `Wandelsturm ${n(c.wandel.dist)} m`); L.push(`${String(h | 0).padStart(2, '0')}:${String((h % 1) * 60 | 0).padStart(2, '0')} Uhr, ${foes} Gegner`, `Version ${BUILD}`);
    }
    return L;
  }
}
