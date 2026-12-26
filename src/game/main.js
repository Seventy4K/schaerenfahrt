// Zusammenbau: Zustand, Eingaben, Ablauf pro Bild, Menü und Dev-Panel.
import * as THREE from 'three';
import { fitUi, view } from './ui.js'; import { lockZoom } from './zoom.js'; import { Touch } from './touch.js';
import { generateWorld } from '../core/worldgen.js'; import { Ocean } from '../core/ocean.js'; import { Wind } from '../core/wind.js'; import { Boat } from '../core/boat.js';
import { Terrain, drawMap } from './terrain.js'; import { Water } from './water.js'; import { BoatView } from './boatView.js'; import { Sky } from './sky.js';
import { Aboard } from './aboard.js'; import { Player } from './player.js'; import { Enemies } from './enemies.js'; import './foes.js'; import { Fx } from './fx.js'; import { Audio } from './audio.js';
import { SeaLayout } from '../core/sealife.js'; import { SeaLife } from './seaLife.js'; import { Vorrat } from './proviant.js';
import { Homestead } from './homestead.js'; import { Lebensraum } from './biomes.js'; import { Explore } from './explore.js'; import exploreData from '../data/explore.json'; import U from '../data/ui.json';
import { Coop } from './coop.js'; import { codeFromHash, linkFor, newCode, readCode } from '../net/wire.js';
import { Loot } from './weapons.js'; import { StyleYard } from './styleYard.js';
import { Shipyard, berth } from './shipyard.js'; import { shipOf } from '../core/ships.js';
import { Boss } from './boss.js';
import { Folk } from './folk.js';
import { Shanty } from './shanty.js';
import { sight } from './haze.js'; import { Storm } from './storm.js'; import { Wandel } from './wandelsturm.js';
import { SeaBeasts, beastButtons } from './seaMonsters.js'; import { Abstieg } from './abstieg.js';
import { session, version } from './version.js'; import { Dev } from './dev.js'; import { Melden } from './melden.js';
import { drawCompass, drawSail, telemetry, drawPolar, windName } from './hud.js';
const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), KEY = 'schaerenfahrt-1', LOOK = 0.0018; // LOOK: Drehung in rad je Mauspixel bei Regler 1
const disk = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, store = disk(), SLOTS = ['save', 'coop'], SAVE = 3; // SAVE: Fassung des Spielstands. Nur erhöhen, wenn alte Stände umgerechnet werden: Wer weiterspielt, darf nichts verlieren
const persist = d => { d ||= disk(); for (const k of SLOTS) { const o = d[k]; if (o?.v && o.v !== SAVE) (store.alt ||= {})[k + o.v] = o; else if ((o?.at || 0) > (store[k]?.at || 0)) store[k] = o; } try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} }; // was ein anderes Fenster neuer gespeichert hat, bleibt

const canvas = $('view'); let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch { $('load').firstElementChild.textContent = 'Dieser Browser stellt kein WebGL 2 bereit. Bitte die Hardwarebeschleunigung einschalten.'; throw new Error('WebGL fehlt'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
const input = { down: new Set(), pressed: new Set(), mdx: 0, mdy: 0, wheel: 0, buttons: { left: false, right: false }, clicked: { left: false, right: false } };
const audio = new Audio({}); for (const k of SLOTS) { // Stand einer anderen Fassung: aufheben, denn alte und neue Versionen teilen sich den Speicher; hier zählen Welt und Ausrüstung
  const s = store[k], alt = store.alt ||= {}, own = alt[k + SAVE]; if (!s || s.v === SAVE) continue; if (s.v) alt[k + s.v] = s; store[k] = own || { seed: s.seed, gear: s.gear }; delete alt[k + SAVE];
}
let ctx = null, playing = false, god = false, showAll = false, gear = 0, fires = [], saveAt = 5, deadT = 0, edgeT = 0, hudT = 0, menuT = 0, holdF = false, last = 0;

lockZoom(); const touch = new Touch({ input, ctx: () => ctx, playing: () => playing, store });
// note: Text der Oberfläche (Dev-Panel, Werft, Gespräch), immer sichtbar. toast: erzählende oder anleitende Mitteilung, aus über data/ui.json "mitteilungen"
function note(text, s = 4) { if (ctx?.cave?.busy) return; /* Kraken und Höhle erzählen sich ohne Worte */ const p = document.createElement('p'); p.textContent = touch.say(text); $('toasts').append(p); while ($('toasts').children.length > (touch.on ? 1 : 3)) $('toasts').firstChild.remove(); setTimeout(() => p.style.opacity = 0, s * 1000); setTimeout(() => p.remove(), s * 1000 + 600); }
const toast = (text, s) => { if (U.mitteilungen) note(text, s); };
function nein(el) { audio.play('zu_frueh'); if (el) $(el).animate([{ color: '#ff8a76', transform: 'translateX(-4px)' }, { color: '#ff8a76', transform: 'translateX(4px)' }, { color: '#ff8a76', transform: 'none' }, {}], { duration: 700 }); } // geht gerade nicht: dumpfer Ton, die fehlende Sache zuckt rot
function blende() { $('dark').animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 2200, easing: 'ease-out' }); } // Ortswechsel und Schlaf
function resize() { fitUi(touch.on); const w = view.w, h = view.h, q = store.quality; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'niedrig' ? (touch.on ? 1 : 0.75) : q === 'hoch' ? 2 : 1.25)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

function build(seed, save) {
  if (ctx) { ctx.cave?.dispose(); ctx.shanty.dispose(); ctx.wandel.dispose(); ctx.sky.haze.dispose(); ctx.terrain.dispose(); ctx.scene.traverse(o => { o.geometry?.dispose?.(); for (const m of [].concat(o.material || [])) m.dispose?.(); }); }
  resize(); const scene = new THREE.Scene(), world = generateWorld(seed);
  const c = ctx = { scene, camera, renderer, world, input, audio, quality: store.quality, time: save?.seed === seed && save.time || 0, day: 0.36, paused: false, toast, note, nein, blende, debug: { forces: false }, focus: new THREE.Vector3(world.start.x, 2, world.start.z) };
  audio.ctx = c; c.ocean = new Ocean(world.heightAt); c.wind = new Wind(world.heightAt, world.windDir, seed); c.wind.update(c.time, 0); // gleiches Wetter für gleiche Zeit
  const seaMap = new SeaLayout(world); c.boat = new Boat({ get rain() { return c.wind.rain; }, ocean: c.ocean, heightAt: (x, z) => seaMap.heightAt(x, z), windAt: (x, z, o) => { const q = c.wind.at(x, z, o); return c.boss ? c.boss.wind(q) : q; } }, shipOf(save?.ship).nr);
  c.fx = new Fx(c); c.sky = new Sky(c); c.storm = new Storm(c); c.terrain = new Terrain(c); c.water = new Water(c); c.styleShip = v => styles.dress(v); c.boatView = new BoatView(c); c.player = new Player(c, coop.look); c.aboard = new Aboard(c); c.enemies = new Enemies(c); c.loot = new Loot(c);
  c.player.sensitivity = LOOK * store.look; gear = 0; fires = []; deadT = 0;
  c.habitat = new Lebensraum(c, save?.seed === seed ? save.bio : null); c.explore = new Explore(world, save?.seed === seed ? save.map : null); c.explore.all = showAll;
  c.seaLife = new SeaLife(c, seaMap, save?.seed === seed ? save.sea : null); { const T = c.terrain, base = T.collide.bind(T); T.collide = (x, z, rad) => { const q = base(x, z, rad); return seaMap.collide(q[0], q[1], rad); }; }
  c.vorrat = new Vorrat(c, save?.seed === seed ? save.proviant : undefined);
  c.seaMonsters = new SeaBeasts(c, seaMap);
  c.home = new Homestead(c); // nach dem Meer, damit Buchten Riffe und Wracks meiden
  c.wandel = new Wandel(c, save?.seed === seed ? save.wandel : null); c.wandel.sweeps.push(swept => { fires = fires.filter(f => !swept(f.g.position.x, f.g.position.z) || (c.scene.remove(f.g), false)); for (const it of [...c.loot.items]) if (swept(it.x, it.z)) c.loot._remove(it); }); c.abandon = () => { setGear(0); c.boat.steer = 0; c.boat.crew = false; }; // zuletzt: formt den Außenring nach Seed und Zeit
  c.boss = new Boss(c, save?.seed === seed ? save.boss : null); c.boss.onWin = () => saveGame(); // nach dem Haus, damit der Kampfplatz die Bauplätze meidet
  c.folk = new Folk(c, save?.seed === seed ? save.volk : null); // nach Haus und Boss: die Lager meiden beide
  c.shanty = new Shanty(c);
  c.ocean.setSea(c.wind.sea, Math.cos(c.wind.seaDir), Math.sin(c.wind.seaDir));
  const s = world.start, b = berth(world, c.boat.d); c.boat.place(b.x, b.z, b.heading); c.boat.moored = { ...b }; c.boat.crew = false; c.player.respawn(s.x, s.z, s.heading);
  if (save?.p && save.seed === seed) {
    const [x, z, h] = save.b; c.boat.place(x, z, h); c.boat.moored = { x, z, heading: h }; c.player.respawn(...save.p); c.player.food = save.food; c.player.wood = save.wood; c.day = save.day;
    save.runes.forEach((on, i) => on && c.terrain.take({ kind: 'rune', index: i })); c.home.load(save.home); c.loot.load(save.gear); if (save.boot) board(); c.boat.water = clamp(save.nass || 0, 0, 95) / 100 * c.boat.d.flood.max;
  }
  else if (save?.gear) c.loot.load(save.gear);
  c.cave = new Abstieg(c, { setGear, board, home: goHome, save: () => saveGame() }, save?.seed === seed ? save.tief : null);
  for (let i = 0; i < 240; i++) c.boat.step(1 / 120, c.time + (i - 240) / 120); // Boot einschwimmen lassen
  if (!visiting) c.cave.resume();
}
const snapshot = () => { const c = ctx, p = c.player, low = c.cave.on, b = low ? c.cave.real.boat : c.boat, s = low && (c.home.spawn() || c.world.start); return { v: SAVE, seed: c.world.seed, wandel: c.wandel.save(), bio: c.habitat.save(), boss: c.boss.save(), p: low ? [s.x, s.z, s.heading] : [p.pos.x, p.pos.z, p.heading], ship: b.d.id, b: [b.pos[0], b.pos[2], b.heading()], boot: !low && p.mode === 'boot', tief: c.cave.save(), food: p.food, wood: p.wood, proviant: c.vorrat.n, nass: Math.round(b.full * 100), day: c.day, time: c.time, map: c.explore.save(), home: c.home.save(), volk: c.folk.save(), gear: c.loot.save(), sea: c.seaLife.save(), runes: c.terrain.runes.map(r => !!r.active) }; };
let known = { save: store.save?.at || 0, coop: store.coop?.at || 0 }, elsewhere = false; // elsewhere: derselbe Spielstand läuft in einem anderen Fenster weiter
const adopt = () => { elsewhere = false; persist(); known = { save: store.save?.at || 0, coop: store.coop?.at || 0 }; }; // neuesten Stand aller Fenster übernehmen
function saveGame() {
  if (!ctx || elsewhere || ctx.cave.drives || ctx.player.mode === 'tot' || ctx.boat.capsized || ctx.boat.sunk) return; const k = visiting ? 'coop' : 'save', d = disk();
  if (d[k]?.v === SAVE && (d[k].at || 0) > known[k]) { elsewhere = true; if (!document.hidden) showMenu(true); return news(); }
  store[k] = { ...snapshot(), at: known[k] = Date.now() }; persist(d);
}

let visiting = false; // in der Welt eines Mitspielers: eigener Spielstand bleibt unberührt
function start(seed, save) {
  $('load').hidden = false; playing = false;
  return new Promise(ok => requestAnimationFrame(() => setTimeout(() => {
    build(seed, save); step(1 / 60); renderer.compile(ctx.scene, camera); $('load').hidden = true; ok();
  }, 30)));
}

// ---------- Boot ----------
function board() { const b = ctx.boat; ctx.player.board(); b.crew = true; b.moored = null; gear = 0; }
function setGear(g) { const b = ctx.boat; g = clamp(g, -1, ctx.cave?.on ? 1 : 3); // in der Höhle weht kein Wind, dort wird nur gerudert
  if (g < 0) b.schub.stop(); gear = g; b.row = gear === 1 ? 1 : gear === -1 ? -1 : 0; b.stage = clamp(gear - 1, 0, 2); }
function leaveBoat() {
  const c = ctx, b = c.boat, T = c.cave.on ? c.cave.terrain : c.terrain; setGear(0); b.schub.stop(); b.steer = 0; let best = null;
  for (let r = 1.8; r < 3.5 + b.d.length / 2; r += 0.7) for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, x = b.pos[0] + Math.cos(a) * r, z = b.pos[2] + Math.sin(a) * r, g = T.groundAt(x, z), s = (g > 0.2 ? 0 : g > -1 ? 6 : 50) + r; if (g < 3 && (!best || s < best.s)) best = { x, z, s }; }
  b.crew = false; b.hike = 0; b.bail = false; b.moored = { x: b.pos[0], z: b.pos[2], heading: b.heading() }; c.player.leave(best.x, best.z);
}
function goHome() {
  const c = ctx, s = c.home.spawn() || c.world.start; setGear(0); c.boat.crew = false; c.player.respawn(s.x, s.z, s.heading);
  if (!bringBoat(s.x, s.z)) { const q = berth(c.world, c.boat.d); c.boat.place(q.x, q.z, q.heading); c.boat.moored = { ...q }; }
}
function sunken() { // untergegangen: Crew und Boot kommen zu Hause oder am Steg wieder zu sich, Gepäck bleibt
  const c = ctx; dev.died('boot'); goHome(); blende();
  toast(`Du hast dich ${c.home.home ? 'nach Hause' : 'zum Steg'} gerettet. Dein Boot liegt leer geschöpft im Wasser.`, 7); saveGame();
}
let bailT = 0, tips = {};
const tip = (k, s, n = 6) => { const now = performance.now(); if (tips[k] || now < (tips.next || 0)) return; tips[k] = 1; tips.next = now + 9000; toast(s, n); }; // jeder Hinweis einmal, nie zwei auf einmal
function boatEvents(dt) { // Meldungen der Bootsphysik sicht-, hör- und spürbar machen
  const c = ctx, b = c.boat, on = playing && c.player.mode === 'boot';
  for (const e of b.events.splice(0)) { if (!on) continue; if (e.type === 'sinken') { setGear(0); audio.play('brecher'); toast('Das Boot ist vollgelaufen und geht unter!', 5); continue; } audio.play(e.type === 'halse' ? 'halse' : 'brecher', { vol: 0.45 + 0.55 * e.power }); c.fx.shake?.(e.type === 'halse' ? 0.25 * e.power : 0.15 + 0.45 * e.power); if (e.type !== 'halse') c.boatView.splash(e.side, e.power);
    if (e.type === 'halse' && e.power > 0.25) tip('halse', 'Patenthalse! Hol vor dem Wind die Schot dicht (Shift+Q).'); if (e.type === 'brecher') tip('brecher', 'Brecher! Dreh Bug oder Heck zur Welle. Shift: hinauslehnen.'); }
  if (b.gone) return sunken(); if (!on) return; const p = c.player;
  if (b.full > 0.2 && !b.capsized) tip('wasser', 'Das Boot läuft voll und wird langsamer. Halte C zum Schöpfen.'); if (b.full > 0.75 && !b.capsized && !b.sunk) tip('sinkt', 'Bei 100 % Wasser geht das Boot unter. Schöpfen!');
  if (b.hike > 0) { p.stamina = Math.max(0, p.stamina - 11 * dt); if (!p.stamina) hikeRest = true; } else p.stamina = Math.min(p.maxStamina, p.stamina + 16 * dt); if (p.stamina > 25) hikeRest = false;
  if (b.bail && b.water > 2 && (bailT -= dt) <= 0) { bailT = 0.75; audio.play('platsch', { vol: 0.4, pitch: 1.3 }); }
}
let hikeRest = false, shiftT = 0;
function callBoat() { // sucht tiefes Wasser nahe der Figur
  const c = ctx, p = c.player.pos; if (c.player.mode === 'boot') return;
  if (bringBoat(p.x, p.z)) audio.play('platsch'); else nein(), toast('Hier ist kein Wasser in der Nähe. Geh näher an die Küste.');
}
function bringBoat(px, pz) {
  const c = ctx, others = (c.otherBoats || []).map(o => o.group.position), S = c.boat.d, R = S.length / 2 + 0.6, deep = -0.98 - S.draft;
  for (let r = 4; r < 260; r += 4) for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r; let ok = Math.hypot(x, z) < c.world.edge - 10 && !others.some(o => Math.hypot(o.x - x, o.z - z) < 8 + S.length - 6); for (let k = 0; ok && k < 8; k++) { const u = x + Math.cos(k * 0.785) * R, v = z + Math.sin(k * 0.785) * R; ok = c.terrain.groundAt(u, v) < deep && !c.seaLife.L.solidNear(u, v, 1); }
    if (ok) { const h = Math.atan2(-Math.cos(a), -Math.sin(a)); c.boat.place(x, z, h); c.boat.moored = { x, z, heading: h }; return true; } }
  return false;
}
function sailing(dt) {
  const b = ctx.boat, k = input.down, on = c => input.pressed.has(c);
  b.steer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  if (input.stick) b.steer = input.stick.x * input.stick.q;
  // Shift+Q/E trimmt und lehnt dabei nicht hinaus, bis Shift losgelassen wird. Shift allein lehnt nach kurzem Halten. Am Handy ist Shift nur der Knopf „Lehnen“
  const shift = k.has('ShiftLeft') || k.has('ShiftRight'), combo = shift && !input.touch, pull = combo ? (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0) : 0; if (combo) for (const q of ['KeyQ', 'KeyE']) if (input.pressed.delete(q)) shiftT = -1;
  if (!shift) shiftT = 0; else if (pull) shiftT = -1; else if (shiftT >= 0) shiftT += dt; const lean = shift && (input.touch || shiftT > 0.2); b.bail = k.has('KeyC') && !b.capsized; b.hike += ((lean && !b.bail && !hikeRest && !b.capsized && ctx.player.stamina > 0 ? 1 : 0) - b.hike) * Math.min(1, dt * 6); if (b.hike < 0.02) b.hike = 0;
  if (b.sunk) { b.steer = 0; b.bail = false; b.hike = 0; holdF = true; return; }
  if (b.capsized) { if (gear) setGear(0); b.righting = k.has('KeyF') || b.righting >= b.d.capsize.rightingTime ? b.righting + dt : 0; holdF = true; return; }
  if (on('KeyW') || on('ArrowUp')) setGear(gear + 1); if (on('KeyS') || on('ArrowDown')) setGear(gear - 1);
  if (!ctx.cave.on) { if (on('Space')) ctx.vorrat.use(); ctx.shanty.input(input); } // Q Liedwahl, 1 2 3 trommeln
  if (on('Aussteigen')) return leaveBoat(); // eigener Knopf am Handy, F birgt zuerst Treibgut
  const M = input.buttons, C = input.clicked, L = !ctx.spy && (M.left || C.left), R = !ctx.spy && (M.right || C.right); // auch ein kurzer Klick zählt
  const sh = Math.sign(pull + (k.has('KeyX') || R ? 1 : 0) - (k.has('KeyZ') || L ? 1 : 0));
  if (sh) { if (b.autoTrim) { b.autoTrim = false; toast('Handtrimm: Shift+Q holt die Schot dichter, Shift+E lässt sie aus. T schaltet Auto-Trimm ein.'); } b.sheet = clamp(b.sheet + sh * b.d.sail.sheetSpeed * dt, b.d.sail.minAngle, b.d.sail.maxAngle); }
  if (on('KeyT')) { b.autoTrim = !b.autoTrim; toast(b.autoTrim ? 'Auto-Trimm an: bequem, aber langsamer als guter Handtrimm.' : 'Handtrimm: Shift+Q dichter, Shift+E auslassen. Halte das Segel im gelben Feld, dann kommt das Boot in Zug.'); }
  if (on('KeyF') && !holdF) { if (!ctx.cave.on && ctx.seaLife.take(ctx.seaLife.scan())) holdF = true; else leaveBoat(); input.pressed.delete('KeyF'); } if (!k.has('KeyF')) holdF = false;
}

// ---------- Lagerfeuer ----------
function campfire() {
  const c = ctx, p = c.player; if (p.mode !== 'land') return; if (p.wood < 4) return nein('bag'), toast(`Ein Lagerfeuer braucht 4 Holz. Du hast ${p.wood}. Fälle Bäume mit der Axt.`);
  const x = p.pos.x - Math.sin(p.heading) * 1.5, z = p.pos.z - Math.cos(p.heading) * 1.5, y = c.terrain.groundAt(x, z); if (y < 0.3) return nein(), toast('Hier ist es zu nass für ein Feuer.');
  p.wood -= 4; addFire(x, z); if (coop.on) { coop.keepFire([x, z]); coop.op('feuer', [x, z]); } toast('Das Feuer brennt. In seiner Nähe heilst du.');
}
function addFire(x, z) {
  const c = ctx, y = c.terrain.groundAt(x, z), g = new THREE.Group(); g.position.set(x, y, z);
  const bark = new THREE.MeshStandardMaterial({ color: 0x3d291b, flatShading: true }), stone = new THREE.MeshStandardMaterial({ color: 0x6f6e68, flatShading: true });
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.8, 5), bark), a = i * 1.257; m.position.set(Math.cos(a) * 0.17, 0.27, Math.sin(a) * 0.17); m.rotation.set(Math.sin(a) * -0.75, 0, Math.cos(a) * 0.75); m.castShadow = true; g.add(m); }
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15), stone), a = i * 0.698; m.position.set(Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62); m.rotation.set(i, i * 2, 0); g.add(m); }
  const flames = [[0.24, 0.85, 0xff6a1c], [0.16, 0.6, 0xffb03a], [0.08, 0.36, 0xfff0b0]].map(([r, h, col]) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false })); m.geometry.translate(0, h / 2, 0); m.position.y = 0.12; g.add(m); return m; });
  const light = new THREE.PointLight(0xff8a3c, 22, 16, 1.8); light.position.y = 1; g.add(light); c.scene.add(g); fires.push({ g, flames, light, t: Math.random() * 9 });
  if (fires.length > 3) c.scene.remove(fires.shift().g);
}
function updateFires(dt) {
  const p = ctx.player; for (const f of fires) { f.t += dt; f.flames.forEach((m, i) => { m.scale.set(1 + 0.12 * Math.sin(f.t * 9 + i), 1 + 0.25 * Math.sin(f.t * 13 + i * 2), 1 + 0.12 * Math.cos(f.t * 8 + i)); m.rotation.y += dt * (2 + i); }); f.light.intensity = 20 + 5 * Math.sin(f.t * 11) + 3 * Math.sin(f.t * 23); if (p.mode === 'land' && f.g.position.distanceTo(p.pos) < 5) p.hp = Math.min(p.maxHp, p.hp + 5 * dt); }
}

// ---------- Interaktion ----------
function runeAwake(i, who) {
  const c = ctx, all = c.terrain.runes, r = all[i], n = all.filter(r => r.active).length; audio.play('rune'); c.explore.reveal(r.x, r.z, exploreData.rune);
  toast(n < all.length ? `${who ? who + ' hat den Runenstein' : 'Runenstein'} „${r.name}“ ${who ? 'erweckt' : 'erwacht'}. ${n} von ${all.length}.` : c.boss.won ? 'Alle Runensteine leuchten.' : 'Alle Runensteine leuchten. Ein neues Licht steht über einem Schiff aus Steinen. Dort liegt Tjalvar, der den Heimwind gefangen hält.', 8); saveGame();
}
function interaction() {
  const c = ctx, p = c.player, b = c.boat; let txt = '', act = null, boss = null;
  if (p.mode === 'boot') { if (b.sunk) txt = ''; else if (b.capsized) txt = b.righting >= 3 ? 'Boot richtet sich auf …' : 'Boot aufrichten (halten)'; else if (c.seaLife.scan()) txt = c.seaLife.near.label; else if (Math.abs(b.tel.speed) < 1.5 * b.d.pace && (c.wind.sea < 1.5 || c.world.heightAt(b.pos[0], b.pos[2]) > -4)) txt = 'Aussteigen'; }
  else if (c.home.placing) txt = c.home.prompt();
  else if (p.mode !== 'tot' && p.mode !== 'gast') {
    const d = Math.hypot(b.pos[0] - p.pos.x, b.pos[2] - p.pos.z);
    const door = c.home.interact(p.pos.x, p.pos.z); if (door) { txt = door.label; act = door.act; }
    else if ((boss = c.folk.interact(p.pos.x, p.pos.z))) { txt = boss.label; act = boss.act; }
    else if ((boss = c.boss.interact(p.pos.x, p.pos.z))) { txt = boss.label; act = boss.act; }
    else if (d < 2 + b.d.length / 2) { txt = 'Ins Boot steigen'; act = board; }
    else if (c.seaLife.scan()) { txt = c.seaLife.near.label; act = () => c.seaLife.take(); }
    else { const it = c.terrain.nearestInteract(p.pos.x, p.pos.z, 2.4); if (it) { txt = it.label; act = () => { c.terrain.take(it);
      if (it.kind === 'beeren') { p.food++; audio.play('beere'); toast('Beeren gepflückt. Mit R essen.', 2); }
      else { coop.op('rune', [it.index]); runeAwake(it.index); } }; } }
  }
  if (p.mode !== 'tot' && p.mode !== 'boot' && !c.home.placing) { const q = c.aboard.prompt(p); if (q && (p.mode === 'gast' || p.deck || !act || txt === 'Ins Boot steigen')) { txt = q.label; act = q.act; } }
  const el = $('prompt'); el.hidden = !txt; if (txt && el.dataset.t !== txt) { el.dataset.t = txt; el.replaceChildren(Object.assign(document.createElement('kbd'), { textContent: 'F' }), txt); }
  if (act && input.pressed.has('KeyF')) { act(); holdF = true; }
}

// ---------- Fernrohr (V halten) ----------
let spyFov = sight.spyFov, spyBack = -0.18;
function spyInput() { // vor der Figur: Blick feiner, Mausrad zoomt, Waffen ruhen
  const c = ctx, p = c.player, on = playing && !c.paused && input.down.has('KeyV') && !(p.mode === 'tot' || p.mode === 'schwimmen' || c.boat.capsized || c.home.placing);
  if (on !== !!c.spy) { c.spy = on; document.body.classList.toggle('spying', on); if (on) { spyBack = p.pitch; p.pitch = 0.01; } else if (p.mode !== 'tot') p.pitch = spyBack; }
  p.sensitivity = LOOK * store.look * (on ? spyFov / 60 : 1); if (!on) return;
  if (input.wheel) { spyFov = clamp(spyFov * (input.wheel > 0 ? 1.12 : 0.89), sight.spyFovMin, sight.spyFovMax); input.wheel = 0; }
  input.clicked.left = input.clicked.right = false; for (const k of ['Space', 'KeyC', 'AltLeft']) input.pressed.delete(k);
}
function spyglass(p) {
  const c = ctx; if (!c.spy) { if (c.spyWas) { camera.fov = p.cam.fov; p.m.root.visible = true; c.spyWas = false; } return; } c.spyWas = true;
  const boat = p.mode === 'boot' || p.mode === 'gast', r = p.mode === 'boot' ? c.boat.d.length * 0.6 : 0.35, sn = -Math.sin(p.yaw), cs = -Math.cos(p.yaw), x = p.pos.x + sn * r, z = p.pos.z + cs * r, y = Math.max((p.mode === 'boot' ? 1.7 + c.boat.d.look.seat[0] : boat ? 1.1 : 1.65) + p.pos.y, c.terrain.groundAt(x, z) + 1.2);
  camera.position.set(x, y, z); camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); camera.fov = spyFov; camera.updateMatrixWorld(); if (p.mode !== 'boot') p.m.root.visible = false;
}

// ---------- Ablauf ----------
function caveStep(real, dt) { // unter dem Meer: oben ruht alles, gerechnet wird nur die Höhle
  const c = ctx, p = c.player, k = c.cave; c.ocean.setSea(0.14, 1, 0); c.boat.safe = true; if (playing && p.mode === 'boot') sailing(dt); if (input.pressed.has('KeyH')) k.dockAgain(); if (playing && input.pressed.has('KeyN')) k.toggleHouse(); if (playing) k.aim(dt);
  const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { c.time += h; c.boat.step(h, c.time); } coop.update(real, dt); c.playing = playing;
  if (god) { p.hp = p.maxHp; p.stamina = p.maxStamina; } if (k.free) { p.update(dt); c.loot.update(dt); } if (p.mode === 'boot') p.pos.set(...c.boat.pos);
  const q = p.mode === 'boot' ? Math.abs(c.boat.tel.speed) < 1.2 && { label: 'Aussteigen' } : k.prompt(), el = $('prompt'), txt = k.free && q?.label || ''; el.hidden = !txt; if (txt && el.dataset.t !== txt) { el.dataset.t = txt; el.replaceChildren(Object.assign(document.createElement('kbd'), { textContent: 'F' }), txt); } if (q?.act && input.pressed.has('KeyF')) { q.act(); holdF = true; }
  p.updateCamera(dt); c.focus.copy(p.pos); if (p.mode === 'tot' && (deadT += dt) > 3.2) { deadT = 0; if (!k.fallen()) return k.abort(); } if ((saveAt -= real) < 0) { saveAt = 5; saveGame(); }
  boatEvents(dt); if (k.built) c.boatView.update(dt); k.update(dt); if (!k.on) return; c.water.update(dt); c.fx.update(dt); audio.update(real);
}
const sea = new THREE.Vector3();
function step(real) {
  const c = ctx, p = c.player, b = c.boat, dt = real * (c.fx.hitScale ?? 1); c.day = (c.day + dt / 1100) % 1; if (c.cave.on) return caveStep(real, dt); const held = c.cave.drives;
  c.wind.update(c.time, dt); c.ocean.setSea(c.wind.sea, Math.cos(c.wind.seaDir), Math.sin(c.wind.seaDir));
  b.schub.tick(dt); b.safe = c.god || !playing;
  spyInput(); if (playing) { if (p.mode === 'boot' && !held) sailing(dt); if (p.mode !== 'boot' && p.mode !== 'gast') { if (input.pressed.has('KeyB')) campfire(); if (input.pressed.has('KeyH')) callBoat(); if (input.pressed.has('KeyN')) c.home.toggle(); if (c.home.placing) c.home.aim(dt); } }
  const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { c.time += h; if (!held) b.step(h, c.time); }
  coop.update(real, dt); const r = Math.hypot(b.pos[0], b.pos[2]), rim = c.world.edge; // Randströmung drückt zurück
  if (r > rim && !held) { const k = (r - rim) * 0.35 * b.d.pace * dt / r; b.vel[0] -= b.pos[0] * k; b.vel[2] -= b.pos[2] * k; if (p.mode === 'boot' && (edgeT -= dt) <= 0) { edgeT = 15; toast('Eine starke Strömung drückt dich zurück. Hier endet die Welt.'); } }
  if (playing) {
    if (god) { p.hp = p.maxHp; p.stamina = p.maxStamina; }
    if (p.mode !== 'boot') { const q = Math.hypot(p.pos.x, p.pos.z), e = rim + 15; if (q > e) { p.pos.x *= e / q; p.pos.z *= e / q; } }
    p.update(dt); c.enemies.update(dt); c.loot.update(dt); if (p.mode === 'boot') { const w = c.boatView.group.position; p.pos.set(b.pos[0], b.pos[1], b.pos[2]); }
    c.vorrat.sweep(); if (held) $('prompt').hidden = true; else interaction(); p.updateCamera(dt); c.home.camera(); spyglass(p); styles.camera(dt); c.cave.update(dt); if (c.cave.on) return; c.focus.copy(p.pos); c.home.update(dt); c.folk.update(dt); c.explore.update(dt, p.pos.x, p.pos.y, p.pos.z, p.mode === 'boot' || p.mode === 'gast');
    if (p.mode === 'tot') { if (!deadT) toast('Du bist gefallen. Gleich geht es ' + (c.home.home ? 'zu Hause' : 'am Steg') + ' weiter.'); if ((deadT += dt) > 3.2) { deadT = 0; const s = c.home.spawn() || c.world.start; p.respawn(s.x, s.z, s.heading); } }
    if ((saveAt -= real) < 0) { saveAt = 5; saveGame(); }
  } else { // Menü: ruhige Kamerafahrt um das Boot
    menuT += real; const a = 0.9 + Math.sin(menuT * 0.05) * 0.5 + (c.world.start.heading || 0), R = 15; p.update(0); sea.set(b.pos[0], 0, b.pos[2]); let x = 0, z = 0, y = 0;
    for (let k = 0; k < 8; k++) { x = sea.x + Math.sin(a + k * 0.8) * R; z = sea.z + Math.cos(a + k * 0.8) * R; y = c.terrain.groundAt(x, z); if (y < 1.5) break; }
    camera.position.set(x, Math.max(3.4, y + 2), z); const l = Math.hypot(sea.x - x, sea.z - z), ox = (sea.z - z) / l * 5, oz = -(sea.x - x) / l * 5; camera.lookAt(sea.x + ox, 2.6, sea.z + oz); camera.updateMatrixWorld(); c.focus.copy(sea);
  }
  c.shanty.update(playing ? real : 0);
  c.playing = playing; c.god = god || !playing; c.wandel.update(dt); c.boss.update(dt); boatEvents(dt); updateFires(dt); c.terrain.update(dt); c.boatView.update(dt); c.storm.update(dt); c.sky.update(dt); c.habitat.update(dt); c.seaLife.update(dt); c.seaMonsters?.step(dt); c.water.update(dt); c.fx.update(dt); audio.update(real);
}
function clearFrame() { input.pressed.clear(); input.mdx = input.mdy = input.wheel = 0; input.clicked.left = input.clicked.right = false; }
let hpSeen = 100, hurt = 0;
function hud(dt) {
  const c = ctx, p = c.player; $('hp').style.transform = `scaleX(${clamp(p.hp / p.maxHp, 0, 1)})`; $('st').style.transform = `scaleX(${clamp(p.stamina / p.maxStamina, 0, 1)})`; $('po').style.transform = `scaleX(${clamp(p.posture / p.postureMax, 0, 1)})`; $('poL').style.visibility = p.posture > 0.5 ? 'visible' : 'hidden';
  if (p.hp < hpSeen - 1) hurt = 1; hpSeen = p.hp; hurt = Math.max(0, hurt - dt * 1.8); $('hurt').style.opacity = Math.max(hurt, p.hp < 25 ? 0.45 : 0);
  document.body.classList.toggle('szene', c.cave.scene); document.body.classList.toggle('stumm', !!c.cave.busy); if ((hudT -= dt) > 0) return; hudT = 0.05; const boot = p.mode === 'boot', runes = c.terrain.runes, n = runes.filter(r => r.active).length;
  $('compass')?.toggleAttribute('hidden', c.cave.on); if (!c.cave.on) drawCompass(c, c.boss.marker ? [...runes, c.boss.marker] : runes, coop.list); mateList(); $('sail').hidden = !boot || c.cave.on; $('cross').hidden = boot && !c.cave.on; if (boot && !c.cave.on) drawSail(c, gear); if (!$('tele').hidden) telemetry(c);
  const bag = `Beeren ${p.food}, Holz ${p.wood}${input.touch ? '' : `, Proviant ${c.vorrat.n}`}${p.chain ? `, Parry-Kette ${p.chain}` : ''}${c.home.status}${c.cave.bag}`; if ($('bag').textContent !== bag) $('bag').textContent = bag;
  const goal = !U.mitteilungen ? '' : c.cave.goal || (n === runes.length ? c.boss.goal() : !boot && !n && Math.hypot(p.pos.x - c.world.start.x, p.pos.z - c.world.start.z) < 60 ? 'Geh auf den Steg und steig ins Boot' : `Finde die Runensteine: ${n} von ${runes.length}`); if ($('goal').textContent !== goal) $('goal').textContent = goal;
  const aus = p.wurf.on ? '+' : '', mode = c.cave.on ? (boot ? 'hb' : 'h') : boot ? (c.boat.stage ? 'bs' : 'b') : p.mode === 'gast' ? (p.ride?.boat.stage ? 'gs' : 'g') : 'l'; if ($('keys').dataset.m !== mode + aus) { $('keys').dataset.m = mode + aus; $('keys').innerHTML = (mode === 'hb' ? [['W S', 'Rudern'], ['A D', 'Lenken'], ['G', p.wurf.on ? 'Waffe einholen' : 'Waffe werfen'], ['F', 'Aussteigen'], ...dev.key] : mode === 'h' ? [['W A S D', 'Laufen'], ['G', p.wurf.on ? 'Waffe einholen' : 'Waffe werfen'], ['F', 'Nehmen, bauen'], ['N', 'Haus'], ['H', 'Boot rufen'], ['Shift', 'Sprinten'], ...dev.key] : mode[0] === 'g' ? [['F', 'Aufstehen'], ['Q', 'Trommeln'], ...(mode === 'gs' ? [['Shift', 'Hinauslehnen']] : []), ['C', 'Schöpfen'], ['V', 'Fernrohr'], ['M', 'Karte'], ...dev.key] : boot ? [['W S', 'Segel'], ['A D', 'Ruder'], ['Leertaste', 'Proviant'], ['Q', 'Trommeln'], ...(c.boat.stage ? [['Shift+Q E', 'Schot'], ['T', 'Auto-Trimm'], ['Shift', 'Hinauslehnen']] : []), ['C', 'Schöpfen'], ['V', 'Fernrohr'], ['J', 'Werft'], ['M', 'Karte'], ...dev.key] : [['Maus L', 'Schlag'], ['1 bis 5', 'Waffe'], ['Maus R', 'Schild'], ['Q E', 'Ausweichen'], ['C', 'Rolle'], ['H', 'Boot rufen'], ['J', 'Werft'], ['B', 'Feuer'], ['N', 'Haus'], ['V', 'Fernrohr'], ['M', 'Karte'], ...dev.key]).map(([k, t]) => `<kbd>${k}</kbd>${t}`).join(' '); }
}
let fpsN = 0, fpsT = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(0.05, (now - last) / 1000 || 0), raw = (now - last) / 1000; last = now; if (!ctx || !$('load').hidden || window.__hold) return;
  fpsN++; fpsT += raw; if (fpsT > 1) { ctx.fps = fpsN / fpsT; fpsN = fpsT = 0; if (playing && !ctx.paused && !document.hidden) { slow = ctx.fps < 28 ? slow + 1 : 0; if (slow === 8 && ctx.quality !== 'niedrig') toast('Läuft es zäh? Mit Esc ins Menü und Grafik auf eine Stufe niedriger stellen.', 8); } }
  const t0 = performance.now(); tick(real); dev.frame(raw * 1000, performance.now() - t0);
}
function tick(real) {
  touch.update(real);
  if (!ctx.paused) { step(real); if (playing) hud(real); touch.late(); dev.tick(); } else audio.update(real);
  if (!$('map').hidden) mapDraw(); clearFrame(); renderer.info.reset(); ctx.sky.haze.prerender(); renderer.render(ctx.scene, camera); ctx.tris = renderer.info.render.triangles; ctx.calls = renderer.info.render.calls;
}

// ---------- Menü, Karte, Panel ----------
// Zusammen spielen: Spiel eröffnen, mit Code oder Link beitreten
const coop = new Coop({
  ctx: () => ctx, toast, fire: addFire, rune: runeAwake, changed: () => coopMenu(),
  version: (v, code) => version.follow(v, code, saveGame),
  async join(seed) { if (visiting && ctx.world.seed === seed) return; saveGame(); visiting = true; adopt(); $('seed').value = seed; await start(seed, store.coop); showMenu(true); },
  place(x, z, afloat) { // Neuling startet beim Gastgeber, Wiederkehrer dort, wo sie waren
    const c = ctx, s = store.coop; if (s?.p && s.seed === c.world.seed) return; let best = [x, z]; if (!afloat) for (const [a, b] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) if (Math.abs(c.terrain.groundAt(x + a, z + b) - c.terrain.groundAt(x, z)) < 0.7) { best = [x + a, z + b]; break; }
    c.boat.crew = false; bringBoat(x, z); if (afloat) board(); else c.player.respawn(best[0], best[1], c.world.start.heading);
  },
});
function coopMenu() {
  const on = coop.on, art = !!window.claude; if (coop.linked) version.hold(); news(); if (ctx) ctx.paused = !$('menu').hidden && playing && !on; $('coopOff').hidden = on || art; $('coopOn').hidden = !on; $('coopArt').hidden = !art; for (const id of ['seed', 'dice']) $(id).disabled = on; if (on) $('coopCode').textContent = coop.code.toUpperCase();
  $('coopLink').hidden = !/^https?:$/.test(location.protocol); $('coopMsg').textContent = on || coop.note ? coop.status : ''; if (on && !$('menu').hidden) $('go').textContent = playing ? 'Weiterspielen' : 'Losspielen'; $('go').disabled = on && coop.guest && !coop.ready && !visiting;
}
// Eine Zeile im Menü, nie im laufenden Spiel
function news() {
  const other = elsewhere, on = other || version.outdated && !coop.on; $('neu').hidden = !on; if (!on) return;
  $('neu').firstElementChild.textContent = other ? 'Dieses Spiel läuft in einem anderen Fenster weiter. Dort ist der neuere Stand.' : 'Es gibt eine neue Version. Du kannst in Ruhe weiterspielen, dein Spielstand bleibt erhalten.'; $('neuGo').textContent = other ? 'Neueren Stand laden' : 'Neue Version laden';
}
$('neuGo').onclick = () => { if (playing) saveGame(); version.load(); };
setInterval(() => version.check(news), 3e5);
setInterval(() => { if (coop.on && !$('menu').hidden) coopMenu(); }, 1000);
const myName = () => { store.name = $('coopName').value.trim(); persist(); return store.name; };
$('coopHost').onclick = () => { const code = session('koop') || newCode(); session('koop', code); coop.open('host', code, myName()); }; // nach dem Neuladen gilt derselbe Code
const joinGame = () => { const code = readCode($('coopIn').value); if (code.length < 5) { coop.note = 'Der Code hat fünf Zeichen.'; return coopMenu(); } coop.open('guest', code, myName()); };
$('coopJoin').onclick = joinGame; $('coopIn').onkeydown = e => { if (e.key === 'Enter') joinGame(); };
const copy = async (text, b) => { const old = b.dataset.t ||= b.textContent; try { await navigator.clipboard.writeText(text); b.textContent = 'Kopiert'; } catch { b.textContent = text; } setTimeout(() => { b.textContent = old; }, 2500); };
$('coopCopy').onclick = e => copy(coop.code.toUpperCase(), e.target); $('coopLink').onclick = e => copy(linkFor(coop.code, version.link(location.href)), e.target);
$('coopLeave').onclick = async () => { if (playing) saveGame(); coop.leave(); version.release(); if (visiting) { visiting = false; playing = false; adopt(); $('seed').value = store.save?.seed || 'Nebelholm-12'; await start($('seed').value, store.save); } showMenu(true); };
function mateList() { const el = $('mates'), L = coop.list; while (el.children.length > L.length) el.lastChild.remove(); L.forEach((m, i) => { let d = el.children[i]; if (!d) { d = document.createElement('div'); d.append(document.createElement('span'), document.createElement('i')); d.lastChild.append(document.createElement('b')); el.append(d); } const t = m.name + (m.away ? ' (gerade weg)' : m.dist > 15 ? ` ${Math.round(m.dist)} m` : ''); if (d.firstChild.textContent !== t) d.firstChild.textContent = t; d.firstChild.style.color = m.look.farbe; d.lastChild.firstChild.style.transform = `scaleX(${m.fig ? clamp(m.fig.hp / m.fig.maxHp, 0, 1) : 1})`; }); }
const locked = () => document.pointerLockElement === canvas; let lockOk = true, lockAt = -1e9;
function lock() { if (touch.on) return; lockAt = performance.now(); if (locked()) return; try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => { lockOk = false; }); } catch { lockOk = false; } canvas.focus(); }
function showMenu(on) { $('menu').hidden = !on; $('hud').hidden = on || !playing; dev.show(); if (on) { closeOverlays(); $('go').textContent = playing ? 'Weiterspielen' : store.save?.p && store.save.seed === $('seed').value ? 'Fortsetzen' : 'Losspielen'; if (document.pointerLockElement) document.exitPointerLock(); } if (ctx) ctx.paused = on && playing && !coop.on; input.down.clear(); coopMenu(); if (on) version.check(news); }
const closeOverlays = () => { $('map').hidden = true; $('yard').hidden = true; };
const styles = new StyleYard({ ctx: () => ctx, box: $('yard'), el: $('yardStyle'), store, persist });
let layer = 'karte', mapT = 0;
function mapDraw() { const c = ctx, p = c.player; if (performance.now() - mapT < 120) return; mapT = performance.now(); drawMap($('mapC'), c.world, layer, { player: p.mode === 'boot' ? null : { x: p.pos.x, z: p.pos.z, heading: p.heading }, boat: c.boat, runes: [...c.terrain.runes.filter(r => r.active || c.explore.knows(r.x, r.z)), ...(c.boss.marker ? [c.boss.marker] : [])], windDir: c.wind.dir, fog: c.explore.canvas() }); c.home.drawMap($('mapC')); c.folk.drawMap($('mapC')); coop.drawMap($('mapC')); c.seaLife.drawMap($('mapC')); c.wandel.drawMap($('mapC')); $('seen').textContent = `Vom Land erkundet: ${Math.round(c.explore.share * 100)} %, Runensteine: ${c.terrain.runes.filter(r => r.active).length} von ${c.terrain.runes.length}`; }
function toggle(id) { const el = $(id), open = el.hidden; if (open && ctx.cave.busy && (id === 'map' || id === 'yard')) return nein(), toast(id === 'map' ? 'Hier unten hilft die Karte nicht.' : 'Hier gibt es keine Werft.', 3); closeOverlays(); el.hidden = !open; if (open) document.exitPointerLock?.(); else lock(); mapT = 0; if (open && id === 'yard') yard.mark(); }
const yard = new Shipyard({ ctx: () => ctx, toast: note, board: () => board(), leave: () => leaveBoat(), bring: (x, z) => bringBoat(x, z), setGear, saved: () => { if (playing) saveGame(); } }); $('yardX').onclick = () => toggle('yard');
$('layers').innerHTML = [['karte', 'Seekarte'], ['hoehe', 'Höhe'], ['feuchte', 'Niederschlag'], ['fluss', 'Abfluss'], ['biome', 'Biome']].map(([k, t]) => `<button data-l="${k}" class="${k === layer ? 'on' : ''}">${t}</button>`).join('') + '<button data-l="x">Schließen (M)</button>';
$('layers').onclick = e => { const l = e.target.dataset.l; if (!l) return; if (l === 'x') return toggle('map'); layer = l; mapT = 0; for (const b of $('layers').children) b.className = b.dataset.l === l ? 'on' : ''; };
$('help').innerHTML = [['Landschaften', 'Vier: Wiesenland, Dunkelwald, Bernsteinsteppe und Irrlichtmoor'], ['Kraken', 'Acht Fangarme ragen im Kreis aus dem Wasser und greifen dein Schiff an. In der Mitte liegt ein großer Schatten. Wer 8 Sekunden darauf bleibt, wird gepackt und in die Tiefe gezogen. Dein Schiff wartet danach heil zu Hause'], ['Bewohner', 'Rauch zeigt ein Lager. Besiege die Wache und binde die Person los (F). Steht dein Haus an ihrem Wunschplatz, zieht sie ein und hilft dir nach jeder Rast'], ['W A S D', 'Laufen. Im Boot: W/S Segel und Rudern, A/D Ruder'], ['Leertaste', 'Im Boot: Proviant nutzen, 12 Sekunden lang rund ein Drittel schneller. Proviant steckt in Kisten mit rotem Wimpel, einfach darüberfahren, und in Wracktruhen. Bis zu 5 passen an Bord'], ['Shift, Leertaste', 'An Land: sprinten, springen'], ['Zu zweit an Bord', 'Am Boot eines Mitspielers mit F auf eine Bank setzen oder aufs Deck springen, aus dem Wasser mit der Leertaste hochziehen. Auf der Bank: Shift hinauslehnen, C schöpfen, F aufstehen. An Deck kannst du laufen, über Bord geht es mit einem Sprung'], ['Linke Maus', 'Zuschlagen. Vor einem Baum nimmt die Figur von selbst die Axt'], ['G', 'Waffe in der Hand werfen, auf den Punkt in der Bildmitte. Sie hängt an einem Seil: noch einmal G holt sie ein. Ein Treffer lockt ein Tier heran. In der Kaverne auch vom Ruderboot aus'], ['1 bis 5', 'Gefundene Waffe wählen: Axt, Schwert, Speer, Keule, Messer. Gegner lassen Waffen in vier Stufen fallen (Stein, Bronze, Eisen, Runenstahl), Besseres wird automatisch angelegt'], ['Rechte Maus', 'Schild. Kurz vor dem Treffer drücken = parieren. Fliegende Dornen gehen so zurück an den Schützen. Rot glühende Angriffe: ausweichen. Auch der Felswurf des Felslings lässt sich zurückwerfen'], ['Q, E', 'An Land: schneller Schritt nach links oder rechts, kurz unverwundbar, kostet wenig Ausdauer'], ['C oder Alt', 'Ausweichrolle in Laufrichtung (im Stand nach hinten), länger unverwundbar. Bricht Schläge und Block ab'], ['F', 'Benutzen, ein- und aussteigen'], ['Q, dann 1 2 3', 'Im Boot: Lied wählen (1 ruhig, 2 mittel, 3 intensiv), dann mit denselben Tasten die Trommel schlagen, die im Ring ankommt. Lied 1 hat eine Trommel, Lied 2 zwei, Lied 3 drei. Im Takt fährt das Boot 4, 8 oder 16 kn schneller. Ist der Balken voll, trägt sich das Lied 45 Sekunden allein. Q beendet das Lied'], ['Shift+Q / Shift+E', 'Im Boot: Schot dichter holen / auslassen, auch mit linker und rechter Maustaste oder Y und X. Bleibt das Segel im gelben Feld, kommt das Boot in Zug: Es summt, wird schneller, und Böen schieben zusätzlich'], ['T', 'Im Boot: Auto-Trimm. Bequem, aber langsamer'], ['Shift / C', 'Im Boot: gegen die Krängung hinauslehnen (kostet Ausdauer) / Wasser schöpfen. Wasser im Boot macht langsam, bei 100 % sinkt es'], ['Auf See', 'Rammfisch: Ein roter Ring zeigt, wo er in 5 Sekunden zustößt. Abdrehen oder Fahrt wegnehmen. Seeschlange und Fangarme kündigen sich an: quer zur Angriffslinie wegdrehen, durch Quallenfelder nicht hindurchfahren. Zugwal und Riesenrochen ziehen breite Wellen. Von hinten: vor einen weißen Kamm lenken und mitreiten. Von vorn: durch eine glatte Gasse zwischen den Kämmen fahren'], ['R / B', 'Beeren essen / Lagerfeuer (4 Holz)'], ['N', 'Haus setzen oder umziehen (6 Holz, Umzug kostenlos)'], ['H', 'Boot in die Nähe rufen'], ['J', 'Werft: eines von vier Schiffen wählen und gestalten (Segel, Zeichen, Planken, Galionsfigur, Götze, Laterne). Ziehen dreht die Ansicht, Mausrad zoomt'], ['V halten', 'Fernrohr: durch den Dunst in die Ferne sehen, Mausrad zoomt'], ['M', 'Karte (deckt sich beim Erkunden auf)'], ['Wandelsturm', 'Zieht in einer Stunde einmal um den Rand der Welt und formt dort das Land neu. Ab 100 m vor der Wolkenwand nimmst du Schaden, die Wand selbst ist tödlich'], ['Tjalvar', 'Leuchten alle drei Runensteine, zeigt ein neues Licht den Weg zu einem Schiff aus Steinen. Dort weckst du ihn mit F. Seine Hiebe einzeln parieren füllt den gelben Balken: Ist er voll, geht er in die Knie und nimmt doppelten Schaden. Rote Zeichen: ausweichen. Über die Bodenwelle springen'], ['Esc', 'Menü']].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');

$('panel').innerHTML = `<h2>Dev-Panel</h2><div>Anzeigen</div><div class="opt" id="devShow"></div><div>Wetter</div><div class="btns" id="pw">${[['auto', 'Wechselnd'], ['flaute', 'Ruhig'], ['klar', 'Klar'], ['brise', 'Brise'], ['regen', 'Regen'], ['sturm', 'Sturm'], ['unwetter', 'Unwetter']].map(([k, t]) => `<button data-w="${k}">${t}</button>`).join('')}</div>
<div>Wandelsturm</div><div class="btns" id="psz">${[[1, 'Normal'], [30, '30-fach'], [150, '150-fach']].map(([k, t]) => `<button data-f="${k}">${t}</button>`).join('')}<button id="psn">Zum Sturm</button></div>
<label for="pdOn">Windrichtung selbst wählen<input type="checkbox" id="pdOn"></label><label for="pd"><span id="pdT">Wind</span><input type="range" id="pd" min="0" max="359" value="0"></label>
<label for="pday">Tageszeit<input type="range" id="pday" min="0" max="0.999" step="0.001"></label>
<div class="opt"><label for="pf">Kraftpfeile am Boot<input type="checkbox" id="pf"></label><label for="pa">Ganze Karte zeigen<input type="checkbox" id="pa"></label><label for="pg">Unverwundbar<input type="checkbox" id="pg"></label></div>
<div>Weiteres</div><div class="btns"><button id="pr">Zum nächsten Runenstein</button><button id="pb">Zum Boss</button><button id="ph">Zum nächsten Bauplatz</button><button id="pv">Zum nächsten Bewohner</button><button id="pm">Zum Mitspieler</button><button id="ptod" disabled>Zurück zum Todesort</button><button id="ps">Zurück zum Steg</button><button id="pks">Zur Krakenstelle</button><button id="pk">Kraken zieht dich hinab</button><button id="pkk">Zur großen Kaverne</button><button id="pe">Wurzling</button><button id="pq">Dornspucker</button><button id="pp5">Proviant auffüllen</button><button id="pw4">Nächste Waffenstufe geben</button><button id="pp">Segel-Messfahrt</button></div><canvas id="polar" width="580" height="620" hidden></canvas><div id="devHoehlen" class="btns"></div><button id="px">Schließen (P)</button>`;
$('pw').onclick = e => { const w = e.target.dataset.w; if (!w) return; ctx.wind.mode = w; for (const b of $('pw').children) b.className = b === e.target ? 'on' : ''; note('Der Wind dreht auf, die Wellen folgen nach etwa einer halben Minute.'.replace('dreht auf', w === 'sturm' || w === 'unwetter' ? 'frischt auf' : 'ändert sich')); };
$('psz').onclick = e => { const f = +e.target.dataset.f; if (!f) return; ctx.wandel.fast = f; for (const b of $('psz').children) b.className = b === e.target ? 'on' : ''; note(f > 1 ? `Der Wandelsturm zieht jetzt ${f}-mal so schnell, ein Umlauf dauert ${f > 100 ? '24 Sekunden' : '2 Minuten'}.` : 'Der Wandelsturm braucht wieder eine Stunde für seine Runde.'); };
$('psn').onclick = () => { const s = ctx.wandel.lookout(); tele(s.x, s.z, s.heading); if (!s.land) callBoat(); };
const setDir = () => { const from = +$('pd').value; ctx.wind.manualDir = $('pdOn').checked ? (from + 90) * Math.PI / 180 : null; $('pdT').textContent = $('pdOn').checked ? `Wind aus ${windName(ctx.wind.manualDir)}` : 'Wind'; };
$('pdOn').onchange = setDir; $('pd').oninput = () => { $('pdOn').checked = true; setDir(); };
$('pday').oninput = e => ctx.day = +e.target.value; $('pf').onchange = e => ctx.debug.forces = e.target.checked; $('pa').onchange = e => { showAll = ctx.explore.all = e.target.checked; }; $('pg').onchange = e => god = e.target.checked;
const tele = (x, z, h = 0) => { ctx.cave.abort(); if (ctx.player.mode === 'boot') leaveBoat(); ctx.player.respawn(x, z, h); };
$('pr').onclick = () => { const p = ctx.player.pos, r = ctx.terrain.runes.filter(r => !r.active).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (!r) return note('Alle Runensteine sind schon erweckt.'); tele(r.x, r.z + 3.2); };
$('pm').onclick = () => { const m = coop.list.find(m => m.fig); if (!m) return note('Gerade ist kein Mitspieler da.'); ctx.cave.abort(); const P = m.fig.pos, afloat = m.fig.mode === 'boot'; if (ctx.player.mode === 'boot') leaveBoat(); const s = ctx.aboard.ships.find(s => s.mate === m && m.fig.mode === 'boot'); if (s && ctx.aboard.free(s) >= 0) return void ctx.aboard.sit(ctx.player, s); bringBoat(P.x, P.z); if (afloat) board(); else ctx.player.respawn(P.x + 1.2, P.z + 1.2, m.fig.heading); };
$('pb').onclick = () => { const c = ctx, A = c.boss.arena; if (!A) return note('In dieser Welt gibt es keinen Kampfplatz.'); c.terrain.runes.forEach((r, i) => { if (!r.active) { c.terrain.take({ kind: 'rune', index: i }); coop.op('rune', [i]); } }); const x = A.x + Math.sin(A.heading) * 9, z = A.z + Math.cos(A.heading) * 9; tele(x, z, A.heading); c.player.yaw = A.heading; note('Alle Runensteine sind erweckt. Zieh den Anker in der Mitte (F).'); };
let folkI = 0; $('pv').onclick = () => { const L = ctx.folk.list, g = L[folkI++ % L.length]; if (!g) return note('In dieser Welt braucht niemand Hilfe.'); const q = g.state ? g.fig.pos : g.camp; tele(q.x + Math.sin(g.camp.heading) * 16, q.z + Math.cos(g.camp.heading) * 16, g.camp.heading); };
let siteI = 0; $('ph').onclick = () => { const s = ctx.home.sites[siteI++ % ctx.home.sites.length]; if (!s) return note('In dieser Welt gibt es keinen besonderen Bauplatz.'); ctx.player.wood = Math.max(ctx.player.wood, 6); const x = s.x - Math.sin(s.heading) * 10, z = s.z - Math.cos(s.heading) * 10; tele(x, z, s.heading + Math.PI); };
$('ps').onclick = () => { const s = ctx.world.start, b = berth(ctx.world, ctx.boat.d); tele(s.x, s.z, s.heading); ctx.boat.place(b.x, b.z, b.heading); ctx.boat.moored = { ...b }; };
const foe = (type, d) => { const p = ctx.player; if (p.mode !== 'land' || ctx.cave.on) return note('Das geht nur an Land.'); return ctx.enemies.spawn(p.pos.x - Math.sin(p.yaw) * d, p.pos.z - Math.cos(p.yaw) * d, type); };
beastButtons($('panel'), () => ctx, foe, note); $('pks').onclick = () => { ctx.cave.near(); }; $('pk').onclick = () => { ctx.cave.call(); }; $('pkk').onclick = () => { ctx.cave.jump(); };
$('ptod').onclick = () => { const t = dev.tod; if (!t) return; deadT = 0; if (t.tief) return ctx.cave.goto(t); if (!t.afloat) return tele(t.x, t.z, t.h); ctx.cave.abort(); setGear(0); if (ctx.player.mode === 'boot') leaveBoat(); ctx.boat.place(t.x, t.z, t.h); board(); ctx.player.yaw = t.h; ctx.player.cam.init = false; };
$('pe').onclick = () => foe('wurzling', 9); $('pq').onclick = () => foe('dornspucker', 13);
$('pp5').onclick = () => { ctx.vorrat.add(9); note('Proviant ist voll.'); }; let giveT = 0; $('pw4').onclick = () => { giveT = giveT % 4 + 1; ctx.loot.give(giveT); note(`Alle Waffen bis Stufe ${giveT} liegen bereit. Tasten 1 bis 5.`); };
$('pp').onclick = () => { $('polar').hidden = false; drawPolar($('polar'), ctx.boat.ship); }; $('px').onclick = () => dev.open(false);
const dev = new Dev({ store, persist, ctx: () => ctx, coop, live: () => playing && $('menu').hidden, moved: open => { resize(); if (open) document.exitPointerLock?.(); else if (playing && $('menu').hidden) lock(); } });
const melden = new Melden({ ctx: () => ctx, dev, // Bild im selben Zug lesen, in dem es gezeichnet wurde. Danach ruht das Spiel, zu mehreren läuft es weiter
  still() { ctx.paused = true; tick(0); const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); ctx.paused = !coop.on; input.down.clear(); return c; },
  resume() { ctx.paused = !$('menu').hidden && playing && !coop.on; if (playing && $('menu').hidden) { closeOverlays(); lock(); } } });

const WORDS = ['Nebel', 'Salz', 'Eiben', 'Möwen', 'Torf', 'Bernstein', 'Sturm', 'Moos', 'Grau', 'Lachs', 'Birken', 'Winter'], ENDS = ['holm', 'sund', 'skär', 'vik', 'nes', 'ö', 'fjell', 'bucht'], pick = a => a[Math.random() * a.length | 0];
const dice = () => pick(WORDS) + pick(ENDS) + '-' + (Math.random() * 90 + 10 | 0);
$('dice').onclick = () => { $('seed').value = dice(); $('seed').onchange(); };
let pend = null; $('seed').onchange = () => pend ||= reseed().finally(() => { pend = null; });
const reseed = async () => { const s = $('seed').value.trim() || ($('seed').value = dice()); if (ctx?.world.seed !== s) { saveGame(); await start(s, store.save); showMenu(true); } if (wantGo) { wantGo = false; setTimeout(() => $('go').click()); } };
let wantGo = false; $('go').onpointerdown = () => { wantGo = ctx && $('seed').value.trim() !== ctx.world.seed; };
$('qual').onchange = async e => { const save = playing ? snapshot() : store.save; store.quality = e.target.value; persist(); await start(ctx.world.seed, save); showMenu(true); };
$('sens').oninput = e => { store.look = +e.target.value; if (ctx) ctx.player.sensitivity = LOOK * store.look; persist(); }; $('vol').oninput = e => { audio.volume = store.vol = +e.target.value; persist(); };
$('go').onclick = async () => { audio.unlock(); touch.full(); await $('seed').onchange(); if (elsewhere) { elsewhere = false; known = { save: Date.now(), coop: Date.now() }; } if (!playing) { playing = true; ctx.player.yaw = ctx.player.mode === 'boot' ? ctx.player.yaw : ctx.player.heading; } showMenu(false); lock(); };

addEventListener('keydown', e => {
  if (e.target.matches?.('input[id=seed]')) { if (e.key === 'Enter') { e.target.blur(); $('go').click(); } return; }
  if (e.target.matches?.('input[type=text]')) return; if (!playing) return; const menu = !$('menu').hidden;
  if (e.code === 'Escape') { if (!$('map').hidden) return toggle('map'); if (!$('yard').hidden) return toggle('yard'); if (menu) { showMenu(false); lock(); } else if (!e.repeat) showMenu(true); return; }
  if (e.code === 'F8') { e.preventDefault(); if (dev.on && !e.repeat) melden.open(); return; }
  if (menu) return; if (['Space', 'AltLeft', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code) || (e.ctrlKey && 'WASDEQR'.includes(e.code[3])) ) e.preventDefault();
  if (e.repeat) return; if (e.code === 'KeyM') return toggle('map'); if (e.code === 'KeyP') return dev.on && dev.open(!dev.s.offen); if (e.code === 'KeyJ') return toggle('yard');
  input.down.add(e.code); input.pressed.add(e.code);
});
addEventListener('keyup', e => { input.down.delete(e.code); if (e.code === 'AltLeft') e.preventDefault(); });
addEventListener('blur', () => { input.down.clear(); input.buttons.left = input.buttons.right = false; });
// Ist der Mausfang gerade angefordert, erst abwarten (die Freigabe von vorhin kann noch laufen) statt das Menü zu öffnen
document.addEventListener('pointerlockchange', () => { if (locked()) { lockOk = true; return; } input.buttons.left = input.buttons.right = false; const check = () => { if (locked() || !playing || !$('menu').hidden || !$('map').hidden || !$('panel').hidden || !$('yard').hidden || !$('meld').hidden) return; if (lockOk && performance.now() - lockAt < 1200) { const t = lockAt; lock(); lockAt = t; return setTimeout(check, 200); } showMenu(true); }; setTimeout(check, 120); });
document.addEventListener('pointerlockerror', () => { lockOk = false; });
addEventListener('mousemove', e => { if (!playing || !$('menu').hidden || !$('meld').hidden || !(locked() || (!lockOk && e.target === canvas && $('map').hidden && $('yard').hidden))) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; input.mdx += e.movementX; input.mdy += e.movementY; });
canvas.addEventListener('mousedown', e => { if (!playing) return; if (!locked()) { closeOverlays(); const ok = lockOk; lock(); if (ok) return; } const b = e.button === 0 ? 'left' : e.button === 2 ? 'right' : null; if (b) { input.buttons[b] = true; input.clicked[b] = true; } });
addEventListener('mouseup', e => { if (e.button === 0) input.buttons.left = false; if (e.button === 2) input.buttons.right = false; });
addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('wheel', e => { e.preventDefault(); input.wheel += e.deltaY; }, { passive: false }); addEventListener('resize', resize);
addEventListener('pagehide', () => playing && saveGame());

// ---------- Start ----------
const boot = async (d = {}) => {
  store.quality ||= 'mittel'; store.look ||= 1; store.vol ??= 0.7; if (d.save?.v === SAVE) store.save = d.save;
  $('qual').value = store.quality; $('sens').value = store.look; $('vol').value = store.vol; audio.volume = store.vol;
  $('coopName').value = store.name || ''; const invited = codeFromHash(location.hash); if (await version.route(invited)) return; if (invited) $('coopIn').value = invited.toUpperCase();
  $('seed').value = store.save?.seed || 'Nebelholm-12'; await start($('seed').value, store.save); showMenu(true); if (invited) { $('coop').open = true; $('coopIn').scrollIntoView?.({ block: 'center' }); if (version.arrived()) joinGame(); } requestAnimationFrame(t => { last = t; frame(t); });
};
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ save: ctx && playing ? snapshot() : null }));
window.__t = { dev, melden, styles, coop, saveGame, store, get visiting() { return visiting; }, get ctx() { return ctx; }, tick, input, get gear() { return gear; }, setGear, board, leaveBoat, start, yard, begin() { playing = true; showMenu(false); }, camera, renderer };
hot?.ready ? hot.ready(d => boot(d || {})) : boot(hot?.data || {});
