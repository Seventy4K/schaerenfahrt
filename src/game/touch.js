// Bedienung per Touch: linker Daumen Stick, rechter Daumen Blick und Knöpfe. Wird aktiv, sobald ein Finger den Bildschirm berührt,
// und gibt bei einem Mausklick wieder an Maus und Tastatur ab. Knöpfe lösen dieselben Tasten aus wie die Tastatur, neue Aktionen brauchen also nur eine Zeile in BUTTONS oder MORE.
import T from '../data/touch.json'; import W from '../data/weapons.json'; import combat from '../data/combat.json'; import { ui, view } from './ui.js'; import { SONGS } from '../core/takt.js';
const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), KINDS = Object.keys(W.kinds).filter(k => k !== 'schild');
const key = (code, on) => document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true }));
const P = { // Zeichen, 24er Raster
  raus: 'M13 4h6v16h-6M3 12h11M10 8l4 4-4 4',
  hand: 'M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
  schlag: 'M5 19l3-3M6.5 14.5l3 3M9 15L19 5M12 18L20 9V4h-5L6 12', schild: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z', rolle: 'M19 12a7 7 0 1 1-3-5.7M16 2v5h-5', schritt: 'M4 7l5 5-5 5M12 7l5 5-5 5', sprung: 'M12 20V5M6 11l6-6 6 6',
  auf: 'M12 20V4M5 11l7-7 7 7', ab: 'M12 4v16M5 13l7 7 7-7', lehnen: 'M3 19h18M9 19L16 6M16 6a1.6 1.6 0 1 0 .1 0M12.5 12l5 2', schoepfen: 'M5 9h14l-2 10H7zM8 9a4 4 0 0 1 8 0', dicht: 'M4 12h6M7 9l3 3-3 3M20 12h-6M17 9l-3 3 3 3', fieren: 'M10 12H4M7 9l-3 3 3 3M14 12h6M17 9l3 3-3 3',
  trommel: 'M5 9c0-4 14-4 14 0s-14 4-14 0v7c0 4 14 4 14 0V9M4 3l6 5M20 3l-6 5', lied1: 'M10 7l3-2v14', lied2: 'M8.5 8.5c0-5 7-5 7-.5 0 3.5-7 6-7 11h7', lied3: 'M8.5 6.5c2-3 7-2 7 1.5 0 2-2 3.5-4 3.5 2.5 0 4.5 1.5 4.5 4 0 4-6 4.5-8 1.5',
  holen: 'M20 4L9 15M4 11v9h9M4 20l6-6', wurf: 'M4 20L15 9M12 5l7 7M15 9l4-4M3 11h4M5 7h4M9 3h3', schub: 'M13 3L5 13h6l-1 8 8-11h-6z', links: 'M5 12a7 7 0 1 0 3-5.7M8 2v5h5', rechts: 'M19 12a7 7 0 1 1-3-5.7M16 2v5h-5', weg: 'M6 6l12 12M18 6L6 18', beere: 'M12 9a5.5 5.5 0 1 0 .1 0M12 9c0-3 2-5 5-5', waffe: 'M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3', pause: 'M8 5v14M16 5v14', karte: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', mehr: 'M5 12h.1M12 12h.1M19 12h.1'
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
const canStep = !!combat.player?.dodge?.step;
// Lage in Knopfgrößen von der rechten unteren Ecke: rechts, unten, Größe. takt: Lage bei Liedwahl und Trommeln, dann liegen die Trommeln unten am Daumen (dort zählt der Platz von rechts). code: Taste, stumm: nur Zeichen ohne Text, mouse: Maustaste, wann: Bedingung aus dem Spielzustand
const BUTTONS = [
  { id: 'schlag', t: 'Schlag', at: [0, 0, 1.3], mouse: 'left', when: s => s.land }, { id: 'schild', t: 'Schild', at: [1.45, 0, 1], mouse: 'right', when: s => s.land },
  { id: 'rolle', t: 'Rolle', at: [1.3, 1.1, 0.95], code: 'KeyC', when: s => s.land }, { id: 'schritt', t: 'Schritt', at: [2.55, 0.2, 0.85], code: () => 'KeyE', when: s => s.land && canStep },
  { id: 'sprung', t: 'Sprung', at: [0.15, 1.45, 0.95], code: 'Space', when: s => s.land || s.swim }, { id: 'waffe', t: 'Waffe', at: [2.35, 1.2, 0.8], tap: 'weapon', when: s => s.land && s.weapons > 1 }, { id: 'beere', t: 'Essen', at: [1.25, 2.15, 0.8], code: 'KeyR', when: s => s.land && s.food > 0 },
  { id: 'wurf', t: 'Werfen', at: [0.15, 2.5, 0.85], code: 'KeyG', when: s => s.land && !s.wurf }, { id: 'holen', t: 'Einholen', at: [0.15, 2.5, 0.85], code: 'KeyG', when: s => (s.land || s.swim) && s.wurf }, { id: 'wurfBoot', icon: 'wurf', t: 'Werfen', at: [1.3, 0, 1.1], code: 'KeyG', when: s => s.sail && s.unten && !s.water && !s.wurf }, { id: 'holenBoot', icon: 'holen', t: 'Einholen', at: [1.3, 0, 1.1], code: 'KeyG', when: s => s.sail && s.wurf },
  { id: 'auf', t: 'Segel auf', stumm: 1, at: [0, 1.15, 1.1], takt: [0.98, 1.42, 0.92], code: 'KeyW', when: s => s.sail }, { id: 'ab', t: 'Segel ab', stumm: 1, at: [0, 0, 1.05], takt: [0, 1.42, 0.92], code: 'KeyS', when: s => s.sail },
  { id: 'schub', t: 'Proviant', at: [1.22, 2.1, 0.88], takt: [3.4, 1.42, 0.88], code: 'Space', when: s => s.sail && s.proviant > 0 && s.schub },
  { id: 'lehnen', t: 'Lehnen', at: [1.2, 0, 1], takt: [0, 2.4, 0.92], code: 'ShiftLeft', when: s => s.wind }, { id: 'schoepfen', t: 'Schöpfen', at: [1.2, 1.1, 1], takt: [0.98, 2.4, 0.92], code: 'KeyC', when: s => s.sail && s.water || s.gast },
  { id: 'dicht', t: 'Schot dicht', at: [2.35, 0, 0.9], takt: [0, 3.38, 0.85], code: 'KeyZ', when: s => s.sail && s.wind && s.trim }, { id: 'fieren', t: 'Schot auf', at: [2.35, 1, 0.9], takt: [0.98, 3.38, 0.85], code: 'KeyX', when: s => s.sail && s.wind && s.trim },
  { id: 'trommel', t: 'Trommeln', at: [3.4, 0, 1.15], takt: [4.15, 0, 0.9], code: 'KeyQ', when: s => (s.sail || s.ride) && !s.unten && !s.spielt },
  ...[0, 1, 2].map(i => ({ id: 'lied' + (i + 1), t: `+${SONGS[i].kn} kn`, at: [2 - i, 0, 1.3], code: 'Digit' + (i + 1), cls: 'pad', when: s => s.wahl })), // Liedwahl, danach an derselben Stelle die Trommeln
  ...['Tief', 'Mittel', 'Hell'].map((t, i) => ({ id: 'pad' + (i + 1), icon: 'lied' + (i + 1), t, at: [2 - i, 0, 1.3], code: 'Digit' + (i + 1), cls: 'pad', when: s => s.spielt > i })),
  { id: 'raus', t: 'Aussteigen', at: [0, 4.25, 1], code: 'Aussteigen', when: s => s.raus }, // weit über dem Segel, damit man es nicht aus Versehen trifft. Höhe begrenzt style.css
  { id: 'links', t: 'Drehen', at: [1.3, 0, 1.1], code: 'KeyQ', when: s => s.placing }, { id: 'rechts', t: 'Drehen', at: [0, 0, 1.1], code: 'KeyE', when: s => s.placing }, { id: 'weg', t: 'Abbrechen', at: [0, 1.25, 1], code: 'KeyN', when: s => s.placing },
];
const MORE = [['KeyV', 'Fernrohr', s => !s.swim && !s.placing], ['KeyT', 'Schot von Hand / Auto', s => s.sail], ['KeyB', 'Lagerfeuer', s => s.land], ['KeyN', 'Haus', s => s.land], ['KeyH', 'Boot rufen', s => !s.boat], ['KeyJ', 'Werft', () => !!$('yard')], ['KeyP', 'Dev-Panel', s => s.dev], ['F8', 'Fehler melden', s => s.dev]];
// Tastenhinweise in Meldungen, die es am Handy nicht gibt
const WORDS = [['Mit R essen.', 'Zum Essen auf „Essen“ tippen.'], [' (Q/E drehen, N abbrechen)', ''], [' (Shift+Q)', ''], [' (Shift+E)', ''], [' (N)', ' („Mehr“)'], [' Shift: hinauslehnen.', ' „Lehnen“ hält das Boot aufrecht.'], ['Halte C zum Schöpfen.', 'Halte „Schöpfen“.'], ['Mit S rückwärts', 'Mit dem Pfeil zurück rückwärts'], ['Mit Esc ins Menü und Grafik', 'Im Menü die Grafik'], [' Tasten 1 bis 5.', ' Wechseln mit „Waffe“.'],
  ['Handtrimm: Shift+Q holt die Schot dichter, Shift+E lässt sie aus. T schaltet Auto-Trimm ein.', 'Handtrimm: Schot mit „dicht“ und „auf“ stellen.'], ['Handtrimm: Shift+Q dichter, Shift+E auslassen.', 'Handtrimm: Schot mit „dicht“ und „auf“ stellen.'], ['Shift+Q holt die Schot dicht, Shift+E lässt sie aus.', '„Mehr“, dann „Schot von Hand“.'], ['und klick.', 'und tippe auf „Haus hier errichten“.'], ['Leertaste: nachlegen', 'Proviant: nachlegen'], ['Leertaste: Proviant', 'Proviant'], [' (halten)', '']];
const HELP = [['Linke Seite', 'Daumen auflegen und ziehen: laufen. Weit ziehen: sprinten. Im Boot: Ruder'], ['Rechte Seite', 'Ziehen: umsehen. Mit zwei Fingern: Abstand der Kamera, im Fernrohr Zoom'], ['Schlag, Schild', 'Schild kurz vor dem Treffer antippen = parieren, halten = blocken. Rot glühende Angriffe: ausweichen'], ['Kraken', 'Acht Fangarme im Kreis greifen dein Schiff an. Bleibst du 8 Sekunden auf dem Schatten in der Mitte, geht es in die Tiefe'], ['Rolle', 'Ausweichen in Laufrichtung, im Stand nach hinten'], ...(canStep ? [['Schritt', 'Schneller Ausweichschritt zur Seite, in die der Stick zeigt']] : []), ['Waffe', 'Wechselt zwischen gefundenen Waffen'], ['Zu zweit an Bord', 'Am Boot eines Mitspielers: die Hand rechts antippen und mitfahren. Oder aufs Deck springen, aus dem Wasser mit „Sprung“ hochziehen'], ['Pfeile vor, zurück', 'Im Boot: rudern, halbes Segel, volles Segel'], ['Aussteigen', 'Im Boot jederzeit, auf offenem Wasser schwimmst du dann'], ['Proviant', 'Im Boot: 12 Sekunden lang rund ein Drittel schneller. Steckt in Kisten mit rotem Wimpel (darüberfahren) und in Wracktruhen'], ['Trommeln', 'Im Boot: Lied wählen (1 ruhig, 2 mittel, 3 intensiv), dann die Trommel antippen, die im Ring ankommt. Lied 1 hat eine Trommel, Lied 2 zwei, Lied 3 drei. Im Takt fährt das Boot 4, 8 oder 16 kn schneller. Bei vollem Balken trägt sich das Lied 45 Sekunden allein'], ['Schot dicht, auf', 'Bei Schot von Hand (unter „Mehr“): Segel im gelben Feld halten, dann kommt das Boot in Zug'], ['Lehnen, Schöpfen', 'Lehnen erscheint unter Segel. Im Boot: gegen die Krängung lehnen, Wasser ausschöpfen (halten). Wasser im Boot macht langsam, bei 100 % sinkt es'], ['Mehr', 'Fernrohr, Lagerfeuer (4 Holz), Haus (6 Holz), Boot rufen und Weiteres'], ['Boss', 'Leuchten alle Runensteine, folge dem neuen Licht und tippe am Anker auf „Tjalvar wecken“. Parieren füllt den gelben Balken, rote Zeichen: ausweichen, Bodenwelle: springen'], ['Pause', 'Menü öffnen']];

export class Touch {
  constructor({ input, ctx, playing, store }) {
    Object.assign(this, { input, ctx, playing, store }); this.on = false; this.live = false; this.ptr = new Map(); this.held = new Map(); this.lookAt = -9; this.t = 0; this.pinch = 0; this.spy = false; this.sig = '';
    const el = this.el = document.createElement('div'); el.id = 'tc'; el.hidden = true;
    el.innerHTML = `<div id="tcStick"><i></i></div><div id="tcTop">${[['mehr', 'Mehr'], ['karte', 'Karte'], ['pause', 'Pause']].map(([n, t]) => `<button data-top="${n}" aria-label="${t}">${icon(n)}<span>${t}</span></button>`).join('')}</div><div id="tcMore" hidden>${MORE.map(([c, t]) => `<button data-more="${c}">${t}</button>`).join('')}</div><button id="tcUse" hidden>${icon('hand')}<span></span></button>`
      + BUTTONS.map(b => `<button class="tcB${b.cls ? ' ' + b.cls : ''}${b.stumm ? ' stumm" aria-label="' + b.t : ''}" data-b="${b.id}" style="--${b.cls ? 'i' : 'r'}:${b.at[0]};--b:${b.at[1]};--s:${b.at[2]}">${icon(b.icon || b.id)}${b.stumm ? '' : `<span>${b.t}</span>`}</button>`).join('');
    $('hud').after(el); this.stickEl = $('tcStick'); this.knob = this.stickEl.firstChild; this.btn = BUTTONS.map(b => ({ ...b, el: el.querySelector(`[data-b="${b.id}"]`) }));
    addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') this.enable(false); else this.enable(true); }, true);
    el.addEventListener('pointerdown', e => this.down(e)); el.addEventListener('pointermove', e => this.move(e)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => this.up(e));
    el.addEventListener('click', e => this.tap(e)); addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.live) key('Escape', true); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && this.live) key('Escape', true); }); // Zurück-Geste: Pause statt Spiel ohne Übersicht
    if (matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches) queueMicrotask(() => this.enable(true)); // nach dem Aufbau des Menüs
  }
  enable(on) {
    if (on === this.on) return; this.on = this.input.touch = on; document.body.classList.toggle('touch', on); if (!on) { this.release(); this.input.stick = null; this.el.hidden = true; this.live = false; }
    const h = $('help'); this.keysHelp ??= h.innerHTML; h.innerHTML = on ? HELP.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('') : this.keysHelp;
    const l = document.querySelector('label[for=sens]'); if (l) l.textContent = on ? 'Blicktempo' : 'Maustempo'; for (const e of document.querySelectorAll('[data-l=x],#px,#yardX')) e.textContent = (e.dataset.t ??= e.textContent).replace(on ? / \([A-Z]\)$/ : /^$/, ''); dispatchEvent(new Event('resize'));
  }
  full() { // Vollbild im Querformat, wo der Browser es zulässt
    if (!this.on || document.fullscreenElement) return; try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch {}
  }
  say(s) { if (this.on) for (const [a, b] of WORDS) s = s.replace(a, b); return s; }

  // ---- Finger
  down(e) {
    const b = e.target.closest('button'); e.preventDefault(); if (!b) $('tcMore').hidden = true;
    if (b && !b.dataset.b && b.id !== 'tcUse') return; const def = b && this.btn.find(x => x.el === b); if (def?.tap) return;
    this.el.setPointerCapture(e.pointerId); const p = { x: e.clientX, y: e.clientY, kind: 'look' };
    if (b) { p.btn = b; this.press(b, def); if (def && !def.mouse) p.kind = 'btn'; if (b.id === 'tcUse') p.kind = 'btn'; }
    else if (e.clientX < view.w * 0.45 && ![...this.ptr.values()].some(q => q.kind === 'stick')) { p.kind = 'stick'; const r = this.radius, m = r * 0.8; p.ox = Math.max(m, p.x); p.oy = Math.min(view.h - m, p.y); this.stickEl.style.cssText = `left:${p.ox}px;top:${p.oy}px`; this.stickEl.classList.add('an'); }
    this.ptr.set(e.pointerId, p); if (p.kind === 'stick') this.steer(p); this.pinch = 0;
  }
  move(e) {
    const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y, L = [...this.ptr.values()].filter(q => q.kind === 'look' && !q.btn), gap = () => Math.hypot(L[0].x - L[1].x, L[0].y - L[1].y), two = p.kind === 'look' && !p.btn && L.length > 1, g0 = two ? gap() : 0;
    p.x = e.clientX; p.y = e.clientY; if (p.kind === 'stick') return this.steer(p); if (p.kind !== 'look') return;
    if (two) { this.pinch += g0 - gap(); if (Math.abs(this.pinch) > 22) { this.input.wheel = Math.sign(this.pinch); this.pinch = 0; } return; }
    this.input.mdx += dx * T.look; this.input.mdy += dy * T.lookUp; if (Math.abs(dx) + Math.abs(dy) > 0.5) this.lookAt = this.t;
  }
  up(e) { const p = this.ptr.get(e.pointerId); if (!p) return; this.ptr.delete(e.pointerId); if (p.btn) this.lift(p.btn); if (p.kind === 'stick') this.center(); }
  get radius() { return clamp(Math.min(view.w, view.h) * 0.14, 46, 64 * ui.k); }
  steer(p) {
    const R = this.radius, dx = p.x - p.ox, dy = p.y - p.oy, l = Math.hypot(dx, dy) || 1, k = Math.min(1, R / l), q = l / R, sprint = q > T.sprint;
    this.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; this.stickEl.classList.toggle('lauf', sprint && !this.state?.boat);
    this.input.stick = q < T.deadzone ? null : { x: dx / l, z: -dy / l, m: q > T.full ? 1 : T.slow, q: Math.min(1, q) }; this.sprint = sprint;
  }
  center() { this.input.stick = null; this.sprint = false; this.knob.style.transform = ''; this.stickEl.className = ''; this.stickEl.style.cssText = ''; }
  press(el, def) {
    el.classList.add('an'); const I = this.input; if (def?.mouse) { I.buttons[def.mouse] = I.clicked[def.mouse] = true; this.held.set(el, () => { I.buttons[def.mouse] = false; }); return; }
    const code = !def ? (this.spy ? 'KeyV' : 'KeyF') : def.id === 'schritt' ? (I.stick?.x < -0.1 ? 'KeyQ' : 'KeyE') : def.code; if (!def && this.spy) { this.spy = false; key('KeyV', false); return; }
    if (def?.cls) navigator.vibrate?.(12); key(code, true); this.held.set(el, () => key(code, false));
  }
  lift(el) { el.classList.remove('an'); this.held.get(el)?.(); this.held.delete(el); }
  release() { for (const el of [...this.held.keys()]) this.lift(el); this.ptr.clear(); this.center(); if (this.sprintKey) this.run(false); if (this.spy) { this.spy = false; key('KeyV', false); } $('tcMore').hidden = true; }
  run(on) { if (on === !!this.sprintKey) return; this.sprintKey = on; key('ShiftRight', on); }
  tap(e) {
    const b = e.target.closest('button'); if (!b) return; const more = $('tcMore'), top = b.dataset.top, m = b.dataset.more;
    if (top === 'mehr') more.hidden = !more.hidden; else if (top) { more.hidden = true; key(top === 'pause' ? 'Escape' : 'KeyM', true); }
    else if (m) { more.hidden = true; if (m === 'KeyV') { this.spy = true; key(m, true); } else { key(m, true); key(m, false); } }
    else if (b.dataset.b === 'waffe') { const g = this.ctx().loot.gear, own = KINDS.filter(k => g.owned[k]), i = own.indexOf(this.ctx().loot.stats.kind), n = own[(i + 1) % own.length]; if (n) { const c = 'Digit' + (KINDS.indexOf(n) + 1); key(c, true); key(c, false); } }
  }

  // ---- je Bild, vor der Spiellogik
  update(dt) {
    if (!this.on) return; const c = this.ctx(), live = !!c && this.playing() && ['menu', 'map', 'yard', 'meld'].every(id => !$(id) || $(id).hidden);
    if (live !== this.live) { this.live = live; this.el.hidden = !live; this.release(); this.sig = ''; } if (!live) return;
    this.t += dt; const p = c.player, b = c.boat, boat = p.mode === 'boot', up = p.mode === 'land', placing = !!(c.home?.placing || c.cave?.placing);
    if (this.spy && (p.mode === 'tot' || p.mode === 'schwimmen')) { this.spy = false; key('KeyV', false); }
    const s = this.state = { boat, dev: !!this.store.dev?.an, gast: p.mode === 'gast' && !this.spy, swim: p.mode === 'schwimmen', wurf: !!p.wurf?.on, land: up && !placing && !this.spy, placing: up && placing, sail: boat && !b.capsized && !this.spy, raus: boat && !b.capsized && !b.sunk && !this.spy && !(c.cave?.on && !c.cave.free), water: b.water > 5, trim: !b.autoTrim, wind: !this.spy && (boat ? !b.capsized && b.stage > 0 : p.mode === 'gast' && p.ride?.boat.stage > 0), unten: !!c.cave?.on, wahl: !this.spy && !!c.shanty?.wahl, spielt: !this.spy && c.shanty?.playing ? c.shanty.takt.S.trommeln : 0, ride: p.mode === 'gast' && !this.spy, food: p.food, proviant: c.vorrat?.n || 0, schub: b.schub.ready, weapons: KINDS.filter(k => c.loot?.gear.owned[k]).length };
    const vis = this.btn.map(x => !!x.when(s)), more = MORE.map(m => !!m[2](s)), use = this.spy ? 'Fernrohr weglegen' : $('prompt').hidden || s.raus && $('prompt').dataset.t === 'Aussteigen' ? '' : this.say($('prompt').dataset.t || ''), sig = vis.concat(more).map(Number).join('') + use + s.food + '|' + s.proviant + s.wahl + s.spielt;
    if (sig !== this.sig) {
      this.sig = sig; const takt = !!(s.wahl || s.spielt); this.el.classList.toggle('takt', takt); this.btn.forEach((x, i) => { if (x.takt) ['--r', '--b', '--s'].forEach((v, k) => x.el.style.setProperty(v, (takt ? x.takt : x.at)[k])); if (x.id.startsWith('pad') && vis[i]) x.el.style.setProperty('--i', s.spielt - x.id[3]); if (!vis[i] && this.held.has(x.el)) this.lift(x.el); x.el.hidden = !vis[i]; if (x.id === 'beere') x.el.lastChild.textContent = `Essen ${s.food}`; if (x.id === 'schub') x.el.lastChild.textContent = `Proviant ${s.proviant}`; }); MORE.forEach((m, i) => { this.el.querySelector(`[data-more="${m[0]}"]`).hidden = !more[i]; });
      const u = $('tcUse'); u.hidden = !use; u.lastChild.textContent = use; if (!use && this.held.has(u)) this.lift(u);
    }
    this.run(!!this.sprint && !boat && !placing && p.mode !== 'gast'); this.follow(c, p, dt);
  }
  follow(c, p, dt) { // Kamera hilft mit, solange der rechte Daumen nicht selbst schaut
    if (p.mode !== 'land' || this.spy || c.home?.placing || c.cave?.placing) return; const guard = this.input.buttons.right, st = this.input.stick; if (!guard && this.t - this.lookAt < T.wait) return;
    let foe = null, d = guard ? T.foe.guardRange : T.foe.range; for (const e of (c.cave?.inner || c).enemies?.list || []) { if (e.dead || e.state === 'wandern') continue; const q = e.pos.distanceTo(p.pos); if (q < d) { d = q; foe = e; } }
    if (foe && !this.sprint && !(st && st.z < -0.5 && !guard)) { const a = wrap(Math.atan2(-(foe.pos.x - p.pos.x), -(foe.pos.z - p.pos.z)) - p.yaw); p.yaw = wrap(p.yaw + a * (1 - Math.exp(-(guard ? T.foe.guardRate : T.foe.rate) * dt))); }
    else if (st && !guard && st.z > -0.6) p.yaw = wrap(p.yaw - st.x * st.q * T.follow * dt);
  }
  late() { if (!this.live || !this.state?.boat) return; const e = $('sailTxt'), h = e.innerHTML, n = this.say(h); if (n !== h) e.innerHTML = n; } // Tastenhinweise in der Bootsanzeige
}
