// Fenster zum Gestalten des eigenen Schiffs: Auswahl, Rundumblick, Merken je Schiffstyp.
import { view } from './ui.js'; import * as THREE from 'three';
import D from '../data/shipstyle.json';
import { LISTS, PLANKS, cleanStyle, has, packStyle, pick, randomStyle, stockStyle, unpackStyle } from '../core/shipstyle.js';
import { styleShip } from './shipStyle.js'; import { drawCloth, drawEmblem } from './shipSail.js';
// Reiter -> Felder; art: bild = Vorschau, farbe = Farbfeld, name = Text, viele = mehrere zugleich
const TABS = [['Schiff', []], ['Segel', [['muster', 'Muster', 'bild'], ['tuchA', 'Tuchfarbe', 'farbe'], ['tuchB', 'Zweite Tuchfarbe', 'farbe'], ['zeichen', 'Zeichen', 'bild'], ['farbe', 'Farbe des Zeichens', 'farbe']]], ['Rumpf', [['holz', 'Planken', 'farbe'], ['zier', 'Zierfarbe', 'farbe'], ['planken', 'Anbauten', 'viele']]], ['Zier', [['bug', 'Galionsfigur', 'name'], ['heck', 'Heck', 'name'], ['zier', 'Zierfarbe', 'farbe']]], ['Deck', [['goetze', 'Götze', 'name'], ['laterne', 'Laterne', 'name']]]];
// Blick je Feld: Ziel (Befestigungspunkt oder Höhe), Winkel zum Bug, Höhe, Abstand
const VIEW = { ganz: ['mast', 2.35, 0.2, 10.5], segel: ['mast', 2.0, 0.12, 8.5], rumpf: ['rumpf', 1.25, 0.32, 7.5], bug: ['bug', 0.95, 0.1, 3.4], heck: ['heck', 2.3, 0.14, 3.8], goetze: ['goetze', 0.6, 0.42, 3.6], laterne: ['laterne', 2.2, 0.35, 3.6] }, FELD = { muster: 'segel', tuchA: 'segel', tuchB: 'segel', zeichen: 'segel', farbe: 'segel', holz: 'rumpf', planken: 'rumpf' }, START = ['ganz', 'segel', 'rumpf', 'bug', 'goetze'];
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class StyleYard {
  constructor({ ctx, box, el, store, persist }) {
    Object.assign(this, { ctx, box, el, store, persist }); this.on = false; this.tab = 0; this.ships = box.querySelector('#yardShips'); this.go = { a: 2, e: 0.12, d: 8 }; this.is = { ...this.go }; this.at = 'mast'; this.p = new THREE.Vector3(); this.q = new THREE.Vector3(); this.buttons = [];
    const drag = this.drag = make('div', { id: 'yardDrag', hidden: true }); box.before(drag); const hold = new Map(); let wide = 0; // ein Finger oder Maus dreht, zwei Finger zoomen
    const gap = () => { const [p, q] = [...hold.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; };
    drag.onpointerdown = e => { hold.set(e.pointerId, [e.clientX, e.clientY]); try { drag.setPointerCapture(e.pointerId); } catch {} if (hold.size === 2) wide = gap(); }; drag.onpointerup = drag.onpointercancel = e => { hold.delete(e.pointerId); };
    drag.onpointermove = e => { const h = hold.get(e.pointerId); if (!h) return; hold.set(e.pointerId, [e.clientX, e.clientY]); if (hold.size === 2) { const g = gap(); this.go.d = this.is.d = clamp(this.is.d * wide / g, 1.8, 22); wide = g; return; } if (hold.size > 2) return; this.go.a = this.is.a -= (e.clientX - h[0]) * 0.007; this.go.e = this.is.e = clamp(this.is.e + (e.clientY - h[1]) * 0.005, -0.05, 1.25); };
    drag.addEventListener('wheel', e => { e.preventDefault(); this.go.d = clamp(this.go.d * (e.deltaY > 0 ? 1.12 : 0.89), 1.8, 22); }, { passive: false }); this.build();
  }
  id(view) { return view?.ship?.id || 'jolle'; }
  // Haken nach dem Bau eines Boots und nach einem Schiffswechsel; bei Mitspielern liegt das Aussehen schon am Boot
  dress(view) { const c = this.ctx(); if (view.ctx === c) { const id = this.id(view), a = this.store.schiffe?.[id]; view.ctx.boat.style = a ? unpackStyle(a) : stockStyle(id); if (this.on) view.showSail = true; } styleShip(view); this.refresh(); }
  get style() { return this.ctx()?.boat?.style || cleanStyle(); }
  set(o, look) { const c = this.ctx(); if (!c) return; const s = c.boat.style = cleanStyle({ ...this.style, ...o }); (this.store.schiffe ||= {})[this.id(c.boatView)] = packStyle(s); this.persist(); this.refresh(); if (look) this.look(look); }
  look(k) { const v = VIEW[FELD[k] || k]; if (!v) return; this.at = v[0]; Object.assign(this.go, { a: v[1], e: v[2], d: v[3] * (['mast', 'rumpf'].includes(v[0]) ? this.big : 1) }); }
  get big() { return (this.ctx()?.boatView.shape?.hl || 3) / 3.06; }

  build() {
    const tabs = make('div', { className: 'tabs' }), body = make('div', { className: 'body' }); body.style.cssText = 'display:grid;gap:.875rem'; this.tabs = TABS.map(([n], i) => { const b = make('button', { textContent: n, onclick: () => { this.tab = i; this.fill(); this.look(START[i]); } }); tabs.append(b); return b; }); this.body = body;
    this.far = make('p', { textContent: 'Dein Schiff liegt zu weit weg für den Rundumblick. Ruf es in deine Nähe (H).', hidden: true }); this.far.style.margin = 0;
    this.box.prepend(tabs, this.far); this.el.append(body, make('div', { className: 'wahl' }, make('button', { textContent: 'Zufällig', onclick: () => this.set(randomStyle()) }), make('button', { textContent: 'Zurücksetzen', onclick: () => this.set(stockStyle(this.id(this.ctx().boatView))) }))); this.fill();
  }
  fill() {
    this.buttons = []; this.names = []; this.tabs.forEach((b, i) => { b.className = i === this.tab ? 'on' : ''; }); this.el.hidden = !this.tab; this.ships.hidden = !!this.tab;
    this.body.replaceChildren(...TABS[this.tab][1].map(([f, title, art]) => {
      const name = make('span', { className: 'name' }), row = make('div', { className: 'wahl' }), list = D[LISTS[f]]; this.names.push([f, name, art]);
      list.forEach(([n, val], i) => { const b = make('button', { title: n, onclick: () => this.set({ [f]: art === 'viele' ? this.style.planken ^ 1 << i : i }, f === 'zier' && this.tab === 2 ? 'rumpf' : f) }); if (art === 'farbe') { b.className = 'farbe'; b.style.setProperty('--f', val); b.setAttribute('aria-label', n); } else if (art === 'bild') { b.className = 'bild'; b.setAttribute('aria-label', n); } else b.textContent = n; row.append(b); this.buttons.push({ b, f, i, art, val }); });
      return make('div', {}, make('h3', { textContent: title }, name), row);
    })); this.refresh();
  }
  refresh() {
    const s = this.style; if (!this.box || this.box.hidden && this.buttons.drawn) { this.stale = true; return; } this.stale = false; this.buttons.drawn = true;
    for (const { b, f, i, art, val } of this.buttons) {
      b.setAttribute('aria-pressed', art === 'viele' ? has(s, PLANKS[i]) : s[f] === i); if (art !== 'bild') continue; const k = f === 'muster' ? `${s.tuchA},${s.tuchB}` : pick(s, 'farbe') + pick(s, 'tuchA'); if (b.k === k) continue; b.k = k;
      if (f === 'muster') b.replaceChildren(drawCloth({ ...s, muster: i, zeichen: 0 }, 104)); else { b.style.background = pick(s, 'tuchA') === pick(s, 'farbe') ? pick(s, 'tuchB') : pick(s, 'tuchA'); b.replaceChildren(...(val ? [drawEmblem(val, pick(s, 'farbe'), 104)] : [])); }
    }
    for (const [f, el, art] of this.names) el.textContent = art === 'viele' || art === 'name' ? '' : D[LISTS[f]][s[f]][0];
  }

  camera(dt) { // jedes Bild; das Fenster selbst öffnet und schließt main.js
    const c = this.ctx(), on = !this.box.hidden, v = c.boatView, B = c.boat.pos, cam = c.camera;
    if (on !== this.on) { this.on = on; document.body.classList.toggle('yarding', on); if (on) { this.look(START[this.tab]); this.fresh = true; } else if (this.drag.hidden === false) this.fresh = false; } v.showSail = on; if (on && this.stale) this.refresh();
    const near = on && Math.hypot(B[0] - c.player.pos.x, B[2] - c.player.pos.z) < 45; this.drag.hidden = !near; this.far.hidden = near; if (!near) { if (!this.fresh) { cam.fov = c.player.cam.fov ?? 62; cam.updateProjectionMatrix(); } this.fresh = true; return; }
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 5), I = this.is, G = this.go; I.a = turn(I.a, G.a, k); I.e += (G.e - I.e) * k; I.d += (G.d - I.d) * k; const m = v.mounts?.[this.at], t = this.q.set(0, this.at === 'mast' ? 2.0 * Math.sqrt(this.big) : 0.6, 0);
    if (m) t.copy(m.position).add(this.p.set(0, (m.userData.size ?? 0.9) * 0.55 + (this.at === 'goetze' ? Math.max(0, v.shape.sheerAt(m.position.z / v.shape.hl) - 0.16 - m.position.y) : 0), 0)); t.applyQuaternion(v.group.quaternion).add(v.group.position); if (this.fresh) this.t = t.clone(); else this.t.lerp(t, k); this.fresh = false; const h = c.boat.heading() + I.a, ce = Math.cos(I.e) * I.d;
    const x = this.t.x - Math.sin(h) * ce, z = this.t.z - Math.cos(h) * ce; cam.position.set(x, Math.max(this.t.y + Math.sin(I.e) * I.d, c.terrain.groundAt(x, z) + 0.5, (c.ocean.sample?.(x, z, c.time, this.o ||= {})?.y ?? 0) + 0.45), z); if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    // Schiff in die freie Bildhälfte neben dem Fenster rücken
    const w = this.box.getBoundingClientRect(), side = (w.left + w.width / 2 > view.w / 2 ? 1 : -1) * w.width / view.w, sh = Math.tan(cam.fov * Math.PI / 360) * cam.aspect * I.d * side; cam.lookAt(this.t.x + Math.cos(h) * -sh, this.t.y, this.t.z + Math.sin(h) * sh); cam.updateMatrixWorld();
  }
}
