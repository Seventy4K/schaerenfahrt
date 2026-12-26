// Zusammen spielen: Jeder rechnet seine Figur, sein Boot und die Gegner, die er geweckt hat. Welt, Zeit und Wetter gibt der Gastgeber vor.
import * as THREE from 'three';
import data from '../data/coop.json';
import { openRoom } from '../net/room.js';
import { unpackGear, weaponStats } from '../core/gear.js';
import { Track, angleTo, cleanName, nums, round, wins } from '../net/wire.js';
import { clamp, lerp } from '../core/noise.js';
import { FIELDS, packStyle, styleKey, unpackStyle } from '../core/shipstyle.js';
import { shipOf } from '../core/ships.js';
import { Player } from './player.js'; import { BoatView } from './boatView.js';
/* global __BUILD__ */
const MODES = ['land', 'schwimmen', 'boot', 'tot', 'gast'], STATES = ['wandern', 'heimkehr', 'bemerkt', 'taumeln', 'verfolgen', 'umkreisen', 'anlauf', 'angriff', 'tot'], TYPES = ['wurzling', 'dornspucker', 'klippenkrabbe', 'fahlwolf', 'felsling', 'urwurz', 'ankertoter'], WEATHER = ['auto', 'flaute', 'brise', 'regen', 'sturm', 'unwetter', 'klar'];
const MINE = 32, /* ab 26: Platz an Bord, siehe aboard.js row() */ BOAT = 26, /* zuletzt: Schiffstyp */ FOE = 16, WORLD = 11, now = () => performance.now(), ago = (t, x) => round(Math.min(99, t - x));

const byId = (list, id, key) => { const a = list[id]; return a && a[key] === id ? a : list.find(o => o[key] === id); }; // Kennung ist meist der Listenplatz, im Außenring nicht

function nameTag(name, color) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = 96; g.font = '600 54px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 11; g.strokeStyle = '#0b1a1fcc'; g.strokeText(name, 256, 48); g.fillStyle = color; g.fillText(name, 256, 48);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 19; return s;
}

// Figur eines Mitspielers: gleiche Gestalt und Bewegung wie die eigene, gesteuert von den empfangenen Ständen
class Figure extends Player {
  constructor(ctx, look) { super(ctx, look); this.ages = []; this.gearCode = -1; }
  get wp() { if (this.wpCode !== this.gearCode) { const g = unpackGear(Math.max(0, this.wpCode = this.gearCode)); this.wpStats = weaponStats(g.kind, g.tier); } return this.wpStats ||= weaponStats('axt', 1); } // Waffe des Mitspielers, nicht die eigene
  _sfx(n, o) { this.ctx.audio?.play(n, { pos: this.pos, ...o }); }
  damage() { return null; } // darüber entscheidet nur sein eigener Rechner
  show(dt, A, B, k) {
    this.t += dt; const t = this.t, L = i => lerp(A[i], B[i], k), mode = MODES[A[0]] || 'land', jump = Math.hypot(B[1] - A[1], B[3] - A[3]) > 12, f = A[11];
    if (mode !== this.mode) { if (mode === 'boot') this.board(); else { if (this.mode === 'boot') this._detach(); this.mode = mode; if (mode !== 'tot') this.gear(mode === 'land'); } if (mode === 'land') this.deadT = -9; }
    if (mode === 'boot') { this._boat(); this.ride = this.deck = null; } else if (this.ctx.aboard?.show(this, mode, A.slice(26), B.slice(26), k)) this.vel.set(L(6), L(7), L(8)); else { if (jump) { this.pos.set(B[1], B[2], B[3]); this.inertia?.reset(); } else this.pos.set(L(1), L(2), L(3)); if (mode === 'gast') this.m.root.position.copy(this.pos); this.heading = angleTo(A[4], B[4], k); this.vel.set(L(6), L(7), L(8)); }
    this.yaw = angleTo(A[5], B[5], k); this.speed = mode === 'boot' || mode === 'gast' ? 0 : L(9); this.leaning = !!(f & 32); this.bailing = !!(f & 64); this.turn = L(10); this.grounded = !!(f & 1); this.sprinting = !!(f & 2); this.def.guard.up = !!(f & 4); this.def.brokenUntil = f & 8 ? t + 0.1 : -99;
    this.roll = A[12] >= 0 ? { t: B[12] >= A[12] ? L(12) : A[12], x: A[13], z: A[14], step: !!(f & 16) } : null;
    if (A[15] >= 0) { const i = clamp(A[16] | 0, 0, 2); if (!this.atk || this.atk.i !== i || A[15] < this.atk.t - 0.2) { this.atk = { i, t: 0 }; this._sfx('schwung'); } this.atk.t = B[15] >= A[15] && B[16] === A[16] ? L(15) : A[15]; } else this.atk = null;
    ['guardT', 'parryT', 'hurtT', 'eatT', 'deadT'].forEach((n, j) => { const a = A[17 + j], old = this.ages[j] ?? 99; this[n] = t - a; if (a < old - 0.15 && a < 0.4) { if (n === 'parryT') { this._sfx('parry'); this.ctx.fx?.sparks({ x: this.pos.x - Math.sin(this.heading) * 0.5, y: this.pos.y + 1.25, z: this.pos.z - Math.cos(this.heading) * 0.5 }, { n: 14 }); } else this._sfx({ guardT: 'block', hurtT: 'verletzt', eatT: 'beere', deadT: 'tot' }[n], { vol: 0.7 }); } this.ages[j] = a; });
    if (B[25] !== this.gearCode) { this.gearCode = B[25]; this.ctx.dressGear?.(this.m, B[25]); } this.hp = B[22]; this.maxHp = Math.max(1, B[23]); if (mode === 'schwimmen') this.strokeS = ((this.strokeS || 0) + dt * (0.55 + this.speed * 0.3)) % 1;
    this._animate(dt);
  }
}

class Mate {
  constructor(id, name, seat) { this.id = id; this.name = name; this.seat = seat; this.look = data.looks[seat]; this.track = new Track(data.delay); this.foes = new Map(); this.heard = now(); this.away = false; this.ctx = null; this.fig = null; this.view = null; }
  get present() { return !!this.fig && !this.away; }
  build(ctx) {
    this.ctx = ctx; const own = this.own = Object.create(ctx); own.input = null; own.renderer = null; own.debug = {};
    own.boat = { ship: 0, d: shipOf(0), style: this.style, pos: [0, -50, 0], q: [0, 0, 0, 1], vel: [0, 0, 0], boom: 0, rudder: 0, stage: 0, row: 0, steer: 0, crew: false, capsized: false, moored: null, tel: { speed: 0, side: 0, drive: 0, alpha: 0, aw: 0, awa: 0, heel: 0, wind: [0, 0], grounded: false, forces: [] }, heading() { const [x, y, z, w] = this.q; return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); } };
    this.view = own.boatView = new BoatView(own); this.fig = new Figure(own, this.look); this.tag = nameTag(this.name, this.look.farbe); ctx.scene.add(this.tag);
  }
  setShip(nr) { const b = this.own.boat; if (b.ship === nr) return; b.d = shipOf(nr); b.ship = b.d.nr; const f = this.fig; if (f.mode === 'boot') { f._detach(); f.mode = ''; f.gear(true); } this.view.dispose(); this.view = this.own.boatView = new BoatView(this.own); } // die Figur steigt beim nächsten Bild wieder ein
  dress(a) { const s = unpackStyle(a), k = styleKey(s); if (k === this.styleKey) return; this.styleKey = k; this.style = s; if (this.own) this.own.boat.style = s; } // Aussehen seines Schiffs
  drop() { // räumt alles aus der Szene
    if (!this.ctx) return; const S = this.ctx.scene; for (const o of [this.fig.m.root, this.fig.trail.mesh, this.tag, this.view.group, this.view.spray]) { o.removeFromParent(); o.traverse(q => { q.geometry?.dispose?.(); for (const m of [].concat(q.material || [])) { m.map?.dispose?.(); m.dispose?.(); } }); } S.updateMatrixWorld?.(); this.ctx = this.fig = this.view = null;
  }
  update(dt, ctx) {
    const s = this.track.sample(now()); if (!s) return; if (this.ctx !== ctx) { this.drop(); this.build(ctx); } const [a, b, k] = s, A = a.b, B = b.b; this.setShip(shipOf(B[25]).nr); const o = this.own.boat, L = i => lerp(A[i], B[i], k);
    const far = Math.hypot(B[0] - A[0], B[2] - A[2]) > 12, kk = far ? 1 : k; for (let i = 0; i < 3; i++) o.pos[i] = lerp(A[i], B[i], kk); const sg = A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { o.q[i] = lerp(A[3 + i], B[3 + i] * sg, kk); l += o.q[i] ** 2; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) o.q[i] /= l;
    o.boom = Math.abs(B[7] - A[7]) > 2 ? B[7] : L(7); o.rudder = L(8); o.stage = clamp(A[9] | 0, 0, 2); o.row = clamp(A[10] | 0, -1, 1); o.steer = A[11]; o.crew = !!A[12]; o.capsized = !!A[13]; const p = ctx.world.pier; o.moored = A[14] && p && Math.hypot(o.pos[0] - p.x1, o.pos[2] - p.z1) < 14 ? {} : null; const t = o.tel; t.speed = L(15); t.side = L(16); t.drive = L(17); t.alpha = A[18]; t.aw = L(19); t.awa = A[20]; t.wind = [A[21], A[22]]; t.grounded = !!A[23]; t.heel = L(24);
    this.view.update(dt); this.now = [a.p, b.p, k];
  }
  updateFigure(dt, ctx) { // erst wenn alle Boote stehen, denn die Figur kann auf einem fremden sein
    if (!this.now || !this.fig) return; this.fig.show(dt, ...this.now);
    const c = ctx.camera.position, P = this.fig.pos, d = Math.hypot(P.x - c.x, P.y - c.y, P.z - c.z), z = clamp(d * 0.12, 1.7, 34), me = ctx.player.pos; this.tag.position.set(P.x, P.y + (this.fig.mode === 'boot' || this.fig.mode === 'gast' ? 1.75 : 2.1) + z * 0.1, P.z); this.tag.scale.set(z, z * 96 / 512, 1); this.tag.material.opacity = this.away ? 0.4 : 1; this.dist = Math.hypot(P.x - me.x, P.z - me.z);
  }
}

// host: Verbindung zum Spiel (main.js): ctx(), join(welcome), fire(x, z), toast(text, s), changed()
export class Coop {
  constructor(host) { this.host = host; this.room = null; this.role = null; this.code = ''; this.name = 'Wanderer'; this.mates = new Map(); this.quiet = false; this.fires = []; this.sentAt = 0; this.worldAt = 0; this.atkN = 0; this.tick = 0; this.skew = 0; this.seat = 0; this.note = ''; this.ready = false; setInterval(() => { if (this.room && now() - this.sentAt > 900) this.send({ t: 'fern' }); }, 1000); }
  get look() { return data.looks[this.on ? this.seat : 0]; } // Platz 0 ist der Gastgeber, alle sehen denselben Platz und damit dieselbe Gestalt
  get on() { return !!this.room; } get guest() { return this.role === 'guest'; } get linked() { return this.on && (this.role === 'host' || this.ready); }
  get list() { return [...this.mates.values()]; }
  get status() { // eine Zeile fürs Menü
    if (this.note) return this.note; const n = this.list.map(m => m.name).join(', '), t = this.room?.trouble; if (n) return `Verbunden mit ${n}.`;
    return { busy: 'Verbindung wird aufgebaut …', broker: 'Der Vermittler ist gerade nicht erreichbar. Neuer Versuch läuft.', taken: 'Dieser Code ist noch belegt. Neuer Versuch läuft.', absent: 'Unter diesem Code ist noch niemand da. Es wird weiter gesucht.', blocked: 'Eine direkte Verbindung klappt in diesen Netzen gerade nicht. Neuer Versuch läuft.' }[t] || (this.guest ? 'Der Gastgeber wird gesucht …' : 'Bereit. Schick deinen Mitspielern den Code.');
  }
  open(role, code, name) {
    this.leave(); this.role = role; this.code = code; this.name = cleanName(name); this.note = ''; this.ready = false; this.fires = [];
    this.room = openRoom(role, `schaerenfahrt-koop-${code}`, data.maxPlayers, { open: id => this.opened(id), close: id => this.gone(id), message: (id, m) => this.heard(id, m) }); if (role === 'host') this.bind(this.host.ctx()); this.host.changed();
  }
  leave() { if (!this.room) return; const r = this.room; this.room = null; r.leave(); for (const m of this.list) this.remove(m, false); this.role = null; this.ready = false; const c = this.host.ctx(); if (c) { c.otherBoats = []; c.enemies.net = null; } this.host.changed(); }
  send(m, o) { this.room?.send(m, o); }
  op(k, a) { if (this.linked && !this.quiet) this.send({ t: 'tat', k, a }); } // etwas, das die Welt für alle ändert

  opened(id) { if (this.guest) this.send({ t: 'hallo', v: __BUILD__, name: this.name }); this.host.changed(); }
  gone(id) { if (this.guest) { this.ready = false; for (const m of this.list) this.remove(m); } else { const m = this.mates.get(id); if (m) { this.remove(m); this.send({ t: 'weg', id }); } } this.host.changed(); }
  freeSeat() { for (let i = 1; i < data.looks.length; i++) if (!this.list.some(m => m.seat === i)) return i; return 1; }
  add(id, name, seat) { const old = this.mates.get(id); if (old) return old; const m = new Mate(id, cleanName(name), data.looks[seat] ? seat : 1); this.mates.set(id, m); this.host.toast(`${m.name} ist dabei.`); this.host.changed(); return m; }
  remove(m, say = true) { this.release(m); m.drop(); this.mates.delete(m.id); if (say) this.host.toast(`${m.name} ist nicht mehr da.`); this.host.changed(); }

  heard(from, m) {
    const host = this.role === 'host';
    if (m.t === 'voll' && !host) { this.leave(); this.note = 'Dieses Spiel ist schon voll.'; return this.host.changed(); }
    if (host && m.t === 'hallo') {
      if (m.v !== __BUILD__) return this.send({ t: 'version', v: __BUILD__ }, { to: from }); const seat = this.mates.get(from)?.seat ?? this.freeSeat(); const c = this.host.ctx(), p = c.player, T = c.terrain, gone = T.objs.filter(o => o.gone).map(o => o.id);
      this.send({ t: 'welt', seed: c.world.seed, seat, w: this.worldRow(c), x: this.extras(c), at: [p.pos.x, p.pos.z, p.mode === 'boot' || p.mode === 'gast' || p.deck ? 1 : 0], runes: T.runes.map(r => r.active ? 1 : 0), home: c.home.home ? [c.home.home.x, c.home.home.z, c.home.home.heading, c.home.home.site] : null, fires: this.fires, dead: c.enemies.spawns.filter(s => s.dead).map(s => s.i), mates: [[this.room.id, this.name, 0], ...this.list.filter(x => x.id !== from).map(x => [x.id, x.name, x.seat])] }, { to: from });
      for (let i = 0; i < gone.length; i += 1500) this.send({ t: 'kahl', a: gone.slice(i, i + 1500) }, { to: from }); this.add(from, m.name, seat); return this.send({ t: 'neu', id: from, name: cleanName(m.name), seat }, { except: from });
    }
    if (host) { if (!this.mates.has(from) || !['s', 'tat', 'fern'].includes(m.t)) return; m.f = from; this.send(m, { except: from, loose: m.t === 's' }); }
    else if (m.t === 'version') {
      const code = this.code; this.leave(); this.note = 'Der Gastgeber spielt eine andere Version. Sie wird geladen …'; this.host.changed();
      return void Promise.resolve(this.host.version?.(String(m.v || ''), code)).then(ok => { if (!ok && !this.on) { this.note = 'Ihr habt verschiedene Fassungen des Spiels. Bitte ladet beide die Seite neu.'; this.host.changed(); } });
    }
    else if (m.t === 'welt') return this.welcome(m); else if (m.t === 'neu') return void this.add(String(m.id), m.name, m.seat);
    else if (m.t === 'weg') { const x = this.mates.get(m.id); return x && this.remove(x); }
    else if (m.t === 'kahl') return this.early ? void this.early.push(m) : this.bare(m.a);
    const mate = this.mates.get(host ? from : m.f || from); if (!mate) return; if (m.t === 'fern') { mate.heard = now(); if (!mate.away) { mate.away = true; this.release(mate); this.host.changed(); } return; }
    if (this.early) { if (m.t === 'tat') this.early.push(m); return; }
    if (m.t === 's') return this.state(mate, m); if (m.t === 'tat') this.act(mate, m.k, m.a);
  }
  // Gast: gleiche Welt erzeugen, dann den Stand des Gastgebers übernehmen
  async welcome(m) {
    if (typeof m.seed !== 'string' || !nums(m.w, WORLD) || !nums(m.at, 3)) return; const first = !this.ready; this.early = []; this.seat = data.looks[m.seat] ? m.seat : 1; const room = this.room; await this.host.join(m.seed.slice(0, 40)); if (this.room !== room) { this.early = null; return; }
    const c = this.host.ctx(); this.bind(c); this.quiet = true; this.world(c, m.w, true); this.takeExtras(c, m.x); c.wandel?.catchUp(); /* Außenring erst auf die Zeit des Gastgebers bringen, dann Gefällte und Besiegte abhaken */ (m.runes || []).forEach((on, i) => on && c.terrain.runes[i] && c.terrain.take({ kind: 'rune', index: i })); for (const i of m.dead || []) this.kill(i);
    this.quiet = false; this.house(m.home); for (const f of m.fires || []) this.fire(f); for (const x of m.mates || []) if (Array.isArray(x)) this.add(String(x[0]), x[1], x[2]);
    this.ready = true; const early = this.early; this.early = null; if (first) this.host.place(m.at[0], m.at[1], !!m.at[2]); for (const e of early) e.t === 'kahl' ? this.bare(e.a) : this.heard(this.room.id, e); this.host.changed();
  }
  bare(a) { const T = this.host.ctx().terrain; for (const i of Array.isArray(a) ? a : []) { const o = byId(T.objs, i, 'id'); if (o && !o.gone) T.remove(o); } }
  house(a) { const c = this.host.ctx(), h = c.home.home; if (!nums(a, 4) || (h && h.x === a[0] && h.z === a[1] && h.heading === a[2])) return; this.quiet = true; c.home.settle(a[0], a[1], a[2], c.home.sites[a[3]] ? a[3] : -1); this.quiet = false; }
  fire(a) { if (!nums(a, 2)) return; this.keepFire(a); this.host.fire(a[0], a[1]); }
  keepFire(a) { this.fires.push(a); if (this.fires.length > 3) this.fires.shift(); }
  kill(i) { const E = this.host.ctx().enemies, s = byId(E.spawns, i, 'i'); if (s) s.dead = true; const e = E.list.find(e => e.nid === i); if (e && !e.dead) e.die({ x: 0, z: 0 }); }

  // Haken in einer frisch gebauten Welt: Was hier passiert, erfahren die anderen
  bind(c) {
    if (!c || c.coopBound) { if (c) c.enemies.net = this; return; } c.coopBound = true; c.coop = this; c.enemies.net = this; const T = c.terrain, fell = T.fell.bind(T), H = c.home, settle = H.settle.bind(H), rest = H.rest.bind(H);
    T.fell = (o, dx, dz) => { fell(o, dx, dz); this.op('baum', [o.id, round(dx), round(dz)]); }; H.settle = (...a) => { settle(...a); this.op('haus', [a[0], a[1], a[2], a[3] ?? -1]); }; H.rest = () => { const d = c.day; rest(); if (c.day !== d) this.op('tag', [c.day]); };
  }
  act(mate, k, a) {
    const c = this.host.ctx(), E = c.enemies, by = n => E.list.find(e => e.nid === n && !e.dead);
    if (k === 'rune' && nums(a, 1)) { const r = c.terrain.runes[a[0]]; if (r && !r.active) { c.terrain.take({ kind: 'rune', index: a[0] }); this.host.rune(a[0], mate.name); } }
    else if (k === 'baum' && nums(a, 3)) { const o = byId(c.terrain.objs, a[0], 'id'); if (o && !o.gone && o.type !== 'fels') { this.quiet = true; c.terrain.fell(o, a[1], a[2]); this.quiet = false; c.audio?.play('baum', { pos: { x: o.x, y: o.y, z: o.z } }); } }
    else if (k === 'feuer') this.fire(a); else if (k === 'haus') { this.house(a); this.host.toast(`${mate.name} hat das Haus gesetzt. Es gehört euch allen.`); } else if (k === 'tag' && nums(a, 1)) { if (!this.guest) c.day = clamp(a[0], 0, 0.999); }
    else if (k === 'aus' && nums(a, 1)) this.kill(a[0]);
    else if (k === 'see') { if (!this.guest) c.seaMonsters?.act?.(a, mate); } // Treffer eines Gasts auf ein Wasserwesen
    else if (k === 'crew') { if (Array.isArray(a) && a.length < 12 && a.every(Number.isFinite) && this.aboardOf(c.player, this.seat) === a[0]) c.onCrew?.(a.slice(1), mate); }
    else if (k === 'boss' && nums(a, 2)) c.boss?.act(a, mate.name);
    else if (k === 'volk' && nums(a, 2)) c.folk?.act(a, mate.name);
    else if (k === 'takt' && nums(a, 5)) c.shanty?.heard(mate, a);
    else if (k === 'schlag' && nums(a, 7)) { const e = by(a[0]); if (e && !e.far) e.takeHit({ damage: clamp(a[1], 0, 200), posture: clamp(a[2], 0, 200), ambush: clamp(a[3], 1, 5), bonus: clamp(a[4], 1, 5), dir: { x: a[5], z: a[6] }, by: mate.fig || undefined }); }
    else if (k === 'parade' && nums(a, 3)) { const e = by(a[0]); if (e && !e.far) e.parried({ foeStagger: !!a[1], foePosture: clamp(a[2], 0, 200) }); }
    else if (k === 'schuss' && nums(a, 8)) { const e = by(a[0]), A = e?.d.attacks[a[7]], s = E.shots.find(s => !s.on); if (A && s) { s.m.position.set(a[1], a[2], a[3]); s.dir.set(a[4], a[5], a[6]).normalize(); E.launch(s, e, A); } }
  }
  // Nachricht an alle auf demselben Boot, kommt dort bei ctx.onCrew(zahlen, mitspieler) an
  crew(a) { const n = this.aboardOf(this.host.ctx().player, this.seat); if (n !== null) this.op('crew', [n, ...a]); }
  aboardOf(p, seat) { return p.mode === 'boot' ? seat : p.mode === 'gast' ? p.ride?.nr ?? null : p.mode === 'land' ? p.deck?.nr ?? null : null; }
  // Rückrufe aus enemies.js
  hit(e, h) { this.op('schlag', [e.nid, h.damage, h.posture || 0, h.ambush || 1, h.bonus || 1, h.dir?.x || 0, h.dir?.z || 0].map(v => round(v, 1000))); }
  parried(e, r) { this.op('parade', [e.nid, r.foeStagger ? 1 : 0, r.foePosture || 0]); }
  shot(e, s, i) { const p = s.m.position, d = s.dir; this.op('schuss', [e.nid, p.x, p.y, p.z, d.x, d.y, d.z, i].map(v => round(v, 1000))); }
  claimed(i) { for (const m of this.mates.values()) if (!m.away && m.foes.has(i)) return true; return false; }
  figures() { return this.list.filter(m => m.present).map(m => m.fig); }
  nearest(p, d) { for (const m of this.mates.values()) if (m.present) d = Math.min(d, Math.hypot(p.x - m.fig.pos.x, p.z - m.fig.pos.z)); return d; }

  state(mate, m) {
    const p = nums(m.p, MINE), b = nums(m.b, BOAT), c = this.host.ctx(); if (!p || !b || !Number.isFinite(m.c)) return; mate.heard = now(); if (mate.away) { mate.away = false; this.host.changed(); } mate.track.push(m.c, { p, b }, now()); if (nums(m.o, FIELDS.length)) mate.dress(m.o);
    if (this.guest && mate.id === this.host1 && nums(m.w, WORLD)) this.world(c, m.w); if (this.guest && c && mate.id === this.host1 && m.x) this.takeExtras(c, m.x); if (!c || !Array.isArray(m.e)) return;
    const E = c.enemies, P = c.player.pos, seen = new Map(); E.net = this;
    for (const r of m.e.slice(0, 80)) {
      if (!nums(r, FOE)) continue; const [id, type, x, z, h, st, hp, posture, atk, atkT, atkN, vx, vz, hx, hz, extra] = r, state = STATES[st] || 'wandern', spawn = byId(E.spawns, id, 'i'); seen.set(id, 1); let e = E.list.find(e => e.nid === id);
      if (state === 'tot') { if (spawn) spawn.dead = true; if (!e) continue; } else if (spawn?.dead) { this.op('aus', [id]); continue; }
      if (e && !e.far && !e.dead) { if (!wins(mate.id, this.room.id)) continue; e.far = mate.id; e.attack = e.atkN = null; } if (e?.far && e.far !== mate.id) { if (!wins(mate.id, e.far)) continue; e.far = mate.id; e.atkN = null; } // jeder Besitzer zählt seine Angriffe selbst
      if (!e) { if (Math.hypot(x - P.x, z - P.z) > 118) continue; e = E.spawn(x, z, TYPES[type]); e.nid = id; e.far = mate.id; e.home = { x: hx, z: hz }; if (spawn) { e.src = spawn; spawn.live = true; } }
      if (!e.dead) e.net = { x, z, heading: h, state, hp, posture, atk, atkT, atkN, vx, vz, extra, age: 0, fresh: true };
    }
    mate.foes = seen; for (const e of E.list) if (e.far === mate.id && !e.dead && !seen.has(e.nid)) this.adopt(e);
  }
  adopt(e) { e.far = null; e.net = null; e.attack = null; e.pause = 1; e.set(e.aware ? 'verfolgen' : 'wandern'); }
  release(m) { m.foes = new Map(); const E = this.host.ctx()?.enemies; if (E) for (const e of E.list) if (e.far === m.id && !e.dead) this.adopt(e); }

  worldRow(c) { const w = c.wind; return [round(c.time, 1000), round(c.day, 1e5), Math.max(0, WEATHER.indexOf(w.mode)), w.manualDir ?? 99, w.speed, w.dir, w.sea, w.seaDir, w.gx, w.gz, w.gustAmp].map(v => round(v || 0, 1e5)); }
  extras(c) { const x = {}; if (c.wind.save) x.wind = c.wind.save(); if (c.storm?.save) x.sturm = c.storm.save(); if (c.wandel) x.wandel = c.wandel.save(); if (c.boss) x.boss = c.boss.save(); if (c.folk) x.volk = c.folk.save(); if (c.seaMonsters?.snapshot) x.see = c.seaMonsters.snapshot(); return x; } // Zustand anderer Systeme, den der Gastgeber vorgibt
  takeExtras(c, x) { if (!x || typeof x !== 'object') return; if (x.wind) c.wind.load?.(x.wind); if (x.sturm) c.storm?.load?.(x.sturm); if (x.wandel) c.wandel?.load(x.wandel); if (x.boss) c.boss?.load(x.boss); if (x.volk) c.folk?.load(x.volk); if (x.see) c.seaMonsters?.apply?.(x.see); }
  world(c, r, hard) {
    const w = c.wind, d = r[0] - c.time; if (hard || Math.abs(d) > 2) { c.time = r[0]; this.skew = 0; } else this.skew = d; c.day = clamp(r[1], 0, 0.99999); if (w.load) return; w.mode = WEATHER[r[2]] || 'auto'; w.manualDir = r[3] === 99 ? null : r[3]; [w.speed, w.dir, w.sea, w.seaDir, w.gx, w.gz, w.gustAmp] = r.slice(4); if (hard) c.ocean.setSea(w.sea, Math.cos(w.seaDir), Math.sin(w.seaDir));
  }
  get host1() { return `schaerenfahrt-koop-${this.code}`; }

  // Einmal je Bild, vor Figur und Gegnern
  update(real, dt) {
    if (!this.linked) return; const c = this.host.ctx(), t = now(); this.bind(c); if (this.skew) { const s = this.skew * Math.min(1, dt * 2); c.time += s; this.skew -= s; }
    for (const m of this.list) { if (!m.away && t - m.heard > data.awayAfter) { m.away = true; this.release(m); this.host.changed(); } m.update(dt, c); } for (const m of this.list) m.updateFigure(dt, c); c.aboard?.crew();
    c.otherBoats = this.list.filter(m => m.view).map(m => m.view); const b = c.boat; // Boote schieben sich auseinander
    if (!c.cave?.on) for (const m of this.list) if (m.view) { const o = m.own.boat.pos, x = b.pos[0] - o[0], z = b.pos[2] - o[2], d = Math.hypot(x, z), D = (b.d.length + m.own.boat.d.length) * 0.35; if (d < D && d > 0.01) { const k = (D - d) * 2.2 * dt / d; b.vel[0] += x * k; b.vel[2] += z * k; } }
    if (t - this.sentAt >= data.sendEvery) { this.sentAt = t; this.sendState(c, t); }
  }
  sendState(c, t) {
    const p = c.player, v = p.vel, low = c.cave?.on ? c.cave : null, P = low ? { x: low.lair.x, y: -30, z: low.lair.z } : p.pos, b = low ? low.real.boat : c.boat, l = b.tel, G = p.def, k = p.t, flags = (p.grounded ? 1 : 0) | (p.sprinting ? 2 : 0) | (G.guard.up ? 4 : 0) | (G.broken(k) ? 8 : 0) | (p.roll?.step ? 16 : 0) | (p.leaning ? 32 : 0) | (p.bailing ? 64 : 0);
    const row = [MODES.indexOf(low ? 'schwimmen' : p.mode), P.x, P.y + (p.smoothY || 0), P.z, p.heading, p.yaw, v.x, v.y, v.z, p.speed || 0, p.turn || 0, flags, p.roll ? p.roll.t : -1, p.roll?.x || 0, p.roll?.z || 0, p.atk ? p.atk.t : -1, p.atk?.i || 0, ago(k, p.guardT), ago(k, p.parryT), ago(k, p.hurtT), ago(k, p.eatT), ago(k, p.deadT), p.hp, p.maxHp, p.stamina, this.gearCode(c), ...(c.aboard ? c.aboard.row(p) : [-1, 0, 0, 0, 0, 0])].map(x => round(x, 1000));
    const boat = [...b.pos, ...b.q.map(x => round(x, 1e4)), b.boom, b.rudder, b.stage, b.pull, b.steer, b.crew && p.mode === 'boot' ? 1 : 0, b.capsized || b.sunk ? 1 : 0, b.moored ? 1 : 0, l.speed, l.side, l.drive, l.alpha, l.aw, l.awa, l.wind?.[0] || 0, l.wind?.[1] || 0, l.grounded ? 1 : 0, l.heel || 0, b.ship].map((x, i) => i > 2 && i < 7 ? x : round(x, 1000));
    const foes = c.enemies.list.filter(e => !e.far).map(e => { const a = e.state === 'angriff' ? e.attack : null; if (a && !a.n) a.n = ++this.atkN; e.nid ??= e.src ? e.src.i : 2e9 + Math.floor(Math.random() * 1e9); return [e.nid, Math.max(0, TYPES.indexOf(e.type ?? (e.ranged ? 'dornspucker' : 'wurzling'))), e.pos.x, e.pos.z, e.heading, STATES.indexOf(e.state), e.foe.hp, e.foe.posture.value, a ? e.d.attacks.indexOf(a.a) : -1, a ? a.t : 0, a ? a.n : 0, e.vel.x, e.vel.z, e.home.x, e.home.z, e.extra || 0].map(x => round(x)); });
    const m = { t: 's', c: Math.round(t), p: row, b: boat, e: foes }; if (t - (this.styleAt || 0) > data.worldEvery || b.style !== this.styleSent) { this.styleAt = t; this.styleSent = b.style; m.o = packStyle(b.style); } if (!this.guest && t - this.worldAt > data.worldEvery) { this.worldAt = t; m.w = this.worldRow(c); m.x = this.extras(c); } else if (!this.guest && c.seaMonsters?.snapshot && ++this.tick % 3 === 0) m.x = { see: c.seaMonsters.snapshot() }; this.send(m, { loose: true });
  }
  gearCode(c) { return c.loot?.code ?? 0; } // Waffe und Schild als eine Zahl
  drawMap(cv) { // Mitspieler auf der Seekarte
    const c = this.host.ctx(), g = cv.getContext('2d'), S = Math.min(cv.width, cv.height), h = c.world.half, u = S / 700; for (const m of this.list) if (m.fig) { const P = m.fig.pos; g.save(); g.translate((cv.width - S) / 2 + (P.x + h) / (2 * h) * S, (cv.height - S) / 2 + (P.z + h) / (2 * h) * S); g.scale(u, u); g.beginPath(); g.arc(0, 0, 6, 0, 7); g.lineWidth = 4.5; g.strokeStyle = '#fff6dc'; g.stroke(); g.fillStyle = m.look.farbe; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#2a2018'; g.stroke(); g.font = '600 15px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#fff6dc'; g.strokeText(m.name, 0, -12); g.fillStyle = '#2a2018'; g.fillText(m.name, 0, -12); g.restore(); }
  }
}
