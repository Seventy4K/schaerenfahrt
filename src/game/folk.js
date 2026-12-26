// Gerettete Bewohner im Spiel: Lager, Losbinden, Warten am Steg, Einzug und Leben am Haus. Regeln in core/folk.js, Werte in data/folk.json.
import * as THREE from 'three';
import { FOLK, GEFANGEN, WARTET, ZUHAUSE, findCamps, granted } from '../core/folk.js';
import { toWorld } from '../core/homesites.js';
import { hashString } from '../core/noise.js';
import { weaponStats } from '../core/gear.js';
import { Player } from './player.js'; import { Build } from './terrain.js';
import D from '../data/folk.json';
const _c = new THREE.Color(), hex = h => { _c.set(h); return [_c.r, _c.g, _c.b]; }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const WOOD = hex('#5d4029'), WOOD2 = hex('#86603b'), ROPE = hex('#b9a274'), RAG = hex('#a8382b'), FISH = hex('#9fb0b4'), FISH2 = hex('#c58f5a'), CRATE = ['#6e5a43', '#7a6549', '#64513c'].map(hex), BLUE = hex('#2f6f86'), CREAM = hex('#d9cba4');
const YARD = [[-3.2, -6.4], [2.4, -6.7], [-1.9, -5.4], [3.3, -5.5], [0.4, -7]], DOOR = [0, -2.9]; // Wege vor dem Haus, lokale Koordinaten
const WORDS = {
  runa: {
    ruf: 'Jemand ruft um Hilfe! Zwischen den Bäumen steigt Rauch auf.', frei: 'Danke! Ich bin Runa. Ich will wieder das Meer vor der Tür hören. Steht dein Haus einmal in einer Bucht, ziehe ich ein.',
    warten: ['Ich träume von einer stillen Bucht. Setz dein Haus dorthin, dann komme ich mit.', 'Schau auf deine Karte, die Bucht habe ich dir eingezeichnet.'], einzug: 'Runa zieht bei dir ein. Nach jeder Rast füllt sie deinen Beerenbeutel auf.',
    daheim: ['Hörst du die Wellen? Genau so habe ich es mir gewünscht.', 'Ruh dich aus, ich packe dir Beeren ein.', 'Der Wind riecht heute nach Salz.'], fern: ['Hier lässt es sich auch leben. Aber die Bucht war schöner.', 'Ruh dich aus, ich packe dir Beeren ein.'],
  },
  eskil: {
    ruf: 'Eine tiefe Stimme ruft um Hilfe! Folge dem Rauch.', frei: 'Gut gekämpft. Ich bin Eskil, Späher. Bau dein Haus in einer alten Ruine hoch über dem Meer, dann halte ich dort für dich Ausschau.',
    warten: ['Eine Ruine mit weitem Blick, mehr brauche ich nicht.', 'Ich habe dir alte Mauern auf der Karte eingezeichnet.'], einzug: 'Eskil zieht bei dir ein. Nach jeder Rast zeigt er dir einen neuen Ort auf der Karte.',
    daheim: ['Von hier oben sehe ich jedes Segel.', 'Diese Mauern haben schon viele Stürme überstanden.', 'Ruh dich aus. Danach sage ich dir, was ich entdeckt habe.'], fern: ['Der Ausguck fehlt mir, aber das Dach ist dicht.', 'Ruh dich aus. Danach sage ich dir, was ich entdeckt habe.'],
  },
};

class Mensch extends Player { // gleiche Gestalt und Bewegung wie die Spielfigur, aber ohne Eingabe und Waffen
  constructor(ctx, look) { const own = Object.create(ctx); own.input = null; super(own, look); this.gear(false); this.m.axe.visible = this.m.shield.visible = false; this.root = this.m.root; this.root.visible = false; }
  get wp() { return this._wp ||= weaponStats('axt', 1); }
  _sfx(n, o) { if (away(this.pos, this.ctx.player.pos) < 25) this.ctx.audio?.play(n, { pos: this.pos, ...o, vol: (o?.vol ?? 1) * 0.4 }); }
  damage() { return null; }
  put(x, z, heading) { this._place(x, z, heading); this.speed = 0; this.vel.set(0, 0, 0); this.turn = 0; }
  live(dt, goal, face, speed) { // geht zum Ziel, sonst dreht sie sich zum Blickpunkt; true = angekommen
    this.t += dt; const P = this.pos, dx = goal ? goal[0] - P.x : 0, dz = goal ? goal[1] - P.z : 0, d = Math.hypot(dx, dz), go = goal && d > 0.25; let want = this.heading;
    if (go) want = Math.atan2(-dx, -dz); else if (face) want = Math.atan2(-(face.x - P.x), -(face.z - P.z));
    const a = wrap(want - this.heading), step = Math.sign(a) * Math.min(Math.abs(a), 5 * dt); this.heading = wrap(this.heading + step); this.turn = dt ? step / dt : 0;
    const v = go && Math.abs(a) < 1 ? Math.min(speed, d * 3 + 0.3) : 0; this.speed += (v - this.speed) * Math.min(1, dt * 8); if (this.speed < 0.02) this.speed = 0;
    let x = P.x - Math.sin(this.heading) * this.speed * dt, z = P.z - Math.cos(this.heading) * this.speed * dt; const q = this.ctx.terrain.collide(x, z, 0.3); this.stuck = go && Math.hypot(q[0] - x, q[1] - z) > 0.001 ? (this.stuck || 0) + dt : 0; [x, z] = q;
    this.vel.set(dt ? (x - P.x) / dt : 0, 0, dt ? (z - P.z) / dt : 0); P.set(x, P.y + (this._ground(x, z) - P.y) * Math.min(1, dt * 14), z); this.grounded = true; this.sprinting = false; return !go;
  }
}

export class Folk {
  constructor(ctx, saved) {
    this.ctx = ctx; this.t = 0; this.tip = saved?.tip ? -1 : 0; this.sentAt = -9; this.props = new THREE.Group(); this.root = new THREE.Group(); this.root.name = 'bewohner'; this.root.add(this.props); ctx.scene.add(this.root); this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const camps = findCamps(ctx.world, ctx.home.sites); this.list = [];
    FOLK.forEach((f, i) => { // nr = Platz in folk.json, gilt auch für Koop und Spielstand
      const camp = camps[i]; if (!camp) return; const s = saved?.l?.[i], g = { nr: i, f, camp, state: s?.[0] ? Math.min(2, s[0] | 0) : GEFANGEN, found: !!s?.[1], say: 0, spot: 0, pause: 0, at: '' };
      g.fig = new Mensch(ctx, f.look); this.build(g); this.list.push(g);
    });
    const H = ctx.home, rest = H.rest.bind(H); H.rest = () => { const r = H.rested; H.rested = 0; rest(); if (H.rested) this.gifts(); else H.rested = r; };
  }
  get wait() { const w = this.ctx.world, s = w.start; if (!this._wait) { this._wait = []; for (let r = 5; r < 16 && this._wait.length < this.list.length; r += 1.5) for (let k = 0; k < 14 && this._wait.length < this.list.length; k++) { const x = s.x + Math.cos(k * 0.449) * r, z = s.z + Math.sin(k * 0.449) * r, y = w.heightAt(x, z), q = this.ctx.terrain.collide(x, z, 0.6); if (y > 1 && Math.abs(y - w.heightAt(s.x, s.z)) < 2 && Math.hypot(q[0] - x, q[1] - z) < 0.01 && !this._wait.some(o => Math.hypot(o[0] - x, o[1] - z) < 2.5)) this._wait.push([x, z]); } while (this._wait.length < this.list.length) this._wait.push([s.x + 1.5 * (this._wait.length + 1), s.z + 1.5]); } return this._wait; }

  // ---- Lager: Pfahl mit Fetzen, Seil, kalte Kisten
  build(g) {
    const c = this.ctx, w = c.world, C = g.camp, y0 = w.heightAt(C.x, C.z), b = new Build(hashString(g.f.id)), at = (x, z) => { const [a, d] = toWorld(C, x, z); return w.heightAt(a, d) - y0; }, R = b.r;
    c.home.clear(C, 2.6, 2.6, 6); b.limb([0, -0.5, 0.05], [0.04, 3.4, 0.05], 0.12, 0.09, 7, WOOD); b.limb([-0.5, 2.9, 0.05], [0.55, 2.98, 0.05], 0.05, 0.04, 5, WOOD2); b.quad([0.08, 2.92, 0.05], [0.5, 2.95, 0.05], [0.42, 2.1, 0.1], [0.14, 2.25, 0.02], RAG);
    for (const [x, z, s] of [[1.5, 0.7, 0.6], [1.9, 0.1, 0.42], [-1.7, 0.6, 0.5]]) { const y = at(x, z) - 0.04, a = R() * 2, col = CRATE[(R() * 3) | 0]; b.box(x, y + s / 2, z, s, s, s, col, a); for (const k of [0.1, 0.5, 0.9]) b.box(x, y + s * k, z, s * 1.05, s * 0.1, s * 1.05, WOOD, a); } for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, x = -1.4 + Math.cos(a) * 0.4, z = -1.3 + Math.sin(a) * 0.4; b.blob(x, at(x, z) + 0.06, z, 0.13, 0.11, 0.13, 0, 0.3, () => hex('#6f7170')); } b.limb([-1.65, at(-1.4, -1.3) + 0.08, -1.4], [-1.1, at(-1.4, -1.3) + 0.14, -1.15], 0.05, 0.05, 5, hex('#2c2420'));
    const m = new THREE.Mesh(b.done(), this.mat); m.position.set(C.x, y0, C.z); m.rotation.y = C.heading; m.castShadow = m.receiveShadow = true; this.root.add(m); const r = new Build(3); // Seil um Figur und Pfahl
    for (const y of [0.72, 0.8, 0.88]) for (let i = 0; i < 12; i++) { const p = k => [Math.cos(k / 12 * 6.283) * 0.27, y + Math.sin(k) * 0.01, -0.13 + Math.sin(k / 12 * 6.283) * 0.34]; r.limb(p(i), p(i + 1), 0.018, 0.018, 4, ROPE); }
    g.rope = new THREE.Mesh(r.done(), this.mat); g.rope.position.copy(m.position); g.rope.rotation.y = C.heading; this.root.add(g.rope); c.home.boxes.push({ x: C.x, z: C.z, hx: 0.16, hz: 0.16, heading: C.heading });
  }
  decorate() { // was Bewohner am Haus aufstellen
    const c = this.ctx, h = c.home.home, key = h ? [h.x, h.z, h.heading, ...this.list.map(g => g.state === ZUHAUSE ? 1 : 0)].join() : ''; if (key === this.propKey) return; this.propKey = key; for (const o of [...this.props.children]) { o.geometry.dispose(); this.props.remove(o); } if (!h) return;
    const b = new Build(21), at = (x, z) => { const [a, d] = toWorld(h, x, z); return c.world.heightAt(a, d) - h.floor; };
    for (const g of this.list) if (g.state === ZUHAUSE) {
      if (g.f.gabe === 'beeren') { const x = -5, p = at(x, -2.6), q = at(x, 0.2), top = Math.max(p, q) + 1.75; b.limb([x, p - 0.4, -2.6], [x, top + 0.12, -2.6], 0.08, 0.06, 6, WOOD); b.limb([x, q - 0.4, 0.2], [x, top + 0.12, 0.2], 0.08, 0.06, 6, WOOD); b.limb([x, top, -2.8], [x, top, 0.4], 0.045, 0.045, 5, WOOD2); for (let i = 0; i < 7; i++) { const z = -2.25 + i * 0.35, l = 0.5 + b.r() * 0.15; b.limb([x, top, z], [x, top - 0.14, z], 0.01, 0.01, 3, ROPE); b.blob(x, top - 0.14 - l / 2, z, 0.045, l / 2, 0.1, 1, 0.12, () => i % 3 ? FISH : FISH2); } } // Gestell mit Trockenfisch
      else { const x = 4.9, z = -2.6, y = at(x, z); b.limb([x, y - 0.5, z], [x + 0.08, y + 6.4, z], 0.1, 0.055, 7, WOOD2); for (let i = 0; i < 6; i++) { const u = z - i * 0.24, v = u - 0.24, s = k => x + 0.08 + Math.sin(k * 1.1) * 0.08, e = k => 0.42 * (1 - k / 7); b.quad([s(i), y + 6.2 - i * 0.03 + 0, u], [s(i + 1), y + 6.17 - i * 0.03, v], [s(i + 1), y + 6.2 - e(i + 1) * 2, v], [s(i), y + 6.2 - e(i) * 2, u], i & 1 ? CREAM : BLUE); } } // hoher Mast mit Wimpel
    }
    if (!b.p.length) return; const m = new THREE.Mesh(b.done(), this.mat); m.position.set(h.x, h.floor, h.z); m.rotation.y = h.heading; m.castShadow = m.receiveShadow = true; this.props.add(m);
  }

  // ---- Regeln
  tell(g, text, s = 7, how = 'toast') { this.ctx[how](`${g.f.name}: „${text}“`, s); }
  guarded(g) { return (this.ctx.enemies?.list || []).some(e => !e.dead && away(e.pos, g.camp) < D.freieLuft); }
  site(g) { const p = g.camp; return this.ctx.home.sites.filter(s => s.type === g.f.wunsch).sort((a, b) => away(a, p) - away(b, p))[0]; }
  free(g, who) { // Losbinden, auch durch Mitspieler
    if (g.state !== GEFANGEN) return; g.state = WARTET; g.found = true; g.at = 'lager'; const s = this.site(g), c = this.ctx; if (s) { s.found = true; c.explore?.reveal(s.x, s.z, D.zeigen); } c.audio?.play('rune'); c.fx?.dust({ x: g.camp.x, y: g.fig.pos.y, z: g.camp.z }, 6);
    if (who) c.toast(`${who} hat ${g.f.name} befreit.`, 6); else this.tell(g, WORDS[g.f.id].frei, 10);
  }
  moveIn(g) { if (g.state === ZUHAUSE) return; g.state = ZUHAUSE; g.found = true; this.ctx.toast(WORDS[g.f.id].einzug, 8); this.ctx.audio?.play('beere'); }
  send(g) { this.sentAt = this.t; this.ctx.coop?.op('volk', [g.nr, g.state]); }
  act(a, name) { const g = this.list.find(g => g.nr === a[0]); if (!g) return; if (a[1] === WARTET) this.free(g, name); else if (a[1] === ZUHAUSE) this.moveIn(g); }
  interact(x, z) {
    const p = { x, z }; for (const g of this.list) {
      if (g.state === GEFANGEN) { if (away(p, g.camp) < D.greifen) return { label: `${g.f.name} losbinden`, act: () => { if (this.guarded(g)) return this.ctx.nein(), this.ctx.toast('Besiege zuerst die Wache in der Nähe.', 3); this.free(g); this.send(g); } }; }
      else if (g.fig.root.visible && away(p, g.fig.pos) < D.reden) return { label: `Mit ${g.f.name} sprechen`, act: () => { const W = WORDS[g.f.id], L = g.state === WARTET ? W.warten : granted(g.f, this.ctx.home.home, this.ctx.home.sites) ? W.daheim : W.fern; this.tell(g, L[g.say++ % L.length], 5, 'note'); } };
    } return null;
  }
  gifts() { // nach jeder Rast
    const c = this.ctx, p = c.player; for (const g of this.list) if (g.state === ZUHAUSE) {
      if (g.f.gabe === 'beeren') { if (p.food < D.beeren) { p.food = D.beeren; c.toast(`Runa hat deinen Beutel gefüllt: ${D.beeren} Beeren.`, 5); } continue; }
      const X = c.explore, H = c.home.home, L = [...c.terrain.runes.filter(r => !r.active && !X.knows(r.x, r.z)).map(r => ({ x: r.x, z: r.z, t: 'einen Runenstein' })), ...c.home.sites.filter(s => !s.found).map(s => ({ x: s.x, z: s.z, s, t: `den Bauplatz „${s.name}“` })), ...this.list.filter(o => o.state === GEFANGEN && !o.found).map(o => ({ ...o.camp, o, t: 'ein Rauchzeichen' }))].sort((a, b) => away(a, H) - away(b, H)), q = L[0];
      if (q) { if (q.s) q.s.found = true; if (q.o) q.o.found = true; X.reveal(q.x, q.z, D.ausguck); c.toast(`Eskil hat ${q.t} entdeckt und auf deiner Karte eingezeichnet.`, 6); }
    }
  }

  // ---- je Bild
  place(g) { // bringt die Figur dorthin, wo ihr Zustand sie haben will
    const c = this.ctx, h = c.home.home, F = g.fig; g.goal = null; g.pause = 0; if (g.state === GEFANGEN) { const [x, z] = toWorld(g.camp, 0, -0.24); g.at = 'pfahl'; return F.put(x, z, g.camp.heading); }
    if (g.state === ZUHAUSE && h) { g.at = 'haus'; g.home = h; g.inside = false; const ok = (x, z) => { const q = c.terrain.collide(x, z, 0.4), y = c.world.heightAt(x, z); return y > 0.6 && Math.abs(y - h.floor) < 3 && Math.hypot(q[0] - x, q[1] - z) < 0.01; }, side = g.nr & 1 ? 1 : -1; for (const X of [14, 11, -14, -11, 4, -4]) { const [x, z] = toWorld(h, X * side, -6.6); if (ok(x, z)) return F.put(x, z, h.heading); } const [x, z] = toWorld(h, 0, -6.6); return F.put(x, z, h.heading); }
    const [x, z] = this.wait[this.list.indexOf(g)], s = c.world.start; g.at = 'steg'; F.put(x, z, Math.atan2(-(s.x - x), -(s.z - z)));
  }
  update(dt) {
    const c = this.ctx, p = c.player.pos, H = c.home, h = H.home; this.t += dt; if (dt && h && this.tip >= 0 && (this.tip += dt) > D.tipp) { this.tip = -1; const g = this.list.find(g => g.state === GEFANGEN); if (g && !g.found) { g.found = true; c.explore?.reveal(g.camp.x, g.camp.z, D.zeigen); c.toast('In deinem Haus ist noch Platz. Ein Rauchzeichen ist jetzt auf deiner Karte. Dort braucht jemand Hilfe.', 8); } }
    this.decorate(); const night = Math.abs(c.day - 0.5) > D.nacht;
    for (const g of this.list) {
      const F = g.fig, W = WORDS[g.f.id]; if (g.state === WARTET && h && !c.coop?.guest && g.at !== 'lager' && granted(g.f, h, H.sites)) { this.moveIn(g); this.send(g); }
      const want = g.state === GEFANGEN ? 'pfahl' : g.state === ZUHAUSE && h ? 'haus' : 'steg'; if (!g.at || (g.at !== want && (g.at !== 'lager' || away(p, F.pos) > D.weg)) || (g.at === 'haus' && g.home !== h)) this.place(g);
      const d = away(p, F.pos); g.rope.visible = g.state === GEFANGEN; F.root.visible = d < D.sicht && !(g.at === 'haus' && g.inside && night);
      if (g.state === GEFANGEN) {
        if (!g.heard && dt && d < D.ruf && c.playing) { g.heard = g.found = true; c.toast(W.ruf, 6); }
        if (d < 260 && (g.smoke = (g.smoke || 0) - dt) < 0) { g.smoke = 0.22; const [x, z] = toWorld(g.camp, -1.4, -1.3), w = c.wind; c.fx?.soft?.add(x, F.pos.y + 0.3, z, Math.cos(w.dir) * w.speed * 0.1, 2.4, Math.sin(w.dir) * w.speed * 0.1, 6.5, 0.55, 0.7, 0, 0.13, 0.12, 0.12, d > 26 ? 0.8 : 0.14, 0, 0.03); }
      }
      if (!F.root.visible && g.at !== 'haus') continue;
      if (g.state === GEFANGEN) { F.def.brokenUntil = F.t + 1; F.live(dt, null, null, 0); F.heading = g.camp.heading; } // erschöpft am Pfahl
      else if (g.at === 'haus') this.dwell(g, dt, d, night); else { F.def.brokenUntil = -99; F.live(dt, null, d < 9 ? p : null, 0); }
      if (F.root.visible) F._animate(dt);
    }
  }
  dwell(g, dt, d, night) { // Alltag: tagsüber vor dem Haus unterwegs, nachts drinnen
    const F = g.fig, h = g.home; F.def.brokenUntil = -99; if (night && g.inside) return; if (!night && g.inside) { g.inside = false; g.goal = null; const [x, z] = toWorld(h, ...DOOR); F.put(x, z, h.heading); }
    if (!night && d < 3.2) { g.goal = null; g.pause = 2; F.live(dt, null, this.ctx.player.pos, 0); return; }
    if ((g.pause -= dt) > 0) { F.live(dt, null, null, 0); return; }
    if (night) { const [lx, lz] = [0, -6.4], [x, z] = toWorld(h, lx, lz); if (g.goal !== 'tür' && F.live(dt, [x, z], null, D.tempo)) g.goal = 'tür'; else if (g.goal === 'tür' && F.live(dt, toWorld(h, ...DOOR), null, D.tempo)) { g.inside = true; g.goal = null; } if (F.stuck > 2 || (g.late = (g.late || 0) + dt) > 40) { g.inside = true; g.goal = null; g.late = 0; } return; }
    g.late = 0; if (!Array.isArray(g.goal)) { g.spot = (g.spot + 1 + g.nr) % YARD.length; g.goal = toWorld(h, ...YARD[g.spot]); }
    const far = Math.hypot(g.goal[0] - F.pos.x, g.goal[1] - F.pos.z) > 7; if (F.live(dt, g.goal, null, far ? D.eile : D.tempo) || F.stuck > 1.5) { g.goal = null; g.pause = 4 + (g.spot * 2.3 + g.nr * 1.7) % 6; F.stuck = 0; }
  }
  drawMap(cv) { // Rauchzeichen gefundener Lager
    const g2 = cv.getContext('2d'), S = Math.min(cv.width, cv.height), h = this.ctx.world.half, u = S / 700; for (const g of this.list) if (g.state === GEFANGEN && (g.found || this.ctx.explore?.all)) { g2.save(); g2.translate((cv.width - S) / 2 + (g.camp.x + h) / (2 * h) * S, (cv.height - S) / 2 + (g.camp.z + h) / (2 * h) * S); g2.scale(u, u); g2.beginPath(); g2.arc(0, 0, 9, 0, 7); g2.lineWidth = 4.5; g2.strokeStyle = '#fff6dc'; g2.stroke(); g2.fillStyle = '#b3561e'; g2.fill(); g2.lineWidth = 1.5; g2.strokeStyle = '#2a2018'; g2.stroke(); g2.fillStyle = '#fff6dc'; g2.font = '700 14px "Segoe UI", sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('!', 0, 0.5); g2.restore(); }
  }
  save() { const l = []; for (const g of this.list) l[g.nr] = [g.state, g.found ? 1 : 0]; return { l: [...l].map(x => x || 0), tip: this.tip < 0 ? 1 : 0 }; }
  load(s) { if (!Array.isArray(s?.l) || this.t - this.sentAt < 3) return; for (const g of this.list) { const n = s.l[g.nr]?.[0]; if (n === GEFANGEN || n === WARTET || n === ZUHAUSE) g.state = n; } } // Stand des Gastgebers; eigene Taten der letzten Sekunden sind dort vielleicht noch nicht angekommen
}
